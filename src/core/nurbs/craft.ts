/**
 * NURBS craft diagnostics and analytic seam-continuity graph (Craft Graph).
 *
 * The system already had exact per-surface NURBS evaluation and mesh-level DDG
 * seam diagnostics. This module adds the missing surface-craft layer described
 * by the Rhino Level 2 training notes: parameter-domain facts, rational-weight
 * facts, and analytic G0/G1/G2 checks between NURBS boundary curves. It is
 * read-only and never creates a derived mesh: positions, normals and first/
 * second derivatives come from the exact rational evaluator.
 *
 * Semantics:
 * - G0 is the symmetric nearest-point distance between two sampled boundary
 *   curves (source->target and target->source, refined by 1D search).
 * - G1 reports both the oriented normal angle and the unoriented tangent-plane
 *   angle, so an orientation conflict is not mistaken for a tangent break.
 * - G2 is compared only for G0/G1-continuous pairs. It compares directional
 *   normal curvatures in a common tangent basis using the second fundamental
 *   form, rather than substituting scalar Gaussian/mean curvature. Normals
 *   that are opposite are aligned by sign for the curvature comparison.
 *
 * Limits:
 * - No trim graph, no self-intersection detection, no automated MatchSrf; the
 *   graph reports measurements and bounded craft hints for an agent.
 * - The nearest relation for every open boundary is kept separately from
 *   within-tolerance seams, because real models (case07) have wide untrimmed
 *   gaps. A large gap is not silently treated as "no seam".
 */

import {
  createSurfaceEvaluator,
  surfaceClosed,
  surfaceDomainU,
  surfaceDomainV,
  surfaceQuality,
  type NurbsSurface,
  type SurfaceEval,
  type SurfaceEvaluator,
} from './surface.js';
import { cross, dot, len, normalize, sub, type Vec3 } from '../math.js';
import type { Unit } from '../document.js';

export const NURBS_CRAFT_SCHEMA = 'tim3d.nurbs-craft/1';

export type NurbsBoundaryEdge = 'u0' | 'u1' | 'v0' | 'v1';
export type NurbsBoundaryStatus = 'open' | 'closed' | 'collapsed';

export interface NurbsCraftSurfaceInput {
  id: string;
  name: string;
  visible: boolean;
  surface: NurbsSurface;
}

export interface NurbsBoundaryFact {
  edge: NurbsBoundaryEdge;
  status: NurbsBoundaryStatus;
  /** Sampled boundary polyline length in document units; zero for collapsed boundaries. */
  length: number;
}

export interface NurbsCraftFacts {
  id: string;
  name: string;
  visible: boolean;
  degree: { u: number; v: number };
  controlNet: { u: number; v: number };
  spans: { u: number; v: number };
  knotSpans: { u: { min: number; max: number }; v: { min: number; max: number } };
  continuity: { u: number; v: number };
  rational: boolean;
  weights: { min: number; max: number; ratio: number };
  closed: { u: boolean; v: boolean };
  boundaries: NurbsBoundaryFact[];
  area: number;
  bbox: { min: Vec3; max: Vec3; size: Vec3 };
  gaussian: { min: number; max: number; mean: number; maxAbs: number; samples: number };
  meanCurvature: { min: number; max: number; mean: number; maxAbs: number; samples: number };
  degenerateSamples: number;
}

export interface NurbsBoundaryRef {
  surface: string;
  edge: NurbsBoundaryEdge;
}

export interface NurbsGapStats {
  mean: number;
  rms: number;
  max: number;
  samples: number;
}

export interface NurbsG1Stats {
  maxOrientedNormalAngleDeg: number;
  maxTangentPlaneAngleDeg: number;
  meanTangentPlaneAngleDeg: number;
  withinG1: boolean;
  samples: number;
  oppositeOrientationSamples: number;
}

export interface NurbsG2Stats {
  maxAbsNormalCurvatureMismatch: number;
  rmsNormalCurvatureMismatch: number;
  correspondences: number;
  directions: number;
  samples: number;
}

export interface NurbsCraftRelation {
  a: NurbsBoundaryRef;
  b: NurbsBoundaryRef;
  /** True when this is the nearest boundary partner for at least one endpoint. */
  nearest: boolean;
  withinTolerance: boolean;
  gap: {
    forward: NurbsGapStats;
    backward: NurbsGapStats;
    mean: number;
    rms: number;
    max: number;
  };
  g1: NurbsG1Stats | null;
  g2: NurbsG2Stats | null;
  notes: string[];
}

