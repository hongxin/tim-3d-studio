import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { StudioService } from '../src/service/studio-service.js';
import { parseGlb } from '../src/core/geometry/glb.js';
import rhino3dm from 'rhino3dm';

function tempService(): { service: StudioService; dir: string; stateDir: string; exportDir: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tim3d-service-'));
  const stateDir = path.join(dir, 'state');
  const exportDir = path.join(dir, 'exports');
  return { service: new StudioService({ stateDir, exportDir }), dir, stateDir, exportDir };
}

test('demo, point edit, undo/redo, and persistence share one document', async () => {
  const ctx = tempService();
  try {
    await ctx.service.loadDemo('s1', 'vessel');
    const session = ctx.service.getSession('s1');
    const snapshot = await ctx.service.getSnapshot('s1');
    assert.equal(session.doc.title, 'Tidal Vessel');
    assert.equal(snapshot.surfaces.length, 1);
    assert.equal(snapshot.solids.length, 2);
    assert.equal(snapshot.meshes.length, 3);
    assert.ok(snapshot.surfaces[0]!.quality.boundaryClosed);
    const surface = session.doc.surfaces[0]!;
    const original = [...surface.surface.controlPoints[2]![2]!] as [number, number, number];
    const moved: [number, number, number] = [original[0] + 5, original[1], original[2]];
    const movedResponse = await ctx.service.handleAction('s1', {
      action: 'setPoint',
      surfaceId: surface.id,
      i: 2,
      j: 2,
      point: moved,
      mode: 'single',
    });
    assert.equal(movedResponse.ok, true);
    const afterMove = ctx.service.getSession('s1').doc.surfaces[0]!;
    assert.deepEqual(afterMove.surface.controlPoints[2]![2], moved);
    assert.equal(ctx.service.getSession('s1').doc.revision, 2);
    assert.match(ctx.service.getSession('s1').doc.history.at(-1)!.action, /point/);

    const undo = await ctx.service.handleAction('s1', { action: 'undo' });
    assert.equal(undo.ok, true);
    assert.deepEqual(ctx.service.getSession('s1').doc.surfaces[0]!.surface.controlPoints[2]![2], original);
    const redo = await ctx.service.handleAction('s1', { action: 'redo' });
    assert.equal(redo.ok, true);
    assert.deepEqual(ctx.service.getSession('s1').doc.surfaces[0]!.surface.controlPoints[2]![2], moved);

    ctx.service.dispose();
    const reopened = new StudioService({ stateDir: ctx.stateDir, exportDir: ctx.exportDir });
    try {
      const persisted = reopened.getSession('s1');
      assert.equal(persisted.doc.title, 'Tidal Vessel');
      assert.deepEqual(persisted.doc.surfaces[0]!.surface.controlPoints[2]![2], moved);
      assert.equal(persisted.doc.revision, 4); // load=1, move=2, undo=3, redo=4
    } finally {
      reopened.dispose();
    }
  } finally {
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('exports: unified GLB, exact NURBS 3DM, render PNG, and solids-only STEP', async () => {
  const ctx = tempService();
  try {
    await ctx.service.loadDemo('s2', 'vessel');
    const glb = await ctx.service.exportBytes('s2', 'glb');
    assert.equal(glb.format, 'glb');
    assert.equal(Buffer.from(glb.bytes.subarray(0, 4)).toString('ascii'), 'glTF');
    const parsed = parseGlb(glb.bytes);
    assert.ok(parsed.parts.some((part) => part.name === 'tidal_vessel'));
    assert.ok(parsed.parts.some((part) => part.name === 'base'));

    const threeDm = await ctx.service.exportBytes('s2', '3dm');
    const rs = await (rhino3dm as unknown as () => Promise<any>)();
    const file = rs.File3dm.fromByteArray(threeDm.bytes);
    assert.equal(file.objects.count, 3);
    const geometries = [...file.objects].map((object: any) => object.geometry);
    assert.equal(geometries.filter((geometry: any) => geometry.constructor.name === 'NurbsSurface').length, 1);
    assert.equal(geometries.filter((geometry: any) => geometry.constructor.name === 'Mesh').length, 2);
    assert.ok(geometries.every((geometry: any) => geometry.isValid));

    const png = await ctx.service.exportBytes('s2', 'png', { view: 'iso', size: 320 });
    assert.equal(png.format, 'png');
    assert.deepEqual([...png.bytes.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);

    const surfaceId = ctx.service.getSession('s2').doc.surfaces[0]!.id;
    await assert.rejects(() => ctx.service.exportBytes('s2', 'step'), /visible NURBS/i);
    ctx.service.setSurfaceVisibility('s2', surfaceId, false);
    const step = await ctx.service.exportBytes('s2', 'step');
    assert.equal(step.format, 'step');
    assert.match(Buffer.from(step.bytes.subarray(0, 32)).toString('ascii'), /ISO-10303-21/);

    const obj = await ctx.service.exportBytes('s2', 'obj');
    const objText = Buffer.from(obj.bytes).toString('utf8');
    assert.equal(obj.format, 'obj');
    assert.match(objText, /^v\s/m);
    assert.match(objText, /^f\s/m);

    const threeMf = await ctx.service.exportBytes('s2', '3mf');
    assert.equal(threeMf.format, '3mf');
    assert.equal(Buffer.from(threeMf.bytes.subarray(0, 2)).toString('ascii'), 'PK');

    const svg = await ctx.service.exportBytes('s2', 'svg');
    assert.equal(svg.format, 'svg');
    assert.match(Buffer.from(svg.bytes).toString('utf8'), /<svg/i);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('preview yaw rotates the presentation without changing the document', async () => {
  const ctx = tempService();
  try {
    await ctx.service.loadDemo('s-yaw', 'vessel');
    const revision = ctx.service.getSession('s-yaw').doc.revision;
    const before = await ctx.service.exportBytes('s-yaw', 'png', { view: 'iso', size: 64 });
    const yawed = await ctx.service.exportBytes('s-yaw', 'png', { view: 'iso', size: 64, yawDeg: -90 });
    assert.equal(yawed.warnings.length, 0);
    assert.notDeepEqual([...yawed.bytes], [...before.bytes]);
    assert.equal(ctx.service.getSession('s-yaw').doc.revision, revision);
    assert.equal(ctx.service.getSession('s-yaw').doc.title, 'Tidal Vessel');
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('strict Sculta failures roll back without changing the live document', async () => {
  const ctx = tempService();
  try {
    await ctx.service.loadDemo('s3', 'aurora');
    const before = ctx.service.getSession('s3').doc;
    const revision = before.revision;
    await assert.rejects(() =>
      ctx.service.addSolidBlock('s3', {
        code: 'not_a_real_function(1, 2, 3)',
        strict: true,
        label: 'invalid test block',
      }),
    );
    const after = ctx.service.getSession('s3').doc;
    assert.equal(after.revision, revision);
    assert.equal(after.sculta.blocks.length, before.sculta.blocks.length);
    assert.deepEqual(
      after.sculta.blocks.map((block) => block.id),
      before.sculta.blocks.map((block) => block.id),
    );
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});
