import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import rhino3dm from 'rhino3dm';
import { createDocument } from '../src/core/document.js';
import { parseGlb } from '../src/core/geometry/glb.js';
import { stableHash } from '../src/core/math.js';
import { decodeMeshView } from '../src/core/snapshot.js';
import { StudioService } from '../src/service/studio-service.js';

const CUBE = {
  vertices: [
    [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
    [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
  ],
  faces: [
    [0, 3, 2, 1],
    [4, 5, 6, 7],
    [0, 1, 5, 4],
    [1, 2, 6, 5],
    [2, 3, 7, 6],
    [3, 0, 4, 7],
  ],
};

function cubeEdges(): [number, number][] {
  const edges: [number, number][] = [];
  const seen = new Set<string>();
  for (const face of CUBE.faces) {
    for (let i = 0; i < face.length; i++) {
      const a = face[i]!;
      const b = face[(i + 1) % face.length]!;
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      const key = `${lo}:${hi}`;
      if (!seen.has(key)) {
        seen.add(key);
        edges.push([lo, hi]);
      }
    }
  }
  return edges;
}

function maxAbsPosition(mesh: ReturnType<typeof decodeMeshView>): number {
  let max = 0;
  for (const value of mesh.positions) max = Math.max(max, Math.abs(value));
  return max;
}

function tempService(): { service: StudioService; dir: string; stateDir: string; exportDir: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tim3d-subd-'));
  const stateDir = path.join(dir, 'state');
  const exportDir = path.join(dir, 'exports');
  return { service: new StudioService({ stateDir, exportDir }), dir, stateDir, exportDir };
}

test('StudioService SubD create, snapshot mesh, edit/undo/redo, persistence and delete', async () => {
  const ctx = tempService();
  try {
    await ctx.service.createSubdivision('s1', {
      name: 'soft_cube',
      scheme: 'catmull-clark',
      vertices: CUBE.vertices,
      faces: CUBE.faces,
      displayLevel: 1,
    });
    assert.equal(ctx.service.getSession('s1').doc.version, 3);
    const snapshot = await ctx.service.getSnapshot('s1');
    assert.equal(snapshot.subdivisions.length, 1);
    const view = snapshot.subdivisions[0]!;
    assert.equal(view.name, 'soft_cube');
    assert.equal(view.scheme, 'catmull-clark');
    assert.equal(view.displayLevel, 1);
    assert.deepEqual(view.cage, {
      vertexCount: 8,
      edgeCount: 12,
      faceCount: 6,
      boundaryEdges: 0,
      boundaryLoops: 0,
      components: 1,
      eulerCharacteristic: 2,
      genus: 0,
      closed: true,
      creaseEdgeCount: 0,
      semiSharpEdgeCount: 0,
      cornerCount: 0,
    });
    assert.deepEqual(view.display, { vertexCount: 26, triangleCount: 48 });
    const meshView = snapshot.meshes.find((mesh) => mesh.source === 'subdivision');
    assert.ok(meshView);
    assert.equal(meshView.partName, 'soft_cube');
    const mesh = decodeMeshView(meshView);
    assert.equal(mesh.positions.length, 26 * 3);
    assert.equal(mesh.indices.length, 48 * 3);

    await ctx.service.editSubdivision('s1', {
      name: 'soft_cube',
      ops: [
        { op: 'set_point', i: 0, point: [-2, -2, -2] },
        { op: 'set_display_level', level: 2 },
        { op: 'set_material', color: '#FF7A59' },
      ],
    });
    const edited = await ctx.service.getSnapshot('s1');
    assert.equal(edited.subdivisions[0]!.display.triangleCount, 192);
    const editedDoc = ctx.service.getSession('s1').doc;
    assert.deepEqual(editedDoc.subdivisions[0]!.cage.vertices[0], [-2, -2, -2]);
    assert.equal(editedDoc.subdivisions[0]!.material.color, '#FF7A59');

    ctx.service.undo('s1');
    assert.deepEqual(ctx.service.getSession('s1').doc.subdivisions[0]!.cage.vertices[0], [-1, -1, -1]);
    ctx.service.redo('s1');
    assert.deepEqual(ctx.service.getSession('s1').doc.subdivisions[0]!.cage.vertices[0], [-2, -2, -2]);

    // A fresh service must load the persisted semantic cage and material.
    const reload = new StudioService({ stateDir: ctx.stateDir, exportDir: ctx.exportDir });
    try {
      const persisted = reload.getSession('s1').doc;
      assert.equal(persisted.version, 3);
      assert.equal(persisted.subdivisions.length, 1);
      assert.deepEqual(persisted.subdivisions[0]!.cage.vertices[0], [-2, -2, -2]);
      assert.equal(persisted.subdivisions[0]!.material.color, '#FF7A59');
    } finally {
      reload.dispose();
    }

    await ctx.service.deleteSubdivision('s1', 'soft_cube');
    const afterDelete = await ctx.service.getSnapshot('s1');
    assert.equal(afterDelete.subdivisions.length, 0);
    assert.equal(afterDelete.meshes.some((item) => item.source === 'subdivision'), false);
    assert.equal(ctx.service.getSession('s1').doc.subdivisions.length, 0);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('browser SubD actions update visibility, material and level; reset clears SubD', async () => {
  const ctx = tempService();
  try {
    await ctx.service.createSubdivision('s3', {
      name: 'ui_cube',
      scheme: 'catmull-clark',
      vertices: CUBE.vertices,
      faces: CUBE.faces,
      displayLevel: 1,
    });
    const subd = ctx.service.getSession('s3').doc.subdivisions[0]!;
    const hidden = await ctx.service.handleAction('s3', { action: 'setSubdVisibility', subdId: subd.id, visible: false });
    assert.equal(hidden.ok, true);
    assert.equal(ctx.service.getSession('s3').doc.subdivisions[0]!.visible, false);
    let snapshot = await ctx.service.getSnapshot('s3');
    assert.equal(snapshot.subdivisions[0]!.visible, false);
    assert.equal(snapshot.meshes.some((mesh) => mesh.source === 'subdivision'), false);

    const colored = await ctx.service.handleAction('s3', { action: 'setSubdMaterial', subdId: subd.id, color: '#8CE0D0', roughness: 0.2 });
    assert.equal(colored.ok, true);
    assert.equal(ctx.service.getSession('s3').doc.subdivisions[0]!.material.color, '#8CE0D0');
    assert.equal(ctx.service.getSession('s3').doc.subdivisions[0]!.material.roughness, 0.2);

    const leveled = await ctx.service.handleAction('s3', { action: 'setSubdDisplayLevel', subdId: subd.id, level: 2 });
    assert.equal(leveled.ok, true);
    assert.equal(ctx.service.getSession('s3').doc.subdivisions[0]!.displayLevel, 2);
    snapshot = await ctx.service.getSnapshot('s3');
    assert.equal(snapshot.subdivisions[0]!.display.triangleCount, 192);

    const shown = await ctx.service.handleAction('s3', { action: 'setSubdVisibility', subdId: subd.id, visible: true });
    assert.equal(shown.ok, true);
    assert.equal((await ctx.service.getSnapshot('s3')).meshes.some((mesh) => mesh.source === 'subdivision'), true);

    const deleted = await ctx.service.handleAction('s3', { action: 'deleteSubd', subdId: subd.id });
    assert.equal(deleted.ok, true);
    assert.equal(ctx.service.getSession('s3').doc.subdivisions.length, 0);

    await ctx.service.createSubdivision('s3', {
      name: 'reset_cube',
      scheme: 'catmull-clark',
      vertices: CUBE.vertices,
      faces: CUBE.faces,
      displayLevel: 1,
    });
    const reset = await ctx.service.handleAction('s3', { action: 'reset' });
    assert.equal(reset.ok, true);
    assert.equal(ctx.service.getSession('s3').doc.subdivisions.length, 0);
    assert.equal((await ctx.service.getSnapshot('s3')).subdivisions.length, 0);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('version-1 documents migrate by adding an empty subdivisions collection', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tim3d-migrate-'));
  try {
    const stateDir = path.join(dir, 'state');
    fs.mkdirSync(stateDir, { recursive: true });
    const legacy = createDocument('migrate', 'Legacy document', 'mm');
    const old: Record<string, unknown> = { ...legacy, version: 1 };
    delete old.subdivisions;
    delete old.features;
    delete old.intents;
    const file = path.join(stateDir, `migrate-${stableHash('migrate')}.json`);
    fs.writeFileSync(file, JSON.stringify(old));
    const service = new StudioService({ stateDir, exportDir: path.join(dir, 'exports') });
    try {
      const session = service.getSession('migrate');
      assert.equal(session.doc.version, 3);
      assert.deepEqual(session.doc.subdivisions, []);
      assert.deepEqual(session.doc.features, []);
      assert.deepEqual(session.doc.intents, []);
      assert.equal(session.doc.surfaces.length, 0);
      assert.equal(session.doc.sculta.blocks.length, 0);
    } finally {
      service.dispose();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('SubD participates in GLB/3DM/PNG outputs and blocks solids-only formats while visible', async () => {
  const ctx = tempService();
  try {
    await ctx.service.createSubdivision('s2', {
      name: 'export_cube',
      scheme: 'catmull-clark',
      vertices: CUBE.vertices,
      faces: CUBE.faces,
      displayLevel: 1,
    });
    const glb = await ctx.service.exportBytes('s2', 'glb');
    assert.equal(Buffer.from(glb.bytes.subarray(0, 4)).toString('ascii'), 'glTF');
    assert.ok(parseGlb(glb.bytes).parts.some((part) => part.name === 'export_cube'));

    const threeDm = await ctx.service.exportBytes('s2', '3dm');
    const rs = await (rhino3dm as unknown as () => Promise<any>)();
    const file = rs.File3dm.fromByteArray(threeDm.bytes);
    assert.equal(file.objects.count, 1);
    assert.equal([...file.objects][0].geometry.constructor.name, 'Mesh');
    assert.equal([...file.objects][0].geometry.isValid, true);

    const png = await ctx.service.exportBytes('s2', 'png', { view: 'iso', size: 320 });
    assert.deepEqual([...png.bytes.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
    const limitPng = await ctx.service.exportBytes('s2', 'png', { view: 'iso', size: 64, limitPreview: true });
    assert.deepEqual([...limitPng.bytes.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
    assert.ok(limitPng.warnings.every((warning) => !warning.includes('unavailable with crease')));
    await assert.rejects(() => ctx.service.exportBytes('s2', 'step'), /visible SubD surfaces/);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});


test('SubD crease/corner tags persist, affect display, edit atomically and survive reload', async () => {
  const ctx = tempService();
  try {
    const edges = cubeEdges();
    await ctx.service.createSubdivision('s-tags', {
      name: 'creased_cube',
      scheme: 'catmull-clark',
      vertices: CUBE.vertices,
      faces: CUBE.faces,
      displayLevel: 2,
      creaseEdges: edges,
      corners: [0, 1, 2, 3, 4, 5, 6, 7],
    });
    await ctx.service.createSubdivision('s-tags', {
      name: 'smooth_cube',
      scheme: 'catmull-clark',
      vertices: CUBE.vertices,
      faces: CUBE.faces,
      displayLevel: 2,
    });
    let snapshot = await ctx.service.getSnapshot('s-tags');
    const creasedView = snapshot.subdivisions.find((item) => item.name === 'creased_cube')!;
    const smoothView = snapshot.subdivisions.find((item) => item.name === 'smooth_cube')!;
    assert.equal(creasedView.cage.creaseEdgeCount, 12);
    assert.equal(creasedView.cage.cornerCount, 8);
    assert.equal(smoothView.cage.creaseEdgeCount, 0);
    assert.equal(smoothView.cage.cornerCount, 0);
    const creasedMesh = decodeMeshView(snapshot.meshes.find((mesh) => mesh.partName === 'creased_cube')!);
    const smoothMesh = decodeMeshView(snapshot.meshes.find((mesh) => mesh.partName === 'smooth_cube')!);
    assert.ok(maxAbsPosition(creasedMesh) > maxAbsPosition(smoothMesh) * 1.02);
    const doc = ctx.service.getSession('s-tags').doc;
    assert.equal(doc.subdivisions[0]!.creaseEdges.length, 12);
    assert.equal(doc.subdivisions[0]!.corners.length, 8);

    const taggedPreview = await ctx.service.exportBytes('s-tags', 'png', { view: 'iso', size: 64, limitPreview: true });
    assert.equal(taggedPreview.warnings.some((warning) => warning.includes('Limit preview')), false);

    // Persist the tag arrays and verify a fresh service reads them back.
    const reload = new StudioService({ stateDir: ctx.stateDir, exportDir: ctx.exportDir });
    try {
      const persisted = reload.getSession('s-tags').doc.subdivisions.find((item) => item.name === 'creased_cube')!;
      assert.equal(persisted.creaseEdges.length, 12);
      assert.deepEqual(persisted.corners, [0, 1, 2, 3, 4, 5, 6, 7]);
    } finally {
      reload.dispose();
    }

    await ctx.service.editSubdivision('s-tags', {
      name: 'creased_cube',
      ops: [
        { op: 'set_creases', edges: [] },
        { op: 'set_corners', corners: [] },
      ],
    });
    snapshot = await ctx.service.getSnapshot('s-tags');
    const cleared = snapshot.subdivisions.find((item) => item.name === 'creased_cube')!;
    assert.equal(cleared.cage.creaseEdgeCount, 0);
    assert.equal(cleared.cage.cornerCount, 0);
    const clearMesh = decodeMeshView(snapshot.meshes.find((mesh) => mesh.partName === 'creased_cube')!);
    const clearDoc = ctx.service.getSession('s-tags').doc.subdivisions.find((item) => item.name === 'creased_cube')!;
    assert.deepEqual(clearDoc.creaseEdges, []);
    assert.deepEqual(clearDoc.corners, []);
    assert.ok(Math.abs(maxAbsPosition(clearMesh) - maxAbsPosition(smoothMesh)) < 1e-12);

    ctx.service.undo('s-tags');
    const restored = ctx.service.getSession('s-tags').doc.subdivisions.find((item) => item.name === 'creased_cube')!;
    assert.equal(restored.creaseEdges.length, 12);
    assert.equal(restored.corners.length, 8);
    ctx.service.redo('s-tags');
    const clearedAgain = ctx.service.getSession('s-tags').doc.subdivisions.find((item) => item.name === 'creased_cube')!;
    assert.equal(clearedAgain.creaseEdges.length, 0);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('subdivision crease/corner tags accept darts and reject out-of-range tags', async () => {
  const ctx = tempService();
  try {
    await ctx.service.createSubdivision('s-bad', {
      name: 'dart_crease',
      scheme: 'catmull-clark',
      vertices: CUBE.vertices,
      faces: CUBE.faces,
      displayLevel: 1,
      creaseEdges: [[0, 1]],
    });
    const dart = ctx.service.getSession('s-bad').doc.subdivisions.find((item) => item.name === 'dart_crease')!;
    assert.deepEqual(dart.creaseEdges, [[0, 1]]);
    await assert.rejects(
      () => ctx.service.createSubdivision('s-bad', {
        name: 'bad_corner',
        scheme: 'catmull-clark',
        vertices: CUBE.vertices,
        faces: CUBE.faces,
        displayLevel: 1,
        corners: [99],
      }),
      /Invalid subdivision crease\/corner tags/,
    );
    await ctx.service.createSubdivision('s-bad', {
      name: 'good_cube',
      scheme: 'catmull-clark',
      vertices: CUBE.vertices,
      faces: CUBE.faces,
      displayLevel: 1,
    });
    await assert.rejects(
      () => ctx.service.editSubdivision('s-bad', { name: 'good_cube', ops: [{ op: 'set_corners', corners: [99] }] }),
      /Invalid subdivision crease\/corner tags/,
    );
    await assert.rejects(
      () => ctx.service.editSubdivision('s-bad', { name: 'good_cube', ops: [{ op: 'set_creases', edges: [[0, 99]] }] }),
      /Invalid subdivision crease\/corner tags/,
    );
    // Failed edits must not commit or change tags.
    const doc = ctx.service.getSession('s-bad').doc.subdivisions.find((item) => item.name === 'good_cube')!;
    assert.deepEqual(doc.creaseEdges, []);
    assert.deepEqual(doc.corners, []);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('semi-sharp tags persist in SubD, drive display, edit atomically and survive reload', async () => {
  const ctx = tempService();
  try {
    const topLoop: [number, number][] = [[4, 5], [5, 6], [6, 7], [7, 4]];
    const semisharp = topLoop.map((edge) => ({ edge, sharpness: 2 }));
    await ctx.service.createSubdivision('s-semi', {
      name: 'semi_cube', scheme: 'catmull-clark', vertices: CUBE.vertices, faces: CUBE.faces, displayLevel: 2,
      semiSharpEdges: semisharp,
    });
    await ctx.service.createSubdivision('s-semi', {
      name: 'sharp_cube', scheme: 'catmull-clark', vertices: CUBE.vertices, faces: CUBE.faces, displayLevel: 2,
      creaseEdges: topLoop,
    });
    await ctx.service.createSubdivision('s-semi', {
      name: 'smooth_cube', scheme: 'catmull-clark', vertices: CUBE.vertices, faces: CUBE.faces, displayLevel: 2,
    });
    let snapshot = await ctx.service.getSnapshot('s-semi');
    const semiView = snapshot.subdivisions.find((item) => item.name === 'semi_cube')!;
    assert.equal(semiView.cage.semiSharpEdgeCount, 4);
    assert.equal(semiView.cage.creaseEdgeCount, 0);
    const semiMesh = decodeMeshView(snapshot.meshes.find((mesh) => mesh.partName === 'semi_cube')!);
    const sharpMesh = decodeMeshView(snapshot.meshes.find((mesh) => mesh.partName === 'sharp_cube')!);
    const smoothMesh = decodeMeshView(snapshot.meshes.find((mesh) => mesh.partName === 'smooth_cube')!);
    assert.equal(semiMesh.positions.length, sharpMesh.positions.length);
    for (let i = 0; i < sharpMesh.positions.length; i++) {
      assert.ok(Math.abs(semiMesh.positions[i]! - sharpMesh.positions[i]!) < 1e-6, `semi/sharp position ${i}`);
    }
    assert.ok(Math.abs(maxAbsPosition(semiMesh) - maxAbsPosition(smoothMesh)) > 1e-6);

    const doc = ctx.service.getSession('s-semi').doc;
    assert.equal(doc.subdivisions.find((item) => item.name === 'semi_cube')!.semiSharpEdges.length, 4);
    const reload = new StudioService({ stateDir: ctx.stateDir, exportDir: ctx.exportDir });
    try {
      const persisted = reload.getSession('s-semi').doc.subdivisions.find((item) => item.name === 'semi_cube')!;
      assert.equal(persisted.semiSharpEdges.length, 4);
      assert.equal(persisted.semiSharpEdges[0]!.sharpness, 2);
      const persistedView = (await reload.getSnapshot('s-semi')).subdivisions.find((item) => item.name === 'semi_cube')!;
      assert.equal(persistedView.cage.semiSharpEdgeCount, 4);
    } finally {
      reload.dispose();
    }

    await ctx.service.editSubdivision('s-semi', {
      name: 'semi_cube',
      ops: [{ op: 'set_corners', corners: [0] }, { op: 'set_semi_sharp', semiSharpEdges: [] }],
    });
    snapshot = await ctx.service.getSnapshot('s-semi');
    const cleared = snapshot.subdivisions.find((item) => item.name === 'semi_cube')!;
    assert.equal(cleared.cage.semiSharpEdgeCount, 0);
    assert.equal(cleared.cage.cornerCount, 1);
    const clearDoc = ctx.service.getSession('s-semi').doc.subdivisions.find((item) => item.name === 'semi_cube')!;
    assert.deepEqual(clearDoc.semiSharpEdges, []);

    await ctx.service.editSubdivision('s-semi', {
      name: 'semi_cube',
      ops: [{ op: 'set_semi_sharp', semiSharpEdges: [{ edge: [4, 5], sharpness: 0.5 }] }],
    });
    const restored = (await ctx.service.getSnapshot('s-semi')).subdivisions.find((item) => item.name === 'semi_cube')!;
    assert.equal(restored.cage.semiSharpEdgeCount, 1);

    await assert.rejects(
      () => ctx.service.createSubdivision('s-semi', {
        name: 'bad_semi', scheme: 'catmull-clark', vertices: CUBE.vertices, faces: CUBE.faces, displayLevel: 1,
        creaseEdges: [[4, 5]], semiSharpEdges: [{ edge: [4, 5], sharpness: 1 }],
      }),
      /Invalid subdivision crease\/corner tags/,
    );
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('DDG inspection analyzes derived SubD meshes and honors source filters', async () => {
  const ctx = tempService();
  try {
    await ctx.service.createSubdivision('s-ddg', {
      name: 'ddg_cube', scheme: 'catmull-clark', vertices: CUBE.vertices, faces: CUBE.faces, displayLevel: 1,
      semiSharpEdges: [{ edge: [4, 5], sharpness: 0.5 }],
    });
    const report = await ctx.service.analyzeDdg('s-ddg', { source: 'subdivision' });
    assert.equal(report.parts.length, 1);
    const part = report.parts[0]!;
    assert.equal(part.label, 'ddg_cube');
    assert.equal(part.source.kind, 'subdivision');
    assert.equal(part.topology.closed, true);
    assert.equal(part.topology.boundaryEdges, 0);
    assert.ok(part.area > 0);
    assert.ok(part.topology.faceCount > 0);
    const nurbsOnly = await ctx.service.analyzeDdg('s-ddg', { source: 'nurbs' });
    assert.equal(nurbsOnly.parts.length, 0);
    const missing = await ctx.service.analyzeDdg('s-ddg', { source: 'subdivision', name: 'no_such_subd' });
    assert.equal(missing.parts.length, 0);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('SubD snapshots expose cage topology lint alongside face and vertex counts', async () => {
  const ctx = tempService();
  try {
    await ctx.service.createSubdivision('s-topology', {
      name: 'topology_cube', scheme: 'catmull-clark', vertices: CUBE.vertices, faces: CUBE.faces, displayLevel: 1,
    });
    const view = (await ctx.service.getSnapshot('s-topology')).subdivisions[0]!;
    assert.equal(view.topology.triangleFaceCount, 0);
    assert.equal(view.topology.quadFaceCount, 6);
    assert.equal(view.topology.ngonFaceCount, 0);
    assert.equal(view.topology.regularInteriorValence, 4);
    assert.equal(view.topology.interiorVertexCount, 8);
    assert.equal(view.topology.boundaryVertexCount, 0);
    assert.equal(view.topology.irregularInteriorVertexCount, 8);
    assert.deepEqual(view.topology.interiorValenceHistogram, { '3': 8 });
    assert.ok(view.topology.notes.some((note) => /irregular interior/i.test(note)));
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('subdivide_cage preserves the visible limit surface while exposing finer control rows', async () => {
  const ctx = tempService();
  try {
    const topLoop: [number, number][] = [[4, 5], [5, 6], [6, 7], [7, 4]];
    await ctx.service.createSubdivision('s-refine', {
      name: 'refine_cube', scheme: 'catmull-clark', vertices: CUBE.vertices, faces: CUBE.faces, displayLevel: 2,
      semiSharpEdges: topLoop.map((edge) => ({ edge, sharpness: 2 })),
    });
    let snapshot = await ctx.service.getSnapshot('s-refine');
    const beforeView = snapshot.subdivisions[0]!;
    const beforeMesh = decodeMeshView(snapshot.meshes.find((mesh) => mesh.partName === 'refine_cube')!);
    assert.equal(beforeView.displayLevel, 2);
    assert.ok(beforeMesh.positions.length > 0);
    await ctx.service.editSubdivision('s-refine', {
      name: 'refine_cube', ops: [{ op: 'subdivide_cage' }],
    });
    snapshot = await ctx.service.getSnapshot('s-refine');
    const afterView = snapshot.subdivisions[0]!;
    const afterMesh = decodeMeshView(snapshot.meshes.find((mesh) => mesh.partName === 'refine_cube')!);
    assert.equal(afterView.displayLevel, 1);
    assert.equal(afterView.cage.vertexCount, 26);
    assert.equal(afterView.cage.edgeCount, 48);
    assert.equal(afterView.cage.faceCount, 24);
    assert.equal(afterView.cage.semiSharpEdgeCount, 8);
    assert.equal(beforeMesh.positions.length, afterMesh.positions.length);
    for (let i = 0; i < beforeMesh.positions.length; i++) {
      assert.ok(Math.abs(beforeMesh.positions[i]! - afterMesh.positions[i]!) < 1e-6, `refined display position ${i}`);
    }
    const doc = ctx.service.getSession('s-refine').doc;
    assert.equal(doc.subdivisions[0]!.semiSharpEdges.length, 8);
    assert.ok(doc.subdivisions[0]!.semiSharpEdges.every((item) => item.sharpness === 1));
    await assert.rejects(
      () => ctx.service.editSubdivision('s-refine', { name: 'refine_cube', ops: [{ op: 'subdivide_cage', levels: 0 }] }),
      /levels must be an integer from 1 through 2/,
    );
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('subdivide_cage refines Loop triangle cages and preserves the displayed surface', async () => {
  const ctx = tempService();
  try {
    const tetrahedron = {
      vertices: [[1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1]],
      faces: [[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3]],
    };
    await ctx.service.createSubdivision('s-loop-refine', {
      name: 'loop_refine', scheme: 'loop', vertices: tetrahedron.vertices, faces: tetrahedron.faces, displayLevel: 2,
    });
    let snapshot = await ctx.service.getSnapshot('s-loop-refine');
    const before = decodeMeshView(snapshot.meshes.find((mesh) => mesh.partName === 'loop_refine')!);
    await ctx.service.editSubdivision('s-loop-refine', {
      name: 'loop_refine', ops: [{ op: 'subdivide_cage', levels: 1 }],
    });
    snapshot = await ctx.service.getSnapshot('s-loop-refine');
    const view = snapshot.subdivisions[0]!;
    const after = decodeMeshView(snapshot.meshes.find((mesh) => mesh.partName === 'loop_refine')!);
    assert.equal(view.displayLevel, 1);
    assert.equal(view.cage.vertexCount, 10);
    assert.equal(view.cage.faceCount, 16);
    assert.equal(view.topology.triangleFaceCount, 16);
    assert.equal(view.topology.ngonFaceCount, 0);
    assert.equal(before.positions.length, after.positions.length);
    for (let i = 0; i < before.positions.length; i++) {
      assert.ok(Math.abs(before.positions[i]! - after.positions[i]!) < 1e-6, `Loop refined display position ${i}`);
    }
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('insert_ring_loop inserts a closed midpoint loop and splits tagged ring edges', async () => {
  const ctx = tempService();
  try {
    const topLoop: [number, number][] = [[4, 5], [5, 6], [6, 7], [7, 4]];
    await ctx.service.createSubdivision('s-ring', {
      name: 'ring_cube', scheme: 'catmull-clark', vertices: CUBE.vertices, faces: CUBE.faces, displayLevel: 1,
      semiSharpEdges: topLoop.map((edge) => ({ edge, sharpness: 2 })),
    });
    await ctx.service.editSubdivision('s-ring', {
      name: 'ring_cube', ops: [{ op: 'insert_ring_loop', edge: [0, 1], offset: 0.25, flip: true }],
    });
    const snapshot = await ctx.service.getSnapshot('s-ring');
    const view = snapshot.subdivisions[0]!;
    assert.equal(view.cage.vertexCount, 12);
    assert.equal(view.cage.edgeCount, 20);
    assert.equal(view.cage.faceCount, 10);
    assert.equal(view.cage.closed, true);
    assert.equal(view.cage.semiSharpEdgeCount, 6);
    assert.equal(view.topology.quadFaceCount, 10);
    assert.equal(view.topology.irregularInteriorVertexCount, 8);
    const doc = ctx.service.getSession('s-ring').doc;
    assert.equal(doc.subdivisions[0]!.semiSharpEdges.length, 6);
    assert.ok(doc.subdivisions[0]!.semiSharpEdges.every((item) => item.sharpness === 2));
    for (const vertex of doc.subdivisions[0]!.cage.vertices.slice(-4)) assert.ok(Math.abs(vertex[0] - 0.5) < 1e-12);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('SubD limit preview state toggles the derived mesh and closed tagged cages use tag-aware limits', async () => {
  const ctx = tempService();
  try {
    await ctx.service.createSubdivision('s-limit-preview', {
      name: 'preview_cube', scheme: 'catmull-clark', vertices: CUBE.vertices, faces: CUBE.faces, displayLevel: 1,
    });
    let snapshot = await ctx.service.getSnapshot('s-limit-preview');
    let view = snapshot.subdivisions[0]!;
    assert.equal(view.limitPreview, false);
    const displayMesh = decodeMeshView(snapshot.meshes.find((mesh) => mesh.partName === 'preview_cube')!);
    const doc = ctx.service.getSession('s-limit-preview').doc;
    const subdId = doc.subdivisions[0]!.id;
    await ctx.service.handleAction('s-limit-preview', { action: 'setSubdLimitPreview', subdId, limitPreview: true });
    snapshot = await ctx.service.getSnapshot('s-limit-preview');
    view = snapshot.subdivisions[0]!;
    assert.equal(view.limitPreview, true);
    assert.equal(snapshot.warnings.some((warning) => warning.includes('Limit preview for SubD')), false);
    const limitMesh = decodeMeshView(snapshot.meshes.find((mesh) => mesh.partName === 'preview_cube')!);
    assert.equal(limitMesh.positions.length, displayMesh.positions.length);
    assert.notDeepEqual([...limitMesh.positions], [...displayMesh.positions]);
    await ctx.service.editSubdivision('s-limit-preview', {
      name: 'preview_cube', ops: [{ op: 'set_creases', edges: cubeEdges() }],
    });
    snapshot = await ctx.service.getSnapshot('s-limit-preview');
    assert.equal(snapshot.warnings.some((warning) => warning.includes('Limit preview')), false);
    assert.equal(snapshot.subdivisions[0]!.limitPreview, true);
    await ctx.service.editSubdivision('s-limit-preview', {
      name: 'preview_cube', ops: [{ op: 'set_limit_preview', limitPreview: false }],
    });
    snapshot = await ctx.service.getSnapshot('s-limit-preview');
    assert.equal(snapshot.subdivisions[0]!.limitPreview, false);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('SubD limit probe exposes smooth boundary/interior data and rejects tagged cages', async () => {
  const ctx = tempService();
  try {
    await ctx.service.createSubdivision('s-limit', {
      name: 'limit_cube', scheme: 'catmull-clark', vertices: CUBE.vertices, faces: CUBE.faces, displayLevel: 1,
    });
    const probe = await ctx.service.probeSubdivisionLimit('s-limit', 'limit_cube', 0);
    assert.equal(probe.scheme, 'catmull-clark');
    assert.equal(probe.evaluation.boundary, false);
    assert.ok(probe.evaluation.normal);
    assert.ok(probe.evaluation.tangents);
    assert.ok(probe.evaluation.position.every((value) => Number.isFinite(value)));
    await assert.rejects(() => ctx.service.probeSubdivisionLimit('s-limit', 'limit_cube', 999), /out of range/);
    await ctx.service.editSubdivision('s-limit', {
      name: 'limit_cube', ops: [{ op: 'set_creases', edges: cubeEdges() }],
    });
    await assert.rejects(() => ctx.service.probeSubdivisionLimit('s-limit', 'limit_cube', 0), /tag-aware limit evaluation/);
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('open tagged SubD limit preview falls back to display refinement', async () => {
  const ctx = tempService();
  try {
    await ctx.service.createSubdivision('s-open-limit', {
      name: 'open_patch',
      scheme: 'catmull-clark',
      vertices: [[0, 0, 0], [1, 0, 0], [2, 0, 0], [0, 1, 0], [1, 1, 0], [2, 1, 0]],
      faces: [[0, 1, 4, 3], [1, 2, 5, 4]],
      displayLevel: 1,
      creaseEdges: [[1, 4]],
      limitPreview: true,
    });
    const snapshot = await ctx.service.getSnapshot('s-open-limit');
    assert.equal(snapshot.subdivisions[0]!.limitPreview, true);
    assert.ok(snapshot.warnings.some((warning) => warning.includes('Limit preview for SubD "open_patch"') && warning.includes('fell back to display refinement')));
  } finally {
    ctx.service.dispose();
    fs.rmSync(ctx.dir, { recursive: true, force: true });
  }
});

test('version-2 SubD parts without tag fields load with empty tags', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tim3d-subd-v2-'));
  try {
    const stateDir = path.join(dir, 'state');
    const exportDir = path.join(dir, 'exports');
    // Write a pre-tag v2 document directly to the persisted state path.
    const file = path.join(stateDir, `s-v2-${stableHash('s-v2')}.json`);
    fs.mkdirSync(stateDir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify({
      version: 2,
      id: 'doc_v2',
      sessionId: 's-v2',
      title: 'Legacy SubD document',
      unit: 'mm',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      revision: 1,
      sculta: { blocks: [], assets: {} },
      surfaces: [],
      subdivisions: [{
        id: 'subd_legacy',
        name: 'legacy_cube',
        kind: 'subd',
        scheme: 'catmull-clark',
        cage: { vertices: CUBE.vertices, faces: CUBE.faces },
        displayLevel: 1,
        material: { color: '#CCCCCC', metallic: 0, roughness: 0.5, opacity: 1 },
        visible: true,
        generator: 'cage',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }],
      history: [],
    }));
    const reload = new StudioService({ stateDir, exportDir });
    try {
      const session = reload.getSession('s-v2');
      assert.equal(session.doc.version, 3);
      assert.deepEqual(session.doc.features, []);
      assert.deepEqual(session.doc.intents, []);
      assert.equal(session.doc.subdivisions.length, 1);
      assert.deepEqual(session.doc.subdivisions[0]!.creaseEdges, []);
      assert.deepEqual(session.doc.subdivisions[0]!.semiSharpEdges, []);
      assert.deepEqual(session.doc.subdivisions[0]!.corners, []);
    } finally {
      reload.dispose();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
