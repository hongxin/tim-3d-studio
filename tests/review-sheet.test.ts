import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { StudioService } from '../src/service/studio-service.js';
import { addPngTextChunk, decodePng, encodePng, readPngTextChunk } from '../src/core/image/png.js';
import { analyzeReviewSheetPng } from '../src/core/wish/review-sheet.js';
import {
  readReviewSheetPlan,
  REVIEW_SHEET_PLAN_KEYWORD,
  stampReviewSheetPlan,
} from '../src/core/image/review-sheet-plan.js';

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
    assert.equal(sheet.viewPlanStatus, 'verified');
    assert.equal(sheet.viewPlan?.kind, 'turnaround');
    assert.deepEqual(sheet.viewPlan?.views, ['front', 'right', 'back', 'left']);
    assert.deepEqual(sheet.viewPlan?.labels, ['FRONT', 'RIGHT', 'BACK', 'LEFT']);
    assert.equal(sheet.viewPlan?.labelsRendered, true);

    const snapshot = await ctx.service.getSnapshot('review');
    assert.equal(sheet.viewPlan?.documentId, snapshot.documentId);
    assert.equal(sheet.viewPlan?.revision, snapshot.revision);
    assert.equal(sheet.viewPlan?.unit, snapshot.unit);

    const single = await ctx.service.exportBytes('review', 'png', {
      view: 'front',
      size: 1024,
      labels: true,
    });
    const singleResult = analyzeReviewSheetPng(single.bytes);
    assert.equal(singleResult.status, 'unstructured');
    assert.ok(singleResult.labelLikePanels < 4);
    assert.match(singleResult.reasons.join(' '), /label-like/);
    assert.equal(singleResult.viewPlanStatus, 'missing');

    const quad = await ctx.service.exportBytes('review', 'png', {
      view: 'quad',
      size: 512,
      labels: true,
    });
    const quadSheet = analyzeReviewSheetPng(quad.bytes);
    assert.equal(quadSheet.viewPlanStatus, 'verified');
    assert.equal(quadSheet.viewPlan?.kind, 'quad');
    assert.deepEqual(quadSheet.viewPlan?.views, ['front', 'right', 'top', 'iso']);
    assert.deepEqual(quadSheet.viewPlan?.labels, ['F', 'R', 'T', 'ISO']);

    const unlabeled = await ctx.service.exportBytes('review', 'png', {
      view: 'turnaround',
      size: 512,
      labels: false,
    });
    const unlabeledSheet = analyzeReviewSheetPng(unlabeled.bytes);
    assert.equal(unlabeledSheet.viewPlanStatus, 'verified');
    assert.equal(unlabeledSheet.viewPlan?.labelsRendered, false);
    assert.deepEqual(unlabeledSheet.viewPlan?.labels, []);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('review sheet: the embedded view plan is bound to the rendered pixels', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('review-plan', { code: PARTS, strict: true, label: 'review parts' });
    const turnaround = await ctx.service.exportBytes('review-plan', 'png', {
      view: 'turnaround',
      size: 512,
      labels: true,
    });
    const planText = readPngTextChunk(turnaround.bytes, REVIEW_SHEET_PLAN_KEYWORD);
    assert.ok(planText);

    const image = decodePng(turnaround.bytes);
    const pixels = image.rgba.slice();
    pixels[0] = (pixels[0]! + 1) & 0xff;
    const tampered = addPngTextChunk(
      encodePng({ width: image.width, height: image.height, rgba: pixels }, { alpha: true }),
      REVIEW_SHEET_PLAN_KEYWORD,
      planText,
    );
    const analysis = analyzeReviewSheetPng(tampered);
    assert.equal(analysis.viewPlanStatus, 'invalid');
    assert.match(analysis.viewPlanReasons.join(' '), /digest/);
    assert.equal(analysis.viewPlan?.kind, 'turnaround');

    const parsed = JSON.parse(planText) as Record<string, unknown>;
    const invalidPlan = addPngTextChunk(
      turnaround.bytes,
      REVIEW_SHEET_PLAN_KEYWORD,
      JSON.stringify({ ...parsed, kind: 'drawing' }),
    );
    const invalidAnalysis = analyzeReviewSheetPng(invalidPlan);
    assert.equal(invalidAnalysis.viewPlanStatus, 'invalid');
    assert.match(invalidAnalysis.viewPlanReasons.join(' '), /kind/);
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
    assert.equal(good.report.finish.multiview?.reviewSheet?.viewPlanStatus, 'verified');
    assert.equal(good.report.finish.multiview?.reviewSheet?.viewPlan?.kind, 'turnaround');
    assert.ok(
      good.report.checks.some((item) => item.id === 'deliverables.multiview-content' && item.status === 'pass'),
    );
    assert.ok(
      good.report.checks.some((item) => item.id === 'deliverables.multiview-viewplan' && item.status === 'pass'),
    );
    assert.equal(good.report.finish.multiview?.reviewSheet?.modelMatch?.status, 'matched');
    assert.ok(
      good.report.checks.some((item) => item.id === 'deliverables.multiview-render' && item.status === 'pass'),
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
    assert.ok(
      bad.report.checks.some((item) => item.id === 'deliverables.multiview-viewplan' && item.status === 'info'),
    );
    assert.equal(bad.report.summary.ok, true);

    await ctx.service.addSolidBlock('review-check', {
      code: 'extra = box(5, 5, 5) | move(0, 0, 30)',
      strict: true,
      label: 'extra review part',
    });
    const stale = await ctx.service.wishCheck('review-check', {
      category: 'general',
      finishStage: 'studio',
      multiviewPath: turnaround,
    });
    const stalePlan = stale.report.checks.find((item) => item.id === 'deliverables.multiview-viewplan');
    assert.equal(stalePlan?.status, 'warn');
    assert.match(stalePlan?.detail ?? '', /revision/);
    assert.equal(stale.report.finish.multiview?.reviewSheet?.viewPlanStatus, 'verified');
    assert.equal(stale.report.finish.multiview?.reviewSheet?.modelMatch?.status, 'skipped');
    assert.equal(
      stale.report.checks.find((item) => item.id === 'deliverables.multiview-render')?.status,
      'info',
    );
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('review sheet: a valid plan on modified pixels fails the model re-render match', async () => {
  const ctx = tempService();
  try {
    await ctx.service.addSolidBlock('review-tamper', { code: PARTS, strict: true, label: 'review parts' });
    const sheet = await ctx.service.exportBytes('review-tamper', 'png', {
      view: 'turnaround',
      size: 512,
      labels: true,
    });
    const plan = readReviewSheetPlan(sheet.bytes).plan;
    assert.ok(plan);
    const image = decodePng(sheet.bytes);
    const pixels = image.rgba.slice();
    pixels[0] = (pixels[0]! + 1) % 256;
    const tampered = stampReviewSheetPlan(
      encodePng({ width: image.width, height: image.height, rgba: pixels }, { alpha: true }),
      {
        kind: plan.kind,
        labelsRendered: plan.labelsRendered,
        transparent: plan.transparent,
        yawDeg: plan.yawDeg,
        documentId: plan.documentId,
        revision: plan.revision,
        unit: plan.unit,
      },
    ).bytes;
    const sheetPath = path.join(ctx.dir, 'tampered-turnaround.png');
    fs.writeFileSync(sheetPath, tampered);
    const report = await ctx.service.wishCheck('review-tamper', {
      category: 'general',
      finishStage: 'studio',
      multiviewPath: sheetPath,
    });
    assert.equal(report.report.finish.multiview?.reviewSheet?.status, 'structured');
    assert.equal(report.report.finish.multiview?.reviewSheet?.viewPlanStatus, 'verified');
    assert.equal(report.report.finish.multiview?.reviewSheet?.modelMatch?.status, 'mismatched');
    const check = report.report.checks.find((item) => item.id === 'deliverables.multiview-render');
    assert.equal(check?.status, 'warn');
    assert.match(check?.detail ?? '', /do not match a fresh Studio re-render/);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('review sheet: model match covers a SubD limit-preview sheet variant', async () => {
  const ctx = tempService();
  try {
    await ctx.service.createSubdivision('review-subd', {
      name: 'cage',
      scheme: 'catmull-clark',
      displayLevel: 1,
      vertices: [
        [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
        [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
      ],
      faces: [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]],
    });
    const sheetPath = path.join(ctx.dir, 'subd-turnaround.png');
    await ctx.service.exportToFile('review-subd', 'png', sheetPath, {
      view: 'turnaround',
      size: 512,
      labels: true,
      limitPreview: true,
    });
    const report = await ctx.service.wishCheck('review-subd', {
      category: 'general',
      finishStage: 'studio',
      multiviewPath: sheetPath,
    });
    assert.equal(report.report.finish.multiview?.reviewSheet?.viewPlanStatus, 'verified');
    assert.equal(report.report.finish.multiview?.reviewSheet?.modelMatch?.status, 'matched');
    const check = report.report.checks.find((item) => item.id === 'deliverables.multiview-render');
    assert.equal(check?.status, 'pass');
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});
