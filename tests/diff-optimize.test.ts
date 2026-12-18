import test from 'node:test';
import assert from 'node:assert/strict';
import { interpolateSurface } from '../src/core/nurbs/constructors.js';
import { cloneSurface, evalSurface, validateSurface, type NurbsSurface } from '../src/core/nurbs/surface.js';
import { membraneObjective, pointFitObjective, type NurbsPointFitSample } from '../src/core/diff/nurbs.js';
import { minimizeLbfgs, optimizeNurbsObjective } from '../src/core/diff/optimize.js';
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

function samplesFrom(surface: NurbsSurface): NurbsPointFitSample[] {
  const samples: NurbsPointFitSample[] = [];
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 5; j++) {
      const u = 0.1 + i * 0.2;
      const v = 0.1 + j * 0.2;
      samples.push({ u, v, target: evalSurface(surface, u, v).point, weight: 1 });
    }
  }
  return samples;
}

test('L-BFGS minimizes a two-variable quadratic and records a monotone trace', () => {
  const result = minimizeLbfgs(
    (x) => ({
      value: 0.5 * ((x[0]! - 1) ** 2 + 2 * (x[1]! + 2) ** 2),
      gradient: [x[0]! - 1, 2 * (x[1]! + 2)],
    }),
    [-4, 5],
    { gradientTolerance: 1e-10, maxIterations: 100 },
  );
  assert.ok(Math.abs(result.x[0]! - 1) < 1e-9);
  assert.ok(Math.abs(result.x[1]! + 2) < 1e-9);
  assert.ok(result.converged);
  for (let i = 1; i < result.trace.length; i++) assert.ok(result.trace[i]!.value <= result.trace[i - 1]!.value + 1e-15);
});

test('optimizeNurbsObjective fits a deformed control net by point-fit control-point gradients', () => {
  const initial = fixture();
  const target = cloneSurface(initial);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    target.controlPoints[i]![j]![2] += 8 * Math.sin((i + 1) * 0.7) * Math.cos((j + 1) * 0.5);
    target.controlPoints[i]![j]![0] += 3 * Math.sin((i + 1) * 0.4);
  }
  const samples = samplesFrom(target);
  const before = cloneSurface(initial);
  const result = optimizeNurbsObjective(initial, pointFitObjective(samples), {
    maxIterations: 300,
    gradientTolerance: 1e-7,
  });
  assert.ok(result.initialValue > 1);
  assert.ok(result.finalValue < 1e-6, `final point-fit loss ${result.finalValue}`);
  assert.ok(result.finalValue < result.initialValue * 1e-8);
  assert.equal(result.converged, true);
  assert.deepEqual(initial, before, 'input surface must not be mutated');
  assert.equal(result.objectiveId, 'nurbs.point-fit');
  assert.equal(result.optimizeWeights, false);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    for (let axis = 0; axis < 3; axis++) {
      assert.ok(Math.abs(result.surface.controlPoints[i]![j]![axis] - target.controlPoints[i]![j]![axis]) < 2e-3);
    }
  }
});

test('optimizeNurbsObjective fits weights in log space with a fixed gauge anchor', () => {
  const initial = fixture();
  const target = cloneSurface(initial);
  target.weights[2]![2] = 1.8;
  const samples = samplesFrom(target);
  const result = optimizeNurbsObjective(initial, pointFitObjective(samples), {
    optimizeControlPoints: false,
    optimizeWeights: true,
    weightAnchor: [0, 0],
    maxIterations: 300,
    gradientTolerance: 1e-6,
  });
  assert.ok(result.initialValue > 1);
  assert.ok(result.finalValue < 1e-6, `final weight-fit loss ${result.finalValue}`);
  assert.equal(result.converged, true);
  assert.ok(result.surface.weights.every((row) => row.every((weight) => Number.isFinite(weight) && weight > 0)));
  assert.equal(result.surface.weights[0]![0], initial.weights[0]![0]);
  assert.ok(Math.abs(result.surface.weights[2]![2]! - 1.8) < 2e-3);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    assert.deepEqual(result.surface.controlPoints[i]![j], initial.controlPoints[i]![j]);
  }
  assert.equal(result.weightAnchor?.[0], 0);
  assert.equal(result.weightAnchor?.[1], 0);
});

test('optimizer refuses objectives without weight gradients and invalid modes', () => {
  const surface = fixture();
  const nodes = [{ u: 0.5, v: 0.5, weight: 1 }];
  assert.throws(
    () => optimizeNurbsObjective(surface, membraneObjective({ nodes }), { optimizeWeights: true }),
    /does not provide weight gradients/,
  );
  assert.throws(
    () => optimizeNurbsObjective(surface, pointFitObjective(samplesFrom(surface)), { optimizeControlPoints: false, optimizeWeights: false }),
    /nothing to optimize/,
  );
});
