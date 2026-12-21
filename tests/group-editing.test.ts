import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StudioService } from '../src/service/studio-service.js';
import { parseGlb } from '../src/core/geometry/glb.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function tempService(): { service: StudioService; dir: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tim3d-groups-'));
  return {
    dir,
    service: new StudioService({ stateDir: path.join(dir, 'state'), exportDir: path.join(dir, 'exports') }),
  };
}

const PARTS = `lid = box(20, 10, 2)
base = box(30, 30, 3) | move(0, 0, 2)
foot = box(12, 12, 2) | move(0, 0, 5)`;

const NESTED = `a = box(10, 10, 2)
b = box(10, 10, 2) | move(20, 0, 0)
c = box(10, 10, 2) | move(0, 20, 0)
d = box(10, 10, 2) | move(20, 20, 0)
group("kit/tools", ["a"])
group("kit/tools/deep", ["b"])
group("kit", ["c"])
group("kit2", ["d"])`;

const INSTANCED = `base = box(10, 10, 2, z0=0)
inst(base, at=[(0,0,0),(20,0,0)], name="tile", group="roof/panels")`;

function assertClose(actual: readonly number[] | undefined, expected: readonly number[], label: string): void {
  assert.ok(actual, `${label}: expected a point`);
  assert.equal(actual.length, expected.length, `${label}: point length`);
  for (let i = 0; i < expected.length; i++) {
    assert.ok(Math.abs(actual[i]! - expected[i]!) < 1e-4, `${label}[${i}]: ${actual[i]} vs ${expected[i]}`);
  }
}

function assertBoundsClose(
  actual: { min: number[]; max: number[]; size: number[] } | null | undefined,
  expected: { min: number[]; max: number[]; size: number[] } | null | undefined,
  label: string,
): void {
  assert.ok(actual, `${label}: missing actual bounds`);
  assert.ok(expected, `${label}: missing expected bounds`);
  assertClose(actual.min, expected.min, `${label} min`);
  assertClose(actual.max, expected.max, `${label} max`);
  assertClose(actual.size, expected.size, `${label} size`);
}