export interface NurbsCraftSeamGraph {
  tolerance: number;
  toleranceSource: 'explicit' | 'scene-diagonal';
  g1ToleranceDeg: number;
  boundarySamples: number;
  coarseSamples: number;
  searchSamples: number;
  openBoundaryCount: number;
  closedBoundaryCount: number;
  collapsedBoundaryCount: number;
  withinToleranceCount: number;
  /** Largest spacing between consecutive final boundary samples across all open boundaries. */
  maxBoundarySampleSpacing: number;
  /** True when sample spacing is at most 2x G0 tolerance (or there are no open boundaries). */
  samplingAdequate: boolean;
  relations: NurbsCraftRelation[];
}

export interface NurbsCraftAnalysis {
  facts: NurbsCraftFacts[];
  seamGraph: NurbsCraftSeamGraph;
  suggestions: string[];
}

export interface NurbsCraftSessionReport extends NurbsCraftAnalysis {
  schema: typeof NURBS_CRAFT_SCHEMA;
  title: string;
  revision: number;
  unit: Unit;
}

export interface NurbsCraftOptions {
  /** G0 seam tolerance in document units. Default: 0.1% of the combined surface bbox diagonal. */
  tolerance?: number;
  /** Maximum unoriented normal-angle deviation treated as G1 (degrees, default 1). */
  g1ToleranceDeg?: number;
  /** Boundary samples used for final metrics (default 65). */
  boundarySamples?: number;
  /** Coarse boundary samples used only to screen candidate pairs (default 33). */
  coarseSamples?: number;
  /** Coarse samples used to bracket each nearest-point search (default 129). */
  searchSamples?: number;
}

const EDGES: readonly NurbsBoundaryEdge[] = ['u0', 'u1', 'v0', 'v1'];
const DIRECTIONAL_DIRECTIONS = 8;

interface BoundaryRuntime {
  surfaceIndex: number;
  edge: NurbsBoundaryEdge;
  evaluator: SurfaceEvaluator;
  facts: NurbsBoundaryFact;
  surface: NurbsCraftSurfaceInput;
  coarsePoints: Vec3[];
  searchParams: number[];
  searchPoints: Vec3[];
  samplingSpacing: number;
}

interface SurfaceRuntime {
  input: NurbsCraftSurfaceInput;
  evaluator: SurfaceEvaluator;
  facts: NurbsCraftFacts;
}

interface LocalGeometry {
  su: Vec3;
  sv: Vec3;
  normal: Vec3;
  E: number;
  F: number;
  G: number;
  L: number;
  M: number;
  N: number;
}

interface Correspondence {
  source: SurfaceEval;
  target: SurfaceEval;
  distance: number;
  sourceT: number;
  targetT: number;
}

