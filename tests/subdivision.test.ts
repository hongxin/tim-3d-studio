import test from 'node:test';
import assert from 'node:assert/strict';
import type { Vec3 } from '../src/core/math.js';
import {
  PolygonTopology,
  subdivide,
  subdivideCatmullClark,
  subdivideLoop,
  type PolygonMesh,
} from '../src/core/subdivision/index.js';

function hasPoint(vertices: readonly Vec3[], point: Vec3, tolerance = 1e-12): boolean {
  return vertices.some((candidate) => candidate.every((value, index) => Math.abs(value - point[index]!) <= tolerance));
}

const CUBE: PolygonMesh = {
  vertices: [
    [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
    [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
  ],
  faces: [
    [0, 3, 2, 1],
    [4, 5, 6, 7],
    [0, 1, 5, 4],
    [1, 2, 6, 5],
    [2, 3, 7, 6],
    [3, 0, 4, 7],
  ],
};

const QUAD: PolygonMesh = {
  vertices: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]],
  faces: [[0, 1, 2, 3]],
};

const TRIANGLE: PolygonMesh = {
  vertices: [[0, 0, 0], [1, 0, 0], [0, 1, 0]],
  faces: [[0, 1, 2]],
};

const TETRA: PolygonMesh = {
  vertices: [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]],
  faces: [[0, 1, 2], [0, 3, 1], [0, 2, 3], [1, 3, 2]],
};

const OCTAHEDRON: PolygonMesh = {
  vertices: [[0, 0, 1], [1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0], [0, 0, -1]],
  faces: [
    [0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 1],
    [5, 2, 1], [5, 3, 2], [5, 4, 3], [5, 1, 4],
  ],
};

const PRISM: PolygonMesh = {
  vertices: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1]],
  faces: [
    [0, 2, 1],
    [3, 4, 5],
    [0, 1, 4, 3],
    [1, 2, 5, 4],
    [2, 0, 3, 5],
  ],
};

test('polygon cage topology: counts, boundary loops and genus', () => {
  const cube = new PolygonTopology(CUBE);
  assert.deepEqual(cube.summary, {
    vertexCount: 8,
    edgeCount: 12,
    faceCount: 6,
    boundaryEdges: 0,
    boundaryLoops: 0,
    components: 1,
    eulerCharacteristic: 2,
    genus: 0,
    closed: true,
  });
  assert.equal(cube.vertexValence.every((valence) => valence === 3), true);
  assert.ok(cube.vertexValence.every((valence) => valence > 0));

  const quad = new PolygonTopology(QUAD);
  assert.equal(quad.summary.boundaryEdges, 4);
  assert.equal(quad.summary.boundaryLoops, 1);
  assert.equal(quad.summary.eulerCharacteristic, 1);
  assert.equal(quad.summary.closed, false);
  assert.deepEqual([...quad.boundaryNeighbors[1]!].sort(), [0, 2]);

  const prism = new PolygonTopology(PRISM);
  assert.equal(prism.summary.vertexCount, 6);
  assert.equal(prism.summary.edgeCount, 9);
  assert.equal(prism.summary.faceCount, 5);
  assert.equal(prism.summary.eulerCharacteristic, 2);
  assert.equal(prism.summary.closed, true);
});

