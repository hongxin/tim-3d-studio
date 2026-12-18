/**
 * Small L-BFGS minimizer and NURBS objective optimizer (N3-c).
 *
 * The optimizer is a fixed-topology numerical driver over the analytic
 * gradients in this package. N3-f adds a smooth SubD limit-fit driver in its
 * own module and angle-dependent cotan gradients in cotan.ts; reverse-mode AD,
 * image losses and DDG/image objectives are still later layers.
 */

import { cloneSurface, validateSurface, type NurbsSurface } from '../nurbs/surface.js';
import type { Vec3 } from '../math.js';
import type { NurbsObjective } from './types.js';

export type LbfgsStopReason = 'gradient' | 'step' | 'iterations' | 'line-search';

export interface LbfgsOptions {
  maxIterations?: number;
  gradientTolerance?: number;
  stepTolerance?: number;
  historySize?: number;
  initialStep?: number;
  armijo?: number;
  backtrack?: number;
  maxBacktracks?: number;
}

export interface LbfgsTraceEntry {
  iteration: number;
  value: number;
  gradientNorm: number;
  step: number;
  lineSearchSteps: number;
}

export interface LbfgsResult {
  x: number[];
  value: number;
  gradient: number[];
  gradientNorm: number;
  iterations: number;
  converged: boolean;
  reason: LbfgsStopReason;
  trace: LbfgsTraceEntry[];
}

export type LbfgsFunction = (x: number[]) => { value: number; gradient: number[] };

function dot(a: readonly number[], b: readonly number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i]! * b[i]!;
  return sum;
}

function normInf(a: readonly number[]): number {
  let max = 0;
  for (const value of a) max = Math.max(max, Math.abs(value));
  return max;
}

function axpy(base: number[], direction: readonly number[], alpha: number): number[] {
  const out = base.slice();
  for (let i = 0; i < out.length; i++) out[i] = out[i]! + alpha * direction[i]!;
  return out;
}

/**
 * Minimize a scalar function by limited-memory BFGS with Armijo backtracking.
 * The callable may throw for infeasible parameters (e.g. non-positive
 * homogeneous weights); line search treats a throw as a rejected step.
 */
