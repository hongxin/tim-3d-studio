import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { StudioService } from '../src/service/studio-service.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function tempService(): { service: StudioService; dir: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tim3d-pov-export-'));
  return {
    dir,
    service: new StudioService({
      stateDir: path.join(dir, 'state'),
      exportDir: path.join(dir, 'exports'),
    }),
  };
}

test('POV export writes a render-ready scene from a NURBS + Sculta document', async () => {
  const ctx = tempService();
  try {
    await ctx.service.loadDemo('pov-export', 'vessel');
    const result = await ctx.service.exportBytes('pov-export', 'pov', {
      pov: {
        floor: false,
        background: '#112233,#445566',
        quality: 'final',
        extraLights: [{ x: -0.21, y: 0.92, z: 0.55, r: 0.9, g: 0.62, b: 0.35 }],
      },
    });
    assert.equal(result.format, 'pov');
    assert.equal(result.mime, 'text/plain');
    assert.match(result.filename, /\.pov$/);
    const text = Buffer.from(result.bytes).toString('utf8');
    assert.match(text, /#version 3\.8;/);
    assert.match(text, /mesh2 \{/);
    assert.match(text, /Tidal Vessel · rev 1/);
    assert.match(text, /user-specified studio gradient/);
    assert.equal(text.includes('// polished ground'), false);
    assert.equal(text.includes(ctx.dir), false);
    assert.equal(text.includes(ctx.service.exportDir), false);
    assert.equal(text.includes(ctx.service.stateDir), false);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('per-export tessellation raises POV detail without changing the live snapshot', async () => {
  const ctx = tempService();
  try {
    await ctx.service.loadDemo('pov-tess', 'vessel');
    const baseline = await ctx.service.exportBytes('pov-tess', 'pov');
    const baselineSnapshot = await ctx.service.getSnapshot('pov-tess');
    const tessellation = ctx.service.tessellation;
    const high = await ctx.service.exportBytes('pov-tess', 'pov', {
      tessellation: { uPerSpan: 16, vPerSpan: 16, maxSamples: 512 },
    });
    assert.ok(high.bytes.byteLength > baseline.bytes.byteLength, 'high-tessellation POV should contain more geometry');
    assert.strictEqual(await ctx.service.getSnapshot('pov-tess'), baselineSnapshot);
    assert.deepEqual(ctx.service.tessellation, tessellation);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('POV export rejects wrong-format options and invalid tessellation', async () => {
  const ctx = tempService();
  try {
    await ctx.service.loadDemo('pov-options', 'vessel');
    await assert.rejects(
      () => ctx.service.exportBytes('pov-options', 'glb', { pov: { floor: false } }),
      /POV-Ray scene options are supported only for POV exports/,
    );
    await assert.rejects(
      () => ctx.service.exportBytes('pov-options', 'png', {
        tessellation: { uPerSpan: 16, vPerSpan: 16, maxSamples: 512 },
      }),
      /tessellation is supported only for GLB and POV exports/,
    );
    await assert.rejects(
      () => ctx.service.exportBytes('pov-options', 'pov', {
        tessellation: { uPerSpan: 0, vPerSpan: 16, maxSamples: 512 },
      }),
      /uPerSpan/,
    );
    await assert.rejects(
      () => ctx.service.exportBytes('pov-options', 'pov', { pov: { quality: 'ultra' as never } }),
      /quality/,
    );
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('POV export keeps native Sculta instances in all-solid scenes', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('pov-instances', {
      code: [
        'base = box(10, 10, 2)',
        'inst(base, at=[(0,0,0),(20,0,0)], name="tile", group="roof/panels")',
      ].join('\n'),
      strict: true,
      label: 'instanced base',
    });
    const result = await ctx.service.exportBytes('pov-instances', 'pov');
    const text = Buffer.from(result.bytes).toString('utf8');
    assert.equal((text.match(/mesh2 \{/g) ?? []).length, 3);
    assert.match(text, /roof\/panels\/tile_0/);
    assert.match(text, /roof\/panels\/tile_1/);
    assert.deepEqual(result.warnings, []);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('CLI demo exports POV with bridge-style floor, background, light and tessellation flags', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tim3d-pov-cli-'));
  try {
    const env = {
      ...process.env,
      TIM3D_STATE_DIR: path.join(dir, 'state'),
      TIM3D_EXPORT_DIR: path.join(dir, 'exports'),
    };
    const out = path.join(dir, 'scene.pov');
    const stdout = execFileSync(
      process.execPath,
      [
        '--import',
        'tsx',
        '--input-type=module',
        '-e',
        "import('./src/cli/index.ts').then((module) => module.main(process.argv.slice(1)))",
        'demo',
        'vessel',
        '--session',
        'cli-pov',
        '--format',
        'pov',
        '--out',
        out,
        '--tessellation',
        '12,12,256',
        '--no-floor',
        '--background',
        '#112233,#445566',
        '--extra-light',
        '0.2,1.0,0.4,1.0,0.7,0.4',
      ],
      { cwd: root, env, encoding: 'utf8' },
    );
    assert.match(stdout, /Exported POV/);
    const text = fs.readFileSync(out, 'utf8');
    assert.match(text, /user-specified studio gradient/);
    assert.equal(text.includes('// polished ground'), false);
    assert.ok((text.match(/light_source \{/g) ?? []).length >= 4, 'studio rig plus the extra light');
    const triMatch = /\/\/ Geometry: \d+ mesh part\(s\), (\d+) triangles/.exec(text);
    assert.ok(triMatch, 'geometry header should report triangle count');
    assert.ok(Number(triMatch[1]) > 10000, 'tessellation should raise the exported NURBS detail');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
