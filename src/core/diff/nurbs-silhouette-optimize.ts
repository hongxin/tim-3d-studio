/**
 * N3-f: multi-view silhouette fitting of a rational NURBS surface's control
 * points and optionally its non-anchor weights. Knots and degrees stay fixed.
 *
 * The silhouette objective is evaluated on a parameter grid whose display
 * vertices are exact rational surface evaluations. Each display-vertex gradient
 * is pulled back to the control net with the exact local tensor-product basis
 * and rational denominator. Weights are parameterized as log(w) to preserve
 * positivity; one anchor weight stays fixed to remove the global weight-scale
 * gauge. The local silhouette edge set, visibility signs and nearest targets are
 * treated as fixed; this is not a pixel renderer.
 */

import { basisFunctions, findKnotSpan } from '../nurbs/basis.js';
import { surfaceClosed, surfaceDomainU, surfaceDomainV, validateSurface, type NurbsSurface } from '../nurbs/surface.js';
import { evaluateSilhouetteMeshFit, type SilhouetteMeshFitEvaluation, type SilhouetteMeshFitView } from './silhouette-optimize.js';
import type { SilhouetteOptions } from './silhouette.js';
import { minimizeLbfgs, type LbfgsOptions, type LbfgsResult } from './optimize.js';
import type { DiffTriangleMesh } from './mesh.js';
import type { Vec3 } from '../math.js';
import { cross, len, sub } from '../math.js';

export interface NurbsSilhouetteSamplingOptions {
  /** Uniform parameter samples along U (default 9). */
  uSamples?: number;
  /** Uniform parameter samples along V (default 18). */
  vSamples?: number;
}

export interface NurbsSilhouetteDisplay {
  mesh: DiffTriangleMesh;
  closedU: boolean;
  closedV: boolean;
  uCount: number;
  vCount: number;
  controlPointCount: number;
}

export interface NurbsSilhouetteFitOptions extends NurbsSilhouetteSamplingOptions {
  views: readonly SilhouetteMeshFitView[];
  silhouette?: SilhouetteOptions;
  /** Optional raw multiplier on the cotan Laplacian-quadratic regularization of the display mesh. */
  cotanWeight?: number;
  /** Optimize control-point positions (default true). */
  optimizeControlPoints?: boolean;
  /** Optimize non-anchor rational weights in log space (default false). */
  optimizeWeights?: boolean;
  /** Fixed weight used to remove the global weight-scale gauge (default [0,0]). */
  weightAnchor?: [number, number];
  lbfgs?: LbfgsOptions;
}

export interface NurbsSilhouetteFitResult {
  /** Optimized surface with the same knots/degrees as the input. */
  surface: NurbsSurface;
  /** Final parameter-grid triangle mesh used by the silhouette objective. */
  displayMesh: DiffTriangleMesh;
  lbfgs: LbfgsResult;
  initial: SilhouetteMeshFitEvaluation;
  final: SilhouetteMeshFitEvaluation;
  viewCount: number;
  closedU: boolean;
  closedV: boolean;
  controlPointCount: number;
  optimized: {
    controlPoints: boolean;
    weights: boolean;
    weightAnchor: [number, number] | null;
  };
}

export interface NurbsSilhouetteEvaluation {
  evaluation: SilhouetteMeshFitEvaluation;
  controlGradient: Vec3[][];
  weightGradient: number[][];
  closedU: boolean;
  closedV: boolean;
  uCount: number;
  vCount: number;
  controlPointCount: number;
}

interface BasisTerm {
  i: number;
  j: number;
  /** Unweighted local tensor-product basis value B_i(u) * M_j(v). */
  unweighted: number;
}

interface BuiltSampling extends NurbsSilhouetteDisplay {
  terms: BasisTerm[][];
}

interface DisplayState {
  mesh: DiffTriangleMesh;
  positions: Vec3[];
  /** Per-display-vertex rational denominator W = sum(B_i M_j w_ij). */
  denominators: number[];
}

function parameterSamples(lo: number, hi: number, count: number, closed: boolean, label: string): number[] {
  if (!Number.isInteger(count) || count < 2) throw new Error(`NURBS silhouette ${label} samples must be an integer >= 2`);
  if (closed) return Array.from({ length: count }, (_, index) => lo + ((hi - lo) * index) / count);
  return Array.from({ length: count }, (_, index) => lo + ((hi - lo) * index) / (count - 1));
}

