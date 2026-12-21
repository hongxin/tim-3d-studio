import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StudioService } from '../src/service/studio-service.js';
import { parseGlb } from '../src/core/geometry/glb.js';
import { displayToModel, modelToDisplay, type Vec3 } from '../src/core/math.js';
import { applyFreeformTransform } from '../src/core/transform.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function tempService(): { service: StudioService; dir: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tim3d-translate-group-'));
  return {
    dir,
    service: new StudioService({ stateDir: path.join(dir, 'state'), exportDir: path.join(dir, 'exports') }),
  };
}

const TREE = `base = box(10, 10, 2)
b = box(4, 4, 4) | move(40, 0, 0)
inst(base, at=[(0,0,0),(20,0,0)], name="tile", group="assembly/roof")
inst(base, at=[(0,40,0)], name="keep", group="other")
group("assembly", ["base"])
group("assembly", ["b"])
group("assembly/roof", [], pivot="center")
group("assembly", [], pivot=(5,5,5))`;

const AT_FORMS = `base = box(4, 4, 4)
positions = [(0,0,0),(10,0,0)]
inst(base, at=positions, name="list", group="cases/list")
inst(base, at=(0,20,0), name="single", group="cases/single")
inst(base, at=[(i*5, 40, 0) for i in range(2)], name="comp", group="cases/comp")`;

const RIG = `a = box(4, 8, 12, z0=0) | move(10, 0, 0)
b = box(4, 4, 4) | move(30, 0, 0)
c = box(4, 4, 4) | move(0, 20, 0)
group("rig", ["a", "b"])
group("other", ["c"])
group("rig", [], pivot=(20, 0, 0))`;

async function centers(service: StudioService, sessionId: string): Promise<Map<string, Vec3>> {
  const glb = await service.exportBytes(sessionId, 'glb');
  const parsed = parseGlb(glb.bytes);
  const result = new Map<string, Vec3>();
  for (const part of parsed.parts) {
    const min: Vec3 = [Infinity, Infinity, Infinity];
    const max: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (const primitive of part.primitives) {
      for (let index = 0; index + 2 < primitive.positions.length; index += 3) {
        for (let axis = 0; axis < 3; axis++) {
          const value = primitive.positions[index + axis]!;
          min[axis] = Math.min(min[axis]!, value);
          max[axis] = Math.max(max[axis]!, value);
        }
      }
    }
    result.set(part.name, [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2]);
  }
  return result;
}

function assertClose(actual: readonly number[] | undefined, expected: readonly number[], label: string, tolerance = 1e-4): void {
  assert.ok(actual, `${label}: expected a point`);
  assert.equal(actual.length, expected.length, `${label}: point length`);
  for (let index = 0; index < expected.length; index++) {
    assert.ok(
      Math.abs(actual[index]! - expected[index]!) <= tolerance,
      `${label}[${index}]: ${actual[index]} vs ${expected[index]}`,
    );
  }
}

