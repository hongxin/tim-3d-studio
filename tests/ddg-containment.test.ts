import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeMesh } from '../src/core/ddg/analyze.js';
import { analyzeSolidContainment } from '../src/core/ddg/containment.js';
import type { AnalysisMesh } from '../src/core/mesh/mesh.js';

type P3 = [number, number, number];

function makeMesh(label: string, points: P3[], triangles: number[][]): AnalysisMesh {
  return {
    id: label,
    label,
    unit: 'mm',
    source: { kind: 'custom', name: label },
    positions: Float64Array.from(points.flat()),
    indices: Uint32Array.from(triangles.flat()),
  };
}

function tetrahedron(label: string, scale: number, offset: P3 = [0, 0, 0]): AnalysisMesh {
  const points: P3[] = [
    [1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1],
  ].map(([x, y, z]) => [x! * scale + offset[0], y! * scale + offset[1], z! * scale + offset[2]]);
  return makeMesh(label, points, [[0, 1, 2], [0, 3, 1], [0, 2, 3], [1, 3, 2]]);
}

function openTriangle(label: string): AnalysisMesh {
  return makeMesh(label, [[0, 0, 0.5], [1, 0, 0.5], [0, 1, 0.5]], [[0, 1, 2]]);
}

test('solid containment reports a fully nested closed pair and excludes open parts', () => {
  const inner = analyzeMesh(tetrahedron('inner', 0.4));
  const outer = analyzeMesh(tetrahedron('outer', 2));
  const report = analyzeSolidContainment([inner, outer, analyzeMesh(openTriangle('open'))]);
  assert.equal(report.eligibleParts, 2);
  assert.equal(report.pairs.length, 1);
  const pair = report.pairs[0]!;
  assert.equal(pair.a, 'inner');
  assert.equal(pair.b, 'outer');
  assert.equal(pair.aInsideB.samples, 4);
  assert.equal(pair.aInsideB.insideTarget, 4);
  assert.equal(pair.aInsideB.outsideTarget, 0);
  assert.equal(pair.aInsideB.ambiguousTarget, 0);
  assert.equal(pair.aInsideB.insideFraction, 1);
  assert.equal(pair.bInsideA.insideTarget, 0);
  assert.equal(pair.bInsideA.outsideTarget, 4);
  assert.equal(pair.bInsideA.insideFraction, 0);
});

test('solid containment ignores disjoint pairs and honors the vertex sample limit', () => {
  const inner = analyzeMesh(tetrahedron('inner', 0.4));
  const outer = analyzeMesh(tetrahedron('outer', 2));
  const far = analyzeMesh(tetrahedron('far', 0.4, [10, 0, 0]));
  const report = analyzeSolidContainment([inner, outer, far], { vertexSampleLimit: 2 });
  assert.equal(report.eligibleParts, 3);
  assert.equal(report.pairs.length, 1);
  assert.equal(report.pairs[0]!.a, 'inner');
  assert.equal(report.pairs[0]!.aInsideB.samples, 2);
  assert.equal(report.pairs[0]!.aInsideB.insideTarget, 2);
  assert.equal(report.pairs.some((pair) => pair.a === 'far' || pair.b === 'far'), false);
  assert.throws(() => analyzeSolidContainment([inner], { vertexSampleLimit: 0 }), /positive integer/);
});
