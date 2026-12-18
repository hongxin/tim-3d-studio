/**
 * N1-b boundary seam analysis (P0).
 *
 * Compares the open boundary polylines of analyzed parts. This pass is
 * boundary-to-boundary only; boundary-to-surface is in boundary-surface.ts.
 * Neither pass infers intended adjacency, trims or closes gaps; they complement
 * (rather than replace) Sculta's solid contact graph. Distances are between the tessellated boundaries, so they inherit the
 * source tessellation and STL precision.
 */

import { clamp, dot, len, sub, type Vec3 } from '../math.js';
import type { MeshSourceKind } from '../mesh/mesh.js';
import { meshBounds } from '../mesh/mesh.js';
import type { MeshAnalysisResult } from './analyze.js';

export interface DdgSeamPart {
  label: string;
  sourceKind: MeshSourceKind;
  boundaryEdges: number;
  boundaryVertices: number;
  boundaryLength: number;
}

export interface DdgSeamPair {
  a: string;
  b: string;
  sourceKindA: MeshSourceKind;
  sourceKindB: MeshSourceKind;
  minDistance: number;
  closestA: Vec3;
  closestB: Vec3;
  /** Angle between unoriented boundary normals at the closest points. */
  normalAngleDeg: number | null;
  nearFractionA: number;
  nearFractionB: number;
  withinTolerance: boolean;
}

export interface DdgSeamReport {
  tolerance: number;
  toleranceSource: 'explicit' | 'scene-diagonal';
  parts: DdgSeamPart[];
  pairs: DdgSeamPair[];
}

interface BoundaryEdge {
  a: number;
  b: number;
  pa: Vec3;
  pb: Vec3;
}

interface BoundaryPartData {
  result: MeshAnalysisResult;
  label: string;
  sourceKind: MeshSourceKind;
  vertices: number[];
  edges: BoundaryEdge[];
  length: number;
}

interface SegmentClosest {
  s: number;
  t: number;
  pa: Vec3;
  pb: Vec3;
  distSq: number;
}

const EPS_SQ = 1e-24;

function pointAt(p: Vec3, q: Vec3, t: number): Vec3 {
  return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
}

/** Closest points on two closed segments, with their parameters. */
function closestSegmentSegment(p1: Vec3, q1: Vec3, p2: Vec3, q2: Vec3): SegmentClosest {
  const u = sub(q1, p1);
  const v = sub(q2, p2);
  const w = sub(p1, p2);
  const a = dot(u, u);
  const b = dot(u, v);
  const c = dot(v, v);
  const d = dot(u, w);
  const e = dot(v, w);
  let s = 0;
  let t = 0;
  if (a <= EPS_SQ && c <= EPS_SQ) {
    s = 0;
    t = 0;
  } else if (a <= EPS_SQ) {
    s = 0;
    t = clamp(e / c, 0, 1);
  } else if (c <= EPS_SQ) {
    t = 0;
    s = clamp(-d / a, 0, 1);
  } else {
    const denom = a * c - b * b;
    s = denom > EPS_SQ ? clamp((b * e - c * d) / denom, 0, 1) : 0;
    t = (b * s + e) / c;
    if (t < 0) {
      t = 0;
      s = clamp(-d / a, 0, 1);
    } else if (t > 1) {
      t = 1;
      s = clamp((b - d) / a, 0, 1);
    }
  }
  const pa = pointAt(p1, q1, s);
  const pb = pointAt(p2, q2, t);
  const diff = sub(pa, pb);
  return { s, t, pa, pb, distSq: dot(diff, diff) };
}

function pointSegmentDistanceSq(point: Vec3, edge: BoundaryEdge): number {
  const ab = sub(edge.pb, edge.pa);
  const lengthSq = dot(ab, ab);
  if (lengthSq <= EPS_SQ) {
    const diff = sub(point, edge.pa);
    return dot(diff, diff);
  }
  const t = clamp(dot(sub(point, edge.pa), ab) / lengthSq, 0, 1);
  const closest = pointAt(edge.pa, edge.pb, t);
  const diff = sub(point, closest);
  return dot(diff, diff);
}

function boundaryData(result: MeshAnalysisResult): BoundaryPartData | null {
  const { mesh, topology } = result;
  const edges: BoundaryEdge[] = [];
  const vertexSet = new Set<number>();
  let length = 0;
  for (const edgeId of topology.boundaryEdgeIds) {
    const a = topology.edgeA[edgeId]!;
    const b = topology.edgeB[edgeId]!;
    if (a === b) continue;
    const pa: Vec3 = [mesh.positions[a * 3]!, mesh.positions[a * 3 + 1]!, mesh.positions[a * 3 + 2]!];
    const pb: Vec3 = [mesh.positions[b * 3]!, mesh.positions[b * 3 + 1]!, mesh.positions[b * 3 + 2]!];
    const edgeLength = len(sub(pb, pa));
    if (!(edgeLength > 0)) continue;
    edges.push({ a, b, pa, pb });
    vertexSet.add(a);
    vertexSet.add(b);
    length += edgeLength;
  }
  if (edges.length === 0) return null;
  return {
    result,
    label: result.mesh.label,
    sourceKind: result.mesh.source.kind,
    vertices: [...vertexSet],
    edges,
    length,
  };
}

function combinedDiagonal(results: MeshAnalysisResult[]): number {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const result of results) {
    const bounds = meshBounds(result.mesh);
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k]!, bounds.min[k]!);
      max[k] = Math.max(max[k]!, bounds.max[k]!);
    }
  }
  if (!Number.isFinite(min[0]) || !Number.isFinite(max[0])) return 0;
  return Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
}

