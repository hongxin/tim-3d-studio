/**
 * N3-f: differentiable orthographic silhouette-sample Chamfer objective.
 *
 * The silhouette is the set of mesh edges separating front-facing and
 * back-facing triangles; optionally, open-boundary edges are included. Each
 * silhouette edge contributes evenly spaced samples. The energy is a one-sided
 * Chamfer distance from those projected samples to a supplied set of 2D target
 * points:
 *
 *   E(P) = 1/2 * sum_samples w_s * min_t ||proj(P_s) - q_t||^2.
 *
 * The nearest target assignment is held locally fixed, as in a standard
 * Chamfer objective. The gradient differentiates the orthographic projection
 * and the edge interpolation. Visibility signs and the silhouette edge set are
 * treated as locally constant; this is a silhouette-sample objective, not a
 * pixel rasterizer or a full differentiable renderer. Degenerate triangles,
 * empty target sets, and zero-silhouette meshes are rejected explicitly.
 */

import { cross, dot, len, normalize, sub, type Vec3 } from '../math.js';
import { NonDifferentiableError } from '../errors.js';
import type { DiffTriangleMesh, MeshEnergyEvaluation } from './mesh.js';

export type Point2 = [number, number];

export interface OrthographicCamera {
  /** Projection-plane basis vectors in world space. */
  right: Vec3;
  up: Vec3;
  /** Optional 2D scale and offset; defaults are 1 and [0,0]. */
  scale?: number;
  offset?: Point2;
}

export interface SilhouetteOptions {
  /** Include open-boundary edges as silhouette candidates (default true). */
  includeBoundary?: boolean;
  /** Evenly spaced samples per silhouette edge (integer 1..8, default 1). */
  samplesPerEdge?: number;
}

interface EdgeHit {
  triangle: number;
  front: boolean;
}

interface Sample {
  a: number;
  b: number;
  t: number;
}

interface CameraBasis {
  right: Vec3;
  up: Vec3;
  view: Vec3;
  scale: number;
  offset: Point2;
}

