import test from 'node:test';
import assert from 'node:assert/strict';
import { subdLimitPointFitGradient, subdLimitNormalFitGradient, limitPositionGradient, limitNormalGradient, type LimitPointSample, type LimitNormalSample } from '../src/core/diff/limit.js';
import { evaluateLimit, limitPosition } from '../src/core/subdivision/limit.js';
import type { PolygonMesh, SubdivisionScheme } from '../src/core/subdivision/types.js';
import type { Vec3 } from '../src/core/math.js';

function loopBipyramid(n: number): PolygonMesh {
  const vertices: Vec3[] = [[0, 0, 1]];
  for (let i = 0; i < n; i++) {
    const angle = (2 * Math.PI * i) / n;
    vertices.push([Math.cos(angle), Math.sin(angle), 0]);
  }
  vertices.push([0, 0, -3]);
  const faces: number[][] = [];
  for (let i = 0; i < n; i++) {
    const a = 1 + i;
    const b = 1 + ((i + 1) % n);
    faces.push([0, b, a], [n + 1, a, b]);
  }
  return { vertices, faces };
}

function quadFan(n: number): PolygonMesh {
  const vertices: Vec3[] = [[0, 0, 1]];
  for (let i = 0; i < n; i++) {
    const angle = (2 * Math.PI * i) / n;
    vertices.push([Math.cos(angle), Math.sin(angle), 0]);
  }
  for (let i = 0; i < n; i++) {
    const angle = (2 * Math.PI * (i + 0.5)) / n;
    vertices.push([2 * Math.cos(angle), 2 * Math.sin(angle), 0]);
  }
  const faces: number[][] = [];
  for (let i = 0; i < n; i++) faces.push([0, 1 + i, 1 + n + i, 1 + ((i + 1) % n)]);
  return { vertices, faces };
}

function triGrid(size: number): PolygonMesh {
  const vertices: Vec3[] = [];
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) vertices.push([i, j, 0]);
  const faces: number[][] = [];
  for (let j = 0; j < size - 1; j++) for (let i = 0; i < size - 1; i++) {
    const a = j * size + i;
    const b = a + 1;
    const c = (j + 1) * size + i;
    const d = c + 1;
    faces.push([a, b, c], [b, d, c]);
  }
  return { vertices, faces };
}

function quadGrid(size: number): PolygonMesh {
  const vertices: Vec3[] = [];
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) vertices.push([i, j, 0]);
  const faces: number[][] = [];
  for (let j = 0; j < size - 1; j++) for (let i = 0; i < size - 1; i++) {
    const a = j * size + i;
    const b = a + 1;
    const c = (j + 1) * size + i;
    const d = c + 1;
    faces.push([a, b, d, c]);
  }
  return { vertices, faces };
}