function shift(before: Map<string, Vec3>, after: Map<string, Vec3>, name: string): Vec3 {
  const a = before.get(name);
  const b = after.get(name);
  assert.ok(a, `${name}: missing before`);
  assert.ok(b, `${name}: missing after`);
  return [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
}

test('group translation: moves a subtree, keeps siblings and membership, and is undoable', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('g', { code: TREE, strict: true, label: 'tree' });
    const beforeCenters = await centers(ctx.service, 'g');
    const before = await ctx.service.getSnapshot('g');
    assertClose(before.assembly?.groups.find((group) => group.path === 'assembly')?.origin, [5, 5, 5], 'explicit pivot before');
    assertClose(before.assembly?.groups.find((group) => group.path === 'assembly/roof')?.origin, [10, 0, 0], 'roof pivot before');

    const result = await ctx.service.translateGroup('g', 'assembly', '10,-5,7', 'agent');
    assert.match(result.text, /Moved 2 base part\(s\) and 2 instance node\(s\)/);
    assert.match(result.text, /Group pivot definitions were not rewritten/);
    assert.equal(result.session.doc.history.at(-1)?.label, 'Translate group "assembly" by (10, -5, 7)');

    const afterCenters = await centers(ctx.service, 'g');
    const displayDelta = modelToDisplay([10, -5, 7], 0.001);
    for (const name of ['base', 'b', 'tile_0', 'tile_1']) {
      assertClose(shift(beforeCenters, afterCenters, name), displayDelta, `${name} shift`);
    }
    assertClose(shift(beforeCenters, afterCenters, 'keep'), [0, 0, 0], 'keep shift');

    const after = await ctx.service.getSnapshot('g');
    assert.equal(after.assembly?.meshNodes.find((node) => node.name === 'base')?.groupPath, 'assembly');
    assert.equal(after.assembly?.meshNodes.find((node) => node.name === 'b')?.groupPath, 'assembly');
    assert.equal(after.assembly?.meshNodes.find((node) => node.name === 'tile_0')?.groupPath, 'assembly/roof');
    assert.equal(after.assembly?.meshNodes.find((node) => node.name === 'keep')?.groupPath, 'other');
    assertClose(after.assembly?.groups.find((group) => group.path === 'assembly')?.origin, [5, 5, 5], 'explicit pivot stays');
    assertClose(after.assembly?.groups.find((group) => group.path === 'assembly/roof')?.origin, [20, -5, 7], 'center pivot follows');

    const blocks = ctx.service.getSession('g').doc.sculta.blocks;
    assert.equal(blocks.length, 2);
    assert.match(blocks[0]!.code, /for \(_gx, _gy, _gz\) in \(\[\(0,0,0\),\(20,0,0\)\]\)/);
    assert.match(blocks[0]!.code, /name="keep", group="other"\)/);
    assert.deepEqual(
      new Set(blocks[1]!.code.split('\n')),
      new Set(['b = b | move(10, -5, 7)', 'base = base | move(10, -5, 7)']),
    );

    await ctx.service.undo('g');
    const undone = await centers(ctx.service, 'g');
    for (const name of beforeCenters.keys()) {
      assertClose(shift(beforeCenters, undone, name), [0, 0, 0], `${name} undo`);
    }
    assert.equal(ctx.service.getSession('g').doc.sculta.blocks.length, 1);

    await ctx.service.redo('g');
    const redone = await centers(ctx.service, 'g');
    for (const name of ['base', 'b', 'tile_0', 'tile_1']) {
      assertClose(shift(beforeCenters, redone, name), displayDelta, `${name} redo`);
    }
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('group translation: supports list, tuple, variable and comprehension at expressions', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('g', { code: AT_FORMS, strict: true, label: 'forms' });
    const beforeCenters = await centers(ctx.service, 'g');
    const beforeBlocks = ctx.service.getSession('g').doc.sculta.blocks.length;
    const result = await ctx.service.translateGroup('g', 'cases', '0,0,5', 'agent');
    assert.match(result.text, /Moved 0 base part\(s\) and 5 instance node\(s\)/);
    assert.match(result.text, /rewrote 3 inst\(\) at= argument\(s\)/);
    assert.equal(ctx.service.getSession('g').doc.sculta.blocks.length, beforeBlocks);

    const afterCenters = await centers(ctx.service, 'g');
    const displayDelta = modelToDisplay([0, 0, 5], 0.001);
    for (const name of ['list_0', 'list_1', 'single', 'comp_0', 'comp_1']) {
      assertClose(shift(beforeCenters, afterCenters, name), displayDelta, `${name} shift`);
    }
    assertClose(shift(beforeCenters, afterCenters, 'base'), [0, 0, 0], 'source base stays');
    const code = ctx.service.getSession('g').doc.sculta.blocks[0]!.code;
    assert.match(code, /for \(_gx, _gy, _gz\) in \(positions\)/);
    assert.match(code, /for \(_gx, _gy, _gz\) in \[\(0,20,0\)\]/);
    assert.match(code, /for \(_gx, _gy, _gz\) in \(\[\(i\*5, 40, 0\) for i in range\(2\)\]\)/);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('group translation: rejects zero/missing targets and non-literal inst groups without committing', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('g', {
      code: `base = box(4, 4, 4)
inst(base, at=[(0,0,0)], name="tile", group=("hidden" + "/lid"))`,
      strict: true,
      label: 'hidden group',
    });
    const before = await ctx.service.getSnapshot('g');
    const revision = before.revision;
    const blocks = JSON.stringify(ctx.service.getSession('g').doc.sculta.blocks);
    await assert.rejects(() => ctx.service.translateGroup('g', 'hidden', '0,0,0'), /vector is zero/i);
    await assert.rejects(() => ctx.service.translateGroup('g', 'missing', '1,0,0'), /No assembly group named "missing"/);
    await assert.rejects(
      () => ctx.service.translateGroup('g', 'hidden', '1,0,0'),
      /No literal inst\(\) group arguments under "hidden"/,
    );
    const after = await ctx.service.getSnapshot('g');
    assert.equal(after.revision, revision);
    assert.equal(JSON.stringify(ctx.service.getSession('g').doc.sculta.blocks), blocks);
    assert.equal(after.assembly?.meshNodes.find((node) => node.name === 'tile')?.groupPath, 'hidden/lid');
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('group translation: CLI command uses the same persisted document', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('cli-group', {
      code: `base = box(10, 10, 2)
inst(base, at=[(0,0,0),(20,0,0)], name="tile", group="roof")
group("roof", ["base"])`,
      strict: true,
      label: 'cli group',
    });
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
    const output = run('translate-group', 'cli-group', 'roof', '--by', '5,0,0');
    assert.match(output, /Translate group "roof" by \(5, 0, 0\)/);
    assert.match(output, /Moved 1 base part\(s\) and 2 instance node\(s\)/);

    const reader = new StudioService({
      stateDir: path.join(ctx.dir, 'state'),
      exportDir: path.join(ctx.dir, 'exports'),
    });
    try {
      const blocks = reader.getSession('cli-group').doc.sculta.blocks;
      assert.equal(blocks.length, 2);
      assert.match(blocks[0]!.code, /for \(_gx, _gy, _gz\) in \(\[\(0,0,0\),\(20,0,0\)\]\)/);
      assert.equal(blocks[1]!.code, 'base = base | move(5, 0, 0)');
      const snapshot = await reader.getSnapshot('cli-group');
      assert.equal(snapshot.assembly?.meshNodes.find((node) => node.name === 'tile_0')?.groupPath, 'roof');
    } finally {
      reader.dispose();
    }
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('group rotation: rotates base parts around the group origin without touching siblings', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('g', { code: RIG, strict: true, label: 'rig' });
    const beforeCenters = await centers(ctx.service, 'g');
    const beforeSnapshot = await ctx.service.getSnapshot('g');
    const beforeVolumes = new Map(beforeSnapshot.solids.map((solid) => [solid.name, solid.volume]));
    const result = await ctx.service.rotateGroup('g', 'rig', '0,0,90', 'agent');
    assert.match(result.text, /Rotated 2 base part\(s\) in the group subtree around \(20, 0, 0\) mm/);
    assert.equal(result.session.doc.history.at(-1)?.label, 'Rotate group "rig" by (0, 0, 90) degrees');

    const afterCenters = await centers(ctx.service, 'g');
    const pivot: Vec3 = [20, 0, 0];
    const transform = { translate: [0, 0, 0] as Vec3, rotateDeg: [0, 0, 90] as Vec3, scale: [1, 1, 1] as Vec3 };
    for (const name of ['a', 'b']) {
      const before = beforeCenters.get(name);
      assert.ok(before);
      const expected = modelToDisplay(
        applyFreeformTransform(displayToModel(before, 0.001), transform, pivot),
        0.001,
      );
      assertClose(shift(beforeCenters, afterCenters, name), [
        expected[0] - before[0],
        expected[1] - before[1],
        expected[2] - before[2],
      ], `${name} rotation shift`);
    }
    assertClose(shift(beforeCenters, afterCenters, 'c'), [0, 0, 0], 'sibling stays');

    const afterSnapshot = await ctx.service.getSnapshot('g');
    assert.equal(afterSnapshot.assembly?.meshNodes.find((node) => node.name === 'a')?.groupPath, 'rig');
    assert.equal(afterSnapshot.assembly?.meshNodes.find((node) => node.name === 'b')?.groupPath, 'rig');
    assert.equal(afterSnapshot.assembly?.meshNodes.find((node) => node.name === 'c')?.groupPath, 'other');
    assertClose(afterSnapshot.assembly?.groups.find((group) => group.path === 'rig')?.origin, [20, 0, 0], 'explicit pivot stays');
    for (const solid of afterSnapshot.solids) {
      assertClose([solid.volume], [beforeVolumes.get(solid.name) ?? NaN], `${solid.name} volume`);
    }

    const blocks = ctx.service.getSession('g').doc.sculta.blocks;
    assert.equal(blocks.length, 2);
    const rotateBlock = blocks[1]!.code;
    assert.match(rotateBlock, /a = a \| move\(-20, 0, 0\) \| rot\(0, 0, 90\) \| move\(20, 0, 0\)/);
    assert.match(rotateBlock, /b = b \| move\(-20, 0, 0\) \| rot\(0, 0, 90\) \| move\(20, 0, 0\)/);

    await ctx.service.undo('g');
    const undone = await centers(ctx.service, 'g');
    for (const name of beforeCenters.keys()) {
      assertClose(shift(beforeCenters, undone, name), [0, 0, 0], `${name} undo`);
    }
    await ctx.service.redo('g');
    const redone = await centers(ctx.service, 'g');
    for (const name of beforeCenters.keys()) {
      assertClose(shift(beforeCenters, redone, name), shift(beforeCenters, afterCenters, name), `${name} redo`);
    }
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('group rotation: preserves the X-then-Y-then-Z order for combined angles', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('g', {
      code: `part = box(2, 4, 6, z0=0) | move(10, 20, 30)
group("rig", ["part"], pivot=(5, 5, 5))`,
      strict: true,
      label: 'combined rotation',
    });
    const beforeCenters = await centers(ctx.service, 'g');
    const result = await ctx.service.rotateGroup('g', 'rig', '30,40,50', 'agent');
    assert.match(result.text, /Rotate group "rig" by \(30, 40, 50\) degrees/);
    const afterCenters = await centers(ctx.service, 'g');
    const before = beforeCenters.get('part');
    assert.ok(before);
    const expected = modelToDisplay(
      applyFreeformTransform(
        displayToModel(before, 0.001),
        { translate: [0, 0, 0], rotateDeg: [30, 40, 50], scale: [1, 1, 1] },
        [5, 5, 5],
      ),
      0.001,
    );
    assertClose(afterCenters.get('part'), expected, 'combined-angle center');
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('group rotation: rejects instance-bearing subtrees and invalid targets without committing', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('g', { code: TREE, strict: true, label: 'instances' });
    const revision = ctx.service.getSession('g').doc.revision;
    const blocks = JSON.stringify(ctx.service.getSession('g').doc.sculta.blocks);
    await assert.rejects(
      () => ctx.service.rotateGroup('g', 'assembly', '0,0,90'),
      /contains 2 instance node\(s\); group rotation currently supports base-part-only subtrees/,
    );
    await assert.rejects(() => ctx.service.rotateGroup('g', 'missing', '0,0,90'), /No assembly group named "missing"/);
    await assert.rejects(() => ctx.service.rotateGroup('g', 'assembly', '0,0,0'), /vector is zero/);
    assert.equal(ctx.service.getSession('g').doc.revision, revision);
    assert.equal(JSON.stringify(ctx.service.getSession('g').doc.sculta.blocks), blocks);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('group rotation: CLI command persists the rotation block', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('cli-rotate', { code: RIG, strict: true, label: 'rig' });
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
    const output = run('rotate-group', 'cli-rotate', 'rig', '--rotate', '0,0,90');
    assert.match(output, /Rotate group "rig" by \(0, 0, 90\) degrees/);
    const reader = new StudioService({
      stateDir: path.join(ctx.dir, 'state'),
      exportDir: path.join(ctx.dir, 'exports'),
    });
    try {
      const blocks = reader.getSession('cli-rotate').doc.sculta.blocks;
      assert.equal(blocks.length, 2);
      assert.match(blocks[1]!.code, /rot\(0, 0, 90\)/);
    } finally {
      reader.dispose();
    }
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('group scale: scales base parts by per-axis factors around the group origin', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('g', { code: RIG, strict: true, label: 'rig' });
    const beforeCenters = await centers(ctx.service, 'g');
    const beforeSnapshot = await ctx.service.getSnapshot('g');
    const beforeVolumes = new Map(beforeSnapshot.solids.map((solid) => [solid.name, solid.volume]));
    const result = await ctx.service.scaleGroup('g', 'rig', '2,1,1.5', 'agent');
    assert.match(result.text, /Scaled 2 base part\(s\) in the group subtree around \(20, 0, 0\) mm/);
    assert.equal(result.session.doc.history.at(-1)?.label, 'Scale group "rig" by (2, 1, 1.5)');

    const afterCenters = await centers(ctx.service, 'g');
    const pivot: Vec3 = [20, 0, 0];
    const factors: Vec3 = [2, 1, 1.5];
    const transform = { translate: [0, 0, 0] as Vec3, rotateDeg: [0, 0, 0] as Vec3, scale: factors };
    for (const name of ['a', 'b']) {
      const before = beforeCenters.get(name);
      assert.ok(before);
      const expected = modelToDisplay(
        applyFreeformTransform(displayToModel(before, 0.001), transform, pivot),
        0.001,
      );
      assertClose(afterCenters.get(name), expected, `${name} scale center`);
    }
    assertClose(shift(beforeCenters, afterCenters, 'c'), [0, 0, 0], 'sibling stays');

    const afterSnapshot = await ctx.service.getSnapshot('g');
    assert.equal(afterSnapshot.assembly?.meshNodes.find((node) => node.name === 'a')?.groupPath, 'rig');
    assert.equal(afterSnapshot.assembly?.meshNodes.find((node) => node.name === 'b')?.groupPath, 'rig');
    assertClose(afterSnapshot.assembly?.groups.find((group) => group.path === 'rig')?.origin, [20, 0, 0], 'explicit pivot stays');
    for (const solid of afterSnapshot.solids) {
      const factor = solid.name === 'c' ? 1 : 3;
      assertClose([solid.volume], [(beforeVolumes.get(solid.name) ?? NaN) * factor], `${solid.name} volume`, 1e-2);
    }

    const blocks = ctx.service.getSession('g').doc.sculta.blocks;
    assert.equal(blocks.length, 2);
    assert.match(blocks[1]!.code, /a = a \| move\(-20, 0, 0\) \| scale\(2, 1, 1\.5\) \| move\(20, 0, 0\)/);
    assert.match(blocks[1]!.code, /b = b \| move\(-20, 0, 0\) \| scale\(2, 1, 1\.5\) \| move\(20, 0, 0\)/);

    await ctx.service.undo('g');
    const undone = await centers(ctx.service, 'g');
    for (const name of beforeCenters.keys()) {
      assertClose(shift(beforeCenters, undone, name), [0, 0, 0], `${name} undo`);
    }
    await ctx.service.redo('g');
    const redone = await centers(ctx.service, 'g');
    for (const name of ['a', 'b']) {
      assertClose(shift(afterCenters, redone, name), [0, 0, 0], `${name} redo`);
    }
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('group scale: supports a uniform factor and rejects invalid factors or targets', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('g', { code: RIG, strict: true, label: 'rig' });
    const revision = ctx.service.getSession('g').doc.revision;
    const blocks = JSON.stringify(ctx.service.getSession('g').doc.sculta.blocks);
    await assert.rejects(() => ctx.service.scaleGroup('g', 'rig', '0'), /greater than zero/);
    await assert.rejects(() => ctx.service.scaleGroup('g', 'rig', '-2'), /greater than zero/);
    await assert.rejects(() => ctx.service.scaleGroup('g', 'rig', '1,1,1'), /all 1/);
    await assert.rejects(() => ctx.service.scaleGroup('g', 'missing', '2'), /No assembly group named "missing"/);
    assert.equal(ctx.service.getSession('g').doc.revision, revision);
    assert.equal(JSON.stringify(ctx.service.getSession('g').doc.sculta.blocks), blocks);

    const result = await ctx.service.scaleGroup('g', 'rig', '2', 'agent');
    assert.match(result.text, /Scale group "rig" by \(2, 2, 2\)/);
    const blocksAfter = ctx.service.getSession('g').doc.sculta.blocks;
    assert.equal(blocksAfter.length, 2);
    assert.match(blocksAfter[1]!.code, /scale\(2, 2, 2\)/);
    const volumes = new Map((await ctx.service.getSnapshot('g')).solids.map((solid) => [solid.name, solid.volume]));
    assertClose([volumes.get('a') ?? NaN], [384 * 8], 'a uniform volume', 1e-2);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('group scale: rejects instance-bearing subtrees without committing', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('g', { code: TREE, strict: true, label: 'instances' });
    const revision = ctx.service.getSession('g').doc.revision;
    const blocks = JSON.stringify(ctx.service.getSession('g').doc.sculta.blocks);
    await assert.rejects(
      () => ctx.service.scaleGroup('g', 'assembly', '2,2,2'),
      /contains 2 instance node\(s\); group scale currently supports base-part-only subtrees/,
    );
    assert.equal(ctx.service.getSession('g').doc.revision, revision);
    assert.equal(JSON.stringify(ctx.service.getSession('g').doc.sculta.blocks), blocks);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('group scale: CLI command persists the uniform factor block', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('cli-scale', { code: RIG, strict: true, label: 'rig' });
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
    const output = run('scale-group', 'cli-scale', 'rig', '--scale', '2');
    assert.match(output, /Scale group "rig" by \(2, 2, 2\)/);
    const reader = new StudioService({
      stateDir: path.join(ctx.dir, 'state'),
      exportDir: path.join(ctx.dir, 'exports'),
    });
    try {
      const blocks = reader.getSession('cli-scale').doc.sculta.blocks;
      assert.equal(blocks.length, 2);
      assert.match(blocks[1]!.code, /scale\(2, 2, 2\)/);
    } finally {
      reader.dispose();
    }
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});
