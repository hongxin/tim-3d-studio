import test from 'node:test';
import assert from 'node:assert/strict';
import { cloneSurface, createSurfaceEvaluator, validateSurface, type NurbsSurface } from '../src/core/nurbs/surface.js';
import { basisFunctionDerivatives1, basisFunctions, clampedUniformKnots, findKnotSpan } from '../src/core/nurbs/basis.js';
import { interpolateSurface } from '../src/core/nurbs/constructors.js';
import {
  areaObjective,
  gaussNurbsQuadrature,
  membraneObjective,
  nurbsAreaGradient,
  nurbsMembraneGradient,
  nurbsPointFitGradient,
  nurbsPositionSensitivity,
  pointFitObjective,
  type NurbsPointFitSample,
} from '../src/core/diff/nurbs.js';
import { finiteDifferenceNurbsGradient } from '../src/core/diff/finite-difference.js';
import { NonDifferentiableError } from '../src/core/errors.js';
import type { DiffEvaluation } from '../src/core/diff/types.js';
import type { Vec3 } from '../src/core/math.js';

function fixture(): NurbsSurface {
  const grid: Vec3[][] = [
    [[0, 0, 0], [0, 30, 10], [0, 60, 0], [0, 90, 5]],
    [[30, 0, 10], [30, 30, 40], [30, 60, 20], [30, 90, 10]],
    [[60, 0, 0], [60, 30, 20], [60, 60, 50], [60, 90, 15]],
    [[90, 0, 5], [90, 30, 10], [90, 60, 15], [90, 90, 0]],
  ];
  const surface = interpolateSurface(grid, 3, 3);
  surface.weights[1]![1] = 0.8;
  surface.weights[2]![2] = 1.3;
  surface.weights[1]![2] = 0.6;
  validateSurface(surface);
  return surface;
}

const SAMPLES: NurbsPointFitSample[] = [
  { u: 0.15, v: 0.25, target: [10, 20, 12], weight: 1 },
  { u: 0.45, v: 0.55, target: [45, 55, 30], weight: 1.5 },
  { u: 0.8, v: 0.2, target: [80, 25, 8], weight: 0.7 },
  { u: 0.3, v: 0.85, target: [35, 70, 18] },
];

function maxError(analytic: DiffEvaluation, fd: { controlPoints: Vec3[][]; weights: number[][] }): { control: number; weights: number } {
  let control = 0;
  for (let i = 0; i < analytic.gradient.controlPoints.length; i++) {
    for (let j = 0; j < analytic.gradient.controlPoints[i]!.length; j++) {
      for (let axis = 0; axis < 3; axis++) {
        control = Math.max(control, Math.abs(analytic.gradient.controlPoints[i]![j]![axis] - fd.controlPoints[i]![j]![axis]));
      }
    }
  }
  let weights = 0;
  if (analytic.gradient.weights) {
    for (let i = 0; i < analytic.gradient.weights.length; i++) {
      for (let j = 0; j < analytic.gradient.weights[i]!.length; j++) {
        weights = Math.max(weights, Math.abs(analytic.gradient.weights[i]![j]! - fd.weights[i]![j]!));
      }
    }
  }
  return { control, weights };
}

test('B-spline first basis derivatives match central differences', () => {
  const knots = [0, 0, 0, 0, 1, 1, 1, 1];
  const p = 3;
  for (const u of [0.07, 0.21, 0.43, 0.66, 0.83, 0.94]) {
    const span = findKnotSpan(3, p, u, knots);
    const analytic = basisFunctionDerivatives1(span, u, p, knots);
    const h = 1e-6;
    const plus = basisFunctions(findKnotSpan(3, p, u + h, knots), u + h, p, knots);
    const minus = basisFunctions(findKnotSpan(3, p, u - h, knots), u - h, p, knots);
    for (let i = 0; i <= p; i++) {
      const fd = (plus[i]! - minus[i]!) / (2 * h);
      assert.ok(Math.abs(analytic[i]! - fd) < 1e-8, `u=${u} basis ${i}: analytic ${analytic[i]}, fd ${fd}`);
    }
  }
  for (const degree of [1, 2, 3]) {
    const controlCount = 6;
    const degreeKnots = clampedUniformKnots(controlCount, degree);
    const lo = degreeKnots[degree]!;
    const hi = degreeKnots[controlCount]!;
    for (const t of [0.11, 0.27, 0.41, 0.63, 0.79, 0.93]) {
      const u = lo + (hi - lo) * t;
      const span = findKnotSpan(controlCount - 1, degree, u, degreeKnots);
      const analytic = basisFunctionDerivatives1(span, u, degree, degreeKnots);
      const h = 1e-6;
      const plus = basisFunctions(findKnotSpan(controlCount - 1, degree, u + h, degreeKnots), u + h, degree, degreeKnots);
      const minus = basisFunctions(findKnotSpan(controlCount - 1, degree, u - h, degreeKnots), u - h, degree, degreeKnots);
      for (let i = 0; i <= degree; i++) {
        const fd = (plus[i]! - minus[i]!) / (2 * h);
        assert.ok(Math.abs(analytic[i]! - fd) < 1e-8, `degree=${degree} u=${u} basis ${i}: ${analytic[i]} vs ${fd}`);
      }
    }
  }
});