test('Catmull-Clark cube: known masks, quad topology and two levels', () => {
  const once = subdivideCatmullClark(CUBE, 1);
  const topology = new PolygonTopology(once);
  assert.equal(once.vertices.length, 26);
  assert.equal(once.faces.length, 24);
  assert.equal(topology.summary.edgeCount, 48);
  assert.equal(topology.summary.eulerCharacteristic, 2);
  assert.equal(topology.summary.closed, true);
  assert.equal(topology.summary.genus, 0);
  assert.ok(once.faces.every((face) => face.length === 4));
  // Original corners move to (5/9,5/9,5/9); face point (1,0,0); an edge point (0.75,0.75,0).
  assert.ok(hasPoint(once.vertices, [5 / 9, 5 / 9, 5 / 9]));
  assert.ok(hasPoint(once.vertices, [1, 0, 0]));
  assert.ok(hasPoint(once.vertices, [0.75, 0.75, 0]));

  const twice = subdivideCatmullClark(CUBE, 2);
  const topology2 = new PolygonTopology(twice);
  assert.equal(twice.vertices.length, 98);
  assert.equal(twice.faces.length, 96);
  assert.equal(topology2.summary.edgeCount, 192);
  assert.equal(topology2.summary.eulerCharacteristic, 2);
  assert.equal(topology2.summary.closed, true);
  assert.ok(twice.faces.every((face) => face.length === 4));
});

test('Catmull-Clark boundary rule and mixed polygon cages', () => {
  const quad = subdivideCatmullClark(QUAD, 1);
  const topology = new PolygonTopology(quad);
  assert.equal(quad.vertices.length, 9);
  assert.equal(quad.faces.length, 4);
  assert.equal(topology.summary.boundaryEdges, 8);
  assert.equal(topology.summary.boundaryLoops, 1);
  assert.equal(topology.summary.eulerCharacteristic, 1);
  assert.ok(quad.faces.every((face) => face.length === 4));
  for (const expected of [
    [0.125, 0.125, 0], [0.875, 0.125, 0], [0.875, 0.875, 0], [0.125, 0.875, 0],
    [0.5, 0, 0], [1, 0.5, 0], [0.5, 1, 0], [0, 0.5, 0], [0.5, 0.5, 0],
  ] as Vec3[]) {
    assert.ok(hasPoint(quad.vertices, expected), `missing ${JSON.stringify(expected)}`);
  }

  const prism = subdivideCatmullClark(PRISM, 1);
  const prismTopology = new PolygonTopology(prism);
  assert.equal(prism.vertices.length, 20);
  assert.equal(prism.faces.length, 18);
  assert.equal(prismTopology.summary.edgeCount, 36);
  assert.equal(prismTopology.summary.eulerCharacteristic, 2);
  assert.equal(prismTopology.summary.closed, true);
  assert.ok(prism.faces.every((face) => face.length === 4));
});

test('Loop tetrahedron and octahedron: interior masks and manifold output', () => {
  const tetra = subdivideLoop(TETRA, 1);
  const tetraTopology = new PolygonTopology(tetra);
  assert.equal(tetra.vertices.length, 10);
  assert.equal(tetra.faces.length, 16);
  assert.equal(tetraTopology.summary.edgeCount, 24);
  assert.equal(tetraTopology.summary.eulerCharacteristic, 2);
  assert.equal(tetraTopology.summary.closed, true);
  assert.ok(tetra.faces.every((face) => face.length === 3));
  assert.ok(hasPoint(tetra.vertices, [0.25, 0.25, 0.25]));
  assert.ok(hasPoint(tetra.vertices, [0.5, 0, 0]));

  const octahedron = subdivideLoop(OCTAHEDRON, 1);
  const octahedronTopology = new PolygonTopology(octahedron);
  assert.equal(octahedron.vertices.length, 18);
  assert.equal(octahedron.faces.length, 32);
  assert.equal(octahedronTopology.summary.edgeCount, 48);
  assert.equal(octahedronTopology.summary.eulerCharacteristic, 2);
  assert.ok(hasPoint(octahedron.vertices, [0, 0, 33 / 64]));
  assert.ok(hasPoint(octahedron.vertices, [0.375, 0, 0.375]));

  // Regular valence 6: a planar 6-triangle fan with an offset interior center
  // checks the 5/8 + 1/16-neighbour regular Loop mask and boundary rule.
  const fanVertices: Vec3[] = [[0.2, 0, 0]];
  for (let i = 0; i < 6; i++) {
    const angle = (2 * Math.PI * i) / 6;
    fanVertices.push([Math.cos(angle), Math.sin(angle), 0]);
  }
  const fanFaces: number[][] = [];
  for (let i = 0; i < 6; i++) fanFaces.push([0, 1 + i, 1 + ((i + 1) % 6)]);
  const fan: PolygonMesh = { vertices: fanVertices, faces: fanFaces };
  assert.equal(new PolygonTopology(fan).vertexValence[0], 6);
  const fanOut = subdivideLoop(fan, 1);
  const fanTopology = new PolygonTopology(fanOut);
  assert.equal(fanOut.vertices.length, 19);
  assert.equal(fanOut.faces.length, 24);
  assert.equal(fanTopology.summary.boundaryEdges, 12);
  assert.equal(fanTopology.summary.boundaryLoops, 1);
  assert.ok(hasPoint(fanOut.vertices, [0.125, 0, 0]));
});