function positionsFor(surface: NurbsSurface, terms: BasisTerm[][]): { positions: Vec3[]; denominators: number[] } {
  const positions: Vec3[] = [];
  const denominators: number[] = [];
  for (const row of terms) {
    let denominator = 0;
    let x = 0;
    let y = 0;
    let z = 0;
    for (const term of row) {
      const point = surface.controlPoints[term.i]![term.j]!;
      const weight = surface.weights[term.i]![term.j]!;
      denominator += term.unweighted * weight;
      x += term.unweighted * weight * point[0];
      y += term.unweighted * weight * point[1];
      z += term.unweighted * weight * point[2];
    }
    if (!(denominator > 0) || !Number.isFinite(denominator)) throw new Error('NURBS silhouette rational denominator is not positive');
    positions.push([x / denominator, y / denominator, z / denominator]);
    denominators.push(denominator);
  }
  return { positions, denominators };
}

function buildSampling(surface: NurbsSurface, options: NurbsSilhouetteSamplingOptions): BuiltSampling {
  validateSurface(surface);
  const p = surface.degreeU;
  const q = surface.degreeV;
  const nu = surface.controlPoints.length;
  const nv = surface.controlPoints[0]!.length;
  const closedU = surfaceClosed(surface, 'u');
  const closedV = surfaceClosed(surface, 'v');
  const [uLo, uHi] = surfaceDomainU(surface);
  const [vLo, vHi] = surfaceDomainV(surface);
  const us = parameterSamples(uLo, uHi, options.uSamples ?? 9, closedU, 'u');
  const vs = parameterSamples(vLo, vHi, options.vSamples ?? 18, closedV, 'v');
  const uCount = us.length;
  const vCount = vs.length;
  const terms: BasisTerm[][] = [];
  for (let ui = 0; ui < uCount; ui++) {
    for (let vi = 0; vi < vCount; vi++) {
      const u = us[ui]!;
      const v = vs[vi]!;
      const spanU = findKnotSpan(nu - 1, p, u, surface.knotsU);
      const spanV = findKnotSpan(nv - 1, q, v, surface.knotsV);
      const N = basisFunctions(spanU, u, p, surface.knotsU);
      const M = basisFunctions(spanV, v, q, surface.knotsV);
      const i0 = spanU - p;
      const j0 = spanV - q;
      const row: BasisTerm[] = [];
      for (let i = 0; i <= p; i++) {
        for (let j = 0; j <= q; j++) {
          const unweighted = N[i]! * M[j]!;
          if (unweighted !== 0) row.push({ i: i0 + i, j: j0 + j, unweighted });
        }
      }
      terms.push(row);
    }
  }
  const { positions } = positionsFor(surface, terms);
  const triangles: DiffTriangleMesh['triangles'] = [];
  const addTriangle = (a: number, b: number, c: number, vertices: Vec3[]): void => {
    if (a === b || b === c || c === a) return;
    const pa = vertices[a]!;
    const pb = vertices[b]!;
    const pc = vertices[c]!;
    if (!(len(cross(sub(pb, pa), sub(pc, pa))) > 1e-14)) return;
    triangles.push([a, b, c]);
  };
  for (let ui = 0; ui < uCount; ui++) {
    const nextU = ui + 1 < uCount ? ui + 1 : (closedU ? 0 : null);
    if (nextU === null) continue;
    for (let vi = 0; vi < vCount; vi++) {
      const nextV = vi + 1 < vCount ? vi + 1 : (closedV ? 0 : null);
      if (nextV === null) continue;
      const a = ui * vCount + vi;
      const b = ui * vCount + nextV;
      const c = nextU * vCount + vi;
      const d = nextU * vCount + nextV;
      addTriangle(a, b, c, positions);
      addTriangle(b, d, c, positions);
    }
  }
  return {
    mesh: { vertices: positions, triangles },
    closedU,
    closedV,
    uCount,
    vCount,
    controlPointCount: nu * nv,
    terms,
  };
}

/** Build the parameter-grid triangle mesh used by the NURBS silhouette objective. */
export function nurbsSilhouetteDisplayMesh(surface: NurbsSurface, options: NurbsSilhouetteSamplingOptions = {}): NurbsSilhouetteDisplay {
  const sampled = buildSampling(surface, options);
  return {
    mesh: sampled.mesh,
    closedU: sampled.closedU,
    closedV: sampled.closedV,
    uCount: sampled.uCount,
    vCount: sampled.vCount,
    controlPointCount: sampled.controlPointCount,
  };
}

function flattenControlPoints(surface: NurbsSurface): number[] {
  const flat: number[] = [];
  for (const row of surface.controlPoints) for (const point of row) flat.push(point[0], point[1], point[2]);
  return flat;
}

