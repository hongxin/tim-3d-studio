import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { StudioService } from '../src/service/studio-service.js';
import { parseGlb } from '../src/core/geometry/glb.js';

function tempService(): { service: StudioService; dir: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tim3d-assembly-'));
  return {
    dir,
    service: new StudioService({ stateDir: path.join(dir, 'state'), exportDir: path.join(dir, 'exports') }),
  };
}

const SHEET = [
  [[0, 0, 0], [10, 0, 0], [20, 0, 0]],
  [[0, 10, 0], [10, 10, 2], [20, 10, 0]],
  [[0, 20, 0], [10, 20, 0], [20, 20, 0]],
] as const;

const GROUPED = `base = box(10, 10, 2, z0=0) | mat("tile", color=(0.8, 0.2, 0.1))
inst(base, at=[(0,0,0),(20,0,0),(0,20,0)], name="tile", group="roof/panels")`;

test('assembly: native groups and shared-mesh instances survive snapshot, check and solid-only GLB export', async () => {
  const ctx = tempService();
  try {
    const guide = await ctx.service.referenceText('assembly');
    assert.match(guide, /Repeat before writing coordinates/);
    assert.match(guide, /group\("desk\/monitor"\)/);

    await ctx.service.addSolidBlock('assembly', { code: GROUPED, strict: true, label: 'grouped roof' });
    const snapshot = await ctx.service.getSnapshot('assembly');
    assert.equal(snapshot.solids.length, 1, 'base part list still describes the named Sculta part');
    assert.equal(snapshot.assembly?.meshNodeCount, 4);
    assert.deepEqual(snapshot.assembly?.groups.map((group) => group.path), ['roof', 'roof/panels']);
    assert.equal(snapshot.assembly?.sharedMeshes.length, 1);
    assert.deepEqual(snapshot.assembly?.bounds?.size.map((value) => Number(value.toFixed(3))), [30, 30, 2]);

    const check = await ctx.service.wishCheck('assembly', { category: 'mechanical' });
    assert.equal(check.report.scene.bounds?.longestEdge, 30);
    assert.equal(check.report.scene.assembly?.meshNodeCount, 4);
    assert.equal(check.report.scene.assembly?.instanceNodeCount, 3);
    assert.equal(check.report.scene.assembly?.groups.length, 2);
    assert.ok(check.report.checks.some((item) => item.id === 'scene.assembly' && item.status === 'info'));
    assert.match(check.text, /Assembly: 2 group\(s\), 4 mesh node\(s\), 3 instance node\(s\)/);

    const glb = await ctx.service.exportBytes('assembly', 'glb');
    const parsed = parseGlb(glb.bytes);
    assert.deepEqual(parsed.sceneStructure?.groups.map((group) => group.path), ['roof', 'roof/panels']);
    assert.equal(parsed.sceneStructure?.sharedMeshes.length, 1);
    assert.ok(parsed.sceneStructure?.sharedMeshes[0]?.nodes.includes('base'));
    assert.ok(parsed.sceneStructure?.sharedMeshes[0]?.nodes.includes('tile_2'));
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('assembly: a mixed freeform scene warns that the unified GLB flattens the native hierarchy', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('mixed', { code: GROUPED, strict: true, label: 'grouped roof' });
    await ctx.service.createFreeform('mixed', { name: 'sheet', kind: 'grid', grid: SHEET });
    const glb = await ctx.service.exportBytes('mixed', 'glb');
    assert.ok(glb.warnings.some((warning) => warning.includes('group/instance hierarchy is flattened')));
    const parsed = parseGlb(glb.bytes);
    assert.equal(parsed.sceneStructure?.groups.length, 0);
    assert.ok(parsed.parts.some((part) => part.name === 'sheet'));
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});