test('point-fit gradient matches finite differences for control points and weights; weight scale is gauge-invariant', () => {
  const surface = fixture();
  const analytic = nurbsPointFitGradient(surface, SAMPLES);
  assert.equal(analytic.method, 'analytic');
  assert.equal(analytic.differentiable, true);
  assert.ok(analytic.gradient.weights);
  const fd = finiteDifferenceNurbsGradient(surface, pointFitObjective(SAMPLES));
  assert.equal(fd.method, 'finite-difference');
  const error = maxError(analytic, { controlPoints: fd.gradient.controlPoints, weights: fd.gradient.weights! });
  assert.ok(error.control < 2e-5, `control max abs error ${error.control}`);
  assert.ok(error.weights < 2e-5, `weight max abs error ${error.weights}`);

  // S is homogeneous of degree 0 in all weights: scaling every weight leaves
  // the surface (and every position-fit loss) unchanged.
  let gauge = 0;
  for (let i = 0; i < surface.weights.length; i++) {
    for (let j = 0; j < surface.weights[i]!.length; j++) {
      gauge += surface.weights[i]![j]! * analytic.gradient.weights[i]![j]!;
    }
  }
  assert.ok(Math.abs(gauge) < 1e-10, `weight gauge residual ${gauge}`);

  const objective = pointFitObjective(SAMPLES);
  assert.equal(objective.weightGradientAvailable, true);
  assert.equal(objective.evaluate(surface).value, analytic.value);
});

test('membrane and area gradients match finite differences over tensor Gauss quadrature', () => {
  const surface = fixture();
  const nodes = gaussNurbsQuadrature(surface, 2);
  assert.equal(nodes.length, 4);
  const membrane = nurbsMembraneGradient(surface, nodes);
  const membraneFd = finiteDifferenceNurbsGradient(surface, membraneObjective({ nodes }));
  const membraneError = maxError(membrane, { controlPoints: membraneFd.gradient.controlPoints, weights: membraneFd.gradient.weights ?? [] });
  assert.ok(membraneError.control < 2e-5, `membrane max abs error ${membraneError.control}`);
  assert.equal(membrane.gradient.weights, null);
  assert.equal(membraneObjective({ perSpan: 2 }).evaluate(surface).value, membrane.value);
  assert.equal(membraneObjective({ nodes }).evaluate(surface).value, membrane.value);

  const area = nurbsAreaGradient(surface, nodes);
  const areaFd = finiteDifferenceNurbsGradient(surface, areaObjective({ nodes }));
  const areaError = maxError(area, { controlPoints: areaFd.gradient.controlPoints, weights: areaFd.gradient.weights ?? [] });
  assert.ok(areaError.control < 2e-5, `area max abs error ${areaError.control}`);
  assert.equal(area.gradient.weights, null);
  assert.equal(areaObjective({ nodes }).evaluate(surface).value, area.value);
});

test('position sensitivity exposes exact control and weight Jacobians at a sample', () => {
  const surface = fixture();
  const u = 0.37;
  const v = 0.62;
  const sensitivity = nurbsPositionSensitivity(surface, u, v);
  const reference = createSurfaceEvaluator(surface, false).eval(u, v);
  for (let axis = 0; axis < 3; axis++) {
    assert.ok(Math.abs(sensitivity.point[axis]! - reference.point[axis]!) < 1e-10);
    assert.ok(Math.abs(sensitivity.derivatives.u[axis]! - reference.su[axis]!) < 1e-10);
    assert.ok(Math.abs(sensitivity.derivatives.v[axis]! - reference.sv[axis]!) < 1e-10);
  }
  const h = 1e-6;
  for (const entry of sensitivity.controlBasis) {
    for (let axis = 0; axis < 3; axis++) {
      const plus = cloneSurface(surface);
      plus.controlPoints[entry.i]![entry.j]![axis] += h;
      const minus = cloneSurface(surface);
      minus.controlPoints[entry.i]![entry.j]![axis] -= h;
      const plusPoint = nurbsPositionSensitivity(plus, u, v).point;
      const minusPoint = nurbsPositionSensitivity(minus, u, v).point;
      const fd = (plusPoint[axis]! - minusPoint[axis]!) / (2 * h);
      assert.ok(Math.abs(fd - entry.value) < 1e-7, `control sensitivity (${entry.i},${entry.j}) axis ${axis}: ${fd} vs ${entry.value}`);
    }
  }
  for (const entry of sensitivity.weightSensitivity) {
    const plus = cloneSurface(surface);
    plus.weights[entry.i]![entry.j] += h;
    const minus = cloneSurface(surface);
    minus.weights[entry.i]![entry.j] -= h;
    const plusPoint = nurbsPositionSensitivity(plus, u, v).point;
    const minusPoint = nurbsPositionSensitivity(minus, u, v).point;
    for (let axis = 0; axis < 3; axis++) {
      const fd = (plusPoint[axis]! - minusPoint[axis]!) / (2 * h);
      assert.ok(Math.abs(fd - entry.vector[axis]) < 1e-7, `weight sensitivity (${entry.i},${entry.j}) axis ${axis}: ${fd} vs ${entry.vector[axis]}`);
    }
  }
});

test('differentiable geometry rejects singular area inputs and invalid samples explicitly', () => {
  const surface = fixture();
  const degenerate = cloneSurface(surface);
  for (const row of degenerate.controlPoints) {
    for (const point of row) {
      point[0] = 0;
      point[1] = 0;
      point[2] = 0;
    }
  }
  validateSurface(degenerate);
  const nodes = gaussNurbsQuadrature(surface, 1);
  assert.throws(() => nurbsAreaGradient(degenerate, nodes), NonDifferentiableError);
  assert.throws(() => areaObjective({ nodes }).evaluate(degenerate), NonDifferentiableError);
  assert.throws(
    () => nurbsPointFitGradient(surface, [{ u: -1, v: 0.5, target: [0, 0, 0] }]),
    /outside domain/,
  );
  assert.throws(
    () => nurbsPointFitGradient(surface, [{ u: 0.5, v: 0.5, target: [0, 0, 0], weight: -1 }]),
    /non-negative/,
  );
});