/**
 * Resolve the shared seam tolerance: an explicit non-negative number or 0.1%
 * of the combined scene bounding-box diagonal.
 */
export function resolveSeamTolerance(
  results: MeshAnalysisResult[],
  options: { tolerance?: number } = {},
): { tolerance: number; toleranceSource: 'explicit' | 'scene-diagonal' } {
  if (options.tolerance !== undefined) {
    const tolerance = Number(options.tolerance);
    if (!Number.isFinite(tolerance) || tolerance < 0) throw new Error('Seam tolerance must be a finite non-negative number');
    return { tolerance, toleranceSource: 'explicit' };
  }
  const diagonal = combinedDiagonal(results);
  return { tolerance: Math.max(diagonal * 1e-3, 0), toleranceSource: 'scene-diagonal' };
}

function interpolatedNormal(result: MeshAnalysisResult, edge: BoundaryEdge, t: number): Vec3 | null {
  const a = result.fields.vertexNormals;
  const na: Vec3 = [a[edge.a * 3]!, a[edge.a * 3 + 1]!, a[edge.a * 3 + 2]!];
  const nb: Vec3 = [a[edge.b * 3]!, a[edge.b * 3 + 1]!, a[edge.b * 3 + 2]!];
  const mixed = pointAt(na, nb, clamp(t, 0, 1));
  const length = len(mixed);
  return length > 1e-12 ? [mixed[0] / length, mixed[1] / length, mixed[2] / length] : null;
}

/**
 * Compute boundary-to-boundary seam candidates between analyzed parts.
 * If tolerance is omitted, use 0.1% of the combined scene bbox diagonal.
 */
export function analyzeSeams(
  results: MeshAnalysisResult[],
  options: { tolerance?: number } = {},
): DdgSeamReport {
  const { tolerance, toleranceSource } = resolveSeamTolerance(results, options);
  const toleranceSq = tolerance * tolerance;
  const parts: DdgSeamPart[] = [];
  const withBoundary: BoundaryPartData[] = [];
  for (const result of results) {
    const data = boundaryData(result);
    if (!data) continue;
    withBoundary.push(data);
    parts.push({
      label: data.label,
      sourceKind: data.sourceKind,
      boundaryEdges: data.edges.length,
      boundaryVertices: data.vertices.length,
      boundaryLength: data.length,
    });
  }
  const pairs: DdgSeamPair[] = [];
  for (let i = 0; i < withBoundary.length; i++) {
    const left = withBoundary[i]!;
    for (let j = i + 1; j < withBoundary.length; j++) {
      const right = withBoundary[j]!;
      let best: SegmentClosest | null = null;
      let bestLeft: BoundaryEdge | null = null;
      let bestRight: BoundaryEdge | null = null;
      for (const edgeLeft of left.edges) {
        for (const edgeRight of right.edges) {
          const candidate = closestSegmentSegment(edgeLeft.pa, edgeLeft.pb, edgeRight.pa, edgeRight.pb);
          if (!best || candidate.distSq < best.distSq) {
            best = candidate;
            bestLeft = edgeLeft;
            bestRight = edgeRight;
          }
        }
      }
      if (!best || !bestLeft || !bestRight) continue;
      const withinTolerance = best.distSq <= toleranceSq + 1e-24;
      let nearFractionA = 0;
      let nearFractionB = 0;
      if (withinTolerance) {
        let countA = 0;
        for (const vertex of left.vertices) {
          const point: Vec3 = [left.result.mesh.positions[vertex * 3]!, left.result.mesh.positions[vertex * 3 + 1]!, left.result.mesh.positions[vertex * 3 + 2]!];
          for (const edge of right.edges) {
            if (pointSegmentDistanceSq(point, edge) <= toleranceSq + 1e-24) {
              countA += 1;
              break;
            }
          }
        }
        let countB = 0;
        for (const vertex of right.vertices) {
          const point: Vec3 = [right.result.mesh.positions[vertex * 3]!, right.result.mesh.positions[vertex * 3 + 1]!, right.result.mesh.positions[vertex * 3 + 2]!];
          for (const edge of left.edges) {
            if (pointSegmentDistanceSq(point, edge) <= toleranceSq + 1e-24) {
              countB += 1;
              break;
            }
          }
        }
        nearFractionA = left.vertices.length > 0 ? countA / left.vertices.length : 0;
        nearFractionB = right.vertices.length > 0 ? countB / right.vertices.length : 0;
      }
      const normalA = interpolatedNormal(left.result, bestLeft, best.s);
      const normalB = interpolatedNormal(right.result, bestRight, best.t);
      let normalAngleDeg: number | null = null;
      if (normalA && normalB) {
        // Surfaces may be oriented independently; compare unoriented normals.
        const aligned = Math.abs(dot(normalA, normalB));
        normalAngleDeg = (Math.acos(clamp(aligned, 0, 1)) * 180) / Math.PI;
      }
      pairs.push({
        a: left.label,
        b: right.label,
        sourceKindA: left.sourceKind,
        sourceKindB: right.sourceKind,
        minDistance: Math.sqrt(best.distSq),
        closestA: best.pa,
        closestB: best.pb,
        normalAngleDeg,
        nearFractionA,
        nearFractionB,
        withinTolerance,
      });
    }
  }
  pairs.sort((x, y) => x.minDistance - y.minDistance);
  return { tolerance, toleranceSource, parts, pairs };
}
