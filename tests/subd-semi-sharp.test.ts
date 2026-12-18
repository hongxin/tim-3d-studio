import test from 'node:test';
import assert from 'node:assert/strict';
import { catmullClarkStep, subdivideCatmullClark } from '../src/core/subdivision/catmull-clark.js';
import { subdivideTagged, validateSubdivisionTags, type CreaseEdge, type SemiSharpEdge } from '../src/core/subdivision/tagged.js';
import { PolygonTopology } from '../src/core/subdivision/topology.js';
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

function square(): PolygonMesh {
  return { vertices: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], faces: [[0, 1, 2, 3]] };
}

const topLoop: CreaseEdge[] = [[4, 5], [5, 6], [6, 7], [7, 4]];

function semi(edges: CreaseEdge[], sharpness: number): SemiSharpEdge[] {
  return edges.map((edge) => ({ edge, sharpness }));
}

function topologyEdgeId(mesh: PolygonMesh, a: number, b: number): number {
  const topology = new PolygonTopology(mesh);
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  return topology.edges.find((edge) => edge.a === lo && edge.b === hi)!.id;
}

function blend(a: Vec3, b: Vec3, t: number): Vec3 {
  return [a[0] * (1 - t) + b[0] * t, a[1] * (1 - t) + b[1] * t, a[2] * (1 - t) + b[2] * t];
}

function samePoint(a: Vec3, b: Vec3, tolerance = 1e-12): boolean {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < tolerance;
}

test('semi-sharp tags reject boundary, non-positive and duplicate edges', () => {
  const mesh = square();
  assert.throws(
    () => validateSubdivisionTags(mesh, { semiSharpEdges: [{ edge: [0, 1], sharpness: 1 }] }),
    /lies on the boundary/,
  );
  assert.throws(
    () => validateSubdivisionTags(cube(), { semiSharpEdges: [{ edge: [0, 1], sharpness: 0 }] }),
    /finite and positive/,
  );
  assert.throws(
    () => validateSubdivisionTags(cube(), { creaseEdges: [[0, 1]], semiSharpEdges: [{ edge: [1, 0], sharpness: 2 }] }),
    /duplicate crease edge/,
  );
});

test('fractional semi-sharp blends edge points and two-crease vertices, then decays to smooth', () => {
  const mesh = cube();
  const tags = { semiSharpEdges: semi(topLoop, 0.5) };
  const refined = subdivideTagged(mesh, 'catmull-clark', 1, tags);
  const edgeId = topologyEdgeId(mesh, 4, 5);
  const smooth = catmullClarkStep(mesh);
  const edgePoint = mesh.vertices.length + edgeId;
  const mid: Vec3 = [(mesh.vertices[4]![0] + mesh.vertices[5]![0]) / 2, (mesh.vertices[4]![1] + mesh.vertices[5]![1]) / 2, (mesh.vertices[4]![2] + mesh.vertices[5]![2]) / 2];
  const expectedEdge = blend(smooth.vertices[edgePoint]!, mid, 0.5);
  assert.ok(samePoint(refined.mesh.vertices[edgePoint]!, expectedEdge));

  const center = mesh.vertices[4]!;
  const neighborA = mesh.vertices[5]!;
  const neighborB = mesh.vertices[7]!;
  const crease: Vec3 = [
    0.75 * center[0] + 0.125 * neighborA[0] + 0.125 * neighborB[0],
    0.75 * center[1] + 0.125 * neighborA[1] + 0.125 * neighborB[1],
    0.75 * center[2] + 0.125 * neighborA[2] + 0.125 * neighborB[2],
  ];
  assert.ok(samePoint(refined.mesh.vertices[4]!, blend(center, crease, 0.5)));
  assert.equal(refined.tags.semiSharpEdges?.length ?? 0, 0);
  assert.equal(refined.tags.creaseEdges.length, 0);
});

test('integer semi-sharp matches sharp-then-smooth hybrid subdivision', () => {
  const mesh = cube();
  const semiThree = subdivideTagged(mesh, 'catmull-clark', 3, { semiSharpEdges: semi(topLoop, 2) });
  const sharpTwo = subdivideTagged(mesh, 'catmull-clark', 2, { creaseEdges: topLoop });
  const hybrid = subdivideCatmullClark(sharpTwo.mesh, 1);
  assert.equal(semiThree.mesh.vertices.length, hybrid.vertices.length);
  for (let i = 0; i < hybrid.vertices.length; i++) {
    assert.ok(samePoint(semiThree.mesh.vertices[i]!, hybrid.vertices[i]!), `vertex ${i}`);
  }
});

test('variable semi-sharp propagates Chaikin-averaged child sharpness', () => {
  const mesh = cube();
  const values = [2, 4, 2, 4];
  const input = topLoop.map((edge, index) => ({ edge, sharpness: values[index]! }));
  const refined = subdivideTagged(mesh, 'catmull-clark', 1, { semiSharpEdges: input });
  const edgeRecord = new Map<string, number>();
  for (const edge of input) {
    const edgeId = topologyEdgeId(mesh, edge.edge[0], edge.edge[1]);
    const edgePoint = mesh.vertices.length + edgeId;
    const topology = new PolygonTopology(mesh);
    const record = topology.edges[edgeId]!;
    const a = record.a;
    const b = record.b;
    const neighborSharpness = (vertex: number): number => {
      const others = input.filter((candidate) => candidate.edge.includes(vertex) && !(candidate.edge[0] === a && candidate.edge[1] === b) && !(candidate.edge[0] === b && candidate.edge[1] === a));
      return others.length === 1 ? others[0]!.sharpness : edge.sharpness;
    };
    const expectedA = Math.max((neighborSharpness(a) + 3 * edge.sharpness) / 4 - 1, 0);
    const expectedB = Math.max((neighborSharpness(b) + 3 * edge.sharpness) / 4 - 1, 0);
    edgeRecord.set(`${Math.min(a, edgePoint)}:${Math.max(a, edgePoint)}`, expectedA);
    edgeRecord.set(`${Math.min(b, edgePoint)}:${Math.max(b, edgePoint)}`, expectedB);
  }
  const actual = new Map<string, number>();
  for (const item of refined.tags.semiSharpEdges ?? []) actual.set(`${item.edge[0]}:${item.edge[1]}`, item.sharpness);
  assert.equal(actual.size, 8);
  for (const [key, expected] of edgeRecord) {
    assert.ok(Math.abs((actual.get(key) ?? -1) - expected) < 1e-12, `child ${key}`);
  }
});
