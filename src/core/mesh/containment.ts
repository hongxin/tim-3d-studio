/**
 * N1 point-in-closed-mesh helper for boundary side tests.
 *
 * The classifier uses the signed solid-angle sum (generalized winding number)
 * over a consistently oriented, closed triangle mesh. A point strictly inside
 * a consistently oriented closed surface has |winding| ~ 1, outside ~ 0 and a
 * point on the surface is normally near 0.5; the latter is reported as
 * ambiguous rather than forced to one side.
 *
 * The helper assumes a closed, consistently oriented manifold; callers that
 * consume analysis results must check the topology summary before using it.
 * It is a point predicate only: no trim graph, inside/outside fill, ray
 * visibility, or topological conversion is implied.
 */

import { cross, dot, EPS, len, sub, type Vec3 } from '../math.js';
import type { AnalysisMesh } from './mesh.js';

export interface ContainmentTriangle {
  a: Vec3;
  b: Vec3;
  c: Vec3;
}

export type PointContainment = 'inside' | 'outside' | 'ambiguous';

export interface PointContainmentOptions {
  /** |winding| at or above this value is inside (default 0.75). */
  insideThreshold?: number;
  /** |winding| at or below this value is outside (default 0.25). */
  outsideThreshold?: number;
}

function solidAngle(point: Vec3, triangle: ContainmentTriangle): number {
  const a = sub(triangle.a, point);
  const b = sub(triangle.b, point);
  const c = sub(triangle.c, point);
  const la = len(a);
  const lb = len(b);
  const lc = len(c);
  if (!(la > EPS && lb > EPS && lc > EPS)) return Number.NaN;
  const numerator = dot(a, cross(b, c));
  const denominator = la * lb * lc + dot(a, b) * lc + dot(b, c) * la + dot(c, a) * lb;
  return 2 * Math.atan2(numerator, denominator);
}

/** Generalized winding number around `point` (inside ~ ±1, outside ~ 0). */
export function windingNumber(point: Vec3, triangles: readonly ContainmentTriangle[]): number {
  let solidAngleSum = 0;
  for (const triangle of triangles) {
    const angle = solidAngle(point, triangle);
    if (!Number.isFinite(angle)) return Number.NaN;
    solidAngleSum += angle;
  }
  return solidAngleSum / (4 * Math.PI);
}

export function classifyPointInTriangleSoup(
  point: Vec3,
  triangles: readonly ContainmentTriangle[],
  options: PointContainmentOptions = {},
): PointContainment {
  const insideThreshold = options.insideThreshold ?? 0.75;
  const outsideThreshold = options.outsideThreshold ?? 0.25;
  if (!Number.isFinite(insideThreshold) || !Number.isFinite(outsideThreshold) || outsideThreshold >= insideThreshold) {
    throw new Error('containment thresholds must be finite and outsideThreshold < insideThreshold');
  }
  const winding = windingNumber(point, triangles);
  if (!Number.isFinite(winding)) return 'ambiguous';
  const magnitude = Math.abs(winding);
  if (magnitude >= insideThreshold) return 'inside';
  if (magnitude <= outsideThreshold) return 'outside';
  return 'ambiguous';
}

/** Convenience wrapper for an AnalysisMesh; caller must verify closed/oriented topology. */
export function classifyPointInClosedMesh(
  point: Vec3,
  mesh: AnalysisMesh,
  options: PointContainmentOptions = {},
): PointContainment {
  const triangles: ContainmentTriangle[] = [];
  for (let i = 0; i + 2 < mesh.indices.length; i += 3) {
    const ia = mesh.indices[i]!;
    const ib = mesh.indices[i + 1]!;
    const ic = mesh.indices[i + 2]!;
    triangles.push({
      a: [mesh.positions[ia * 3]!, mesh.positions[ia * 3 + 1]!, mesh.positions[ia * 3 + 2]!],
      b: [mesh.positions[ib * 3]!, mesh.positions[ib * 3 + 1]!, mesh.positions[ib * 3 + 2]!],
      c: [mesh.positions[ic * 3]!, mesh.positions[ic * 3 + 1]!, mesh.positions[ic * 3 + 2]!],
    });
  }
  return classifyPointInTriangleSoup(point, triangles, options);
}