test('group editing: setSolidGroup moves a named base part and returns it to the root', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('g', { code: PARTS, strict: true, label: 'parts' });
    const moved = await ctx.service.setSolidGroup('g', 'lid', ' case/cover ', 'agent');
    assert.match(moved.text, /case\/cover/);
    assert.deepEqual(moved.session.doc.sculta.blocks.at(-1)?.code, 'group("case/cover", ["lid"])');

    let snapshot = await ctx.service.getSnapshot('g');
    assert.ok(snapshot.assembly?.groups.some((group) => group.path === 'case'));
    assert.equal(snapshot.assembly?.meshNodes.find((node) => node.name === 'lid')?.groupPath, 'case/cover');
    assert.equal(moved.session.doc.history.at(-1)?.label, 'Move "lid" to group "case/cover"');

    const rooted = await ctx.service.setSolidGroup('g', 'lid', '');
    assert.deepEqual(rooted.session.doc.sculta.blocks.at(-1)?.code, 'group("", ["lid"])');
    snapshot = await ctx.service.getSnapshot('g');
    assert.equal(snapshot.assembly?.meshNodes.find((node) => node.name === 'lid')?.groupPath, undefined);
    assert.equal(snapshot.assembly?.groups.length, 0);

    await ctx.service.undo('g');
    snapshot = await ctx.service.getSnapshot('g');
    assert.equal(snapshot.assembly?.meshNodes.find((node) => node.name === 'lid')?.groupPath, 'case/cover');
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('group editing: setSolidGroup validates parts, paths and no-op moves', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('g', { code: PARTS, strict: true, label: 'parts' });
    await assert.rejects(() => ctx.service.setSolidGroup('g', 'missing', 'case'), /No Sculta solid/);
    await assert.rejects(() => ctx.service.setSolidGroup('g', 'lid', 'case//cover'), /Invalid group path/);
    await assert.rejects(() => ctx.service.setSolidGroup('g', 'lid', 'case/'), /Invalid group path/);
    await assert.rejects(() => ctx.service.setSolidGroup('g', 'lid', 'case / cover'), /Invalid group path/);
    await assert.rejects(() => ctx.service.setSolidGroup('g', 'lid', ''), /already at the scene root/);
    await ctx.service.setSolidGroup('g', 'lid', 'case');
    await assert.rejects(() => ctx.service.setSolidGroup('g', 'lid', 'case'), /already in group/);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('group editing: setSolidGroup moves only the named base part of a shared mesh', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('g', { code: INSTANCED, strict: true, label: 'instanced' });
    const result = await ctx.service.setSolidGroup('g', 'base', 'body');
    assert.match(result.text, /Shared-mesh instance nodes keep the group/);
    const snapshot = await ctx.service.getSnapshot('g');
    assert.equal(snapshot.assembly?.meshNodes.find((node) => node.name === 'base')?.groupPath, 'body');
    assert.equal(snapshot.assembly?.meshNodes.find((node) => node.name === 'tile_0')?.groupPath, 'roof/panels');
    assert.equal(snapshot.assembly?.meshNodes.find((node) => node.name === 'tile_1')?.groupPath, 'roof/panels');
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('group editing: setGroupPivot sets a leaf pivot without changing membership or world bounds', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('g', { code: NESTED, strict: true, label: 'nested groups' });
    const before = await ctx.service.getSnapshot('g');
    const beforeBounds = before.assembly?.bounds;
    const beforeGroups = before.assembly?.groups.map((group) => group.path).sort();
    const beforeNodes = before.assembly?.meshNodes.map((node) => [node.name, node.groupPath]).sort();
    assertClose(before.assembly?.groups.find((group) => group.path === 'kit/tools')?.origin, [0, 0, 0], 'initial pivot');

    const result = await ctx.service.setGroupPivot('g', 'kit/tools', 'center');
    assert.match(result.text, /Group origin: \(0, 0, 0\) → \(10, 0, 0\) mm/);
    assert.equal(result.session.doc.sculta.blocks.at(-1)?.code, 'group("kit/tools", [], pivot="center")');
    assert.equal(result.session.doc.history.at(-1)?.label, 'Set pivot of group "kit/tools" to center');

    const after = await ctx.service.getSnapshot('g');
    assertClose(after.assembly?.groups.find((group) => group.path === 'kit/tools')?.origin, [10, 0, 0], 'center pivot');
    assert.deepEqual(after.assembly?.groups.map((group) => group.path).sort(), beforeGroups);
    assert.deepEqual(after.assembly?.meshNodes.map((node) => [node.name, node.groupPath]).sort(), beforeNodes);
    assertBoundsClose(after.assembly?.bounds, beforeBounds, 'leaf pivot bounds');

    const check = await ctx.service.wishCheck('g', { category: 'general' });
    assertClose(check.report.scene.assembly?.groups.find((group) => group.path === 'kit/tools')?.origin, [10, 0, 0], 'reported pivot');

    await ctx.service.undo('g');
    const undone = await ctx.service.getSnapshot('g');
    assertClose(undone.assembly?.groups.find((group) => group.path === 'kit/tools')?.origin, [0, 0, 0], 'undone pivot');
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('group editing: parent pivots preserve child groups and child pivots', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('g', { code: NESTED, strict: true, label: 'nested groups' });
    await ctx.service.setGroupPivot('g', 'kit/tools', 'center');
    const before = await ctx.service.getSnapshot('g');
    const childOrigin = before.assembly?.groups.find((group) => group.path === 'kit/tools')?.origin;
    assert.ok(childOrigin, 'expected the child pivot origin');
    const beforeBounds = before.assembly?.bounds;

    const result = await ctx.service.setGroupPivot('g', 'kit', [12, -3, 4]);
    assert.match(result.text, /Set pivot of group "kit" to \(12, -3, 4\)/);
    assert.equal(result.session.doc.sculta.blocks.at(-1)?.code, 'group("kit", [], pivot=(12, -3, 4))');

    const after = await ctx.service.getSnapshot('g');
    assertClose(after.assembly?.groups.find((group) => group.path === 'kit')?.origin, [12, -3, 4], 'parent point pivot');
    assertClose(after.assembly?.groups.find((group) => group.path === 'kit/tools')?.origin, childOrigin, 'child pivot');
    assert.ok(after.assembly?.groups.some((group) => group.path === 'kit/tools/deep'));
    assert.equal(after.assembly?.meshNodes.find((node) => node.name === 'b')?.groupPath, 'kit/tools/deep');
    assert.equal(after.assembly?.meshNodes.find((node) => node.name === 'c')?.groupPath, 'kit');
    assertBoundsClose(after.assembly?.bounds, beforeBounds, 'parent pivot bounds');
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('group editing: instance-only groups can be pivoted without changing inst() membership', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('g', { code: INSTANCED, strict: true, label: 'instanced parts' });
    const before = await ctx.service.getSnapshot('g');
    const result = await ctx.service.setGroupPivot('g', 'roof/panels', 'center');
    assert.match(result.text, /Group origin: \(0, 0, 0\) → \(10, 0, 1\) mm/);
    assert.equal(result.session.doc.sculta.blocks.at(-1)?.code, 'group("roof/panels", [], pivot="center")');
    const after = await ctx.service.getSnapshot('g');
    assertClose(after.assembly?.groups.find((group) => group.path === 'roof/panels')?.origin, [10, 0, 1], 'instance group center');
    assert.equal(after.assembly?.meshNodes.find((node) => node.name === 'base')?.groupPath, undefined);
    assert.equal(after.assembly?.meshNodes.find((node) => node.name === 'tile_0')?.groupPath, 'roof/panels');
    assert.equal(after.assembly?.meshNodes.find((node) => node.name === 'tile_1')?.groupPath, 'roof/panels');
    assertBoundsClose(after.assembly?.bounds, before.assembly?.bounds, 'instance pivot bounds');
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('group editing: setGroupPivot validates groups and pivot inputs', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('g', { code: NESTED, strict: true, label: 'nested groups' });
    await assert.rejects(() => ctx.service.setGroupPivot('g', 'missing', 'origin'), /No assembly group/);
    await assert.rejects(() => ctx.service.setGroupPivot('g', '', 'origin'), /Group path is required/);
    await assert.rejects(() => ctx.service.setGroupPivot('g', 'kit', 'middle'), /Group pivot must be/);
    await assert.rejects(() => ctx.service.setGroupPivot('g', 'kit', [1, 2]), /Group pivot must be/);
    await assert.rejects(() => ctx.service.setGroupPivot('g', 'kit', [1, Number.NaN, 3]), /Group pivot must be/);
    await assert.rejects(() => ctx.service.setGroupPivot('g', 'kit', '1,2'), /Group pivot must be/);
    await assert.rejects(() => ctx.service.setGroupPivot('g', 'kit', null), /Group pivot must be/);

    const cleared = await ctx.service.setGroupPivot('g', 'kit', 'origin');
    assert.equal(cleared.session.doc.sculta.blocks.at(-1)?.code, 'group("kit", [], pivot="origin")');
    const clearedSnapshot = await ctx.service.getSnapshot('g');
    assertClose(clearedSnapshot.assembly?.groups.find((group) => group.path === 'kit')?.origin, [0, 0, 0], 'cleared pivot');
    const pointString = await ctx.service.setGroupPivot('g', 'kit', '7, 8, 9');
    assert.equal(pointString.session.doc.sculta.blocks.at(-1)?.code, 'group("kit", [], pivot=(7, 8, 9))');
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('group editing: renameGroup moves base parts and preserves subgroup suffixes', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('g', { code: NESTED, strict: true, label: 'nested groups' });
    const renamed = await ctx.service.renameGroup('g', 'kit', 'crate');
    assert.match(renamed.text, /Moved 3 base part\(s\)/);
    assert.match(renamed.text, /crate/);

    const snapshot = await ctx.service.getSnapshot('g');
    const paths = snapshot.assembly?.groups.map((group) => group.path).sort() ?? [];
    assert.deepEqual(paths, ['crate', 'crate/tools', 'crate/tools/deep', 'kit2']);
    const nodes = new Map(snapshot.assembly?.meshNodes.map((node) => [node.name, node.groupPath]));
    assert.equal(nodes.get('a'), 'crate/tools');
    assert.equal(nodes.get('b'), 'crate/tools/deep');
    assert.equal(nodes.get('c'), 'crate');
    assert.equal(nodes.get('d'), 'kit2');
    assert.equal(renamed.session.doc.history.at(-1)?.label, 'Rename group "kit" to "crate"');

    const glb = await ctx.service.exportBytes('g', 'glb');
    const parsed = parseGlb(glb.bytes);
    assert.deepEqual(
      parsed.sceneStructure?.groups.map((group) => group.path).sort(),
      ['crate', 'crate/tools', 'crate/tools/deep', 'kit2'],
    );

    await ctx.service.undo('g');
    const before = await ctx.service.getSnapshot('g');
    assert.ok(before.assembly?.groups.some((group) => group.path === 'kit'));
    assert.equal(before.assembly?.meshNodes.find((node) => node.name === 'a')?.groupPath, 'kit/tools');
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('group editing: renameGroup rejects collisions/nesting and renames literal instance groups', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('g', { code: NESTED, strict: true, label: 'nested groups' });
    await assert.rejects(() => ctx.service.renameGroup('g', 'missing', 'other'), /No assembly group/);
    await assert.rejects(() => ctx.service.renameGroup('g', 'kit', 'kit2'), /already exists at or below/);
    await assert.rejects(() => ctx.service.renameGroup('g', 'kit', 'kit/renamed'), /ancestor or descendant/);
    await assert.rejects(() => ctx.service.renameGroup('g', 'kit/tools', 'kit'), /ancestor or descendant/);

    await ctx.service.addSolidBlock('g', { code: INSTANCED, strict: true, label: 'instanced parts' });
    const renamed = await ctx.service.renameGroup('g', 'roof/panels', 'roof/lids');
    assert.match(renamed.text, /Moved 0 base part\(s\) from "roof\/panels" to "roof\/lids" and renamed 2 instance node\(s\)/);
    let snapshot = await ctx.service.getSnapshot('g');
    assert.deepEqual(
      snapshot.assembly?.meshNodes.filter((node) => node.name.startsWith('tile_')).map((node) => node.groupPath),
      ['roof/lids', 'roof/lids'],
    );
    assert.match(
      ctx.service.getSession('g').doc.sculta.blocks.at(-1)?.code ?? '',
      /group="roof\/lids"/,
    );
    const parent = await ctx.service.renameGroup('g', 'roof', 'hall');
    assert.match(parent.text, /renamed 2 instance node\(s\)/);
    snapshot = await ctx.service.getSnapshot('g');
    assert.deepEqual(
      snapshot.assembly?.meshNodes.filter((node) => node.name.startsWith('tile_')).map((node) => node.groupPath),
      ['hall/lids', 'hall/lids'],
    );
    assert.match(ctx.service.getSession('g').doc.sculta.blocks.at(-1)?.code ?? '', /group="hall\/lids"/);
    await ctx.service.undo('g');
    snapshot = await ctx.service.getSnapshot('g');
    assert.deepEqual(
      snapshot.assembly?.meshNodes.filter((node) => node.name.startsWith('tile_')).map((node) => node.groupPath),
      ['roof/lids', 'roof/lids'],
    );
    await ctx.service.redo('g');
    snapshot = await ctx.service.getSnapshot('g');
    assert.equal(snapshot.assembly?.meshNodes.find((node) => node.name === 'tile_0')?.groupPath, 'hall/lids');
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('group editing: mixed rename rewrites inst groups and rejects non-literal instances', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('g', {
      code: `base = box(10, 10, 2)
inst(base, at=[(0,0,0),(20,0,0)], name="tile", group="roof/panels")
group("roof", ["base"])`,
      strict: true,
      label: 'mixed roof',
    });
    const renamed = await ctx.service.renameGroup('g', 'roof', 'hall');
    assert.match(renamed.text, /Moved 1 base part\(s\) from "roof" to "hall" and renamed 2 instance node\(s\)/);
    assert.match(renamed.text, /Rewrote 1 inst\(\) group argument\(s\) in 1 Sculta block\(s\)/);
    const snapshot = await ctx.service.getSnapshot('g');
    assert.equal(snapshot.assembly?.meshNodes.find((node) => node.name === 'base')?.groupPath, 'hall');
    assert.deepEqual(
      snapshot.assembly?.meshNodes.filter((node) => node.name.startsWith('tile_')).map((node) => node.groupPath),
      ['hall/panels', 'hall/panels'],
    );
    assert.match(ctx.service.getSession('g').doc.sculta.blocks[0]!.code, /group="hall\/panels"/);

    await ctx.service.addSolidBlock('bad', {
      code: `base = box(10, 10, 2)
inst(base, at=[(0,0,0)], name="tile", group=("roof" + "/panels"))
group("roof", ["base"])`,
      strict: true,
      label: 'non-literal group',
    });
    const before = await ctx.service.getSnapshot('bad');
    await assert.rejects(
      () => ctx.service.renameGroup('bad', 'roof', 'hall'),
      /did not move all nodes under "roof" to "hall"/,
    );
    const after = await ctx.service.getSnapshot('bad');
    assert.equal(after.revision, before.revision);
    assert.equal(after.assembly?.meshNodes.find((node) => node.name === 'tile')?.groupPath, 'roof/panels');
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('group editing: Studio actions update the shared snapshot and report errors', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('g', { code: NESTED, strict: true, label: 'nested groups' });
    const action = await ctx.service.handleAction('g', { action: 'setSolidGroup', part: 'c', group: 'kit/tools/extra' });
    assert.equal(action.ok, true);
    assert.equal(action.snapshot?.assembly?.meshNodes.find((node) => node.name === 'c')?.groupPath, 'kit/tools/extra');
    const renamed = await ctx.service.handleAction('g', { action: 'renameGroup', from: 'kit', to: 'box' });
    assert.equal(renamed.ok, true);
    assert.equal(renamed.snapshot?.assembly?.meshNodes.find((node) => node.name === 'c')?.groupPath, 'box/tools/extra');
    const pivoted = await ctx.service.handleAction('g', { action: 'setGroupPivot', group: 'box', pivot: 'base' });
    assert.equal(pivoted.ok, true);
    assertClose(pivoted.snapshot?.assembly?.groups.find((group) => group.path === 'box')?.origin, [10, 10, -1], 'action pivot');

    const failed = await ctx.service.handleAction('g', { action: 'setSolidGroup', part: 'missing', group: 'box' });
    assert.equal(failed.ok, false);
    assert.match(failed.error ?? '', /No Sculta solid/);
    const failedPivot = await ctx.service.handleAction('g', { action: 'setGroupPivot', group: 'box', pivot: 'somewhere' });
    assert.equal(failedPivot.ok, false);
    assert.match(failedPivot.error ?? '', /Group pivot must be/);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('group editing: CLI group and rename-group commands use the same persisted document', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('cli-groups', { code: PARTS, strict: true, label: 'parts' });
    ctx.service.dispose();
    const env = {
      ...process.env,
      TIM3D_STATE_DIR: path.join(ctx.dir, 'state'),
      TIM3D_EXPORT_DIR: path.join(ctx.dir, 'exports'),
    };
    const run = (...args: string[]): string =>
      execFileSync(
        process.execPath,
        [
          '--import',
          'tsx',
          '--input-type=module',
          '-e',
          "import('./src/cli/index.ts').then((module) => module.main(process.argv.slice(1)))",
          ...args,
        ],
        { cwd: root, env, encoding: 'utf8' },
      );
    const grouped = run('group', 'cli-groups', 'lid', '--group', 'case/cover');
    assert.match(grouped, /"lid": \(root\) → case\/cover/);
    const renamed = run('rename-group', 'cli-groups', 'case/cover', 'case/lid');
    assert.match(renamed, /case\/lid/);
    const pivoted = run('group-pivot', 'cli-groups', 'case/lid', '--pivot', 'base');
    assert.match(pivoted, /Group origin: \(0, 0, 0\) → \(0, 0, -1\) mm/);

    const reader = new StudioService({
      stateDir: path.join(ctx.dir, 'state'),
      exportDir: path.join(ctx.dir, 'exports'),
    });
    try {
      const snapshot = await reader.getSnapshot('cli-groups');
      assert.equal(snapshot.assembly?.meshNodes.find((node) => node.name === 'lid')?.groupPath, 'case/lid');
      assert.equal(snapshot.assembly?.groups.some((group) => group.path === 'case/cover'), false);
      assertClose(snapshot.assembly?.groups.find((group) => group.path === 'case/lid')?.origin, [0, 0, -1], 'cli pivot');
    } finally {
      reader.dispose();
    }
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});