function edgeKey(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function cameraBasis(camera: OrthographicCamera): CameraBasis {
  const rightRaw = camera.right;
  const upRaw = camera.up;
  if (!(len(rightRaw) > 1e-12) || !(len(upRaw) > 1e-12)) {
    throw new NonDifferentiableError('silhouette camera right and up must be nonzero');
  }
  const right = normalize(rightRaw);
  const up = normalize(upRaw);
  if (!Number.isFinite(right[0]) || !Number.isFinite(up[0])) {
    throw new NonDifferentiableError('silhouette camera basis must be finite');
  }
  const view = normalize(cross(right, up));
  if (!Number.isFinite(view[0]) || Math.hypot(view[0], view[1], view[2]) <= 1e-12) {
    throw new NonDifferentiableError('silhouette camera right and up must not be parallel or zero');
  }
  const scale = camera.scale ?? 1;
  const offset = camera.offset ?? [0, 0];
  if (!Number.isFinite(scale) || scale === 0) throw new NonDifferentiableError('silhouette camera scale must be finite and nonzero');
  if (!Number.isFinite(offset[0]) || !Number.isFinite(offset[1])) throw new NonDifferentiableError('silhouette camera offset must be finite');
  return { right, up, view, scale, offset };
}

function project(point: Vec3, basis: CameraBasis): Point2 {
  return [
    basis.scale * dot(point, basis.right) + basis.offset[0],
    basis.scale * dot(point, basis.up) + basis.offset[1],
  ];
}

function samplePoints(mesh: DiffTriangleMesh, camera: OrthographicCamera, options: SilhouetteOptions, basis: CameraBasis): Sample[] {
  if (!Number.isInteger(options.samplesPerEdge ?? 1) || (options.samplesPerEdge ?? 1) < 1 || (options.samplesPerEdge ?? 1) > 8) {
    throw new NonDifferentiableError('samplesPerEdge must be an integer between 1 and 8');
  }
  const samplesPerEdge = options.samplesPerEdge ?? 1;
  const includeBoundary = options.includeBoundary !== false;
  const edgeMap = new Map<string, EdgeHit[]>();
  for (let triangle = 0; triangle < mesh.triangles.length; triangle++) {
    const indices = mesh.triangles[triangle]!;
    const a = mesh.vertices[indices[0]!]!;
    const b = mesh.vertices[indices[1]!]!;
    const c = mesh.vertices[indices[2]!]!;
    const raw = cross(sub(b, a), sub(c, a));
    const doubleArea = Math.hypot(raw[0], raw[1], raw[2]);
    if (!(doubleArea > 1e-12)) {
      throw new NonDifferentiableError(`triangle ${triangle} is degenerate; silhouette gradient is undefined`);
    }
    const front = dot(raw, basis.view) > 0;
    const triEdges: Array<[number, number]> = [[indices[0]!, indices[1]!], [indices[1]!, indices[2]!], [indices[2]!, indices[0]!]];
    for (const [i, j] of triEdges) {
      const key = edgeKey(i, j);
      const list = edgeMap.get(key) ?? [];
      list.push({ triangle, front });
      edgeMap.set(key, list);
    }
  }
  const samples: Sample[] = [];
  for (const [key, hits] of edgeMap) {
    let candidate = false;
    if (hits.length === 1) candidate = includeBoundary;
    else if (hits.length === 2) candidate = hits[0]!.front !== hits[1]!.front;
    else throw new NonDifferentiableError(`edge ${key} has more than two incident triangles; silhouette is undefined`);
    if (!candidate) continue;
    const [a, b] = key.split(':').map(Number) as [number, number];
    for (let k = 0; k < samplesPerEdge; k++) samples.push({ a, b, t: (k + 0.5) / samplesPerEdge });
  }
  if (samples.length === 0) throw new NonDifferentiableError('mesh has no silhouette samples for this camera');
  return samples;
}

function projectedSample(mesh: DiffTriangleMesh, sample: Sample, basis: CameraBasis): Point2 {
  const a = mesh.vertices[sample.a]!;
  const b = mesh.vertices[sample.b]!;
  const point: Vec3 = [
    a[0] + (b[0] - a[0]) * sample.t,
    a[1] + (b[1] - a[1]) * sample.t,
    a[2] + (b[2] - a[2]) * sample.t,
  ];
  return project(point, basis);
}

/** Project the silhouette sample points without evaluating a target loss. */
export function orthographicSilhouetteSamplePoints(
  mesh: DiffTriangleMesh,
  camera: OrthographicCamera,
  options: SilhouetteOptions = {},
): Point2[] {
  const basis = cameraBasis(camera);
  const samples = samplePoints(mesh, camera, options, basis);
  return samples.map((sample) => projectedSample(mesh, sample, basis));
}

/**
 * One-sided silhouette-to-target Chamfer energy and its analytic gradient wrt
 * mesh vertices. The target points are 2D coordinates in the camera plane.
 * Nearest-target assignments are held locally fixed.
 */
export function orthographicSilhouetteChamferGradient(
  mesh: DiffTriangleMesh,
  camera: OrthographicCamera,
  targets: readonly Point2[],
  options: SilhouetteOptions = {},
): MeshEnergyEvaluation {
  if (!Array.isArray(targets) || targets.length === 0) throw new NonDifferentiableError('silhouette target point set must not be empty');
  for (let i = 0; i < targets.length; i++) {
    const target = targets[i]!;
    if (!Number.isFinite(target[0]) || !Number.isFinite(target[1])) throw new NonDifferentiableError(`silhouette target ${i} must be finite`);
  }
  const basis = cameraBasis(camera);
  const samples = samplePoints(mesh, camera, options, basis);
  const weight = 1 / (options.samplesPerEdge ?? 1);
  const gradient = Array.from({ length: mesh.vertices.length }, () => [0, 0, 0] as Vec3);
  let energy = 0;
  for (const sample of samples) {
    const point = projectedSample(mesh, sample, basis);
    let nearest = targets[0]!;
    let bestDistance = Infinity;
    for (const target of targets) {
      const dx = point[0] - target[0];
      const dy = point[1] - target[1];
      const distance = dx * dx + dy * dy;
      if (distance < bestDistance) {
        bestDistance = distance;
        nearest = target;
      }
    }
    energy += 0.5 * weight * bestDistance;
    const dx = point[0] - nearest[0];
    const dy = point[1] - nearest[1];
    const gx = 0.5 * weight * 2 * dx * basis.scale;
    const gy = 0.5 * weight * 2 * dy * basis.scale;
    for (let axis = 0; axis < 3; axis++) {
      gradient[sample.a]![axis] += (1 - sample.t) * (gx * basis.right[axis]! + gy * basis.up[axis]!);
      gradient[sample.b]![axis] += sample.t * (gx * basis.right[axis]! + gy * basis.up[axis]!);
    }
  }
  return { value: energy, gradient, method: 'analytic', differentiable: true };
}
