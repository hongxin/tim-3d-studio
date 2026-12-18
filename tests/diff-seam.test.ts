import test from 'node:test';
import assert from 'node:assert/strict';
import { boundarySeamChamferGradient } from '../src/core/diff/seam.js';
import type { DiffTriangleMesh } from '../src/core/diff/mesh.js';
import type { Vec3 } from '../src/core/math.js';

function openSquare(): DiffTriangleMesh {
  return {
    vertices: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]],
    triangles: [[0, 1, 2], [0, 2, 3]],
  };
}

test('boundary seam sample Chamfer gradient matches central differences', () => {
  const mesh = openSquare();
  const targets: Vec3[] = [[0.5, 0, 0.05], [1, 0.5, 0.05], [0.5, 1, 0.05], [0, 0.5, 0.05]];
  const evaluation = boundarySeamChamferGradient(mesh, targets);
  assert.equal(evaluation.method, 'analytic');
  assert.ok(Math.abs(evaluation.value - 0.005) < 1e-12);
  const epsilon = 1e-6;
  let maxError = 0;
  for (let vertex = 0; vertex < mesh.vertices.length; vertex++) {
    for (let axis = 0; axis < 3; axis++) {
      const values: number[] = [];
      for (const sign of [1, -1]) {
        const shifted = mesh.vertices.map((point, index) => index === vertex
          ? point.map((value, k) => (k === axis ? value + sign * epsilon : value)) as Vec3
          : point);
        values.push(boundarySeamChamferGradient({ vertices: shifted, triangles: mesh.triangles }, targets).value);
      }
      maxError = Math.max(maxError, Math.abs((values[0]! - values[1]!) / (2 * epsilon) - evaluation.gradient[vertex]![axis]!));
    }
  }
  assert.ok(maxError < 1e-6, `boundary seam finite-difference error ${maxError}`);
});

test('boundary seam sampling count and target validation behave locally', () => {
  const mesh = openSquare();
  const targets: Vec3[] = [[0, 0, 0]];
  const one = boundarySeamChamferGradient(mesh, targets, { samplesPerEdge: 1 });
  const two = boundarySeamChamferGradient(mesh, targets, { samplesPerEdge: 2 });
  assert.ok(two.value > one.value);
  assert.throws(() => boundarySeamChamferGradient(mesh, [], {}), /at least one target/);
  assert.throws(() => boundarySeamChamferGradient(mesh, targets, { samplesPerEdge: 0 }), /integer from 1 through 8/);
  assert.throws(() => boundarySeamChamferGradient(openSquare(), targets, { samplesPerEdge: 9 }), /integer from 1 through 8/);
});

test('boundary seam gradient requires an open boundary', () => {
  const tetrahedron: DiffTriangleMesh = {
    vertices: [[1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1]],
    triangles: [[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3]],
  };
  assert.throws(
    () => boundarySeamChamferGradient(tetrahedron, [[0, 0, 0]]),
    /open-boundary edge/,
  );
});
