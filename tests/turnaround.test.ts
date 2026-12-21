import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StudioService } from '../src/service/studio-service.js';
import { decodePng, readPngTextChunk, type PngImage } from '../src/core/image/png.js';
import { REVIEW_SHEET_PLAN_KEYWORD, readReviewSheetPlan } from '../src/core/image/review-sheet-plan.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function tempService(): { service: StudioService; dir: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tim3d-turnaround-'));
  return {
    dir,
    service: new StudioService({ stateDir: path.join(dir, 'state'), exportDir: path.join(dir, 'exports') }),
  };
}

function digest(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function quadrant(image: PngImage, column: number, row: number, panel: number): Uint8Array {
  const out = new Uint8Array(panel * panel * 4);
  for (let y = 0; y < panel; y++) {
    const start = ((row * panel + y) * image.width + column * panel) * 4;
    out.set(image.rgba.subarray(start, start + panel * 4), y * panel * 4);
  }
  return out;
}

const PARTS = `body = box(40, 20, 12, z0=0) | mat("clay", color=(0.75, 0.55, 0.35))
tower = box(8, 8, 24) | move(14, 4, 0) | mat("accent", color=(0.25, 0.4, 0.6))`;

test('turnaround: the preview composes labeled front/right/back/left views', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('turn', { code: PARTS, strict: true, label: 'turnaround parts' });
    const sheet = await ctx.service.exportBytes('turn', 'png', {
      view: 'turnaround',
      size: 512,
      labels: true,
    });
    assert.match(sheet.filename, /-turnaround\.png$/);
    const image = decodePng(sheet.bytes);
    assert.equal(image.width, 512);
    assert.equal(image.height, 512);

    const views = ['front', 'right', 'back', 'left'] as const;
    const hashes = new Set<string>();
    for (let index = 0; index < views.length; index++) {
      const single = await ctx.service.exportBytes('turn', 'png', {
        view: views[index],
        size: 256,
        labels: true,
      });
      const expected = decodePng(single.bytes);
      const actual = quadrant(image, index % 2, Math.floor(index / 2), 256);
      const expectedHash = digest(expected.rgba);
      assert.equal(digest(actual), expectedHash, `${views[index]} panel must match the single-view render`);
      hashes.add(expectedHash);
    }
    assert.ok(hashes.size > 1, 'the four views must not all be identical');

    const transparent = decodePng((await ctx.service.exportBytes('turn', 'png', {
      view: 'turnaround',
      size: 256,
      transparent: true,
      labels: false,
    })).bytes);
    let transparentPixels = 0;
    let opaquePixels = 0;
    for (let offset = 3; offset < transparent.rgba.length; offset += 4) {
      if (transparent.rgba[offset] === 0) transparentPixels++;
      if (transparent.rgba[offset] === 255) opaquePixels++;
    }
    assert.ok(transparentPixels > 0, 'transparent turnaround should keep a transparent background');
    assert.ok(opaquePixels > 0, 'transparent turnaround should still contain opaque geometry');
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('turnaround: the CLI renders a turnaround review PNG', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('turn-cli', { code: PARTS, strict: true, label: 'turnaround parts' });
    ctx.service.dispose();
    const target = path.join(ctx.dir, 'turn-cli.png');
    const stdout = execFileSync(
      process.execPath,
      [
        '--import',
        'tsx',
        '--input-type=module',
        '-e',
        "import('./src/cli/index.ts').then((module) => module.main(process.argv.slice(1)))",
        'render',
        'turn-cli',
        '--out',
        target,
        '--view',
        'turnaround',
        '--size',
        '256',
        '--labels',
      ],
      {
        cwd: root,
        env: {
          ...process.env,
          TIM3D_STATE_DIR: path.join(ctx.dir, 'state'),
          TIM3D_EXPORT_DIR: path.join(ctx.dir, 'exports'),
        },
        encoding: 'utf8',
      },
    );
    assert.match(stdout, /Exported PNG/);
    const bytes = fs.readFileSync(target);
    const image = decodePng(bytes);
    assert.equal(image.width, 256);
    assert.equal(image.height, 256);
    assert.ok(readPngTextChunk(bytes, REVIEW_SHEET_PLAN_KEYWORD));
    assert.equal(readReviewSheetPlan(bytes).status, 'verified');
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});