function unflattenControlPoints(flat: readonly number[], nu: number, nv: number): Vec3[][] {
  const controlPoints: Vec3[][] = [];
  for (let i = 0; i < nu; i++) {
    const row: Vec3[] = [];
    for (let j = 0; j < nv; j++) {
      const offset = (i * nv + j) * 3;
      row.push([flat[offset]!, flat[offset + 1]!, flat[offset + 2]!]);
    }
    controlPoints.push(row);
  }
  return controlPoints;
}

function withParameters(surface: NurbsSurface, controlPoints: Vec3[][], weights: number[][]): NurbsSurface {
  return {
    degreeU: surface.degreeU,
    degreeV: surface.degreeV,
    knotsU: [...surface.knotsU],
    knotsV: [...surface.knotsV],
    controlPoints,
    weights,
  };
}

function displayStateFor(surface: NurbsSurface, sampling: BuiltSampling): DisplayState {
  const { positions, denominators } = positionsFor(surface, sampling.terms);
  return {
    mesh: { vertices: positions, triangles: sampling.mesh.triangles },
    positions,
    denominators,
  };
}

function evaluateSurfaceDetailed(
  surface: NurbsSurface,
  sampling: BuiltSampling,
  options: NurbsSilhouetteFitOptions,
): { evaluation: SilhouetteMeshFitEvaluation; display: DisplayState } {
  const display = displayStateFor(surface, sampling);
  const evaluation = evaluateSilhouetteMeshFit(display.mesh, {
    views: options.views,
    silhouette: options.silhouette,
    ...(options.cotanWeight !== undefined ? { cotanWeight: options.cotanWeight } : {}),
  });
  return { evaluation, display };
}

function evaluateSurface(surface: NurbsSurface, sampling: BuiltSampling, options: NurbsSilhouetteFitOptions): SilhouetteMeshFitEvaluation {
  return evaluateSurfaceDetailed(surface, sampling, options).evaluation;
}

function evaluateControlGradient(
  surface: NurbsSurface,
  sampling: BuiltSampling,
  display: DisplayState,
  evaluation: SilhouetteMeshFitEvaluation,
): Vec3[][] {
  const nu = surface.controlPoints.length;
  const nv = surface.controlPoints[0]!.length;
  const gradient: Vec3[][] = Array.from({ length: nu }, () => Array.from({ length: nv }, () => [0, 0, 0] as Vec3));
  for (let vertex = 0; vertex < sampling.terms.length; vertex++) {
    const sourceGradient = evaluation.gradient[vertex]!;
    const denominator = display.denominators[vertex]!;
    for (const term of sampling.terms[vertex]!) {
      const coefficient = (term.unweighted * surface.weights[term.i]![term.j]!) / denominator;
      const target = gradient[term.i]![term.j]!;
      target[0] += sourceGradient[0] * coefficient;
      target[1] += sourceGradient[1] * coefficient;
      target[2] += sourceGradient[2] * coefficient;
    }
  }
  return gradient;
}

function evaluateWeightGradient(
  surface: NurbsSurface,
  sampling: BuiltSampling,
  display: DisplayState,
  evaluation: SilhouetteMeshFitEvaluation,
): number[][] {
  const nu = surface.controlPoints.length;
  const nv = surface.controlPoints[0]!.length;
  const gradient: number[][] = Array.from({ length: nu }, () => new Array<number>(nv).fill(0));
  for (let vertex = 0; vertex < sampling.terms.length; vertex++) {
    const sourceGradient = evaluation.gradient[vertex]!;
    const denominator = display.denominators[vertex]!;
    const point = display.positions[vertex]!;
    for (const term of sampling.terms[vertex]!) {
      const control = surface.controlPoints[term.i]![term.j]!;
      const factor = term.unweighted / denominator;
      const delta: Vec3 = [control[0] - point[0], control[1] - point[1], control[2] - point[2]];
      gradient[term.i]![term.j]! += factor * (sourceGradient[0] * delta[0] + sourceGradient[1] * delta[1] + sourceGradient[2] * delta[2]);
    }
  }
  return gradient;
}

/** Evaluate the NURBS silhouette objective and its analytic control/weight gradients. */
export function evaluateNurbsSilhouetteFit(
  surface: NurbsSurface,
  options: Pick<NurbsSilhouetteFitOptions, 'views' | 'silhouette' | 'cotanWeight' | 'uSamples' | 'vSamples'>,
): NurbsSilhouetteEvaluation {
  const sampling = buildSampling(surface, options);
  const { evaluation, display } = evaluateSurfaceDetailed(surface, sampling, options);
  return {
    evaluation,
    controlGradient: evaluateControlGradient(surface, sampling, display, evaluation),
    weightGradient: evaluateWeightGradient(surface, sampling, display, evaluation),
    closedU: sampling.closedU,
    closedV: sampling.closedV,
    uCount: sampling.uCount,
    vCount: sampling.vCount,
    controlPointCount: sampling.controlPointCount,
  };
}

