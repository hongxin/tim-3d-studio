import test from 'node:test';
import assert from 'node:assert/strict';
import { cotanThinPlateGradient } from '../src/core/diff/cotan.js';
import type { DiffTriangleMesh } from '../src/core/diff/mesh.js';
import type { Vec3 } from '../src/core/math.js';

function fixture(): DiffTriangleMesh {
  const size = 4;
  const vertices: Vec3[] = [];
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      vertices.push([
        i + Math.sin(i * 0.3) * 0.2,
        j + Math.cos(j * 0.4) * 0.2,
        Math.sin(i * 0.5 + j * 0.2) * 0.4,
      ]);
    }
  }
  const triangles: Array<[number, number, number]> = [];
  for (let j = 0; j < size - 1; j++) {
    for (let i = 0; i < size - 1; i++) {
      const a = j * size + i;
      const b = a + 1;
      const c = (j + 1) * size + i;
      const d = c + 1;
      triangles.push([a, b, d], [a, d, c]);
    }
  }
  return { vertices, triangles };
}

test('mass-weighted cotan thin-plate gradient matches central differences', () => {
  const mesh = fixture();
  const evaluation = cotanThinPlateGradient(mesh);
  assert.ok(evaluation.value > 0);
  assert.equal(evaluation.method, 'analytic');
  const epsilon = 1e-6;
  let maxError = 0;
  for (let vertex = 0; vertex < mesh.vertices.length; vertex++) {
    for (let axis = 0; axis < 3; axis++) {
      const values: number[] = [];
      for (const sign of [1, -1]) {
        const shifted = mesh.vertices.map((point, index) => index === vertex
          ? point.map((value, k) => (k === axis ? value + sign * epsilon : value)) as Vec3
          : point);
        values.push(cotanThinPlateGradient({ vertices: shifted, triangles: mesh.triangles }).value);
      }
      const finiteDifference = (values[0]! - values[1]!) / (2 * epsilon);
      maxError = Math.max(maxError, Math.abs(finiteDifference - evaluation.gradient[vertex]![axis]!));
    }
  }
  assert.ok(maxError < 1e-7, `max central-difference error ${maxError}`);
});

test('mass-weighted cotan thin-plate energy is rigid-motion invariant and gradient sums to zero', () => {
  const mesh = fixture();
  const base = cotanThinPlateGradient(mesh);
  const angle = 0.7;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const transformed = mesh.vertices.map(([x, y, z]) => [c * x - s * y + 10, s * x + c * y - 5, z + 3] as Vec3);
  const moved = cotanThinPlateGradient({ vertices: transformed, triangles: mesh.triangles });
  assert.ok(Math.abs(moved.value - base.value) < 1e-10);
  const sum: Vec3 = [0, 0, 0];
  for (const point of base.gradient) {
    sum[0] += point[0];
    sum[1] += point[1];
    sum[2] += point[2];
  }
  assert.ok(Math.hypot(sum[0], sum[1], sum[2]) < 1e-9);
});

test('mass-weighted cotan thin-plate gradient rejects degenerate triangles and isolated vertices', () => {
  assert.throws(
    () => cotanThinPlateGradient({ vertices: [[0, 0, 0], [1, 0, 0], [2, 0, 0]], triangles: [[0, 1, 2]] }),
    /degenerate/,
  );
  assert.throws(
    () => cotanThinPlateGradient({ vertices: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [10, 10, 10]], triangles: [[0, 1, 2]] }),
    /zero lumped mass/,
  );
});
