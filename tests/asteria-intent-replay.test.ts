import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createDocument, type SceneDocument } from '../src/core/document.js';
import { stableHash } from '../src/core/math.js';
import { StudioService } from '../src/service/studio-service.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

interface ReplayFixture {
  document: SceneDocument;
  a4Ops: Array<{ op: 'set_point'; i: number; j: number; point: [number, number, number] }>;
  a5Ops: Array<{ op: 'set_point'; i: number; j: number; point: [number, number, number] }>;
  notes: { a4: string; a5: string; approveFront: string; approveTail: string };
}

function loadFixture(service: StudioService, stateDir: string, sessionId: string): ReplayFixture {
  const fixture = JSON.parse(fs.readFileSync(path.join(root, 'tests/fixtures/asteria60-intent-replay.json'), 'utf8')) as ReplayFixture;
  fs.mkdirSync(stateDir, { recursive: true });
  const file = path.join(stateDir, `${sessionId}-${stableHash(sessionId)}.json`);
  fs.writeFileSync(file, JSON.stringify({ ...fixture.document, sessionId }));
  service.getSession(sessionId);
  return fixture;
}

test('Asteria 60 revision replay: radius/center-drop gates block A4 and protected arch-lip gates block A5 until explicitly revised', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tim3d-asteria-intent-'));
  const stateDir = path.join(dir, 'state');
  const exportDir = path.join(dir, 'exports');
  const sessionId = 'asteria-intent-replay';
  const service = new StudioService({ stateDir, exportDir });
  try {
    const fixture = loadFixture(service, stateDir, sessionId);
    const start = service.getSession(sessionId).doc;
    assert.equal(start.version, 3);
    assert.equal(start.features.length, 6);
    assert.equal(start.intents.length, 7);
    assert.equal(start.revision, 0);
    const initial = service.designReport(sessionId);
    assert.equal(initial.active, 7);
    assert.equal(initial.failedHard, 2, 'the new transverse center-drop intents expose the current round-3 section');
    assert.equal(initial.failedSoft, 2, 'the newly authored U-arch intents expose the current round-3 shape');
    const body = start.surfaces[0]!;
    const originalPoints = JSON.stringify(body.surface.controlPoints);

    // A4: lower the fender peaks and rebuild the centerline, but keep the
    // approved wheel-arch lip. The min-radius intent must catch it before
    // anything becomes live.
    await assert.rejects(
      () => service.editFreeform(sessionId, { name: 'asteria_body_v2', ops: fixture.a4Ops as any, actor: 'agent' }),
      (error: Error) => {
        assert.match(error.message, /Design-intent preflight blocked this change/);
        assert.match(error.message, /Protect sampled minimum principal radius/);
        assert.match(error.message, /Limit hood transverse center drop/);
        assert.match(error.message, /candidate 0\.115/);
        assert.doesNotMatch(error.message, /Protect front wheel-arch lip height/);
        return true;
      },
    );
    const afterA4Reject = service.getSession(sessionId).doc;
    assert.equal(afterA4Reject.revision, 0);
    assert.equal(JSON.stringify(afterA4Reject.surfaces[0]!.surface.controlPoints), originalPoints);

    // A5: lower the arches too. Radius and both U-arch probes now pass, but
    // the two approved arch-lip boundaries cannot be changed by geometry.
    await assert.rejects(
      () => service.editFreeform(sessionId, { name: 'asteria_body_v2', ops: fixture.a5Ops as any, actor: 'agent' }),
      (error: Error) => {
        assert.match(error.message, /Design-intent preflight blocked this change/);
        assert.match(error.message, /Protect front wheel-arch lip height/);
        assert.match(error.message, /Protect rear wheel-arch lip height/);
        assert.doesNotMatch(error.message, /Protect sampled minimum principal radius/);
        return true;
      },
    );
    assert.equal(service.getSession(sessionId).doc.revision, 0);
    assert.equal(JSON.stringify(service.getSession(sessionId).doc.surfaces[0]!.surface.controlPoints), originalPoints);

    // The trade is now explicit: two audited intent revisions precede the
    // geometry that uses them. No control-point operation touches an intent.
    assert.throws(
      () => service.reviseDesignIntent(sessionId, { id: 'dint_front_arch_lip', requirement: { metric: 'max', atLeast: 86.5 }, note: '' }, 'agent'),
      /non-empty note/,
    );
    service.reviseDesignIntent(sessionId, {
      id: 'dint_front_arch_lip',
      requirement: { metric: 'max', atLeast: 86.5 },
      note: fixture.notes.approveFront,
    }, 'agent');
    service.reviseDesignIntent(sessionId, {
      id: 'dint_tail_arch_lip',
      requirement: { metric: 'max', atLeast: 89.5 },
      note: fixture.notes.approveTail,
    }, 'agent');

    await service.editFreeform(sessionId, { name: 'asteria_body_v2', ops: fixture.a5Ops as any, actor: 'agent' });
    const finalDoc = service.getSession(sessionId).doc;
    assert.equal(finalDoc.revision, 3);
    assert.equal(finalDoc.history.filter((entry) => entry.action === 'design.intent').length, 2);
    assert.equal(finalDoc.history.at(-1)!.action, 'nurbs.edit');
    assert.equal(finalDoc.intents.find((intent) => intent.id === 'dint_front_arch_lip')!.approval?.note, fixture.notes.approveFront);

    const finalReport = service.designReport(sessionId);
    assert.equal(finalReport.active, 7);
    assert.equal(finalReport.passed, 7);
    assert.equal(finalReport.failedHard, 0);
    assert.equal(finalReport.failedSoft, 0);
    const minRadius = finalReport.evaluations.find((entry) => entry.intentId === 'dint_min_radius')!;
    assert.ok((minRadius.value ?? 0) > 0.97, 'A5 restores the sampled radius above the protected threshold');
    const frontLip = finalReport.evaluations.find((entry) => entry.intentId === 'dint_front_arch_lip')!;
    assert.ok((frontLip.value ?? 0) >= 86.5);
    assert.ok((frontLip.value ?? 0) < 89.5, 'the approved lower threshold records a real trade, not a no-op');
    const tailLip = finalReport.evaluations.find((entry) => entry.intentId === 'dint_tail_arch_lip')!;
    assert.ok((tailLip.value ?? 0) >= 89.5);
    assert.ok((tailLip.value ?? 0) < 92.5);

    // Meta edits are not blocked by the ledger: no target surface changed.
    service.setTitle(sessionId, 'Asteria 60 — intent replay, retitled', 'agent');
    assert.equal(service.getSession(sessionId).doc.title, 'Asteria 60 — intent replay, retitled');
  } finally {
    service.dispose();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('version-2 documents without a design layer migrate to version 3 with empty features and intents', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tim3d-intent-migrate-'));
  try {
    const stateDir = path.join(dir, 'state');
    fs.mkdirSync(stateDir, { recursive: true });
    const legacy = createDocument('legacy-intent', 'Legacy document', 'mm');
    const raw: Record<string, unknown> = { ...legacy, version: 2 };
    delete raw.features;
    delete raw.intents;
    const file = path.join(stateDir, `legacy-intent-${stableHash('legacy-intent')}.json`);
    fs.writeFileSync(file, JSON.stringify(raw));
    const service = new StudioService({ stateDir, exportDir: path.join(dir, 'exports') });
    try {
      const session = service.getSession('legacy-intent');
      assert.equal(session.doc.version, 3);
      assert.deepEqual(session.doc.features, []);
      assert.deepEqual(session.doc.intents, []);
    } finally {
      service.dispose();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