/**
 * Fit a NURBS surface to supplied 2D silhouette targets from one or more
 * orthographic views. Control points and optionally non-anchor weights can be
 * optimized; knots and degrees stay fixed, and the input surface is not mutated.
 */
export function optimizeNurbsSilhouette(surface: NurbsSurface, options: NurbsSilhouetteFitOptions): NurbsSilhouetteFitResult {
  const optimizeControlPoints = options.optimizeControlPoints !== false;
  const optimizeWeights = options.optimizeWeights === true;
  if (!optimizeControlPoints && !optimizeWeights) throw new Error('nothing to optimize: enable control points and/or weights');
  const sampling = buildSampling(surface, options);
  const nu = surface.controlPoints.length;
  const nv = surface.controlPoints[0]!.length;
  let weightAnchor: [number, number] | null = null;
  const weightEntries: Array<[number, number]> = [];
  if (optimizeWeights) {
    const requested = options.weightAnchor ?? [0, 0];
    if (!Array.isArray(requested) || requested.length !== 2 || !Number.isInteger(requested[0]) || !Number.isInteger(requested[1])
      || requested[0] < 0 || requested[0] >= nu || requested[1] < 0 || requested[1] >= nv) {
      throw new Error('weight anchor is outside the NURBS control net');
    }
    weightAnchor = [requested[0], requested[1]];
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        if (i !== weightAnchor[0] || j !== weightAnchor[1]) weightEntries.push([i, j]);
      }
    }
  }
  const controlValues = optimizeControlPoints ? nu * nv * 3 : 0;
  const initialVector: number[] = [];
  if (optimizeControlPoints) initialVector.push(...flattenControlPoints(surface));
  if (optimizeWeights) {
    for (const [i, j] of weightEntries) initialVector.push(Math.log(surface.weights[i]![j]!));
  }
  const initial = evaluateSurface(surface, sampling, options);
  const lbfgs = minimizeLbfgs(
    (flat) => {
      const controlPoints = optimizeControlPoints
        ? unflattenControlPoints(flat.slice(0, controlValues), nu, nv)
        : surface.controlPoints.map((row) => row.map((point) => [...point] as Vec3));
      const weights = surface.weights.map((row) => [...row]);
      if (optimizeWeights) {
        for (let index = 0; index < weightEntries.length; index++) {
          const [i, j] = weightEntries[index]!;
          weights[i]![j] = Math.exp(flat[controlValues + index]!);
        }
      }
      const currentSurface = withParameters(surface, controlPoints, weights);
      const { evaluation, display } = evaluateSurfaceDetailed(currentSurface, sampling, options);
      const flatGradient: number[] = [];
      if (optimizeControlPoints) {
        const controlGradient = evaluateControlGradient(currentSurface, sampling, display, evaluation);
        for (const row of controlGradient) for (const point of row) flatGradient.push(point[0], point[1], point[2]);
      }
      if (optimizeWeights) {
        const weightGradient = evaluateWeightGradient(currentSurface, sampling, display, evaluation);
        for (const [i, j] of weightEntries) flatGradient.push(currentSurface.weights[i]![j]! * weightGradient[i]![j]!);
      }
      return { value: evaluation.value, gradient: flatGradient };
    },
    initialVector,
    options.lbfgs,
  );
  const finalControlPoints = optimizeControlPoints
    ? unflattenControlPoints(lbfgs.x.slice(0, controlValues), nu, nv)
    : surface.controlPoints.map((row) => row.map((point) => [...point] as Vec3));
  const finalWeights = surface.weights.map((row) => [...row]);
  if (optimizeWeights) {
    for (let index = 0; index < weightEntries.length; index++) {
      const [i, j] = weightEntries[index]!;
      finalWeights[i]![j] = Math.exp(lbfgs.x[controlValues + index]!);
    }
  }
  const finalSurface = withParameters(surface, finalControlPoints, finalWeights);
  const final = evaluateSurface(finalSurface, sampling, options);
  return {
    surface: finalSurface,
    displayMesh: displayStateFor(finalSurface, sampling).mesh,
    lbfgs,
    initial,
    final,
    viewCount: options.views.length,
    closedU: sampling.closedU,
    closedV: sampling.closedV,
    controlPointCount: sampling.controlPointCount,
    optimized: { controlPoints: optimizeControlPoints, weights: optimizeWeights, weightAnchor },
  };
}
