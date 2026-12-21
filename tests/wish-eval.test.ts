import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StudioService } from '../src/service/studio-service.js';
import {
  formatWishEvalSummary,
  parseWishCheckReport,
  parseWishEvalDataset,
  summarizeWishEval,
  WISH_EVAL_SCHEMA,
  type WishEvalDataset,
  type WishEvalManifest,
} from '../src/core/wish/eval.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const datasetPath = path.join(root, 'docs', 'wish-eval', 'wishes.v1.json');
const datasetV11Path = path.join(root, 'docs', 'wish-eval', 'wishes.v1.1.json');
const datasetV2Path = path.join(root, 'docs', 'wish-eval', 'wishes.v2.json');
const datasetV21Path = path.join(root, 'docs', 'wish-eval', 'wishes.v2.1.json');

test('The tracked Wish evaluation dataset is valid and covers every category', () => {
  const dataset = parseWishEvalDataset(JSON.parse(fs.readFileSync(datasetPath, 'utf8')));
  assert.equal(dataset.schema, WISH_EVAL_SCHEMA);
  assert.equal(dataset.version, '1');
  assert.equal(dataset.wishes.length, 14);
  assert.deepEqual([...new Set(dataset.wishes.map((item) => item.category))].sort(), ['general', 'landmark', 'mechanical', 'plush', 'vessel']);
  for (const wish of dataset.wishes) {
    assert.ok(wish.prompt.length > 8);
    assert.ok(wish.manualAcceptance.length > 0);
    assert.equal(wish.expected.unit, 'mm');
  }
});

test('Wish eval v1.1 adds the multi-view requirement without changing prompts', () => {
  const v1 = parseWishEvalDataset(JSON.parse(fs.readFileSync(datasetPath, 'utf8')));
  const v11 = parseWishEvalDataset(JSON.parse(fs.readFileSync(datasetV11Path, 'utf8')));
  assert.equal(v1.requirements.requireMultiviewEvidence, false);
  assert.equal(v11.version, '1.1');
  assert.equal(v11.requirements.requireMultiviewEvidence, true);
  assert.deepEqual(v11.wishes, v1.wishes);
});

test('Wish eval v2 marks unpinned gallery size anchors reference-only without changing prompts', () => {
  const v11 = parseWishEvalDataset(JSON.parse(fs.readFileSync(datasetV11Path, 'utf8')));
  const v2 = parseWishEvalDataset(JSON.parse(fs.readFileSync(datasetV2Path, 'utf8')));
  assert.equal(v2.version, '2');
  assert.equal(v2.requirements.requireMultiviewEvidence, true);
  assert.deepEqual(v2.wishes.map((wish) => wish.prompt), v11.wishes.map((wish) => wish.prompt));
  const referenceOnly = new Set(['G04-mochi-dino', 'P01-teddy-bear', 'P02-cream-bunny', 'V01-tidal-vessel']);
  for (const wish of v2.wishes) {
    assert.equal(wish.expected.maxDimensionRequired, !referenceOnly.has(wish.id), wish.id);
  }
  assert.equal(v2.wishes.filter((wish) => wish.expected.maxDimensionRequired === false).length, 4);
});

test('Wish eval v2.1 requires a stamped turnaround without changing prompts or anchors', () => {
  const v2 = parseWishEvalDataset(JSON.parse(fs.readFileSync(datasetV2Path, 'utf8')));
  const v21 = parseWishEvalDataset(JSON.parse(fs.readFileSync(datasetV21Path, 'utf8')));
  assert.equal(v21.version, '2.1');
  assert.equal(v2.requirements.requireTurnaroundEvidence, false);
  assert.equal(v21.requirements.requireMultiviewEvidence, true);
  assert.equal(v21.requirements.requireTurnaroundEvidence, true);
  assert.deepEqual(v21.wishes, v2.wishes);
});

test('Wish eval dataset validation rejects malformed and duplicate cases', () => {
  const raw = JSON.parse(fs.readFileSync(datasetPath, 'utf8')) as Record<string, any>;
  assert.throws(() => parseWishEvalDataset({ ...raw, schema: 'wrong' }), /schema/);
  const duplicate = structuredClone(raw);
  duplicate.wishes.push(structuredClone(duplicate.wishes[0]));
  assert.throws(() => parseWishEvalDataset(duplicate), /duplicate/);
  const badCategory = structuredClone(raw);
  badCategory.wishes[0].category = 'vehicle';
  assert.throws(() => parseWishEvalDataset(badCategory), /category/);
  const badTarget = structuredClone(raw);
  badTarget.wishes[0].expected.maxDimension = -1;
  assert.throws(() => parseWishEvalDataset(badTarget), /maxDimension/);
  const badAnchorFlag = structuredClone(raw);
  badAnchorFlag.wishes[0].expected.maxDimensionRequired = 'yes';
  assert.throws(() => parseWishEvalDataset(badAnchorFlag), /maxDimensionRequired/);
  const missingAnchorValue = structuredClone(raw);
  missingAnchorValue.wishes[0].expected.maxDimensionRequired = false;
  delete missingAnchorValue.wishes[0].expected.maxDimension;
  assert.throws(() => parseWishEvalDataset(missingAnchorValue), /requires maxDimension/);
  const badTurnaround = structuredClone(raw);
  badTurnaround.requirements.requireTurnaroundEvidence = 'yes';
  assert.throws(() => parseWishEvalDataset(badTurnaround), /requireTurnaroundEvidence/);
});

