/** Types for the N3 differentiable-geometry foundation. */

import type { Vec3 } from '../math.js';
import type { NurbsSurface } from '../nurbs/surface.js';

export type DiffMethod = 'analytic' | 'forward-ad' | 'reverse-ad' | 'finite-difference';

/** Gradient with the same layout as the control net; weights may be null. */
export interface DiffGradient {
  controlPoints: Vec3[][];
  weights: number[][] | null;
}

export interface DiffEvaluation {
  value: number;
  gradient: DiffGradient;
  method: DiffMethod;
  /** True when the objective is smooth at the evaluated parameters. */
  differentiable: boolean;
}

/** One fixed-topology scalar objective over a NURBS control net and weights. */
export interface NurbsObjective {
  readonly id: string;
  readonly method: DiffMethod;
  readonly weightGradientAvailable: boolean;
  evaluate(surface: NurbsSurface): DiffEvaluation;
}
