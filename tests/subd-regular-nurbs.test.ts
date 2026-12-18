import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateLimit, limitPosition } from '../src/core/subdivision/limit.js';
import { createSurfaceEvaluator, type NurbsSurface } from '../src/core/nurbs/surface.js';
import type { PolygonMesh } from '../src/core/subdivision/types.js';
import type { Vec3 } from '../src/core/math.js';

const SIZE = 6;

function fixture(): PolygonMesh {
  const vertices: Vec3[] = [];
  for (let j = 0; j < SIZE; j++) {
    for (let i = 0; i < SIZE; i++) {
      vertices.push([
        i * 10 + Math.sin(i * 0.7) * 3,
        j * 12 + Math.cos(j * 0.5) * 2,
        Math.sin(i * 0.4 + j * 0.3) * 5,
      ]);
    }
  }
  const faces: number[][] = [];
  for (let j = 0; j < SIZE - 1; j++) {
    for (let i = 0; i < SIZE - 1; i++) {
      const a = j * SIZE + i;
      const b = a + 1;
      const c = (j + 1) * SIZE + i;
      const d = c + 1;
      faces.push([a, b, d, c]);
    }
  }
  return { vertices, faces };
}

/**
 * Catmull-Clark limit at a regular valence-4 interior vertex equals the
 * uniform bicubic B-spline surface at a knot. A 4x4 control net suffices: at
 * u=v=3 the first 3x3 control points have the 1/6-4/6-1/6 weights and the fourth
 * row/column has zero weight. Extra row/column entries are arbitrary.
 */
function localNurbsPatch(mesh: PolygonMesh, i: number, j: number): NurbsSurface {
  const cp: Vec3[][] = Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => [0, 0, 0] as Vec3));
  for (let a = 0; a < 3; a++) {
    for (let b = 0; b < 3; b++) cp[a]![b] = mesh.vertices[(j - 1 + a) * SIZE + (i - 1 + b)]!;
  }
  for (let a = 0; a < 3; a++) cp[3]![a] = cp[2]![a]!;
  for (let a = 0; a < 4; a++) cp[a]![3] = cp[a]![2]!;
  cp[3]![3] = cp[2]![2]!;
  return {
    degreeU: 3,
    degreeV: 3,
    knotsU: [0, 1, 2, 3, 4, 5, 6, 7],
    knotsV: [0, 1, 2, 3, 4, 5, 6, 7],
    controlPoints: cp,
    weights: Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => 1)),
  };
}

function unitDot(a: Vec3, b: Vec3): number {
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const scale = Math.hypot(a[0], a[1], a[2]) * Math.hypot(b[0], b[1], b[2]);
  return dot / scale;
}

test('regular Catmull-Clark limit positions and normals match a uniform bicubic NURBS patch', () => {
  const mesh = fixture();
  let maxPositionError = 0;
  let minNormalAlignment = 1;
  for (let j = 1; j < SIZE - 1; j++) {
    for (let i = 1; i < SIZE - 1; i++) {
      const vertex = j * SIZE + i;
      const limit = limitPosition(mesh, 'catmull-clark', vertex);
      const limitNormal = evaluateLimit(mesh, 'catmull-clark', vertex).normal;
      assert.ok(limitNormal);
      const patch = localNurbsPatch(mesh, i, j);
      const nurbs = createSurfaceEvaluator(patch).eval(3, 3);
      maxPositionError = Math.max(maxPositionError, Math.hypot(
        limit[0] - nurbs.point[0],
        limit[1] - nurbs.point[1],
        limit[2] - nurbs.point[2],
      ));
      minNormalAlignment = Math.min(minNormalAlignment, Math.abs(unitDot(limitNormal, nurbs.normal)));
    }
  }
  assert.ok(maxPositionError < 1e-12, `max position error ${maxPositionError}`);
  assert.ok(minNormalAlignment > 1 - 1e-12, `min normal alignment ${minNormalAlignment}`);
});

test('regular tangent stencils align with the NURBS partial derivatives at the knot', () => {
  const mesh = fixture();
  let minFirstAlignment = 1;
  let minSecondAlignment = 1;
  for (let j = 1; j < SIZE - 1; j++) {
    for (let i = 1; i < SIZE - 1; i++) {
      const limit = evaluateLimit(mesh, 'catmull-clark', j * SIZE + i);
      assert.ok(limit.tangents);
      const nurbs = createSurfaceEvaluator(localNurbsPatch(mesh, i, j)).eval(3, 3);
      minFirstAlignment = Math.min(minFirstAlignment, Math.abs(unitDot(limit.tangents[0], nurbs.su)));
      minSecondAlignment = Math.min(minSecondAlignment, Math.abs(unitDot(limit.tangents[1], nurbs.sv)));
    }
  }
  assert.ok(minFirstAlignment > 1 - 1e-12, `first tangent alignment ${minFirstAlignment}`);
  assert.ok(minSecondAlignment > 1 - 1e-12, `second tangent alignment ${minSecondAlignment}`);
});