function perturb(mesh: PolygonMesh, vertex: number, axis: number, epsilon: number): PolygonMesh {
  const vertices = mesh.vertices.map((point) => [point[0], point[1], point[2]] as Vec3);
  vertices[vertex]![axis] += epsilon;
  return { vertices, faces: mesh.faces.map((face) => [...face]) };
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function checkLimitGradient(mesh: PolygonMesh, scheme: SubdivisionScheme, vertex: number, upstream: Vec3, epsilon = 1e-6): number {
  const gradient = limitPositionGradient(mesh, scheme, vertex, upstream);
  let maxError = 0;
  for (let cageVertex = 0; cageVertex < mesh.vertices.length; cageVertex++) {
    for (let axis = 0; axis < 3; axis++) {
      const plus = dot(limitPosition(perturb(mesh, cageVertex, axis, epsilon), scheme, vertex), upstream);
      const minus = dot(limitPosition(perturb(mesh, cageVertex, axis, -epsilon), scheme, vertex), upstream);
      const fd = (plus - minus) / (2 * epsilon);
      maxError = Math.max(maxError, Math.abs(fd - gradient[cageVertex]![axis]!));
    }
  }
  return maxError;
}

function checkNormalGradient(mesh: PolygonMesh, scheme: SubdivisionScheme, vertex: number, upstream: Vec3, epsilon = 1e-6): number {
  const gradient = limitNormalGradient(mesh, scheme, vertex, upstream);
  assert.ok(gradient, 'limit normal gradient');
  let maxError = 0;
  for (let cageVertex = 0; cageVertex < mesh.vertices.length; cageVertex++) {
    for (let axis = 0; axis < 3; axis++) {
      const plusEval = evaluateLimit(perturb(mesh, cageVertex, axis, epsilon), scheme, vertex);
      const minusEval = evaluateLimit(perturb(mesh, cageVertex, axis, -epsilon), scheme, vertex);
      assert.ok(plusEval.normal && minusEval.normal);
      const plus = dot(plusEval.normal, upstream);
      const minus = dot(minusEval.normal, upstream);
      const fd = (plus - minus) / (2 * epsilon);
      maxError = Math.max(maxError, Math.abs(fd - gradient[cageVertex]![axis]!));
    }
  }
  return maxError;
}

test('Loop limit-position gradients match central differences for interior and boundary vertices', () => {
  const bipyramid = loopBipyramid(6);
  assert.ok(checkLimitGradient(bipyramid, 'loop', 0, [0.3, -1.2, 2]) < 1e-7);
  const grid = triGrid(6);
  assert.ok(checkLimitGradient(grid, 'loop', 2, [1, 0.5, -0.25]) < 1e-7);
});

test('Catmull-Clark limit-position gradients include the one-step refinement pullback', () => {
  const quad = quadFan(5);
  assert.ok(checkLimitGradient(quad, 'catmull-clark', 0, [0.4, -0.8, 1.5]) < 1e-7);
  const tetrahedron: PolygonMesh = {
    vertices: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]],
    faces: [[0, 2, 1], [0, 1, 3], [1, 2, 3], [2, 0, 3]],
  };
  assert.ok(checkLimitGradient(tetrahedron, 'catmull-clark', 0, [0.4, -0.8, 1.5]) < 1e-7);
});

test('SubD limit point-fit energy gradient matches central differences', () => {
  const tetrahedron: PolygonMesh = {
    vertices: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]],
    faces: [[0, 2, 1], [0, 1, 3], [1, 2, 3], [2, 0, 3]],
  };
  const samples: LimitPointSample[] = [0, 1, 2, 3].map((vertex) => ({
    vertex,
    target: [0.1 * vertex + 0.05, -0.02 * vertex, 0.03],
    weight: vertex === 0 ? 1.5 : 1,
  }));
  const energy = (mesh: PolygonMesh): number => {
    let value = 0;
    for (const sample of samples) {
      const point = limitPosition(mesh, 'catmull-clark', sample.vertex);
      const residual = [point[0] - sample.target[0], point[1] - sample.target[1], point[2] - sample.target[2]] as Vec3;
      value += 0.5 * (sample.weight ?? 1) * dot(residual, residual);
    }
    return value;
  };
  const result = subdLimitPointFitGradient(tetrahedron, 'catmull-clark', samples);
  assert.equal(result.sampleCount, 4);
  const epsilon = 1e-6;
  for (let vertex = 0; vertex < tetrahedron.vertices.length; vertex++) {
    for (let axis = 0; axis < 3; axis++) {
      const plus = energy(perturb(tetrahedron, vertex, axis, epsilon));
      const minus = energy(perturb(tetrahedron, vertex, axis, -epsilon));
      const fd = (plus - minus) / (2 * epsilon);
      assert.ok(Math.abs(fd - result.gradient[vertex]![axis]!) < 1e-7, `limit energy gradient vertex ${vertex} axis ${axis}`);
    }
  }
});


