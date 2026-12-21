import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { StudioService } from '../src/service/studio-service.js';
import { applyFreeformTransform, parseFreeformTransform } from '../src/core/transform.js';

function tempService(): { service: StudioService; dir: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tim3d-transform-'));
  return {
    dir,
    service: new StudioService({ stateDir: path.join(dir, 'state'), exportDir: path.join(dir, 'exports') }),
  };
}

function close(actual: readonly number[], expected: readonly number[], tolerance = 1e-6): void {
  assert.equal(actual.length, expected.length);
  for (let i = 0; i < actual.length; i++) assert.ok(Math.abs(actual[i]! - expected[i]!) <= tolerance, `${actual} != ${expected}`);
}

const SHEET: [number, number, number][][] = [
  [[0, 0, 0], [10, 0, 0]],
  [[0, 10, 0], [10, 10, 0]],
];

const CUBE = {
  vertices: [
    [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
    [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
  ],
  faces: [
    [0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4],
    [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7],
  ],
};

test('freeform transform: NURBS scales about its center, translates, and rotates about a pivot', async () => {
  const ctx = tempService();
  try {
    await ctx.service.createFreeform('s', { name: 'sheet', kind: 'grid', grid: SHEET });
    const before = ctx.service.getSession('s').doc.revision;
    await ctx.service.editFreeform('s', {
      name: 'sheet',
      ops: [{ op: 'transform', scale: [2, 2, 1], translate: [1, 2, 0] }],
    });
    const session = ctx.service.getSession('s');
    assert.equal(session.doc.revision, before + 1);
    const points = session.doc.surfaces[0]!.surface.controlPoints;
    close(points[0]![0]!, [-4, -3, 0]);
    close(points[0]![1]!, [16, -3, 0]);
    close(points[1]![0]!, [-4, 17, 0]);
    close(points[1]![1]!, [16, 17, 0]);
    assert.ok(points.flat().every((_, i) => session.doc.surfaces[0]!.surface.weights.flat()[i] === 1));
    assert.match(session.doc.history.at(-1)?.label ?? '', /transform/);

    await ctx.service.editFreeform('s', {
      name: 'sheet',
      ops: [{ op: 'transform', rotateDeg: [0, 0, 90], pivot: [0, 0, 0] }],
    });
    const rotated = ctx.service.getSession('s').doc.surfaces[0]!.surface.controlPoints;
    close(rotated[0]![0]!, [3, -4, 0]);
    close(rotated[0]![1]!, [3, 16, 0]);
    close(rotated[1]![0]!, [-17, -4, 0]);
    close(rotated[1]![1]!, [-17, 16, 0]);

    const revBeforeInvalid = ctx.service.getSession('s').doc.revision;
    await assert.rejects(
      () => ctx.service.editFreeform('s', { name: 'sheet', ops: [{ op: 'transform', scale: [0, 1, 1] }] }),
      /scale factors/,
    );
    await assert.rejects(
      () => ctx.service.editFreeform('s', { name: 'sheet', ops: [{ op: 'transform', pivot: [0, 0, 0] }] }),
      /requires at least one/,
    );
    assert.equal(ctx.service.getSession('s').doc.revision, revBeforeInvalid);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('freeform transform: SubD cage transforms preserve topology and tags', async () => {
  const ctx = tempService();
  try {
    await ctx.service.createSubdivision('s', {
      name: 'cube',
      scheme: 'catmull-clark',
      vertices: CUBE.vertices,
      faces: CUBE.faces,
      creaseEdges: [[0, 1]],
      corners: [0],
    });
    await ctx.service.editSubdivision('s', {
      name: 'cube',
      ops: [{ op: 'transform', scale: [2, 2, 2], translate: [1, 2, 3] }],
    });
    const cage = ctx.service.getSession('s').doc.subdivisions[0]!.cage;
    close(cage.vertices[0]!, [-1, 0, 1]);
    close(cage.vertices[6]!, [3, 4, 5]);
    assert.deepEqual(ctx.service.getSession('s').doc.subdivisions[0]!.creaseEdges, [[0, 1]]);
    assert.deepEqual(ctx.service.getSession('s').doc.subdivisions[0]!.corners, [0]);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('freeform transform: rotation order is X then Y then Z around the pivot', () => {
  const transform = parseFreeformTransform({ rotateDeg: [90, 90, 90], pivot: [0, 0, 0] });
  close(applyFreeformTransform([1, 0, 0], transform, [0, 0, 0]), [0, 0, -1]);
  const vertical = parseFreeformTransform({ rotateDeg: [90, 0, 0], pivot: [0, 0, 0] });
  close(applyFreeformTransform([0, 1, 0], vertical, [0, 0, 0]), [0, 0, 1]);
});
