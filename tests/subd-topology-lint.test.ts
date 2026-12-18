import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeSubdTopology } from '../src/core/subdivision/topology-lint.js';
import type { PolygonMesh } from '../src/core/subdivision/types.js';

function cube(): PolygonMesh {
  return {
    vertices: [
      [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
      [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
    ],
    faces: [
      [0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4],
      [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7],
    ],
  };
}

function tetrahedron(): PolygonMesh {
  return {
    vertices: [[1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1]],
    faces: [[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3]],
  };
}

test('cage topology lint reports quad faces and extraordinary vertices for a cube', () => {
  const report = analyzeSubdTopology(cube(), 'catmull-clark');
  assert.equal(report.faceCount, 6);
  assert.equal(report.quadFaceCount, 6);
  assert.equal(report.triangleFaceCount, 0);
  assert.equal(report.ngonFaceCount, 0);
  assert.equal(report.quadFaceRatio, 1);
  assert.equal(report.interiorVertexCount, 8);
  assert.equal(report.boundaryVertexCount, 0);
  assert.equal(report.irregularInteriorVertexCount, 8);
  assert.deepEqual(report.interiorValenceHistogram, { '3': 8 });
  assert.ok(report.notes.some((note) => /irregular interior/i.test(note)));
  assert.ok(!report.notes.some((note) => /non-quad|triangle and/i.test(note)));
});

test('cage topology lint reports non-quad faces and scheme-specific valence', () => {
  const catmullClark = analyzeSubdTopology(tetrahedron(), 'catmull-clark');
  assert.equal(catmullClark.triangleFaceCount, 4);
  assert.equal(catmullClark.regularInteriorValence, 4);
  assert.equal(catmullClark.irregularInteriorVertexCount, 4);
  assert.ok(catmullClark.notes.some((note) => /triangle and 0 n-gon/i.test(note)));
  const loop = analyzeSubdTopology(tetrahedron(), 'loop');
  assert.equal(loop.regularInteriorValence, 6);
  assert.equal(loop.irregularInteriorVertexCount, 4);
  assert.ok(loop.notes.some((note) => /Loop regular valence 6/i.test(note)));
});
