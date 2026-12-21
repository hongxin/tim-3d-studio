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

test('group editing: renameGroup rejects collisions, nesting and instance memberships', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('g', { code: NESTED, strict: true, label: 'nested groups' });
    await assert.rejects(() => ctx.service.renameGroup('g', 'missing', 'other'), /No assembly group/);
    await assert.rejects(() => ctx.service.renameGroup('g', 'kit', 'kit2'), /already exists at or below/);
    await assert.rejects(() => ctx.service.renameGroup('g', 'kit', 'kit/renamed'), /ancestor or descendant/);
    await assert.rejects(() => ctx.service.renameGroup('g', 'kit/tools', 'kit'), /ancestor or descendant/);

    await ctx.service.addSolidBlock('g', { code: INSTANCED, strict: true, label: 'instanced parts' });
    await assert.rejects(() => ctx.service.renameGroup('g', 'roof/panels', 'roof/lids'), /instance node/);
    await assert.rejects(() => ctx.service.renameGroup('g', 'roof', 'roof2'), /instance node/);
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

    const failed = await ctx.service.handleAction('g', { action: 'setSolidGroup', part: 'missing', group: 'box' });
    assert.equal(failed.ok, false);
    assert.match(failed.error ?? '', /No Sculta solid/);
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

    const reader = new StudioService({
      stateDir: path.join(ctx.dir, 'state'),
      exportDir: path.join(ctx.dir, 'exports'),
    });
    try {
      const snapshot = await reader.getSnapshot('cli-groups');
      assert.equal(snapshot.assembly?.meshNodes.find((node) => node.name === 'lid')?.groupPath, 'case/lid');
      assert.equal(snapshot.assembly?.groups.some((group) => group.path === 'case/cover'), false);
    } finally {
      reader.dispose();
    }
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});
