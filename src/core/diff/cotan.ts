/**
 * N3-f: angle-dependent cotan Laplacian-quadratic energy on triangle meshes.
 *
 * E(P) = 1/2 ||L(P) P||_F^2, where L is the symmetric cotan stiffness matrix
 * (L_ij = -1/2 sum cot(opposite angles) for an edge, L_ii = -sum L_ij) and P
 * carries the three coordinates of each vertex. L depends on the geometry, so
 * the gradient includes both the fixed-L term L^T L P and the derivative of
 * the cotan weights. Degenerate triangles are rejected explicitly.
 *
 * The boundary uses the same one-sided cotan weights as the DDG P0 module;
 * this is not a clamped-boundary biharmonic operator.
 *
 * A later N3-f slice adds a lumped-mass cotan biharmonic (thin-plate-style)
 * energy E(P)=1/2 Σ_i ||(L P)_i||^2 / m_i, where m_i is the barycentric
 * lumped vertex area. Its gradient includes the derivatives of both the
 * cotan weights and the inverse masses.
 */

import { EPS, add, cross, dot, len, scale, sub, type Vec3 } from '../math.js';
import { NonDifferentiableError } from '../errors.js';
import type { DiffTriangleMesh, MeshEnergyEvaluation } from './mesh.js';

interface CotanAngle {
  cot: number;
  /** Gradients with respect to (center, first neighbour, second neighbour). */
  gradients: [Vec3, Vec3, Vec3];
}

interface EdgeRecord {
  i: number;
  j: number;
  weight: number;
}

