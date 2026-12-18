import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadSculta } from 'sculta-3d';
import { analyzeMesh, cotanStiffness } from '../src/core/ddg/analyze.js';
import { analyzeSeams } from '../src/core/ddg/seam.js';
import { analyzeBoundaryToSurface } from '../src/core/ddg/boundary-surface.js';
import { sparseMatVec } from '../src/core/ddg/sparse.js';
import { meshToBinaryStl, parseBinaryStl } from '../src/core/geometry/stl.js';
import { analysisMeshFromStl } from '../src/core/mesh/from-stl.js';
import { interpolateSurface } from '../src/core/nurbs/constructors.js';
import { tessellateSurface } from '../src/core/nurbs/surface.js';
import type { AnalysisMesh } from '../src/core/mesh/mesh.js';
import { classifyPointInTriangleSoup } from '../src/core/mesh/containment.js';
import { MeshTopology } from '../src/core/mesh/topology.js';
import { ScultaRuntime } from '../src/core/sculta/runtime.js';
import type { Unit } from '../src/core/document.js';
import { StudioService } from '../src/service/studio-service.js';

type P3 = [number, number, number];

function makeMesh(label: string, points: P3[], triangles: number[][], unit: Unit = 'mm'): AnalysisMesh {
  return {
    id: label,
    label,
    unit,
    source: { kind: 'custom', name: label },
    positions: Float64Array.from(points.flat()),
    indices: Uint32Array.from(triangles.flat()),
  };
}

const TETRA_POINTS: P3[] = [
  [1, 1, 1],
  [1, -1, -1],
  [-1, 1, -1],
  [-1, -1, 1],
];
const TETRA_TRIANGLES = [[0, 1, 2], [0, 3, 1], [0, 2, 3], [1, 3, 2]];