test('Loop limit normals differentiate against central differences', () => {
  const bipyramid = loopBipyramid(6);
  for (let i = 0; i < 6; i++) bipyramid.vertices[1 + i]![2] = 0.12 * Math.sin(2 * i + 0.4);
  bipyramid.vertices[7]![2] = -2.7;
  assert.ok(checkNormalGradient(bipyramid, 'loop', 0, [0.3, -0.7, 1.1]) < 1e-7);
  const grid = triGrid(6);
  grid.vertices[2]![2] = 1;
  assert.ok(checkNormalGradient(grid, 'loop', 2, [0.3, -0.7, 1.1]) < 1e-7);
});

test('Catmull-Clark limit normal gradients include direct and non-quad cases', () => {
  const fan = quadFan(6);
  for (let i = 0; i < 6; i++) {
    const angle = (2 * Math.PI * i) / 6;
    fan.vertices[1 + i]![2] = 0.15 * Math.sin(2 * angle + i);
    fan.vertices[7 + i]![2] = 0.2 * Math.cos(5 * angle);
  }
  assert.ok(checkNormalGradient(fan, 'catmull-clark', 0, [0.3, -0.7, 1.1]) < 1e-7);
  const tetrahedron: PolygonMesh = {
    vertices: [[0, 0, 0], [1.1, 0.2, 0.1], [-0.1, 1.2, 0.2], [0.2, -0.1, 1.3]],
    faces: [[0, 2, 1], [0, 1, 3], [1, 2, 3], [2, 0, 3]],
  };
  assert.ok(checkNormalGradient(tetrahedron, 'catmull-clark', 0, [0.3, -0.7, 1.1]) < 1e-7);
  const grid = quadGrid(6);
  grid.vertices[2]![2] = 1;
  assert.ok(checkNormalGradient(grid, 'catmull-clark', 2, [0.3, -0.7, 1.1]) < 1e-7);
});

test('SubD limit normal-fit energy gradient matches central differences', () => {
  const fan = quadFan(6);
  for (let i = 0; i < 6; i++) {
    const angle = (2 * Math.PI * i) / 6;
    fan.vertices[1 + i]![2] = 0.15 * Math.sin(2 * angle + i);
    fan.vertices[7 + i]![2] = 0.2 * Math.cos(5 * angle);
  }
  const samples: LimitNormalSample[] = [
    { vertex: 0, target: [0.2, 0.3, 1], weight: 1.2 },
    { vertex: 0, target: [-0.4, 0.1, 1], weight: 0.7 },
  ];
  const energy = (mesh: PolygonMesh): number => {
    let value = 0;
    for (const sample of samples) {
      const evaluation = evaluateLimit(mesh, 'catmull-clark', sample.vertex);
      assert.ok(evaluation.normal);
      const length = Math.hypot(...sample.target);
      const target = sample.target.map((component) => component / length) as Vec3;
      const residual: Vec3 = [
        evaluation.normal[0] - target[0],
        evaluation.normal[1] - target[1],
        evaluation.normal[2] - target[2],
      ];
      value += 0.5 * (sample.weight ?? 1) * dot(residual, residual);
    }
    return value;
  };
  const result = subdLimitNormalFitGradient(fan, 'catmull-clark', samples);
  const epsilon = 1e-6;
  for (let vertex = 0; vertex < fan.vertices.length; vertex++) {
    for (let axis = 0; axis < 3; axis++) {
      const plus = energy(perturb(fan, vertex, axis, epsilon));
      const minus = energy(perturb(fan, vertex, axis, -epsilon));
      const fd = (plus - minus) / (2 * epsilon);
      assert.ok(Math.abs(fd - result.gradient[vertex]![axis]!) < 1e-7, `normal-fit gradient vertex ${vertex} axis ${axis}`);
    }
  }
  const boundary = triGrid(6);
  boundary.vertices[2]![2] = 1;
  const boundaryResult = subdLimitNormalFitGradient(boundary, 'loop', [{ vertex: 2, target: [0, 0, 1] }]);
  assert.equal(boundaryResult.sampleCount, 1);
  assert.ok(Number.isFinite(boundaryResult.value));
  assert.ok(boundaryResult.gradient.every((point) => point.every((value) => Number.isFinite(value))));
});
