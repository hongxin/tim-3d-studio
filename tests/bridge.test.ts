import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { StudioService } from '../src/service/studio-service.js';

function tempService(): { service: StudioService; dir: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tim3d-bridge-'));
  return {
    dir,
    service: new StudioService({ stateDir: path.join(dir, 'state'), exportDir: path.join(dir, 'exports') }),
  };
}

const CUBE = {
  vertices: [
    [-10, -10, -10], [10, -10, -10], [10, 10, -10], [-10, 10, -10],
    [-10, -10, 10], [10, -10, 10], [10, 10, 10], [-10, 10, 10],
  ],
  faces: [
    [0, 3, 2, 1],
    [4, 5, 6, 7],
    [0, 1, 5, 4],
    [1, 2, 6, 5],
    [2, 3, 7, 6],
    [3, 0, 4, 7],
  ],
};

const OPEN_SHEET = {
  vertices: [
    [0, 0, 0], [20, 0, 0], [40, 0, 0],
    [0, 20, 0], [20, 20, 2], [40, 20, 0],
    [0, 40, 0], [20, 40, 0], [40, 40, 0],
  ],
  faces: [
    [0, 1, 4, 3],
    [1, 2, 5, 4],
    [3, 4, 7, 6],
    [4, 5, 8, 7],
  ],
};

const SHEET_GRID: [number, number, number][][] = [
  [[0, 0, 0], [20, 0, 0], [40, 0, 0]],
  [[0, 20, 0], [20, 20, 2], [40, 20, 0]],
  [[0, 40, 0], [20, 40, 0], [40, 40, 0]],
];

test('SubD bake: closed cage loads a watertight solid and hides the editable source', async () => {
  const ctx = tempService();
  try {
    await ctx.service.createSubdivision('s1', {
      name: 'soft_cube',
      scheme: 'catmull-clark',
      displayLevel: 1,
      vertices: CUBE.vertices,
      faces: CUBE.faces,
    });
    const before = ctx.service.getSession('s1').doc.revision;
    const result = await ctx.service.bakeSubdivision('s1', 'soft_cube');
    const session = ctx.service.getSession('s1');
    assert.equal(session.doc.revision, before + 1);
    assert.equal(session.doc.subdivisions[0]!.visible, false);
    assert.match(result.summary, /closed cage loaded directly/);
    assert.match(result.summary, /watertight=true/);
    const solid = session.runtime?.inspect().parts['soft_cube_solid'];
    assert.ok(solid);
    assert.equal(solid.watertight, true);
    assert.equal(solid.components, 1);
    assert.equal(session.doc.history.at(-1)?.action, 'bridge.bake');
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('SubD bake: open cage is solidified with a thickness and remains editable at source', async () => {
  const ctx = tempService();
  try {
    await ctx.service.createSubdivision('s2', {
      name: 'open_sheet',
      scheme: 'catmull-clark',
      displayLevel: 1,
      vertices: OPEN_SHEET.vertices,
      faces: OPEN_SHEET.faces,
    });
    const result = await ctx.service.bakeSubdivision('s2', 'open_sheet');
    const session = ctx.service.getSession('s2');
    assert.match(result.summary, /thickness [0-9.]+ mm/);
    assert.equal(session.doc.subdivisions[0]!.visible, false);
    const solid = session.runtime?.inspect().parts['open_sheet_solid'];
    assert.ok(solid);
    assert.equal(solid.watertight, true);
    assert.ok(solid.tris > 0);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('NURBS bake: explicit autoThickness falls back when the requested thickness self-intersects', async () => {
  const ctx = tempService();
  try {
    const created = await ctx.service.createFreeform('s3', {
      name: 'sheet',
      kind: 'grid',
      grid: SHEET_GRID,
    });
    await assert.rejects(
      () => ctx.service.bakeSurface('s3', created.part.id, 100, 'too_thick'),
      /Could not bake "sheet" into Sculta solid "too_thick"/,
    );
    const before = ctx.service.getSession('s3').doc.revision;
    const result = await ctx.service.bakeSurface('s3', created.part.id, 100, 'auto_sheet', true, 'human', true);
    const session = ctx.service.getSession('s3');
    assert.equal(session.doc.revision, before + 1);
    assert.match(result.summary, /auto-reduced from 100/);
    assert.match(result.summary, /watertight=true/);
    assert.equal(session.doc.surfaces.find((surface) => surface.id === created.part.id)?.visible, false);
    const solid = session.runtime?.inspect().parts['auto_sheet'];
    assert.ok(solid);
    assert.equal(solid.watertight, true);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});
