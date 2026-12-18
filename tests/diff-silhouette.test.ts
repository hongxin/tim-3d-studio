import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize, type Vec3 } from '../src/core/math.js';
import type { DiffTriangleMesh } from '../src/core/diff/mesh.js';
import {
  orthographicSilhouetteChamferGradient,
  orthographicSilhouetteSamplePoints,
  type OrthographicCamera,
  type Point2,
} from '../src/core/diff/silhouette.js';

const CAMERA: OrthographicCamera = { right: [1, 0, 0], up: [0, 1, 0], scale: 1, offset: [0, 0] };

function cube(): DiffTriangleMesh {
  return {
    vertices: [
      [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
      [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
    ],
    triangles: [
      [0, 3, 2], [0, 2, 1], [4, 5, 6], [4, 6, 7],
      [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5],
      [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7],
    ],
  };
}

function square(): DiffTriangleMesh {
  return {
    vertices: [[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0]],
    triangles: [[0, 1, 2], [0, 2, 3]],
  };
}

test('orthographic silhouette sampling finds the six cube outline edges', () => {
  const camera: OrthographicCamera = {
    right: normalize([1, -1, 0]),
    up: normalize([1, 1, -2]),
  };
  const points = orthographicSilhouetteSamplePoints(cube(), camera, { includeBoundary: false, samplesPerEdge: 1 });
  assert.equal(points.length, 6);
  assert.ok(points.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)));
});

test('silhouette Chamfer gradient matches central differences', () => {
  const mesh = square();
  const offset: Point2 = [0.05, 0.07];
  const samples = orthographicSilhouetteSamplePoints(mesh, CAMERA);
  const targets: Point2[] = samples.map(([x, y]) => [x + offset[0], y + offset[1]]);
  const evaluation = orthographicSilhouetteChamferGradient(mesh, CAMERA, targets);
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
        values.push(orthographicSilhouetteChamferGradient({ vertices: shifted, triangles: mesh.triangles }, CAMERA, targets).value);
      }
      const finiteDifference = (values[0]! - values[1]!) / (2 * epsilon);
      maxError = Math.max(maxError, Math.abs(finiteDifference - evaluation.gradient[vertex]![axis]!));
    }
  }
  assert.ok(maxError < 1e-7, `max central-difference error ${maxError}`);
});

test('silhouette objective rejects invalid targets and degenerate or invisible geometry', () => {
  assert.throws(
    () => orthographicSilhouetteChamferGradient(square(), CAMERA, []),
    /must not be empty/,
  );
  assert.throws(
    () => orthographicSilhouetteSamplePoints(
      { vertices: [[0, 0, 0], [1, 0, 0], [2, 0, 0]], triangles: [[0, 1, 2]] },
      CAMERA,
    ),
    /degenerate/,
  );
  assert.throws(
    () => orthographicSilhouetteChamferGradient(square(), CAMERA, [[0, 0]], { includeBoundary: false }),
    /no silhouette samples/,
  );
});