function close(actual: number, expected: number, tolerance: number, message: string): void {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: expected ${expected}, got ${actual} (tol ${tolerance})`);
}

function planeGrid(size: number): { points: P3[]; triangles: number[][] } {
  const points: P3[] = [];
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) points.push([i, j, 0]);
  const triangles: number[][] = [];
  for (let j = 0; j < size - 1; j++) {
    for (let i = 0; i < size - 1; i++) {
      const a = j * size + i;
      const b = a + 1;
      const c = (j + 1) * size + i;
      const d = c + 1;
      triangles.push([a, b, c], [b, d, c]);
    }
  }
  return { points, triangles };
}

function verticalPanel(size: number): { points: P3[]; triangles: number[][] } {
  const points: P3[] = [];
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) points.push([i, 0, j]);
  const triangles: number[][] = [];
  for (let j = 0; j < size - 1; j++) {
    for (let i = 0; i < size - 1; i++) {
      const a = j * size + i;
      const b = a + 1;
      const c = (j + 1) * size + i;
      const d = c + 1;
      triangles.push([a, b, c], [b, d, c]);
    }
  }
  return { points, triangles };
}

function uvSphere(radius: number, rings: number, segments: number): { points: P3[]; triangles: number[][] } {
  const points: P3[] = [[0, 0, radius]];
  for (let ring = 1; ring < rings; ring++) {
    const theta = (Math.PI * ring) / rings;
    for (let i = 0; i < segments; i++) {
      const phi = (2 * Math.PI * i) / segments;
      points.push([
        radius * Math.sin(theta) * Math.cos(phi),
        radius * Math.sin(theta) * Math.sin(phi),
        radius * Math.cos(theta),
      ]);
    }
  }
  points.push([0, 0, -radius]);
  const bottom = points.length - 1;
  const at = (ring: number, index: number): number => 1 + (ring - 1) * segments + (index % segments);
  const triangles: number[][] = [];
  for (let i = 0; i < segments; i++) triangles.push([0, at(1, i), at(1, i + 1)]);
  for (let ring = 1; ring < rings - 1; ring++) {
    for (let i = 0; i < segments; i++) {
      const a = at(ring, i);
      const b = at(ring, i + 1);
      const c = at(ring + 1, i + 1);
      const d = at(ring + 1, i);
      triangles.push([a, b, c], [a, c, d]);
    }
  }
  for (let i = 0; i < segments; i++) triangles.push([bottom, at(rings - 1, i + 1), at(rings - 1, i)]);
  // Make every face outward-facing; winding consistency is part of the fixture contract.
  for (const triangle of triangles) {
    const [a, b, c] = triangle;
    const pa = points[a!]!;
    const pb = points[b!]!;
    const pc = points[c!]!;
    const ab: P3 = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]];
    const ac: P3 = [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]];
    const normal: P3 = [
      ab[1] * ac[2] - ab[2] * ac[1],
      ab[2] * ac[0] - ab[0] * ac[2],
      ab[0] * ac[1] - ab[1] * ac[0],
    ];
    const centroid: P3 = [(pa[0] + pb[0] + pc[0]) / 3, (pa[1] + pb[1] + pc[1]) / 3, (pa[2] + pb[2] + pc[2]) / 3];
    if (normal[0] * centroid[0] + normal[1] * centroid[1] + normal[2] * centroid[2] < 0) {
      [triangle[1], triangle[2]] = [triangle[2]!, triangle[1]!];
    }
  }
  return { points, triangles };
}

test('half-edge topology: tetrahedron, open sheet and non-manifold cases', () => {
  const tetra = new MeshTopology(4, Uint32Array.from(TETRA_TRIANGLES.flat()));
  assert.equal(tetra.summary.vertexCount, 4);
  assert.equal(tetra.summary.faceCount, 4);
  assert.equal(tetra.summary.edgeCount, 6);
  assert.equal(tetra.summary.components, 1);
  assert.equal(tetra.summary.eulerCharacteristic, 2);
  assert.equal(tetra.summary.genus, 0);
  assert.equal(tetra.summary.closed, true);
  assert.equal(tetra.summary.manifold, true);
  assert.equal(tetra.summary.nonManifoldEdges, 0);
  assert.equal(tetra.summary.nonManifoldVertices, 0);

  const single = new MeshTopology(3, Uint32Array.from([0, 1, 2]));
  assert.equal(single.summary.boundaryEdges, 3);
  assert.equal(single.summary.boundaryLoops, 1);
  assert.equal(single.summary.eulerCharacteristic, 1);
  assert.equal(single.summary.genus, 0);
  assert.equal(single.summary.manifold, true);
  assert.equal(single.summary.closed, false);

  const disjoint = new MeshTopology(6, Uint32Array.from([0, 1, 2, 3, 4, 5]));
  assert.equal(disjoint.summary.components, 2);
  assert.equal(disjoint.summary.boundaryLoops, 2);
  assert.equal(disjoint.summary.genus, 0);

  const bowtie = new MeshTopology(5, Uint32Array.from([0, 1, 2, 0, 3, 4]));
  assert.equal(bowtie.summary.nonManifoldVertices, 1);
  assert.equal(bowtie.summary.manifold, false);
  assert.equal(bowtie.summary.genus, null);

  const nonManifoldEdge = new MeshTopology(5, Uint32Array.from([0, 1, 2, 1, 0, 3, 0, 1, 4]));
  assert.equal(nonManifoldEdge.summary.nonManifoldEdges, 1);
  assert.equal(nonManifoldEdge.summary.manifold, false);
});

test('cotan Laplacian: zero curvature on a flat grid and row sums are zero', () => {
  const grid = planeGrid(5);
  const mesh = makeMesh('plane-grid', grid.points, grid.triangles);
  const analysis = analyzeMesh(mesh);
  assert.equal(analysis.summary.topology.manifold, true);
  assert.equal(analysis.summary.topology.boundaryLoops, 1);
  assert.equal(analysis.summary.topology.genus, 0);
  assert.equal(analysis.summary.zeroAreaFaces, 0);
  close(analysis.summary.triangleQuality.minAngleDeg, 45, 1e-9, 'worst grid angle');
  assert.ok(analysis.summary.laplacian.rowSumMaxAbs < 1e-12);
  assert.ok(analysis.summary.laplacian.constantResidualMaxAbs < 1e-12);

  const size = 5;
  for (let j = 1; j < size - 1; j++) {
    for (let i = 1; i < size - 1; i++) {
      const vertex = j * size + i;
      assert.ok(Math.abs(analysis.fields.gaussian[vertex]!) < 1e-10, `interior Gaussian at ${vertex}`);
      assert.ok(Math.abs(analysis.fields.meanCurvature[vertex]!) < 1e-10, `interior mean curvature at ${vertex}`);
    }
  }

  const system = cotanStiffness(mesh, analysis.topology);
  const ones = new Float64Array(system.stiffness.rows).fill(1);
  const residual = sparseMatVec(system.stiffness, ones);
  for (const value of residual) assert.ok(Math.abs(value) < 1e-12);
  assert.equal(system.zeroAreaFaces, 0);
  assert.equal(system.vertexArea.length, 25);
  assert.ok(system.edgeWeights.some((weight) => weight > 0));
});

test('curvature and Gauss-Bonnet on a sphere, and 1/length scaling', () => {
  const unit = uvSphere(1, 24, 48);
  const mesh = makeMesh('unit-sphere', unit.points, unit.triangles);
  const analysis = analyzeMesh(mesh);
  assert.equal(analysis.summary.topology.closed, true);
  assert.equal(analysis.summary.topology.manifold, true);
  assert.equal(analysis.summary.topology.genus, 0);
  close(analysis.summary.curvature.meanCurvature.mean!, 1, 0.03, 'mean H on unit sphere');
  close(analysis.summary.curvature.gaussian.mean!, 1, 0.03, 'mean K on unit sphere');
  assert.ok(Math.abs(analysis.summary.curvature.gaussBonnetResidual!) < 1e-8);
  close(analysis.summary.area, 4 * Math.PI, 4 * Math.PI * 0.02, 'unit sphere area');

  const double = uvSphere(2, 24, 48);
  const scaled = analyzeMesh(makeMesh('double-sphere', double.points, double.triangles, 'm'));
  close(scaled.summary.curvature.meanCurvature.mean!, 0.5, 0.02, 'mean H after scaling');
  close(scaled.summary.curvature.gaussian.mean!, 0.25, 0.02, 'mean K after scaling');
  close(scaled.summary.area / analysis.summary.area, 4, 1e-9, 'area scaling');
  assert.equal(scaled.summary.unit, 'm');
  assert.equal(scaled.summary.topology.genus, 0);
});

test('binary STL parser and adapter preserve model-space coordinates and provenance', () => {
  const tetra = makeMesh('tetra', TETRA_POINTS, TETRA_TRIANGLES);
  const stl = meshToBinaryStl({ positions: new Float32Array(tetra.positions), indices: tetra.indices });
  const parsed = parseBinaryStl(stl);
  assert.equal(parsed.triangleCount, 4);
  assert.equal(parsed.indices.length, 12);
  const converted = analysisMeshFromStl(stl, {
    unit: 'mm',
    label: 'tetra-stl',
    source: { kind: 'custom', name: 'tetra', detail: 'round trip' },
  });
  assert.equal(converted.unit, 'mm');
  assert.equal(converted.label, 'tetra-stl');
  assert.equal(converted.source.name, 'tetra');
  assert.equal(converted.positions.length, 12);
  assert.equal(converted.indices.length, 12);
  close(Math.max(...converted.positions) - Math.min(...converted.positions), 2, 1e-6, 'model-space x extent');

  const truncated = new Uint8Array(84);
  const view = new DataView(truncated.buffer);
  view.setUint32(80, 1, true);
  assert.throws(() => parseBinaryStl(truncated), /truncated/);
});

test('Sculta per-part STL is model space and lint exposes contact diagnostics', async () => {
  const engine = await loadSculta();
  const session = engine.createSession();
  try {
    session.setUnit('mm');
    session.eval('boxpart = box(100,60,20,z0=0)\ntop = box(100,60,20,z0=20)', { strict: true });
    const runtime = new ScultaRuntime(session, [], []);
    assert.ok(runtime.partNames().includes('boxpart'));
    const stl = runtime.exportPartStl('boxpart');
    const mesh = analysisMeshFromStl(stl, {
      unit: 'mm',
      label: 'boxpart',
      source: { kind: 'sculta', name: 'boxpart' },
    });
    assert.equal(mesh.positions.length / 3, 8);
    assert.equal(mesh.indices.length / 3, 12);
    const analysis = analyzeMesh(mesh);
    assert.equal(analysis.summary.topology.vertexCount, 8);
    assert.equal(analysis.summary.topology.edgeCount, 18);
    assert.equal(analysis.summary.topology.faceCount, 12);
    assert.equal(analysis.summary.topology.eulerCharacteristic, 2);
    assert.equal(analysis.summary.topology.closed, true);
    assert.equal(analysis.summary.topology.manifold, true);
    assert.equal(analysis.summary.topology.genus, 0);
    close(analysis.summary.area, 18400, 1e-3, 'box surface area in mm²');
    close(analysis.summary.bboxMin[2], 0, 1e-6, 'box z0');
    close(analysis.summary.bboxMax[0], 50, 1e-6, 'box x half extent');
    assert.throws(() => runtime.exportPartStl('missing'), /not present/);

    const lint = runtime.lint();
    assert.ok(lint.contacts.some((contact) => contact.a === 'boxpart' && contact.b === 'top' && contact.kind === 'FlushContact'));
  } finally {
    session.free();
  }
});

test('zero-area faces are reported separately from combinatorial topology', () => {
  const flat = makeMesh('collinear', [[0, 0, 0], [1, 0, 0], [2, 0, 0]], [[0, 1, 2]]);
  const analysis = analyzeMesh(flat);
  assert.equal(analysis.summary.topology.faceCount, 1);
  assert.equal(analysis.summary.zeroAreaFaces, 1);
  assert.equal(analysis.summary.triangleQuality.min, 0);
  assert.equal(analysis.fields.meanCurvature[0], Number.NaN);
  assert.equal(analysis.summary.curvature.meanCurvature.count, 0);
});

test('StudioService.analyzeDdg covers both kernels, filters, and is read-only', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tim3d-ddg-'));
  try {
    const service = new StudioService({ stateDir: path.join(dir, 'state'), exportDir: path.join(dir, 'exports') });
    await service.loadDemo('ddg1', 'vessel');
    const before = service.getSession('ddg1').doc.revision;
    const report = await service.analyzeDdg('ddg1');
    assert.equal(report.revision, before);
    assert.equal(report.unit, 'mm');
    assert.equal(report.errors.length, 0);
    const nurbs = report.parts.find((part) => part.source.kind === 'nurbs' && part.label === 'tidal_vessel');
    assert.ok(nurbs);
    assert.equal(nurbs.topology.closed, true);
    assert.equal(nurbs.topology.manifold, true);
    assert.equal(nurbs.topology.genus, 0);
    const base = report.parts.find((part) => part.source.kind === 'sculta' && part.label === 'base');
    assert.ok(base);
    assert.equal(base.topology.genus, 0);
    const ring = report.parts.find((part) => part.source.kind === 'sculta' && part.label === 'brass_ring');
    assert.ok(ring);
    assert.equal(ring.topology.genus, 1);
    assert.equal(report.lint?.clean, true);
    assert.ok(report.lint?.contacts.some((contact) => contact.a === 'base' && contact.b === 'brass_ring' && contact.kind === 'FlushContact'));

    const filtered = await service.analyzeDdg('ddg1', { source: 'sculta', name: 'base' });
    assert.equal(filtered.parts.length, 1);
    assert.equal(filtered.parts[0]?.label, 'base');
    assert.equal(filtered.parts[0]?.source.kind, 'sculta');
    assert.equal(service.getSession('ddg1').doc.revision, before);

    const grid = (z: number): P3[][] => [
      [[0, 0, z], [20, 0, z], [40, 0, z]],
      [[0, 20, z], [20, 20, z], [40, 20, z]],
      [[0, 40, z], [20, 40, z], [40, 40, z]],
    ];
    await service.createFreeform('seam-service', { name: 'seam_a', kind: 'grid', grid: grid(0) });
    await service.createFreeform('seam-service', { name: 'seam_b', kind: 'grid', grid: grid(0.2) });
    const seamReport = await service.analyzeDdg('seam-service', { seamTolerance: 0.3 });
    assert.equal(seamReport.errors.length, 0);
    assert.equal(seamReport.seam.parts.length, 2);
    const seamPair = seamReport.seam.pairs.find((entry) => entry.a === 'seam_a' && entry.b === 'seam_b') ??
      seamReport.seam.pairs.find((entry) => entry.a === 'seam_b' && entry.b === 'seam_a');
    assert.ok(seamPair);
    close(seamPair.minDistance, 0.2, 1e-4, 'service seam gap');
    assert.equal(seamPair.withinTolerance, true);
    assert.ok(seamReport.boundaryToSurface.pairs.length > 0);
    assert.ok(seamReport.boundaryToSurface.pairs.some((pair) => pair.withinTolerance));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('closed-mesh winding classification separates inside, outside and surface points', () => {
  const triangles = TETRA_TRIANGLES.map(([a, b, c]) => ({ a: TETRA_POINTS[a!]!, b: TETRA_POINTS[b!]!, c: TETRA_POINTS[c!]! }));
  assert.equal(classifyPointInTriangleSoup([0, 0, 0], triangles), 'inside');
  assert.equal(classifyPointInTriangleSoup([10, 10, 10], triangles), 'outside');
  assert.equal(classifyPointInTriangleSoup(TETRA_POINTS[0]!, triangles), 'ambiguous');
});

test('boundary-to-surface reports inside/outside side counts for closed targets', () => {
  const tetrahedron = analyzeMesh(makeMesh('tetra', TETRA_POINTS, TETRA_TRIANGLES));
  assert.equal(tetrahedron.topology.summary.closed, true);
  assert.equal(tetrahedron.topology.summary.manifold, true);
  assert.equal(tetrahedron.topology.summary.inconsistentWindingEdges, 0);
  const patchPoints = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0]].map(([x, y, z]) => [(x - 0.5) * 0.25, (y - 0.5) * 0.25, z] as P3);
  const patch = analyzeMesh(makeMesh('patch', patchPoints, [[0, 1, 3], [1, 2, 3]]));
  const report = analyzeBoundaryToSurface([tetrahedron, patch], { tolerance: 0.1 });
  const pair = report.pairs.find((item) => item.boundary === 'patch' && item.target === 'tetra');
  assert.ok(pair);
  assert.equal(pair.targetClosed, true);
  assert.equal(pair.boundarySamples, 8);
  assert.equal(pair.insideTargetSamples, 8);
  assert.equal(pair.outsideTargetSamples, 0);
  assert.equal(pair.ambiguousTargetSamples, 0);
});

test('boundary-to-surface detects a boundary patch terminating on another surface', () => {
  const targetGrid = planeGrid(6);
  const target = analyzeMesh(makeMesh('b2s-target', targetGrid.points, targetGrid.triangles));
  const patch = planeGrid(2);
  const patchPoints = patch.points.map(([x, y, z]) => [x + 2, y + 2, z + 0.02] as P3);
  const boundary = analyzeMesh(makeMesh('b2s-boundary', patchPoints, patch.triangles));
  const report = analyzeBoundaryToSurface([target, boundary], { tolerance: 0.03 });
  assert.equal(report.toleranceSource, 'explicit');
  assert.equal(report.pairs.some((pair) => pair.boundary === pair.target), false);
  const near = report.pairs.find((pair) => pair.boundary === 'b2s-boundary' && pair.target === 'b2s-target');
  assert.ok(near);
  close(near.minDistance, 0.02, 1e-9, 'boundary-to-surface normal gap');
  assert.equal(near.withinTolerance, true);
  close(near.nearFraction, 1, 1e-9, 'boundary samples near target');
  assert.equal(near.boundarySamples, 8);
  assert.equal(near.targetClosed, false);
  assert.equal(near.insideTargetSamples, null);
  assert.equal(near.outsideTargetSamples, null);
  assert.equal(near.ambiguousTargetSamples, null);
  close(near.normalAngleDeg ?? NaN, 0, 1e-6, 'parallel surface normals');
  assert.ok(near.closestBoundary[2] > 0.019 && near.closestBoundary[2] < 0.021);
  close(near.closestSurface[2], 0, 1e-9, 'target surface z');

  const far = report.pairs.find((pair) => pair.boundary === 'b2s-target' && pair.target === 'b2s-boundary');
  assert.ok(far);
  assert.equal(far.withinTolerance, false);
  assert.equal(far.nearFraction, 0);
  const tight = analyzeBoundaryToSurface([target, boundary], { tolerance: 0.01 });
  const tightNear = tight.pairs.find((pair) => pair.boundary === 'b2s-boundary' && pair.target === 'b2s-target');
  assert.ok(tightNear);
  assert.equal(tightNear.withinTolerance, false);
  assert.equal(tightNear.nearFraction, 0);
});

test('boundary seam: min gap, closest points, normal angle and boundary coverage', () => {
  const sheet = planeGrid(5);
  const low = makeMesh('seam-a', sheet.points, sheet.triangles);
  const high = makeMesh('seam-b', sheet.points.map(([x, y, z]) => [x, y, z + 0.25] as P3), sheet.triangles);
  const lowResult = analyzeMesh(low);
  const highResult = analyzeMesh(high);
  const report = analyzeSeams([lowResult, highResult], { tolerance: 0.3 });
  assert.equal(report.toleranceSource, 'explicit');
  assert.equal(report.parts.length, 2);
  assert.equal(report.pairs.length, 1);
  const pair = report.pairs[0]!;
  close(pair.minDistance, 0.25, 1e-9, 'parallel sheet gap');
  assert.equal(pair.withinTolerance, true);
  close(pair.normalAngleDeg ?? NaN, 0, 1e-6, 'parallel sheet normal angle');
  close(pair.nearFractionA, 1, 1e-9, 'coverage A');
  close(pair.nearFractionB, 1, 1e-9, 'coverage B');
  close(pair.closestA[2], 0, 1e-9, 'closest A z');
  close(pair.closestB[2], 0.25, 1e-9, 'closest B z');

  const tight = analyzeSeams([lowResult, highResult], { tolerance: 0.1 });
  assert.equal(tight.pairs[0]!.withinTolerance, false);
  assert.equal(tight.pairs[0]!.nearFractionA, 0);
  assert.equal(tight.pairs[0]!.nearFractionB, 0);

  const automatic = analyzeSeams([lowResult, highResult]);
  assert.equal(automatic.toleranceSource, 'scene-diagonal');
  assert.ok(automatic.tolerance > 0);

  const upright = verticalPanel(5);
  const sideResult = analyzeMesh(makeMesh('seam-side', upright.points, upright.triangles));
  const perpendicular = analyzeSeams([lowResult, sideResult], { tolerance: 1e-6 });
  const bend = perpendicular.pairs[0]!;
  close(bend.minDistance, 0, 1e-9, 'perpendicular shared edge gap');
  assert.equal(bend.withinTolerance, true);
  close(bend.normalAngleDeg ?? NaN, 90, 1e-4, 'perpendicular panel normal angle');
  close(bend.nearFractionA, 5 / 16, 1e-9, 'perpendicular coverage A');
  close(bend.nearFractionB, 5 / 16, 1e-9, 'perpendicular coverage B');
});

test('NURBS analytic vs discrete curvature converges under refinement', () => {
  const grid: P3[][] = [];
  for (let i = 0; i < 7; i++) {
    const row: P3[] = [];
    for (let j = 0; j < 7; j++) {
      const u = i / 6;
      const v = j / 6;
      const x = (u - 0.5) * 220;
      const y = (v - 0.5) * 170;
      const saddle = 70 * ((u - 0.5) ** 2 * -1 + (v - 0.5) ** 2) * 4;
      const lift = 42 + 58 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v);
      row.push([x, y, lift + saddle]);
    }
    grid.push(row);
  }
  const surface = interpolateSurface(grid, 3, 3);
  const samples: Array<{ resolution: number; kError: number; hError: number; interior: number }> = [];
  for (const resolution of [2, 4, 8, 16]) {
    const tess = tessellateSurface(surface, { uPerSpan: resolution, vPerSpan: resolution, maxSamples: 512 });
    const mesh: AnalysisMesh = {
      id: `wave-${resolution}`,
      label: `wave-${resolution}`,
      unit: 'mm',
      source: { kind: 'nurbs', name: 'wave' },
      positions: Float64Array.from(tess.positions),
      indices: tess.indices,
    };
    const analysis = analyzeMesh(mesh);
    assert.equal(analysis.summary.curvature.interiorOnly, true);
    let kError = 0;
    let hError = 0;
    let interior = 0;
    for (let i = 0; i < tess.positions.length / 3; i++) {
      if (analysis.topology.boundaryVertex[i]) continue;
      if (!Number.isFinite(analysis.fields.gaussian[i]!) || !Number.isFinite(analysis.fields.meanCurvature[i]!)) continue;
      const analyticK = tess.gaussian[i]!;
      const analyticH = Math.abs(tess.mean[i]!);
      if (!Number.isFinite(analyticK) || !Number.isFinite(analyticH)) continue;
      kError += Math.abs(analysis.fields.gaussian[i]! - analyticK);
      hError += Math.abs(analysis.fields.meanCurvature[i]! - analyticH);
      interior += 1;
    }
    assert.ok(interior > 0);
    assert.ok(analysis.summary.curvature.gaussian.count <= interior);
    samples.push({ resolution, kError: kError / interior, hError: hError / interior, interior });
  }
  for (let i = 1; i < samples.length; i++) {
    assert.ok(samples[i]!.kError < samples[i - 1]!.kError, `Gaussian K error should shrink at resolution ${samples[i]!.resolution}`);
    assert.ok(samples[i]!.hError < samples[i - 1]!.hError, `mean H error should shrink at resolution ${samples[i]!.resolution}`);
  }
  assert.ok(samples[samples.length - 1]!.kError < 1e-5);
  assert.ok(samples[samples.length - 1]!.hError < 1e-3);
});
