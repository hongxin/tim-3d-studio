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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tim3d-instances-'));
  return {
    dir,
    service: new StudioService({ stateDir: path.join(dir, 'state'), exportDir: path.join(dir, 'exports') }),
  };
}

const INSTANCED = `base = box(10, 10, 2, z0=0)
inst(base, at=[(0,0,0),(20,0,0)], name="tile", group="roof/panels")`;

test('instance editing: moveInstances rewrites only inst() group arguments and keeps base parts', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('g', {
      code: `${INSTANCED}
cap = box(5, 5, 2) | move(0, 0, 2)
group("roof/panels", ["cap"])`,
      strict: true,
      label: 'instanced parts',
    });
    const before = await ctx.service.getSnapshot('g');
    assert.equal(before.assembly?.meshNodes.find((node) => node.name === 'tile_0')?.groupPath, 'roof/panels');
    const moved = await ctx.service.moveInstances('g', 'roof/panels', 'roof/tiles');
    assert.match(moved.text, /Rewrote 1 inst\(\) group argument/);
    assert.match(moved.text, /moved 2 instance node\(s\): tile_0, tile_1/);
    assert.match(moved.text, /Source inst\(\) calls were edited in place/);
    assert.equal(moved.session.doc.sculta.blocks.length, 1);
    assert.match(moved.session.doc.sculta.blocks[0]?.code ?? '', /name="tile", group="roof\/tiles"/);
    assert.equal(moved.session.doc.history.at(-1)?.label, 'Move instance nodes from group "roof/panels" to group "roof/tiles"');

    const after = await ctx.service.getSnapshot('g');
    assert.equal(after.assembly?.meshNodes.find((node) => node.name === 'tile_0')?.groupPath, 'roof/tiles');
    assert.equal(after.assembly?.meshNodes.find((node) => node.name === 'tile_1')?.groupPath, 'roof/tiles');
    assert.equal(after.assembly?.meshNodes.find((node) => node.name === 'cap')?.groupPath, 'roof/panels');
    assert.ok(after.assembly?.groups.some((group) => group.path === 'roof/panels'));
    assert.ok(after.assembly?.groups.some((group) => group.path === 'roof/tiles'));

    const glb = await ctx.service.exportBytes('g', 'glb');
    const paths = new Map(parseGlb(glb.bytes).sceneStructure?.meshNodes.map((node) => [node.name, node.groupPath]));
    assert.equal(paths.get('tile_0'), 'roof/tiles');
    assert.equal(paths.get('cap'), 'roof/panels');

    await ctx.service.undo('g');
    const undone = await ctx.service.getSnapshot('g');
    assert.equal(undone.assembly?.meshNodes.find((node) => node.name === 'tile_0')?.groupPath, 'roof/panels');
    assert.match(ctx.service.getSession('g').doc.sculta.blocks[0]?.code ?? '', /group="roof\/panels"/);
    await ctx.service.redo('g');
    const redone = await ctx.service.getSnapshot('g');
    assert.equal(redone.assembly?.meshNodes.find((node) => node.name === 'tile_0')?.groupPath, 'roof/tiles');
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('instance editing: root moves cover omitted groups, explicit empty groups and single-copy names', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('g', {
      code: `base = box(10, 10, 2, z0=0)
inst(base, at=[(0,0,0)], name="a")
inst(base, at=[(30,0,0)], name="b", group="")
inst(base, at=[(0,30,0),(20,30,0)], name="c")
inst(base, at=[(0,60,0)], name="d", group="keep")`,
      strict: true,
      label: 'root instances',
    });
    const before = await ctx.service.getSnapshot('g');
    assert.deepEqual(
      before.assembly?.meshNodes.filter((node) => node.groupPath === undefined).map((node) => node.name).sort(),
      ['a', 'b', 'base', 'c_0', 'c_1'],
    );
    const moved = await ctx.service.moveInstances('g', '', 'instances/root');
    assert.match(moved.text, /from the scene root to group "instances\/root"/);
    assert.match(moved.text, /Rewrote 3 inst\(\) group argument/);
    assert.match(moved.text, /moved 4 instance node\(s\)/);
    const after = await ctx.service.getSnapshot('g');
    for (const name of ['a', 'b', 'c_0', 'c_1']) {
      assert.equal(after.assembly?.meshNodes.find((node) => node.name === name)?.groupPath, 'instances/root');
    }
    assert.equal(after.assembly?.meshNodes.find((node) => node.name === 'd')?.groupPath, 'keep');
    assert.equal(after.assembly?.meshNodes.find((node) => node.name === 'base')?.groupPath, undefined);
    assert.match(ctx.service.getSession('g').doc.sculta.blocks[0]?.code ?? '', /name="a", group="instances\/root"/);
    assert.match(ctx.service.getSession('g').doc.sculta.blocks[0]?.code ?? '', /name="c", group="instances\/root"/);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('instance editing: membership is exact-group only and leaves descendant groups alone', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('g', {
      code: `base = box(10, 10, 2, z0=0)
inst(base, at=[(0,0,0)], name="a", group="g")
inst(base, at=[(0,30,0)], name="b", group="g/child")`,
      strict: true,
      label: 'nested instance groups',
    });
    await ctx.service.moveInstances('g', 'g', 'h');
    const after = await ctx.service.getSnapshot('g');
    assert.equal(after.assembly?.meshNodes.find((node) => node.name === 'a')?.groupPath, 'h');
    assert.equal(after.assembly?.meshNodes.find((node) => node.name === 'b')?.groupPath, 'g/child');
    assert.ok(after.assembly?.groups.some((group) => group.path === 'h'));
    assert.ok(after.assembly?.groups.some((group) => group.path === 'g/child'));
    const code = ctx.service.getSession('g').doc.sculta.blocks[0]?.code ?? '';
    assert.match(code, /name="a", group="h"/);
    assert.match(code, /name="b", group="g\/child"/);

    await ctx.service.moveInstances('g', 'h', '');
    const rooted = await ctx.service.getSnapshot('g');
    assert.equal(rooted.assembly?.meshNodes.find((node) => node.name === 'a')?.groupPath, undefined);
    assert.equal(rooted.assembly?.groups.some((group) => group.path === 'h'), false);
    assert.match(ctx.service.getSession('g').doc.sculta.blocks[0]?.code ?? '', /name="a", group=""/);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('instance editing: rejects missing sources, non-literal group expressions and no-op paths', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('g', {
      code: `base = box(10, 10, 2, z0=0)
inst(base, at=[(0,0,0)], name="a", group="g")
inst(base, at=[(0,30,0)], name="b", group=("g"))`,
      strict: true,
      label: 'mixed group syntax',
    });
    const before = ctx.service.getSession('g').doc;
    await assert.rejects(() => ctx.service.moveInstances('g', 'g', 'after'), /did not land|non-literal/);
    assert.equal(ctx.service.getSession('g').doc.revision, before.revision);
    assert.equal(ctx.service.getSession('g').doc.sculta.blocks[0]?.code, before.sculta.blocks[0]?.code);
    await assert.rejects(() => ctx.service.moveInstances('g', 'missing', 'h'), /No inst\(\) instance nodes/);
    await assert.rejects(() => ctx.service.moveInstances('g', 'g', 'g'), /already in group/);
    await assert.rejects(() => ctx.service.moveInstances('g', 'g', 'bad//path'), /Invalid group path/);

    await ctx.service.addSolidBlock('complex', {
      code: `base = box(10, 10, 2, z0=0)
inst(base, at=[(0,0,0)], name="a", group=("g"))`,
      strict: true,
      label: 'complex group syntax only',
    });
    await assert.rejects(() => ctx.service.moveInstances('complex', 'g', 'h'), /No literal inst\(\) group argument/);

    await ctx.service.addSolidBlock('nested', { code: 'only = box(4, 4, 4)', strict: true, label: 'base only' });
    await assert.rejects(() => ctx.service.moveInstances('nested', '', 'h'), /No inst\(\) instance nodes at the scene root/);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('instance editing: studio action and CLI move the persisted instance group', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('cli-instances', { code: INSTANCED, strict: true, label: 'instanced parts' });
    const action = await ctx.service.handleAction('cli-instances', {
      action: 'moveInstances',
      from: 'roof/panels',
      to: 'roof/tiles',
    });
    assert.equal(action.ok, true);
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
    const moved = run('move-instances', 'cli-instances', 'roof/tiles', 'roof/edges');
    assert.match(moved, /roof\/tiles.*roof\/edges/);

    const reader = new StudioService({
      stateDir: path.join(ctx.dir, 'state'),
      exportDir: path.join(ctx.dir, 'exports'),
    });
    try {
      const snapshot = await reader.getSnapshot('cli-instances');
      assert.equal(snapshot.assembly?.meshNodes.find((node) => node.name === 'tile_0')?.groupPath, 'roof/edges');
    } finally {
      reader.dispose();
    }
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});
