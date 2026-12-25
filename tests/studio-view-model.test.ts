import assert from 'node:assert/strict';
import test from 'node:test';
import type { StudioSnapshot } from '../src/shared/contract.js';
import type { TFunction } from '../src/client/format.js';
import { buildExportMenu, reconcileSelection } from '../src/client/studio-view-model.js';

const t: TFunction = (key) => key;

function snapshot(overrides: Partial<StudioSnapshot> = {}): StudioSnapshot {
  return {
    surfaces: [
      {
        id: 's1',
        name: 'Drafted skin',
        visible: true,
        material: { color: '#ffffff', metallic: 0, roughness: 0.5, opacity: 1 },
        surface: {
          degreeU: 1,
          degreeV: 1,
          knotsU: [0, 0, 1, 1],
          knotsV: [0, 0, 1, 1],
          controlPoints: [[[0, 0, 0], [0, 1, 0]], [[1, 0, 0], [1, 1, 0]]],
          weights: [[1, 1], [1, 1]],
        },
      },
    ],
    solids: [{ name: 'Block' }],
    subdivisions: [],
    meshes: [{ id: 'm1', source: 'nurbs', partName: 'Drafted skin' }],
    ...overrides,
  } as unknown as StudioSnapshot;
}

test('buildExportMenu gates solid-only formats on solids and visible NURBS', () => {
  const empty = buildExportMenu(t, snapshot({
    surfaces: [],
    solids: [],
    meshes: [],
  }));
  assert.equal(empty.hasVisibleGeometry, false);
  assert.equal(empty.items.find((item) => item.format === 'glb')?.disabledReason, 'export.disabledEmpty');
  assert.equal(empty.items.find((item) => item.format === 'step')?.disabledReason, 'export.disabledNoSolids');
  assert.equal(empty.items.find((item) => item.format === 'pov')?.disabledReason, 'export.disabledEmpty');

  const mixed = buildExportMenu(t, snapshot());
  assert.equal(mixed.hasVisibleGeometry, true);
  assert.equal(mixed.items.find((item) => item.format === 'glb')?.disabledReason, undefined);
  assert.equal(mixed.items.find((item) => item.format === 'pov')?.disabledReason, undefined);
  assert.equal(mixed.items.find((item) => item.format === 'step')?.disabledReason, 'export.disabledNurbs');
  assert.equal(mixed.solidDisabledReason, 'export.disabledNurbs');
});

test('reconcileSelection clears a removed part and an invalid NURBS point', () => {
  const snap = snapshot();
  assert.deepEqual(reconcileSelection(snap, { partId: 'nurbs:missing', point: null }), {
    partId: null,
    point: null,
  });
  assert.deepEqual(reconcileSelection(snap, { partId: 'nurbs:s1', point: { i: 2, j: 0 } }), {
    partId: 'nurbs:s1',
    point: null,
  });
  assert.equal(reconcileSelection(snap, { partId: 'nurbs:s1', point: { i: 0, j: 1 } }), null);
  assert.equal(reconcileSelection(snap, { partId: null, point: null }), null);
});
