import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { StudioService } from '../src/service/studio-service.js';
import { encodePng } from '../src/core/image/png.js';
import { analyzeReviewSheetPng } from '../src/core/wish/review-sheet.js';

function tempService(): { service: StudioService; dir: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tim3d-review-'));
  return {
    dir,
    service: new StudioService({ stateDir: path.join(dir, 'state'), exportDir: path.join(dir, 'exports') }),
  };
}

const PARTS = `body = box(40, 20, 12, z0=0) | mat("clay", color=(0.75, 0.55, 0.35))
tower = box(8, 8, 24) | move(14, 4, 0) | mat("accent", color=(0.25, 0.4, 0.6))`;

test('review sheet: a labeled turnaround is structured; a single view is not', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('review', { code: PARTS, strict: true, label: 'review parts' });
    const turnaround = await ctx.service.exportBytes('review', 'png', {
      view: 'turnaround',
      size: 1024,
      labels: true,
    });
    const sheet = analyzeReviewSheetPng(turnaround.bytes);
    assert.equal(sheet.status, 'structured');
    assert.equal(sheet.width, 1024);
    assert.equal(sheet.height, 1024);
    assert.equal(sheet.nonBlankPanels, 4);
    assert.equal(sheet.labelLikePanels, 4);

    const single = await ctx.service.exportBytes('review', 'png', {
      view: 'front',
      size: 1024,
      labels: true,
    });
    const singleResult = analyzeReviewSheetPng(single.bytes);
    assert.equal(singleResult.status, 'unstructured');
    assert.ok(singleResult.labelLikePanels < 4);
    assert.match(singleResult.reasons.join(' '), /label-like/);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('review sheet: a symmetric object still passes the structural check', async () => {
  const ctx = tempService();
  try {
    await ctx.service.loadDemo('review-symmetric', 'vessel');
    const turnaround = await ctx.service.exportBytes('review-symmetric', 'png', {
      view: 'turnaround',
      size: 512,
      labels: true,
    });
    const sheet = analyzeReviewSheetPng(turnaround.bytes);
    assert.equal(sheet.status, 'structured');
    assert.equal(sheet.nonBlankPanels, 4);
    assert.equal(sheet.labelLikePanels, 4);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('review sheet: blank and malformed files are unstructured', () => {
  const blank = encodePng({
    width: 512,
    height: 512,
    rgba: new Uint8Array(512 * 512 * 4).fill(255),
  });
  const blankResult = analyzeReviewSheetPng(blank);
  assert.equal(blankResult.status, 'unstructured');
  assert.equal(blankResult.nonBlankPanels, 0);
  assert.equal(blankResult.labelLikePanels, 0);
  assert.match(blankResult.reasons.join(' '), /non-blank/);
  const invalid = analyzeReviewSheetPng(Uint8Array.from([1, 2, 3, 4]));
  assert.equal(invalid.status, 'unreadable');
  assert.match(invalid.reasons.join(' '), /readable PNG/);
});

test('review sheet: WishCheck records structure and warns on a single-view substitute', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('review-check', { code: PARTS, strict: true, label: 'review parts' });
    const turnaround = path.join(ctx.dir, 'review-turnaround.png');
    const single = path.join(ctx.dir, 'review-single.png');
    await ctx.service.exportToFile('review-check', 'png', turnaround, {
      view: 'turnaround',
      size: 512,
      labels: true,
    });
    await ctx.service.exportToFile('review-check', 'png', single, {
      view: 'front',
      size: 512,
      labels: true,
    });

    const manifestPath = path.join(ctx.dir, 'review-check.json');
    const good = await ctx.service.wishCheck('review-check', {
      category: 'general',
      finishStage: 'studio',
      multiviewPath: turnaround,
      path: manifestPath,
    });
    assert.equal(good.report.finish.multiview?.reviewSheet?.status, 'structured');
    assert.ok(
      good.report.checks.some((item) => item.id === 'deliverables.multiview-content' && item.status === 'pass'),
    );
    const saved = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
      finish?: { multiview?: { reviewSheet?: { status?: string } } };
    };
    assert.equal(saved.finish?.multiview?.reviewSheet?.status, 'structured');

    const bad = await ctx.service.wishCheck('review-check', {
      category: 'general',
      finishStage: 'studio',
      multiviewPath: single,
    });
    assert.equal(bad.report.finish.multiview?.reviewSheet?.status, 'unstructured');
    assert.ok(
      bad.report.checks.some((item) => item.id === 'deliverables.multiview-content' && item.status === 'warn'),
    );
    assert.equal(bad.report.summary.ok, true);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});
