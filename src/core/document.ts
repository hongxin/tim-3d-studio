/**
 * The persistent Tim 3D design document.
 *
 * A document is deliberately semantic rather than a mesh dump: Sculta blocks
 * are kept as replayable Sculta-Pipe programs (plus bridge assets); NURBS
 * surfaces are kept as exact rational control nets. Meshes, previews and
 * exports are derived, never the source of truth.
 */

import type { NurbsSurface } from './nurbs/surface.js';
import type { PolygonMesh, SubdivisionScheme } from './subdivision/types.js';
import type { CreaseEdge, SemiSharpEdge } from './subdivision/tagged.js';
import type { HistoryActor, HistoryEntry, Material, Unit } from '../shared/document-types.js';
import type { DesignFeature, DesignIntent } from '../shared/intent-types.js';

export type { HistoryActor, HistoryEntry, Material, Unit } from '../shared/document-types.js';

export const UNIT_SCALE_TO_METERS: Record<Unit, number> = {
  m: 1,
  cm: 0.01,
  mm: 0.001,
  um: 1e-6,
  in: 0.0254,
  ft: 0.3048,
};

export const UNIT_LABEL: Record<Unit, string> = {
  m: 'm',
  cm: 'cm',
  mm: 'mm',
  um: 'µm',
  in: 'in',
  ft: 'ft',
};

export const VALID_UNITS = Object.keys(UNIT_SCALE_TO_METERS) as Unit[];

export interface SubdPart {
  id: string;
  name: string;
  kind: 'subd';
  scheme: SubdivisionScheme;
  /** Compact face-vertex control cage; derived limit/smooth meshes are caches. */
  cage: PolygonMesh;
  /** Infinitely sharp crease edges (undirected current-cage vertex pairs). */
  creaseEdges: CreaseEdge[];
  /** Finite-positive semi-sharp crease edges (undirected current-cage vertex pairs). */
  semiSharpEdges: SemiSharpEdge[];
  /** Corner vertices whose positions stay fixed through refinement. */
  corners: number[];
  /** Non-destructive display refinement level. */
  displayLevel: number;
  /** View/derived-mesh preference: project smooth untagged display vertices to the exact limit surface. */
  limitPreview?: boolean;
  material: Material;
  visible: boolean;
  generator: string;
  createdAt: string;
  updatedAt: string;
}

export interface SurfacePart {
  id: string;
  name: string;
  kind: 'nurbs';
  surface: NurbsSurface;
  material: Material;
  visible: boolean;
  /** Generator label, e.g. loft/sweep/revolve/grid/import. */
  generator: string;
  createdAt: string;
  updatedAt: string;
}

export interface ScultaBlock {
  id: string;
  code: string;
  strict: boolean;
  label: string;
  createdAt: string;
}

export interface ScultaAsset {
  name: string;
  format: 'stl' | 'glb' | 'obj';
  /** Base64 of the binary asset (usually a binary STL surface for the bridge). */
  base64: string;
  byteLength: number;
}

export interface SceneDocument {
  version: 3;
  id: string;
  sessionId: string;
  title: string;
  unit: Unit;
  createdAt: string;
  updatedAt: string;
  revision: number;
  sculta: {
    blocks: ScultaBlock[];
    assets: Record<string, ScultaAsset>;
  };
  surfaces: SurfacePart[];
  subdivisions: SubdPart[];
  /** Named semantic features (e.g. a wheel-arch lip iso-line) referenced by intents. */
  features: DesignFeature[];
  /** Versioned design requirements; never derived only from prose or a render. */
  intents: DesignIntent[];
  history: HistoryEntry[];
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function createDocument(sessionId: string, title = 'Untitled form', unit: Unit = 'mm'): SceneDocument {
  const now = nowIso();
  return {
    version: 3,
    id: `doc_${now.replace(/[^0-9]/g, '').slice(0, 14)}_${Math.random().toString(36).slice(2, 8)}`,
    sessionId,
    title,
    unit,
    createdAt: now,
    updatedAt: now,
    revision: 0,
    sculta: { blocks: [], assets: {} },
    surfaces: [],
    subdivisions: [],
    features: [],
    intents: [],
    history: [],
  };
}

export function cloneDocument(doc: SceneDocument): SceneDocument {
  return structuredClone(doc);
}

export function unitToMeters(unit: Unit): number {
  return UNIT_SCALE_TO_METERS[unit]!;
}

const NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_-]{0,47}$/;