interface CoarsePair {
  a: BoundaryRuntime;
  b: BoundaryRuntime;
  coarseMax: number;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function sampleParams(count: number): number[] {
  if (count <= 1) return [0.5];
  return Array.from({ length: count }, (_, index) => index / (count - 1));
}


function spanFacts(knots: readonly number[], degree: number, controlCount: number): { spans: number; min: number; max: number } {
  const lo = knots[degree]!;
  const hi = knots[controlCount]!;
  const unique: number[] = [];
  for (const knot of knots) {
    if (knot < lo - 1e-12 || knot > hi + 1e-12) continue;
    if (!unique.some((value) => Math.abs(value - knot) <= 1e-12)) unique.push(knot);
  }
  unique.sort((a, b) => a - b);
  const lengths: number[] = [];
  for (let index = 0; index + 1 < unique.length; index++) {
    const length = unique[index + 1]! - unique[index]!;
    if (length > 1e-12) lengths.push(length);
  }
  return {
    spans: lengths.length,
    min: lengths.length ? Math.min(...lengths) : 0,
    max: lengths.length ? Math.max(...lengths) : 0,
  };
}

function boundaryParam(surface: NurbsSurface, edge: NurbsBoundaryEdge, t: number): [number, number] {
  const [u0, u1] = surfaceDomainU(surface);
  const [v0, v1] = surfaceDomainV(surface);
  const s = clamp01(t);
  if (edge === 'u0') return [u0, v0 + (v1 - v0) * s];
  if (edge === 'u1') return [u1, v0 + (v1 - v0) * s];
  if (edge === 'v0') return [u0 + (u1 - u0) * s, v0];
  return [u0 + (u1 - u0) * s, v1];
}

function boundaryEval(evaluator: SurfaceEvaluator, surface: NurbsSurface, edge: NurbsBoundaryEdge, t: number): SurfaceEval {
  const [u, v] = boundaryParam(surface, edge, t);
  return evaluator.eval(u, v);
}

function boundaryLength(evaluator: SurfaceEvaluator, surface: NurbsSurface, edge: NurbsBoundaryEdge, samples = 17): number {
  let total = 0;
  let previous = boundaryEval(evaluator, surface, edge, 0).point;
  for (let index = 1; index < samples; index++) {
    const point = boundaryEval(evaluator, surface, edge, index / (samples - 1)).point;
    total += len(sub(point, previous));
    previous = point;
  }
  return total;
}

function boundaryFacts(
  surface: NurbsSurface,
  evaluator: SurfaceEvaluator,
  closed: { u: boolean; v: boolean },
  collapseTolerance: number,
): NurbsBoundaryFact[] {
  return EDGES.map((edge) => {
    const length = boundaryLength(evaluator, surface, edge);
    const directionClosed = edge === 'u0' || edge === 'u1' ? closed.u : closed.v;
    const status: NurbsBoundaryStatus = length <= collapseTolerance ? 'collapsed' : directionClosed ? 'closed' : 'open';
    return { edge, status, length };
  });
}

function surfaceFacts(input: NurbsCraftSurfaceInput, evaluator: SurfaceEvaluator): { facts: NurbsCraftFacts; closed: { u: boolean; v: boolean } } {
  const quality = surfaceQuality(input.surface);
  const surface = input.surface;
  const closedU = surfaceClosed(surface, 'u');
  const closedV = surfaceClosed(surface, 'v');
  const weights = surface.weights.flat();
  const minWeight = Math.min(...weights);
  const maxWeight = Math.max(...weights);
  const ratio = minWeight > 0 ? maxWeight / minWeight : 1;
  const rational = maxWeight - minWeight > Math.max(1e-12, Math.abs(maxWeight) * 1e-9);
  const spansU = spanFacts(surface.knotsU, surface.degreeU, surface.controlPoints.length);
  const spansV = spanFacts(surface.knotsV, surface.degreeV, surface.controlPoints[0]!.length);
  const collapseTolerance = Math.max(1e-7, Math.max(...quality.size) * 1e-6);
  const boundaries = boundaryFacts(surface, evaluator, { u: closedU, v: closedV }, collapseTolerance);
  return {
    facts: {
      id: input.id,
      name: input.name,
      visible: input.visible,
      degree: { u: surface.degreeU, v: surface.degreeV },
      controlNet: quality.controlNet,
      spans: { u: spansU.spans, v: spansV.spans },
      knotSpans: {
        u: { min: spansU.min, max: spansU.max },
        v: { min: spansV.min, max: spansV.max },
      },
      continuity: { u: quality.continuityU.min, v: quality.continuityV.min },
      rational,
      weights: { min: minWeight, max: maxWeight, ratio },
      closed: { u: closedU, v: closedV },
      boundaries,
      area: quality.area,
      bbox: { min: [...quality.bboxMin] as Vec3, max: [...quality.bboxMax] as Vec3, size: [...quality.size] as Vec3 },
      gaussian: { ...quality.gaussian },
      meanCurvature: { ...quality.meanCurvature },
      degenerateSamples: quality.degenerateSamples,
    },
    closed: { u: closedU, v: closedV },
  };
}

function boundaryRef(boundary: BoundaryRuntime): NurbsBoundaryRef {
  return { surface: boundary.surface.name, edge: boundary.edge };
}

function distanceSquared(a: Vec3, b: Vec3): number {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  return dx * dx + dy * dy + dz * dz;
}

function nearestParams(boundary: BoundaryRuntime, point: Vec3): { t: number; distance: number } {
  const params = boundary.searchParams;
  const points = boundary.searchPoints;
  let bestIndex = 0;
  let bestDistance = Infinity;
  for (let index = 0; index < points.length; index++) {
    const distance = distanceSquared(points[index]!, point);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestIndex = index;
    }
  }
  let left = params[Math.max(0, bestIndex - 1)]!;
  let right = params[Math.min(params.length - 1, bestIndex + 1)]!;
  const phi = (Math.sqrt(5) - 1) / 2;
  let x1 = right - phi * (right - left);
  let x2 = left + phi * (right - left);
  let f1 = distanceSquared(boundaryEval(boundary.evaluator, boundary.surface.surface, boundary.edge, x1).point, point);
  let f2 = distanceSquared(boundaryEval(boundary.evaluator, boundary.surface.surface, boundary.edge, x2).point, point);
  for (let iteration = 0; iteration < 28; iteration++) {
    if (f1 < f2) {
      right = x2;
      x2 = x1;
      f2 = f1;
      x1 = right - phi * (right - left);
      f1 = distanceSquared(boundaryEval(boundary.evaluator, boundary.surface.surface, boundary.edge, x1).point, point);
    } else {
      left = x1;
      x1 = x2;
      f1 = f2;
      x2 = left + phi * (right - left);
      f2 = distanceSquared(boundaryEval(boundary.evaluator, boundary.surface.surface, boundary.edge, x2).point, point);
    }
  }
  const t = clamp01((left + right) / 2);
  const refined = distanceSquared(boundaryEval(boundary.evaluator, boundary.surface.surface, boundary.edge, t).point, point);
  return bestDistance < refined ? { t: params[bestIndex]!, distance: Math.sqrt(bestDistance) } : { t, distance: Math.sqrt(refined) };
}

