/**
 * N1-c boundary-to-surface seam analysis.
 *
 * For every open-boundary part, tests its boundary vertices and boundary-edge
 * midpoints against all triangles of the other analyzed parts. This catches a
 * boundary that terminates on or near another surface even when there is no
 * matching boundary on the target. It is deliberately a diagnostic, not an
 * intended-adjacency or trim-graph inference.
 *
 * Samples are unique boundary vertices plus unique boundary-edge midpoints.
 * nearFraction is the fraction of those samples within tolerance of the
 * target surface; the closest sample/target point pair defines minDistance.
 */

import { clamp, cross, dot, len, sub, type Vec3 } from '../math.js';
import type { MeshSourceKind } from '../mesh/mesh.js';
import type { MeshAnalysisResult } from './analyze.js';
import { classifyPointInTriangleSoup, type PointContainment } from '../mesh/containment.js';
import { resolveSeamTolerance } from './seam.js';

export interface DdgBoundaryToSurfacePair {
  boundary: string;
  target: string;
  sourceKindBoundary: MeshSourceKind;
  sourceKindTarget: MeshSourceKind;
  minDistance: number;
  closestBoundary: Vec3;
  closestSurface: Vec3;
  /** Angle between the boundary-point normal and the target triangle normal (unoriented). */
  normalAngleDeg: number | null;
  /** Fraction of boundary samples within tolerance of the target triangles. */
  nearFraction: number;
  boundarySamples: number;
  withinTolerance: boolean;
  /** Side test is available only for closed, consistently oriented targets. */
  targetClosed: boolean;
  insideTargetSamples: number | null;
  outsideTargetSamples: number | null;
  ambiguousTargetSamples: number | null;
}

export interface DdgBoundaryToSurfaceReport {
  tolerance: number;
  toleranceSource: 'explicit' | 'scene-diagonal';
  pairs: DdgBoundaryToSurfacePair[];
}

interface BoundarySample {
  position: Vec3;
  normal: Vec3 | null;
}

interface BoundaryPart {
  index: number;
  label: string;
  sourceKind: MeshSourceKind;
  samples: BoundarySample[];
}

interface TargetTriangle {
  a: Vec3;
  b: Vec3;
  c: Vec3;
  normal: Vec3;
}

interface TargetPart {
  index: number;
  label: string;
  sourceKind: MeshSourceKind;
  triangles: TargetTriangle[];
  sideTestAvailable: boolean;
}

function normalizeOrNull(vector: Vec3): Vec3 | null {
  const length = len(vector);
  if (!(length > 1e-12)) return null;
  return [vector[0] / length, vector[1] / length, vector[2] / length];
}

function boundaryVertexNormal(result: MeshAnalysisResult, vertex: number): Vec3 | null {
  const values = result.fields.vertexNormals;
  return normalizeOrNull([values[vertex * 3]!, values[vertex * 3 + 1]!, values[vertex * 3 + 2]!]);
}

function pointAt(p: Vec3, q: Vec3, t: number): Vec3 {
  return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
}

function closestPointOnTriangle(point: Vec3, a: Vec3, b: Vec3, c: Vec3): { point: Vec3; distanceSq: number } {
  const ab = sub(b, a);
  const ac = sub(c, a);
  const ap = sub(point, a);
  const d1 = dot(ab, ap);
  const d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) {
    const diff = sub(point, a);
    return { point: a, distanceSq: dot(diff, diff) };
  }

  const bp = sub(point, b);
  const d3 = dot(ab, bp);
  const d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) {
    const diff = sub(point, b);
    return { point: b, distanceSq: dot(diff, diff) };
  }

  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    const closest = pointAt(a, b, v);
    const diff = sub(point, closest);
    return { point: closest, distanceSq: dot(diff, diff) };
  }

  const cp = sub(point, c);
  const d5 = dot(ab, cp);
  const d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) {
    const diff = sub(point, c);
    return { point: c, distanceSq: dot(diff, diff) };
  }

  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    const closest = pointAt(a, c, w);
    const diff = sub(point, closest);
    return { point: closest, distanceSq: dot(diff, diff) };
  }

  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    const closest = pointAt(b, c, w);
    const diff = sub(point, closest);
    return { point: closest, distanceSq: dot(diff, diff) };
  }

  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  const closest: Vec3 = [
    a[0] + ab[0] * v + ac[0] * w,
    a[1] + ab[1] * v + ac[1] * w,
    a[2] + ab[2] * v + ac[2] * w,
  ];
  const diff = sub(point, closest);
  return { point: closest, distanceSq: dot(diff, diff) };
}