export function minimizeLbfgs(fn: LbfgsFunction, x0: readonly number[], options: LbfgsOptions = {}): LbfgsResult {
  if (x0.length === 0) throw new Error('L-BFGS needs at least one parameter');
  if (!x0.every(Number.isFinite)) throw new Error('L-BFGS initial parameters must be finite');
  const maxIterations = options.maxIterations ?? 200;
  const gradientTolerance = options.gradientTolerance ?? 1e-8;
  const stepTolerance = options.stepTolerance ?? 1e-12;
  const historySize = options.historySize ?? 6;
  const initialStep = options.initialStep ?? 1;
  const armijo = options.armijo ?? 1e-4;
  const backtrack = options.backtrack ?? 0.5;
  const maxBacktracks = options.maxBacktracks ?? 40;
  if (!Number.isInteger(historySize) || historySize < 1) throw new Error('L-BFGS historySize must be a positive integer');
  if (!(maxIterations >= 1)) throw new Error('L-BFGS maxIterations must be positive');
  if (!(backtrack > 0 && backtrack < 1)) throw new Error('L-BFGS backtrack must be between 0 and 1');
  if (!(initialStep > 0)) throw new Error('L-BFGS initialStep must be positive');

  let x = x0.slice();
  let current = fn(x);
  let gradientNorm = normInf(current.gradient);
  const trace: LbfgsTraceEntry[] = [];
  const sHistory: number[][] = [];
  const yHistory: number[][] = [];
  let iterations = 0;
  let reason: LbfgsStopReason = 'iterations';
  if (current.gradient.length !== x.length) throw new Error('L-BFGS gradient length does not match parameters');
  if (!Number.isFinite(current.value) || current.gradient.some((value) => !Number.isFinite(value))) {
    throw new Error('L-BFGS objective returned a non-finite value or gradient');
  }
  if (gradientNorm <= gradientTolerance) {
    return { x, value: current.value, gradient: current.gradient, gradientNorm, iterations, converged: true, reason: 'gradient', trace };
  }

  for (let iteration = 1; iteration <= maxIterations; iteration++) {
    const g = current.gradient;
    const m = sHistory.length;
    let direction: number[];
    if (m === 0) {
      const scale = 1 / Math.max(1, gradientNorm);
      direction = g.map((value) => -scale * value);
    } else {
      const q = g.slice();
      const alpha = new Array<number>(m).fill(0);
      for (let i = m - 1; i >= 0; i--) {
        const s = sHistory[i]!;
        const y = yHistory[i]!;
        const rho = 1 / dot(y, s);
        const a = rho * dot(s, q);
        alpha[i] = a;
        for (let k = 0; k < q.length; k++) q[k] = q[k]! - a * y[k]!;
      }
      const sLast = sHistory[m - 1]!;
      const yLast = yHistory[m - 1]!;
      const yDotS = dot(yLast, sLast);
      const gamma = yDotS > 1e-18 ? dot(sLast, yLast) / dot(yLast, yLast) : 1 / Math.max(1, gradientNorm);
      const r = q.map((value) => gamma * value);
      for (let i = 0; i < m; i++) {
        const s = sHistory[i]!;
        const y = yHistory[i]!;
        const rho = 1 / dot(y, s);
        const beta = rho * dot(y, r);
        for (let k = 0; k < r.length; k++) r[k] = r[k]! + s[k]! * (alpha[i]! - beta);
      }
      direction = r.map((value) => -value);
    }
    let slope = dot(g, direction);
    if (!(slope < 0)) {
      direction = g.map((value) => -value);
      slope = dot(g, direction);
    }
    let step = initialStep;
    let lineSearchSteps = 0;
    let acceptedX: number[] | null = null;
    let accepted: { value: number; gradient: number[] } | null = null;
    while (lineSearchSteps <= maxBacktracks) {
      const candidateX = axpy(x, direction, step);
      try {
        const candidate = fn(candidateX);
        if (
          Number.isFinite(candidate.value) &&
          candidate.gradient.length === x.length &&
          candidate.gradient.every((value) => Number.isFinite(value)) &&
          candidate.value <= current.value + armijo * step * slope
        ) {
          acceptedX = candidateX;
          accepted = candidate;
          break;
        }
      } catch {
        // Infeasible candidate (for example a non-positive weight); backtrack.
      }
      step *= backtrack;
      lineSearchSteps++;
    }
    if (!acceptedX || !accepted) {
      reason = 'line-search';
      trace.push({ iteration, value: current.value, gradientNorm, step: 0, lineSearchSteps });
      break;
    }
    const s = acceptedX.map((value, index) => value - x[index]!);
    const y = accepted.gradient.map((value, index) => value - g[index]!);
    if (dot(s, y) > 1e-14) {
      sHistory.push(s);
      yHistory.push(y);
      if (sHistory.length > historySize) {
        sHistory.shift();
        yHistory.shift();
      }
    }
    x = acceptedX;
    current = accepted;
    gradientNorm = normInf(current.gradient);
    iterations = iteration;
    trace.push({ iteration, value: current.value, gradientNorm, step, lineSearchSteps });
    if (gradientNorm <= gradientTolerance) {
      reason = 'gradient';
      break;
    }
    if (step * normInf(direction) <= stepTolerance) {
      reason = 'step';
      break;
    }
  }
  const converged = reason === 'gradient';
  return { x, value: current.value, gradient: current.gradient, gradientNorm, iterations, converged, reason, trace };
}

export interface NurbsOptimizeOptions extends LbfgsOptions {
  /** Optimize non-anchor rational weights in log space (requires weight gradients). */
  optimizeWeights?: boolean;
  /** Fix this control net (i,j) weight; default (0,0). */
  weightAnchor?: [number, number];
  /** Optimize control-point positions; default true. */
  optimizeControlPoints?: boolean;
}

export interface NurbsOptimizeResult extends LbfgsResult {
  surface: NurbsSurface;
  objectiveId: string;
  initialValue: number;
  finalValue: number;
  optimizeWeights: boolean;
  optimizeControlPoints: boolean;
  weightAnchor: [number, number] | null;
}

/**
 * Optimize a fixed-topology NURBS surface against an objective.
 *
 * Control points are optimized in model space. When weights are enabled they
 * are parameterized as log(w), so positivity is preserved and the global
 * weight-scale gauge is pinned by keeping one anchor weight fixed. The input
 * surface is never mutated.
 */