function coverage(distances: readonly number[]): NurbsGapStats {
  let sum = 0;
  let sumSquares = 0;
  let maximum = 0;
  for (const distance of distances) {
    sum += distance;
    sumSquares += distance * distance;
    maximum = Math.max(maximum, distance);
  }
  const samples = distances.length;
  return {
    mean: samples ? sum / samples : 0,
    rms: samples ? Math.sqrt(sumSquares / samples) : 0,
    max: maximum,
    samples,
  };
}

function directionalMatches(source: BoundaryRuntime, target: BoundaryRuntime, samples: number): Correspondence[] {
  const params = sampleParams(samples);
  const result: Correspondence[] = [];
  for (const t of params) {
    const sourceEval = boundaryEval(source.evaluator, source.surface.surface, source.edge, t);
    const nearest = nearestParams(target, sourceEval.point);
    const targetEval = boundaryEval(target.evaluator, target.surface.surface, target.edge, nearest.t);
    result.push({ source: sourceEval, target: targetEval, distance: nearest.distance, sourceT: t, targetT: nearest.t });
  }
  return result;
}

function localGeometry(evaluation: SurfaceEval): LocalGeometry | null {
  const normal = evaluation.normal;
  if (!normal || evaluation.degenerate) return null;
  const { su, sv } = evaluation;
  const E = dot(su, su);
  const F = dot(su, sv);
  const G = dot(sv, sv);
  const det = E * G - F * F;
  if (!(det > 1e-18)) return null;
  return {
    su,
    sv,
    normal,
    E,
    F,
    G,
    L: dot(evaluation.suu, normal),
    M: dot(evaluation.suv, normal),
    N: dot(evaluation.svv, normal),
  };
}

function tangentBasis(geometry: LocalGeometry): [Vec3, Vec3] | null {
  const projected = sub(geometry.su, [
    geometry.normal[0] * dot(geometry.su, geometry.normal),
    geometry.normal[1] * dot(geometry.su, geometry.normal),
    geometry.normal[2] * dot(geometry.su, geometry.normal),
  ]);
  const e1 = normalize(projected, [0, 0, 1]);
  const e2 = normalize(cross(geometry.normal, e1), [0, 1, 0]);
  if (!(len(e1) > 1e-12) || !(len(e2) > 1e-12)) return null;
  return [e1, e2];
}

function unitTangentVector(geometry: LocalGeometry, direction: Vec3): Vec3 | null {
  const projected = sub(direction, [
    geometry.normal[0] * dot(direction, geometry.normal),
    geometry.normal[1] * dot(direction, geometry.normal),
    geometry.normal[2] * dot(direction, geometry.normal),
  ]);
  const normalized = normalize(projected, [0, 0, 0]);
  if (!(len(normalized) > 1e-12)) return null;
  return normalized;
}

function normalCurvature(geometry: LocalGeometry, direction: Vec3): number | null {
  const tangent = unitTangentVector(geometry, direction);
  if (!tangent) return null;
  const rhsU = dot(tangent, geometry.su);
  const rhsV = dot(tangent, geometry.sv);
  const det = geometry.E * geometry.G - geometry.F * geometry.F;
  if (!(det > 1e-18)) return null;
  const du = (geometry.G * rhsU - geometry.F * rhsV) / det;
  const dv = (-geometry.F * rhsU + geometry.E * rhsV) / det;
  const denominator = geometry.E * du * du + 2 * geometry.F * du * dv + geometry.G * dv * dv;
  if (!(denominator > 1e-18)) return null;
  return (geometry.L * du * du + 2 * geometry.M * du * dv + geometry.N * dv * dv) / denominator;
}

function g1Stats(pairs: readonly Correspondence[]): NurbsG1Stats | null {
  let maxOriented = 0;
  let maxTangentPlane = 0;
  let tangentSum = 0;
  let samples = 0;
  let opposite = 0;
  for (const pair of pairs) {
    if (!pair.source.normal || !pair.target.normal) continue;
    const a = normalize(pair.source.normal, [0, 0, 1]);
    const b = normalize(pair.target.normal, [0, 0, 1]);
    const cosine = Math.max(-1, Math.min(1, dot(a, b)));
    const oriented = (Math.acos(cosine) * 180) / Math.PI;
    const tangentPlane = Math.min(oriented, 180 - oriented);
    if (cosine < 0) opposite++;
    maxOriented = Math.max(maxOriented, oriented);
    maxTangentPlane = Math.max(maxTangentPlane, tangentPlane);
    tangentSum += tangentPlane;
    samples++;
  }
  if (!samples) return null;
  return {
    maxOrientedNormalAngleDeg: maxOriented,
    maxTangentPlaneAngleDeg: maxTangentPlane,
    meanTangentPlaneAngleDeg: tangentSum / samples,
    withinG1: false,
    samples,
    oppositeOrientationSamples: opposite,
  };
}

