import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateSilhouetteMeshFit, optimizeSilhouetteMesh, type SilhouetteMeshFitOptions, type SilhouetteMeshFitView } from '../src/core/diff/silhouette-optimize.js';
import { orthographicSilhouetteSamplePoints } from '../src/core/diff/silhouette.js';
import type { DiffTriangleMesh } from '../src/core/diff/mesh.js';
import type { Vec3 } from '../src/core/math.js';

const CUBE_VERTICES: Vec3[] = [
  [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
  [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
];
const CUBE_TRIANGLES: DiffTriangleMesh['triangles'] = [
  [0, 3, 2], [0, 2, 1], [4, 5, 6], [4, 6, 7],
  [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5],
  [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7],
];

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
  const up = normalize(cross(direction, right));
  return { right, up };
}

function viewsFor(target: DiffTriangleMesh): SilhouetteMeshFitView[] {
  return [[1, 1, 1], [1, -1, 1], [-1, 1, 1]].map((view) => {
    const camera = cameraFromView(view as Vec3);
    return { camera, targets: orthographicSilhouetteSamplePoints(target, camera, { samplesPerEdge: 2 }) };
  });
}

test('multi-view silhouette optimization recovers a scaled target box', () => {
  const targetScale: Vec3 = [1.35, 0.8, 1.15];
  const target: DiffTriangleMesh = {
    vertices: CUBE_VERTICES.map(([x, y, z]) => [x * targetScale[0], y * targetScale[1], z * targetScale[2]] as Vec3),
    triangles: CUBE_TRIANGLES,
  };
  const source: DiffTriangleMesh = { vertices: CUBE_VERTICES.map((point) => [...point] as Vec3), triangles: CUBE_TRIANGLES };
  const before = JSON.stringify(source);
  const result = optimizeSilhouetteMesh(source, {
    views: viewsFor(target),
    silhouette: { samplesPerEdge: 2 },
    lbfgs: { maxIterations: 500, initialStep: 0.01, maxBacktracks: 100 },
  });
  assert.equal(JSON.stringify(source), before);
  assert.equal(result.viewCount, 3);
  assert.ok(result.initial.value > 0.5);
  assert.ok(result.final.value < 1e-3, `final silhouette energy ${result.final.value}`);
  let maxVertexError = 0;
  for (let vertex = 0; vertex < target.vertices.length; vertex++) {
    maxVertexError = Math.max(maxVertexError, Math.hypot(
      result.mesh.vertices[vertex]![0] - target.vertices[vertex]![0],
      result.mesh.vertices[vertex]![1] - target.vertices[vertex]![1],
      result.mesh.vertices[vertex]![2] - target.vertices[vertex]![2],
    ));
  }
  assert.ok(maxVertexError < 0.02, `max vertex error ${maxVertexError}`);
});

test('silhouette fit gradient includes optional cotan regularization', () => {
  const target: DiffTriangleMesh = {
    vertices: CUBE_VERTICES.map(([x, y, z]) => [x * 1.35, y * 0.8, z * 1.15] as Vec3),
    triangles: CUBE_TRIANGLES,
  };
  const source: DiffTriangleMesh = { vertices: CUBE_VERTICES.map((point) => [...point] as Vec3), triangles: CUBE_TRIANGLES };
  const options = {
    views: viewsFor(target),
    silhouette: { samplesPerEdge: 2 },
    cotanWeight: 1e-4,
  } satisfies Pick<SilhouetteMeshFitOptions, 'views' | 'silhouette' | 'cotanWeight'>;
  const evaluation = evaluateSilhouetteMeshFit(source, options);
  assert.ok(evaluation.regularizationValue > 0);
  assert.ok(evaluation.value > evaluation.viewValues.reduce((sum, value) => sum + value, 0));
  const epsilon = 1e-6;
  for (let vertex = 0; vertex < source.vertices.length; vertex++) {
    for (let axis = 0; axis < 3; axis++) {
      const values: number[] = [];
      for (const sign of [1, -1]) {
        const vertices = source.vertices.map((point, index) => index === vertex
          ? point.map((value, k) => (k === axis ? value + sign * epsilon : value)) as Vec3
          : point);
        values.push(evaluateSilhouetteMeshFit({ vertices, triangles: source.triangles }, options).value);
      }
      const fd = (values[0]! - values[1]!) / (2 * epsilon);
      assert.ok(Math.abs(fd - evaluation.gradient[vertex]![axis]!) < 1e-6, `regularized silhouette FD vertex ${vertex} axis ${axis}`);
    }
  }
});

test('silhouette optimizer validates view and weight inputs', () => {
  const mesh: DiffTriangleMesh = { vertices: CUBE_VERTICES, triangles: CUBE_TRIANGLES };
  const view = viewsFor(mesh)[0]!;
  assert.throws(() => optimizeSilhouetteMesh(mesh, { views: [] }), /at least one view/);
  assert.throws(() => optimizeSilhouetteMesh(mesh, { views: [{ ...view, targets: [] }] }), /target point set/);
  assert.throws(() => optimizeSilhouetteMesh(mesh, { views: [{ ...view, weight: -1 }] }), /weight must be finite/);
  assert.throws(() => optimizeSilhouetteMesh(mesh, { views: [{ ...view, weight: 0 }] }), /at least one positive view weight/);
  assert.throws(() => evaluateSilhouetteMeshFit(mesh, { views: [view], cotanWeight: -1 }), /cotan weight must be finite/);
});
