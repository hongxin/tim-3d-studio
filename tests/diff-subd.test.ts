import test from 'node:test';
import assert from 'node:assert/strict';
import type { Vec3 } from '../src/core/math.js';
import { NonDifferentiableError } from '../src/core/errors.js';
import { subdivide } from '../src/core/subdivision/index.js';
import type { PolygonMesh, SubdivisionScheme } from '../src/core/subdivision/types.js';
import {
  graphDirichletGradient,
  triangleAreaGradient,
  triangleMeshFromPolygonMesh,
  type DiffTriangleMesh,
} from '../src/core/diff/mesh.js';
import {
  pullbackLoopStep,
  pullbackSubdivision,
  pullbackCatmullClarkStep,
} from '../src/core/diff/subdivision.js';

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
const TETRA: PolygonMesh = {
  vertices: [[1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1]],
  faces: [[0, 2, 1], [0, 3, 2], [0, 1, 3], [1, 2, 3]],
};
const QUAD: PolygonMesh = {
  vertices: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]],
  faces: [[0, 1, 2, 3]],
};
const TRIANGLE: PolygonMesh = {
  vertices: [[0, 0, 0], [1, 0, 0], [0, 1, 0]],
  faces: [[0, 1, 2]],
};

function triangleMeshArea(mesh: DiffTriangleMesh): number {
  return triangleAreaGradient(mesh).value;
}

function fdTriangleMeshGradient(mesh: DiffTriangleMesh, evaluate: (candidate: DiffTriangleMesh) => number, step = 1e-6): Vec3[] {
  const gradient = mesh.vertices.map(() => [0, 0, 0] as Vec3);
  for (let v = 0; v < mesh.vertices.length; v++) {
    for (let axis = 0; axis < 3; axis++) {
      const plus: DiffTriangleMesh = {
        vertices: mesh.vertices.map((point) => [point[0], point[1], point[2]] as Vec3),
        triangles: mesh.triangles.map((triangle) => [...triangle] as [number, number, number]),
      };
      plus.vertices[v]![axis] += step;
      const minus: DiffTriangleMesh = {
        vertices: mesh.vertices.map((point) => [point[0], point[1], point[2]] as Vec3),
        triangles: mesh.triangles.map((triangle) => [...triangle] as [number, number, number]),
      };
      minus.vertices[v]![axis] -= step;
      gradient[v]![axis] = (evaluate(plus) - evaluate(minus)) / (2 * step);
    }
  }
  return gradient;
}

function fdCageArea(cage: PolygonMesh, scheme: SubdivisionScheme, levels: number, step = 1e-6): Vec3[] {
  const gradient = cage.vertices.map(() => [0, 0, 0] as Vec3);
  for (let v = 0; v < cage.vertices.length; v++) {
    for (let axis = 0; axis < 3; axis++) {
      const plus = structuredClone(cage);
      plus.vertices[v]![axis] += step;
      const minus = structuredClone(cage);
      minus.vertices[v]![axis] -= step;
      const area = (candidate: PolygonMesh): number => {
        const refined = subdivide(candidate, scheme, levels);
        return triangleMeshArea(triangleMeshFromPolygonMesh(refined));
      };
      gradient[v]![axis] = (area(plus) - area(minus)) / (2 * step);
    }
  }
  return gradient;
}

function maxAbsError(analytic: Vec3[], fd: Vec3[]): number {
  let error = 0;
  for (let v = 0; v < analytic.length; v++) {
    for (let axis = 0; axis < 3; axis++) error = Math.max(error, Math.abs(analytic[v]![axis] - fd[v]![axis]));
  }
  return error;
}

test('triangle area and graph Dirichlet gradients match finite differences', () => {
  const triangle: DiffTriangleMesh = {
    vertices: [[0, 0, 0], [2, 0, 0], [0, 1, 0]],
    triangles: [[0, 1, 2]],
  };
  const area = triangleAreaGradient(triangle);
  assert.ok(Math.abs(area.value - 1) < 1e-15);
  const areaFd = fdTriangleMeshGradient(triangle, triangleMeshArea);
  assert.ok(maxAbsError(area.gradient, areaFd) < 1e-7);

  const dirichlet = graphDirichletGradient(triangle);
  const dirichletFd = fdTriangleMeshGradient(triangle, (candidate) => graphDirichletGradient(candidate).value);
  assert.ok(maxAbsError(dirichlet.gradient, dirichletFd) < 1e-7);
  assert.ok(Math.abs(dirichlet.value - 5) < 1e-15);
  assert.throws(() => triangleAreaGradient({ vertices: [[0, 0, 0], [1, 0, 0], [2, 0, 0]], triangles: [[0, 1, 2]] }), NonDifferentiableError);
});

test('Catmull-Clark pullback matches finite differences for closed and boundary cages', () => {
  for (const [label, cage, levels] of [
    ['closed cube 1', CUBE, 1],
    ['closed cube 2', CUBE, 2],
    ['open quad 1', QUAD, 1],
  ] as const) {
    const refined = subdivide(cage, 'catmull-clark', levels);
    const energy = triangleAreaGradient(triangleMeshFromPolygonMesh(refined));
    const gradient = pullbackSubdivision(cage, 'catmull-clark', levels, energy.gradient);
    const fd = fdCageArea(cage, 'catmull-clark', levels);
    const error = maxAbsError(gradient, fd);
    assert.ok(error < 2e-8, `${label} pullback error ${error}`);
  }
  const refined = subdivide(QUAD, 'catmull-clark', 1);
  assert.equal(refined.vertices.length, 9);
  assert.equal(refined.faces.length, 4);
  assert.throws(() => pullbackCatmullClarkStep(QUAD, [[0, 0, 0]]), /gradient length/);
});

test('Loop pullback matches finite differences for closed and boundary cages', () => {
  for (const [label, cage, levels] of [
    ['closed tetra 1', TETRA, 1],
    ['closed tetra 2', TETRA, 2],
    ['open triangle 1', TRIANGLE, 1],
  ] as const) {
    const refined = subdivide(cage, 'loop', levels);
    const energy = triangleAreaGradient(triangleMeshFromPolygonMesh(refined));
    const gradient = pullbackSubdivision(cage, 'loop', levels, energy.gradient);
    const fd = fdCageArea(cage, 'loop', levels);
    const error = maxAbsError(gradient, fd);
    assert.ok(error < 2e-8, `${label} pullback error ${error}`);
  }
  assert.throws(() => pullbackLoopStep(TRIANGLE, [[0, 0, 0]]), /gradient length/);
  assert.throws(() => pullbackSubdivision(QUAD, 'loop', 1, [[0, 0, 0], [0, 0, 0]]), /triangle cage/);
});
