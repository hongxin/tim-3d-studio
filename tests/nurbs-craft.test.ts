import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { analyzeNurbsCraft, type NurbsCraftSurfaceInput } from '../src/core/nurbs/craft.js';
import { revolveSurface } from '../src/core/nurbs/constructors.js';
import type { NurbsSurface } from '../src/core/nurbs/surface.js';
import type { Vec3 } from '../src/core/math.js';
import { StudioService } from '../src/service/studio-service.js';

function extrusion(profile: Array<[number, number]>, zShift = 0): NurbsSurface {
  const degreeV = profile.length - 1;
  const row = (x: number): Vec3[] => profile.map(([y, z]) => [x, y, z + zShift] as Vec3);
  return {
    degreeU: 1,
    degreeV,
    knotsU: [0, 0, 1, 1],
    knotsV: [...Array(degreeV + 1).fill(0), ...Array(degreeV + 1).fill(1)],
    controlPoints: [row(0), row(1)],
    weights: [Array(profile.length).fill(1), Array(profile.length).fill(1)],
  };
}

function input(name: string, surface: NurbsSurface): NurbsCraftSurfaceInput {
  return { id: `srf_${name}`, name, visible: true, surface };
}

function seamRelation(
  result: ReturnType<typeof analyzeNurbsCraft>,
  a: [string, string],
  b: [string, string],
) {
  return result.seamGraph.relations.find((relation) =>
    (relation.a.surface === a[0] && relation.a.edge === a[1] && relation.b.surface === b[0] && relation.b.edge === b[1]) ||
    (relation.b.surface === a[0] && relation.b.edge === a[1] && relation.a.surface === b[0] && relation.a.edge === b[1]),
  );
}

test('NURBS craft facts report spans, rational weights, and closed/collapsed boundaries', () => {
  const cone = revolveSurface([[0, 0], [50, 20], [50, 60]], { angleDeg: 360 });
  const analysis = analyzeNurbsCraft([input('cone', cone)]);
  const facts = analysis.facts[0]!;
  assert.equal(facts.degree.u, 2);
  assert.equal(facts.degree.v, 2);
  assert.equal(facts.spans.u, 1);
  assert.equal(facts.spans.v, 4); // full-circle rational revolve has four quadratic arcs
  assert.equal(facts.rational, true);
  assert.ok(facts.weights.ratio > 1);
  assert.equal(facts.closed.v, true);
  assert.equal(facts.closed.u, false);
  const statuses = Object.fromEntries(facts.boundaries.map((boundary) => [boundary.edge, boundary.status]));
  assert.equal(statuses.u0, 'collapsed');
  assert.equal(statuses.u1, 'open');
  assert.equal(statuses.v0, 'closed');
  assert.equal(statuses.v1, 'closed');
  assert.equal(analysis.seamGraph.openBoundaryCount, 1);
  assert.equal(analysis.seamGraph.closedBoundaryCount, 2);
  assert.equal(analysis.seamGraph.collapsedBoundaryCount, 1);
  assert.equal(analysis.seamGraph.relations.length, 0);
  assert.equal(analysis.seamGraph.boundarySamples, 65);
  assert.equal(analysis.seamGraph.coarseSamples, 33);
  assert.equal(analysis.seamGraph.searchSamples, 129);
  assert.ok(analysis.seamGraph.maxBoundarySampleSpacing > 0);
  assert.equal(typeof analysis.seamGraph.samplingAdequate, 'boolean');
});

test('analytic seam metrics recover G0, G1 and G2 on a shared boundary', () => {
  const left = extrusion([[-1, 0], [0, 0]]);
  const curved = extrusion([[0, 0], [0.5, 0], [1, 1]]);
  const result = analyzeNurbsCraft([input('left', left), input('curved', curved)], {
    tolerance: 1e-6,
    g1ToleranceDeg: 0.5,
    boundarySamples: 9,
    coarseSamples: 7,
    searchSamples: 33,
  });
  const relation = seamRelation(result, ['left', 'v1'], ['curved', 'v0']);
  assert.ok(relation, 'shared planar/curved seam relation should exist');
  assert.equal(relation.withinTolerance, true);
  assert.ok(relation.gap.max < 1e-9);
  assert.ok(relation.g1, 'G1 should be available');
  assert.equal(relation.g1!.withinG1, true);
  assert.ok(relation.g1!.maxTangentPlaneAngleDeg < 1e-6);
  assert.ok(relation.g1!.maxOrientedNormalAngleDeg < 1e-6);
  assert.ok(relation.g2, 'G2 should be available for G0/G1-continuous seam');
  assert.ok(Math.abs(relation.g2!.maxAbsNormalCurvatureMismatch - 2) < 1e-5);
  assert.equal(relation.g2!.correspondences, 18);
  assert.ok(result.suggestions.some((suggestion) => /G2 directional normal-curvature mismatch/.test(suggestion)));
});

