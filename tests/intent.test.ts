import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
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
      assert.throws(
        () => reopened.reviseDesignIntent('s1', {
          id: profileIntent.id,
          status: 'active',
          note: 'Reactivate after feature removal.',
        }, 'agent'),
        (error: Error & { code?: string }) => {
          assert.equal(error.code, 'design_reference_blocked');
          assert.match(error.message, /target feature .* no longer exists/);
          return true;
        },
      );
      assert.throws(
        () => reopened.reviseDesignIntent('s1', {
          id: profileIntent.id,
          requirement: { metric: 'max', atLeast: 1 },
          note: 'Change a retired intent requirement.',
        }, 'agent'),
        /target feature .* no longer exists/,
      );
      assert.equal(
        reopened.getSession('s1').doc.intents.find((intent) => intent.id === profileIntent.id)!.status,
        'retired',
      );
      reopened.setTitle('s1', 'Title after feature removal', 'agent');
      assert.equal(reopened.getSession('s1').doc.title, 'Title after feature removal');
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

test('minRadius intents fail closed on a collapsed surface but still treat planar patches as flat', async () => {
  const ctx = tempService();
  try {
    await ctx.service.createFreeform('collapse', { name: 'curved_patch', kind: 'grid', grid: PATCH_GRID });
    const curvedIntent = ctx.service.addDesignIntent('collapse', {
      title: 'Keep a finite minimum radius',
      kind: 'hard',
      probe: { kind: 'surface-min-radius', surface: 'curved_patch' },
      requirement: { metric: 'minRadius', atLeast: 50 },
    }, 'agent').intent;
    assert.equal(ctx.service.designReport('collapse').evaluations[0]!.evaluation, 'pass');

    const revision = ctx.service.getSession('collapse').doc.revision;
    const collapseOps: Array<{ op: 'set_point'; i: number; j: number; point: [number, number, number] }> = [];
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) collapseOps.push({ op: 'set_point', i, j, point: [i * 5 + j, 0, 0] });
    }
    await assert.rejects(
      () => ctx.service.editFreeform('collapse', { name: 'curved_patch', actor: 'agent', ops: collapseOps }),
      (error: Error & { code?: string }) => {
        assert.equal(error.code, 'design_intent_blocked');
        assert.match(error.message, /collapsed or has no non-degenerate curvature samples/);
        return true;
      },
    );
    assert.equal(ctx.service.getSession('collapse').doc.revision, revision);
    assert.equal(ctx.service.getSession('collapse').doc.surfaces[0]!.surface.controlPoints[0]![0]![2], 12);

    const flatGrid = PATCH_GRID.map((row) =>
      row.map(([x, y]) => [x, y, 12] as [number, number, number]),
    );
    await ctx.service.createFreeform('collapse', { name: 'flat_patch', kind: 'grid', grid: flatGrid });
    const flatIntent = ctx.service.addDesignIntent('collapse', {
      title: 'A planar patch has infinite minimum radius',
      kind: 'hard',
      probe: { kind: 'surface-min-radius', surface: 'flat_patch' },
      requirement: { metric: 'minRadius', atLeast: 1 },
    }, 'agent').intent;
    const flat = ctx.service.designReport('collapse').evaluations.find((entry) => entry.intentId === flatIntent.id);
    assert.equal(flat?.evaluation, 'pass');
    assert.equal(flat?.value, null);
    assert.equal(
      ctx.service.designReport('collapse').evaluations.find((entry) => entry.intentId === curvedIntent.id)!.evaluation,
      'pass',
    );
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('transient control edits commit through the gate and cannot interleave with live transactions', async () => {
  const ctx = tempService();
  try {
    await ctx.service.createFreeform('transient', { name: 'transient_patch', kind: 'grid', grid: PATCH_GRID });
    const surfaceId = ctx.service.getSession('transient').doc.surfaces[0]!.id;
    ctx.service.addDesignIntent('transient', {
      title: 'Preserve the minimum radius',
      kind: 'hard',
      probe: { kind: 'surface-min-radius', surface: 'transient_patch' },
      requirement: { metric: 'minRadius', atLeast: 50 },
    }, 'agent');
    const before = ctx.service.getSession('transient').doc.revision;

    const preview = await ctx.service.handleAction('transient', {
      action: 'setPoint',
      surfaceId,
      i: 1,
      j: 1,
      point: [10, -10, 8.1],
      mode: 'transient',
    });
    assert.equal(preview.ok, true);
    assert.notEqual(ctx.service.getSession('transient').transientBase, null);
    assert.throws(
      () => ctx.service.setTitle('transient', 'Must wait for the transient edit'),
      /transient control-point edit is in progress/,
    );
    assert.throws(
      () => ctx.service.undo('transient'),
      /transient control-point edit is in progress/,
    );

    const committed = await ctx.service.handleAction('transient', {
      action: 'setPoint',
      surfaceId,
      i: 1,
      j: 1,
      point: [10, -10, 8.05],
      mode: 'commit',
    });
    assert.equal(committed.ok, true);
    const afterValid = ctx.service.getSession('transient').doc;
    assert.equal(afterValid.revision, before + 1);
    assert.equal(ctx.service.getSession('transient').transientBase, null);
    assert.equal(afterValid.surfaces[0]!.surface.controlPoints[1]![1]![2], 8.05);
    assert.equal(afterValid.history.at(-1)!.action, 'nurbs.move_point');

    const base = ctx.service.getSession('transient').doc.revision;
    const badPreview = await ctx.service.handleAction('transient', {
      action: 'setPoint',
      surfaceId,
      i: 1,
      j: 1,
      point: [10, -10, 100],
      mode: 'transient',
    });
    assert.equal(badPreview.ok, true);
    const badCommit = await ctx.service.handleAction('transient', {
      action: 'setPoint',
      surfaceId,
      i: 1,
      j: 1,
      point: [10, -10, 100],
      mode: 'commit',
    });
    assert.equal(badCommit.ok, false);
    assert.match(badCommit.error ?? '', /Design-intent preflight blocked this change/);
    const afterRejected = ctx.service.getSession('transient').doc;
    assert.equal(afterRejected.revision, base);
    assert.equal(ctx.service.getSession('transient').transientBase, null);
    assert.equal(afterRejected.surfaces[0]!.surface.controlPoints[1]![1]![2], 8.05);
    ctx.service.setTitle('transient', 'Recovered after rejected preview', 'agent');
    assert.equal(ctx.service.getSession('transient').doc.title, 'Recovered after rejected preview');
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('control-edit mode and setWeight index validation reject malformed requests without state changes', async () => {
  const ctx = tempService();
  try {
    await ctx.service.createFreeform('validation', { name: 'validation_patch', kind: 'grid', grid: PATCH_GRID });
    const surfaceId = ctx.service.getSession('validation').doc.surfaces[0]!.id;
    const revision = ctx.service.getSession('validation').doc.revision;
    const invalidMode = await ctx.service.handleAction('validation', {
      action: 'setPoint',
      surfaceId,
      i: 1,
      j: 1,
      point: [10, -10, 8.1],
      mode: 'preview' as 'single',
    });
    assert.equal(invalidMode.ok, false);
    assert.match(invalidMode.error ?? '', /mode must be/);
    const invalidWeight = await ctx.service.handleAction('validation', {
      action: 'setWeight',
      surfaceId,
      i: 1.5,
      j: 1,
      weight: 1.2,
      mode: 'single',
    });
    assert.equal(invalidWeight.ok, false);
    assert.match(invalidWeight.error ?? '', /Control point index is out of range/);
    assert.equal(ctx.service.getSession('validation').doc.revision, revision);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('feature-profile preflight stays fast on a dense net with many intents', () => {
  const doc = createDocument('profile-scale', 'Profile scale', 'mm');
  const now = new Date().toISOString();
  const count = 120;
  const controlPoints: [number, number, number][][] = [];
  const weights: number[][] = [];
  for (let i = 0; i < count; i++) {
    const row: [number, number, number][] = [];
    const rowWeights: number[] = [];
    for (let j = 0; j < count; j++) {
      const u = i / (count - 1);
      const v = j / (count - 1);
      row.push([i, j, Math.sin(Math.PI * u) * Math.sin(Math.PI * v) * 10 + Math.sin(Math.PI * v) * 2]);
      rowWeights.push(1);
    }
    controlPoints.push(row);
    weights.push(rowWeights);
  }
  const knots = [0, 0, ...Array.from({ length: count - 2 }, (_, index) => (index + 1) / (count - 1)), 1, 1];
  doc.surfaces.push({
    id: 'srf_profile_scale',
    name: 'profile_scale',
    kind: 'nurbs',
    surface: { degreeU: 1, degreeV: 1, knotsU: knots, knotsV: knots, controlPoints, weights },
    material: { color: '#CCCCCC', metallic: 0, roughness: 0.5, opacity: 1 },
    visible: true,
    generator: 'grid',
    createdAt: now,
    updatedAt: now,
  });
  for (let index = 0; index < 10; index++) {
    const featureId = `feat_profile_${index}`;
    doc.features.push({
      id: featureId,
      name: `profile_${index}`,
      kind: 'surface-isoline',
      surfaceId: 'srf_profile_scale',
      axis: 'u',
      at: 0.2 + index * 0.06,
      from: 0,
      to: 1,
      createdAt: now,
      updatedAt: now,
    });
    doc.intents.push({
      id: `dint_profile_${index}`,
      title: `Profile ${index}`,
      kind: 'soft',
      status: 'active',
      probe: { kind: 'feature-profile', featureId, coordinate: 'z', samples: 401 },
      requirement: { metric: 'max', atLeast: 0 },
      createdAt: now,
      updatedAt: now,
    });
  }
  const started = performance.now();
  const report = evaluateDesignReport(doc);
  const elapsed = performance.now() - started;
  assert.equal(report.active, 10);
  assert.equal(report.passed, 10);
  assert.ok(elapsed < 2000, `feature-profile evaluation took ${elapsed.toFixed(1)} ms (expected < 2000 ms)`);
});