test('Loop boundary rule and scheme input constraints', () => {
  const triangle = subdivideLoop(TRIANGLE, 1);
  const topology = new PolygonTopology(triangle);
  assert.equal(triangle.vertices.length, 6);
  assert.equal(triangle.faces.length, 4);
  assert.equal(topology.summary.boundaryEdges, 6);
  assert.equal(topology.summary.boundaryLoops, 1);
  assert.equal(topology.summary.eulerCharacteristic, 1);
  assert.ok(triangle.faces.every((face) => face.length === 3));
  assert.ok(hasPoint(triangle.vertices, [0.125, 0.125, 0]));
  assert.ok(hasPoint(triangle.vertices, [0.75, 0.125, 0]));
  assert.ok(hasPoint(triangle.vertices, [0.125, 0.75, 0]));
  assert.ok(hasPoint(triangle.vertices, [0.5, 0.5, 0]));
  assert.throws(() => subdivideLoop(QUAD), /triangle cage/);
});

test('cage validation rejects non-manifold, inconsistent and degenerate input', () => {
  assert.throws(() => new PolygonTopology({
    vertices: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1]],
    faces: [[0, 1, 2], [1, 0, 3], [0, 1, 4]],
  }), /Non-manifold cage edge/);
  assert.throws(() => new PolygonTopology({
    vertices: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, -1, 0]],
    faces: [[0, 1, 2], [0, 1, 3]],
  }), /inconsistent winding/);
  assert.throws(() => new PolygonTopology({
    vertices: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0]],
    faces: [[0, 1, 2], [0, 3, 4]],
  }), /boundary vertex|non-manifold/i);
  assert.throws(() => new PolygonTopology({
    vertices: [...CUBE.vertices, [2, 2, 2]],
    faces: CUBE.faces,
  }), /isolated/);
  assert.throws(() => new PolygonTopology({
    vertices: [[0, 0, 0], [1, 0, 0], [2, 0, 0]],
    faces: [[0, 1, 2]],
  }), /zero-area|zero or near-zero/);
  assert.throws(() => new PolygonTopology({
    vertices: [[0, 0, 0], [1, 0, 0], [0, 1, 0]],
    faces: [[0, 1, 0]],
  }), /more than once/);
});

test('subdivision levels, clone semantics and deterministic output', () => {
  const copy = subdivide(QUAD, 'catmull-clark', 0);
  assert.deepEqual(copy, QUAD);
  assert.notEqual(copy, QUAD);
  assert.notEqual(copy.vertices, QUAD.vertices);
  assert.throws(() => subdivide(QUAD, 'catmull-clark', -1), /levels/);
  assert.throws(() => subdivide(QUAD, 'catmull-clark', 1.5), /levels/);
  assert.throws(() => subdivide(QUAD, 'catmull-clark', 7), /levels/);
  const first = subdivide(TETRA, 'loop', 1);
  const second = subdivide(TETRA, 'loop', 1);
  assert.deepEqual(first, second);
  assert.throws(() => subdivide(CUBE, 'loop', 1), /triangle cage/);
});