function g2Stats(pairs: readonly Correspondence[], directions = DIRECTIONAL_DIRECTIONS): NurbsG2Stats | null {
  let sumSquares = 0;
  let maximum = 0;
  let samples = 0;
  let correspondences = 0;
  for (const pair of pairs) {
    const source = localGeometry(pair.source);
    const target = localGeometry(pair.target);
    if (!source || !target) continue;
    const basis = tangentBasis(source);
    if (!basis) continue;
    const sign = dot(source.normal, target.normal) < 0 ? -1 : 1;
    let used = false;
    for (let index = 0; index < directions; index++) {
      const angle = (Math.PI * index) / directions;
      const direction: Vec3 = [
        basis[0][0] * Math.cos(angle) + basis[1][0] * Math.sin(angle),
        basis[0][1] * Math.cos(angle) + basis[1][1] * Math.sin(angle),
        basis[0][2] * Math.cos(angle) + basis[1][2] * Math.sin(angle),
      ];
      const ka = normalCurvature(source, direction);
      const kbRaw = normalCurvature(target, direction);
      if (ka === null || kbRaw === null) continue;
      const kb = sign * kbRaw;
      const mismatch = Math.abs(ka - kb);
      maximum = Math.max(maximum, mismatch);
      sumSquares += mismatch * mismatch;
      samples++;
      used = true;
    }
    if (used) correspondences++;
  }
  if (!samples) return null;
  return {
    maxAbsNormalCurvatureMismatch: maximum,
    rmsNormalCurvatureMismatch: Math.sqrt(sumSquares / samples),
    correspondences,
    directions,
    samples,
  };
}

function buildRelation(
  a: BoundaryRuntime,
  b: BoundaryRuntime,
  options: { nearest: boolean; tolerance: number; g1ToleranceDeg: number; samples: number },
): NurbsCraftRelation {
  const forwardPairs = directionalMatches(a, b, options.samples);
  const backwardPairs = directionalMatches(b, a, options.samples);
  const forward = coverage(forwardPairs.map((pair) => pair.distance));
  const backward = coverage(backwardPairs.map((pair) => pair.distance));
  const combined = [...forwardPairs, ...backwardPairs];
  const g1 = g1Stats(combined);
  if (g1) g1.withinG1 = g1.maxTangentPlaneAngleDeg <= options.g1ToleranceDeg + 1e-9;
  const maxGap = Math.max(forward.max, backward.max);
  const withinTolerance = maxGap <= options.tolerance + 1e-9;
  const mean = (forward.mean + backward.mean) / 2;
  const rms = Math.sqrt(
    (forward.rms * forward.rms * forward.samples + backward.rms * backward.rms * backward.samples) /
      Math.max(1, forward.samples + backward.samples),
  );
  const g2 = withinTolerance && g1?.withinG1 ? g2Stats(combined) : null;
  const notes: string[] = [];
  if (!withinTolerance) notes.push('outside G0 tolerance');
  if (!g1) notes.push('G1 needs valid normals at matched boundary samples');
  else if (!g1.withinG1) notes.push(`tangent-plane mismatch exceeds ${options.g1ToleranceDeg}°`);
  if (!g2) notes.push('G2 not compared (requires G0 + G1)');
  if (g1 && g1.oppositeOrientationSamples > 0) notes.push(`${g1.oppositeOrientationSamples} matched sample(s) have opposite normal orientation`);
  return {
    a: boundaryRef(a),
    b: boundaryRef(b),
    nearest: options.nearest,
    withinTolerance,
    gap: { forward, backward, mean, rms, max: maxGap },
    g1,
    g2,
    notes,
  };
}

function relationKey(a: BoundaryRuntime, b: BoundaryRuntime): string {
  const first = a.surfaceIndex < b.surfaceIndex || (a.surfaceIndex === b.surfaceIndex && a.edge < b.edge) ? a : b;
  const second = first === a ? b : a;
  return `${first.surfaceIndex}:${first.edge}|${second.surfaceIndex}:${second.edge}`;
}

/**
 * Build the per-surface facts and seam graph. The result is a pure function of
 * the NURBS data and options; no document, mesh or history is modified.
 */