export function optimizeNurbsObjective(
  surface: NurbsSurface,
  objective: NurbsObjective,
  options: NurbsOptimizeOptions = {},
): NurbsOptimizeResult {
  validateSurface(surface);
  const optimizeWeights = options.optimizeWeights === true;
  const optimizeControlPoints = options.optimizeControlPoints !== false;
  if (!optimizeControlPoints && !optimizeWeights) throw new Error('nothing to optimize: enable control points and/or weights');
  if (optimizeWeights && !objective.weightGradientAvailable) {
    throw new Error(`objective ${objective.id} does not provide weight gradients`);
  }
  const rows = surface.controlPoints.length;
  const cols = surface.controlPoints[0]!.length;
  const anchor = options.weightAnchor ?? [0, 0] as [number, number];
  if (optimizeWeights) {
    if (!Number.isInteger(anchor[0]) || !Number.isInteger(anchor[1]) || anchor[0] < 0 || anchor[0] >= rows || anchor[1] < 0 || anchor[1] >= cols) {
      throw new Error(`weight anchor (${anchor[0]}, ${anchor[1]}) is outside the control net`);
    }
  }
  const weightEntries: Array<[number, number]> = [];
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) if (!optimizeWeights || i !== anchor[0] || j !== anchor[1]) weightEntries.push([i, j]);
  const x0: number[] = [];
  if (optimizeControlPoints) for (const row of surface.controlPoints) for (const point of row) x0.push(point[0], point[1], point[2]);
  if (optimizeWeights) for (const [i, j] of weightEntries) x0.push(Math.log(surface.weights[i]![j]!));
  const controlValues = optimizeControlPoints ? rows * cols * 3 : 0;

  const apply = (x: readonly number[], mutate = true): NurbsSurface => {
    const candidate = mutate ? cloneSurface(surface) : surface;
    if (optimizeControlPoints) {
      let offset = 0;
      for (let i = 0; i < rows; i++) {
        for (let j = 0; j < cols; j++) {
          candidate.controlPoints[i]![j] = [x[offset]!, x[offset + 1]!, x[offset + 2]!];
          offset += 3;
        }
      }
    }
    if (optimizeWeights) {
      for (let k = 0; k < weightEntries.length; k++) {
        const [i, j] = weightEntries[k]!;
        candidate.weights[i]![j] = Math.exp(x[controlValues + k]!);
      }
    }
    return candidate;
  };

  const fn: LbfgsFunction = (x) => {
    const candidate = apply(x);
    const evaluation = objective.evaluate(candidate);
    const gradient: number[] = [];
    if (optimizeControlPoints) {
      for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
        const g = evaluation.gradient.controlPoints[i]![j]!;
        gradient.push(g[0], g[1], g[2]);
      }
    }
    if (optimizeWeights) {
      const weightGradient = evaluation.gradient.weights;
      if (!weightGradient) throw new Error(`objective ${objective.id} did not return weight gradients`);
      for (const [i, j] of weightEntries) {
        const w = candidate.weights[i]![j]!;
        gradient.push(w * weightGradient[i]![j]!);
      }
    }
    return { value: evaluation.value, gradient };
  };

  const initial = objective.evaluate(surface);
  const result = minimizeLbfgs(fn, x0, {
    ...(options.maxIterations !== undefined ? { maxIterations: options.maxIterations } : {}),
    ...(options.gradientTolerance !== undefined ? { gradientTolerance: options.gradientTolerance } : {}),
    ...(options.stepTolerance !== undefined ? { stepTolerance: options.stepTolerance } : {}),
    ...(options.historySize !== undefined ? { historySize: options.historySize } : {}),
    ...(options.initialStep !== undefined ? { initialStep: options.initialStep } : {}),
    ...(options.armijo !== undefined ? { armijo: options.armijo } : {}),
    ...(options.backtrack !== undefined ? { backtrack: options.backtrack } : {}),
    ...(options.maxBacktracks !== undefined ? { maxBacktracks: options.maxBacktracks } : {}),
  });
  const optimizedSurface = apply(result.x);
  const finalEvaluation = objective.evaluate(optimizedSurface);
  return {
    ...result,
    surface: optimizedSurface,
    objectiveId: objective.id,
    initialValue: initial.value,
    finalValue: finalEvaluation.value,
    optimizeWeights,
    optimizeControlPoints,
    weightAnchor: optimizeWeights ? anchor : null,
  };
}
