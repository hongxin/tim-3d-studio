import test from 'node:test';
import assert from 'node:assert/strict';
import { PolygonTopology } from '../src/core/subdivision/topology.js';
import { insertClosedRingLoop, insertRingLoop } from '../src/core/subdivision/ring-loop.js';
import type { PolygonMesh } from '../src/core/subdivision/types.js';

const CUBE: PolygonMesh = {
  vertices: [
    [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
    [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
  ],
  faces: [
    [0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4],
    [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7],
  ],
};

test('closed quad-ring insertion splits every ring edge and inserts one closed loop', () => {
  const result = insertClosedRingLoop(CUBE, [0, 1]);
  const topology = new PolygonTopology(result.mesh);
  assert.equal(result.ringFaceCount, 4);
  assert.equal(result.ringEdgeCount, 4);
  assert.equal(result.splitEdges.length, 4);
  assert.equal(result.loopEdges.length, 4);
  assert.equal(result.mesh.vertices.length, 12);
  assert.equal(result.mesh.faces.length, 10);
  assert.equal(topology.edges.length, 20);
  assert.equal(topology.summary.closed, true);
  assert.equal(topology.summary.components, 1);
  assert.equal(topology.summary.faceCount, 10);
  for (const split of result.splitEdges) {
    assert.equal(topology.incidentEdges[split.midpoint]!.length, 4);
    const expected: [number, number, number] = [
      (CUBE.vertices[split.edge[0]][0] + CUBE.vertices[split.edge[1]][0]) / 2,
      (CUBE.vertices[split.edge[0]][1] + CUBE.vertices[split.edge[1]][1]) / 2,
      (CUBE.vertices[split.edge[0]][2] + CUBE.vertices[split.edge[1]][2]) / 2,
    ];
    assert.deepEqual(result.mesh.vertices[split.midpoint], expected);
  }
});

test('loop offset and flip choose the support-loop rail', () => {
  const low = insertClosedRingLoop(CUBE, [0, 4], { offset: 0.25 });
  for (const split of low.splitEdges) assert.ok(Math.abs(low.mesh.vertices[split.midpoint]![2] + 0.5) < 1e-12);
  const high = insertClosedRingLoop(CUBE, [0, 4], { offset: 0.25, flip: true });
  for (const split of high.splitEdges) assert.ok(Math.abs(high.mesh.vertices[split.midpoint]![2] - 0.5) < 1e-12);
  const middle = insertClosedRingLoop(CUBE, [0, 4], { offset: 0.5 });
  for (const split of middle.splitEdges) assert.ok(Math.abs(middle.mesh.vertices[split.midpoint]![2]) < 1e-12);
  assert.throws(() => insertClosedRingLoop(CUBE, [0, 4], { offset: 0 }), /strictly between 0 and 1/);
  assert.throws(() => insertClosedRingLoop(CUBE, [0, 4], { offset: 1 }), /strictly between 0 and 1/);
});

test('open quad-ring insertion works from an interior or boundary seed', () => {
  const strip: PolygonMesh = {
    vertices: [[0, 0, 0], [1, 0, 0], [2, 0, 0], [0, 1, 0], [1, 1, 0], [2, 1, 0]],
    faces: [[0, 1, 4, 3], [1, 2, 5, 4]],
  };
  const open = insertRingLoop(strip, [1, 4]);
  const openTopology = new PolygonTopology(open.mesh);
  assert.equal(open.closed, false);
  assert.equal(open.ringFaceCount, 2);
  assert.equal(open.ringEdgeCount, 3);
  assert.equal(open.loopEdges.length, 2);
  assert.equal(open.mesh.vertices.length, 9);
  assert.equal(open.mesh.faces.length, 4);
  assert.equal(openTopology.edges.length, 12);
  assert.equal(openTopology.summary.boundaryEdges, 8);
  assert.equal(openTopology.summary.components, 1);

  const quad: PolygonMesh = { vertices: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], faces: [[0, 1, 2, 3]] };
  const boundarySeed = insertRingLoop(quad, [0, 1]);
  assert.equal(boundarySeed.closed, false);
  assert.equal(boundarySeed.ringFaceCount, 1);
  assert.equal(boundarySeed.ringEdgeCount, 2);
  assert.equal(boundarySeed.loopEdges.length, 1);
  assert.equal(boundarySeed.mesh.vertices.length, 6);
  assert.equal(boundarySeed.mesh.faces.length, 2);
  assert.throws(() => insertRingLoop(strip, [0, 5]), /Cage has no edge/);
});

test('closed quad-ring insertion rejects boundary seeds and open rings', () => {
  const quad: PolygonMesh = { vertices: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], faces: [[0, 1, 2, 3]] };
  assert.throws(() => insertClosedRingLoop(quad, [0, 1]), /two adjacent faces/);
  const strip: PolygonMesh = {
    vertices: [[0, 0, 0], [1, 0, 0], [2, 0, 0], [0, 1, 0], [1, 1, 0], [2, 1, 0]],
    faces: [[0, 1, 4, 3], [1, 2, 5, 4]],
  };
  assert.throws(() => insertClosedRingLoop(strip, [1, 4]), /open boundary/);
});
