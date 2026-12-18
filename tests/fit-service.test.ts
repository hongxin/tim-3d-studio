import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { revolveSurface } from '../src/core/nurbs/constructors.js';
import { nurbsSilhouetteDisplayMesh } from '../src/core/diff/nurbs-silhouette-optimize.js';
import { orthographicSilhouetteSamplePoints } from '../src/core/diff/silhouette.js';
import { refineToTriangleMesh } from '../src/core/subdivision/display.js';
import { StudioService } from '../src/service/studio-service.js';
import type { DiffTriangleMesh } from '../src/core/diff/mesh.js';
import type { SilhouetteFitInput } from '../src/core/studio/service.js';
import type { PolygonMesh } from '../src/core/subdivision/types.js';
import type { NurbsSurface } from '../src/core/nurbs/surface.js';
import type { Vec3 } from '../src/core/math.js';

const CUBE_VERTICES: Vec3[] = [
  [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
  [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
];
const CUBE_FACES: number[][] = [
  [0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4],
  [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7],
];

function normalize(vector: Vec3): Vec3 {
  const length = Math.hypot(...vector);
  return [vector[0] / length, vector[1] / length, vector[2] / length];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function cameraFromView(view: Vec3): { right: Vec3; up: Vec3 } {
  const direction = normalize(view);
  const right = normalize(cross([0, 0, 1], direction));
  return { right, up: normalize(cross(direction, right)) };
}

function viewInputsFor(mesh: DiffTriangleMesh, samplesPerEdge = 2): SilhouetteFitInput['views'] {
  return [[1, 1, 1], [1, -1, 1], [-1, 1, 1]].map((view) => {
    const camera = cameraFromView(view as Vec3);
    return {
      right: camera.right,
      up: camera.up,
      targets: orthographicSilhouetteSamplePoints(mesh, camera, { samplesPerEdge }),
    };
  });
}

function tempService(): { service: StudioService; dir: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tim3d-fit-'));
  return { service: new StudioService({ stateDir: path.join(dir, 'state'), exportDir: path.join(dir, 'exports') }), dir };
}

function floatMeshToDiff(mesh: { positions: Float32Array; indices: Uint32Array }): DiffTriangleMesh {
  return {
    vertices: Array.from({ length: mesh.positions.length / 3 }, (_, index) => [
      mesh.positions[index * 3]!, mesh.positions[index * 3 + 1]!, mesh.positions[index * 3 + 2]!,
    ] as Vec3),
    triangles: Array.from({ length: mesh.indices.length / 3 }, (_, index) => [
      mesh.indices[index * 3]!, mesh.indices[index * 3 + 1]!, mesh.indices[index * 3 + 2]!,
    ] as [number, number, number]),
  };
}

test('StudioService silhouette fit dry-runs and applies NURBS control-point changes with undo', async () => {
  const ctx = tempService();
  try {
    await ctx.service.createFreeform('s-fit', { name: 'fit_tube', kind: 'revolve', profile: [[0.8, -1], [0.8, 1]], angleDeg: 360 });
    const target = revolveSurface([[0.8, -1], [0.8, 1]], { angleDeg: 360 });
    const scale: Vec3 = [1.2, 0.9, 1.1];
    const targetSurface: NurbsSurface = {
      ...target,
      controlPoints: target.controlPoints.map((row) => row.map(([x, y, z]) => [x * scale[0], y * scale[1], z * scale[2]] as Vec3)),
      weights: target.weights.map((row) => [...row]),
      knotsU: [...target.knotsU],
      knotsV: [...target.knotsV],
    };
    const views = viewInputsFor(nurbsSilhouetteDisplayMesh(targetSurface, { uSamples: 9, vSamples: 18 }).mesh, 1);
    const originalRevision = ctx.service.getSession('s-fit').doc.revision;
    const originalControlPoints = JSON.stringify(ctx.service.getSession('s-fit').doc.surfaces[0]!.surface.controlPoints);
    const dry = await ctx.service.fitSilhouette('s-fit', { name: 'fit_tube', views, samplesPerEdge: 1, maxIterations: 5, initialStep: 0.01, maxBacktracks: 100 });
    assert.equal(dry.kind, 'nurbs');
    assert.equal(dry.applied, false);
    assert.equal(ctx.service.getSession('s-fit').doc.revision, originalRevision);
    assert.equal(JSON.stringify(ctx.service.getSession('s-fit').doc.surfaces[0]!.surface.controlPoints), originalControlPoints);
    const applied = await ctx.service.fitSilhouette('s-fit', { name: 'fit_tube', views, apply: true, samplesPerEdge: 1, maxIterations: 500, initialStep: 0.01, maxBacktracks: 100 });
    assert.equal(applied.applied, true);
    assert.equal(applied.kind, 'nurbs');
    assert.ok(applied.finalEnergy < 1e-3, `final NURBS silhouette energy ${applied.finalEnergy}`);
    assert.equal(ctx.service.getSession('s-fit').doc.revision, originalRevision + 1);
    assert.notEqual(JSON.stringify(ctx.service.getSession('s-fit').doc.surfaces[0]!.surface.controlPoints), originalControlPoints);
    ctx.service.undo('s-fit', 'agent');
    assert.equal(JSON.stringify(ctx.service.getSession('s-fit').doc.surfaces[0]!.surface.controlPoints), originalControlPoints);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('StudioService silhouette fit applies SubD cage changes with undo', async () => {
  const ctx = tempService();
  try {
    await ctx.service.createSubdivision('s-fit-subd', {
      name: 'fit_cube', scheme: 'catmull-clark', vertices: CUBE_VERTICES, faces: CUBE_FACES, displayLevel: 2,
    });
    const targetCage: PolygonMesh = {
      vertices: CUBE_VERTICES.map(([x, y, z]) => [x * 1.15, y * 0.9, z * 1.1] as Vec3),
      faces: CUBE_FACES.map((face) => [...face]),
    };
    const targetDisplay = refineToTriangleMesh(targetCage, 'catmull-clark', 2, {});
    const views = viewInputsFor(floatMeshToDiff(targetDisplay));
    const originalCage = JSON.stringify(ctx.service.getSession('s-fit-subd').doc.subdivisions[0]!.cage);
    const applied = await ctx.service.fitSilhouette('s-fit-subd', { name: 'fit_cube', views, apply: true, samplesPerEdge: 2, maxIterations: 500, initialStep: 0.01, maxBacktracks: 100 });
    assert.equal(applied.kind, 'subdivision');
    assert.equal(applied.applied, true);
    assert.ok(applied.finalEnergy < 1e-3, `final SubD silhouette energy ${applied.finalEnergy}`);
    assert.notEqual(JSON.stringify(ctx.service.getSession('s-fit-subd').doc.subdivisions[0]!.cage), originalCage);
    ctx.service.undo('s-fit-subd', 'agent');
    assert.equal(JSON.stringify(ctx.service.getSession('s-fit-subd').doc.subdivisions[0]!.cage), originalCage);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('StudioService silhouette fit can optimize non-anchor NURBS weights only', async () => {
  const ctx = tempService();
  try {
    await ctx.service.createFreeform('s-fit-weights', { name: 'fit_weight_tube', kind: 'revolve', profile: [[0.8, -1], [0.8, 1]], angleDeg: 360 });
    const targetBase = revolveSurface([[0.8, -1], [0.8, 1]], { angleDeg: 360 });
    const target: NurbsSurface = {
      ...targetBase,
      controlPoints: targetBase.controlPoints.map((row) => row.map((point) => [...point] as Vec3)),
      weights: targetBase.weights.map((row) => row.map(() => 1)),
      knotsU: [...targetBase.knotsU],
      knotsV: [...targetBase.knotsV],
    };
    const views = viewInputsFor(nurbsSilhouetteDisplayMesh(target, { uSamples: 9, vSamples: 18 }).mesh, 1);
    const originalSurface = ctx.service.getSession('s-fit-weights').doc.surfaces[0]!.surface;
    const originalControlPoints = JSON.stringify(originalSurface.controlPoints);
    const originalWeights = JSON.stringify(originalSurface.weights);
    const result = await ctx.service.fitSilhouette('s-fit-weights', {
      name: 'fit_weight_tube', views, apply: true, samplesPerEdge: 1,
      optimizeControlPoints: false, optimizeWeights: true,
      maxIterations: 500, initialStep: 0.01, maxBacktracks: 100,
    });
    assert.equal(result.kind, 'nurbs');
    assert.equal(result.applied, true);
    assert.ok(result.finalEnergy < 1e-4, `final weight-fit energy ${result.finalEnergy}`);
    const fitted = ctx.service.getSession('s-fit-weights').doc.surfaces[0]!.surface;
    assert.equal(JSON.stringify(fitted.controlPoints), originalControlPoints);
    assert.notEqual(JSON.stringify(fitted.weights), originalWeights);
    ctx.service.undo('s-fit-weights', 'agent');
    const restored = ctx.service.getSession('s-fit-weights').doc.surfaces[0]!.surface;
    assert.equal(JSON.stringify(restored.controlPoints), originalControlPoints);
    assert.equal(JSON.stringify(restored.weights), originalWeights);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('StudioService silhouette fit validates views and representation-specific options', async () => {
  const ctx = tempService();
  try {
    await ctx.service.createSubdivision('s-fit-bad', {
      name: 'bad_cube', scheme: 'catmull-clark', vertices: CUBE_VERTICES, faces: CUBE_FACES, displayLevel: 1,
    });
    await assert.rejects(
      () => ctx.service.fitSilhouette('s-fit-bad', { name: 'bad_cube', views: [] }),
      /views must be a non-empty array/,
    );
    await assert.rejects(
      () => ctx.service.fitSilhouette('s-fit-bad', {
        name: 'bad_cube',
        views: [{ right: [1, 0, 0], up: [0, 1, 0], targets: [] }],
      }),
      /targets must be a non-empty/,
    );
    await assert.rejects(
      () => ctx.service.fitSilhouette('s-fit-bad', {
        name: 'bad_cube',
        views: [{ right: [1, 0, 0], up: [0, 1, 0], targets: [[0, 0]] }],
        optimizeWeights: true,
      }),
      /optimizeWeights is only available for NURBS/,
    );
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});