test('G1 break is reported separately from G0 and suppresses G2 comparison', () => {
  const left = extrusion([[-1, 0], [0, 0]]);
  const sloped = extrusion([[0, 0], [1, 1]]);
  const result = analyzeNurbsCraft([input('left', left), input('sloped', sloped)], {
    tolerance: 1e-6,
    g1ToleranceDeg: 0.5,
    boundarySamples: 9,
    coarseSamples: 7,
    searchSamples: 33,
  });
  const relation = seamRelation(result, ['left', 'v1'], ['sloped', 'v0']);
  assert.ok(relation);
  assert.equal(relation.withinTolerance, true);
  assert.ok(relation.gap.max < 1e-9);
  assert.ok(relation.g1);
  assert.ok(Math.abs(relation.g1!.maxTangentPlaneAngleDeg - 45) < 1e-5);
  assert.ok(Math.abs(relation.g1!.maxOrientedNormalAngleDeg - 45) < 1e-5);
  assert.equal(relation.g1!.withinG1, false);
  assert.equal(relation.g2, null);
  assert.ok(result.suggestions.some((suggestion) => /G1 tangent-plane mismatch/.test(suggestion)));
});

test('G0 tolerance separates shifted seams and inverse orientation is explicit', () => {
  const left = extrusion([[-1, 0], [0, 0]]);
  const shifted = extrusion([[0, 0], [1, 0]], 0.25);
  const strict = analyzeNurbsCraft([input('left', left), input('shifted', shifted)], {
    tolerance: 0.1,
    boundarySamples: 7,
    coarseSamples: 5,
    searchSamples: 33,
  });
  const relaxed = analyzeNurbsCraft([input('left', left), input('shifted', shifted)], {
    tolerance: 0.3,
    boundarySamples: 7,
    coarseSamples: 5,
    searchSamples: 33,
  });
  const strictRelation = seamRelation(strict, ['left', 'v1'], ['shifted', 'v0']);
  const relaxedRelation = seamRelation(relaxed, ['left', 'v1'], ['shifted', 'v0']);
  assert.ok(strictRelation);
  assert.ok(relaxedRelation);
  assert.equal(strictRelation.withinTolerance, false);
  assert.equal(relaxedRelation.withinTolerance, true);
  assert.ok(Math.abs(strictRelation.gap.max - 0.25) < 1e-9);
  assert.equal(relaxedRelation.g2?.maxAbsNormalCurvatureMismatch, 0);

  const reversedSurface: NurbsSurface = {
    ...shifted,
    controlPoints: [...shifted.controlPoints].reverse(),
  };
  const reversed = analyzeNurbsCraft([input('left', left), input('reversed', reversedSurface)], {
    tolerance: 0.3,
    boundarySamples: 7,
    coarseSamples: 5,
    searchSamples: 33,
  });
  const relation = seamRelation(reversed, ['left', 'v1'], ['reversed', 'v0']);
  assert.ok(relation);
  assert.ok(relation.g1, 'reversed seam should still report G1');
  assert.ok(relation.g1!.maxTangentPlaneAngleDeg < 1e-6);
  assert.ok(relation.g1!.oppositeOrientationSamples > 0);
  assert.ok(relation.g1!.maxOrientedNormalAngleDeg > 179);
});

test('StudioService exposes craft analysis without changing the document', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tim3d-craft-'));
  const stateDir = path.join(dir, 'state');
  const exportDir = path.join(dir, 'exports');
  const service = new StudioService({ stateDir, exportDir });
  try {
    await service.loadDemo('s-craft', 'vessel');
    const session = service.getSession('s-craft');
    const before = session.doc.revision;
    const report = await service.analyzeNurbsCraft('s-craft', { tolerance: 1 });
    assert.equal(report.schema, 'tim3d.nurbs-craft/1');
    assert.equal(report.title, session.doc.title);
    assert.equal(report.revision, before);
    assert.equal(report.unit, session.doc.unit);
    assert.equal(report.facts.length, 1);
    assert.equal(report.facts[0]!.name, 'tidal_vessel');
    assert.equal(service.getSession('s-craft').doc.revision, before);
  } finally {
    service.dispose();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
