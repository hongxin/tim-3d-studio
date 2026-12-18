import test from 'node:test';
import assert from 'node:assert/strict';
import { gaussianCurvatureEnergyGradient, integratedGaussianCurvatureGradient } from '../src/core/diff/curvature.js';
import type { DiffTriangleMesh } from '../src/core/diff/mesh.js';
import type { Vec3 } from '../src/core/math.js';

function octahedron(): DiffTriangleMesh {
  const vertices: Vec3[] = [
    [1.1, 0.1, -0.1], [-1.2, 0.05, 0.15], [0.05, 1.0, 0.2],
    [0.1, -1.15, -0.05], [-0.1, 0.15, 1.2], [0.2, -0.1, -1.1],
  ];
  const triangles: Array<[number, number, number]> = [
    [0, 2, 4], [2, 1, 4], [1, 3, 4], [3, 0, 4],
    [2, 0, 5], [1, 2, 5], [3, 1, 5], [0, 3, 5],
  ];
  return { vertices, triangles };
}

test('discrete Gaussian curvature energy gradient matches central differences on a closed mesh', () => {
  const mesh = octahedron();
  const evaluation = gaussianCurvatureEnergyGradient(mesh);
  assert.equal(evaluation.method, 'analytic');
  assert.equal(evaluation.differentiable, true);
  assert.ok(evaluation.value > 0);
  const epsilon = 1e-6;
  let maxError = 0;
  for (let vertex = 0; vertex < mesh.vertices.length; vertex++) {
    for (let axis = 0; axis < 3; axis++) {
      const values: number[] = [];
      for (const sign of [1, -1]) {
        const shifted = mesh.vertices.map((point, index) => index === vertex
          ? point.map((value, k) => (k === axis ? value + sign * epsilon : value)) as Vec3
          : point);
        values.push(gaussianCurvatureEnergyGradient({ vertices: shifted, triangles: mesh.triangles }).value);
      }
      const finiteDifference = (values[0]! - values[1]!) / (2 * epsilon);
      maxError = Math.max(maxError, Math.abs(finiteDifference - evaluation.gradient[vertex]![axis]!));
    }
  }
  assert.ok(maxError < 1e-6, `max finite-difference error ${maxError}`);
  const sum: Vec3 = [0, 0, 0];
  for (const point of evaluation.gradient) {
    sum[0] += point[0];
    sum[1] += point[1];
    sum[2] += point[2];
  }
  assert.ok(Math.hypot(sum[0], sum[1], sum[2]) < 1e-9);

  const angle = 0.55;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const moved = {
    vertices: mesh.vertices.map(([x, y, z]) => [c * x - s * y + 3, s * x + c * y - 2, z + 4] as Vec3),
    triangles: mesh.triangles,
  };
  const movedEvaluation = gaussianCurvatureEnergyGradient(moved);
  assert.ok(Math.abs(movedEvaluation.value - evaluation.value) < 1e-10);
});

test('open fan gradients include boundary-vertex positions through interior angle defects', () => {
  const center: Vec3 = [0, 0, 0.35];
  const rim: Vec3[] = Array.from({ length: 6 }, (_, i) => [Math.cos((i * Math.PI) / 3), Math.sin((i * Math.PI) / 3), 0] as Vec3);
  const fan: DiffTriangleMesh = {
    vertices: [center, ...rim],
    triangles: Array.from({ length: 6 }, (_, i) => [0, i + 1, ((i + 1) % 6) + 1] as [number, number, number]),
  };
  const evaluation = gaussianCurvatureEnergyGradient(fan);
  assert.ok(evaluation.value > 0);
  assert.ok(Math.hypot(...evaluation.gradient[1]!) > 0);
  const epsilon = 1e-6;
  let maxError = 0;
  for (let vertex = 0; vertex < fan.vertices.length; vertex++) {
    for (let axis = 0; axis < 3; axis++) {
      const values: number[] = [];
      for (const sign of [1, -1]) {
        const shifted = fan.vertices.map((point, index) => index === vertex
          ? point.map((value, k) => (k === axis ? value + sign * epsilon : value)) as Vec3
          : point);
        values.push(gaussianCurvatureEnergyGradient({ vertices: shifted, triangles: fan.triangles }).value);
      }
      maxError = Math.max(maxError, Math.abs((values[0]! - values[1]!) / (2 * epsilon) - evaluation.gradient[vertex]![axis]!));
    }
  }
  assert.ok(maxError < 1e-6, `open-fan finite-difference error ${maxError}`);
});

