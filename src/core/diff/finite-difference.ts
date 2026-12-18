/**
 * Finite-difference reference gradients for N3 verification.
 *
 * This module is a correctness aid, not the differentiable production path:
 * analytic objectives remain the primary implementation. Central differences
 * use the same objective/quadrature as the analytic evaluation.
 */

import { cloneSurface, validateSurface, type NurbsSurface } from '../nurbs/surface.js';
import type { Vec3 } from '../math.js';
import type { DiffEvaluation, NurbsObjective } from './types.js';

/** Central-difference gradient of a fixed-topology NURBS objective. */
export function finiteDifferenceNurbsGradient(
  surface: NurbsSurface,
  objective: NurbsObjective,
  epsilon = 1e-6,
): DiffEvaluation {
  validateSurface(surface);
  if (!Number.isFinite(epsilon) || epsilon <= 0) throw new RangeError('finite-difference epsilon must be positive and finite');
  const base = objective.evaluate(surface);
  const controlPoints = surface.controlPoints.map((row) => row.map(() => [0, 0, 0] as Vec3));
  for (let i = 0; i < surface.controlPoints.length; i++) {
    for (let j = 0; j < surface.controlPoints[i]!.length; j++) {
      for (let axis = 0; axis < 3; axis++) {
        const plus = cloneSurface(surface);
        plus.controlPoints[i]![j]![axis] += epsilon;
        const minus = cloneSurface(surface);
        minus.controlPoints[i]![j]![axis] -= epsilon;
        controlPoints[i]![j]![axis] = (objective.evaluate(plus).value - objective.evaluate(minus).value) / (2 * epsilon);
      }
    }
  }
  let weights: number[][] | null = null;
  if (objective.weightGradientAvailable) {
    weights = surface.weights.map((row) => row.map(() => 0));
    for (let i = 0; i < surface.weights.length; i++) {
      for (let j = 0; j < surface.weights[i]!.length; j++) {
        const plus = cloneSurface(surface);
        plus.weights[i]![j] += epsilon;
        const minus = cloneSurface(surface);
        minus.weights[i]![j] -= epsilon;
        weights[i]![j] = (objective.evaluate(plus).value - objective.evaluate(minus).value) / (2 * epsilon);
      }
    }
  }
  return {
    value: base.value,
    gradient: { controlPoints, weights },
    method: 'finite-difference',
    differentiable: true,
  };
}