function edgeKey(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function cotanAngle(center: Vec3, first: Vec3, second: Vec3, triangle: number): CotanAngle {
  const u = sub(first, center);
  const v = sub(second, center);
  const raw = cross(u, v);
  const doubleArea = len(raw);
  if (!(doubleArea > EPS)) throw new NonDifferentiableError(`triangle ${triangle} is degenerate; cotan energy gradient is undefined`);
  const q = dot(u, v);
  const denominator = doubleArea * doubleArea * doubleArea;
  // d(cot)/du = v/|u×v| - (u·v)(v×w)/|u×v|^3, w=u×v
  const gFirst = add(scale(v, 1 / doubleArea), scale(cross(v, raw), -q / denominator));
  const gSecond = add(scale(u, 1 / doubleArea), scale(cross(raw, u), -q / denominator));
  const gCenter = scale(add(gFirst, gSecond), -1);
  return { cot: q / doubleArea, gradients: [gCenter, gFirst, gSecond] };
}

function zeroGradient(count: number): Vec3[] {
  return Array.from({ length: count }, () => [0, 0, 0] as Vec3);
}

function addScaled(target: Vec3, source: Vec3, factor: number): void {
  target[0] += source[0] * factor;
  target[1] += source[1] * factor;
  target[2] += source[2] * factor;
}

interface TriangleAreaGradient {
  area: number;
  gradients: [Vec3, Vec3, Vec3];
}

function triangleAreaGradient(points: [Vec3, Vec3, Vec3], triangle: number): TriangleAreaGradient {
  const raw = cross(sub(points[1], points[0]), sub(points[2], points[0]));
  const doubleArea = len(raw);
  if (!(doubleArea > EPS)) {
    throw new NonDifferentiableError(`triangle ${triangle} is degenerate; thin-plate gradient is undefined`);
  }
  const normal = scale(raw, 1 / doubleArea);
  return {
    area: 0.5 * doubleArea,
    gradients: [
      scale(cross(normal, sub(points[2], points[1])), 0.5),
      scale(cross(normal, sub(points[0], points[2])), 0.5),
      scale(cross(normal, sub(points[1], points[0])), 0.5),
    ],
  };
}

function applyLaplacian(field: readonly Vec3[], edges: readonly EdgeRecord[]): Vec3[] {
  const result = zeroGradient(field.length);
  for (const edge of edges) {
    if (edge.weight === 0) continue;
    const delta = sub(field[edge.i]!, field[edge.j]!);
    const halfWeight = 0.5 * edge.weight;
    for (let axis = 0; axis < 3; axis++) {
      result[edge.i]![axis] += halfWeight * delta[axis]!;
      result[edge.j]![axis] -= halfWeight * delta[axis]!;
    }
  }
  return result;
}

/**
 * Energy E=1/2||Lp||^2 and its exact cage/vertex gradient. The returned
 * gradient is with respect to the supplied mesh vertices. The input is not
 * mutated.
 */
export function cotanLaplacianQuadraticGradient(mesh: DiffTriangleMesh): MeshEnergyEvaluation {
  const vertexCount = mesh.vertices.length;
  const edgeMap = new Map<string, EdgeRecord>();
  for (let triangle = 0; triangle < mesh.triangles.length; triangle++) {
    const indices = mesh.triangles[triangle]!;
    const points = indices.map((index) => mesh.vertices[index]) as [Vec3, Vec3, Vec3];
    const angles = [
      cotanAngle(points[0], points[1], points[2], triangle),
      cotanAngle(points[1], points[2], points[0], triangle),
      cotanAngle(points[2], points[0], points[1], triangle),
    ];
    for (let k = 0; k < 3; k++) {
      const i = indices[(k + 1) % 3]!;
      const j = indices[(k + 2) % 3]!;
      const key = edgeKey(i, j);
      const record = edgeMap.get(key);
      if (record) record.weight += angles[k]!.cot;
      else edgeMap.set(key, { i, j, weight: angles[k]!.cot });
    }
  }
  const edges = [...edgeMap.values()];
  const q = applyLaplacian(mesh.vertices, edges);
  const gradient = applyLaplacian(q, edges);
  let energy = 0;
  for (const residual of q) energy += 0.5 * dot(residual, residual);
  const factors = new Map<string, number>();
  for (const edge of edges) {
    const key = edgeKey(edge.i, edge.j);
    factors.set(key, 0.5 * dot(sub(q[edge.i]!, q[edge.j]!), sub(mesh.vertices[edge.i]!, mesh.vertices[edge.j]!)));
  }
  for (let triangle = 0; triangle < mesh.triangles.length; triangle++) {
    const indices = mesh.triangles[triangle]!;
    const points = indices.map((index) => mesh.vertices[index]) as [Vec3, Vec3, Vec3];
    const angles = [
      cotanAngle(points[0], points[1], points[2], triangle),
      cotanAngle(points[1], points[2], points[0], triangle),
      cotanAngle(points[2], points[0], points[1], triangle),
    ];
    for (let k = 0; k < 3; k++) {
      const center = indices[k]!;
      const first = indices[(k + 1) % 3]!;
      const second = indices[(k + 2) % 3]!;
      const factor = factors.get(edgeKey(first, second))!;
      if (factor === 0) continue;
      const angle = angles[k]!;
      const targets = [center, first, second];
      for (let z = 0; z < 3; z++) {
        const target = gradient[targets[z]!]!;
        const source = angle.gradients[z]!;
        target[0] += factor * source[0];
        target[1] += factor * source[1];
        target[2] += factor * source[2];
      }
    }
  }
  return { value: energy, gradient, method: 'analytic', differentiable: true };
}

/**
 * Discrete thin-plate-style energy with lumped masses:
 *   E(P) = 1/2 sum_i ||(L P)_i||^2 / m_i,
 * where m_i = (1/3) sum of incident triangle areas. L is the angle-dependent
 * cotan stiffness (same sign as the DDG module). The gradient differentiates
 * both L and the inverse masses. Boundary vertices use lumped incident area;
 * this is not a clamped-boundary plate energy. Degenerate triangles and
 * zero-mass isolated vertices are rejected.
 */
export function cotanThinPlateGradient(mesh: DiffTriangleMesh): MeshEnergyEvaluation {
  const vertexCount = mesh.vertices.length;
  const edgeMap = new Map<string, EdgeRecord>();
  const masses = new Float64Array(vertexCount);
  for (let triangle = 0; triangle < mesh.triangles.length; triangle++) {
    const indices = mesh.triangles[triangle]!;
    const points = indices.map((index) => mesh.vertices[index]) as [Vec3, Vec3, Vec3];
    const angles = [
      cotanAngle(points[0], points[1], points[2], triangle),
      cotanAngle(points[1], points[2], points[0], triangle),
      cotanAngle(points[2], points[0], points[1], triangle),
    ];
    for (let k = 0; k < 3; k++) {
      const i = indices[(k + 1) % 3]!;
      const j = indices[(k + 2) % 3]!;
      const key = edgeKey(i, j);
      const record = edgeMap.get(key);
      if (record) record.weight += angles[k]!.cot;
      else edgeMap.set(key, { i, j, weight: angles[k]!.cot });
    }
    const area = triangleAreaGradient(points, triangle);
    for (let k = 0; k < 3; k++) masses[indices[k]!] += area.area / 3;
  }
  for (let vertex = 0; vertex < vertexCount; vertex++) {
    if (!(masses[vertex]! > EPS)) {
      throw new NonDifferentiableError(`vertex ${vertex} has zero lumped mass; thin-plate gradient is undefined`);
    }
  }
  const edges = [...edgeMap.values()];
  const q = applyLaplacian(mesh.vertices, edges);
  const Q = q.map((value, index) => scale(value, 1 / masses[index]!));
  const gradient = applyLaplacian(Q, edges);
  let energy = 0;
  for (let i = 0; i < Q.length; i++) energy += 0.5 * dot(q[i]!, Q[i]!);
  const factors = new Map<string, number>();
  for (const edge of edges) {
    const key = edgeKey(edge.i, edge.j);
    factors.set(key, 0.5 * dot(sub(Q[edge.i]!, Q[edge.j]!), sub(mesh.vertices[edge.i]!, mesh.vertices[edge.j]!)));
  }
  for (let triangle = 0; triangle < mesh.triangles.length; triangle++) {
    const indices = mesh.triangles[triangle]!;
    const points = indices.map((index) => mesh.vertices[index]) as [Vec3, Vec3, Vec3];
    const angles = [
      cotanAngle(points[0], points[1], points[2], triangle),
      cotanAngle(points[1], points[2], points[0], triangle),
      cotanAngle(points[2], points[0], points[1], triangle),
    ];
    for (let k = 0; k < 3; k++) {
      const center = indices[k]!;
      const first = indices[(k + 1) % 3]!;
      const second = indices[(k + 2) % 3]!;
      const factor = factors.get(edgeKey(first, second))!;
      if (factor === 0) continue;
      const angle = angles[k]!;
      const targets = [center, first, second];
      for (let z = 0; z < 3; z++) {
        const target = gradient[targets[z]!]!;
        const source = angle.gradients[z]!;
        target[0] += factor * source[0];
        target[1] += factor * source[1];
        target[2] += factor * source[2];
      }
    }
  }
  // d(-1/2 ||Q_j||^2 m_j) / dP_v for m_j = 1/3 sum incident triangle areas.
  for (let triangle = 0; triangle < mesh.triangles.length; triangle++) {
    const indices = mesh.triangles[triangle]!;
    const points = indices.map((index) => mesh.vertices[index]) as [Vec3, Vec3, Vec3];
    const area = triangleAreaGradient(points, triangle);
    let qSquared = 0;
    for (let k = 0; k < 3; k++) qSquared += dot(Q[indices[k]!]!, Q[indices[k]!]!);
    const coefficient = -qSquared / 6;
    for (let k = 0; k < 3; k++) addScaled(gradient[indices[k]!]!, area.gradients[k]!, coefficient);
  }
  return { value: energy, gradient, method: 'analytic', differentiable: true };
}