test('Gaussian curvature energy excludes boundary vertices and rejects degenerate triangles', () => {
  const center: Vec3 = [0, 0, 0];
  const rim: Vec3[] = Array.from({ length: 6 }, (_, i) => [Math.cos((i * Math.PI) / 3), Math.sin((i * Math.PI) / 3), 0] as Vec3);
  const fan: DiffTriangleMesh = {
    vertices: [center, ...rim],
    triangles: Array.from({ length: 6 }, (_, i) => [0, i + 1, ((i + 1) % 6) + 1] as [number, number, number]),
  };
  const evaluation = gaussianCurvatureEnergyGradient(fan);
  assert.ok(evaluation.value < 1e-12);
  for (const point of evaluation.gradient) assert.ok(Math.hypot(point[0], point[1], point[2]) < 1e-12);
  assert.throws(
    () => gaussianCurvatureEnergyGradient({ vertices: [[0, 0, 0], [1, 0, 0], [2, 0, 0]], triangles: [[0, 1, 2]] }),
    /degenerate/,
  );
});

test('area-weighted Gaussian curvature energy gradient matches central differences and scales correctly', () => {
  const mesh = octahedron();
  const evaluation = integratedGaussianCurvatureGradient(mesh);
  assert.equal(evaluation.method, 'analytic');
  assert.ok(evaluation.value > 0);
  const epsilon = 1e-6;
  let maxError = 0;
  for (let vertex = 0; vertex < mesh.vertices.length; vertex++) {
    for (let axis = 0; axis < 3; axis++) {
      const values: number[] = [];
      for (const sign of [1, -1]) {
        const shifted = mesh.vertices.map((point, index) => index === vertex
          ? point.map((value, k) => (k === axis ? value + sign * epsilon : value)) as Vec3
          : point);
        values.push(integratedGaussianCurvatureGradient({ vertices: shifted, triangles: mesh.triangles }).value);
      }
      maxError = Math.max(maxError, Math.abs((values[0]! - values[1]!) / (2 * epsilon) - evaluation.gradient[vertex]![axis]!));
    }
  }
  assert.ok(maxError < 1e-5, `integrated finite-difference error ${maxError}`);
  const scaled = integratedGaussianCurvatureGradient({
    vertices: mesh.vertices.map(([x, y, z]) => [2 * x, 2 * y, 2 * z] as Vec3),
    triangles: mesh.triangles,
  });
  assert.ok(Math.abs(scaled.value * 4 - evaluation.value) < 1e-10);
});

test('area-weighted curvature gradient is finite on an open fan and rejects degenerate triangles', () => {
  const center: Vec3 = [0, 0, 0.35];
  const rim: Vec3[] = Array.from({ length: 6 }, (_, i) => [Math.cos((i * Math.PI) / 3), Math.sin((i * Math.PI) / 3), 0] as Vec3);
  const fan: DiffTriangleMesh = {
    vertices: [center, ...rim],
    triangles: Array.from({ length: 6 }, (_, i) => [0, i + 1, ((i + 1) % 6) + 1] as [number, number, number]),
  };
  const evaluation = integratedGaussianCurvatureGradient(fan);
  assert.ok(evaluation.value > 0);
  assert.ok(evaluation.gradient.every((point) => point.every((value) => Number.isFinite(value))));
  assert.throws(
    () => integratedGaussianCurvatureGradient({ vertices: [[0, 0, 0], [1, 0, 0], [2, 0, 0]], triangles: [[0, 1, 2]] }),
    /degenerate/,
  );
});
