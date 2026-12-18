import test from 'node:test';
import assert from 'node:assert/strict';
import { optimizeSubdLimitFit, subdLimitFitObjective } from '../src/core/diff/subd-limit-optimize.js';
import type { LimitTangentSample } from '../src/core/diff/limit.js';
import { evaluateLimit, limitPosition } from '../src/core/subdivision/limit.js';
import type { PolygonMesh } from '../src/core/subdivision/types.js';
import type { Vec3 } from '../src/core/math.js';

const CUBE_FACES = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
const CUBE_VERTICES: Vec3[] = [
  [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
  [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
];
const TETRA_FACES = [[0, 1, 2], [0, 3, 1], [0, 2, 3], [1, 3, 2]];
const TETRA_VERTICES: Vec3[] = [[1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1]];

function deformed(vertices: Vec3[]): Vec3[] {
  return vertices.map(([x, y, z]) => [1.2 * x + 0.15 * y + 3, 0.8 * y - 0.05 * z - 2, 1.1 * z + 5]);
}

function fitSamples(scheme: 'catmull-clark' | 'loop', target: PolygonMesh): {
  points: Array<{ vertex: number; target: Vec3; weight: number }>;
  normals: Array<{ vertex: number; target: Vec3; weight: number }>;
} {
  return {
    points: target.vertices.map((_, vertex) => ({ vertex, target: limitPosition(target, scheme, vertex), weight: 1 })),
    normals: target.vertices.map((_, vertex) => {
      const normal = evaluateLimit(target, scheme, vertex).normal;
      if (!normal) throw new Error(`target normal undefined at ${vertex}`);
      return { vertex, target: normal, weight: 1 };
    }),
  };
}

function tangentSamples(scheme: 'catmull-clark' | 'loop', target: PolygonMesh): LimitTangentSample[] {
  const samples: LimitTangentSample[] = [];
  for (let vertex = 0; vertex < target.vertices.length; vertex++) {
    const tangents = evaluateLimit(target, scheme, vertex).tangents;
    if (!tangents) throw new Error(`target tangent undefined at ${vertex}`);
    samples.push({ vertex, tangent: 1, target: tangents[0], weight: 1 });
    samples.push({ vertex, tangent: 2, target: tangents[1], weight: 1 });
  }
  return samples;
}

function maxCageError(actual: PolygonMesh, expected: PolygonMesh): number {
  let max = 0;
  for (let i = 0; i < actual.vertices.length; i++) {
    for (let axis = 0; axis < 3; axis++) {
      max = Math.max(max, Math.abs(actual.vertices[i]![axis]! - expected.vertices[i]![axis]!));
    }
  }
  return max;
}

test('Catmull-Clark limit fit recovers a deformed cage from point and interior-normal targets', () => {
  const base: PolygonMesh = { vertices: CUBE_VERTICES, faces: CUBE_FACES };
  const target: PolygonMesh = { vertices: deformed(CUBE_VERTICES), faces: CUBE_FACES };
  const { points, normals } = fitSamples('catmull-clark', target);
  const result = optimizeSubdLimitFit(base, {
    scheme: 'catmull-clark',
    points,
    normals,
    pointWeight: 1,
    normalWeight: 1,
    lbfgs: { maxIterations: 300, gradientTolerance: 1e-9 },
  });
  assert.equal(result.lbfgs.converged, true);
  assert.equal(result.lbfgs.reason, 'gradient');
  assert.equal(result.pointSamples, 8);
  assert.equal(result.normalSamples, 8);
  assert.ok(result.final.pointValue < 1e-12);
  assert.ok(result.final.normalValue < 1e-12);
  assert.ok(result.final.gradientNorm < 1e-9);
  assert.ok(maxCageError(result.mesh, target) < 1e-8);
  assert.deepEqual(base.vertices, CUBE_VERTICES);
});

test('Loop limit fit works on a closed tetrahedron with exact interior targets', () => {
  const base: PolygonMesh = { vertices: TETRA_VERTICES, faces: TETRA_FACES };
  const target: PolygonMesh = { vertices: deformed(TETRA_VERTICES), faces: TETRA_FACES };
  const { points, normals } = fitSamples('loop', target);
  const result = optimizeSubdLimitFit(base, {
    scheme: 'loop',
    points,
    normals,
    lbfgs: { maxIterations: 300, gradientTolerance: 1e-9 },
  });
  assert.equal(result.lbfgs.converged, true);
  assert.ok(result.final.pointValue < 1e-12);
  assert.ok(result.final.normalValue < 1e-12);
  assert.ok(maxCageError(result.mesh, target) < 1e-6);
});

test('Catmull-Clark limit fit recovers a deformed cage from point, normal and tangent targets', () => {
  const base: PolygonMesh = { vertices: CUBE_VERTICES, faces: CUBE_FACES };
  const target: PolygonMesh = { vertices: deformed(CUBE_VERTICES), faces: CUBE_FACES };
  const { points, normals } = fitSamples('catmull-clark', target);
  const tangents = tangentSamples('catmull-clark', target);
  const result = optimizeSubdLimitFit(base, {
    scheme: 'catmull-clark',
    points,
    normals,
    tangents,
    lbfgs: { maxIterations: 300, gradientTolerance: 1e-9 },
  });
  assert.equal(result.lbfgs.converged, true);
  assert.equal(result.pointSamples, 8);
  assert.equal(result.normalSamples, 8);
  assert.equal(result.tangentSamples, 16);
  assert.ok(result.final.pointValue < 1e-12);
  assert.ok(result.final.normalValue < 1e-12);
  assert.ok(result.final.tangentValue < 1e-12);
  assert.ok(result.final.gradientNorm < 1e-9);
  assert.ok(maxCageError(result.mesh, target) < 1e-8);
});

test('limit-fit objective rejects empty or negative inputs and accepts boundary normal samples', () => {
  const base: PolygonMesh = { vertices: CUBE_VERTICES, faces: CUBE_FACES };
  assert.throws(
    () => optimizeSubdLimitFit(base, { scheme: 'catmull-clark', lbfgs: { maxIterations: 10 } }),
    /needs at least one point, normal or tangent sample/,
  );
  assert.throws(
    () => subdLimitFitObjective(base, {
      scheme: 'catmull-clark',
      points: [{ vertex: 0, target: [0, 0, 0] }],
      pointWeight: -1,
    }),
    /pointWeight must be finite and non-negative/,
  );
  assert.throws(
    () => subdLimitFitObjective(base, {
      scheme: 'catmull-clark',
      tangents: [{ vertex: 0, tangent: 1, target: [0, 0, 1] }],
      tangentWeight: -1,
    }),
    /tangentWeight must be finite and non-negative/,
  );
  const quad: PolygonMesh = {
    vertices: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]],
    faces: [[0, 1, 2, 3]],
  };
  const boundaryObjective = subdLimitFitObjective(quad, {
    scheme: 'catmull-clark',
    normals: [{ vertex: 0, target: [0, 0, 1] }],
  });
  assert.equal(boundaryObjective.normalSampleCount, 1);
  assert.ok(Number.isFinite(boundaryObjective.value));
  assert.ok(boundaryObjective.gradient.every((point) => point.every((value) => Number.isFinite(value))));
});
