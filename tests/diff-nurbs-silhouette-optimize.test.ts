import test from 'node:test';
import assert from 'node:assert/strict';
import { revolveSurface } from '../src/core/nurbs/constructors.js';
import { evaluateNurbsSilhouetteFit, optimizeNurbsSilhouette, nurbsSilhouetteDisplayMesh } from '../src/core/diff/nurbs-silhouette-optimize.js';
import { orthographicSilhouetteSamplePoints } from '../src/core/diff/silhouette.js';
import type { SilhouetteMeshFitView } from '../src/core/diff/silhouette-optimize.js';
import type { NurbsSurface } from '../src/core/nurbs/surface.js';
import type { Vec3 } from '../src/core/math.js';

function normalize(vector: Vec3): Vec3 {
  const length = Math.hypot(...vector);
  return [vector[0] / length, vector[1] / length, vector[2] / length];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function cameraFromView(view: Vec3): { right: Vec3; up: Vec3 } {
  const direction = normalize(view);
  const right = normalize(cross([0, 0, 1], direction));
  return { right, up: normalize(cross(direction, right)) };
}

function viewsFor(mesh: { vertices: Vec3[]; triangles: [number, number, number][] }): SilhouetteMeshFitView[] {
  return [[1, 1, 1], [1, -1, 1], [-1, 1, 1]].map((view) => {
    const camera = cameraFromView(view as Vec3);
    return { camera, targets: orthographicSilhouetteSamplePoints(mesh, camera, { samplesPerEdge: 1 }) };
  });
}

test('rational NURBS silhouette optimization recovers a scaled revolved surface', () => {
  const source = revolveSurface([[0.8, -1], [0.8, 1]], { angleDeg: 360 });
  const scale: Vec3 = [1.2, 0.9, 1.1];
  const target: NurbsSurface = {
    ...source,
    controlPoints: source.controlPoints.map((row) => row.map(([x, y, z]) => [x * scale[0], y * scale[1], z * scale[2]] as Vec3)),
    weights: source.weights.map((row) => [...row]),
    knotsU: [...source.knotsU],
    knotsV: [...source.knotsV],
  };
  const targetDisplay = nurbsSilhouetteDisplayMesh(target, { uSamples: 7, vSamples: 18 });
  assert.equal(targetDisplay.closedV, true);
  const before = JSON.stringify(source);
  const result = optimizeNurbsSilhouette(source, {
    uSamples: 7,
    vSamples: 18,
    views: viewsFor(targetDisplay.mesh),
    silhouette: { samplesPerEdge: 1 },
    lbfgs: { maxIterations: 500, initialStep: 0.01, maxBacktracks: 100 },
  });
  assert.equal(JSON.stringify(source), before);
  assert.equal(result.closedU, false);
  assert.equal(result.closedV, true);
  assert.equal(result.controlPointCount, source.controlPoints.length * source.controlPoints[0]!.length);
  assert.ok(result.initial.value > 0.5);
  assert.ok(result.final.value < 1e-3, `final silhouette energy ${result.final.value}`);
  let maxControlError = 0;
  for (let i = 0; i < source.controlPoints.length; i++) {
    for (let j = 0; j < source.controlPoints[0]!.length; j++) {
      const point = result.surface.controlPoints[i]![j]!;
      const expected = target.controlPoints[i]![j]!;
      maxControlError = Math.max(maxControlError, Math.hypot(point[0] - expected[0], point[1] - expected[1], point[2] - expected[2]));
    }
  }
  assert.ok(maxControlError < 0.01, `max control-point error ${maxControlError}`);
});

test('NURBS silhouette optimizer fits non-anchor rational weights', () => {
  const source = revolveSurface([[0.8, -1], [0.8, 1]], { angleDeg: 360 });
  const target: NurbsSurface = {
    ...source,
    controlPoints: source.controlPoints.map((row) => row.map((point) => [...point] as Vec3)),
    weights: source.weights.map((row) => row.map(() => 1)),
    knotsU: [...source.knotsU],
    knotsV: [...source.knotsV],
  };
  const targetDisplay = nurbsSilhouetteDisplayMesh(target, { uSamples: 7, vSamples: 18 });
  const result = optimizeNurbsSilhouette(source, {
    uSamples: 7,
    vSamples: 18,
    views: viewsFor(targetDisplay.mesh),
    silhouette: { samplesPerEdge: 1 },
    optimizeControlPoints: false,
    optimizeWeights: true,
    lbfgs: { maxIterations: 500, initialStep: 0.01, maxBacktracks: 100 },
  });
  assert.deepEqual(result.optimized, { controlPoints: false, weights: true, weightAnchor: [0, 0] });
  assert.equal(JSON.stringify(result.surface.controlPoints), JSON.stringify(source.controlPoints));
  assert.ok(result.initial.value > 0.05);
  assert.ok(result.final.value < 1e-4, `final weighted silhouette energy ${result.final.value}`);
  let maxWeightError = 0;
  for (let i = 0; i < source.weights.length; i++) {
    for (let j = 0; j < source.weights[0]!.length; j++) {
      maxWeightError = Math.max(maxWeightError, Math.abs(result.surface.weights[i]![j]! - target.weights[i]![j]!));
    }
  }
  assert.ok(maxWeightError < 0.01, `max weight error ${maxWeightError}`);
});

test('NURBS silhouette weight gradient matches finite differences and respects the weight-scale gauge', () => {
  const source = revolveSurface([[0.8, -1], [0.8, 1]], { angleDeg: 360 });
  const target: NurbsSurface = {
    ...source,
    controlPoints: source.controlPoints.map((row) => row.map((point) => [...point] as Vec3)),
    weights: source.weights.map((row) => row.map(() => 1)),
    knotsU: [...source.knotsU],
    knotsV: [...source.knotsV],
  };
  const targetDisplay = nurbsSilhouetteDisplayMesh(target, { uSamples: 7, vSamples: 18 });
  const options = { uSamples: 7, vSamples: 18, views: viewsFor(targetDisplay.mesh), silhouette: { samplesPerEdge: 1 } };
  const evaluation = evaluateNurbsSilhouetteFit(source, options);
  const epsilon = 1e-6;
  for (let i = 0; i < source.weights.length; i++) {
    for (let j = 0; j < source.weights[0]!.length; j++) {
      if (i === 0 && j === 0) continue;
      const plus = { ...source, weights: source.weights.map((row) => [...row]) };
      const minus = { ...source, weights: source.weights.map((row) => [...row]) };
      plus.weights[i]![j] = plus.weights[i]![j]! + epsilon;
      minus.weights[i]![j] = minus.weights[i]![j]! - epsilon;
      const fd = (evaluateNurbsSilhouetteFit(plus, options).evaluation.value - evaluateNurbsSilhouetteFit(minus, options).evaluation.value) / (2 * epsilon);
      assert.ok(Math.abs(fd - evaluation.weightGradient[i]![j]!) < 1e-6, `weight gradient FD at (${i},${j})`);
    }
  }
  let gaugeDot = 0;
  for (let i = 0; i < source.weights.length; i++) {
    for (let j = 0; j < source.weights[0]!.length; j++) gaugeDot += source.weights[i]![j]! * evaluation.weightGradient[i]![j]!;
  }
  assert.ok(Math.abs(gaugeDot) < 1e-10, `global weight-scale gauge derivative ${gaugeDot}`);
});

test('NURBS silhouette optimizer validates views and sampling', () => {
  const surface = revolveSurface([[0.8, -1], [0.8, 1]], { angleDeg: 360 });
  const display = nurbsSilhouetteDisplayMesh(surface, { uSamples: 4, vSamples: 6 });
  assert.throws(() => optimizeNurbsSilhouette(surface, { views: [] }), /at least one view/);
  assert.throws(() => optimizeNurbsSilhouette(surface, { uSamples: 1, views: viewsFor(display.mesh) }), /samples must be an integer/);
  assert.throws(() => optimizeNurbsSilhouette(surface, { vSamples: 2.5, views: viewsFor(display.mesh) }), /samples must be an integer/);
  assert.throws(() => optimizeNurbsSilhouette(surface, { views: viewsFor(display.mesh), optimizeControlPoints: false }), /nothing to optimize/);
  assert.throws(() => optimizeNurbsSilhouette(surface, { views: viewsFor(display.mesh), optimizeWeights: true, weightAnchor: [99, 0] }), /weight anchor is outside/);
});