export function analyzeNurbsCraft(
  inputs: readonly NurbsCraftSurfaceInput[],
  options: NurbsCraftOptions = {},
): NurbsCraftAnalysis {
  const surfaceList = inputs.map((input) => ({ ...input, surface: input.surface }));
  if (surfaceList.length === 0) throw new Error('NURBS craft analysis needs at least one surface');
  const boundarySamples = options.boundarySamples ?? 65;
  const coarseSamples = options.coarseSamples ?? 33;
  const searchSamples = options.searchSamples ?? 129;
  if (!Number.isInteger(boundarySamples) || boundarySamples < 3 || boundarySamples > 257) {
    throw new Error('NURBS craft boundarySamples must be an integer from 3 through 257');
  }
  if (!Number.isInteger(coarseSamples) || coarseSamples < 3 || coarseSamples > 257) {
    throw new Error('NURBS craft coarseSamples must be an integer from 3 through 257');
  }
  if (!Number.isInteger(searchSamples) || searchSamples < 9 || searchSamples > 513) {
    throw new Error('NURBS craft searchSamples must be an integer from 9 through 513');
  }
  const g1ToleranceDeg = options.g1ToleranceDeg ?? 1;
  if (!Number.isFinite(g1ToleranceDeg) || g1ToleranceDeg < 0) throw new Error('NURBS craft g1ToleranceDeg must be finite and non-negative');
  if (options.tolerance !== undefined && (!Number.isFinite(options.tolerance) || options.tolerance < 0)) {
    throw new Error('NURBS craft tolerance must be finite and non-negative');
  }
  const runtimes: SurfaceRuntime[] = [];
  const boundaries: BoundaryRuntime[] = [];
  for (let index = 0; index < surfaceList.length; index++) {
    const input = surfaceList[index]!;
    const evaluator = createSurfaceEvaluator(input.surface);
    const { facts } = surfaceFacts(input, evaluator);
    runtimes.push({ input, evaluator, facts });
    for (const fact of facts.boundaries) {
      if (fact.status !== 'open') continue;
      const coarseParams = sampleParams(coarseSamples);
      const searchParams = sampleParams(searchSamples);
      const metricParams = sampleParams(boundarySamples);
      let maxSampleSpacing = 0;
      let previous = boundaryEval(evaluator, input.surface, fact.edge, metricParams[0]!).point;
      for (let sample = 1; sample < metricParams.length; sample++) {
        const current = boundaryEval(evaluator, input.surface, fact.edge, metricParams[sample]!).point;
        maxSampleSpacing = Math.max(maxSampleSpacing, len(sub(current, previous)));
        previous = current;
      }
      boundaries.push({
        surfaceIndex: index,
        edge: fact.edge,
        evaluator,
        facts: fact,
        surface: input,
        coarsePoints: coarseParams.map((t) => boundaryEval(evaluator, input.surface, fact.edge, t).point),
        searchParams,
        searchPoints: searchParams.map((t) => boundaryEval(evaluator, input.surface, fact.edge, t).point),
        samplingSpacing: maxSampleSpacing,
      });
    }
  }
  const facts = runtimes.map((runtime) => runtime.facts);
  let withinToleranceCount = 0;

  const bboxMin: Vec3 = [Infinity, Infinity, Infinity];
  const bboxMax: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const fact of facts) {
    for (let axis = 0; axis < 3; axis++) {
      bboxMin[axis] = Math.min(bboxMin[axis]!, fact.bbox.min[axis]!);
      bboxMax[axis] = Math.max(bboxMax[axis]!, fact.bbox.max[axis]!);
    }
  }
  const sceneDiagonal = Math.hypot(
    bboxMax[0] - bboxMin[0],
    bboxMax[1] - bboxMin[1],
    bboxMax[2] - bboxMin[2],
  );
  const tolerance = options.tolerance ?? Math.max(sceneDiagonal * 1e-3, 0);
  const maxBoundarySampleSpacing = boundaries.reduce((max, boundary) => Math.max(max, boundary.samplingSpacing), 0);
  const samplingAdequate = boundaries.length === 0 || maxBoundarySampleSpacing <= Math.max(tolerance * 2, 0);

  const coarsePairs: CoarsePair[] = [];
  for (let i = 0; i < boundaries.length; i++) {
    for (let j = i + 1; j < boundaries.length; j++) {
      const a = boundaries[i]!;
      const b = boundaries[j]!;
      if (a.surfaceIndex === b.surfaceIndex) continue;
      let coarseMax = 0;
      for (const p of a.coarsePoints) {
        let nearest = Infinity;
        for (const q of b.coarsePoints) nearest = Math.min(nearest, distanceSquared(p, q));
        coarseMax = Math.max(coarseMax, Math.sqrt(nearest));
      }
      for (const p of b.coarsePoints) {
        let nearest = Infinity;
        for (const q of a.coarsePoints) nearest = Math.min(nearest, distanceSquared(p, q));
        coarseMax = Math.max(coarseMax, Math.sqrt(nearest));
      }
      coarsePairs.push({ a, b, coarseMax });
    }
  }
  const nearestKeys = new Set<string>();
  for (const boundary of boundaries) {
    let best: CoarsePair | null = null;
    for (const pair of coarsePairs) {
      if (pair.a !== boundary && pair.b !== boundary) continue;
      if (!best || pair.coarseMax < best.coarseMax) best = pair;
    }
    if (best) nearestKeys.add(relationKey(best.a, best.b));
  }
  const searchScreen = Math.max(tolerance * 4, sceneDiagonal * 0.02);
  const candidateKeys = new Set<string>(nearestKeys);
  for (const pair of coarsePairs) {
    if (pair.coarseMax <= searchScreen) candidateKeys.add(relationKey(pair.a, pair.b));
  }
  const boundaryByKey = new Map<string, BoundaryRuntime>();
  for (const boundary of boundaries) boundaryByKey.set(`${boundary.surfaceIndex}:${boundary.edge}`, boundary);
  const relations: NurbsCraftRelation[] = [];
  for (const key of candidateKeys) {
    const [left, right] = key.split('|') as [string, string];
    const a = boundaryByKey.get(left);
    const b = boundaryByKey.get(right);
    if (!a || !b) continue;
    const relation = buildRelation(a, b, {
      nearest: nearestKeys.has(key),
      tolerance,
      g1ToleranceDeg,
      samples: boundarySamples,
    });
    if (relation.withinTolerance) withinToleranceCount++;
    relations.push(relation);
  }
  relations.sort((left, right) => {
    if (left.withinTolerance !== right.withinTolerance) return left.withinTolerance ? -1 : 1;
    if (Math.abs(left.gap.max - right.gap.max) > 1e-9) return left.gap.max - right.gap.max;
    if (left.nearest !== right.nearest) return left.nearest ? -1 : 1;
    return `${left.a.surface}:${left.a.edge}|${left.b.surface}:${left.b.edge}`.localeCompare(`${right.a.surface}:${right.a.edge}|${right.b.surface}:${right.b.edge}`);
  });
  const suggestions: string[] = [];
  for (const fact of facts) {
    if (fact.rational) {
      suggestions.push(
        `${fact.name}: non-uniform rational weights (min ${fact.weights.min.toPrecision(4)}, max ${fact.weights.max.toPrecision(4)}, ratio ${fact.weights.ratio.toPrecision(4)}); weight edits also change parameterization, so declare whether weights are frozen during fitting.`,
      );
    }
    if (fact.spans.u === 1) {
      suggestions.push(`${fact.name}: single U span; local shaping needs knot insertion or enough control points to preserve design intent.`);
    }
    if (fact.spans.v === 1) {
      suggestions.push(`${fact.name}: single V span; local shaping needs knot insertion or enough control points to preserve design intent.`);
    }
  }
  for (const relation of relations) {
    if (!relation.withinTolerance) continue;
    const label = `${relation.a.surface}.${relation.a.edge} ↔ ${relation.b.surface}.${relation.b.edge}`;
    if (relation.g1 && !relation.g1.withinG1) {
      suggestions.push(
        `${label}: G0 within tolerance (max gap ${relation.gap.max.toPrecision(4)}) but G1 tangent-plane mismatch is ${relation.g1.maxTangentPlaneAngleDeg.toFixed(3)}° (> ${g1ToleranceDeg}°); match the boundary rows rather than smoothing the surface.`,
      );
    } else if (relation.g1?.withinG1 && relation.g2) {
      suggestions.push(
        `${label}: G1 continuous (max tangent-plane angle ${relation.g1.maxTangentPlaneAngleDeg.toFixed(3)}°); G2 directional normal-curvature mismatch max ${relation.g2.maxAbsNormalCurvatureMismatch.toPrecision(4)} (${relation.g2.samples} samples). Compare with the design curvature target before calling it G2.`,
      );
    }
  }
  if (!samplingAdequate) {
    suggestions.push(
      `Boundary sampling spacing max ${maxBoundarySampleSpacing.toPrecision(4)} is coarser than 2× the G0 tolerance (${(tolerance * 2).toPrecision(4)}); local G0/G1 extrema can be under-resolved. Increase the analyze sample count for fine seam work.`,
    );
  }
  if (withinToleranceCount === 0) {
    const nearest = relations.filter((relation) => relation.nearest).slice(0, 5);
    if (nearest.length) {
      suggestions.push(
        `No open-boundary pair is within the G0 tolerance (${tolerance.toPrecision(4)}); nearest pairs start at ${nearest[0]!.gap.max.toPrecision(4)}. Smoothing cannot close a geometric gap; trim/stitch or rebuild the missing bridge if a seam was intended.`,
      );
    }
  }
  const seamGraph: NurbsCraftSeamGraph = {
    tolerance,
    toleranceSource: options.tolerance !== undefined ? 'explicit' : 'scene-diagonal',
    g1ToleranceDeg,
    boundarySamples,
    coarseSamples,
    searchSamples,
    openBoundaryCount: boundaries.length,
    closedBoundaryCount: facts.reduce((sum, fact) => sum + fact.boundaries.filter((boundary) => boundary.status === 'closed').length, 0),
    collapsedBoundaryCount: facts.reduce((sum, fact) => sum + fact.boundaries.filter((boundary) => boundary.status === 'collapsed').length, 0),
    withinToleranceCount,
    maxBoundarySampleSpacing,
    samplingAdequate,
    relations,
  };
  return { facts, seamGraph, suggestions };
}