test('Wish eval aggregates a complete manifest set and reports missing cases', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tim3d-wish-eval-'));
  const service = new StudioService({ stateDir: path.join(dir, 'state'), exportDir: path.join(dir, 'exports') });
  try {
    await service.addSolidBlock('s', {
      code: 'box_part = box(20, 20, 20, z0=0)',
      strict: true,
      label: 'eval box',
    });
    const renderPath = path.join(dir, 'render.png');
    const multiviewPath = path.join(dir, 'multiview.png');
    const exportPath = path.join(dir, 'export.glb');
    fs.writeFileSync(renderPath, 'render');
    fs.writeFileSync(exportPath, 'export');
    await service.exportToFile('s', 'png', multiviewPath, { view: 'quad', size: 512, labels: true });
    const check = await service.wishCheck('s', {
      category: 'general',
      caseId: 'EV-1',
      prompt: 'Make a 20 mm box.',
      expectedUnit: 'mm',
      expectedMaxDimension: 20,
      tolerancePercent: 10,
      finishStage: 'studio',
      renderPath,
      multiviewPath,
      exportPath,
    });
    const dataset: WishEvalDataset = {
      schema: WISH_EVAL_SCHEMA,
      version: 'test',
      createdAt: '2026-12-21',
      requirements: {
        requireFinishStage: true,
        requireFinishNoteWhenExternal: true,
        requirePromptMatch: true,
        requireRenderEvidence: true,
        requireMultiviewEvidence: true,
        requireTurnaroundEvidence: false,
        requireExportEvidence: true,
        requireFreshEvidence: true,
      },
      wishes: [{
        id: 'EV-1',
        title: 'Eval box',
        category: 'general',
        prompt: 'Make a 20 mm box.',
        expected: { unit: 'mm', maxDimension: 20, tolerancePercent: 10, minVisibleSolids: 1, solidOnlyReady: true },
        manualAcceptance: ['The box is a box.'],
      }, {
        id: 'EV-2',
        title: 'Missing case',
        category: 'general',
        prompt: 'This case has no manifest.',
        expected: { unit: 'mm' },
        manualAcceptance: ['Manual review.'],
      }],
    };
    const manifests: WishEvalManifest[] = [{ report: check.report, path: 'EV-1.json' }];
    const summary = summarizeWishEval(dataset, manifests);
    assert.equal(summary.automatedPass, 1);
    assert.equal(summary.pass, 1);
    assert.equal(summary.missing, 1);
    assert.equal(summary.outcomes.find((item) => item.id === 'EV-1')?.status, 'pass');
    assert.equal(summary.outcomes.find((item) => item.id === 'EV-2')?.status, 'missing');
    assert.match(formatWishEvalSummary(summary), /automated pass 1\/2/);
    assert.match(formatWishEvalSummary(summary), /Automated gate only/);

    const referenceOnly = summarizeWishEval(
      {
        ...dataset,
        wishes: [{
          ...dataset.wishes[0]!,
          expected: {
            unit: 'mm',
            maxDimension: 30,
            tolerancePercent: 10,
            maxDimensionRequired: false,
            minVisibleSolids: 1,
            solidOnlyReady: true,
          },
        }],
      },
      manifests,
    );
    assert.equal(referenceOnly.fail, 0);
    assert.equal(referenceOnly.automatedPass, 1);
    assert.equal(referenceOnly.outcomes[0]?.dimensionAnchor, 'reference-only');
    assert.equal(referenceOnly.outcomes[0]?.status, 'pass');
    assert.match(formatWishEvalSummary(referenceOnly), /Reference-only size anchors.*EV-1/);

    const wrongPrompt = summarizeWishEval({ ...dataset, wishes: [{ ...dataset.wishes[0]!, prompt: 'A different prompt.' }] }, manifests);
    assert.equal(wrongPrompt.fail, 1);
    assert.match(wrongPrompt.outcomes[0]!.reasons.join(' '), /prompt/);

    const missingFiles = await service.wishCheck('s', {
      category: 'general',
      caseId: 'EV-1',
      prompt: 'Make a 20 mm box.',
      expectedUnit: 'mm',
      expectedMaxDimension: 20,
      tolerancePercent: 10,
      finishStage: 'studio',
      renderPath: path.join(dir, 'missing.png'),
      exportPath,
    });
    const blocked = summarizeWishEval({ ...dataset, wishes: [dataset.wishes[0]!] }, [{ report: missingFiles.report }]);
    assert.equal(blocked.fail, 1);
    assert.match(blocked.outcomes[0]!.reasons.join(' '), /WishCheck is blocked/);

    const noMultiview = await service.wishCheck('s', {
      category: 'general',
      caseId: 'EV-1',
      prompt: 'Make a 20 mm box.',
      expectedUnit: 'mm',
      expectedMaxDimension: 20,
      tolerancePercent: 10,
      finishStage: 'studio',
      renderPath,
      exportPath,
    });
    const multiviewMissing = summarizeWishEval({ ...dataset, wishes: [dataset.wishes[0]!] }, [{ report: noMultiview.report }]);
    assert.equal(multiviewMissing.fail, 1);
    assert.match(multiviewMissing.outcomes[0]!.reasons.join(' '), /multi-view evidence was not supplied/);

    const parsed = parseWishCheckReport(JSON.parse(JSON.stringify(check.report)));
    assert.equal(parsed.schema, 'tim3d.wishcheck/1');
    const legacy = JSON.parse(JSON.stringify(check.report));
    delete legacy.finish;
    assert.equal(parseWishCheckReport(legacy).finish.stage, 'unspecified');
    assert.throws(() => parseWishCheckReport({ schema: 'wrong' }), /schema/);
  } finally {
    service.dispose();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Wish eval v2.1 requires a verified F/R/B/L turnaround plan', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tim3d-wish-v21-'));
  const service = new StudioService({ stateDir: path.join(dir, 'state'), exportDir: path.join(dir, 'exports') });
  try {
    await service.addSolidBlock('s', {
      code: 'box_part = box(20, 20, 20, z0=0)',
      strict: true,
      label: 'eval box',
    });
    const renderPath = path.join(dir, 'render.png');
    const exportPath = path.join(dir, 'export.glb');
    const turnaroundPath = path.join(dir, 'turnaround.png');
    const quadPath = path.join(dir, 'quad.png');
    fs.writeFileSync(renderPath, 'render');
    fs.writeFileSync(exportPath, 'export');
    await service.exportToFile('s', 'png', turnaroundPath, { view: 'turnaround', size: 512, labels: true });
    await service.exportToFile('s', 'png', quadPath, { view: 'quad', size: 512, labels: true });

    const check = (multiviewPath: string) => service.wishCheck('s', {
      category: 'general',
      caseId: 'EV-T',
      prompt: 'Make a 20 mm box.',
      expectedUnit: 'mm',
      finishStage: 'studio',
      renderPath,
      multiviewPath,
      exportPath,
    });
    const turnaround = await check(turnaroundPath);
    assert.equal(turnaround.report.finish.multiview?.reviewSheet?.viewPlanStatus, 'verified');
    assert.equal(turnaround.report.finish.multiview?.reviewSheet?.viewPlan?.kind, 'turnaround');
    assert.match(turnaround.text, /Verified turnaround view plan/);

    const dataset: WishEvalDataset = {
      schema: WISH_EVAL_SCHEMA,
      version: '2.1-test',
      createdAt: '2026-12-21',
      requirements: {
        requireFinishStage: true,
        requireFinishNoteWhenExternal: true,
        requirePromptMatch: true,
        requireRenderEvidence: true,
        requireMultiviewEvidence: true,
        requireTurnaroundEvidence: true,
        requireExportEvidence: true,
        requireFreshEvidence: true,
      },
      wishes: [{
        id: 'EV-T',
        title: 'Eval turnaround',
        category: 'general',
        prompt: 'Make a 20 mm box.',
        expected: { unit: 'mm' },
        manualAcceptance: ['The box is a box.'],
      }],
    };
    const passed = summarizeWishEval(dataset, [{ report: turnaround.report, path: 'EV-T.json' }]);
    assert.equal(passed.automatedPass, 1);
    assert.equal(passed.outcomes[0]?.status, 'pass');
    assert.match(formatWishEvalSummary(passed), /Required multi-view evidence: verified labeled F\/R\/B\/L turnaround plan/);

    const quad = await check(quadPath);
    assert.equal(quad.report.finish.multiview?.reviewSheet?.viewPlan?.kind, 'quad');
    const failed = summarizeWishEval(dataset, [{ report: quad.report, path: 'EV-T.json' }]);
    assert.equal(failed.fail, 1);
    assert.match(failed.outcomes[0]!.reasons.join(' '), /view plan is quad, expected turnaround/);

    const singlePath = path.join(dir, 'single.png');
    await service.exportToFile('s', 'png', singlePath, { view: 'front', size: 512, labels: true });
    const single = await check(singlePath);
    assert.equal(single.report.finish.multiview?.reviewSheet?.viewPlanStatus, 'missing');
    const unstamped = summarizeWishEval(dataset, [{ report: single.report, path: 'EV-T.json' }]);
    assert.equal(unstamped.fail, 1);
    assert.match(unstamped.outcomes[0]!.reasons.join(' '), /no verified turnaround view plan/);
  } finally {
    service.dispose();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