function boundaryParts(results: MeshAnalysisResult[]): BoundaryPart[] {
  const parts: BoundaryPart[] = [];
  for (let index = 0; index < results.length; index++) {
    const result = results[index]!;
    const { mesh, topology } = result;
    const vertexSet = new Set<number>();
    for (const edgeId of topology.boundaryEdgeIds) {
      vertexSet.add(topology.edgeA[edgeId]!);
      vertexSet.add(topology.edgeB[edgeId]!);
    }
    if (vertexSet.size === 0) continue;
    const samples: BoundarySample[] = [];
    for (const vertex of vertexSet) {
      samples.push({
        position: [mesh.positions[vertex * 3]!, mesh.positions[vertex * 3 + 1]!, mesh.positions[vertex * 3 + 2]!],
        normal: boundaryVertexNormal(result, vertex),
      });
    }
    for (const edgeId of topology.boundaryEdgeIds) {
      const a = topology.edgeA[edgeId]!;
      const b = topology.edgeB[edgeId]!;
      const pa: Vec3 = [mesh.positions[a * 3]!, mesh.positions[a * 3 + 1]!, mesh.positions[a * 3 + 2]!];
      const pb: Vec3 = [mesh.positions[b * 3]!, mesh.positions[b * 3 + 1]!, mesh.positions[b * 3 + 2]!];
      const na = boundaryVertexNormal(result, a);
      const nb = boundaryVertexNormal(result, b);
      const midpointNormal = na && nb
        ? normalizeOrNull([na[0] + nb[0], na[1] + nb[1], na[2] + nb[2]])
        : null;
      samples.push({ position: pointAt(pa, pb, 0.5), normal: midpointNormal });
    }
    parts.push({
      index,
      label: result.mesh.label,
      sourceKind: result.mesh.source.kind,
      samples,
    });
  }
  return parts;
}

function targetParts(results: MeshAnalysisResult[]): TargetPart[] {
  const parts: TargetPart[] = [];
  for (let index = 0; index < results.length; index++) {
    const result = results[index]!;
    const triangles: TargetTriangle[] = [];
    for (let offset = 0; offset + 2 < result.mesh.indices.length; offset += 3) {
      const ia = result.mesh.indices[offset]!;
      const ib = result.mesh.indices[offset + 1]!;
      const ic = result.mesh.indices[offset + 2]!;
      const a: Vec3 = [result.mesh.positions[ia * 3]!, result.mesh.positions[ia * 3 + 1]!, result.mesh.positions[ia * 3 + 2]!];
      const b: Vec3 = [result.mesh.positions[ib * 3]!, result.mesh.positions[ib * 3 + 1]!, result.mesh.positions[ib * 3 + 2]!];
      const c: Vec3 = [result.mesh.positions[ic * 3]!, result.mesh.positions[ic * 3 + 1]!, result.mesh.positions[ic * 3 + 2]!];
      const normal = normalizeOrNull(cross(sub(b, a), sub(c, a)));
      if (!normal) continue;
      triangles.push({ a, b, c, normal });
    }
    parts.push({
      index,
      label: result.mesh.label,
      sourceKind: result.mesh.source.kind,
      triangles,
      sideTestAvailable: result.topology.summary.closed && result.topology.summary.manifold && result.topology.summary.inconsistentWindingEdges === 0,
    });
  }
  return parts;
}

