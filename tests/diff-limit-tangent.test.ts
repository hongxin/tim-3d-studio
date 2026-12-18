import test from 'node:test';
import assert from 'node:assert/strict';
import {
  limitTangentGradient,
  limitUnitTangentGradient,
  subdLimitTangentFitGradient,
  type LimitTangentIndex,
  type LimitTangentSample,
} from '../src/core/diff/limit.js';
import { evaluateLimit } from '../src/core/subdivision/limit.js';
import type { PolygonMesh, SubdivisionScheme } from '../src/core/subdivision/types.js';
import type { Vec3 } from '../src/core/math.js';

function loopBipyramid(n: number): PolygonMesh {
  const vertices: Vec3[] = [[0, 0, 1]];
  for (let i = 0; i < n; i++) {
    const angle = (2 * Math.PI * i) / n;
    vertices.push([Math.cos(angle), Math.sin(angle), 0.12 * Math.sin(2 * i + 0.4)]);
  }
  vertices.push([0, 0, -2.7]);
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
  for (let i = 0; i < n; i++) {
    const angle = (2 * Math.PI * i) / n;
    vertices[1 + i]![2] = 0.15 * Math.sin(2 * angle + i);
    vertices[1 + n + i]![2] = 0.2 * Math.cos(5 * angle);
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

function tetrahedron(): PolygonMesh {
  return {
    vertices: [[0, 0, 0], [1.1, 0.2, 0.1], [-0.1, 1.2, 0.2], [0.2, -0.1, 1.3]],
    faces: [[0, 2, 1], [0, 1, 3], [1, 2, 3], [2, 0, 3]],
  };
}

function perturb(mesh: PolygonMesh, vertex: number, axis: number, delta: number): PolygonMesh {
  const vertices = mesh.vertices.map((point) => [point[0], point[1], point[2]] as Vec3);
  vertices[vertex]![axis] += delta;
  return { vertices, faces: mesh.faces.map((face) => [...face]) };
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function tangent(mesh: PolygonMesh, scheme: SubdivisionScheme, vertex: number, index: LimitTangentIndex): Vec3 {
  const tangents = evaluateLimit(mesh, scheme, vertex).tangents;
  if (!tangents) throw new Error(`tangent unavailable at vertex ${vertex}`);
  return tangents[index === 1 ? 0 : 1];
}

function unitTangent(mesh: PolygonMesh, scheme: SubdivisionScheme, vertex: number, index: LimitTangentIndex): Vec3 {
  const raw = tangent(mesh, scheme, vertex, index);
  const length = Math.hypot(...raw);
  return [raw[0] / length, raw[1] / length, raw[2] / length];
}

function checkRawTangentGradient(
  mesh: PolygonMesh,
  scheme: SubdivisionScheme,
  vertex: number,
  index: LimitTangentIndex,
  upstream: Vec3,
  epsilon = 1e-6,
): number {
  const gradient = limitTangentGradient(mesh, scheme, vertex, index, upstream);
  assert.ok(gradient, 'raw tangent gradient');
  let error = 0;
  for (let cageVertex = 0; cageVertex < mesh.vertices.length; cageVertex++) {
    for (let axis = 0; axis < 3; axis++) {
      const plus = dot(tangent(perturb(mesh, cageVertex, axis, epsilon), scheme, vertex, index), upstream);
      const minus = dot(tangent(perturb(mesh, cageVertex, axis, -epsilon), scheme, vertex, index), upstream);
      const fd = (plus - minus) / (2 * epsilon);
      error = Math.max(error, Math.abs(fd - gradient[cageVertex]![axis]!));
    }
  }
  return error;
}

function checkUnitTangentGradient(
  mesh: PolygonMesh,
  scheme: SubdivisionScheme,
  vertex: number,
  index: LimitTangentIndex,
  upstream: Vec3,
  epsilon = 1e-6,
): number {
  const gradient = limitUnitTangentGradient(mesh, scheme, vertex, index, upstream);
  assert.ok(gradient, 'unit tangent gradient');
  let error = 0;
  for (let cageVertex = 0; cageVertex < mesh.vertices.length; cageVertex++) {
    for (let axis = 0; axis < 3; axis++) {
      const plus = dot(unitTangent(perturb(mesh, cageVertex, axis, epsilon), scheme, vertex, index), upstream);
      const minus = dot(unitTangent(perturb(mesh, cageVertex, axis, -epsilon), scheme, vertex, index), upstream);
      const fd = (plus - minus) / (2 * epsilon);
      error = Math.max(error, Math.abs(fd - gradient[cageVertex]![axis]!));
    }
  }
  return error;
}

test('Loop, Catmull-Clark and non-quad raw limit tangent gradients match central differences', () => {
  const fixtures: Array<{ mesh: PolygonMesh; scheme: SubdivisionScheme; vertex: number }> = [
    { mesh: loopBipyramid(6), scheme: 'loop', vertex: 0 },
    { mesh: quadFan(6), scheme: 'catmull-clark', vertex: 0 },
    { mesh: tetrahedron(), scheme: 'catmull-clark', vertex: 0 },
  ];
  for (const fixture of fixtures) {
    for (const index of [1, 2] as const) {
      assert.ok(checkRawTangentGradient(fixture.mesh, fixture.scheme, fixture.vertex, index, [0.3, -0.7, 1.1]) < 1e-7);
    }
  }
  const boundary = triGrid(6);
  boundary.vertices[2]![2] = 1;
  assert.ok(checkRawTangentGradient(boundary, 'loop', 2, 1, [0.3, -0.7, 1.1]) < 1e-7);
  const boundaryQuad = quadGrid(6);
  boundaryQuad.vertices[2]![2] = 1;
  assert.ok(checkRawTangentGradient(boundaryQuad, 'catmull-clark', 2, 1, [0.3, -0.7, 1.1]) < 1e-7);
});

test('unit limit tangent gradients match central differences for interior and boundary vertices', () => {
  const fixtures: Array<{ mesh: PolygonMesh; scheme: SubdivisionScheme; vertex: number }> = [
    { mesh: loopBipyramid(6), scheme: 'loop', vertex: 0 },
    { mesh: quadFan(6), scheme: 'catmull-clark', vertex: 0 },
    { mesh: tetrahedron(), scheme: 'catmull-clark', vertex: 0 },
  ];
  for (const fixture of fixtures) {
    for (const index of [1, 2] as const) {
      assert.ok(checkUnitTangentGradient(fixture.mesh, fixture.scheme, fixture.vertex, index, [0.3, -0.7, 1.1]) < 1e-7);
    }
  }
  const boundary = triGrid(6);
  boundary.vertices[2]![2] = 1;
  assert.ok(checkUnitTangentGradient(boundary, 'loop', 2, 1, [0.3, -0.7, 1.1]) < 1e-7);
  const boundaryQuad = quadGrid(6);
  boundaryQuad.vertices[2]![2] = 1;
  assert.ok(checkUnitTangentGradient(boundaryQuad, 'catmull-clark', 2, 1, [0.3, -0.7, 1.1]) < 1e-7);
});

test('SubD limit tangent-fit energy gradient matches central differences for interior and boundary targets', () => {
  const fan = quadFan(6);
  const samples: LimitTangentSample[] = [
    { vertex: 0, tangent: 1, target: [0.2, 0.3, 1], weight: 1.2 },
    { vertex: 0, tangent: 2, target: [-0.4, 0.1, 1], weight: 0.7 },
  ];
  const energy = (mesh: PolygonMesh): number => {
    let value = 0;
    for (const sample of samples) {
      const raw = tangent(mesh, 'catmull-clark', sample.vertex, sample.tangent);
      const length = Math.hypot(...raw);
      const unit = [raw[0] / length, raw[1] / length, raw[2] / length] as Vec3;
      const targetLength = Math.hypot(...sample.target);
      const target = [sample.target[0] / targetLength, sample.target[1] / targetLength, sample.target[2] / targetLength] as Vec3;
      const residual: Vec3 = [unit[0] - target[0], unit[1] - target[1], unit[2] - target[2]];
      value += 0.5 * (sample.weight ?? 1) * dot(residual, residual);
    }
    return value;
  };
  const result = subdLimitTangentFitGradient(fan, 'catmull-clark', samples);
  assert.equal(result.sampleCount, 2);
  const epsilon = 1e-6;
  for (let vertex = 0; vertex < fan.vertices.length; vertex++) {
    for (let axis = 0; axis < 3; axis++) {
      const plus = energy(perturb(fan, vertex, axis, epsilon));
      const minus = energy(perturb(fan, vertex, axis, -epsilon));
      const fd = (plus - minus) / (2 * epsilon);
      assert.ok(Math.abs(fd - result.gradient[vertex]![axis]!) < 1e-7, `tangent-fit gradient vertex ${vertex} axis ${axis}`);
    }
  }
  const boundary = triGrid(6);
  boundary.vertices[2]![2] = 1;
  const boundaryResult = subdLimitTangentFitGradient(boundary, 'loop', [{ vertex: 2, tangent: 1, target: [0, 0, 1] }]);
  assert.equal(boundaryResult.sampleCount, 1);
  assert.ok(Number.isFinite(boundaryResult.value));
  assert.ok(boundaryResult.gradient.every((point) => point.every((value) => Number.isFinite(value))));
  assert.throws(
    () => subdLimitTangentFitGradient(fan, 'catmull-clark', [{ vertex: 0, tangent: 1, target: [0, 0, 0] }]),
    /target must be non-zero/,
  );
});
