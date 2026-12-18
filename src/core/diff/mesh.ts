/**
 * Differentiable geometric energies on fixed-topology triangle meshes.
 *
 * N3-b exposes area and combinatorial (uniform graph) Dirichlet gradients.
 * N3-f adds angle-dependent cotan Laplacian-quadratic and mass-weighted
 * thin-plate-style gradients in cotan.ts; seam and curvature objectives remain
 * later work.
 */

import { cross, EPS, len, type Vec3 } from '../math.js';
import { NonDifferentiableError } from '../errors.js';
import type { PolygonMesh } from '../subdivision/types.js';

export interface DiffTriangleMesh {
  vertices: Vec3[];
  triangles: Array<[number, number, number]>;
}

/** Fan-triangulate a polygon mesh for the final display-level energy. */
export function triangleMeshFromPolygonMesh(mesh: PolygonMesh): DiffTriangleMesh {
  const triangles: Array<[number, number, number]> = [];
  for (const face of mesh.faces) {
    for (let i = 1; i + 1 < face.length; i++) triangles.push([face[0]!, face[i]!, face[i + 1]!]);
  }
  return {
    vertices: mesh.vertices.map((point) => [point[0], point[1], point[2]] as Vec3),
    triangles,
  };
}

export interface MeshEnergyEvaluation {
  value: number;
  gradient: Vec3[];
  method: 'analytic';
  differentiable: boolean;
}

function zeroGradient(vertexCount: number): Vec3[] {
  return Array.from({ length: vertexCount }, () => [0, 0, 0] as Vec3);
}

function addScaled(target: Vec3, source: Vec3, scale: number): void {
  target[0] += source[0] * scale;
  target[1] += source[1] * scale;
  target[2] += source[2] * scale;
}

/** Sum of triangle areas, with exact gradients; degenerate triangles are rejected. */
export function triangleAreaGradient(mesh: DiffTriangleMesh): MeshEnergyEvaluation {
  const gradient = zeroGradient(mesh.vertices.length);
  let area = 0;
  for (let t = 0; t < mesh.triangles.length; t++) {
    const [ia, ib, ic] = mesh.triangles[t]!;
    const a = mesh.vertices[ia]!;
    const b = mesh.vertices[ib]!;
    const c = mesh.vertices[ic]!;
    const e1: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const e2: Vec3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const raw = cross(e1, e2);
    const jacobian = len(raw);
    if (jacobian <= EPS) throw new NonDifferentiableError(`triangle ${t} is degenerate; area gradient is undefined`);
    const normal: Vec3 = [raw[0] / jacobian, raw[1] / jacobian, raw[2] / jacobian];
    area += 0.5 * jacobian;
    const e2CrossN = cross(e2, normal);
    const nCrossE1 = cross(normal, e1);
    addScaled(gradient[ia]!, e2CrossN, -0.5);
    addScaled(gradient[ia]!, nCrossE1, -0.5);
    addScaled(gradient[ib]!, e2CrossN, 0.5);
    addScaled(gradient[ic]!, nCrossE1, 0.5);
  }
  return { value: area, gradient, method: 'analytic', differentiable: true };
}

/** 1/2 Σ_unique edge |v_i - v_j|² (unit-weight combinatorial Dirichlet). */
export function graphDirichletGradient(mesh: DiffTriangleMesh): MeshEnergyEvaluation {
  const gradient = zeroGradient(mesh.vertices.length);
  const edges = new Map<string, [number, number]>();
  for (const [a, b, c] of mesh.triangles) {
    for (const [i, j] of [[a, b], [b, c], [c, a]] as const) {
      const lo = Math.min(i, j);
      const hi = Math.max(i, j);
      edges.set(`${lo}:${hi}`, [lo, hi]);
    }
  }
  let energy = 0;
  for (const [i, j] of edges.values()) {
    const delta: Vec3 = [
      mesh.vertices[i]![0] - mesh.vertices[j]![0],
      mesh.vertices[i]![1] - mesh.vertices[j]![1],
      mesh.vertices[i]![2] - mesh.vertices[j]![2],
    ];
    energy += 0.5 * (delta[0] * delta[0] + delta[1] * delta[1] + delta[2] * delta[2]);
    addScaled(gradient[i]!, delta, 1);
    addScaled(gradient[j]!, delta, -1);
  }
  return { value: energy, gradient, method: 'analytic', differentiable: true };
}
