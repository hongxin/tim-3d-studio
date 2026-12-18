/**
 * N3-f: differentiable boundary-seam sample Chamfer objective.
 *
 * For a fixed-topology triangle mesh, every open-boundary edge is sampled at a
 * requested number of interior parameters. The energy is the one-sided,
 * unweighted squared distance from those samples to supplied target points:
 *
 *     E(P) = 1/2 sum_{boundary samples s} ||p_s(P) - nearestTarget(p_s(P))||^2.
 *
 * Nearest-target assignments are held locally fixed for the derivative; this
 * is a standard local Chamfer linearization, not a global correspondence or a
 * target-surface projection. The gradient flows through the edge interpolation
 * to the two endpoints. It is a fitting primitive for seam work; it does not
 * trim, close, re-pair or change topology.
 */

import { EPS, len, sub, type Vec3 } from '../math.js';
import { NonDifferentiableError } from '../errors.js';
import type { DiffTriangleMesh, MeshEnergyEvaluation } from './mesh.js';

export interface BoundarySeamOptions {
  /** Interior samples per boundary edge, integer 1..8 (default 1: the midpoint). */
  samplesPerEdge?: number;
}

function edgeKey(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function zeroGradient(count: number): Vec3[] {
  return Array.from({ length: count }, () => [0, 0, 0] as Vec3);
}

function addScaled(target: Vec3, source: Vec3, factor: number): void {
  target[0] += source[0] * factor;
  target[1] += source[1] * factor;
  target[2] += source[2] * factor;
}

function nearestTarget(point: Vec3, targets: readonly Vec3[]): { target: Vec3; distanceSq: number } {
  let best = targets[0]!;
  let bestDistance = Infinity;
  for (const target of targets) {
    const dx = point[0] - target[0];
    const dy = point[1] - target[1];
    const dz = point[2] - target[2];
    const distanceSq = dx * dx + dy * dy + dz * dz;
    if (distanceSq < bestDistance) {
      bestDistance = distanceSq;
      best = target;
    }
  }
  return { target: best, distanceSq: bestDistance };
}

export function boundarySeamChamferGradient(
  mesh: DiffTriangleMesh,
  targets: readonly Vec3[],
  options: BoundarySeamOptions = {},
): MeshEnergyEvaluation {
  const samplesPerEdge = options.samplesPerEdge ?? 1;
  if (!Number.isInteger(samplesPerEdge) || samplesPerEdge < 1 || samplesPerEdge > 8) {
    throw new NonDifferentiableError('samplesPerEdge must be an integer from 1 through 8');
  }
  if (targets.length === 0) throw new NonDifferentiableError('boundary seam gradient needs at least one target point');
  for (const target of targets) {
    if (!(Number.isFinite(target[0]) && Number.isFinite(target[1]) && Number.isFinite(target[2]))) {
      throw new NonDifferentiableError('boundary seam target points must be finite [x,y,z] triples');
    }
  }

  // Reject degenerate triangles globally (the seam objective itself only
  // needs edges, but a degenerate face makes the fixed topology ill-defined).
  for (let triangle = 0; triangle < mesh.triangles.length; triangle++) {
    const [a, b, c] = mesh.triangles[triangle]!;
    const ab = sub(mesh.vertices[b]!, mesh.vertices[a]!);
    const ac = sub(mesh.vertices[c]!, mesh.vertices[a]!);
    const raw = [
      ab[1] * ac[2] - ab[2] * ac[1],
      ab[2] * ac[0] - ab[0] * ac[2],
      ab[0] * ac[1] - ab[1] * ac[0],
    ] as Vec3;
    if (!(len(raw) > EPS)) {
      throw new NonDifferentiableError(`triangle ${triangle} is degenerate; boundary seam gradient is undefined`);
    }
  }

  const edgeCounts = new Map<string, { a: number; b: number; count: number }>();
  for (const [a, b, c] of mesh.triangles) {
    for (const [i, j] of [[a, b], [b, c], [c, a]] as const) {
      const key = edgeKey(i, j);
      const record = edgeCounts.get(key);
      if (record) record.count++;
      else edgeCounts.set(key, { a: Math.min(i, j), b: Math.max(i, j), count: 1 });
    }
  }
  for (const record of edgeCounts.values()) {
    if (record.count > 2) {
      throw new NonDifferentiableError(`boundary seam gradient requires a manifold mesh edge; ${record.a}-${record.b} has ${record.count} incident triangles`);
    }
  }
  const boundaryEdges = [...edgeCounts.values()].filter((record) => record.count === 1);
  if (boundaryEdges.length === 0) {
    throw new NonDifferentiableError('boundary seam gradient requires at least one open-boundary edge');
  }

  const gradient = zeroGradient(mesh.vertices.length);
  let energy = 0;
  for (const edge of boundaryEdges) {
    const pa = mesh.vertices[edge.a]!;
    const pb = mesh.vertices[edge.b]!;
    for (let sample = 0; sample < samplesPerEdge; sample++) {
      const t = (sample + 0.5) / samplesPerEdge;
      const point: Vec3 = [
        pa[0] + (pb[0] - pa[0]) * t,
        pa[1] + (pb[1] - pa[1]) * t,
        pa[2] + (pb[2] - pa[2]) * t,
      ];
      const nearest = nearestTarget(point, targets);
      const delta = sub(point, nearest.target);
      energy += 0.5 * nearest.distanceSq;
      addScaled(gradient[edge.a]!, delta, 1 - t);
      addScaled(gradient[edge.b]!, delta, t);
    }
  }
  return { value: energy, gradient, method: 'analytic', differentiable: true };
}