/**
 * Analyze boundary-to-surface proximity. If tolerance is omitted, use 0.1% of
 * the combined scene bbox diagonal, matching boundary-to-boundary seams.
 */
export function analyzeBoundaryToSurface(
  results: MeshAnalysisResult[],
  options: { tolerance?: number } = {},
): DdgBoundaryToSurfaceReport {
  const { tolerance, toleranceSource } = resolveSeamTolerance(results, options);
  const toleranceSq = tolerance * tolerance;
  const boundaries = boundaryParts(results);
  const targets = targetParts(results);
  const pairs: DdgBoundaryToSurfacePair[] = [];
  for (const boundary of boundaries) {
    for (const target of targets) {
      if (target.index === boundary.index || target.triangles.length === 0) continue;
      let bestDistanceSq = Infinity;
      let bestSample: BoundarySample | null = null;
      let bestSurface: Vec3 | null = null;
      let bestTargetNormal: Vec3 | null = null;
      let nearCount = 0;
      for (const sample of boundary.samples) {
        let sampleBestSq = Infinity;
        let sampleSurface: Vec3 | null = null;
        let sampleTargetNormal: Vec3 | null = null;
        for (const triangle of target.triangles) {
          const closest = closestPointOnTriangle(sample.position, triangle.a, triangle.b, triangle.c);
          if (closest.distanceSq < sampleBestSq) {
            sampleBestSq = closest.distanceSq;
            sampleSurface = closest.point;
            sampleTargetNormal = triangle.normal;
          }
        }
        if (sampleBestSq <= toleranceSq + 1e-24) nearCount += 1;
        if (sampleBestSq < bestDistanceSq) {
          bestDistanceSq = sampleBestSq;
          bestSample = sample;
          bestSurface = sampleSurface;
          bestTargetNormal = sampleTargetNormal;
        }
      }
      if (!bestSample || !bestSurface || !bestTargetNormal) continue;
      let normalAngleDeg: number | null = null;
      if (bestSample.normal) {
        normalAngleDeg = (Math.acos(clamp(Math.abs(dot(bestSample.normal, bestTargetNormal)), 0, 1)) * 180) / Math.PI;
      }
      let insideTargetSamples: number | null = null;
      let outsideTargetSamples: number | null = null;
      let ambiguousTargetSamples: number | null = null;
      if (target.sideTestAvailable) {
        let inside = 0;
        let outside = 0;
        let ambiguous = 0;
        for (const sample of boundary.samples) {
          const side: PointContainment = classifyPointInTriangleSoup(sample.position, target.triangles);
          if (side === 'inside') inside += 1;
          else if (side === 'outside') outside += 1;
          else ambiguous += 1;
        }
        insideTargetSamples = inside;
        outsideTargetSamples = outside;
        ambiguousTargetSamples = ambiguous;
      }
      pairs.push({
        boundary: boundary.label,
        target: target.label,
        sourceKindBoundary: boundary.sourceKind,
        sourceKindTarget: target.sourceKind,
        minDistance: Math.sqrt(bestDistanceSq),
        closestBoundary: bestSample.position,
        closestSurface: bestSurface,
        normalAngleDeg,
        nearFraction: boundary.samples.length > 0 ? nearCount / boundary.samples.length : 0,
        boundarySamples: boundary.samples.length,
        withinTolerance: bestDistanceSq <= toleranceSq + 1e-24,
        targetClosed: target.sideTestAvailable,
        insideTargetSamples,
        outsideTargetSamples,
        ambiguousTargetSamples,
      });
    }
  }
  pairs.sort((a, b) => a.minDistance - b.minDistance || b.nearFraction - a.nearFraction);
  return { tolerance, toleranceSource, pairs };
}
