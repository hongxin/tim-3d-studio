import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { StudioService } from '../src/service/studio-service.js';

function tempService(): { service: StudioService; dir: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tim3d-wish-'));
  return {
    dir,
    service: new StudioService({ stateDir: path.join(dir, 'state'), exportDir: path.join(dir, 'exports') }),
  };
}

const CUBE = {
  vertices: [
    [-5, -5, -5], [5, -5, -5], [5, 5, -5], [-5, 5, -5],
    [-5, -5, 5], [5, -5, 5], [5, 5, 5], [-5, 5, 5],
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

const OPEN_SHEET_GRID: [number, number, number][][] = [
  [[0, 0, 0], [20, 0, 0], [40, 0, 0]],
  [[0, 20, 0], [20, 20, 2], [40, 20, 0]],
  [[0, 40, 0], [20, 40, 0], [40, 40, 0]],
];

test('WishCheck: an empty landmark is blocked and a watertight box passes the document gate', async () => {
  const ctx = tempService();
  try {
    const guide = await ctx.service.referenceText('wish');
    assert.match(guide, /Tim 3D Wish contract/);
    assert.match(guide, /landmark — Landmark/);
    assert.match(guide, /requires at least one Sculta solid/);
    assert.match(guide, /labeled turnaround \(F\/R\/B\/L\) review PNG/);
    assert.match(guide, /view plan/);
    const empty = await ctx.service.wishCheck('s1', { category: 'landmark' });
    assert.equal(empty.report.summary.ok, false);
    assert.equal(empty.report.summary.verdict, 'blocked');
    assert.ok(empty.report.checks.some((check) => check.id === 'scene.non-empty' && check.status === 'fail'));
    assert.match(empty.text, /WishCheck \[landmark\].*BLOCKED/);

    await ctx.service.addSolidBlock('s1', {
      code: 'box_part = box(20, 20, 20, z0=0) | mat("clay", color=(0.8, 0.7, 0.6))',
      strict: true,
      label: 'wish box',
    });
    const before = ctx.service.getSession('s1').doc.revision;
    const pass = await ctx.service.wishCheck('s1', { category: 'landmark', prompt: 'Make a 20 mm cube' });
    assert.equal(ctx.service.getSession('s1').doc.revision, before);
    assert.equal(pass.report.summary.ok, true);
    assert.equal(pass.report.summary.verdict, 'ready');
    assert.equal(pass.report.summary.fail, 0);
    assert.equal(pass.report.categoryContract.requiresSolid, true);
    assert.ok(pass.report.categoryContract.expectedDeliverables.some((item) => item.includes('labeled turnaround (F/R/B/L)')));
    assert.equal(pass.report.deliverables.solidOnlyReady, true);
    assert.equal(pass.report.scene.bounds?.longestEdge, 20);
    assert.equal(pass.report.prompt, 'Make a 20 mm cube');
    assert.match(pass.text, /\[PASS\] solids\.watertight/);
    assert.match(pass.text, /Solid-only formats ready: yes/);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('WishCheck: multi-component solids and visible open NURBS are reported without mutating the scene', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('s2', {
      code: 'pair = union([box(10, 10, 10, z0=0), box(10, 10, 10, z0=0) | move(30, 0, 0)])',
      strict: true,
      label: 'disjoint parts in one Sculta part',
    });
    const created = await ctx.service.createFreeform('s2', { name: 'sheet', kind: 'grid', grid: OPEN_SHEET_GRID });
    const check = await ctx.service.wishCheck('s2', { category: 'general' });
    assert.equal(check.report.summary.ok, true);
    assert.equal(check.report.summary.verdict, 'ready-with-warnings');
    assert.deepEqual(check.report.scene.multiComponentSolids, [{ name: 'pair', components: 2 }]);
    assert.deepEqual(check.report.scene.surfaceOpenNames, ['sheet']);
    assert.ok(check.report.checks.some((item) => item.id === 'solids.single-component' && item.status === 'info'));
    assert.ok(check.report.checks.some((item) => item.id === 'nurbs.open' && item.status === 'warn'));
    assert.equal(check.report.deliverables.solidOnlyReady, false);
    assert.ok(created.part);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('WishCheck: grouped multi-component detail parts stay informational', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('grouped', {
      code: 'pair = union([box(10, 10, 10, z0=0), box(10, 10, 10, z0=0) | move(30, 0, 0)])',
      strict: true,
      label: 'grouped detail parts',
    });
    const check = await ctx.service.wishCheck('grouped', { category: 'general' });
    assert.equal(check.report.summary.ok, true);
    assert.equal(check.report.summary.verdict, 'ready');
    assert.equal(check.report.summary.warn, 0);
    assert.equal(check.report.checks.find((item) => item.id === 'solids.single-component')?.status, 'info');
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('WishCheck: category solid-only contract fails on visible SubD, then passes after SubD bake', async () => {
  const ctx = tempService();
  try {
    await ctx.service.createSubdivision('s3', {
      name: 'soft',
      scheme: 'catmull-clark',
      displayLevel: 1,
      vertices: CUBE.vertices,
      faces: CUBE.faces,
    });
    const before = await ctx.service.wishCheck('s3', { category: 'plush' });
    assert.equal(before.report.summary.ok, false);
    assert.ok(before.report.checks.some((item) => item.id === 'category.solid-only' && item.status === 'fail'));
    await ctx.service.bakeSubdivision('s3', 'soft');
    const after = await ctx.service.wishCheck('s3', { category: 'plush' });
    assert.equal(after.report.summary.ok, true);
    assert.equal(after.report.scene.visible.subdivisions, 0);
    assert.equal(after.report.scene.hidden.subdivisions, 1);
    assert.equal(after.report.deliverables.solidOnlyReady, true);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('WishCheck: optional unit/size checks and JSON manifest', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('s4', {
      code: 'box_part = box(20, 20, 20, z0=0)',
      strict: true,
      label: 'box',
    });
    const manifest = path.join(ctx.dir, 'wishcheck.json');
    const result = await ctx.service.wishCheck('s4', {
      category: 'general',
      expectedUnit: 'mm',
      expectedMaxDimension: 20,
      tolerancePercent: 5,
      path: manifest,
    });
    assert.ok(result.manifestPath);
    assert.equal(result.report.checks.some((item) => item.id === 'unit.expected' && item.status === 'pass'), true);
    assert.equal(result.report.checks.some((item) => item.id === 'dimensions.expected' && item.status === 'pass'), true);
    const parsed = JSON.parse(fs.readFileSync(manifest, 'utf8')) as { schema: string; checks: Array<{ id: string }> };
    assert.equal(parsed.schema, 'tim3d.wishcheck/1');
    assert.ok(parsed.checks.some((item) => item.id === 'dimensions.expected'));

    const mismatch = await ctx.service.wishCheck('s4', {
      category: 'general',
      expectedUnit: 'cm',
      expectedMaxDimension: 100,
    });
    assert.equal(mismatch.report.checks.some((item) => item.id === 'unit.expected' && item.status === 'fail'), true);
    assert.equal(mismatch.report.checks.some((item) => item.id === 'dimensions.expected' && item.status === 'warn'), true);
    await assert.rejects(() => ctx.service.wishCheck('s4', { category: 'not-a-category' }), /Unknown wish category/);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('WishCheck: finish stage, case id and deliverable file evidence', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('s5', {
      code: 'box_part = box(20, 20, 20, z0=0)',
      strict: true,
      label: 'box',
    });
    const renderPath = path.join(ctx.dir, 'hero.png');
    const multiviewPath = path.join(ctx.dir, 'quad.png');
    const exportPath = path.join(ctx.dir, 'model.glb');
    fs.writeFileSync(renderPath, 'not-a-real-png-but-exists');
    fs.writeFileSync(multiviewPath, 'not-a-real-quad-but-exists');
    fs.writeFileSync(exportPath, 'not-a-real-glb-but-exists');
    const manifest = path.join(ctx.dir, 'evidence.json');
    const result = await ctx.service.wishCheck('s5', {
      category: 'general',
      caseId: 'G-eval-case',
      finishStage: 'external',
      finishNote: 'Cycles procedural fur; not present in the GLB',
      renderPath,
      multiviewPath,
      exportPath,
      path: manifest,
    });
    assert.equal(result.report.caseId, 'G-eval-case');
    assert.equal(result.report.finish.stage, 'external');
    assert.equal(result.report.finish.note, 'Cycles procedural fur; not present in the GLB');
    assert.equal(result.report.finish.render?.exists, true);
    assert.equal(result.report.finish.render?.fresh, true);
    assert.equal(result.report.finish.multiview?.exists, true);
    assert.equal(result.report.finish.multiview?.fresh, true);
    assert.equal(result.report.finish.export?.exists, true);
    assert.ok(result.report.checks.some((item) => item.id === 'finish.stage' && item.status === 'pass'));
    assert.ok(result.report.checks.some((item) => item.id === 'deliverables.render' && item.status === 'pass'));
    assert.ok(result.report.checks.some((item) => item.id === 'deliverables.multiview' && item.status === 'pass'));
    assert.ok(result.report.checks.some((item) => item.id === 'deliverables.export' && item.status === 'pass'));
    assert.match(result.text, /Finish: external — Cycles procedural fur/);
    const parsed = JSON.parse(fs.readFileSync(manifest, 'utf8')) as {
      caseId?: string;
      finish?: { stage?: string; render?: { fresh?: boolean | null }; multiview?: { fresh?: boolean | null } };
    };
    assert.equal(parsed.caseId, 'G-eval-case');
    assert.equal(parsed.finish?.stage, 'external');
    assert.equal(parsed.finish?.render?.fresh, true);
    assert.equal(parsed.finish?.multiview?.fresh, true);

    const overlapping = await ctx.service.wishCheck('s5', {
      category: 'general',
      finishStage: 'studio',
      renderPath,
      multiviewPath: renderPath,
    });
    assert.ok(overlapping.report.checks.some((item) => item.id === 'deliverables.multiview' && item.status === 'fail'));
    assert.match(overlapping.text, /Multi-view path overlaps/);

    const missing = await ctx.service.wishCheck('s5', {
      category: 'general',
      finishStage: 'studio',
      renderPath: path.join(ctx.dir, 'missing.png'),
    });
    assert.equal(missing.report.summary.ok, false);
    assert.ok(missing.report.checks.some((item) => item.id === 'deliverables.render' && item.status === 'fail'));

    const noNote = await ctx.service.wishCheck('s5', { category: 'general', finishStage: 'external' });
    assert.equal(noNote.report.summary.verdict, 'ready-with-warnings');
    assert.ok(noNote.report.checks.some((item) => item.id === 'finish.stage' && item.status === 'warn'));

    const stalePath = path.join(ctx.dir, 'stale.png');
    fs.writeFileSync(stalePath, 'stale');
    const old = new Date(Date.now() - 60 * 60 * 1000);
    fs.utimesSync(stalePath, old, old);
    const stale = await ctx.service.wishCheck('s5', {
      category: 'general',
      finishStage: 'studio',
      renderPath: stalePath,
    });
    assert.equal(stale.report.finish.render?.fresh, false);
    assert.ok(stale.report.checks.some((item) => item.id === 'deliverables.render' && item.status === 'warn'));
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});