export function isValidName(name: string): boolean {
  return NAME_PATTERN.test(name);
}

export function assertName(name: string, kind = 'name'): string {
  const trimmed = name.trim();
  if (!NAME_PATTERN.test(trimmed)) {
    throw new Error(
      `${kind} "${name}" is invalid: use 1-48 chars, start with a letter or underscore, then letters, digits, "-" or "_"`,
    );
  }
  return trimmed;
}

export function defaultMaterial(index = 0, colorHint?: string): Material {
  const palette = ['#D7F261', '#F3EEE2', '#FF7A59', '#8CE0D0', '#E7B85C', '#B7A6FF'];
  return {
    color: colorHint ?? palette[index % palette.length]!,
    metallic: 0.12,
    roughness: 0.38,
    opacity: 1,
    name: 'tim3d_surface',
  };
}

export function validateMaterial(material: Material): Material {
  const color = /^#[0-9a-fA-F]{6}$/.test(material.color) ? material.color.toUpperCase() : '#D7F261';
  const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, Number.isFinite(x) ? x : lo));
  return {
    color,
    metallic: clamp(material.metallic, 0, 1),
    roughness: clamp(material.roughness, 0, 1),
    opacity: clamp(material.opacity, 0.02, 1),
    ...(material.name ? { name: material.name } : {}),
  };
}

/** Append a history row, trimming old rows while keeping at least the last 80. */
export function pushHistory(doc: SceneDocument, entry: Omit<HistoryEntry, 'id' | 'rev' | 'at'>): HistoryEntry {
  const row: HistoryEntry = {
    id: `h_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    rev: doc.revision,
    at: nowIso(),
    ...entry,
  };
  doc.history.push(row);
  if (doc.history.length > 120) doc.history.splice(0, doc.history.length - 120);
  return row;
}

export function nextRevision(doc: SceneDocument): number {
  doc.revision += 1;
  doc.updatedAt = nowIso();
  return doc.revision;
}

/** Find a surface by tool-facing name (case-sensitive first, then case-insensitive). */
export function findSurfaceByName(doc: SceneDocument, name: string): SurfacePart | undefined {
  const exact = doc.surfaces.find((s) => s.name === name);
  if (exact) return exact;
  const lower = name.toLowerCase();
  return doc.surfaces.find((s) => s.name.toLowerCase() === lower);
}

export function findSurfaceById(doc: SceneDocument, id: string): SurfacePart | undefined {
  return doc.surfaces.find((s) => s.id === id);
}

export function findSubdByName(doc: SceneDocument, name: string): SubdPart | undefined {
  const exact = doc.subdivisions.find((s) => s.name === name);
  if (exact) return exact;
  const lower = name.toLowerCase();
  return doc.subdivisions.find((s) => s.name.toLowerCase() === lower);
}

export function findSubdById(doc: SceneDocument, id: string): SubdPart | undefined {
  return doc.subdivisions.find((s) => s.id === id);
}

/**
 * Reject code that tries to change the document's unit. Sculta treats `units()`
 * as a declaration, but the UI and the NURBS layer interpret every coordinate
 * in the document unit, so silent changes would create mixed-scale scenes.
 */
export function findMismatchedUnitCall(code: string, unit: Unit): string | null {
  const re = /\bunits?\s*\(\s*["'](m|cm|mm|um|in|ft)["']\s*\)/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(code)) !== null) {
    const requested = match[1]!.toLowerCase();
    if (requested !== unit) return requested;
  }
  return null;
}

/** A compact human-readable title suggestion for forms imported from a file. */
export function humanizeName(name: string): string {
  return name
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}
