import test from 'node:test';
import assert from 'node:assert/strict';
import { subdivideCatmullClark } from '../src/core/subdivision/catmull-clark.js';
import { evaluateLimit, evaluateLimits } from '../src/core/subdivision/limit.js';
import { refineToLimitTriangleMesh, refineToTaggedLimitTriangleMesh } from '../src/core/subdivision/display.js';
import { subdivideLoop } from '../src/core/subdivision/loop.js';
import { subdivideTagged } from '../src/core/subdivision/tagged.js';
import { PolygonTopology } from '../src/core/subdivision/topology.js';
import type { PolygonMesh } from '../src/core/subdivision/types.js';
import type { Vec3 } from '../src/core/math.js';

function close(actual: number, expected: number, tolerance: number, message: string): void {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: expected ${expected}, got ${actual} (tol ${tolerance})`);
}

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
  const eBase = 1;
  const fBase = 1 + n;
  const faces: number[][] = [];
  for (let i = 0; i < n; i++) faces.push([0, eBase + i, fBase + i, eBase + ((i + 1) % n)]);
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

function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function refinedNormal(mesh: PolygonMesh, vertex: number, level: number): Vec3 {
  const refined = subdivideCatmullClark(mesh, level);
  const topology = new PolygonTopology(refined);
  const sum: Vec3 = [0, 0, 0];
  for (const faceId of topology.incidentFaces[vertex]!) {
    const face = refined.faces[faceId]!;
    const a = refined.vertices[face[0]!]!;
    const b = refined.vertices[face[1]!]!;
    const c = refined.vertices[face[2]!]!;
    sum[0] += (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
    sum[1] += (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    sum[2] += (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  }
  const length = Math.hypot(...sum);
  return [sum[0] / length, sum[1] / length, sum[2] / length];
}

test('Loop interior limit positions match refinement and the one-ring eigenmask', () => {
  for (const n of [3, 4, 5, 6, 7, 8]) {
    const mesh = loopBipyramid(n);
    const limit = evaluateLimit(mesh, 'loop', 0);
    assert.equal(limit.boundary, false);
    const expectedCenter: Record<number, number> = {
      3: 0.4,
      4: 0.43636363636363634,
      5: 0.4714217268744028,
      6: 0.5,
      7: 0.5221572621013228,
      8: 0.5391475166173642,
    };
    close(limit.position[2], expectedCenter[n]!, 1e-12, `Loop n=${n} center weight`);
    close(limit.position[0], 0, 1e-12, `Loop n=${n} x symmetry`);
    close(limit.position[1], 0, 1e-12, `Loop n=${n} y symmetry`);
    const errors: number[] = [];
    for (const level of [3, 4, 5, 6]) {
      const refined = subdivideLoop(mesh, level).vertices[0]!;
      errors.push(distance(refined, limit.position));
    }
    assert.ok(errors[3]! < errors[2]! && errors[2]! < errors[1]!, `Loop n=${n} errors should decrease`);
    assert.ok(errors[3]! < 5e-4, `Loop n=${n} level-6 error ${errors[3]}`);
  }
});

test('Loop boundary limit uses the cubic B-spline mask and a one-sided normal', () => {
  const mesh = triGrid(6);
  mesh.vertices[2]![2] = 1;
  const limit = evaluateLimit(mesh, 'loop', 2);
  assert.equal(limit.boundary, true);
  assert.ok(limit.normal);
  assert.ok(limit.tangents);
  close(Math.hypot(...limit.normal), 1, 1e-12, 'Loop boundary normal length');
  for (const tangent of limit.tangents) {
    close(tangent[0] * limit.normal[0] + tangent[1] * limit.normal[1] + tangent[2] * limit.normal[2], 0, 1e-12, 'Loop boundary tangent orthogonal to normal');
  }
  close(limit.position[2], 2 / 3, 1e-12, 'Loop boundary center weight');
  const refined = subdivideLoop(mesh, 6).vertices[2]!;
  close(limit.position[2], refined[2]!, 5e-4, 'Loop boundary refinement');
});

test('Loop limit normal follows the surface winding and is unit length', () => {
  const mesh = loopBipyramid(6);
  const limit = evaluateLimit(mesh, 'loop', 0);
  assert.ok(limit.normal);
  assert.ok(limit.tangents);
  close(Math.hypot(...limit.normal), 1, 1e-12, 'Loop limit normal length');
  close(Math.abs(limit.normal[2]), 1, 1e-12, 'Loop symmetric cone normal is vertical');
  close(limit.normal[0], 0, 1e-12, 'Loop symmetric cone normal x');
  close(limit.normal[1], 0, 1e-12, 'Loop symmetric cone normal y');
  for (const tangent of limit.tangents) {
    close(tangent[0] * limit.normal[0] + tangent[1] * limit.normal[1] + tangent[2] * limit.normal[2], 0, 1e-12, 'Loop tangent orthogonal to normal');
  }
});

test('Catmull-Clark limit tangent and normal masks match refined normals', () => {
  for (const n of [3, 4, 5, 6, 7, 8]) {
    const mesh = quadFan(n);
    for (let i = 0; i < n; i++) {
      const a = (2 * Math.PI * i) / n;
      mesh.vertices[1 + i]![2] = 0.15 * Math.sin(2 * a + i);
      mesh.vertices[1 + n + i]![2] = 0.2 * Math.cos(5 * a);
    }
    const limit = evaluateLimit(mesh, 'catmull-clark', 0);
    assert.ok(limit.normal);
    assert.ok(limit.tangents);
    close(Math.hypot(...limit.normal), 1, 1e-12, `CC n=${n} normal length`);
    for (const level of [3, 4, 5, 6]) {
      const reference = refinedNormal(mesh, 0, level);
      const dot = limit.normal[0] * reference[0] + limit.normal[1] * reference[1] + limit.normal[2] * reference[2];
      const angle = (Math.acos(Math.min(1, Math.abs(dot))) * 180) / Math.PI;
      if (level === 6) assert.ok(angle < 0.05, `CC n=${n} level-6 normal angle ${angle}`);
      if (level === 3) assert.ok(angle >= 0 && angle < 0.1, `CC n=${n} level-3 normal angle ${angle}`);
    }
  }
  const tetrahedron: PolygonMesh = {
    vertices: [[0, 0, 0], [1.1, 0.2, 0.1], [-0.1, 1.2, 0.2], [0.2, -0.1, 1.3]],
    faces: [[0, 2, 1], [0, 1, 3], [1, 2, 3], [2, 0, 3]],
  };
  const limit = evaluateLimit(tetrahedron, 'catmull-clark', 0);
  assert.ok(limit.normal);
  assert.ok(limit.tangents);
  const reference = refinedNormal(tetrahedron, 0, 6);
  const angle = (Math.acos(Math.min(1, Math.abs(limit.normal.reduce((sum, value, axis) => sum + value * reference[axis]!, 0)))) * 180) / Math.PI;
  assert.ok(angle < 0.05, `CC tetrahedron normal angle ${angle}`);
});

test('Catmull-Clark limit positions use the Halstead one-ring mask', () => {
  for (const n of [3, 4, 5, 6, 8]) {
    const mesh = quadFan(n);
    const limit = evaluateLimit(mesh, 'catmull-clark', 0);
    close(limit.position[2], n / (n + 5), 1e-12, `CC n=${n} center weight`);
    const errors: number[] = [];
    for (const level of [3, 4, 5, 6]) {
      const refined = subdivideCatmullClark(mesh, level).vertices[0]!;
      errors.push(distance(refined, limit.position));
    }
    assert.ok(errors[3]! < errors[2]! && errors[2]! < errors[1]!, `CC n=${n} errors should decrease`);
    assert.ok(errors[3]! < 3e-3, `CC n=${n} level-6 error ${errors[3]}`);
  }
  const tetrahedron: PolygonMesh = {
    vertices: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]],
    faces: [[0, 2, 1], [0, 1, 3], [1, 2, 3], [2, 0, 3]],
  };
  const limit = evaluateLimit(tetrahedron, 'catmull-clark', 0);
  const refined = subdivideCatmullClark(tetrahedron, 6).vertices[0]!;
  close(limit.position[0], 7 / 36, 1e-12, 'CC tetrahedron one-step mask');
  assert.ok(distance(refined, limit.position) < 1e-5);
});

test('Catmull-Clark boundary limit uses the cubic B-spline mask and a one-sided normal', () => {
  const mesh = quadGrid(5);
  mesh.vertices[2]![2] = 1;
  const limit = evaluateLimit(mesh, 'catmull-clark', 2);
  assert.equal(limit.boundary, true);
  assert.ok(limit.normal);
  assert.ok(limit.tangents);
  close(Math.hypot(...limit.normal), 1, 1e-12, 'CC boundary normal length');
  for (const tangent of limit.tangents) {
    close(tangent[0] * limit.normal[0] + tangent[1] * limit.normal[1] + tangent[2] * limit.normal[2], 0, 1e-12, 'CC boundary tangent orthogonal to normal');
  }
  close(limit.position[2], 2 / 3, 1e-12, 'CC boundary center weight');
  const refined = subdivideCatmullClark(mesh, 6).vertices[2]!;
  close(limit.position[2], refined[2]!, 1e-3, 'CC boundary refinement');
});


function oneSidedNormal(mesh: PolygonMesh, vertex: number): Vec3 {
  const out: Vec3 = [0, 0, 0];
  for (const face of mesh.faces) {
    if (!face.includes(vertex)) continue;
    const [a, b, c] = face;
    const p = mesh.vertices[a!]!;
    const q = mesh.vertices[b!]!;
    const r = mesh.vertices[c!]!;
    const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    const v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
    out[0] += u[1]! * v[2]! - u[2]! * v[1]!;
    out[1] += u[2]! * v[0]! - u[0]! * v[2]!;
    out[2] += u[0]! * v[1]! - u[1]! * v[0]!;
  }
  const length = Math.hypot(...out);
  return [out[0] / length, out[1] / length, out[2] / length];
}

test('flat open grids get vertical CC/Loop boundary limit normals', () => {
  for (const [mesh, scheme] of [
    [quadGrid(6), 'catmull-clark'] as const,
    [triGrid(6), 'loop'] as const,
  ]) {
    const limit = evaluateLimit(mesh, scheme, 2);
    assert.ok(limit.normal);
    assert.ok(limit.tangents);
    close(Math.abs(limit.normal[2]), 1, 1e-12, `${scheme} flat boundary normal vertical`);
    close(limit.normal[0], 0, 1e-12, `${scheme} flat boundary normal x`);
    close(limit.normal[1], 0, 1e-12, `${scheme} flat boundary normal y`);
    for (const tangent of limit.tangents) {
      close(tangent[0] * limit.normal[0] + tangent[1] * limit.normal[1] + tangent[2] * limit.normal[2], 0, 1e-12, `${scheme} boundary tangent orthogonal`);
    }
  }
});

test('boundary limit normals converge to refined one-sided normals', () => {
  for (const [mesh, scheme, refine] of [
    [quadGrid(6), 'catmull-clark', subdivideCatmullClark] as const,
    [triGrid(6), 'loop', subdivideLoop] as const,
  ]) {
    mesh.vertices[2]![2] = 1;
    const limit = evaluateLimit(mesh, scheme, 2);
    assert.ok(limit.normal);
    const refined = refine(mesh, 4);
    const reference = oneSidedNormal(refined, 2);
    const dot = limit.normal[0] * reference[0] + limit.normal[1] * reference[1] + limit.normal[2] * reference[2];
    const angle = (Math.acos(Math.min(1, Math.max(-1, dot))) * 180) / Math.PI;
    assert.ok(angle < 2, `${scheme} boundary normal angle ${angle}`);
  }
});

test('batch limit evaluation matches per-vertex limits and limit-projected display mesh', () => {
  for (const [mesh, scheme] of [
    [subdivideCatmullClark(quadGrid(5), 1), 'catmull-clark'] as const,
    [subdivideLoop(triGrid(5), 1), 'loop'] as const,
  ]) {
    const batch = evaluateLimits(mesh, scheme);
    assert.equal(batch.length, mesh.vertices.length);
    for (let vertex = 0; vertex < mesh.vertices.length; vertex++) {
      const single = evaluateLimit(mesh, scheme, vertex);
      const combined = batch[vertex]!;
      for (let axis = 0; axis < 3; axis++) close(combined.position[axis]!, single.position[axis]!, 1e-12, `${scheme} batch position`);
      for (let axis = 0; axis < 3; axis++) close(combined.tangents![0][axis]!, single.tangents![0][axis]!, 1e-12, `${scheme} batch tangent`);
      if (single.normal === null) assert.equal(combined.normal, null);
      else {
        assert.ok(combined.normal);
        for (let axis = 0; axis < 3; axis++) close(combined.normal[axis]!, single.normal[axis]!, 1e-12, `${scheme} batch normal`);
      }
    }
  }
  for (const [mesh, scheme] of [
    [quadGrid(5), 'catmull-clark'] as const,
    [triGrid(5), 'loop'] as const,
  ]) {
    const projected = refineToLimitTriangleMesh(mesh, scheme, 0);
    assert.equal(projected.positions.length, mesh.vertices.length * 3);
    assert.equal(projected.normals.length, mesh.vertices.length * 3);
    for (let vertex = 0; vertex < mesh.vertices.length; vertex++) {
      const limit = evaluateLimit(mesh, scheme, vertex);
      for (let axis = 0; axis < 3; axis++) close(projected.positions[vertex * 3 + axis]!, limit.position[axis]!, 1e-6, `${scheme} projected position`);
      if (limit.normal) for (let axis = 0; axis < 3; axis++) close(projected.normals[vertex * 3 + axis]!, limit.normal[axis]!, 1e-6, `${scheme} projected normal`);
    }
    assert.ok(projected.indices.length > 0);
  }
});

test('tag-aware limit preview follows crease and semi-sharp rules on closed cages', () => {
  const cube: PolygonMesh = {
    vertices: [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]],
    faces: [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]],
  };
  const edges: [number, number][] = [];
  const seen = new Set<string>();
  for (const face of cube.faces) {
    for (let i = 0; i < face.length; i++) {
      const a = face[i]!;
      const b = face[(i + 1) % face.length]!;
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      const key = `${lo}:${hi}`;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push([lo, hi]);
    }
  }
  const creased = refineToTaggedLimitTriangleMesh(cube, 'catmull-clark', 0, { creaseEdges: edges });
  assert.equal(creased.positions.length / 3, 8);
  for (let vertex = 0; vertex < 8; vertex++) {
    for (let axis = 0; axis < 3; axis++) close(creased.positions[vertex * 3 + axis]!, cube.vertices[vertex]![axis]!, 1e-6, 'tag-aware corner position');
  }
  const tags = { semiSharpEdges: edges.map(([a, b]) => ({ edge: [a, b] as [number, number], sharpness: 2 })) };
  const semiSharp = refineToTaggedLimitTriangleMesh(cube, 'catmull-clark', 0, tags);
  const high = subdivideTagged(cube, 'catmull-clark', 6, tags);
  const count = semiSharp.positions.length / 3;
  for (let vertex = 0; vertex < count; vertex++) {
    const expected = high.mesh.vertices[vertex]!;
    for (let axis = 0; axis < 3; axis++) close(semiSharp.positions[vertex * 3 + axis]!, expected[axis]!, 1e-3, 'semi-sharp limit position');
  }
  assert.throws(() => refineToTaggedLimitTriangleMesh(quadGrid(4), 'catmull-clark', 0, { creaseEdges: [[0, 1]] }), /closed cage/);
});

