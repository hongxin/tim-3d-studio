import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createDocument, type SceneDocument } from '../src/core/document.js';
import { evaluateDesignReport } from '../src/core/intent/engine.js';
import { StudioService } from '../src/service/studio-service.js';
import type { DesignFeature, DesignIntent } from '../src/shared/intent-types.js';

function tempService(): { service: StudioService; dir: string; stateDir: string; exportDir: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tim3d-intent-'));
  const stateDir = path.join(dir, 'state');
  const exportDir = path.join(dir, 'exports');
  return { service: new StudioService({ stateDir, exportDir }), dir, stateDir, exportDir };
}

const PATCH_GRID = [
  [[0, -30, 12], [0, -10, 8], [0, 10, 8], [0, 30, 12]],
  [[10, -30, 12], [10, -10, 8], [10, 10, 8], [10, 30, 12]],
  [[20, -30, 12], [20, -10, 8], [20, 10, 8], [20, 30, 12]],
  [[30, -30, 12], [30, -10, 8], [30, 10, 8], [30, 30, 12]],
];

test('design features and intents persist, revisions require an approval note, and references are protected', async () => {
  const ctx = tempService();
  try {
    await ctx.service.createFreeform('s1', { name: 'test_patch', kind: 'grid', grid: PATCH_GRID });
    const feature = ctx.service.defineDesignFeature('s1', {
      name: 'patch_center',
      surface: 'test_patch',
      axis: 'u',
      at: 0.5,
      from: 0.2,
      to: 0.8,
      description: 'longitudinal center line of the patch',
    }).feature;
    assert.match(feature.id, /^feat_/);

    const minIntent = ctx.service.addDesignIntent('s1', {
      title: 'Keep the patch smooth',
      statement: 'The sampled minimum principal radius stays non-negative.',
      kind: 'hard',
      probe: { kind: 'surface-min-radius', surface: 'test_patch' },
      requirement: { metric: 'minRadius', atLeast: 0 },
      rationale: 'Baseline probe test.',
    }).intent;
    const profileIntent = ctx.service.addDesignIntent('s1', {
      title: 'Keep the center profile valid',
      kind: 'soft',
      probe: { kind: 'feature-profile', feature: 'patch_center', coordinate: 'z', samples: 64 },
      requirement: { metric: 'max', atLeast: -1000 },
    }).intent;
    assert.match(minIntent.id, /^dint_/);
    assert.equal(ctx.service.getSession('s1').doc.intents.length, 2);
    assert.equal(ctx.service.getSession('s1').doc.version, 3);
    const snapshot = await ctx.service.getSnapshot('s1');
    assert.equal(snapshot.design.features.length, 1);
    assert.equal(snapshot.design.intents.length, 2);
    assert.equal(snapshot.design.report.active, 2);
    await assert.rejects(
      () => ctx.service.deleteFreeform('s1', 'test_patch', 'agent'),
      /referenced by 1 design feature/,
    );

    assert.throws(
      () => ctx.service.reviseDesignIntent('s1', { id: profileIntent.id, requirement: { metric: 'max', atLeast: 0 }, note: '   ' }, 'agent'),
      /non-empty note/,
    );
    const revised = ctx.service.reviseDesignIntent('s1', {
      id: profileIntent.id,
      requirement: { metric: 'max', atLeast: 0 },
      rationale: 'The patch is expected to sit above its datum.',
      note: 'User approved the datum change.',
    }, 'agent').intent;
    assert.equal(revised.requirement.atLeast, 0);
    assert.equal(revised.approval?.note, 'User approved the datum change.');
    assert.match(ctx.service.getSession('s1').doc.history.at(-1)!.label, /approved: User approved the datum change/);

    // Reopen: the ledger is document source, not memory of this service.
    ctx.service.dispose();
    const reopened = new StudioService({ stateDir: ctx.stateDir, exportDir: ctx.exportDir });
    try {
      const session = reopened.getSession('s1');
      assert.equal(session.doc.features.length, 1);
      assert.equal(session.doc.intents.length, 2);
      assert.equal(session.doc.features[0]!.name, 'patch_center');
      assert.equal(session.doc.intents.find((intent) => intent.id === profileIntent.id)!.approval?.note, 'User approved the datum change.');

      assert.throws(
        () => reopened.removeDesignFeature('s1', 'patch_center', 'agent'),
        /active design intent/,
      );
      const retired = reopened.retireDesignIntent('s1', profileIntent.id, 'Feature no longer part of the active contract.', 'agent').intent;
      assert.equal(retired.status, 'retired');
      reopened.removeDesignFeature('s1', 'patch_center', 'agent');
      assert.equal(reopened.getSession('s1').doc.features.length, 0);
      assert.equal(reopened.designReport('s1').active, 1);
    } finally {
      reopened.dispose();
    }
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('centerDrop is an exact V-line metric and cannot be requested for a U-line feature', () => {
  const doc = createDocument('intent-center-drop', 'Center drop probe', 'mm');
  const now = new Date().toISOString();
  const controlPoints: [number, number, number][][] = [];
  const weights: number[][] = [];
  const zByV = [10, 0, 0, 10];
  for (let i = 0; i < 4; i++) {
    const row: [number, number, number][] = [];
    const rowWeights: number[] = [];
    for (let j = 0; j < 4; j++) {
      row.push([i * 10, (j - 1.5) * 10, zByV[j]!]);
      rowWeights.push(1);
    }
    controlPoints.push(row);
    weights.push(rowWeights);
  }
  doc.surfaces.push({
    id: 'srf_valley',
    name: 'valley',
    kind: 'nurbs',
    surface: {
      degreeU: 3,
      degreeV: 3,
      knotsU: [0, 0, 0, 0, 1, 1, 1, 1],
      knotsV: [0, 0, 0, 0, 1, 1, 1, 1],
      controlPoints,
      weights,
    },
    material: { color: '#CCCCCC', metallic: 0, roughness: 0.5, opacity: 1 },
    visible: true,
    generator: 'grid',
    createdAt: now,
    updatedAt: now,
  });
  const feature: DesignFeature = {
    id: 'feat_valley_section',
    name: 'valley_section',
    kind: 'surface-isoline',
    surfaceId: 'srf_valley',
    axis: 'v',
    at: 0.5,
    from: 0,
    to: 1,
    createdAt: now,
    updatedAt: now,
  };
  doc.features.push(feature);
  const intent: DesignIntent = {
    id: 'dint_center_drop',
    title: 'Detect the widthwise valley',
    kind: 'soft',
    status: 'active',
    probe: { kind: 'feature-profile', featureId: feature.id, coordinate: 'z', samples: 101 },
    requirement: { metric: 'centerDrop', atMost: 100 },
    createdAt: now,
    updatedAt: now,
  };
  doc.intents.push(intent);
  const report = evaluateDesignReport(doc);
  assert.equal(report.evaluations.length, 1);
  assert.equal(report.evaluations[0]!.evaluation, 'pass');
  // z at v=1/2 is 2.5; both flank maxima are 10.
  assert.ok(Math.abs((report.evaluations[0]!.value ?? 0) - 7.5) < 1e-6);

  const broken = structuredClone(doc) as SceneDocument;
  broken.features[0] = { ...broken.features[0]!, axis: 'u' };
  broken.intents[0] = { ...broken.intents[0]!, requirement: { metric: 'centerDrop', atMost: 100 } };
  const brokenReport = evaluateDesignReport(broken);
  assert.equal(brokenReport.evaluations[0]!.evaluation, 'error');
  assert.match(brokenReport.evaluations[0]!.message ?? '', /not available/);
});

test('a soft intent still blocks its target edit, while a title-only edit is allowed', async () => {
  const ctx = tempService();
  try {
    await ctx.service.createFreeform('soft', { name: 'soft_patch', kind: 'grid', grid: PATCH_GRID });
    ctx.service.defineDesignFeature('soft', {
      name: 'soft_center',
      surface: 'soft_patch',
      axis: 'u',
      at: 0.5,
      from: 0.2,
      to: 0.8,
    }, 'agent');
    const soft = ctx.service.addDesignIntent('soft', {
      title: 'A soft preference currently unmet',
      kind: 'soft',
      probe: { kind: 'feature-profile', feature: 'soft_center', coordinate: 'z' },
      requirement: { metric: 'rise', atMost: -1 },
    }, 'agent').intent;
    assert.equal(ctx.service.designReport('soft').failedSoft, 1);
    const softSnapshot = await ctx.service.getSnapshot('soft');
    assert.match(softSnapshot.warnings.join('\n'), /Design intents: 1 active intent currently violated/);

    const revision = ctx.service.getSession('soft').doc.revision;
    await assert.rejects(
      () => ctx.service.editFreeform('soft', {
        name: 'soft_patch',
        actor: 'agent',
        ops: [{ op: 'set_point', i: 1, j: 1, point: [10, -10, 9] }],
      }),
      (error: Error) => {
        assert.match(error.message, /Design-intent preflight blocked this change/);
        assert.match(error.message, new RegExp(soft.id));
        assert.match(error.message, /\(soft\)/);
        return true;
      },
    );
    assert.equal(ctx.service.getSession('soft').doc.revision, revision);

    ctx.service.setTitle('soft', 'Title-only edit remains available', 'agent');
    assert.equal(ctx.service.getSession('soft').doc.title, 'Title-only edit remains available');
    assert.equal(ctx.service.designReport('soft').failedSoft, 1);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});