export function formatNurbsCraftReport(report: NurbsCraftSessionReport): string {
  const lines: string[] = [];
  lines.push(`NURBS craft graph — "${report.title}" rev ${report.revision}, unit ${report.unit}`);
  lines.push(
    `surfaces ${report.facts.length}; open boundaries ${report.seamGraph.openBoundaryCount}; closed ${report.seamGraph.closedBoundaryCount}; collapsed ${report.seamGraph.collapsedBoundaryCount}`,
  );
  lines.push(
    `G0 tolerance ${report.seamGraph.tolerance.toPrecision(4)} (${report.seamGraph.toleranceSource}); G1 threshold ${report.seamGraph.g1ToleranceDeg}°; boundary samples ${report.seamGraph.boundarySamples}; coarse samples ${report.seamGraph.coarseSamples}; search samples ${report.seamGraph.searchSamples}`,
  );
  lines.push(`max boundary sample spacing ${report.seamGraph.maxBoundarySampleSpacing.toPrecision(4)}${report.seamGraph.samplingAdequate ? '' : ' (coarser than 2x G0 tolerance)'}`);
  lines.push('Surfaces:');
  for (const fact of report.facts) {
    const open = fact.boundaries.filter((boundary) => boundary.status === 'open').map((boundary) => `${boundary.edge}:${boundary.length.toPrecision(4)}`);
    const closed = fact.boundaries.filter((boundary) => boundary.status !== 'open').map((boundary) => `${boundary.edge}:${boundary.status}`);
    lines.push(
      `- ${fact.name}${fact.visible ? '' : ' [hidden]'}: deg ${fact.degree.u}×${fact.degree.v}, net ${fact.controlNet.u}×${fact.controlNet.v}, spans ${fact.spans.u}×${fact.spans.v}, ${fact.rational ? 'rational' : 'polynomial weights'}, open [${open.join(', ') || 'none'}]${closed.length ? `, closed/collapsed [${closed.join(', ')}]` : ''}`,
    );
  }
  lines.push(`Seam relations (${report.seamGraph.relations.length}; ${report.seamGraph.withinToleranceCount} within tolerance):`);
  for (const relation of report.seamGraph.relations.slice(0, 24)) {
    const label = `${relation.a.surface}.${relation.a.edge} ↔ ${relation.b.surface}.${relation.b.edge}`;
    const g1 = relation.g1
      ? `G1 max plane ${relation.g1.maxTangentPlaneAngleDeg.toFixed(3)}° (oriented ${relation.g1.maxOrientedNormalAngleDeg.toFixed(3)}°)`
      : 'G1 n/a';
    const g2 = relation.g2
      ? `G2 normal-curvature max ${relation.g2.maxAbsNormalCurvatureMismatch.toPrecision(4)} over ${relation.g2.samples} samples`
      : 'G2 n/a';
    lines.push(
      `- ${label}: G0 mean ${relation.gap.mean.toPrecision(4)} / rms ${relation.gap.rms.toPrecision(4)} / max ${relation.gap.max.toPrecision(4)}${relation.withinTolerance ? ' (within)' : ''}; ${g1}; ${g2}${relation.nearest ? '; nearest' : ''}`,
    );
  }
  if (report.seamGraph.relations.length > 24) lines.push(`- … ${report.seamGraph.relations.length - 24} more relations`);
  if (report.suggestions.length) {
    lines.push('Craft hints:');
    for (const suggestion of report.suggestions.slice(0, 16)) lines.push(`- ${suggestion}`);
    if (report.suggestions.length > 16) lines.push(`- … ${report.suggestions.length - 16} more hints`);
  }
  return lines.join('\n');
}
