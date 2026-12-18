import test from 'node:test';
import assert from 'node:assert/strict';
import { optimizeSubdCageSilhouette } from '../src/core/diff/subd-silhouette-optimize.js';
import { orthographicSilhouetteSamplePoints } from '../src/core/diff/silhouette.js';
import type { SilhouetteMeshFitView } from '../src/core/diff/silhouette-optimize.js';
import { subdivideCatmullClark } from '../src/core/subdivision/catmull-clark.js';
import type { DiffTriangleMesh } from '../src/core/diff/mesh.js';
import type { PolygonMesh } from '../src/core/subdivision/types.js';
import type { Vec3 } from '../src/core/math.js';

const CUBE_VERTICES: Vec3[] = [
  [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
  [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
];
const CUBE_FACES: number[][] = [
  [0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4],
  [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7],
];
const CUBE: PolygonMesh = { vertices: CUBE_VERTICES, faces: CUBE_FACES };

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

function triangleMesh(mesh: PolygonMesh): DiffTriangleMesh {
  const triangles: DiffTriangleMesh['triangles'] = [];
  for (const face of mesh.faces) {
    for (let i = 1; i + 1 < face.length; i++) triangles.push([face[0]!, face[i]!, face[i + 1]!]);
  }
  return { vertices: mesh.vertices.map((vertex) => [...vertex] as Vec3), triangles };
}

function viewsFor(target: DiffTriangleMesh): SilhouetteMeshFitView[] {
  return [[1, 1, 1], [1, -1, 1], [-1, 1, 1]].map((view) => {
    const camera = cameraFromView(view as Vec3);
    return {
      camera,
      targets: orthographicSilhouetteSamplePoints(target, camera, { samplesPerEdge: 1 }),
    };
  });
}

test('SubD cage silhouette optimization recovers a deformed Catmull-Clark cube', () => {
  const targetScale: Vec3 = [1.15, 0.9, 1.1];
  const targetCage: PolygonMesh = {
    vertices: CUBE_VERTICES.map(([x, y, z]) => [x * targetScale[0], y * targetScale[1], z * targetScale[2]] as Vec3),
    faces: CUBE_FACES,
  };
  const targetDisplay = triangleMesh(subdivideCatmullClark(targetCage, 2));
  const start: PolygonMesh = { vertices: CUBE_VERTICES.map((point) => [...point] as Vec3), faces: CUBE_FACES.map((face) => [...face]) };
  const before = JSON.stringify(start);
  const result = optimizeSubdCageSilhouette(start, {
    scheme: 'catmull-clark',
    levels: 2,
    views: viewsFor(targetDisplay),
    lbfgs: { maxIterations: 500, initialStep: 0.01, maxBacktracks: 100 },
  });
  assert.equal(JSON.stringify(start), before);
  assert.ok(result.initial.value > 0.2);
  assert.ok(result.final.value < 1e-3, `final silhouette energy ${result.final.value}`);
  let maxCageError = 0;
  for (let vertex = 0; vertex < targetCage.vertices.length; vertex++) {
    maxCageError = Math.max(maxCageError, Math.hypot(
      result.cage.vertices[vertex]![0] - targetCage.vertices[vertex]![0],
      result.cage.vertices[vertex]![1] - targetCage.vertices[vertex]![1],
      result.cage.vertices[vertex]![2] - targetCage.vertices[vertex]![2],
    ));
  }
  assert.ok(maxCageError < 0.01, `max cage error ${maxCageError}`);
});

test('SubD cage silhouette optimizer validates scheme and levels', () => {
  const view = viewsFor(triangleMesh(CUBE))[0]!;
  assert.throws(() => optimizeSubdCageSilhouette(CUBE, { scheme: 'catmull-clark', levels: 7, views: [view] }), /Subdivision levels/);
  assert.throws(() => optimizeSubdCageSilhouette(CUBE, { scheme: 'unknown' as never, levels: 1, views: [view] }), /unsupported subdivision scheme/);
  assert.throws(() => optimizeSubdCageSilhouette(CUBE, { scheme: 'catmull-clark', levels: 1, views: [] }), /at least one view/);
});
