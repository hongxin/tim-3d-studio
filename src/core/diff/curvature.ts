/**
 * N3-f: discrete Gaussian-curvature (angle-defect) energy and its exact
 * fixed-topology vertex gradient.
 *
 * For a closed triangle mesh, the integrated angle defect at an interior
 * vertex is K_i = 2*pi - sum(angles at i). The energy is
 *
 *     E(P) = 1/2 sum_{i interior} K_i(P)^2.
 *
 * On an open mesh, boundary vertices are excluded from K_i; interior angle
 * defects still depend on boundary-vertex positions through the incident
 * triangles, and those derivatives are retained. Degenerate triangles are
 * rejected because the angle gradients are undefined.
 *
 * The energy is a dimensionless squared angle-defect objective, not an
 * area-integrated Gaussian curvature or a full shape-operator/Willmore
 * energy. Those remain later work.
 */

import { add, cross, dot, EPS, len, scale, sub, type Vec3 } from '../math.js';
import { NonDifferentiableError } from '../errors.js';
import type { DiffTriangleMesh, MeshEnergyEvaluation } from './mesh.js';

interface AngleGradients {
  angle: number;
  gCenter: Vec3;
  gFirst: Vec3;
  gSecond: Vec3;
}

function edgeKey(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

/**
 * Angle at center between (first-center) and (second-center), plus its
 * gradients with respect to all three points.
 */
function angleAndGradients(center: Vec3, first: Vec3, second: Vec3, triangle: number): AngleGradients {
  const u = sub(first, center);
  const v = sub(second, center);
  const w = cross(u, v);
  const doubleArea = len(w);
  if (!(doubleArea > EPS)) {
    throw new NonDifferentiableError(`triangle ${triangle} is degenerate; Gaussian-curvature gradient is undefined`);
  }
  const uv = dot(u, v);
  const u2 = dot(u, u);
  const v2 = dot(v, v);
  // theta = atan2(|u x v|, u.v). The square roots cancel in the gradients:
  // d theta / du = -(v - (u.v/|u|^2) u) / |u x v|.
  const gFirst = scale(sub(v, scale(u, uv / u2)), -1 / doubleArea);
  const gSecond = scale(sub(u, scale(v, uv / v2)), -1 / doubleArea);
  const gCenter = scale(add(gFirst, gSecond), -1);
  return { angle: Math.atan2(doubleArea, uv), gCenter, gFirst, gSecond };
}

function zeroGradient(count: number): Vec3[] {
  return Array.from({ length: count }, () => [0, 0, 0] as Vec3);
}

function addScaled(target: Vec3, source: Vec3, factor: number): void {
  target[0] += source[0] * factor;
  target[1] += source[1] * factor;
  target[2] += source[2] * factor;
}

export function gaussianCurvatureEnergyGradient(mesh: DiffTriangleMesh): MeshEnergyEvaluation {
  const vertexCount = mesh.vertices.length;
  const edgeCounts = new Map<string, number>();
  for (const [a, b, c] of mesh.triangles) {
    for (const [i, j] of [[a, b], [b, c], [c, a]] as const) {
      const key = edgeKey(i, j);
      edgeCounts.set(key, (edgeCounts.get(key) ?? 0) + 1);
    }
  }
  const boundary = new Set<number>();
  for (const [key, count] of edgeCounts) {
    if (count === 1) {
      const [a, b] = key.split(':').map(Number) as [number, number];
      boundary.add(a);
      boundary.add(b);
    }
  }

  // Validate every triangle up front, including triangles whose angles only
  // occur at excluded boundary vertices.
  const interiorAngleSums = new Float64Array(vertexCount);
  for (let triangle = 0; triangle < mesh.triangles.length; triangle++) {
    const [a, b, c] = mesh.triangles[triangle]!;
    const points = [mesh.vertices[a]!, mesh.vertices[b]!, mesh.vertices[c]!] as const;
    const corners = [
      { vertex: a, first: b, second: c, center: points[0], firstPoint: points[1], secondPoint: points[2] },
      { vertex: b, first: c, second: a, center: points[1], firstPoint: points[2], secondPoint: points[0] },
      { vertex: c, first: a, second: b, center: points[2], firstPoint: points[0], secondPoint: points[1] },
    ] as const;
    for (const corner of corners) {
      const { angle } = angleAndGradients(corner.center, corner.firstPoint, corner.secondPoint, triangle);
      if (!boundary.has(corner.vertex)) interiorAngleSums[corner.vertex]! += angle;
    }
  }

  const defect = new Float64Array(vertexCount);
  let energy = 0;
  for (let vertex = 0; vertex < vertexCount; vertex++) {
    if (boundary.has(vertex)) continue;
    const k = 2 * Math.PI - interiorAngleSums[vertex]!;
    defect[vertex] = k;
    energy += 0.5 * k * k;
  }

  const gradient = zeroGradient(vertexCount);
  for (let triangle = 0; triangle < mesh.triangles.length; triangle++) {
    const [a, b, c] = mesh.triangles[triangle]!;
    const points = [mesh.vertices[a]!, mesh.vertices[b]!, mesh.vertices[c]!] as const;
    const corners = [
      { vertex: a, first: b, second: c, center: points[0], firstPoint: points[1], secondPoint: points[2] },
      { vertex: b, first: c, second: a, center: points[1], firstPoint: points[2], secondPoint: points[0] },
      { vertex: c, first: a, second: b, center: points[2], firstPoint: points[0], secondPoint: points[1] },
    ] as const;
    for (const corner of corners) {
      if (boundary.has(corner.vertex)) continue;
      const k = defect[corner.vertex]!;
      if (k === 0) continue;
      const angle = angleAndGradients(corner.center, corner.firstPoint, corner.secondPoint, triangle);
      const factor = -k;
      addScaled(gradient[corner.vertex]!, angle.gCenter, factor);
      addScaled(gradient[corner.first]!, angle.gFirst, factor);
      addScaled(gradient[corner.second]!, angle.gSecond, factor);
    }
  }

  return { value: energy, gradient, method: 'analytic', differentiable: true };
}

interface TriangleAreaGradient {
  area: number;
  gradients: [Vec3, Vec3, Vec3];
}

function triangleAreaGradient(points: readonly [Vec3, Vec3, Vec3], triangle: number): TriangleAreaGradient {
  const [a, b, c] = points;
  const u = sub(b, a);
  const v = sub(c, a);
  const raw = cross(u, v);
  const doubleArea = len(raw);
  if (!(doubleArea > EPS)) {
    throw new NonDifferentiableError(`triangle ${triangle} is degenerate; integrated Gaussian-curvature gradient is undefined`);
  }
  const normal = scale(raw, 1 / doubleArea);
  return {
    area: 0.5 * doubleArea,
    gradients: [
      scale(cross(normal, sub(c, b)), 0.5),
      scale(cross(normal, sub(a, c)), 0.5),
      scale(cross(normal, sub(b, a)), 0.5),
    ],
  };
}

function boundaryVertexSet(mesh: DiffTriangleMesh): { boundary: Set<number>; interiorAngleSums: Float64Array } {
  const edgeCounts = new Map<string, number>();
  for (const [a, b, c] of mesh.triangles) {
    for (const [i, j] of [[a, b], [b, c], [c, a]] as const) {
      const key = edgeKey(i, j);
      edgeCounts.set(key, (edgeCounts.get(key) ?? 0) + 1);
    }
  }
  const boundary = new Set<number>();
  for (const [key, count] of edgeCounts) {
    if (count !== 1) continue;
    const [a, b] = key.split(':').map(Number) as [number, number];
    boundary.add(a);
    boundary.add(b);
  }
  const interiorAngleSums = new Float64Array(mesh.vertices.length);
  for (let triangle = 0; triangle < mesh.triangles.length; triangle++) {
    const [a, b, c] = mesh.triangles[triangle]!;
    const points = [mesh.vertices[a]!, mesh.vertices[b]!, mesh.vertices[c]!] as const;
    const corners = [
      { vertex: a, center: points[0], first: points[1], second: points[2] },
      { vertex: b, center: points[1], first: points[2], second: points[0] },
      { vertex: c, center: points[2], first: points[0], second: points[1] },
    ] as const;
    for (const corner of corners) {
      const { angle } = angleAndGradients(corner.center, corner.first, corner.second, triangle);
      if (!boundary.has(corner.vertex)) interiorAngleSums[corner.vertex]! += angle;
    }
  }
  return { boundary, interiorAngleSums };
}

/**
 * Area-weighted Gaussian-curvature energy
 *     E(P) = 1/2 sum_{i interior} K_i(P)^2 / A_i(P),
 * where A_i is the barycentric lumped area (1/3 sum of incident triangle
 * areas). This approximates integral K^2 dA more closely than the scalar
 * angle-defect-squared energy. The gradient contains both the angle-derivative
 * and area-derivative terms. Boundary vertices are excluded from K and E, but
 * their positions still enter through incident triangles.
 */
export function integratedGaussianCurvatureGradient(mesh: DiffTriangleMesh): MeshEnergyEvaluation {
  const { boundary, interiorAngleSums } = boundaryVertexSet(mesh);
  const vertexCount = mesh.vertices.length;
  const defect = new Float64Array(vertexCount);
  const areaByVertex = new Float64Array(vertexCount);
  const triangleAreas: number[] = [];
  const triangleAreaGradients: Array<[Vec3, Vec3, Vec3]> = [];

  for (let triangle = 0; triangle < mesh.triangles.length; triangle++) {
    const [a, b, c] = mesh.triangles[triangle]!;
    const areaInfo = triangleAreaGradient([mesh.vertices[a]!, mesh.vertices[b]!, mesh.vertices[c]!], triangle);
    triangleAreas.push(areaInfo.area);
    triangleAreaGradients.push(areaInfo.gradients);
    for (const vertex of [a, b, c]) {
      if (!boundary.has(vertex)) areaByVertex[vertex] += areaInfo.area / 3;
    }
  }

  let energy = 0;
  for (let vertex = 0; vertex < vertexCount; vertex++) {
    if (boundary.has(vertex)) continue;
    const k = 2 * Math.PI - interiorAngleSums[vertex]!;
    const area = areaByVertex[vertex]!;
    if (!(area > EPS)) {
      throw new NonDifferentiableError(`vertex ${vertex} has zero integrated area; Gaussian-curvature gradient is undefined`);
    }
    defect[vertex] = k;
    energy += 0.5 * (k * k) / area;
  }

  const gradient = zeroGradient(vertexCount);
  // dK terms: K_i / A_i multiplies each incident angle derivative.
  for (let triangle = 0; triangle < mesh.triangles.length; triangle++) {
    const [a, b, c] = mesh.triangles[triangle]!;
    const points = [mesh.vertices[a]!, mesh.vertices[b]!, mesh.vertices[c]!] as const;
    const corners = [
      { vertex: a, first: b, second: c, center: points[0], firstPoint: points[1], secondPoint: points[2] },
      { vertex: b, first: c, second: a, center: points[1], firstPoint: points[2], secondPoint: points[0] },
      { vertex: c, first: a, second: b, center: points[2], firstPoint: points[0], secondPoint: points[1] },
    ] as const;
    for (const corner of corners) {
      if (boundary.has(corner.vertex)) continue;
      const k = defect[corner.vertex]!;
      if (k === 0) continue;
      const angle = angleAndGradients(corner.center, corner.firstPoint, corner.secondPoint, triangle);
      const factor = -k / areaByVertex[corner.vertex]!;
      addScaled(gradient[corner.vertex]!, angle.gCenter, factor);
      addScaled(gradient[corner.first]!, angle.gFirst, factor);
      addScaled(gradient[corner.second]!, angle.gSecond, factor);
    }
  }
  // dA terms: A_i = (1/3) sum incident triangle areas.
  for (let triangle = 0; triangle < mesh.triangles.length; triangle++) {
    const [a, b, c] = mesh.triangles[triangle]!;
    const areaGradients = triangleAreaGradients[triangle]!;
    const vertices = [a, b, c] as const;
    for (let corner = 0; corner < 3; corner++) {
      const vertex = vertices[corner]!;
      if (boundary.has(vertex)) continue;
      const k = defect[vertex]!;
      if (k === 0) continue;
      const area = areaByVertex[vertex]!;
      const factor = -(k * k) / (6 * area * area);
      for (let i = 0; i < 3; i++) {
        addScaled(gradient[vertices[i]!]!, areaGradients[i]!, factor);
      }
    }
  }

  return { value: energy, gradient, method: 'analytic', differentiable: true };
}
