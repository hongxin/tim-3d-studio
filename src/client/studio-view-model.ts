import type { StudioSnapshot } from '../shared/contract.js';
import type { TFunction } from './format.js';
import type { IconName } from './Icon.js';
import type { ViewPreset } from './studio-renderer.js';

export type StudioSyncStatus = 'connecting' | 'live' | 'reconnecting';
export type StudioMenuId = 'view' | 'export' | null;

export interface Selection {
  partId: string | null;
  point: { i: number; j: number } | null;
}

/** Return the corrected selection after a snapshot, or null when it is still valid. */
export function reconcileSelection(snapshot: StudioSnapshot, selection: Selection): Selection | null {
  if (!selection.partId) return null;
  const nurbs = snapshot.surfaces.find((s) => `nurbs:${s.id}` === selection.partId);
  const solid = snapshot.solids.find((s) => `sculta:${s.name}` === selection.partId);
  const subd = snapshot.subdivisions.find((s) => `subdivision:${s.id}` === selection.partId);
  if (!nurbs && !solid && !subd) return { partId: null, point: null };
  const point = selection.point;
  if (!point) return null;
  if (
    !nurbs ||
    point.i < 0 ||
    point.j < 0 ||
    point.i >= nurbs.surface.controlPoints.length ||
    point.j >= (nurbs.surface.controlPoints[0]?.length ?? 0)
  ) {
    return { partId: selection.partId, point: null };
  }
  return null;
}

export const VIEW_MENU_ITEMS: ReadonlyArray<{ preset: ViewPreset; labelKey: string }> = [
  { preset: 'iso', labelKey: 'view.iso' },
  { preset: 'front', labelKey: 'view.front' },
  { preset: 'top', labelKey: 'view.top' },
  { preset: 'right', labelKey: 'view.right' },
  { preset: 'back', labelKey: 'view.back' },
  { preset: 'left', labelKey: 'view.left' },
];

export interface ExportMenuItem {
  format: string;
  labelKey: string;
  icon: IconName;
  disabledReason?: string;
}

export interface ExportMenu {
  items: ExportMenuItem[];
  hasVisibleGeometry: boolean;
  solidDisabledReason?: string;
}

const EXPORT_ROWS: ReadonlyArray<{
  format: string;
  labelKey: string;
  icon: IconName;
  solidOnly: boolean;
}> = [
  { format: 'glb', labelKey: 'export.glb', icon: 'cube', solidOnly: false },
  { format: '3dm', labelKey: 'export.3dm', icon: 'arrowUpRight', solidOnly: false },
  { format: 'png', labelKey: 'export.png', icon: 'view', solidOnly: false },
  { format: 'pov', labelKey: 'export.pov', icon: 'cube', solidOnly: false },
  { format: 'step', labelKey: 'export.step', icon: 'solid', solidOnly: true },
  { format: 'stl', labelKey: 'export.stl', icon: 'solid', solidOnly: true },
  { format: 'obj', labelKey: 'export.obj', icon: 'cube', solidOnly: true },
  { format: '3mf', labelKey: 'export.3mf', icon: 'solid', solidOnly: true },
  { format: 'svg', labelKey: 'export.svg', icon: 'view', solidOnly: true },
];

/** Build the export menu, its geometry/availability flags and its solid-export note. */
export function buildExportMenu(t: TFunction, snapshot: StudioSnapshot): ExportMenu {
  const hasVisibleGeometry = snapshot.meshes.length > 0;
  const hasVisibleNurbs = snapshot.surfaces.some((s) => s.visible);
  const hasVisibleSubd = snapshot.subdivisions.some((s) => s.visible);
  const hasSolids = snapshot.solids.length > 0;
  const solidDisabledReason = !hasSolids
    ? t('export.disabledNoSolids')
    : hasVisibleNurbs || hasVisibleSubd
      ? t('export.disabledNurbs')
      : undefined;
  const emptyReason = hasVisibleGeometry ? undefined : t('export.disabledEmpty');
  const items = EXPORT_ROWS.map((row) => {
    const disabledReason = row.solidOnly ? solidDisabledReason : emptyReason;
    const base = { format: row.format, labelKey: row.labelKey, icon: row.icon };
    return disabledReason ? { ...base, disabledReason } : base;
  });
  return { items, hasVisibleGeometry, solidDisabledReason };
}

export function brandStatusKey(status: StudioSyncStatus): string {
  if (status === 'live') return 'brand.live';
  if (status === 'connecting') return 'brand.connecting';
  return 'brand.reconnecting';
}
