import test from 'node:test';
import assert from 'node:assert/strict';
import { catmullClarkStep, subdivideCatmullClark } from '../src/core/subdivision/catmull-clark.js';
import { subdivideTagged, type CreaseEdge } from '../src/core/subdivision/tagged.js';
import type { PolygonMesh } from '../src/core/subdivision/types.js';
import type { Vec3 } from '../src/core/math.js';

function cube(): PolygonMesh {
  return {
    vertices: [
      [-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5],
      [-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5],
    ],
    faces: [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]],
  };
}

function tetrahedron(): PolygonMesh {
  return {
    vertices: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]],
    faces: [[0, 2, 1], [0, 1, 3], [1, 2, 3], [2, 0, 3]],
  };
}

function allEdges(mesh: PolygonMesh): CreaseEdge[] {
  const edges: CreaseEdge[] = [];
  const seen = new Set<string>();
  for (const face of mesh.faces) {
    for (let i = 0; i < face.length; i++) {
      const a = face[i]!;
      const b = face[(i + 1) % face.length]!;
      const key = a < b ? `${a}:${b}` : `${b}:${a}`;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push(a < b ? [a, b] : [b, a]);
    }
  }
  return edges;
}

function bbox(mesh: PolygonMesh): { min: Vec3; max: Vec3 } {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const point of mesh.vertices) {
    for (let axis = 0; axis < 3; axis++) {
      min[axis] = Math.min(min[axis], point[axis]!);
      max[axis] = Math.max(max[axis], point[axis]!);
    }
  }
  return { min, max };
}

test('all-creased Catmull-Clark cube stays on the original cube faces', () => {
  const mesh = cube();
  const tags = { creaseEdges: allEdges(mesh), corners: [0, 1, 2, 3, 4, 5, 6, 7] };
  const refined = subdivideTagged(mesh, 'catmull-clark', 3, tags);
  for (const point of refined.mesh.vertices) {
    assert.ok(point.some((value) => Math.abs(Math.abs(value) - 0.5) < 1e-9), `point ${point.join(',')} left the cube surface`);
  }
  const box = bbox(refined.mesh);
  for (let axis = 0; axis < 3; axis++) {
    assert.ok(Math.abs(box.min[axis]! + 0.5) < 1e-12);
    assert.ok(Math.abs(box.max[axis]! - 0.5) < 1e-12);
  }
  for (let i = 0; i < 8; i++) assert.deepEqual(refined.mesh.vertices[i], mesh.vertices[i]);
  assert.equal(refined.tags.corners.length, 8);
  assert.equal(refined.tags.creaseEdges.length, 12 * 2 ** 3);

  const smooth = subdivideCatmullClark(mesh, 3);
  const smoothBox = bbox(smooth);
  assert.ok(smoothBox.max[0]! < 0.45, 'smooth cube should shrink away from the creased limit');
});

test('all-creased Loop tetrahedron stays on the original tetrahedron faces', () => {
  const mesh = tetrahedron();
  const tags = { creaseEdges: allEdges(mesh), corners: [0, 1, 2, 3] };
  const refined = subdivideTagged(mesh, 'loop', 3, tags);
  for (const point of refined.mesh.vertices) {
    const faceDistance = Math.min(
      Math.abs(point[0]!),
      Math.abs(point[1]!),
      Math.abs(point[2]!),
      Math.abs(point[0]! + point[1]! + point[2]! - 1),
    );
    assert.ok(faceDistance < 1e-12, `Loop point ${point.join(',')} left the tetrahedron surface`);
  }
  for (let i = 0; i < 4; i++) assert.deepEqual(refined.mesh.vertices[i], mesh.vertices[i]);
  assert.equal(refined.tags.creaseEdges.length, 6 * 2 ** 3);
});

test('corner tags fix a vertex while untagged vertices continue to smooth', () => {
  const mesh = cube();
  const frozen = subdivideTagged(mesh, 'catmull-clark', 2, { corners: [0] });
  assert.deepEqual(frozen.mesh.vertices[0], mesh.vertices[0]);
  const smooth = subdivideTagged(mesh, 'catmull-clark', 2);
  const original = mesh.vertices[0]!;
  const moved = smooth.mesh.vertices[0]!;
  assert.ok(Math.hypot(moved[0] - original[0], moved[1] - original[1], moved[2] - original[2]) > 0.05);
});

test('closed crease loops propagate and malformed crease tags are rejected', () => {
  const mesh = cube();
  const topLoop: CreaseEdge[] = [[4, 5], [5, 6], [6, 7], [7, 4]];
  const refined = subdivideTagged(mesh, 'catmull-clark', 2, { creaseEdges: topLoop });
  assert.ok(refined.tags.creaseEdges.length === 16);
  assert.throws(
    () => subdivideTagged(mesh, 'catmull-clark', 1, { creaseEdges: [[0, 1], [1, 0]] }),
    /duplicate crease edge/,
  );
  assert.throws(
    () => subdivideTagged(mesh, 'catmull-clark', 1, { creaseEdges: [[0, 9]] }),
    /out-of-range endpoint/,
  );
});


test('darts use the smooth vertex rule and three incident creases automatically corner', () => {
  const mesh = cube();
  const smooth = catmullClarkStep(mesh);
  const single = subdivideTagged(mesh, 'catmull-clark', 1, { creaseEdges: [[0, 1]] });
  assert.equal(single.tags.creaseEdges.length, 2);
  assert.deepEqual(single.mesh.vertices[0], smooth.vertices[0]);
  assert.deepEqual(single.mesh.vertices[1], smooth.vertices[1]);
  assert.ok(Math.hypot(
    single.mesh.vertices[0]![0]! - mesh.vertices[0]![0]!,
    single.mesh.vertices[0]![1]! - mesh.vertices[0]![1]!,
    single.mesh.vertices[0]![2]! - mesh.vertices[0]![2]!,
  ) > 0.05);

  const triple = subdivideTagged(mesh, 'catmull-clark', 1, { creaseEdges: [[0, 1], [0, 3], [0, 4]] });
  assert.equal(triple.tags.creaseEdges.length, 6);
  assert.deepEqual(triple.mesh.vertices[0], mesh.vertices[0]);
  for (const dart of [1, 3, 4]) {
    assert.deepEqual(triple.mesh.vertices[dart], smooth.vertices[dart]);
  }
});
