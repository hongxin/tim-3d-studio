/**
 * StudioCore — the platform-neutral document service shared by the DSH host,
 * the CLI, the MCP bridge and future browser surfaces. It owns undo/redo,
 * transactional Sculta replay, NURBS editing, snapshots and export byte
 * generation. Persistence, local files and WASM engine loading enter through
 * the narrow ports in src/ports/studio.ts.
 */

import type { ScultaEngine, ScultaObservation } from 'sculta-3d';
import {
  assertName,
  cloneDocument,
  createDocument,
  defaultMaterial,
  findMismatchedUnitCall,
  findSubdById,
  findSubdByName,
  findSurfaceById,
  findSurfaceByName,
  isValidName,
  nextRevision,
  nowIso,
  pushHistory,
  unitToMeters,
  validateMaterial,
  VALID_UNITS,
  type HistoryActor,
  type HistoryEntry,
  type Material,
  type SceneDocument,
  type SubdPart,
  type SurfacePart,
  type Unit,
} from '../document.js';
import {
  interpolateSurface,
  loftSurface,
  revolveSurface,
  sweepSurface,
} from '../nurbs/constructors.js';
import {
  cloneSurface,
  insertSurfaceKnot,
  surfaceQuality,
  tessellateSurface,
  validateSurface,
  type NurbsSurface,
} from '../nurbs/surface.js';
import {
  displayToModel,
  isVec2,
  isVec3,
  linspace,
  modelToDisplay,
  stableHash,
  type Vec2,
  type Vec3,
} from '../math.js';
import { publicErrorMessage, redactLocalPaths, ScultaReplayError, Tim3dError } from '../errors.js';
import { ScultaRuntime } from '../sculta/runtime.js';
import { rewriteInstGroupCalls, translateInstGroupCalls } from '../sculta/inst-source.js';
import {
  applyFreeformTransform,
  hasTransformInput,
  parseFreeformTransform,
  pointsCenter,
  type FreeformTransform,
} from '../transform.js';
import { buildDemo, type DemoId } from '../demos.js';
import {
  ASSEMBLY_GUIDE,
  DDG_GUIDE,
  FINISH_GUIDE,
  INTENT_GUIDE,
  NURBS_GUIDE,
  SURFACE_QUALITY_GUIDE,
  SUBD_GUIDE,
  WISH_GUIDE,
  WORKFLOW_GUIDE,
} from '../manual.js';
import {
  buildSnapshot,
  DEFAULT_TESSELLATION,
  isoLineSegments,
} from '../snapshot.js';
import { meshToBinaryStl } from '../geometry/stl.js';
import { analyzeMesh, type MeshAnalysisResult, type MeshAnalysisSummary } from '../ddg/analyze.js';
import { clonePolygonMesh, type PolygonMesh, type SubdivisionScheme } from '../subdivision/types.js';
import { subdivideTagged, validateSubdivisionTags, type CreaseEdge, type SemiSharpEdge, type SubdivisionTags } from '../subdivision/tagged.js';
import { analyzeSubdTopology } from '../subdivision/topology-lint.js';
import { insertRingLoop } from '../subdivision/ring-loop.js';
import {
  assertNoDesignFeaturesOnSurface,
  assertNoDesignIntentsOnFeature,
  buildDesignInspection,
  evaluateDesignReport,
  formatDesignGateError,
  formatDesignInspection,
  normalizeFeatureInput,
  normalizeIntentInput,
  normalizeIntentRevisionInput,
  relevantIntentIds,
  resolveFeatureRef,
  type DesignFeatureInput,
  type DesignIntentInput,
  type DesignIntentRevisionInput,
} from '../intent/engine.js';
import type { DesignFeature, DesignInspection, DesignIntent } from '../../shared/intent-types.js';
import { PolygonTopology } from '../subdivision/topology.js';
import { refineToLimitTriangleMesh, refineToTaggedLimitTriangleMesh, refineToTriangleMesh } from '../subdivision/display.js';
import { analyzeSeams } from '../ddg/seam.js';
import { evaluateLimit, type LimitEvaluation } from '../subdivision/limit.js';
import { analyzeBoundaryToSurface } from '../ddg/boundary-surface.js';
import { analyzeSolidContainment } from '../ddg/containment.js';
import { analyzeNurbsCraft, NURBS_CRAFT_SCHEMA, type NurbsCraftOptions, type NurbsCraftSessionReport } from '../nurbs/craft.js';
import type { DdgLintView, DdgPartError, DdgSessionReport } from '../ddg/session.js';
import { optimizeNurbsSilhouette } from '../diff/nurbs-silhouette-optimize.js';
import { optimizeSubdCageSilhouette } from '../diff/subd-silhouette-optimize.js';
import type { SilhouetteMeshFitView } from '../diff/silhouette-optimize.js';
import type { SilhouetteOptions } from '../diff/silhouette.js';
import { analysisMeshFromStl } from '../mesh/from-stl.js';
import { analysisMeshFromSurface } from '../mesh/from-nurbs.js';
import { analysisMeshFromSubd } from '../mesh/from-subd.js';
import { meshTopologyReport, weldTriangleMesh } from '../geometry/weld.js';
import { parseGlb, type ParsedGlb } from '../geometry/glb.js';
import { hexToRgba } from '../color.js';
import { bytesToBase64, utf8ToBytes } from '../encoding.js';
import { decodePng } from '../image/png.js';
import { buildWishCheck, formatWishCheckReport, type WishCheckReport, type WishFileEvidence } from '../wish/check.js';
import {
  analyzeReviewSheetPng,
  type ReviewSheetAnalysis,
  type ReviewSheetModelMatch,
} from '../wish/review-sheet.js';
import { isWishCategory, isWishFinishStage, WISH_CATEGORY_IDS, WISH_FINISH_STAGES, type WishCategory } from '../wish/categories.js';
import type { StudioPorts } from '../../ports/studio.js';
import type {
  ActionResponse,
  RenderMaterial,
  SolidPartView,
  StudioAction,
  StudioSnapshot,
  SurfaceView,
} from '../../shared/contract.js';
import { build3dm, type RhinoModule } from '../export/rhino3dm.js';
import {
  buildUnifiedGlb,
  renderScultaPreview,
  type ExportOptions,
  type ExportTessellation,
  type PreviewOptions,
  type PreviewResult,
} from '../export/exporters.js';
import { buildPovScene } from '../export/povray.js';

export interface StudioTessellation {
  uPerSpan: number;
  vPerSpan: number;
  maxSamples: number;
}

export interface StudioCoreOptions {
  /** Host adapters for persistence, file targets and WASM engines. */
  ports: StudioPorts;
  /** Base title for fresh documents. */
  title?: string;
  /** Default agent-facing rendering options. */
  tessellation?: StudioTessellation;
}

export interface SessionEvent {
  sessionId: string;
  revision: number;
  actor: HistoryActor;
  action: string;
  label: string;
  at: string;
}

export interface WishCheckOptions {
  category?: string;
  caseId?: string;
  prompt?: string;
  finishStage?: string;
  finishNote?: string;
  renderPath?: string;
  multiviewPath?: string;
  exportPath?: string;
  expectedUnit?: string;
  expectedMaxDimension?: number | string;
  tolerancePercent?: number | string;
  /** Optional path for a machine-readable wishcheck JSON manifest. */
  path?: string;
}

export interface WishCheckResult {
  report: WishCheckReport;
  text: string;
  manifestPath?: string;
}

export interface FreeformCreateInput {
  name: string;
  kind: 'grid' | 'loft' | 'sweep' | 'revolve';
  grid?: unknown;
  sections?: unknown;
  profile?: unknown;
  path?: unknown;
  angleDeg?: number;
  closedSections?: boolean;
  closedProfile?: boolean;
  vSamples?: number;
  pathSamples?: number;
  color?: string;
  metallic?: number;
  roughness?: number;
  opacity?: number;
}

const MAX_GROUP_PATH_LENGTH = 240;
const MAX_GROUP_DEPTH = 16;

/** Validate a Sculta group path. The empty path denotes the scene root. */
function normalizeGroupPath(raw: unknown, options: { allowRoot: boolean }): string {
  if (typeof raw !== 'string') throw new Tim3dError('Group path must be a string');
  const group = raw.trim();
  if (!group) {
    if (options.allowRoot) return '';
    throw new Tim3dError('Group path is required');
  }
  if (group.length > MAX_GROUP_PATH_LENGTH) {
    throw new Tim3dError(`Group path is too long (limit ${MAX_GROUP_PATH_LENGTH} characters)`);
  }
  if (/[\u0000-\u001f\u007f]/.test(group)) {
    throw new Tim3dError('Group path must not contain control characters');
  }
  const segments = group.split('/');
  if (segments.length > MAX_GROUP_DEPTH) {
    throw new Tim3dError(`Group path is too deep (limit ${MAX_GROUP_DEPTH} segments)`);
  }
  if (segments.some((segment) => !segment || segment !== segment.trim() || segment === '.' || segment === '..')) {
    throw new Tim3dError(`Invalid group path "${group}": use non-empty names separated by "/"`);
  }
  return group;
}

function scultaString(value: string): string {
  return JSON.stringify(value) ?? '""';
}

function groupCall(path: string, names: readonly string[]): string {
  return `group(${scultaString(path)}, [${names.map(scultaString).join(', ')}])`;
}

type GroupPivotSpec =
  | { kind: 'origin' | 'center' | 'base' }
  | { kind: 'point'; point: [number, number, number] };

function parseGroupPivotSpec(raw: unknown): GroupPivotSpec {
  if (typeof raw === 'string') {
    const value = raw.trim().toLowerCase();
    if (value === 'origin' || value === 'center' || value === 'base') return { kind: value };
    const candidate = value.replace(/^\(/, '').replace(/\)$/, '');
    const parts = candidate.split(',').map((part) => part.trim());
    if (parts.length === 3 && parts.every((part) => part !== '' && Number.isFinite(Number(part)))) {
      return { kind: 'point', point: [Number(parts[0]), Number(parts[1]), Number(parts[2])] };
    }
  } else if (Array.isArray(raw) && raw.length === 3 && raw.every((value) => Number.isFinite(Number(value)))) {
    return { kind: 'point', point: [Number(raw[0]), Number(raw[1]), Number(raw[2])] };
  }
  throw new Tim3dError('Group pivot must be "origin", "center", "base", or a point [x, y, z] / "x, y, z"');
}

function groupPivotLiteral(spec: GroupPivotSpec): string {
  return spec.kind === 'point'
    ? `(${spec.point.map((value) => fmtNum(value, 6)).join(', ')})`
    : scultaString(spec.kind);
}

function groupPivotCall(path: string, spec: GroupPivotSpec): string {
  return `group(${scultaString(path)}, [], pivot=${groupPivotLiteral(spec)})`;
}

function groupPivotLabel(spec: GroupPivotSpec): string {
  return spec.kind === 'point'
    ? `(${spec.point.map((value) => fmtNum(value, 3)).join(', ')})`
    : spec.kind;
}

function withinGroup(path: string, groupPath: string | undefined): boolean {
  return groupPath === path || (groupPath?.startsWith(`${path}/`) ?? false);
}

function parseGroupTranslationVector(raw: unknown): Vec3 {
  if (raw === undefined || raw === null || raw === '') {
    throw new Tim3dError('Group translation requires a vector [x, y, z] or "x, y, z"');
  }
  const spec = parseGroupPivotSpec(raw);
  if (spec.kind !== 'point') {
    throw new Tim3dError('Group translation requires a vector [x, y, z] or "x, y, z"');
  }
  return spec.point;
}

function parseGroupRotationVector(raw: unknown): Vec3 {
  if (raw === undefined || raw === null || raw === '') {
    throw new Tim3dError('Group rotation requires angles [x, y, z] or "x, y, z" in degrees');
  }
  const spec = parseGroupPivotSpec(raw);
  if (spec.kind !== 'point') {
    throw new Tim3dError('Group rotation requires angles [x, y, z] or "x, y, z" in degrees');
  }
  return spec.point;
}

function parseGroupScale(raw: unknown): Vec3 {
  const invalid = (): Tim3dError =>
    new Tim3dError('Group scale requires a positive factor or a vector [sx, sy, sz] / "sx, sy, sz"');
  if (raw === undefined || raw === null) throw invalid();
  let factors: Vec3;
  if (typeof raw === 'number') {
    factors = [raw, raw, raw];
  } else if (typeof raw === 'string') {
    const text = raw.trim();
    if (text === '') throw invalid();
    if (!text.includes(',')) {
      const value = Number(text.replace(/^\(/, '').replace(/\)$/, '').trim());
      if (!Number.isFinite(value)) throw invalid();
      factors = [value, value, value];
    } else {
      let spec: GroupPivotSpec;
      try {
        spec = parseGroupPivotSpec(raw);
      } catch {
        throw invalid();
      }
      if (spec.kind !== 'point') throw invalid();
      factors = spec.point;
    }
  } else if (Array.isArray(raw) && raw.length === 3) {
    const spec = parseGroupPivotSpec(raw);
    if (spec.kind !== 'point') throw invalid();
    factors = spec.point;
  } else {
    throw invalid();
  }
  if (factors.some((value) => !Number.isFinite(value) || value <= 0)) {
    throw new Tim3dError('Group scale factors must be finite and greater than zero');
  }
  return factors;
}

function glbPartCenters(parsed: ParsedGlb): Map<string, Vec3> {
  const centers = new Map<string, Vec3>();
  for (const part of parsed.parts) {
    const min: Vec3 = [Infinity, Infinity, Infinity];
    const max: Vec3 = [-Infinity, -Infinity, -Infinity];
    let hasPoint = false;
    for (const primitive of part.primitives) {
      for (let index = 0; index + 2 < primitive.positions.length; index += 3) {
        for (let axis = 0; axis < 3; axis++) {
          const value = primitive.positions[index + axis]!;
          min[axis] = Math.min(min[axis]!, value);
          max[axis] = Math.max(max[axis]!, value);
        }
        hasPoint = true;
      }
    }
    if (hasPoint) centers.set(part.name, [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2]);
  }
  return centers;
}

function vec3Close(actual: Vec3, expected: Vec3, tolerance: number): boolean {
  return actual.every((value, index) => Math.abs(value - expected[index]!) <= tolerance);
}

function rgbaImagesEqual(
  left: { width: number; height: number; rgba: Uint8Array },
  right: { width: number; height: number; rgba: Uint8Array },
): boolean {
  if (left.width !== right.width || left.height !== right.height || left.rgba.length !== right.rgba.length) return false;
  for (let index = 0; index < left.rgba.length; index++) {
    if (left.rgba[index] !== right.rgba[index]) return false;
  }
  return true;
}

function summarizeNodeNames(names: readonly string[]): string {
  const sorted = [...new Set(names)].sort((left, right) => left.localeCompare(right));
  return sorted.length <= 8
    ? sorted.join(', ')
    : `${sorted.slice(0, 8).join(', ')}, … ${sorted.length - 8} more`;
}

export interface FreeformEditOp {
  op: 'set_point' | 'set_weight' | 'insert_knot' | 'set_material' | 'set_visible' | 'transform';
  translate?: unknown;
  rotateDeg?: unknown;
  scale?: unknown;
  pivot?: unknown;
  i?: number;
  j?: number;
  point?: unknown;
  weight?: number;
  direction?: 'u' | 'v';
  value?: number;
  times?: number;
  color?: string;
  metallic?: number;
  roughness?: number;
  opacity?: number;
  visible?: boolean;
}

export interface SilhouetteFitViewInput {
  right?: unknown;
  up?: unknown;
  targets?: unknown;
  weight?: unknown;
  scale?: unknown;
  offset?: unknown;
}

export interface SilhouetteFitInput {
  name: string;
  views: unknown;
  apply?: boolean;
  samplesPerEdge?: unknown;
  includeBoundary?: unknown;
  cotanWeight?: unknown;
  /** NURBS-only: optimize control-point positions (default true). */
  optimizeControlPoints?: unknown;
  /** NURBS-only: optimize non-anchor weights (default false). */
  optimizeWeights?: unknown;
  weightAnchor?: unknown;
  uSamples?: unknown;
  vSamples?: unknown;
  maxIterations?: unknown;
  initialStep?: unknown;
  maxBacktracks?: unknown;
}

export interface SilhouetteFitResult {
  kind: 'nurbs' | 'subdivision';
  partName: string;
  applied: boolean;
  initialEnergy: number;
  finalEnergy: number;
  viewCount: number;
  iterations: number;
  reason: string;
  revision: number;
  summary: string;
}

export interface SubdCreateInput {
  name: string;
  scheme?: unknown;
  vertices?: unknown;
  faces?: unknown;
  displayLevel?: number;
  limitPreview?: boolean;
  color?: string;
  metallic?: number;
  roughness?: number;
  opacity?: number;
  creaseEdges?: unknown;
  semiSharpEdges?: unknown;
  corners?: unknown;
}

export type SubdEditOp =
  | { op: 'set_point'; i?: number; point?: unknown }
  | { op: 'subdivide_cage'; levels?: number }
  | { op: 'insert_ring_loop'; edge?: unknown; offset?: number; flip?: boolean }
  | { op: 'set_creases'; edges?: unknown }
  | { op: 'set_semi_sharp'; semiSharpEdges?: unknown }
  | { op: 'set_corners'; corners?: unknown }
  | { op: 'set_display_level'; level?: number }
  | { op: 'set_limit_preview'; limitPreview?: unknown }
  | { op: 'set_material'; color?: string; metallic?: number; roughness?: number; opacity?: number }
  | { op: 'set_visible'; visible?: boolean }
  | { op: 'transform'; translate?: unknown; rotateDeg?: unknown; scale?: unknown; pivot?: unknown };

export interface SubdEditInput {
  name: string;
  ops: SubdEditOp[];
  actor?: HistoryActor;
}

export type ExportFormat = 'glb' | '3dm' | 'pov' | 'png' | 'step' | 'stl' | 'obj' | '3mf' | 'svg';

const FORMAT_ALIASES: Record<string, ExportFormat> = {
  glb: 'glb',
  gltf: 'glb',
  '3dm': '3dm',
  pov: 'pov',
  povray: 'pov',
  png: 'png',
  pngs: 'png',
  step: 'step',
  stp: 'step',
  stl: 'stl',
  obj: 'obj',
  '3mf': '3mf',
  svg: 'svg',
};

const FORMAT_EXT: Record<ExportFormat, string> = {
  glb: '.glb',
  '3dm': '.3dm',
  pov: '.pov',
  png: '.png',
  step: '.step',
  stl: '.stl',
  obj: '.obj',
  '3mf': '.3mf',
  svg: '.svg',
};

const FORMAT_MIME: Record<ExportFormat, string> = {
  glb: 'model/gltf-binary',
  '3dm': 'model/vnd.3dm',
  pov: 'text/plain',
  png: 'image/png',
  step: 'model/step',
  stl: 'model/stl',
  obj: 'text/plain',
  '3mf': 'model/3mf',
  svg: 'image/svg+xml',
};

function normalizeFormat(raw: string): ExportFormat {
  const key = String(raw ?? '').toLowerCase().replace(/^\./, '');
  const format = FORMAT_ALIASES[key];
  if (!format) throw new Tim3dError(`Unsupported export format "${raw}" (use glb, 3dm, pov, png, step, stl, obj, 3mf, svg)`);
  return format;
}

function normalizeFormatFromExtension(extRaw: string): ExportFormat | null {
  const ext = extRaw.toLowerCase();
  for (const [format, e] of Object.entries(FORMAT_EXT) as Array<[ExportFormat, string]>) {
    if (ext === e) return format;
  }
  if (ext === '.stp') return 'step';
  return null;
}

function normalizeExportTessellation(input: ExportTessellation | undefined): StudioTessellation | undefined {
  if (!input) return undefined;
  const { uPerSpan, vPerSpan, maxSamples } = input;
  if (!Number.isInteger(uPerSpan) || uPerSpan < 1 || uPerSpan > 64) {
    throw new Tim3dError('Export tessellation uPerSpan must be an integer from 1 through 64');
  }
  if (!Number.isInteger(vPerSpan) || vPerSpan < 1 || vPerSpan > 64) {
    throw new Tim3dError('Export tessellation vPerSpan must be an integer from 1 through 64');
  }
  if (!Number.isInteger(maxSamples) || maxSamples < 8 || maxSamples > 512) {
    throw new Tim3dError('Export tessellation maxSamples must be an integer from 8 through 512');
  }
  return { uPerSpan, vPerSpan, maxSamples };
}

function sanitizeFilePart(text: string): string {
  return text
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'form';
}

export interface ExportResult {
  path: string;
  format: string;
  bytes: number;
  warnings: string[];
}


export interface SessionState {
  doc: SceneDocument;
  undo: SceneDocument[];
  redo: SceneDocument[];
  runtime: ScultaRuntime | null;
  runtimeStamp: string | null;
  snapshot: StudioSnapshot | null;
  subscribers: Set<(event: SessionEvent) => void>;
  transientBase: SceneDocument | null;
  transientMeta: { action: string; label: string; actor: HistoryActor } | null;
  lastError?: string;
}

function assertSessionId(sessionId: string): string {
  if (typeof sessionId !== 'string' || sessionId.length === 0 || sessionId.length > 200 || /[\u0000-\u001f]/.test(sessionId)) {
    throw new Tim3dError('Invalid session id');
  }
  return sessionId;
}

type ControlEditMode = 'single' | 'transient' | 'commit' | 'cancel';

function controlEditMode(value: unknown): ControlEditMode {
  if (value === undefined) return 'single';
  if (value === 'single' || value === 'transient' || value === 'commit' || value === 'cancel') return value;
  throw new Tim3dError('mode must be "single", "transient", "commit" or "cancel"');
}

function assertNoTransientEdit(session: SessionState, operation: string): void {
  if (session.transientBase) {
    throw new Tim3dError(`A transient control-point edit is in progress; commit or cancel it before ${operation}.`);
  }
}

function randomId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

function surfaceKindLabel(kind: string): string {
  return kind === 'grid' ? 'unsafe' : kind;
}

function fmtNum(n: number, digits = 2): string {
  return Number.isFinite(n) ? n.toFixed(digits).replace(/\.?0+$/, '') : 'NaN';
}

interface BridgeBakeAttempt {
  label: string;
  code: string;
  thickness?: number;
}

function bridgeThicknessAttempts(initial: number, allowAuto: boolean): number[] {
  if (!Number.isFinite(initial) || initial <= 0) throw new Tim3dError('Bake thickness must be finite and > 0');
  if (!allowAuto) return [initial];
  const values = [initial, initial / 2, initial / 4, initial / 8].filter((value) => value > 0);
  return values.filter((value, index) => values.findIndex((other) => Math.abs(other - value) < 1e-12) === index);
}

function bridgeSolidCode(
  solidName: string,
  assetName: string,
  material: Material,
  thickness?: number,
): string {
  const rgba = hexToRgba(material.color, material.opacity);
  const color = `${fmtNum(rgba[0], 4)}, ${fmtNum(rgba[1], 4)}, ${fmtNum(rgba[2], 4)}`;
  const lines = [`${solidName} = load("${assetName}")`];
  if (thickness !== undefined) lines.push(`  | solidify(${fmtNum(thickness, 4)})`);
  lines.push(
    `  | mat("tim3d_baked_${solidName}", color=(${color}), alpha=${fmtNum(material.opacity, 3)}, metallic=${fmtNum(material.metallic, 3)}, roughness=${fmtNum(material.roughness, 3)})`,
  );
  return lines.join('\n');
}

function summarizeSurface(surface: NurbsSurface): string {
  return `${surface.controlPoints.length}×${surface.controlPoints[0]!.length} net, U/V deg ${surface.degreeU}/${surface.degreeV}`;
}

function asVec3Array(value: unknown, label: string, minCount = 2): Vec3[] {
  if (!Array.isArray(value) || value.length < minCount) throw new Tim3dError(`${label} needs at least ${minCount} [x,y,z] points`);
  return value.map((p, i) => {
    if (!isVec3(p)) throw new Tim3dError(`${label}[${i}] must be a finite [x,y,z] triple`);
    return [p[0], p[1], p[2]] as Vec3;
  });
}

function asVec2Array(value: unknown, label: string, minCount = 2): Vec2[] {
  if (!Array.isArray(value) || value.length < minCount) throw new Tim3dError(`${label} needs at least ${minCount} [x,y] points`);
  return value.map((p, i) => {
    if (!isVec2(p)) throw new Tim3dError(`${label}[${i}] must be a finite [x,y] pair`);
    return [p[0], p[1]] as Vec2;
  });
}

function asGrid(value: unknown, label: string): Vec3[][] {
  if (!Array.isArray(value) || value.length < 2) throw new Tim3dError(`${label} needs at least two rows`);
  return value.map((row, i) => asVec3Array(row, `${label}[${i}]`, 2));
}

const MAX_SUBD_CAGE_VERTICES = 32_000;
const MAX_SUBD_CAGE_FACES = 32_000;
const MAX_SUBD_DISPLAY_LEVEL = 4;
const MAX_SUBD_DISPLAY_FACES = 300_000;

function asSubdScheme(value: unknown): SubdivisionScheme {
  if (value === 'catmull-clark' || value === 'loop') return value;
  throw new Tim3dError('subdivision scheme must be "catmull-clark" or "loop"');
}

function asSubdDisplayLevel(value: unknown, fallback = 2): number {
  if (value === undefined) return fallback;
  const level = Number(value);
  if (!Number.isInteger(level) || level < 0 || level > MAX_SUBD_DISPLAY_LEVEL) {
    throw new Tim3dError(`Subdivision displayLevel must be an integer from 0 through ${MAX_SUBD_DISPLAY_LEVEL}`);
  }
  return level;
}

function asSubdVertices(value: unknown): Vec3[] {
  if (!Array.isArray(value) || value.length < 3) throw new Tim3dError('subdivision vertices must be an array of at least 3 finite [x,y,z] triples');
  if (value.length > MAX_SUBD_CAGE_VERTICES) throw new Tim3dError(`Subdivision cage is too large (${value.length} vertices; limit ${MAX_SUBD_CAGE_VERTICES})`);
  return value.map((point, index) => {
    if (!isVec3(point)) throw new Tim3dError(`subdivision vertices[${index}] must be a finite [x,y,z] triple`);
    return [point[0], point[1], point[2]] as Vec3;
  });
}

function asSubdFaces(value: unknown, vertexCount: number): number[][] {
  if (!Array.isArray(value) || value.length === 0) throw new Tim3dError('subdivision faces must be a non-empty array of index loops');
  if (value.length > MAX_SUBD_CAGE_FACES) throw new Tim3dError(`Subdivision cage is too large (${value.length} faces; limit ${MAX_SUBD_CAGE_FACES})`);
  return value.map((face, faceIndex) => {
    if (!Array.isArray(face) || face.length < 3) throw new Tim3dError(`subdivision faces[${faceIndex}] needs at least three vertices`);
    return face.map((vertex, corner) => {
      if (!Number.isInteger(vertex) || vertex < 0 || vertex >= vertexCount) {
        throw new Tim3dError(`subdivision faces[${faceIndex}][${corner}] is not a valid vertex index`);
      }
      return vertex;
    });
  });
}

function asSubdEdge(value: unknown, label: string): CreaseEdge {
  if (!Array.isArray(value) || value.length !== 2) throw new Tim3dError(`${label} must be an [i,j] pair`);
  const a = Number(value[0]);
  const b = Number(value[1]);
  if (!Number.isInteger(a) || !Number.isInteger(b)) throw new Tim3dError(`${label} must contain integer vertex indices`);
  if (a === b) throw new Tim3dError(`${label} needs two distinct vertex indices`);
  return [a, b];
}

function subdEdgeKey(edge: readonly [number, number]): string {
  return edge[0] < edge[1] ? `${edge[0]}:${edge[1]}` : `${edge[1]}:${edge[0]}`;
}

function asSubdCreaseEdges(value: unknown): CreaseEdge[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Tim3dError('subdivision creaseEdges must be an array of [i,j] pairs');
  return value.map((raw, index) => {
    if (!Array.isArray(raw) || raw.length !== 2) throw new Tim3dError(`subdivision creaseEdges[${index}] must be an [i,j] pair`);
    const a = Number(raw[0]);
    const b = Number(raw[1]);
    if (!Number.isInteger(a) || !Number.isInteger(b)) throw new Tim3dError(`subdivision creaseEdges[${index}] must contain integer vertex indices`);
    return [a, b] as CreaseEdge;
  });
}

function asSubdCorners(value: unknown): number[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Tim3dError('subdivision corners must be an array of vertex indices');
  return value.map((raw, index) => {
    const corner = Number(raw);
    if (!Number.isInteger(corner)) throw new Tim3dError(`subdivision corners[${index}] must be an integer vertex index`);
    return corner;
  });
}

function asSubdSemiSharpEdges(value: unknown): SemiSharpEdge[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Tim3dError('subdivision semiSharpEdges must be an array of {edge:[i,j], sharpness}');
  return value.map((raw, index) => {
    if (!raw || typeof raw !== 'object') throw new Tim3dError(`subdivision semiSharpEdges[${index}] must be an object`);
    const candidate = raw as { edge?: unknown; sharpness?: unknown };
    if (!Array.isArray(candidate.edge) || candidate.edge.length !== 2) throw new Tim3dError(`subdivision semiSharpEdges[${index}].edge must be an [i,j] pair`);
    const a = Number(candidate.edge[0]);
    const b = Number(candidate.edge[1]);
    if (!Number.isInteger(a) || !Number.isInteger(b)) throw new Tim3dError(`subdivision semiSharpEdges[${index}] must contain integer vertex indices`);
    const sharpness = Number(candidate.sharpness);
    if (!Number.isFinite(sharpness)) throw new Tim3dError(`subdivision semiSharpEdges[${index}].sharpness must be finite`);
    return { edge: [a, b] as CreaseEdge, sharpness };
  });
}

function asSubdTags(cage: PolygonMesh, creaseEdgesValue: unknown, semiSharpEdgesValue: unknown, cornersValue: unknown): SubdivisionTags {
  try {
    return validateSubdivisionTags(cage, {
      creaseEdges: asSubdCreaseEdges(creaseEdgesValue),
      semiSharpEdges: asSubdSemiSharpEdges(semiSharpEdgesValue),
      corners: asSubdCorners(cornersValue),
    });
  } catch (error) {
    throw new Tim3dError(`Invalid subdivision crease/corner tags: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function asSilhouetteViews(value: unknown): SilhouetteMeshFitView[] {
  if (!Array.isArray(value) || value.length === 0) throw new Tim3dError('silhouette views must be a non-empty array');
  if (value.length > 32) throw new Tim3dError('silhouette views are limited to 32 entries');
  return value.map((raw, index) => {
    if (!raw || typeof raw !== 'object') throw new Tim3dError(`silhouette views[${index}] must be an object`);
    const view = raw as SilhouetteFitViewInput;
    if (!isVec3(view.right) || !isVec3(view.up)) {
      throw new Tim3dError(`silhouette views[${index}].right and .up must be finite [x,y,z] vectors`);
    }
    if (!Array.isArray(view.targets) || view.targets.length === 0) {
      throw new Tim3dError(`silhouette views[${index}].targets must be a non-empty array of [u,v] pairs`);
    }
    if (view.targets.length > 50_000) throw new Tim3dError(`silhouette views[${index}].targets is too large`);
    const targets = asVec2Array(view.targets, `silhouette views[${index}].targets`, 1);
    const camera: SilhouetteMeshFitView['camera'] = {
      right: [view.right[0], view.right[1], view.right[2]] as Vec3,
      up: [view.up[0], view.up[1], view.up[2]] as Vec3,
    };
    if (view.scale !== undefined) {
      const scale = Number(view.scale);
      if (!Number.isFinite(scale) || scale === 0) throw new Tim3dError(`silhouette views[${index}].scale must be finite and nonzero`);
      camera.scale = scale;
    }
    if (view.offset !== undefined) {
      if (!isVec2(view.offset)) throw new Tim3dError(`silhouette views[${index}].offset must be a finite [u,v] pair`);
      camera.offset = [view.offset[0], view.offset[1]];
    }
    const result: SilhouetteMeshFitView = { camera, targets };
    if (view.weight !== undefined) {
      const weight = Number(view.weight);
      if (!Number.isFinite(weight) || weight < 0) throw new Tim3dError(`silhouette views[${index}].weight must be finite and non-negative`);
      result.weight = weight;
    }
    return result;
  });
}

function asSilhouetteOptions(input: SilhouetteFitInput): SilhouetteOptions {
  const options: SilhouetteOptions = {};
  if (input.samplesPerEdge !== undefined) {
    const samples = Number(input.samplesPerEdge);
    if (!Number.isInteger(samples) || samples < 1 || samples > 8) throw new Tim3dError('silhouette samplesPerEdge must be an integer from 1 through 8');
    options.samplesPerEdge = samples;
  }
  if (input.includeBoundary !== undefined) {
    if (typeof input.includeBoundary !== 'boolean') throw new Tim3dError('silhouette includeBoundary must be a boolean');
    options.includeBoundary = input.includeBoundary;
  }
  return options;
}

function asSilhouetteIterations(input: SilhouetteFitInput): number | undefined {
  if (input.maxIterations === undefined) return undefined;
  const iterations = Number(input.maxIterations);
  if (!Number.isInteger(iterations) || iterations < 1 || iterations > 10_000) throw new Tim3dError('silhouette maxIterations must be an integer from 1 through 10000');
  return iterations;
}

function asSilhouetteInitialStep(input: SilhouetteFitInput): number | undefined {
  if (input.initialStep === undefined) return undefined;
  const step = Number(input.initialStep);
  if (!Number.isFinite(step) || step <= 0) throw new Tim3dError('silhouette initialStep must be finite and positive');
  return step;
}

function asSilhouetteMaxBacktracks(input: SilhouetteFitInput): number | undefined {
  if (input.maxBacktracks === undefined) return undefined;
  const backtracks = Number(input.maxBacktracks);
  if (!Number.isInteger(backtracks) || backtracks < 1 || backtracks > 1000) throw new Tim3dError('silhouette maxBacktracks must be an integer from 1 through 1000');
  return backtracks;
}

function asSilhouetteCotanWeight(input: SilhouetteFitInput): number | undefined {
  if (input.cotanWeight === undefined) return undefined;
  const weight = Number(input.cotanWeight);
  if (!Number.isFinite(weight) || weight < 0) throw new Tim3dError('silhouette cotanWeight must be finite and non-negative');
  return weight;
}

function asSilhouetteSampleCount(value: unknown, label: string): number | undefined {
  if (value === undefined) return undefined;
  const count = Number(value);
  if (!Number.isInteger(count) || count < 2 || count > 512) throw new Tim3dError(`silhouette ${label} must be an integer from 2 through 512`);
  return count;
}

function estimateSubdFaces(cage: PolygonMesh, scheme: SubdivisionScheme, level: number): number {
  if (scheme === 'loop') return cage.faces.length * 4 ** level;
  if (level === 0) return cage.faces.length;
  let faces = cage.faces.reduce((sum, face) => sum + face.length, 0);
  for (let extra = 2; extra <= level; extra++) faces *= 4;
  return faces;
}

function validateSubdCage(cage: PolygonMesh, scheme: SubdivisionScheme, displayLevel: number): PolygonTopology {
  if (scheme === 'loop' && cage.faces.some((face) => face.length !== 3)) {
    throw new Tim3dError('Loop subdivision requires a triangle cage');
  }
  let topology: PolygonTopology;
  try {
    topology = new PolygonTopology(cage);
  } catch (error) {
    throw new Tim3dError(`Invalid subdivision cage: ${error instanceof Error ? error.message : String(error)}`);
  }
  const estimated = estimateSubdFaces(cage, scheme, displayLevel);
  if (estimated > MAX_SUBD_DISPLAY_FACES) {
    throw new Tim3dError(`Subdivision display would contain about ${estimated} faces (limit ${MAX_SUBD_DISPLAY_FACES}); lower displayLevel or the cage complexity`);
  }
  return topology;
}

function clamp01(x: number, fallback: number): number {
  return Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : fallback;
}

export class StudioCore {
  readonly tessellation: StudioTessellation;
  private readonly ports: StudioPorts;
  private readonly defaultTitle: string;
  private readonly sessions = new Map<string, SessionState>();
  private engine: ScultaEngine | null = null;
  private enginePromise: Promise<ScultaEngine> | null = null;
  private rhinoPromise: Promise<RhinoModule> | null = null;

  constructor(options: StudioCoreOptions) {
    this.ports = options.ports;
    this.defaultTitle = options.title ?? 'Untitled form';
    this.tessellation = options.tessellation ?? { ...DEFAULT_TESSELLATION };
    this.ports.documents.ensure();
    this.ports.files.ensure();
  }

  async ensureEngine(): Promise<ScultaEngine> {
    if (this.engine) return this.engine;
    if (!this.enginePromise) this.enginePromise = this.ports.engines.sculta();
    try {
      this.engine = await this.enginePromise;
      return this.engine;
    } catch (error) {
      this.enginePromise = null;
      throw error;
    }
  }

  /** If the model needs syntax help, it can request these references on demand. */
  async referenceText(topicRaw = 'workflow'): Promise<string> {
    const topic = String(topicRaw || 'workflow').trim().toLowerCase();
    if (topic === 'nurbs') return NURBS_GUIDE;
    if (topic === 'intent' || topic === 'intents' || topic === 'design-intent' || topic === 'design') return INTENT_GUIDE;
    if (topic === 'ddg' || topic === 'mesh') return DDG_GUIDE;
    if (topic === 'subd' || topic === 'subdivision') return SUBD_GUIDE;
    if (topic === 'wish' || topic === 'wishcheck' || topic === 'wish-mode') return WISH_GUIDE;
    if (topic === 'assembly' || topic === 'instancing' || topic === 'scene') return ASSEMBLY_GUIDE;
    if (topic === 'finish' || topic === 'pov' || topic === 'povray' || topic === 'offline-render') return FINISH_GUIDE;
    if (topic === 'surface-quality' || topic === 'surface' || topic === 'class-a' || topic === 'classa' || topic === 'reflection-lines') return SURFACE_QUALITY_GUIDE;
    if (topic === 'workflow' || topic === 'tools') return WORKFLOW_GUIDE;
    const engine = await this.ensureEngine();
    if (topic === 'sculta' || topic === 'solid' || topic === 'sculta-pipe') return engine.spec({ dialect: 'pipe' });
    if (topic.startsWith('sculta:')) {
      const sub = topic.slice('sculta:'.length);
      try {
        return engine.specTopic(sub);
      } catch (error) {
        throw new Tim3dError(`Unknown Sculta topic "${sub}"`);
      }
    }
    throw new Tim3dError('Unknown reference topic (use workflow, intents, wish, nurbs, subd, ddg, assembly, finish, surface-quality, sculta, or sculta:<topic>)');
  }

  async ensureRhino(): Promise<RhinoModule> {
    if (!this.rhinoPromise) {
      this.rhinoPromise = this.ports.engines.rhino().catch((error) => {
        this.rhinoPromise = null;
        throw error;
      });
    }
    return this.rhinoPromise;
  }

  /** Load (or create) a session. Synchronous; callers await engine when needed. */
  getSession(sessionIdRaw: string): SessionState {
    const sessionId = assertSessionId(sessionIdRaw);
    let session = this.sessions.get(sessionId);
    if (session) return session;
    let doc: SceneDocument | undefined;
    let warning: string | undefined;
    const reasonOf = (error: unknown): string => publicErrorMessage(error);
    const corrupt = (error: unknown): void => {
      const reason = reasonOf(error);
      warning = `Could not read saved state (${reason}); starting a new document.`;
      try {
        this.ports.documents.quarantine?.(sessionId, reason);
      } catch {
        // Best effort preservation only.
      }
    };
    try {
      const rawText = this.ports.documents.read(sessionId);
      if (rawText !== undefined) {
        try {
          const raw: any = JSON.parse(rawText);
          if (
            !raw ||
            (raw.version !== 1 && raw.version !== 2 && raw.version !== 3) ||
            !Array.isArray(raw.surfaces) ||
            !raw.sculta ||
            !Array.isArray(raw.sculta.blocks) ||
            typeof raw.sculta.assets !== 'object'
          ) {
            throw new Error('unsupported or incomplete document schema');
          }
          // v1 documents predate the SubdPart collection. Accept them and
          // supply an empty collection; the upgraded shape is written on the
          // next persist. No semantic data is invented.
          if (!Array.isArray(raw.subdivisions)) raw.subdivisions = [];
          for (const subd of raw.subdivisions) {
            if (!subd || typeof subd !== 'object') continue;
            if (!Array.isArray(subd.creaseEdges)) subd.creaseEdges = [];
            if (!Array.isArray(subd.semiSharpEdges)) subd.semiSharpEdges = [];
            if (!Array.isArray(subd.corners)) subd.corners = [];
            if (typeof subd.limitPreview !== 'boolean') subd.limitPreview = false;
          }
          // Version 3 adds named design features and versioned intents. Older
          // documents predate the design layer; no semantic data is invented.
          if (raw.features === undefined) raw.features = [];
          if (!Array.isArray(raw.features)) throw new Error('features must be an array');
          if (raw.intents === undefined) raw.intents = [];
          if (!Array.isArray(raw.intents)) throw new Error('intents must be an array');
          raw.version = 3;
          if (raw.sessionId !== sessionId) raw.sessionId = sessionId;
          if (!Array.isArray(raw.history)) raw.history = [];
          if (!raw.unit || !(raw.unit in { m: 1, cm: 1, mm: 1, um: 1, in: 1, ft: 1 })) raw.unit = 'mm';
          if (typeof raw.revision !== 'number') raw.revision = 0;
          if (typeof raw.title !== 'string') raw.title = this.defaultTitle;
          doc = raw;
        } catch (error) {
          corrupt(error);
        }
      }
    } catch (error) {
      corrupt(error);
    }
    if (!doc) doc = createDocument(sessionId, this.defaultTitle, 'mm');
    session = {
      doc,
      undo: [],
      redo: [],
      runtime: null,
      runtimeStamp: null,
      snapshot: null,
      subscribers: new Set(),
      transientBase: null,
      transientMeta: null,
      ...(warning ? { lastError: warning } : {}),
    };
    this.sessions.set(sessionId, session);
    this.safePersist(session);
    return session;
  }

  private safePersist(session: SessionState): void {
    try {
      this.ports.documents.write(session.doc.sessionId, JSON.stringify(session.doc));
    } catch (error) {
      session.lastError = `State persistence failed: ${publicErrorMessage(error)}`;
    }
  }

  private scultaStamp(doc: SceneDocument): string {
    return JSON.stringify({
      unit: doc.unit,
      blocks: doc.sculta.blocks.map((b) => [b.id, b.strict, b.code]),
      assets: Object.entries(doc.sculta.assets).map(([name, a]) => [name, a.byteLength, stableHash(a.base64)]),
    });
  }

  private async ensureRuntime(session: SessionState): Promise<ScultaRuntime | null> {
    // A NURBS-only document does not need the WASM solid engine at all. This
    // keeps pure-surface sessions fast and lets a headless core test use mock
    // engine ports until the first solid block is added.
    if (session.doc.sculta.blocks.length === 0 && Object.keys(session.doc.sculta.assets).length === 0) {
      session.runtime?.free();
      session.runtime = null;
      session.runtimeStamp = null;
      return null;
    }
    const stamp = this.scultaStamp(session.doc);
    if (session.runtime && session.runtimeStamp === stamp) return session.runtime;
    let engine: ScultaEngine;
    try {
      engine = await this.ensureEngine();
    } catch (error) {
      session.lastError = `Sculta engine unavailable: ${publicErrorMessage(error)}`;
      return null;
    }
    try {
      const runtime = ScultaRuntime.replay(engine, session.doc);
      session.runtime?.free();
      session.runtime = runtime;
      session.runtimeStamp = stamp;
      session.lastError = undefined;
      return runtime;
    } catch (error) {
      session.runtime?.free();
      session.runtime = null;
      session.runtimeStamp = null;
      session.lastError = publicErrorMessage(error);
      return null;
    }
  }

  invalidate(session: SessionState): void {
    session.snapshot = null;
  }

  broadcast(session: SessionState, meta: { action: string; label: string; actor: HistoryActor }): void {
    const event: SessionEvent = {
      sessionId: session.doc.sessionId,
      revision: session.doc.revision,
      actor: meta.actor,
      action: meta.action,
      label: meta.label,
      at: nowIso(),
    };
    for (const listener of [...session.subscribers]) {
      try {
        listener(event);
      } catch {
        // Observers must never break a modeling transaction.
      }
    }
  }

  subscribe(sessionId: string, listener: (event: SessionEvent) => void): () => void {
    const session = this.getSession(sessionId);
    session.subscribers.add(listener);
    return () => {
      session.subscribers.delete(listener);
    };
  }

  /** Commit a candidate document and make it the new revision. */
  private commit(
    session: SessionState,
    nextDoc: SceneDocument,
    meta: { action: string; label: string; actor: HistoryActor },
    runtime?: ScultaRuntime | null,
  ): void {
    assertNoTransientEdit(session, 'another document mutation');
    const previous = session.doc;
    nextDoc.sessionId = previous.sessionId;
    nextDoc.id = previous.id;
    nextDoc.createdAt = previous.createdAt;
    nextDoc.title = nextDoc.title || previous.title || this.defaultTitle;
    nextDoc.revision = previous.revision + 1;
    nextDoc.updatedAt = nowIso();
    // The design-intent gate runs before this candidate becomes the live
    // document or gets a history row. Intent/feature ledger revisions are
    // explicit design actions and must be able to enter a stricter contract
    // even when the current geometry does not satisfy it yet.
    if (!meta.action.startsWith('design.')) {
      const relevant = relevantIntentIds(previous, nextDoc);
      if (relevant.length > 0) {
        const report = evaluateDesignReport(nextDoc, { intentIds: relevant });
        if (report.evaluations.some((evaluation) => evaluation.evaluation !== 'pass')) {
          throw new Tim3dError(formatDesignGateError(report), 'design_intent_blocked');
        }
      }
    }
    pushHistory(nextDoc, meta);
    session.undo.push(cloneDocument(previous));
    if (session.undo.length > 50) session.undo.splice(0, session.undo.length - 50);
    session.redo = [];
    session.doc = nextDoc;
    session.transientBase = null;
    session.transientMeta = null;
    if (runtime) {
      session.runtime?.free();
      session.runtime = runtime;
      session.runtimeStamp = this.scultaStamp(nextDoc);
    }
    this.invalidate(session);
    this.safePersist(session);
    this.broadcast(session, meta);
  }

  private rollbackInvalid(session: SessionState): void {
    this.invalidate(session);
  }

  async getSnapshot(sessionId: string): Promise<StudioSnapshot> {
    const session = this.getSession(sessionId);
    if (session.snapshot) return session.snapshot;
    const runtime = await this.ensureRuntime(session);
    const snapshot = buildSnapshot({
      doc: session.doc,
      runtime,
      canUndo: session.undo.length > 0,
      canRedo: session.redo.length > 0,
      ...(session.lastError ? { lastError: session.lastError } : {}),
      tessellation: this.tessellation,
    });
    session.snapshot = snapshot;
    return snapshot;
  }

  /**
   * Snapshot used by an export. A per-export tessellation override builds a
   * transient snapshot and never replaces the cached interactive snapshot.
   */
  private async getExportSnapshot(
    sessionId: string,
    tessellation?: StudioTessellation,
  ): Promise<StudioSnapshot> {
    if (!tessellation) return this.getSnapshot(sessionId);
    const session = this.getSession(sessionId);
    const runtime = await this.ensureRuntime(session);
    return buildSnapshot({
      doc: session.doc,
      runtime,
      canUndo: session.undo.length > 0,
      canRedo: session.redo.length > 0,
      ...(session.lastError ? { lastError: session.lastError } : {}),
      tessellation: { ...tessellation },
    });
  }

  /**
   * Produce the GLB used by GLB and POV exports. Solid-only scenes keep the
   * native Sculta scene graph (groups, instances and node names); scenes with
   * visible freeform parts use the unified writer and warn about flattening.
   */
  private async exportGlbBytes(
    sessionId: string,
    tessellation?: StudioTessellation,
  ): Promise<{ bytes: Uint8Array; warnings: string[] }> {
    const session = this.getSession(sessionId);
    const hasVisibleNurbs = session.doc.surfaces.some((s) => s.visible);
    const hasVisibleSubd = session.doc.subdivisions.some((s) => s.visible);
    const snapshot = hasVisibleNurbs || hasVisibleSubd
      ? await this.getExportSnapshot(sessionId, tessellation)
      : await this.getSnapshot(sessionId);
    const hasNativeAssembly = snapshot.assembly !== null
      && (snapshot.assembly.groups.length > 0 || snapshot.assembly.sharedMeshes.length > 0);
    // Preserve Sculta's native scene graph (groups, shared-mesh instances and
    // node names) whenever no visible freeform source needs to be merged in.
    // The unified writer has to flatten meshes to a single list, so mixed
    // scenes keep the old path and say so explicitly.
    if (!hasVisibleNurbs && !hasVisibleSubd) {
      const runtime = await this.ensureRuntime(session);
      if (runtime) {
        let partCount = 0;
        try {
          partCount = Object.keys(runtime.inspect().parts ?? {}).length;
        } catch {
          partCount = 0;
        }
        if (partCount > 0) {
          return { bytes: new Uint8Array(runtime.session.exportSceneBytes('glb')), warnings: snapshot.warnings };
        }
      }
    }
    const exportWarnings = [...snapshot.warnings];
    if (hasNativeAssembly && (hasVisibleNurbs || hasVisibleSubd)) {
      exportWarnings.push('GLB group/instance hierarchy is flattened because visible NURBS/SubD surfaces are included.');
    }
    return { bytes: buildUnifiedGlb(snapshot), warnings: exportWarnings };
  }

  /**
   * Read-only DDG diagnostics for the current document.
   *
   * Sculta parts are extracted individually in model space via STL and never
   * welded to one another; NURBS surfaces use a welded model-space
   * tessellation; SubD surfaces use the derived display-level mesh. No
   * document/history mutation occurs.
   */
  async analyzeDdg(
    sessionId: string,
    options: { name?: string; source?: 'nurbs' | 'sculta' | 'subdivision'; seamTolerance?: number; containment?: boolean } = {},
  ): Promise<DdgSessionReport> {
    const session = this.getSession(sessionId);
    const unit = session.doc.unit;
    const name = options.name?.trim() || undefined;
    const source = options.source;
    const includeSculta = source !== 'nurbs' && source !== 'subdivision';
    const includeNurbs = source !== 'sculta' && source !== 'subdivision';
    const includeSubd = source !== 'sculta' && source !== 'nurbs';
    const parts: MeshAnalysisSummary[] = [];
    const analyses: MeshAnalysisResult[] = [];
    const errors: DdgPartError[] = [];
    const warnings: string[] = [];
    let lint: DdgLintView | null = null;
    const describe = (error: unknown): string => (error instanceof Error ? error.message : String(error));
    if (includeSculta) {
      const hasSculta = session.doc.sculta.blocks.length > 0 || Object.keys(session.doc.sculta.assets).length > 0;
      if (hasSculta) {
        const runtime = await this.ensureRuntime(session);
        if (!runtime) {
          errors.push({
            source: 'sculta',
            name: '(sculta layer)',
            stage: 'sculta-runtime',
            message: session.lastError ?? 'Sculta layer is unavailable',
          });
        } else {
          warnings.push(...runtime.warnings);
          try {
            const report = runtime.lint();
            lint = {
              clean: report.clean,
              text: report.text,
              critique: report.critique,
              findings: report.findings.map((finding) => ({ ...finding })),
              contacts: report.contacts.map((contact) => ({
                a: contact.a,
                b: contact.b,
                kind: contact.kind,
                minDistance: contact.min_distance,
              })),
            };
          } catch (error) {
            errors.push({ source: 'sculta', name: '(lint)', stage: 'sculta-lint', message: describe(error) });
          }
          for (const part of runtime.partNames()) {
            if (name && part !== name) continue;
            let mesh;
            try {
              const stl = runtime.exportPartStl(part);
              mesh = analysisMeshFromStl(stl, {
                unit,
                label: part,
                source: { kind: 'sculta', name: part },
              });
            } catch (error) {
              errors.push({ source: 'sculta', name: part, stage: 'sculta-extract', message: describe(error) });
              continue;
            }
            try {
              const analysis = analyzeMesh(mesh);
              analyses.push(analysis);
              parts.push(analysis.summary);
            } catch (error) {
              errors.push({ source: 'sculta', name: part, stage: 'sculta-analyze', message: describe(error) });
            }
          }
        }
      }
    }
    if (includeNurbs) {
      for (const surface of session.doc.surfaces) {
        if (name && surface.name !== name) continue;
        try {
          const mesh = analysisMeshFromSurface(surface.surface, {
            unit,
            label: surface.name,
            source: { kind: 'nurbs', name: surface.name, id: surface.id },
            tessellation: { ...this.tessellation },
          });
          const analysis = analyzeMesh(mesh);
          analyses.push(analysis);
          parts.push(analysis.summary);
        } catch (error) {
          errors.push({ source: 'nurbs', name: surface.name, stage: 'nurbs-analyze', message: describe(error) });
        }
      }
    }
    if (includeSubd) {
      for (const part of session.doc.subdivisions) {
        if (name && part.name !== name) continue;
        try {
          const mesh = analysisMeshFromSubd(part.cage, {
            unit,
            label: part.name,
            source: { kind: 'subdivision', name: part.name, id: part.id },
            scheme: part.scheme,
            displayLevel: part.displayLevel,
            tags: {
              creaseEdges: part.creaseEdges,
              semiSharpEdges: part.semiSharpEdges ?? [],
              corners: part.corners,
            },
          });
          const analysis = analyzeMesh(mesh);
          analyses.push(analysis);
          parts.push(analysis.summary);
        } catch (error) {
          errors.push({ source: 'subdivision', name: part.name, stage: 'subdivision-analyze', message: describe(error) });
        }
      }
    }
    const seamOptions = options.seamTolerance !== undefined ? { tolerance: options.seamTolerance } : {};
    const seam = analyzeSeams(analyses, seamOptions);
    const boundaryToSurface = analyzeBoundaryToSurface(analyses, seamOptions);
    const containment = options.containment ? analyzeSolidContainment(analyses) : null;
    return {
      title: session.doc.title,
      revision: session.doc.revision,
      unit,
      parts,
      lint,
      seam,
      boundaryToSurface,
      containment,
      errors: errors.map((entry) => ({ ...entry, message: redactLocalPaths(entry.message) })),
      warnings: warnings.map(redactLocalPaths),
    };
  }

  /**
   * Exact NURBS craft facts and an analytic cross-surface seam-continuity
   * graph. Read-only: no tessellation, geometry, revision or history changes.
   */
  async analyzeNurbsCraft(sessionId: string, options: NurbsCraftOptions = {}): Promise<NurbsCraftSessionReport> {
    const session = this.getSession(sessionId);
    const inputs = session.doc.surfaces.map((part) => ({
      id: part.id,
      name: part.name,
      visible: part.visible,
      surface: part.surface,
    }));
    const analysis = analyzeNurbsCraft(inputs, options);
    return {
      schema: NURBS_CRAFT_SCHEMA,
      title: session.doc.title,
      revision: session.doc.revision,
      unit: session.doc.unit,
      ...analysis,
    };
  }

  /** Short scene summary for tools and CLI. */
  sceneSummary(session: SessionState, maxSurfaces = 20): string {
    const lines: string[] = [];
    const surfaces = session.doc.surfaces;
    if (surfaces.length > 0) {
      lines.push(`NURBS surfaces (${surfaces.length}):`);
      for (const part of surfaces.slice(0, maxSurfaces)) {
        lines.push(`- ${part.name} [${part.generator}, ${part.visible ? 'visible' : 'hidden'}]: ${summarizeSurface(part.surface)}`);
      }
      if (surfaces.length > maxSurfaces) lines.push(`- … ${surfaces.length - maxSurfaces} more`);
    } else {
      lines.push('NURBS surfaces: none');
    }
    const subdivisions = session.doc.subdivisions;
    if (subdivisions.length > 0) {
      lines.push(`Subdivision surfaces (${subdivisions.length}):`);
      for (const part of subdivisions.slice(0, maxSurfaces)) {
        try {
          const summary = new PolygonTopology(part.cage).summary;
          const topology = analyzeSubdTopology(part.cage, part.scheme);
          lines.push(`- ${part.name} [${part.scheme}, level ${part.displayLevel}, ${part.visible ? 'visible' : 'hidden'}]: cage ${summary.vertexCount}V/${summary.edgeCount}E/${summary.faceCount}F, boundary loops ${summary.boundaryLoops}, creases ${part.creaseEdges.length}, semi-sharp ${(part.semiSharpEdges ?? []).length}, corners ${part.corners.length}; topology ${topology.triangleFaceCount}T/${topology.quadFaceCount}Q/${topology.ngonFaceCount}N, ${topology.irregularInteriorVertexCount} irregular`);
        } catch (error) {
          lines.push(`- ${part.name}: INVALID cage (${error instanceof Error ? error.message : String(error)})`);
        }
      }
      if (subdivisions.length > maxSurfaces) lines.push(`- … ${subdivisions.length - maxSurfaces} more`);
    }
    let parts: Record<string, any> = {};
    try {
      parts = session.runtime?.inspect().parts ?? {};
    } catch {
      // The last runtime may be stale; the next snapshot rebuild reports errors.
    }
    const solids = Object.values(parts);
    if (solids.length > 0) {
      lines.push(`Sculta solids (${solids.length}):`);
      for (const [name, inv] of Object.entries(parts).slice(0, maxSurfaces)) {
        const row = inv as Record<string, any>;
        lines.push(`- ${name}: ${row.watertight ? 'watertight' : 'OPEN'}, ${row.tris} tris, vol ${fmtNum(row.volume, 2)}, bbox ${fmtNum(row.size[0])}×${fmtNum(row.size[1])}×${fmtNum(row.size[2])}`);
      }
    } else {
      lines.push('Sculta solids: none');
    }
    if (session.doc.features.length > 0 || session.doc.intents.length > 0) {
      const inspection = buildDesignInspection(session.doc);
      const violations = inspection.report.failedHard + inspection.report.failedSoft;
      lines.push(
        `Design ledger: ${session.doc.features.length} feature(s), ${session.doc.intents.length} intent(s) (${inspection.report.active} active); ${violations} current violation(s), ${inspection.report.errors} probe error(s). Use tim3d_intent(action="inspect") for details.`,
      );
    }
    return lines.join('\n');
  }

  /** Format solid success/error summary, including compact Sculta observation. */
  private observationSummary(obs: ScultaObservation | null): string {
    if (!obs) return '';
    const parts = Object.entries(obs.parts).map(([name, inv]) => `${name}: V=${inv.verts} F=${inv.faces} WT=${inv.watertight ? 'ok' : 'BAD'} NM=${inv.non_manifold_edges} vol=${fmtNum(inv.volume, 2)} bbox=${inv.size.map((x) => fmtNum(x, 2)).join('×')}`);
    const warnings = obs.warnings?.length ? `\nWarnings:\n${obs.warnings.slice(0, 4).map((w) => `- ${w}`).join('\n')}` : '';
    return `parts: ${parts.join('; ') || '(none)'}${warnings}`;
  }

  async addSolidBlock(
    sessionId: string,
    input: { code: string; strict?: boolean; label?: string; actor?: HistoryActor },
  ): Promise<{ text: string; observation: ScultaObservation | null; session: SessionState }> {
    const session = this.getSession(sessionId);
    const code = String(input.code ?? '').trim();
    if (!code) throw new Tim3dError('Sculta code is empty');
    if (code.length > 300_000) throw new Tim3dError('Sculta code is too large (limit 300 kB)');
    const mismatch = findMismatchedUnitCall(code, session.doc.unit);
    if (mismatch) {
      throw new Tim3dError(
        `This document uses ${session.doc.unit}; remove units("${mismatch}") or keep all coordinates in ${session.doc.unit}. The studio does not mix units inside one scene.`,
      );
    }
    const strict = input.strict !== false;
    const actor = input.actor ?? 'agent';
    const label = input.label?.trim() || `Sculta block ${session.doc.sculta.blocks.length + 1}`;
    const candidate = cloneDocument(session.doc);
    const block = {
      id: randomId('blk'),
      code,
      strict,
      label,
      createdAt: nowIso(),
    };
    candidate.sculta.blocks.push(block);
    let engine: ScultaEngine;
    try {
      engine = await this.ensureEngine();
    } catch (error) {
      throw new Tim3dError(`Sculta engine is unavailable: ${error instanceof Error ? error.message : String(error)}`);
    }
    let runtime: ScultaRuntime;
    try {
      runtime = ScultaRuntime.replay(engine, candidate);
    } catch (error) {
      if (error instanceof ScultaReplayError) {
        throw new Tim3dError(error.message, 'sculta_replay_failed');
      }
      throw error;
    }
    this.commit(session, candidate, { action: 'solid', label, actor }, runtime);
    const observation = runtime.observations[runtime.observations.length - 1] ?? null;
    const summary = [
      `OK — ${label} (rev ${session.doc.revision}, unit ${session.doc.unit})`,
      this.observationSummary(observation),
      this.sceneSummary(session),
    ].filter(Boolean).join('\n');
    return { text: summary, observation, session };
  }

  /**
   * Move one existing named Sculta base part to a native group path.
   * An empty group returns the part to the scene root. The edit is appended
   * as a normal Sculta block, so it stays visible in code, undoable and
   * exportable exactly like grouping written by hand.
   */
  async setSolidGroup(
    sessionId: string,
    partNameRaw: unknown,
    groupRaw: unknown,
    actor: HistoryActor = 'agent',
  ): Promise<{ session: SessionState; text: string }> {
    const partName = typeof partNameRaw === 'string' ? partNameRaw.trim() : '';
    if (!partName) throw new Tim3dError('A Sculta part name is required');
    const target = normalizeGroupPath(groupRaw, { allowRoot: true });
    const snapshot = await this.getSnapshot(sessionId);
    if (!snapshot.solids.some((solid) => solid.name === partName)) {
      throw new Tim3dError(`No Sculta solid named "${partName}" in this document`);
    }
    const current = snapshot.assembly?.meshNodes.find((node) => node.name === partName)?.groupPath ?? '';
    if (current === target) {
      throw new Tim3dError(
        target
          ? `"${partName}" is already in group "${target}"`
          : `"${partName}" is already at the scene root`,
      );
    }
    const label = target
      ? `Move "${partName}" to group "${target}"`
      : `Move "${partName}" to the scene root`;
    const committed = await this.addSolidBlock(sessionId, {
      code: groupCall(target, [partName]),
      strict: true,
      label,
      actor,
    });
    const after = await this.getSnapshot(sessionId);
    const hasInstances = after.assembly?.sharedMeshes.some((share) => share.nodes.includes(partName)) ?? false;
    return {
      session: committed.session,
      text: [
        `OK — ${label} (rev ${committed.session.doc.revision}, unit ${committed.session.doc.unit})`,
        `"${partName}": ${current || '(root)'} → ${target || '(root)'}`,
        `Assembly: ${after.assembly?.groups.length ?? 0} group(s), ${after.assembly?.meshNodeCount ?? 0} mesh node(s).`,
        ...(hasInstances
          ? ['Shared-mesh instance nodes keep the group they were created in; only the named base part moved.']
          : []),
      ].join('\n'),
    };
  }

  /**
   * Set an existing group's pivot without changing its membership.
   * `pivot="origin"` clears an override. "center" and "base" resolve from the
   * descendant world bounds at export; a point is a world position in document
   * units. Child world positions stay fixed; only the exported group origin
   * (and therefore its parent-relative translation) changes.
   */
  async setGroupPivot(
    sessionId: string,
    groupRaw: unknown,
    pivotRaw: unknown,
    actor: HistoryActor = 'agent',
  ): Promise<{ session: SessionState; text: string }> {
    const group = normalizeGroupPath(groupRaw, { allowRoot: false });
    const spec = parseGroupPivotSpec(pivotRaw);
    const snapshot = await this.getSnapshot(sessionId);
    const current = snapshot.assembly?.groups.find((entry) => entry.path === group);
    if (!current) throw new Tim3dError(`No assembly group named "${group}" in this document`);
    const label = `Set pivot of group "${group}" to ${groupPivotLabel(spec)}`;
    const committed = await this.addSolidBlock(sessionId, {
      code: groupPivotCall(group, spec),
      strict: true,
      label,
      actor,
    });
    const after = await this.getSnapshot(sessionId);
    const next = after.assembly?.groups.find((entry) => entry.path === group);
    const originText = (origin: Vec3 | undefined): string =>
      origin ? `(${origin.map((value) => fmtNum(value, 3)).join(', ')})` : '(unavailable)';
    return {
      session: committed.session,
      text: [
        `OK — ${label} (rev ${committed.session.doc.revision}, unit ${committed.session.doc.unit})`,
        `Group origin: ${originText(current.origin)} → ${originText(next?.origin)} ${committed.session.doc.unit}`,
        'Group pivots change the exported group origin; child mesh world positions stay fixed.',
        `Assembly: ${after.assembly?.groups.length ?? 0} group(s), ${after.assembly?.meshNodeCount ?? 0} mesh node(s).`,
      ].join('\n'),
    };
  }

  /**
   * Move the instance nodes that currently sit directly in one group to another
   * group. Sculta instance nodes belong to the group named in their generating
   * `inst()` statement and are not part of the group() namespace, so the edit
   * rewrites that statement's literal `group=` argument in place. All copies
   * generated by the rewritten call move together; base parts remain untouched.
   * Calls whose group is a non-literal expression are left alone and the
   * commit is rejected if they leave source-group nodes behind.
   */
  async moveInstances(
    sessionId: string,
    fromRaw: unknown,
    toRaw: unknown,
    actor: HistoryActor = 'agent',
  ): Promise<{ session: SessionState; text: string }> {
    const from = normalizeGroupPath(fromRaw, { allowRoot: true });
    const to = normalizeGroupPath(toRaw, { allowRoot: true });
    if (from === to) {
      throw new Tim3dError(from ? `Instance nodes are already in group "${from}"` : 'Instance nodes are already at the scene root');
    }
    const session = this.getSession(sessionId);
    const snapshot = await this.getSnapshot(sessionId);
    const assembly = snapshot.assembly;
    if (!assembly) throw new Tim3dError('No assembly structure is present');
    const sourcePath = from === '' ? undefined : from;
    const targetPath = to === '' ? undefined : to;
    const baseNames = new Set(snapshot.solids.map((solid) => solid.name));
    const instanceNodes = assembly.meshNodes.filter(
      (node) => node.groupPath === sourcePath && !baseNames.has(node.name),
    );
    if (instanceNodes.length === 0) {
      throw new Tim3dError(
        from
          ? `No inst() instance nodes in group "${from}"`
          : 'No inst() instance nodes at the scene root',
      );
    }
    const candidate = cloneDocument(session.doc);
    let changedBlocks = 0;
    let changedCalls = 0;
    for (const block of candidate.sculta.blocks) {
      const result = rewriteInstGroupCalls(block.code, from, to);
      if (result.rewrittenCount === 0) continue;
      block.code = result.code;
      changedBlocks++;
      changedCalls += result.rewrittenCount;
    }
    if (changedBlocks === 0) {
      throw new Tim3dError(
        `No literal inst() group argument matches ${from ? `group "${from}"` : 'the scene root'}; only literal group= arguments can be edited automatically`,
      );
    }

    let engine: ScultaEngine;
    try {
      engine = await this.ensureEngine();
    } catch (error) {
      throw new Tim3dError(`Sculta engine is unavailable: ${error instanceof Error ? error.message : String(error)}`);
    }
    let runtime: ScultaRuntime;
    try {
      runtime = ScultaRuntime.replay(engine, candidate);
    } catch (error) {
      if (error instanceof ScultaReplayError) throw new Tim3dError(error.message, 'sculta_replay_failed');
      throw error;
    }
    try {
      const parsed = parseGlb(runtime.exportGlb());
      const paths = new Map((parsed.sceneStructure?.meshNodes ?? []).map((node) => [node.name, node.groupPath]));
      const misplaced = instanceNodes
        .filter((node) => !paths.has(node.name) || paths.get(node.name) !== targetPath)
        .map((node) => node.name);
      if (misplaced.length > 0) {
        throw new Tim3dError(
          `Instance nodes did not land in the requested group: ${misplaced.join(', ')}. Some inst() calls may name their group with a non-literal expression, which is not editable automatically.`,
        );
      }
    } catch (error) {
      runtime.free();
      throw error;
    }

    const fromLabel = from ? `group "${from}"` : 'the scene root';
    const toLabel = to ? `group "${to}"` : 'the scene root';
    const label = `Move instance nodes from ${fromLabel} to ${toLabel}`;
    this.commit(session, candidate, { action: 'instances', label, actor }, runtime);
    const after = await this.getSnapshot(sessionId);
    const names = instanceNodes.map((node) => node.name).sort((left, right) => left.localeCompare(right));
    const shown = names.length <= 8
      ? names.join(', ')
      : `${names.slice(0, 8).join(', ')}, … ${names.length - 8} more`;
    return {
      session,
      text: [
        `OK — ${label} (rev ${session.doc.revision}, unit ${session.doc.unit})`,
        `Rewrote ${changedCalls} inst() group argument(s) in ${changedBlocks} Sculta block(s); moved ${names.length} instance node(s): ${shown}.`,
        'Source inst() calls were edited in place; base parts keep their groups.',
        `Assembly: ${after.assembly?.groups.length ?? 0} group(s), ${after.assembly?.meshNodeCount ?? 0} mesh node(s).`,
      ].join('\n'),
    };
  }

  /**
   * Translate every base part and instance node in a group subtree by a vector.
   *
   * Base parts are moved by one appended Sculta block; instance nodes are moved
   * by wrapping the `at=` expression of their generating `inst()` calls, so all
   * copies move together. The candidate is replayed and each scene node's
   * world-space GLB geometry center is checked before one undoable commit.
   * Group pivot definitions stay in place: center/base-derived origins follow
   * the moved geometry, while explicit origins keep their coordinates.
   */
  async translateGroup(
    sessionId: string,
    groupRaw: unknown,
    byRaw: unknown,
    actor: HistoryActor = 'agent',
  ): Promise<{ session: SessionState; text: string }> {
    const group = normalizeGroupPath(groupRaw, { allowRoot: false });
    const delta = parseGroupTranslationVector(byRaw);
    if (delta.every((value) => Math.abs(value) < 1e-9)) {
      throw new Tim3dError('Group translation vector is zero');
    }
    const session = this.getSession(sessionId);
    const snapshot = await this.getSnapshot(sessionId);
    const assembly = snapshot.assembly;
    if (!assembly) throw new Tim3dError('No assembly structure is present');
    if (!assembly.groups.some((entry) => entry.path === group)) {
      throw new Tim3dError(`No assembly group named "${group}" in this document`);
    }
    const targetNodes = assembly.meshNodes.filter((node) => withinGroup(group, node.groupPath));
    if (targetNodes.length === 0) {
      throw new Tim3dError(`Group "${group}" has no mesh nodes to translate`);
    }
    const baseNames = new Set(snapshot.solids.map((solid) => solid.name));
    const targetBaseParts = [...new Set(
      targetNodes.filter((node) => baseNames.has(node.name)).map((node) => node.name),
    )].sort((left, right) => left.localeCompare(right));
    const targetInstanceNodes = targetNodes.filter((node) => !baseNames.has(node.name));
    const beforeRuntime = await this.ensureRuntime(session);
    if (!beforeRuntime) {
      throw new Tim3dError('Sculta runtime is unavailable — cannot verify a group translation');
    }
    const beforeParsed = parseGlb(beforeRuntime.exportGlb());
    const beforeCenters = glbPartCenters(beforeParsed);
    const beforePaths = new Map(assembly.meshNodes.map((node) => [node.name, node.groupPath]));

    const candidate = cloneDocument(session.doc);
    let changedBlocks = 0;
    let changedCalls = 0;
    for (const block of candidate.sculta.blocks) {
      let result;
      try {
        result = translateInstGroupCalls(block.code, group, delta);
      } catch (error) {
        throw new Tim3dError(
          `Group translation could not rewrite inst() at= expressions in block "${block.label}": ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      if (result.rewrittenCount === 0) continue;
      block.code = result.code;
      changedBlocks++;
      changedCalls += result.rewrittenCount;
    }
    if (targetInstanceNodes.length > 0 && changedCalls === 0) {
      throw new Tim3dError(
        `No literal inst() group arguments under "${group}" could be translated automatically; only literal group= and list/tuple at= expressions are editable this way`,
      );
    }
    let appendedBaseBlock = false;
    if (targetBaseParts.length > 0) {
      const dx = fmtNum(delta[0], 6);
      const dy = fmtNum(delta[1], 6);
      const dz = fmtNum(delta[2], 6);
      candidate.sculta.blocks.push({
        id: randomId('blk'),
        code: targetBaseParts.map((name) => `${name} = ${name} | move(${dx}, ${dy}, ${dz})`).join('\n'),
        strict: true,
        label: `Translate group "${group}"`,
        createdAt: nowIso(),
      });
      appendedBaseBlock = true;
    }

    let engine: ScultaEngine;
    try {
      engine = await this.ensureEngine();
    } catch (error) {
      throw new Tim3dError(`Sculta engine is unavailable: ${error instanceof Error ? error.message : String(error)}`);
    }
    let runtime: ScultaRuntime;
    try {
      runtime = ScultaRuntime.replay(engine, candidate);
    } catch (error) {
      if (error instanceof ScultaReplayError) throw new Tim3dError(error.message, 'sculta_replay_failed');
      throw error;
    }
    const expectedDisplayDelta = modelToDisplay(delta, unitToMeters(session.doc.unit));
    const tolerance = 1e-4;
    try {
      const afterParsed = parseGlb(runtime.exportGlb());
      const afterCenters = glbPartCenters(afterParsed);
      const afterPaths = new Map(
        (afterParsed.sceneStructure?.meshNodes ?? []).map((node) => [node.name, node.groupPath]),
      );
      const missing: string[] = [];
      const notMoved: string[] = [];
      const outsideMoved: string[] = [];
      for (const node of assembly.meshNodes) {
        const target = withinGroup(group, node.groupPath);
        const before = beforeCenters.get(node.name);
        const after = afterCenters.get(node.name);
        if (!before || !after) {
          missing.push(node.name);
          continue;
        }
        const shift: Vec3 = [after[0] - before[0], after[1] - before[1], after[2] - before[2]];
        const expected: Vec3 = target ? expectedDisplayDelta : [0, 0, 0];
        if (vec3Close(shift, expected, tolerance)) continue;
        if (target) notMoved.push(node.name);
        else outsideMoved.push(node.name);
      }
      if (missing.length > 0) {
        throw new Tim3dError(`Group translation validation could not find geometry for node(s): ${summarizeNodeNames(missing)}`);
      }
      if (notMoved.length > 0) {
        throw new Tim3dError(
          `Group translation did not move target node(s): ${summarizeNodeNames(notMoved)}. Some inst() calls may use a non-literal group= or an unsupported at= expression.`,
        );
      }
      if (outsideMoved.length > 0) {
        throw new Tim3dError(
          `Group translation unexpectedly moved node(s) outside "${group}": ${summarizeNodeNames(outsideMoved)}.`,
        );
      }
      const changedMembership = assembly.meshNodes.filter((node) => afterPaths.get(node.name) !== beforePaths.get(node.name));
      if (changedMembership.length > 0) {
        throw new Tim3dError(
          `Group translation changed group membership for node(s): ${summarizeNodeNames(changedMembership.map((node) => node.name))}`,
        );
      }
    } catch (error) {
      runtime.free();
      throw error;
    }

    const label = `Translate group "${group}" by (${fmtNum(delta[0], 3)}, ${fmtNum(delta[1], 3)}, ${fmtNum(delta[2], 3)})`;
    this.commit(session, candidate, { action: 'assembly', label, actor }, runtime);
    const after = await this.getSnapshot(sessionId);
    const sourceBits = [
      changedCalls > 0 ? `rewrote ${changedCalls} inst() at= argument(s) in ${changedBlocks} existing block(s)` : '',
      appendedBaseBlock ? `appended one move block for ${targetBaseParts.length} base part(s)` : '',
    ].filter(Boolean).join(' and ');
    return {
      session,
      text: [
        `OK — ${label} (rev ${session.doc.revision}, unit ${session.doc.unit})`,
        `Moved ${targetBaseParts.length} base part(s) and ${targetInstanceNodes.length} instance node(s) in the group subtree${sourceBits ? `; ${sourceBits}` : ''}.`,
        'Group pivot definitions were not rewritten; center/base-derived origins follow the moved geometry.',
        `Assembly: ${after.assembly?.groups.length ?? 0} group(s), ${after.assembly?.meshNodeCount ?? 0} mesh node(s).`,
      ].join('\n'),
    };
  }

  /**
   * Rotate the base parts in a group subtree around the group's current origin.
   *
   * The source edit is one appended block, so undo/redo and group membership
   * stay native. Instance nodes are rejected because a group rotation would
   * need to compose every instance's own rotation, which the current source
   * rewriter cannot read reliably. Rotation angles follow Sculta's X-then-Y-
   * then-Z right-handed order. Group pivot definitions are not rewritten.
   */
  async rotateGroup(
    sessionId: string,
    groupRaw: unknown,
    rotateRaw: unknown,
    actor: HistoryActor = 'agent',
  ): Promise<{ session: SessionState; text: string }> {
    const group = normalizeGroupPath(groupRaw, { allowRoot: false });
    const rotation = parseGroupRotationVector(rotateRaw);
    if (rotation.every((value) => Math.abs(value) < 1e-9)) {
      throw new Tim3dError('Group rotation vector is zero');
    }
    const session = this.getSession(sessionId);
    const snapshot = await this.getSnapshot(sessionId);
    const assembly = snapshot.assembly;
    if (!assembly) throw new Tim3dError('No assembly structure is present');
    const groupInfo = assembly.groups.find((entry) => entry.path === group);
    if (!groupInfo) {
      throw new Tim3dError(`No assembly group named "${group}" in this document`);
    }
    const targetNodes = assembly.meshNodes.filter((node) => withinGroup(group, node.groupPath));
    if (targetNodes.length === 0) {
      throw new Tim3dError(`Group "${group}" has no mesh nodes to rotate`);
    }
    const baseNames = new Set(snapshot.solids.map((solid) => solid.name));
    const instanceNodes = targetNodes.filter((node) => !baseNames.has(node.name));
    if (instanceNodes.length > 0) {
      throw new Tim3dError(
        `Group "${group}" contains ${instanceNodes.length} instance node(s); group rotation currently supports base-part-only subtrees. Use translateGroup for instance-bearing groups.`,
      );
    }
    const targetBaseParts = [...new Set(targetNodes.map((node) => node.name))]
      .sort((left, right) => left.localeCompare(right));
    const pivot: Vec3 = groupInfo.origin ? [groupInfo.origin[0], groupInfo.origin[1], groupInfo.origin[2]] : [0, 0, 0];
    const beforeRuntime = await this.ensureRuntime(session);
    if (!beforeRuntime) {
      throw new Tim3dError('Sculta runtime is unavailable — cannot verify a group rotation');
    }
    const beforeParsed = parseGlb(beforeRuntime.exportGlb());
    const beforeCenters = glbPartCenters(beforeParsed);
    const beforePaths = new Map(assembly.meshNodes.map((node) => [node.name, node.groupPath]));

    const candidate = cloneDocument(session.doc);
    const px = fmtNum(pivot[0], 6);
    const py = fmtNum(pivot[1], 6);
    const pz = fmtNum(pivot[2], 6);
    const rx = fmtNum(rotation[0], 6);
    const ry = fmtNum(rotation[1], 6);
    const rz = fmtNum(rotation[2], 6);
    candidate.sculta.blocks.push({
      id: randomId('blk'),
      code: targetBaseParts
        .map((name) => `${name} = ${name} | move(${fmtNum(-pivot[0], 6)}, ${fmtNum(-pivot[1], 6)}, ${fmtNum(-pivot[2], 6)}) | rot(${rx}, ${ry}, ${rz}) | move(${px}, ${py}, ${pz})`)
        .join('\n'),
      strict: true,
      label: `Rotate group "${group}"`,
      createdAt: nowIso(),
    });

    let engine: ScultaEngine;
    try {
      engine = await this.ensureEngine();
    } catch (error) {
      throw new Tim3dError(`Sculta engine is unavailable: ${error instanceof Error ? error.message : String(error)}`);
    }
    let runtime: ScultaRuntime;
    try {
      runtime = ScultaRuntime.replay(engine, candidate);
    } catch (error) {
      if (error instanceof ScultaReplayError) throw new Tim3dError(error.message, 'sculta_replay_failed');
      throw error;
    }
    const unitScale = unitToMeters(session.doc.unit);
    const transform: FreeformTransform = { translate: [0, 0, 0], rotateDeg: rotation, scale: [1, 1, 1] };
    const tolerance = 1e-4;
    try {
      const afterParsed = parseGlb(runtime.exportGlb());
      const afterCenters = glbPartCenters(afterParsed);
      const afterPaths = new Map(
        (afterParsed.sceneStructure?.meshNodes ?? []).map((node) => [node.name, node.groupPath]),
      );
      const missing: string[] = [];
      const notMoved: string[] = [];
      const outsideMoved: string[] = [];
      for (const node of assembly.meshNodes) {
        const target = withinGroup(group, node.groupPath);
        const before = beforeCenters.get(node.name);
        const after = afterCenters.get(node.name);
        if (!before || !after) {
          missing.push(node.name);
          continue;
        }
        const expected = target
          ? modelToDisplay(
            applyFreeformTransform(displayToModel(before, unitScale), transform, pivot),
            unitScale,
          )
          : before;
        if (vec3Close(after, expected, tolerance)) continue;
        if (target) notMoved.push(node.name);
        else outsideMoved.push(node.name);
      }
      if (missing.length > 0) {
        throw new Tim3dError(`Group rotation validation could not find geometry for node(s): ${summarizeNodeNames(missing)}`);
      }
      if (notMoved.length > 0) {
        throw new Tim3dError(`Group rotation did not rotate target node(s) as expected: ${summarizeNodeNames(notMoved)}.`);
      }
      if (outsideMoved.length > 0) {
        throw new Tim3dError(
          `Group rotation unexpectedly moved node(s) outside "${group}": ${summarizeNodeNames(outsideMoved)}.`,
        );
      }
      const changedMembership = assembly.meshNodes.filter((node) => afterPaths.get(node.name) !== beforePaths.get(node.name));
      if (changedMembership.length > 0) {
        throw new Tim3dError(
          `Group rotation changed group membership for node(s): ${summarizeNodeNames(changedMembership.map((node) => node.name))}`,
        );
      }
    } catch (error) {
      runtime.free();
      throw error;
    }

    const label = `Rotate group "${group}" by (${fmtNum(rotation[0], 3)}, ${fmtNum(rotation[1], 3)}, ${fmtNum(rotation[2], 3)}) degrees`;
    this.commit(session, candidate, { action: 'assembly', label, actor }, runtime);
    const after = await this.getSnapshot(sessionId);
    return {
      session,
      text: [
        `OK — ${label} (rev ${session.doc.revision}, unit ${session.doc.unit})`,
        `Rotated ${targetBaseParts.length} base part(s) in the group subtree around (${fmtNum(pivot[0], 3)}, ${fmtNum(pivot[1], 3)}, ${fmtNum(pivot[2], 3)}) ${session.doc.unit}.`,
        'Group pivot definitions were not rewritten; center/base-derived origins follow the moved geometry.',
        `Assembly: ${after.assembly?.groups.length ?? 0} group(s), ${after.assembly?.meshNodeCount ?? 0} mesh node(s).`,
      ].join('\n'),
    };
  }

  /**
   * Scale the base parts in a group subtree around the group's current origin.
   *
   * Positive uniform or per-axis factors are appended as native `scale()`
   * operations in one block. Instance nodes are rejected because scaling each
   * instance placement and its own scale argument is not supported by the
   * source rewriter. Group pivot definitions are not rewritten.
   */
  async scaleGroup(
    sessionId: string,
    groupRaw: unknown,
    scaleRaw: unknown,
    actor: HistoryActor = 'agent',
  ): Promise<{ session: SessionState; text: string }> {
    const group = normalizeGroupPath(groupRaw, { allowRoot: false });
    const factors = parseGroupScale(scaleRaw);
    if (factors.every((value) => Math.abs(value - 1) < 1e-9)) {
      throw new Tim3dError('Group scale factors are all 1');
    }
    const session = this.getSession(sessionId);
    const snapshot = await this.getSnapshot(sessionId);
    const assembly = snapshot.assembly;
    if (!assembly) throw new Tim3dError('No assembly structure is present');
    const groupInfo = assembly.groups.find((entry) => entry.path === group);
    if (!groupInfo) {
      throw new Tim3dError(`No assembly group named "${group}" in this document`);
    }
    const targetNodes = assembly.meshNodes.filter((node) => withinGroup(group, node.groupPath));
    if (targetNodes.length === 0) {
      throw new Tim3dError(`Group "${group}" has no mesh nodes to scale`);
    }
    const baseNames = new Set(snapshot.solids.map((solid) => solid.name));
    const instanceNodes = targetNodes.filter((node) => !baseNames.has(node.name));
    if (instanceNodes.length > 0) {
      throw new Tim3dError(
        `Group "${group}" contains ${instanceNodes.length} instance node(s); group scale currently supports base-part-only subtrees. Use translateGroup for instance-bearing groups.`,
      );
    }
    const targetBaseParts = [...new Set(targetNodes.map((node) => node.name))]
      .sort((left, right) => left.localeCompare(right));
    const pivot: Vec3 = groupInfo.origin ? [groupInfo.origin[0], groupInfo.origin[1], groupInfo.origin[2]] : [0, 0, 0];
    const beforeRuntime = await this.ensureRuntime(session);
    if (!beforeRuntime) {
      throw new Tim3dError('Sculta runtime is unavailable — cannot verify a group scale');
    }
    const beforeParsed = parseGlb(beforeRuntime.exportGlb());
    const beforeCenters = glbPartCenters(beforeParsed);
    const beforePaths = new Map(assembly.meshNodes.map((node) => [node.name, node.groupPath]));

    const candidate = cloneDocument(session.doc);
    const px = fmtNum(pivot[0], 6);
    const py = fmtNum(pivot[1], 6);
    const pz = fmtNum(pivot[2], 6);
    const sx = fmtNum(factors[0], 6);
    const sy = fmtNum(factors[1], 6);
    const sz = fmtNum(factors[2], 6);
    candidate.sculta.blocks.push({
      id: randomId('blk'),
      code: targetBaseParts
        .map((name) => `${name} = ${name} | move(${fmtNum(-pivot[0], 6)}, ${fmtNum(-pivot[1], 6)}, ${fmtNum(-pivot[2], 6)}) | scale(${sx}, ${sy}, ${sz}) | move(${px}, ${py}, ${pz})`)
        .join('\n'),
      strict: true,
      label: `Scale group "${group}"`,
      createdAt: nowIso(),
    });

    let engine: ScultaEngine;
    try {
      engine = await this.ensureEngine();
    } catch (error) {
      throw new Tim3dError(`Sculta engine is unavailable: ${error instanceof Error ? error.message : String(error)}`);
    }
    let runtime: ScultaRuntime;
    try {
      runtime = ScultaRuntime.replay(engine, candidate);
    } catch (error) {
      if (error instanceof ScultaReplayError) throw new Tim3dError(error.message, 'sculta_replay_failed');
      throw error;
    }
    const unitScale = unitToMeters(session.doc.unit);
    const transform: FreeformTransform = { translate: [0, 0, 0], rotateDeg: [0, 0, 0], scale: factors };
    const tolerance = 1e-4;
    try {
      const afterParsed = parseGlb(runtime.exportGlb());
      const afterCenters = glbPartCenters(afterParsed);
      const afterPaths = new Map(
        (afterParsed.sceneStructure?.meshNodes ?? []).map((node) => [node.name, node.groupPath]),
      );
      const missing: string[] = [];
      const notMoved: string[] = [];
      const outsideMoved: string[] = [];
      for (const node of assembly.meshNodes) {
        const target = withinGroup(group, node.groupPath);
        const before = beforeCenters.get(node.name);
        const after = afterCenters.get(node.name);
        if (!before || !after) {
          missing.push(node.name);
          continue;
        }
        const expected = target
          ? modelToDisplay(
            applyFreeformTransform(displayToModel(before, unitScale), transform, pivot),
            unitScale,
          )
          : before;
        if (vec3Close(after, expected, tolerance)) continue;
        if (target) notMoved.push(node.name);
        else outsideMoved.push(node.name);
      }
      if (missing.length > 0) {
        throw new Tim3dError(`Group scale validation could not find geometry for node(s): ${summarizeNodeNames(missing)}`);
      }
      if (notMoved.length > 0) {
        throw new Tim3dError(`Group scale did not scale target node(s) as expected: ${summarizeNodeNames(notMoved)}.`);
      }
      if (outsideMoved.length > 0) {
        throw new Tim3dError(
          `Group scale unexpectedly moved node(s) outside "${group}": ${summarizeNodeNames(outsideMoved)}.`,
        );
      }
      const changedMembership = assembly.meshNodes.filter((node) => afterPaths.get(node.name) !== beforePaths.get(node.name));
      if (changedMembership.length > 0) {
        throw new Tim3dError(
          `Group scale changed group membership for node(s): ${summarizeNodeNames(changedMembership.map((node) => node.name))}`,
        );
      }
    } catch (error) {
      runtime.free();
      throw error;
    }

    const label = `Scale group "${group}" by (${fmtNum(factors[0], 3)}, ${fmtNum(factors[1], 3)}, ${fmtNum(factors[2], 3)})`;
    this.commit(session, candidate, { action: 'assembly', label, actor }, runtime);
    const after = await this.getSnapshot(sessionId);
    return {
      session,
      text: [
        `OK — ${label} (rev ${session.doc.revision}, unit ${session.doc.unit})`,
        `Scaled ${targetBaseParts.length} base part(s) in the group subtree around (${fmtNum(pivot[0], 3)}, ${fmtNum(pivot[1], 3)}, ${fmtNum(pivot[2], 3)}) ${session.doc.unit}.`,
        'Group pivot definitions were not rewritten; center/base-derived origins follow the moved geometry.',
        `Assembly: ${after.assembly?.groups.length ?? 0} group(s), ${after.assembly?.meshNodeCount ?? 0} mesh node(s).`,
      ].join('\n'),
    };
  }

  /**
   * Rename a native group path and every descendant for base parts and
   * instance nodes.
   *
   * Base parts move through appended `group()` assignments; instance nodes are
   * reparented by rewriting literal `inst()` group= arguments and the candidate
   * is replayed before commit. Non-literal group expressions are rejected.
   * Group pivot overrides are scoped to the old path and are not recreated
   * under the new one.
   */
  async renameGroup(
    sessionId: string,
    fromRaw: unknown,
    toRaw: unknown,
    actor: HistoryActor = 'agent',
  ): Promise<{ session: SessionState; text: string }> {
    const from = normalizeGroupPath(fromRaw, { allowRoot: false });
    const to = normalizeGroupPath(toRaw, { allowRoot: false });
    if (from === to) throw new Tim3dError(`Group "${from}" already has that name`);
    if (to.startsWith(`${from}/`) || from.startsWith(`${to}/`)) {
      throw new Tim3dError('Cannot rename a group into its own ancestor or descendant path');
    }
    const session = this.getSession(sessionId);
    const snapshot = await this.getSnapshot(sessionId);
    const groups = snapshot.assembly?.groups ?? [];
    if (!groups.some((group) => group.path === from)) {
      throw new Tim3dError(`No assembly group named "${from}" in this document`);
    }
    if (groups.some((group) => group.path === to || group.path.startsWith(`${to}/`))) {
      throw new Tim3dError(`A group already exists at or below "${to}"`);
    }
    const baseNames = new Set(snapshot.solids.map((solid) => solid.name));
    const members = (snapshot.assembly?.meshNodes ?? []).filter(
      (node) => node.groupPath !== undefined && withinGroup(from, node.groupPath),
    );
    if (members.length === 0) {
      throw new Tim3dError(`Group "${from}" has no mesh nodes to rename`);
    }
    const baseMembers = members.filter((node) => baseNames.has(node.name));
    const instanceNodes = members.filter((node) => !baseNames.has(node.name));
    const pathMap = new Map<string, string>();
    for (const group of groups) {
      if (!withinGroup(from, group.path)) continue;
      pathMap.set(group.path, `${to}${group.path.slice(from.length)}`);
    }
    for (const node of members) {
      if (!node.groupPath || pathMap.has(node.groupPath)) continue;
      pathMap.set(node.groupPath, `${to}${node.groupPath.slice(from.length)}`);
    }
    const candidate = cloneDocument(session.doc);
    let changedBlocks = 0;
    let changedCalls = 0;
    for (const block of candidate.sculta.blocks) {
      let changed = false;
      for (const [oldPath, newPath] of pathMap) {
        const result = rewriteInstGroupCalls(block.code, oldPath, newPath);
        if (result.rewrittenCount === 0) continue;
        block.code = result.code;
        changed = true;
        changedCalls += result.rewrittenCount;
      }
      if (changed) changedBlocks++;
    }
    const assignments = new Map<string, string[]>();
    for (const node of baseMembers) {
      const oldPath = node.groupPath!;
      const newPath = `${to}${oldPath.slice(from.length)}`;
      const names = assignments.get(newPath) ?? [];
      names.push(node.name);
      assignments.set(newPath, names);
    }
    if (assignments.size > 0) {
      const code = [...assignments.entries()]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([path, names]) => groupCall(path, [...names].sort((a, b) => a.localeCompare(b))))
        .join('\n');
      candidate.sculta.blocks.push({
        id: randomId('blk'),
        code,
        strict: true,
        label: `Rename group "${from}"`,
        createdAt: nowIso(),
      });
    }
    if (assignments.size === 0 && changedCalls === 0) {
      throw new Tim3dError(
        `No literal inst() group argument under "${from}" could be renamed; non-literal group= expressions are not editable automatically`,
      );
    }

    let engine: ScultaEngine;
    try {
      engine = await this.ensureEngine();
    } catch (error) {
      throw new Tim3dError(`Sculta engine is unavailable: ${error instanceof Error ? error.message : String(error)}`);
    }
    let runtime: ScultaRuntime;
    try {
      runtime = ScultaRuntime.replay(engine, candidate);
    } catch (error) {
      if (error instanceof ScultaReplayError) throw new Tim3dError(error.message, 'sculta_replay_failed');
      throw error;
    }
    try {
      const parsed = parseGlb(runtime.exportGlb());
      const paths = new Map(
        (parsed.sceneStructure?.meshNodes ?? []).map((node) => [node.name, node.groupPath]),
      );
      const wrong: string[] = [];
      for (const node of snapshot.assembly?.meshNodes ?? []) {
        if (!paths.has(node.name)) {
          wrong.push(node.name);
          continue;
        }
        const expected = node.groupPath && withinGroup(from, node.groupPath)
          ? `${to}${node.groupPath.slice(from.length)}`
          : node.groupPath;
        if (paths.get(node.name) !== expected) wrong.push(node.name);
      }
      if (wrong.length > 0) {
        throw new Tim3dError(
          `Group rename did not move all nodes under "${from}" to "${to}": ${summarizeNodeNames(wrong)}. Some inst() calls may use a non-literal group= expression, which is not editable automatically.`,
        );
      }
    } catch (error) {
      runtime.free();
      throw error;
    }
    const label = `Rename group "${from}" to "${to}"`;
    this.commit(session, candidate, { action: 'assembly', label, actor }, runtime);
    const after = await this.getSnapshot(sessionId);
    return {
      session,
      text: [
        `OK — ${label} (rev ${session.doc.revision}, unit ${session.doc.unit})`,
        `Moved ${baseMembers.length} base part(s) from "${from}" to "${to}" and renamed ${instanceNodes.length} instance node(s).`,
        ...(changedCalls > 0
          ? [`Rewrote ${changedCalls} inst() group argument(s) in ${changedBlocks} Sculta block(s).`]
          : []),
        `Assembly: ${after.assembly?.groups.length ?? 0} group(s), ${after.assembly?.meshNodeCount ?? 0} mesh node(s).`,
        'Group pivot overrides on the old path remain with that path; set the new path pivot in Sculta when needed.',
      ].join('\n'),
    };
  }

  /** One tool-facing freeform creation action. */
  async createFreeform(sessionId: string, input: FreeformCreateInput, actor: HistoryActor = 'agent'): Promise<{ part: SurfacePart; session: SessionState; summary: string }> {
    const session = this.getSession(sessionId);
    const name = assertName(input.name, 'surface name');
    if (findSurfaceByName(session.doc, name)) throw new Tim3dError(`A surface named "${name}" already exists`);
    let surface: NurbsSurface;
    let generator: string;
    switch (input.kind) {
      case 'grid':
        surface = interpolateSurface(asGrid(input.grid, 'grid'), 3, 3);
        generator = 'grid';
        break;
      case 'loft':
        surface = loftSurface(asGrid(input.sections, 'sections'), {
          ...(input.vSamples !== undefined ? { vSamples: input.vSamples } : {}),
          ...(input.closedSections !== undefined ? { closedSections: input.closedSections } : {}),
        });
        generator = 'loft';
        break;
      case 'sweep': {
        const profile = asVec2Array(input.profile, 'profile', 2);
        const rail = asVec3Array(input.path, 'path', 2);
        surface = sweepSurface(profile, rail, {
          ...(input.vSamples !== undefined ? { vSamples: input.vSamples } : {}),
          ...(input.pathSamples !== undefined ? { pathSamples: input.pathSamples } : {}),
          ...(input.closedProfile !== undefined ? { closedProfile: input.closedProfile } : {}),
        });
        generator = 'sweep';
        break;
      }
      case 'revolve': {
        surface = revolveSurface(asVec2Array(input.profile, 'profile', 2), {
          ...(input.angleDeg !== undefined ? { angleDeg: input.angleDeg } : {}),
        });
        generator = 'revolve';
        break;
      }
      default:
        throw new Tim3dError(`unsupported freeform kind "${String((input as { kind?: unknown }).kind)}"`);
    }
    validateSurface(surface);
    const material = validateMaterial({
      ...defaultMaterial(session.doc.surfaces.length, input.color),
      ...(input.color ? { color: input.color } : {}),
      ...(input.metallic !== undefined ? { metallic: input.metallic } : {}),
      ...(input.roughness !== undefined ? { roughness: input.roughness } : {}),
      ...(input.opacity !== undefined ? { opacity: input.opacity } : {}),
    });
    const ts = nowIso();
    const part: SurfacePart = {
      id: randomId('srf'),
      name,
      kind: 'nurbs',
      surface,
      material,
      visible: true,
      generator,
      createdAt: ts,
      updatedAt: ts,
    };
    const candidate = cloneDocument(session.doc);
    candidate.surfaces.push(part);
    this.commit(session, candidate, { action: `nurbs.${generator}`, label: `Create ${generator} surface "${name}"`, actor });
    return {
      part,
      session,
      summary: `Created NURBS surface "${name}" (${summarizeSurface(surface)}, area ${fmtNum(surfaceQuality(surface).area, 2)})`,
    };
  }

  /** One tool-facing semantic subdivision-surface creation action. */
  async createSubdivision(
    sessionId: string,
    input: SubdCreateInput,
    actor: HistoryActor = 'agent',
  ): Promise<{ part: SubdPart; session: SessionState; summary: string }> {
    const session = this.getSession(sessionId);
    const name = assertName(input.name, 'subdivision name');
    if (findSubdByName(session.doc, name)) throw new Tim3dError(`A subdivision surface named "${name}" already exists`);
    if (findSurfaceByName(session.doc, name)) throw new Tim3dError(`A NURBS surface named "${name}" already exists`);
    const scheme = asSubdScheme(input.scheme ?? 'catmull-clark');
    const displayLevel = asSubdDisplayLevel(input.displayLevel, 2);
    const vertices = asSubdVertices(input.vertices);
    const faces = asSubdFaces(input.faces, vertices.length);
    const cage: PolygonMesh = { vertices, faces };
    const topology = validateSubdCage(cage, scheme, displayLevel);
    const tags = asSubdTags(cage, input.creaseEdges, input.semiSharpEdges, input.corners);
    const topologyLint = analyzeSubdTopology(cage, scheme);
    const material = validateMaterial({
      ...defaultMaterial(session.doc.subdivisions.length + session.doc.surfaces.length, input.color),
      ...(input.color ? { color: input.color } : {}),
      ...(input.metallic !== undefined ? { metallic: Number(input.metallic) } : {}),
      ...(input.roughness !== undefined ? { roughness: Number(input.roughness) } : {}),
      ...(input.opacity !== undefined ? { opacity: Number(input.opacity) } : {}),
    });
    const ts = nowIso();
    const part: SubdPart = {
      id: randomId('subd'),
      name,
      kind: 'subd',
      scheme,
      cage,
      creaseEdges: tags.creaseEdges,
      semiSharpEdges: tags.semiSharpEdges ?? [],
      corners: tags.corners,
      displayLevel,
      limitPreview: input.limitPreview === true,
      material,
      visible: true,
      generator: 'cage',
      createdAt: ts,
      updatedAt: ts,
    };
    const candidate = cloneDocument(session.doc);
    candidate.subdivisions.push(part);
    this.commit(session, candidate, {
      action: 'subd.create',
      label: `Create subdivision surface "${name}"`,
      actor,
    });
    const label = scheme === 'catmull-clark' ? 'Catmull–Clark' : 'Loop';
    const summary = [
      `Created SubD "${name}" (${label})`,
      `cage ${topology.summary.vertexCount}V/${topology.summary.edgeCount}E/${topology.summary.faceCount}F`,
      `${topology.summary.boundaryLoops} boundary loop(s), ${topology.summary.components} component(s)`,
      `${tags.creaseEdges.length} crease edge(s), ${tags.corners.length} corner(s), ${(tags.semiSharpEdges ?? []).length} semi-sharp edge(s)`,
      `cage topology ${topologyLint.triangleFaceCount} tri/${topologyLint.quadFaceCount} quad/${topologyLint.ngonFaceCount} n-gon; ${topologyLint.irregularInteriorVertexCount} irregular interior vertex(es)`,
      `display level ${displayLevel} ≈ ${estimateSubdFaces(cage, scheme, displayLevel)} faces`,
    ].join('; ');
    return { part, session, summary };
  }

  /** One tool-facing subdivision edit batch: cage points, display level, material and visibility. */
  async editSubdivision(
    sessionId: string,
    input: SubdEditInput,
  ): Promise<{ session: SessionState; summary: string }> {
    const session = this.getSession(sessionId);
    const part = findSubdByName(session.doc, input.name);
    if (!part) throw new Tim3dError(`No subdivision surface named "${input.name}"`);
    if (!Array.isArray(input.ops) || input.ops.length === 0) throw new Tim3dError('Edit needs at least one operation');
    let cage = clonePolygonMesh(part.cage);
    let material = { ...part.material };
    let visible = part.visible;
    let displayLevel = part.displayLevel;
    let limitPreview = part.limitPreview === true;
    let creaseEdges: CreaseEdge[] = part.creaseEdges.map((edge) => [edge[0], edge[1]] as CreaseEdge);
    let semiSharpEdges: SemiSharpEdge[] = (part.semiSharpEdges ?? []).map((item) => ({ edge: [item.edge[0], item.edge[1]] as CreaseEdge, sharpness: item.sharpness }));
    let corners = [...part.corners];
    const descriptions: string[] = [];
    for (const op of input.ops) {
      switch (op.op) {
        case 'set_point': {
          const i = Number(op.i);
          if (!Number.isInteger(i) || i < 0 || i >= cage.vertices.length) {
            throw new Tim3dError(`set_point index ${String(op.i)} is outside the cage (${cage.vertices.length} vertices)`);
          }
          if (!isVec3(op.point)) throw new Tim3dError('set_point requires a finite point [x,y,z]');
          cage.vertices[i] = [op.point[0], op.point[1], op.point[2]];
          descriptions.push(`V[${i}]`);
          break;
        }
        case 'subdivide_cage': {
          const levels = op.levels === undefined ? 1 : Number(op.levels);
          if (!Number.isInteger(levels) || levels < 1 || levels > 2) {
            throw new Tim3dError('subdivide_cage levels must be an integer from 1 through 2');
          }
          const refined = subdivideTagged(cage, part.scheme, levels, {
            creaseEdges,
            semiSharpEdges,
            corners,
          });
          if (refined.mesh.vertices.length > MAX_SUBD_CAGE_VERTICES || refined.mesh.faces.length > MAX_SUBD_CAGE_FACES) {
            throw new Tim3dError(`Subdivision cage refinement would exceed the cage limit (${MAX_SUBD_CAGE_VERTICES} vertices/faces)`);
          }
          cage = refined.mesh;
          creaseEdges = refined.tags.creaseEdges;
          semiSharpEdges = refined.tags.semiSharpEdges ?? [];
          corners = refined.tags.corners;
          displayLevel = Math.max(0, displayLevel - levels);
          descriptions.push(`cage×${levels}`);
          break;
        }
        case 'insert_ring_loop': {
          const offset = op.offset === undefined ? 0.5 : Number(op.offset);
          if (!Number.isFinite(offset) || offset <= 0 || offset >= 1) throw new Tim3dError('insert_ring_loop offset must be strictly between 0 and 1');
          const result = insertRingLoop(cage, asSubdEdge(op.edge, 'insert_ring_loop edge'), { offset, flip: op.flip === true });
          if (result.mesh.vertices.length > MAX_SUBD_CAGE_VERTICES || result.mesh.faces.length > MAX_SUBD_CAGE_FACES) {
            throw new Tim3dError(`Subdivision cage loop insertion would exceed the cage limit (${MAX_SUBD_CAGE_VERTICES} vertices/faces)`);
          }
          const midpointByEdge = new Map(result.splitEdges.map((item) => [subdEdgeKey(item.edge), item.midpoint]));
          creaseEdges = creaseEdges.flatMap((edge) => {
            const midpoint = midpointByEdge.get(subdEdgeKey(edge));
            return midpoint === undefined ? [[edge[0], edge[1]] as CreaseEdge] : [[edge[0], midpoint] as CreaseEdge, [midpoint, edge[1]] as CreaseEdge];
          });
          semiSharpEdges = semiSharpEdges.flatMap((item) => {
            const midpoint = midpointByEdge.get(subdEdgeKey(item.edge));
            return midpoint === undefined
              ? [item]
              : [
                  { edge: [item.edge[0], midpoint] as CreaseEdge, sharpness: item.sharpness },
                  { edge: [midpoint, item.edge[1]] as CreaseEdge, sharpness: item.sharpness },
                ];
          });
          cage = result.mesh;
          descriptions.push(`ring loop ${result.ringFaceCount} faces${result.closed ? '' : ' (open)'}`);
          break;
        }
        case 'set_creases': {
          const next = asSubdTags(cage, op.edges, semiSharpEdges, corners);
          creaseEdges = next.creaseEdges;
          descriptions.push(`creases=${creaseEdges.length}`);
          break;
        }
        case 'set_semi_sharp': {
          const next = asSubdTags(cage, creaseEdges, op.semiSharpEdges, corners);
          semiSharpEdges = next.semiSharpEdges ?? [];
          descriptions.push(`semi-sharp=${semiSharpEdges.length}`);
          break;
        }
        case 'set_corners': {
          const next = asSubdTags(cage, creaseEdges, semiSharpEdges, op.corners);
          corners = next.corners;
          descriptions.push(`corners=${corners.length}`);
          break;
        }
        case 'set_display_level': {
          if (op.level === undefined) throw new Tim3dError('set_display_level requires a level');
          displayLevel = asSubdDisplayLevel(op.level);
          descriptions.push(`level=${displayLevel}`);
          break;
        }
        case 'set_limit_preview': {
          limitPreview = op.limitPreview === true;
          descriptions.push(limitPreview ? 'limit-preview' : 'display-preview');
          break;
        }
        case 'set_material': {
          material = validateMaterial({
            ...material,
            ...(op.color !== undefined ? { color: op.color } : {}),
            ...(op.metallic !== undefined ? { metallic: Number(op.metallic) } : {}),
            ...(op.roughness !== undefined ? { roughness: Number(op.roughness) } : {}),
            ...(op.opacity !== undefined ? { opacity: Number(op.opacity) } : {}),
          });
          descriptions.push('material');
          break;
        }
        case 'set_visible': {
          visible = op.visible !== false;
          descriptions.push(visible ? 'show' : 'hide');
          break;
        }
        case 'transform': {
          if (!hasTransformInput(op)) throw new Tim3dError('transform requires at least one of translate, rotateDeg or scale');
          const transform = parseFreeformTransform(op);
          const pivot = transform.pivot ?? pointsCenter(cage.vertices);
          for (let i = 0; i < cage.vertices.length; i++) {
            cage.vertices[i] = applyFreeformTransform(cage.vertices[i]!, transform, pivot);
          }
          descriptions.push('transform');
          break;
        }
        default:
          throw new Tim3dError(`unknown subdivision edit op "${String((op as { op?: unknown }).op)}"`);
      }
    }
    const topology = validateSubdCage(cage, part.scheme, displayLevel);
    const tags = asSubdTags(cage, creaseEdges, semiSharpEdges, corners);
    const topologyLint = analyzeSubdTopology(cage, part.scheme);
    const candidate = cloneDocument(session.doc);
    const target = candidate.subdivisions.find((item) => item.id === part.id)!;
    target.cage = cage;
    target.creaseEdges = tags.creaseEdges;
    target.semiSharpEdges = tags.semiSharpEdges ?? [];
    target.corners = tags.corners;
    target.material = material;
    target.visible = visible;
    target.displayLevel = displayLevel;
    target.limitPreview = limitPreview;
    target.updatedAt = nowIso();
    const label = `Edit SubD "${part.name}": ${descriptions.slice(0, 4).join(', ')}${descriptions.length > 4 ? '…' : ''}`;
    this.commit(session, candidate, { action: 'subd.edit', label, actor: input.actor ?? 'agent' });
    const summary = [
      `Updated SubD "${part.name}" (${descriptions.length} op${descriptions.length === 1 ? '' : 's'})`,
      `cage ${topology.summary.vertexCount}V/${topology.summary.edgeCount}E/${topology.summary.faceCount}F`,
      `${tags.creaseEdges.length} crease edge(s), ${tags.corners.length} corner(s), ${(tags.semiSharpEdges ?? []).length} semi-sharp edge(s)`,
      `cage topology ${topologyLint.triangleFaceCount} tri/${topologyLint.quadFaceCount} quad/${topologyLint.ngonFaceCount} n-gon; ${topologyLint.irregularInteriorVertexCount} irregular interior vertex(es)`,
      `display level ${displayLevel} ≈ ${estimateSubdFaces(cage, part.scheme, displayLevel)} faces`,
      `${limitPreview ? 'limit' : 'display'} preview`,
    ].join('; ');
    return { session, summary };
  }

  async deleteSubdivision(
    sessionId: string,
    name: string,
    actor: HistoryActor = 'agent',
  ): Promise<{ session: SessionState; summary: string }> {
    const session = this.getSession(sessionId);
    const part = findSubdByName(session.doc, name);
    if (!part) throw new Tim3dError(`No subdivision surface named "${name}"`);
    const candidate = cloneDocument(session.doc);
    candidate.subdivisions = candidate.subdivisions.filter((item) => item.id !== part.id);
    this.commit(session, candidate, { action: 'subd.delete', label: `Delete SubD "${part.name}"`, actor });
    return { session, summary: `Deleted subdivision surface "${part.name}"` };
  }

  /**
   * Exact smooth-limit probe for one cage vertex. Tagged cages are rejected
   * because tag-aware limit masks are not implemented; the display/refinement
   * path still handles tags.
   */
  async probeSubdivisionLimit(
    sessionId: string,
    name: string,
    vertex: number,
  ): Promise<{ partName: string; scheme: 'catmull-clark' | 'loop'; evaluation: LimitEvaluation }> {
    const session = this.getSession(sessionId);
    const part = findSubdByName(session.doc, name);
    if (!part) throw new Tim3dError(`No subdivision surface named "${name}"`);
    const tagCount = part.creaseEdges.length + (part.semiSharpEdges ?? []).length + part.corners.length;
    if (tagCount > 0) {
      throw new Tim3dError(`SubD "${name}" has ${tagCount} crease/semi-sharp/corner tag(s); tag-aware limit evaluation is not implemented`);
    }
    if (!Number.isInteger(vertex)) throw new Tim3dError('limit vertex must be an integer');
    const evaluation = evaluateLimit(part.cage, part.scheme, vertex);
    return { partName: part.name, scheme: part.scheme, evaluation };
  }

  /**
   * Fit a live NURBS surface or SubD cage to supplied orthographic silhouette
   * targets using the existing analytic-gradient fit optimizers. Dry-run by
   * default; apply=true updates the source in one undoable revision.
   */
  async fitSilhouette(
    sessionId: string,
    input: SilhouetteFitInput,
    actor: HistoryActor = 'agent',
  ): Promise<SilhouetteFitResult> {
    const session = this.getSession(sessionId);
    const name = assertName(input.name, 'silhouette fit name');
    const views = asSilhouetteViews(input.views);
    const silhouette = asSilhouetteOptions(input);
    const cotanWeight = asSilhouetteCotanWeight(input);
    const maxIterations = asSilhouetteIterations(input);
    const initialStep = asSilhouetteInitialStep(input);
    const maxBacktracks = asSilhouetteMaxBacktracks(input);
    const lbfgs = (maxIterations !== undefined || initialStep !== undefined || maxBacktracks !== undefined)
      ? { ...(maxIterations !== undefined ? { maxIterations } : {}), ...(initialStep !== undefined ? { initialStep } : {}), ...(maxBacktracks !== undefined ? { maxBacktracks } : {}) }
      : undefined;
    const surface = findSurfaceByName(session.doc, name);
    const subd = findSubdByName(session.doc, name);
    if (surface && subd) throw new Tim3dError(`Name "${name}" is ambiguous between a NURBS surface and a SubD surface`);
    const apply = input.apply === true;
    if (surface) {
      const optimizeControlPoints = input.optimizeControlPoints === undefined ? true : input.optimizeControlPoints === true;
      const optimizeWeights = input.optimizeWeights === true;
      if (!optimizeControlPoints && !optimizeWeights) throw new Tim3dError('silhouette NURBS fit needs optimizeControlPoints or optimizeWeights');
      const uSamples = asSilhouetteSampleCount(input.uSamples, 'uSamples');
      const vSamples = asSilhouetteSampleCount(input.vSamples, 'vSamples');
      let weightAnchor: [number, number] | undefined;
      if (input.weightAnchor !== undefined) {
        if (!Array.isArray(input.weightAnchor) || input.weightAnchor.length !== 2 || !Number.isInteger(Number(input.weightAnchor[0])) || !Number.isInteger(Number(input.weightAnchor[1]))) {
          throw new Tim3dError('silhouette weightAnchor must be two integer control indices');
        }
        weightAnchor = [Number(input.weightAnchor[0]), Number(input.weightAnchor[1])];
      }
      const result = optimizeNurbsSilhouette(surface.surface, {
        views,
        silhouette,
        ...(cotanWeight !== undefined ? { cotanWeight } : {}),
        ...(uSamples !== undefined ? { uSamples } : {}),
        ...(vSamples !== undefined ? { vSamples } : {}),
        optimizeControlPoints,
        optimizeWeights,
        ...(weightAnchor !== undefined ? { weightAnchor } : {}),
        ...(lbfgs !== undefined ? { lbfgs } : {}),
      });
      if (!Number.isFinite(result.final.value)) throw new Tim3dError('silhouette fit returned a non-finite final energy');
      if (apply) {
        validateSurface(result.surface);
        const candidate = cloneDocument(session.doc);
        const target = candidate.surfaces.find((item) => item.id === surface.id)!;
        target.surface = result.surface;
        target.updatedAt = nowIso();
        this.commit(session, candidate, {
          action: 'fit.silhouette',
          label: `Fit NURBS "${surface.name}" silhouette (${views.length} view${views.length === 1 ? '' : 's'})`,
          actor,
        });
      }
      const summary = `Silhouette fit "${name}" (NURBS): E ${fmtNum(result.initial.value, 6)} → ${fmtNum(result.final.value, 6)}, ${views.length} view(s), ${result.lbfgs.iterations} L-BFGS iterations (${result.lbfgs.reason}); ${apply ? 'applied' : 'dry-run; set apply=true to commit'}.`;
      return {
        kind: 'nurbs', partName: name, applied: apply,
        initialEnergy: result.initial.value, finalEnergy: result.final.value,
        viewCount: views.length, iterations: result.lbfgs.iterations, reason: result.lbfgs.reason,
        revision: session.doc.revision, summary,
      };
    }
    if (subd) {
      if (input.optimizeWeights === true) throw new Tim3dError('optimizeWeights is only available for NURBS silhouette fitting');
      const result = optimizeSubdCageSilhouette(subd.cage, {
        scheme: subd.scheme,
        levels: subd.displayLevel,
        views,
        silhouette,
        ...(cotanWeight !== undefined ? { cotanWeight } : {}),
        ...(lbfgs !== undefined ? { lbfgs } : {}),
      });
      if (!Number.isFinite(result.final.value)) throw new Tim3dError('silhouette fit returned a non-finite final energy');
      if (apply) {
        validateSubdCage(result.cage, subd.scheme, subd.displayLevel);
        const candidate = cloneDocument(session.doc);
        const target = candidate.subdivisions.find((item) => item.id === subd.id)!;
        target.cage = result.cage;
        target.updatedAt = nowIso();
        this.commit(session, candidate, {
          action: 'fit.silhouette',
          label: `Fit SubD "${subd.name}" cage silhouette (${views.length} view${views.length === 1 ? '' : 's'})`,
          actor,
        });
      }
      const summary = `Silhouette fit "${name}" (SubD ${subd.scheme}, level ${subd.displayLevel}): E ${fmtNum(result.initial.value, 6)} → ${fmtNum(result.final.value, 6)}, ${views.length} view(s), ${result.lbfgs.iterations} L-BFGS iterations (${result.lbfgs.reason}); ${apply ? 'applied' : 'dry-run; set apply=true to commit'}.`;
      return {
        kind: 'subdivision', partName: name, applied: apply,
        initialEnergy: result.initial.value, finalEnergy: result.final.value,
        viewCount: views.length, iterations: result.lbfgs.iterations, reason: result.lbfgs.reason,
        revision: session.doc.revision, summary,
      };
    }
    throw new Tim3dError(`No NURBS or SubD object named "${name}"`);
  }

  /** One tool-facing freeform edit batch. */
  async editFreeform(
    sessionId: string,
    input: { name: string; ops: FreeformEditOp[]; actor?: HistoryActor },
  ): Promise<{ session: SessionState; summary: string }> {
    const session = this.getSession(sessionId);
    const part = findSurfaceByName(session.doc, input.name);
    if (!part) throw new Tim3dError(`No NURBS surface named "${input.name}"`);
    if (!Array.isArray(input.ops) || input.ops.length === 0) throw new Tim3dError('Edit needs at least one operation');
    let surface = cloneSurface(part.surface);
    let material = { ...part.material };
    let visible = part.visible;
    const descriptions: string[] = [];
    for (const op of input.ops) {
      switch (op.op) {
        case 'set_point': {
          const i = Number(op.i);
          const j = Number(op.j);
          if (!Number.isInteger(i) || !Number.isInteger(j)) throw new Tim3dError('set_point requires integer i and j');
          if (i < 0 || i >= surface.controlPoints.length || j < 0 || j >= surface.controlPoints[0]!.length) {
            throw new Tim3dError(`set_point index (${i},${j}) is outside the control net ${surface.controlPoints.length}×${surface.controlPoints[0]!.length}`);
          }
          if (!isVec3(op.point)) throw new Tim3dError('set_point requires a finite point [x,y,z]');
          surface.controlPoints[i]![j] = [op.point[0], op.point[1], op.point[2]];
          descriptions.push(`P[${i},${j}]`);
          break;
        }
        case 'set_weight': {
          const i = Number(op.i);
          const j = Number(op.j);
          const w = Number(op.weight);
          if (!Number.isInteger(i) || !Number.isInteger(j)) throw new Tim3dError('set_weight requires integer i and j');
          if (i < 0 || i >= surface.controlPoints.length || j < 0 || j >= surface.controlPoints[0]!.length) {
            throw new Tim3dError(`set_weight index (${i},${j}) is outside the control net`);
          }
          if (!Number.isFinite(w) || w <= 0) throw new Tim3dError('weight must be finite and > 0');
          surface.weights[i]![j] = w;
          descriptions.push(`w[${i},${j}]=${fmtNum(w, 3)}`);
          break;
        }
        case 'insert_knot': {
          const direction = op.direction === 'v' ? 'v' : 'u';
          if (!Number.isFinite(Number(op.value))) throw new Tim3dError('insert_knot requires a finite value');
          surface = insertSurfaceKnot(surface, direction, Number(op.value), Math.max(1, Math.floor(Number(op.times ?? 1))));
          descriptions.push(`knot ${direction}=${fmtNum(Number(op.value), 3)}`);
          break;
        }
        case 'set_material': {
          material = validateMaterial({
            ...material,
            ...(op.color !== undefined ? { color: op.color } : {}),
            ...(op.metallic !== undefined ? { metallic: Number(op.metallic) } : {}),
            ...(op.roughness !== undefined ? { roughness: Number(op.roughness) } : {}),
            ...(op.opacity !== undefined ? { opacity: Number(op.opacity) } : {}),
          });
          descriptions.push('material');
          break;
        }
        case 'set_visible': {
          visible = op.visible !== false;
          descriptions.push(visible ? 'show' : 'hide');
          break;
        }
        case 'transform': {
          if (!hasTransformInput(op)) throw new Tim3dError('transform requires at least one of translate, rotateDeg or scale');
          const transform = parseFreeformTransform(op);
          const points = surface.controlPoints.flat();
          const pivot = transform.pivot ?? pointsCenter(points);
          for (let i = 0; i < surface.controlPoints.length; i++) {
            for (let j = 0; j < surface.controlPoints[i]!.length; j++) {
              surface.controlPoints[i]![j] = applyFreeformTransform(surface.controlPoints[i]![j]!, transform, pivot);
            }
          }
          descriptions.push('transform');
          break;
        }
        default:
          throw new Tim3dError(`unknown edit op "${String((op as { op?: unknown }).op)}"`);
      }
    }
    validateSurface(surface);
    const candidate = cloneDocument(session.doc);
    const target = candidate.surfaces.find((s) => s.id === part.id)!;
    target.surface = surface;
    target.material = material;
    target.visible = visible;
    target.updatedAt = nowIso();
    const label = `Edit NURBS "${part.name}": ${descriptions.slice(0, 4).join(', ')}${descriptions.length > 4 ? '…' : ''}`;
    this.commit(session, candidate, { action: 'nurbs.edit', label, actor: input.actor ?? 'agent' });
    const q = surfaceQuality(surface);
    return {
      session,
      summary: `Updated "${part.name}" (${descriptions.length} op${descriptions.length === 1 ? '' : 's'}); ${summarizeSurface(surface)}, area ${fmtNum(q.area, 2)}, K∈[${fmtNum(q.gaussian.min, 3)}, ${fmtNum(q.gaussian.max, 3)}]`,
    };
  }

  async deleteFreeform(sessionId: string, name: string, actor: HistoryActor = 'agent'): Promise<{ session: SessionState; summary: string }> {
    const session = this.getSession(sessionId);
    const part = findSurfaceByName(session.doc, name);
    if (!part) throw new Tim3dError(`No NURBS surface named "${name}"`);
    assertNoDesignFeaturesOnSurface(session.doc, part.id);
    const candidate = cloneDocument(session.doc);
    candidate.surfaces = candidate.surfaces.filter((s) => s.id !== part.id);
    this.commit(session, candidate, { action: 'nurbs.delete', label: `Delete NURBS "${part.name}"`, actor });
    return { session, summary: `Deleted NURBS surface "${part.name}"` };
  }

  /**
   * Register a named semantic feature. The feature is the stable target of
   * probes; intents refer to its id, so a later control-net edit or surface
   * rename does not silently retarget the design contract.
   */
  defineDesignFeature(
    sessionId: string,
    input: DesignFeatureInput,
    actor: HistoryActor = 'agent',
  ): { feature: DesignFeature; session: SessionState; summary: string } {
    const session = this.getSession(sessionId);
    const normalized = normalizeFeatureInput(session.doc, input);
    const ts = nowIso();
    const feature: DesignFeature = {
      id: randomId('feat'),
      ...normalized,
      createdAt: ts,
      updatedAt: ts,
    };
    const candidate = cloneDocument(session.doc);
    candidate.features.push(feature);
    this.commit(session, candidate, {
      action: 'design.feature',
      label: `Define design feature "${feature.name}"`,
      actor,
    });
    return {
      feature,
      session,
      summary: `Defined design feature "${feature.name}" (${feature.id}) on surface "${normalized.surfaceId}"`,
    };
  }

  /** Add a persistent, machine-checkable design intent. */
  addDesignIntent(
    sessionId: string,
    input: DesignIntentInput,
    actor: HistoryActor = 'agent',
  ): { intent: DesignIntent; session: SessionState; summary: string } {
    const session = this.getSession(sessionId);
    const normalized = normalizeIntentInput(session.doc, input);
    const ts = nowIso();
    const intent: DesignIntent = {
      id: randomId('dint'),
      ...normalized,
      status: 'active',
      createdAt: ts,
      updatedAt: ts,
    };
    const candidate = cloneDocument(session.doc);
    candidate.intents.push(intent);
    this.commit(session, candidate, {
      action: 'design.intent',
      label: `Add design intent "${intent.title}"`,
      actor,
    });
    return {
      intent,
      session,
      summary: `Added design intent "${intent.title}" (${intent.id}, ${intent.kind})`,
    };
  }

  /**
   * Explicitly revise an intent. The note is required and recorded with the
   * actor/time: this is the audited approval event that lets an accepted
   * design trade replace a previously protected boundary.
   */
  reviseDesignIntent(
    sessionId: string,
    input: DesignIntentRevisionInput & { note: string },
    actor: HistoryActor = 'agent',
  ): { intent: DesignIntent; session: SessionState; summary: string } {
    const session = this.getSession(sessionId);
    const note = typeof input.note === 'string' ? input.note.trim() : '';
    if (!note) throw new Tim3dError('revise requires a non-empty note recording the user approval');
    if (note.length > 2400) throw new Tim3dError('approval note is too long (limit 2400 chars)');
    const { intent, patch } = normalizeIntentRevisionInput(session.doc, input);
    const candidate = cloneDocument(session.doc);
    const target = candidate.intents.find((item) => item.id === intent.id)!;
    Object.assign(target, patch);
    target.updatedAt = nowIso();
    target.approval = { actor, at: target.updatedAt, note };
    const changes = Object.keys(patch).join(', ');
    this.commit(session, candidate, {
      action: 'design.intent',
      label: `Revise design intent "${target.title}" (${changes}) — approved: ${note.slice(0, 180)}`,
      actor,
    });
    return {
      intent: target,
      session,
      summary: `Revised design intent "${target.title}" (${target.id}): ${changes}. Approval recorded from ${actor}.`,
    };
  }

  /** Retire an intent without deleting its history; this is also an explicit note-bearing approval. */
  retireDesignIntent(
    sessionId: string,
    id: string,
    note: string,
    actor: HistoryActor = 'agent',
  ): { intent: DesignIntent; session: SessionState; summary: string } {
    return this.reviseDesignIntent(sessionId, { id, status: 'retired', note }, actor);
  }

  /** Remove a feature only when no active intent uses it; retired intents may keep history. */
  removeDesignFeature(
    sessionId: string,
    featureRef: string,
    actor: HistoryActor = 'agent',
  ): { session: SessionState; summary: string } {
    const session = this.getSession(sessionId);
    const feature = resolveFeatureRef(session.doc, featureRef);
    assertNoDesignIntentsOnFeature(session.doc, feature.id);
    const candidate = cloneDocument(session.doc);
    candidate.features = candidate.features.filter((item) => item.id !== feature.id);
    this.commit(session, candidate, {
      action: 'design.feature',
      label: `Remove design feature "${feature.name}"`,
      actor,
    });
    return { session, summary: `Removed design feature "${feature.name}" (${feature.id})` };
  }

  designInspection(sessionId: string): DesignInspection {
    return buildDesignInspection(this.getSession(sessionId).doc);
  }

  designReport(sessionId: string, options: { intentIds?: Iterable<string> } = {}) {
    return evaluateDesignReport(this.getSession(sessionId).doc, options);
  }

  designLedgerText(sessionId: string): string {
    const session = this.getSession(sessionId);
    return formatDesignInspection(session.doc, buildDesignInspection(session.doc));
  }

  private mutateSurface(
    session: SessionState,
    surfaceId: string,
    actor: HistoryActor,
    action: string,
    label: string,
    change: (part: SurfacePart) => void,
  ): void {
    const part = findSurfaceById(session.doc, surfaceId);
    if (!part) throw new Tim3dError(`Unknown surface id "${surfaceId}"`);
    const candidate = cloneDocument(session.doc);
    const target = candidate.surfaces.find((s) => s.id === surfaceId)!;
    change(target);
    target.updatedAt = nowIso();
    this.commit(session, candidate, { action, label, actor });
  }

  /** Direct UI/control edit of a single control point, with optional drag coalescing. */
  setControlPoint(
    sessionId: string,
    input: { surfaceId: string; i: number; j: number; point: Vec3; mode?: ControlEditMode },
    actor: HistoryActor = 'human',
  ): SessionState {
    const session = this.getSession(sessionId);
    const mode = controlEditMode(input.mode);
    if (mode === 'cancel') {
      if (!session.transientBase) return session;
      const currentRev = session.doc.revision;
      const restored = cloneDocument(session.transientBase);
      restored.revision = currentRev + 1;
      restored.updatedAt = nowIso();
      session.doc = restored;
      session.transientBase = null;
      session.transientMeta = null;
      this.invalidate(session);
      this.safePersist(session);
      this.broadcast(session, { action: 'nurbs.cancel', label: 'Control edit cancelled', actor });
      return session;
    }
    const part = findSurfaceById(session.doc, input.surfaceId);
    if (!part) throw new Tim3dError(`Unknown surface id "${input.surfaceId}"`);
    if (!Number.isInteger(input.i) || !Number.isInteger(input.j) || !isVec3(input.point)) throw new Tim3dError('Invalid control point edit');
    if (input.i < 0 || input.i >= part.surface.controlPoints.length || input.j < 0 || input.j >= part.surface.controlPoints[0]!.length) {
      throw new Tim3dError('Control point index is out of range');
    }
    const setPoint = (doc: SceneDocument): void => {
      const target = findSurfaceById(doc, input.surfaceId)!;
      target.surface.controlPoints[input.i]![input.j] = [input.point[0], input.point[1], input.point[2]];
      target.updatedAt = nowIso();
    };
    const label = `Move control point P[${input.i},${input.j}] on "${part.name}"`;
    if (mode === 'transient') {
      if (!session.transientBase) {
        session.transientBase = cloneDocument(session.doc);
        session.transientMeta = { action: 'nurbs.move_point', label, actor };
      }
      const next = cloneDocument(session.doc);
      next.sessionId = session.doc.sessionId;
      next.id = session.doc.id;
      next.createdAt = session.doc.createdAt;
      next.revision = session.doc.revision + 1;
      next.updatedAt = nowIso();
      setPoint(next);
      session.doc = next;
      this.invalidate(session);
      return session;
    }
    if (mode === 'commit' && session.transientBase) {
      const base = session.transientBase;
      const meta = session.transientMeta ?? { action: 'nurbs.move_point', label, actor };
      const next = cloneDocument(session.doc);
      setPoint(next);
      // Discard the uncommitted preview before entering the single transaction
      // path. commit() then validates/gates the final candidate, records the
      // pre-drag base as undo and clears the transient state.
      session.doc = base;
      session.transientBase = null;
      session.transientMeta = null;
      this.invalidate(session);
      this.commit(session, next, meta);
      return session;
    }
    this.mutateSurface(session, input.surfaceId, actor, 'nurbs.move_point', label, (target) => {
      target.surface.controlPoints[input.i]![input.j] = [input.point[0], input.point[1], input.point[2]];
    });
    return session;
  }

  setWeight(
    sessionId: string,
    input: { surfaceId: string; i: number; j: number; weight: number; mode?: ControlEditMode },
    actor: HistoryActor = 'human',
  ): SessionState {
    const session = this.getSession(sessionId);
    const mode = controlEditMode(input.mode);
    if (mode === 'cancel') {
      if (!session.transientBase) return session;
      const currentRev = session.doc.revision;
      const restored = cloneDocument(session.transientBase);
      restored.revision = currentRev + 1;
      restored.updatedAt = nowIso();
      session.doc = restored;
      session.transientBase = null;
      session.transientMeta = null;
      this.invalidate(session);
      this.safePersist(session);
      this.broadcast(session, { action: 'nurbs.cancel', label: 'Weight edit cancelled', actor });
      return session;
    }
    const part = findSurfaceById(session.doc, input.surfaceId);
    if (!part) throw new Tim3dError(`Unknown surface id "${input.surfaceId}"`);
    if (!Number.isFinite(input.weight) || input.weight <= 0) throw new Tim3dError('Weight must be finite and > 0');
    if (!Number.isInteger(input.i) || !Number.isInteger(input.j) || input.i < 0 || input.i >= part.surface.controlPoints.length || input.j < 0 || input.j >= part.surface.controlPoints[0]!.length) {
      throw new Tim3dError('Control point index is out of range');
    }
    const label = `Set weight w[${input.i},${input.j}] on "${part.name}"`;
    const setWeight = (doc: SceneDocument): void => {
      const target = findSurfaceById(doc, input.surfaceId)!;
      target.surface.weights[input.i]![input.j] = input.weight;
      target.updatedAt = nowIso();
    };
    if (mode === 'transient') {
      if (!session.transientBase) {
        session.transientBase = cloneDocument(session.doc);
        session.transientMeta = { action: 'nurbs.set_weight', label, actor };
      }
      const next = cloneDocument(session.doc);
      next.revision = session.doc.revision + 1;
      next.updatedAt = nowIso();
      setWeight(next);
      session.doc = next;
      this.invalidate(session);
      return session;
    }
    if (mode === 'commit' && session.transientBase) {
      const base = session.transientBase;
      const meta = session.transientMeta ?? { action: 'nurbs.set_weight', label, actor };
      const next = cloneDocument(session.doc);
      setWeight(next);
      session.doc = base;
      session.transientBase = null;
      session.transientMeta = null;
      this.invalidate(session);
      this.commit(session, next, meta);
      return session;
    }
    this.mutateSurface(session, input.surfaceId, actor, 'nurbs.set_weight', label, (target) => {
      target.surface.weights[input.i]![input.j] = input.weight;
    });
    return session;
  }

  insertKnot(sessionId: string, input: { surfaceId: string; direction: 'u' | 'v'; value: number; times?: number }, actor: HistoryActor = 'human'): SessionState {
    const session = this.getSession(sessionId);
    const part = findSurfaceById(session.doc, input.surfaceId);
    if (!part) throw new Tim3dError(`Unknown surface id "${input.surfaceId}"`);
    if (!Number.isFinite(input.value)) throw new Tim3dError('Knot value must be finite');
    const label = `Insert ${input.direction.toUpperCase()} knot ${fmtNum(input.value, 3)} on "${part.name}"`;
    let updatedSurface: NurbsSurface;
    try {
      updatedSurface = insertSurfaceKnot(part.surface, input.direction, input.value, Math.max(1, Math.floor(input.times ?? 1)));
    } catch (error) {
      throw new Tim3dError(error instanceof Error ? error.message : String(error));
    }
    this.mutateSurface(session, input.surfaceId, actor, 'nurbs.insert_knot', label, (target) => {
      target.surface = updatedSurface;
    });
    return session;
  }

  setSurfaceMaterial(
    sessionId: string,
    input: { surfaceId: string; color?: string; metallic?: number; roughness?: number; opacity?: number },
    actor: HistoryActor = 'human',
  ): SessionState {
    const session = this.getSession(sessionId);
    const part = findSurfaceById(session.doc, input.surfaceId);
    if (!part) throw new Tim3dError(`Unknown surface id "${input.surfaceId}"`);
    const nextMaterial = validateMaterial({
      ...part.material,
      ...(input.color !== undefined ? { color: input.color } : {}),
      ...(input.metallic !== undefined ? { metallic: Number(input.metallic) } : {}),
      ...(input.roughness !== undefined ? { roughness: Number(input.roughness) } : {}),
      ...(input.opacity !== undefined ? { opacity: Number(input.opacity) } : {}),
    });
    this.mutateSurface(session, input.surfaceId, actor, 'nurbs.material', `Update material on "${part.name}"`, (target) => {
      target.material = nextMaterial;
    });
    return session;
  }

  setSurfaceVisibility(sessionId: string, surfaceId: string, visible: boolean, actor: HistoryActor = 'human'): SessionState {
    const session = this.getSession(sessionId);
    const part = findSurfaceById(session.doc, surfaceId);
    if (!part) throw new Tim3dError(`Unknown surface id "${surfaceId}"`);
    this.mutateSurface(session, surfaceId, actor, 'nurbs.visibility', `${visible ? 'Show' : 'Hide'} "${part.name}"`, (target) => {
      target.visible = visible;
    });
    return session;
  }

  deleteSurface(sessionId: string, surfaceId: string, actor: HistoryActor = 'human'): SessionState {
    const session = this.getSession(sessionId);
    const part = findSurfaceById(session.doc, surfaceId);
    if (!part) throw new Tim3dError(`Unknown surface id "${surfaceId}"`);
    assertNoDesignFeaturesOnSurface(session.doc, part.id);
    const candidate = cloneDocument(session.doc);
    candidate.surfaces = candidate.surfaces.filter((s) => s.id !== surfaceId);
    this.commit(session, candidate, { action: 'nurbs.delete', label: `Delete NURBS "${part.name}"`, actor });
    return session;
  }

  setTitle(sessionId: string, titleRaw: string, actor: HistoryActor = 'human'): SessionState {
    const session = this.getSession(sessionId);
    const title = titleRaw.trim().slice(0, 120) || this.defaultTitle;
    const candidate = cloneDocument(session.doc);
    candidate.title = title;
    this.commit(session, candidate, { action: 'title', label: `Rename to "${title}"`, actor });
    return session;
  }

  undo(sessionId: string, actor: HistoryActor = 'human'): SessionState {
    const session = this.getSession(sessionId);
    assertNoTransientEdit(session, 'undo');
    if (session.undo.length === 0) throw new Tim3dError('Nothing to undo');
    const current = session.doc;
    const previous = cloneDocument(session.undo.pop()!);
    session.redo.push(cloneDocument(current));
    const previousRevision = current.revision;
    previous.revision = previousRevision + 1;
    previous.updatedAt = nowIso();
    pushHistory(previous, { actor, action: 'undo', label: 'Undo' });
    session.doc = previous;
    session.transientBase = null;
    session.transientMeta = null;
    this.invalidate(session);
    this.safePersist(session);
    this.broadcast(session, { action: 'undo', label: 'Undo', actor });
    return session;
  }

  redo(sessionId: string, actor: HistoryActor = 'human'): SessionState {
    const session = this.getSession(sessionId);
    assertNoTransientEdit(session, 'redo');
    if (session.redo.length === 0) throw new Tim3dError('Nothing to redo');
    const current = session.doc;
    const next = cloneDocument(session.redo.pop()!);
    session.undo.push(cloneDocument(current));
    next.revision = current.revision + 1;
    next.updatedAt = nowIso();
    pushHistory(next, { actor, action: 'redo', label: 'Redo' });
    session.doc = next;
    session.transientBase = null;
    session.transientMeta = null;
    this.invalidate(session);
    this.safePersist(session);
    this.broadcast(session, { action: 'redo', label: 'Redo', actor });
    return session;
  }

  reset(sessionId: string, actor: HistoryActor = 'human'): SessionState {
    const session = this.getSession(sessionId);
    const candidate = cloneDocument(session.doc);
    candidate.surfaces = [];
    candidate.subdivisions = [];
    candidate.features = [];
    candidate.intents = [];
    candidate.sculta = { blocks: [], assets: {} };
    this.commit(session, candidate, { action: 'reset', label: 'Reset scene', actor });
    return session;
  }

  async loadDemo(sessionId: string, demo: DemoId = 'aurora', actor: HistoryActor = 'human'): Promise<SessionState> {
    const session = this.getSession(sessionId);
    const built = buildDemo(session.doc.sessionId, demo);
    const candidate = cloneDocument(built);
    candidate.id = session.doc.id;
    candidate.createdAt = session.doc.createdAt;
    candidate.sessionId = session.doc.sessionId;
    candidate.history = session.doc.history;
    candidate.revision = session.doc.revision;
    const title = candidate.title;
    this.commit(session, candidate, { action: 'demo', label: `Load study "${title}"`, actor });
    const runtime = await this.ensureRuntime(session);
    if (!runtime) {
      // The demo's Sculta block should be valid; surface failure is not fatal.
    }
    return session;
  }

  async handleAction(sessionId: string, action: StudioAction): Promise<ActionResponse> {
    try {
      const session = this.getSession(sessionId);
      switch (action.action) {
        case 'demo':
          await this.loadDemo(sessionId, action.example ?? 'aurora', 'human');
          break;
        case 'undo':
          this.undo(sessionId, 'human');
          break;
        case 'redo':
          this.redo(sessionId, 'human');
          break;
        case 'reset':
          this.reset(sessionId, 'human');
          break;
        case 'setTitle':
          this.setTitle(sessionId, action.title, 'human');
          break;
        case 'setSolidGroup':
          await this.setSolidGroup(sessionId, action.part, action.group, 'human');
          break;
        case 'renameGroup':
          await this.renameGroup(sessionId, action.from, action.to, 'human');
          break;
        case 'setGroupPivot':
          await this.setGroupPivot(sessionId, action.group, action.pivot, 'human');
          break;
        case 'moveInstances':
          await this.moveInstances(sessionId, action.from, action.to, 'human');
          break;
        case 'translateGroup':
          await this.translateGroup(sessionId, action.group, action.by, 'human');
          break;
        case 'rotateGroup':
          await this.rotateGroup(sessionId, action.group, action.rotateDeg, 'human');
          break;
        case 'scaleGroup':
          await this.scaleGroup(sessionId, action.group, action.scale, 'human');
          break;
        case 'setVisibility':
          this.setSurfaceVisibility(sessionId, action.surfaceId, action.visible, 'human');
          break;
        case 'setSubdVisibility': {
          const part = findSubdById(this.getSession(sessionId).doc, action.subdId);
          if (!part) throw new Tim3dError(`Unknown subdivision id "${action.subdId}"`);
          await this.editSubdivision(sessionId, {
            name: part.name,
            ops: [{ op: 'set_visible', visible: action.visible }],
            actor: 'human',
          });
          break;
        }
        case 'setSubdMaterial': {
          const part = findSubdById(this.getSession(sessionId).doc, action.subdId);
          if (!part) throw new Tim3dError(`Unknown subdivision id "${action.subdId}"`);
          await this.editSubdivision(sessionId, {
            name: part.name,
            ops: [{
              op: 'set_material',
              ...(action.color !== undefined ? { color: action.color } : {}),
              ...(action.metallic !== undefined ? { metallic: action.metallic } : {}),
              ...(action.roughness !== undefined ? { roughness: action.roughness } : {}),
              ...(action.opacity !== undefined ? { opacity: action.opacity } : {}),
            }],
            actor: 'human',
          });
          break;
        }
        case 'setSubdDisplayLevel': {
          const part = findSubdById(this.getSession(sessionId).doc, action.subdId);
          if (!part) throw new Tim3dError(`Unknown subdivision id "${action.subdId}"`);
          await this.editSubdivision(sessionId, {
            name: part.name,
            ops: [{ op: 'set_display_level', level: action.level }],
            actor: 'human',
          });
          break;
        }
        case 'setSubdLimitPreview': {
          const part = findSubdById(this.getSession(sessionId).doc, action.subdId);
          if (!part) throw new Tim3dError(`Unknown subdivision id "${action.subdId}"`);
          await this.editSubdivision(sessionId, {
            name: part.name,
            ops: [{ op: 'set_limit_preview', limitPreview: action.limitPreview === true }],
            actor: 'human',
          });
          break;
        }
        case 'subdivideSubdCage': {
          const part = findSubdById(this.getSession(sessionId).doc, action.subdId);
          if (!part) throw new Tim3dError(`Unknown subdivision id "${action.subdId}"`);
          await this.editSubdivision(sessionId, {
            name: part.name,
            ops: [{ op: 'subdivide_cage', ...(action.levels !== undefined ? { levels: action.levels } : {}) }],
            actor: 'human',
          });
          break;
        }
        case 'deleteSubd': {
          const part = findSubdById(this.getSession(sessionId).doc, action.subdId);
          if (!part) throw new Tim3dError(`Unknown subdivision id "${action.subdId}"`);
          await this.deleteSubdivision(sessionId, part.name, 'human');
          break;
        }
        case 'deleteSurface':
          this.deleteSurface(sessionId, action.surfaceId, 'human');
          break;
        case 'setMaterial':
          this.setSurfaceMaterial(sessionId, action, 'human');
          break;
        case 'setPoint':
          this.setControlPoint(sessionId, action, 'human');
          break;
        case 'setWeight':
          this.setWeight(sessionId, action, 'human');
          break;
        case 'insertKnot':
          this.insertKnot(sessionId, action, 'human');
          break;
        case 'bakeSurface':
          await this.bakeSurface(sessionId, action.surfaceId, action.thickness, action.name, action.hideSource, 'human');
          break;
        default:
          throw new Tim3dError(`Unknown studio action`);
      }
      return { ok: true, snapshot: await this.getSnapshot(sessionId) };
    } catch (error) {
      return { ok: false, error: publicErrorMessage(error) };
    }
  }

  /**
   * Compare a structurally readable review sheet with a fresh Studio render of
   * the current document. The plan's own digest only proves internal
   * consistency; this comparison checks that the delivered pixels still match
   * the model at the recorded revision.
   */
  private async reviewSheetModelMatch(
    session: SessionState,
    bytes: Uint8Array,
    sheet: ReviewSheetAnalysis,
  ): Promise<ReviewSheetModelMatch> {
    const plan = sheet.viewPlan;
    if (sheet.viewPlanStatus !== 'verified' || !plan) {
      return { status: 'skipped', reasons: ['no verified view plan'] };
    }
    if (plan.documentId !== session.doc.id || plan.revision !== session.doc.revision || plan.unit !== session.doc.unit) {
      return { status: 'skipped', reasons: ['view plan document id, revision or unit differs from the current document'] };
    }
    if (sheet.status !== 'structured') {
      return { status: 'skipped', reasons: ['review-sheet structure is not readable'] };
    }
    if (plan.width > 4096 || plan.height > 4096) {
      return { status: 'skipped', reasons: ['review sheet exceeds the 4096 px re-render limit'] };
    }
    try {
      const supplied = decodePng(bytes);
      const baseOptions: PreviewOptions = {
        view: plan.kind,
        size: plan.width,
        labels: plan.labelsRendered,
        transparent: plan.transparent,
        yawDeg: plan.yawDeg,
      };
      const variants: PreviewOptions[] = [baseOptions];
      if (session.doc.subdivisions.some((part) => part.visible)) {
        variants.push({ ...baseOptions, limitPreview: true });
      }
      for (const options of variants) {
        const rendered = await this.renderPreview(session.doc.sessionId, options);
        if (rgbaImagesEqual(supplied, decodePng(rendered.png))) {
          return { status: 'matched', reasons: [] };
        }
      }
      return {
        status: 'mismatched',
        reasons: ['fresh Studio re-render pixels differ from the supplied review sheet'],
      };
    } catch (error) {
      return { status: 'skipped', reasons: [`re-render failed: ${publicErrorMessage(error)}`] };
    }
  }

  /**
   * Read-only WishCheck acceptance report for the current document. Optionally
   * writes the full machine-readable report as a JSON manifest; geometry,
   * history and the live snapshot are never changed.
   */
  async wishCheck(sessionId: string, options: WishCheckOptions = {}): Promise<WishCheckResult> {
    const session = this.getSession(sessionId);
    const categoryRaw = options.category === undefined ? 'general' : String(options.category).trim().toLowerCase();
    if (!isWishCategory(categoryRaw)) {
      throw new Tim3dError(`Unknown wish category "${String(options.category)}" (use ${WISH_CATEGORY_IDS.join(', ')})`);
    }
    const category: WishCategory = categoryRaw;
    const caseId = options.caseId !== undefined ? String(options.caseId).trim() : undefined;
    if (caseId !== undefined && (caseId.length === 0 || caseId.length > 200)) throw new Tim3dError('caseId must be a non-empty string of at most 200 characters');
    const finishStageRaw = options.finishStage === undefined ? 'unspecified' : String(options.finishStage).trim().toLowerCase();
    if (!isWishFinishStage(finishStageRaw)) {
      throw new Tim3dError(`Unknown finish stage "${String(options.finishStage)}" (use ${WISH_FINISH_STAGES.join(', ')})`);
    }
    const finishStage = finishStageRaw;
    let expectedUnit: Unit | undefined;
    if (options.expectedUnit !== undefined && String(options.expectedUnit).trim() !== '') {
      const raw = String(options.expectedUnit).trim().toLowerCase();
      if (!(VALID_UNITS as readonly string[]).includes(raw)) {
        throw new Tim3dError(`Unknown expected unit "${String(options.expectedUnit)}" (use ${VALID_UNITS.join(', ')})`);
      }
      expectedUnit = raw as Unit;
    }
    const snapshot = await this.getSnapshot(sessionId);
    const hasSculta = session.doc.sculta.blocks.length > 0 || Object.keys(session.doc.sculta.assets).length > 0;
    const runtimeError = hasSculta && !session.runtime ? (session.lastError ?? 'The Sculta layer is unavailable') : undefined;
    let reviewBytes: Uint8Array | undefined;
    const fileEvidence = (
      rawPath: string | undefined,
      options: { reviewSheet?: boolean } = {},
    ): WishFileEvidence | undefined => {
      if (rawPath === undefined || String(rawPath).trim() === '') return undefined;
      const resolved = this.ports.files.resolveUserPath(String(rawPath).trim(), '');
      const stat = this.ports.files.stat?.(resolved.path);
      const evidence: WishFileEvidence = {
        path: resolved.path,
        exists: stat ? stat.exists : null,
        ...(stat?.bytes !== undefined ? { bytes: stat.bytes } : {}),
        ...(stat?.mtimeMs !== undefined ? { mtimeMs: stat.mtimeMs } : {}),
      };
      const reviewSheetLimit = 32 * 1024 * 1024;
      if (
        options.reviewSheet
        && stat?.exists === true
        && stat.bytes !== undefined
        && stat.bytes > 0
        && stat.bytes <= reviewSheetLimit
        && this.ports.files.read
      ) {
        try {
          const bytes = this.ports.files.read(resolved.path);
          if (bytes) {
            evidence.reviewSheet = analyzeReviewSheetPng(bytes);
            if (options.reviewSheet) reviewBytes = bytes;
          }
        } catch {
          // Optional content inspection must not destabilize the file evidence.
        }
      }
      return evidence;
    };
    const renderFile = fileEvidence(options.renderPath);
    const multiviewFile = fileEvidence(options.multiviewPath, { reviewSheet: true });
    const exportFile = fileEvidence(options.exportPath);
    if (multiviewFile?.reviewSheet?.viewPlanStatus === 'verified' && reviewBytes) {
      multiviewFile.reviewSheet.modelMatch = await this.reviewSheetModelMatch(
        session,
        reviewBytes,
        multiviewFile.reviewSheet,
      );
    }
    const report = buildWishCheck({
      doc: session.doc,
      snapshot,
      observation: session.runtime?.inspect() ?? null,
      category,
      ...(caseId !== undefined ? { caseId } : {}),
      ...(options.prompt !== undefined ? { prompt: String(options.prompt) } : {}),
      finishStage,
      ...(options.finishNote !== undefined && String(options.finishNote).trim() !== '' ? { finishNote: String(options.finishNote).trim() } : {}),
      ...(renderFile !== undefined ? { renderFile } : {}),
      ...(multiviewFile !== undefined ? { multiviewFile } : {}),
      ...(exportFile !== undefined ? { exportFile } : {}),
      ...(expectedUnit !== undefined ? { expectedUnit } : {}),
      ...(options.expectedMaxDimension !== undefined ? { expectedMaxDimension: Number(options.expectedMaxDimension) } : {}),
      ...(options.tolerancePercent !== undefined ? { tolerancePercent: Number(options.tolerancePercent) } : {}),
      ...(runtimeError !== undefined ? { runtimeError } : {}),
    });
    let manifestPath: string | undefined;
    if (options.path !== undefined && String(options.path).trim() !== '') {
      const resolved = this.ports.files.resolveUserPath(String(options.path).trim(), '.json');
      if (resolved.extension !== '.json') throw new Tim3dError('WishCheck manifest path must end in .json');
      this.ports.files.ensureParent(resolved.path);
      this.ports.files.write(resolved.path, utf8ToBytes(`${JSON.stringify(report, null, 2)}\n`));
      manifestPath = resolved.path;
    }
    return {
      report,
      text: formatWishCheckReport(report),
      ...(manifestPath !== undefined ? { manifestPath } : {}),
    };
  }

  /**
   * Replay one bridge block per candidate, committing only the first candidate
   * that produces a watertight Sculta part. Used by NURBS and SubD bakes; a
   * failed candidate never leaks into the live document or history.
   */
  private async commitBridgeAttempts(
    session: SessionState,
    engine: ScultaEngine,
    baseCandidate: SceneDocument,
    solidName: string,
    sourceName: string,
    attempts: BridgeBakeAttempt[],
    actor: HistoryActor,
  ): Promise<{ used: BridgeBakeAttempt; count: number }> {
    if (attempts.length === 0) throw new Tim3dError(`No bridge attempts were generated for "${sourceName}"`);
    let lastError: unknown;
    for (let i = 0; i < attempts.length; i++) {
      const attempt = attempts[i]!;
      const candidate = cloneDocument(baseCandidate);
      candidate.sculta.blocks.push({
        id: randomId('blk'),
        code: attempt.code,
        strict: true,
        label: attempt.label,
        createdAt: nowIso(),
      });
      let runtime: ScultaRuntime | null = null;
      try {
        runtime = ScultaRuntime.replay(engine, candidate);
        const inv = runtime.inspect().parts[solidName];
        if (!inv) throw new Error(`the baked solid "${solidName}" is missing from the Sculta scene`);
        if (!inv.watertight) throw new Error(`the baked solid "${solidName}" is not watertight (WT=bad)`);
        this.commit(session, candidate, { action: 'bridge.bake', label: attempt.label, actor }, runtime);
        return { used: attempt, count: i + 1 };
      } catch (error) {
        lastError = error;
        runtime?.free();
      }
    }
    const detail = lastError instanceof Error ? lastError.message : String(lastError);
    throw new Tim3dError(
      `Could not bake "${sourceName}" into Sculta solid "${solidName}" after ${attempts.length} attempt(s): ${publicErrorMessage(detail)}`,
    );
  }

  /**
   * Bake a NURBS surface into a watertight Sculta solid using a welded STL and
   * Sculta's `solidify` (or `load` for already closed surfaces). This hides the
   * source surface by default and records the full derivation in the document.
   */
  async bakeSurface(
    sessionId: string,
    surfaceId: string,
    thicknessInput?: number,
    nameInput?: string,
    hideSource = true,
    actor: HistoryActor = 'human',
    autoThickness = false,
  ): Promise<{ session: SessionState; summary: string }> {
    const session = this.getSession(sessionId);
    const part = findSurfaceById(session.doc, surfaceId);
    if (!part) throw new Tim3dError(`Unknown surface id "${surfaceId}"`);
    const mesh = tessellateSurface(part.surface, { ...this.tessellation });
    const welded = weldTriangleMesh({ positions: mesh.positions, indices: mesh.indices });
    const topo = meshTopologyReport(welded);
    if (topo.nonManifoldEdges > 0) throw new Tim3dError(`Surface "${part.name}" has ${topo.nonManifoldEdges} non-manifold edges after seam welding; cannot bake reliably.`);
    const alreadyClosed = topo.boundaryEdges === 0;
    const q = surfaceQuality(part.surface);
    const thickness = thicknessInput !== undefined ? Number(thicknessInput) : Math.max(0.05, Math.min(...q.size) * 0.05);
    if (!alreadyClosed && (!Number.isFinite(thickness) || thickness <= 0)) throw new Tim3dError('Bake thickness must be finite and > 0');
    const solidName = assertName(nameInput ?? `${part.name}_solid`, 'solid name');
    const existing = new Set<string>();
    try {
      Object.keys(session.runtime?.inspect().parts ?? {}).forEach((n) => existing.add(n));
    } catch {
      // Ignore stale runtime; Sculta will validate collisions during replay.
    }
    if (existing.has(solidName)) throw new Tim3dError(`A Sculta part named "${solidName}" already exists`);
    if (solidName === part.name) throw new Tim3dError('Solid name must differ from the source surface name');
    const assetName = `tim3d_bake_${stableHash(solidName + session.doc.id)}.stl`;
    const stl = meshToBinaryStl(welded);
    const asset = {
      name: assetName,
      format: 'stl' as const,
      base64: bytesToBase64(stl),
      byteLength: stl.byteLength,
    };
    const candidate = cloneDocument(session.doc);
    candidate.sculta.assets[assetName] = asset;
    if (hideSource) {
      const target = candidate.surfaces.find((s) => s.id === surfaceId)!;
      target.visible = false;
      target.updatedAt = nowIso();
    }
    const allowAuto = !alreadyClosed && (thicknessInput === undefined || autoThickness);
    const thicknesses = alreadyClosed ? [undefined] : bridgeThicknessAttempts(thickness, allowAuto);
    const attempts: BridgeBakeAttempt[] = thicknesses.map((t) => ({
      label: `Bake "${part.name}"${t === undefined ? ' (closed surface)' : ` (t=${fmtNum(t, 3)} ${session.doc.unit}${allowAuto ? ', auto' : ''})`}`,
      code: bridgeSolidCode(solidName, assetName, part.material, t),
      ...(t !== undefined ? { thickness: t } : {}),
    }));
    let engine: ScultaEngine;
    try {
      engine = await this.ensureEngine();
    } catch (error) {
      throw new Tim3dError(`Sculta engine is unavailable: ${error instanceof Error ? error.message : String(error)}`);
    }
    const outcome = await this.commitBridgeAttempts(session, engine, candidate, solidName, part.name, attempts, actor);
    const inv = session.runtime?.inspect().parts[solidName];
    const thicknessNote = alreadyClosed
      ? 'closed surface'
      : `thickness ${fmtNum(outcome.used.thickness ?? thickness, 3)} ${session.doc.unit}${outcome.count > 1 ? ` (auto-reduced from ${fmtNum(thickness, 3)} after ${outcome.count} attempts)` : ''}`;
    return {
      session,
      summary: inv
        ? `Baked "${part.name}" → Sculta solid "${solidName}" (${thicknessNote}): watertight=${inv.watertight}, ${inv.tris} tris, vol ${fmtNum(inv.volume, 2)} ${session.doc.unit}³`
        : `Baked "${part.name}" → Sculta solid "${solidName}"`,
    };
  }

  /**
   * Bake a semantic SubD cage into a watertight Sculta solid. Closed cages load
   * their derived mesh directly; open cages are solidified with an explicit or
   * automatic thickness. The source cage stays editable and is hidden by default.
   */
  async bakeSubdivision(
    sessionId: string,
    name: string,
    thicknessInput?: number,
    nameInput?: string,
    hideSource = true,
    actor: HistoryActor = 'human',
    autoThickness = false,
  ): Promise<{ session: SessionState; summary: string }> {
    const session = this.getSession(sessionId);
    const part = findSubdByName(session.doc, name);
    if (!part) throw new Tim3dError(`No subdivision surface named "${name}"`);
    const tags = {
      creaseEdges: part.creaseEdges,
      semiSharpEdges: part.semiSharpEdges ?? [],
      corners: part.corners,
    };
    const hasTags = part.creaseEdges.length > 0 || tags.semiSharpEdges.length > 0 || part.corners.length > 0;
    let mesh;
    let meshNote = '';
    try {
      if (part.limitPreview) {
        if (hasTags) {
          try {
            mesh = refineToTaggedLimitTriangleMesh(part.cage, part.scheme, part.displayLevel, tags);
          } catch (error) {
            mesh = refineToTriangleMesh(part.cage, part.scheme, part.displayLevel, tags);
            meshNote = `limit preview fell back to display refinement (${publicErrorMessage(error)})`;
          }
        } else {
          mesh = refineToLimitTriangleMesh(part.cage, part.scheme, part.displayLevel);
        }
      } else {
        mesh = refineToTriangleMesh(part.cage, part.scheme, part.displayLevel, tags);
      }
    } catch (error) {
      throw new Tim3dError(`Subdivision "${part.name}" could not be tessellated: ${publicErrorMessage(error)}`);
    }
    const welded = weldTriangleMesh({ positions: mesh.positions, indices: mesh.indices });
    const topo = meshTopologyReport(welded);
    if (topo.nonManifoldEdges > 0) {
      throw new Tim3dError(`Subdivision "${part.name}" has ${topo.nonManifoldEdges} non-manifold edges after tessellation; cannot bake reliably.`);
    }
    const alreadyClosed = topo.boundaryEdges === 0;
    const min: Vec3 = [Infinity, Infinity, Infinity];
    const max: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < welded.positions.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        const value = welded.positions[i + k]!;
        if (value < min[k]!) min[k] = value;
        if (value > max[k]!) max[k] = value;
      }
    }
    const size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]] as Vec3;
    const maxSize = Math.max(...size);
    if (!Number.isFinite(maxSize) || maxSize <= 0) throw new Tim3dError(`Subdivision "${part.name}" has no measurable extent`);
    const defaultThickness = Math.max(1e-9, maxSize * 0.02);
    const thickness = thicknessInput !== undefined ? Number(thicknessInput) : defaultThickness;
    if (!alreadyClosed && (!Number.isFinite(thickness) || thickness <= 0)) throw new Tim3dError('Bake thickness must be finite and > 0');
    const solidName = assertName(nameInput ?? `${part.name}_solid`, 'solid name');
    const existing = new Set<string>();
    try {
      Object.keys(session.runtime?.inspect().parts ?? {}).forEach((n) => existing.add(n));
    } catch {
      // Ignore stale runtime; Sculta will validate collisions during replay.
    }
    if (existing.has(solidName)) throw new Tim3dError(`A Sculta part named "${solidName}" already exists`);
    if (solidName === part.name) throw new Tim3dError('Solid name must differ from the subdivision name');
    const assetName = `tim3d_bake_${stableHash(solidName + session.doc.id)}.stl`;
    const stl = meshToBinaryStl(welded);
    const asset = {
      name: assetName,
      format: 'stl' as const,
      base64: bytesToBase64(stl),
      byteLength: stl.byteLength,
    };
    const candidate = cloneDocument(session.doc);
    candidate.sculta.assets[assetName] = asset;
    if (hideSource) {
      const target = candidate.subdivisions.find((item) => item.id === part.id)!;
      target.visible = false;
      target.updatedAt = nowIso();
    }
    const allowAuto = !alreadyClosed && (thicknessInput === undefined || autoThickness);
    const thicknesses = alreadyClosed ? [undefined] : bridgeThicknessAttempts(thickness, allowAuto);
    const attempts: BridgeBakeAttempt[] = thicknesses.map((t) => ({
      label: `Bake SubD "${part.name}"${t === undefined ? ' (closed cage)' : ` (t=${fmtNum(t, 3)} ${session.doc.unit}${allowAuto ? ', auto' : ''})`}`,
      code: bridgeSolidCode(solidName, assetName, part.material, t),
      ...(t !== undefined ? { thickness: t } : {}),
    }));
    let engine: ScultaEngine;
    try {
      engine = await this.ensureEngine();
    } catch (error) {
      throw new Tim3dError(`Sculta engine is unavailable: ${error instanceof Error ? error.message : String(error)}`);
    }
    const outcome = await this.commitBridgeAttempts(session, engine, candidate, solidName, part.name, attempts, actor);
    const inv = session.runtime?.inspect().parts[solidName];
    const thicknessNote = alreadyClosed
      ? 'closed cage loaded directly'
      : `thickness ${fmtNum(outcome.used.thickness ?? thickness, 3)} ${session.doc.unit}${outcome.count > 1 ? ` (auto-reduced from ${fmtNum(thickness, 3)} after ${outcome.count} attempts)` : ''}`;
    const label = part.scheme === 'catmull-clark' ? 'Catmull–Clark' : 'Loop';
    const meshKind = part.limitPreview ? 'limit preview mesh' : 'display mesh';
    return {
      session,
      summary: inv
        ? `Baked SubD "${part.name}" (${label}, level ${part.displayLevel}, ${meshKind}) → Sculta solid "${solidName}" (${thicknessNote}): watertight=${inv.watertight}, ${inv.tris} tris, vol ${fmtNum(inv.volume, 2)} ${session.doc.unit}³${meshNote ? `; ${meshNote}` : ''}`
        : `Baked SubD "${part.name}" → Sculta solid "${solidName}"${meshNote ? `; ${meshNote}` : ''}`,
    };
  }

  /** Render the current scene with the Sculta studio renderer. */
  async renderPreview(sessionId: string, options: PreviewOptions = {}): Promise<PreviewResult> {
    const session = this.getSession(sessionId);
    const engine = await this.ensureEngine();
    return renderScultaPreview(engine, session.doc, options);
  }

  private defaultExportTarget(session: SessionState, format: ExportFormat): string {
    const title = sanitizeFilePart(session.doc.title || 'form');
    const short = stableHash(session.doc.sessionId).slice(0, 6);
    return this.ports.files.defaultExportPath(`${title}-r${session.doc.revision}-${short}${FORMAT_EXT[format]}`);
  }

  private resolveTarget(session: SessionState, format: ExportFormat, targetPath?: string): string {
    if (!targetPath) return this.defaultExportTarget(session, format);
    const resolved = this.ports.files.resolveUserPath(targetPath, FORMAT_EXT[format]);
    const fromPath = normalizeFormatFromExtension(resolved.extension);
    if (fromPath !== format) {
      throw new Tim3dError(
        `Path extension "${resolved.extension}" does not match format "${format}" (expected ${FORMAT_EXT[format]})`,
      );
    }
    return resolved.path;
  }

  private async exportBytesNamed(
    sessionId: string,
    format: ExportFormat,
    options: ExportOptions = {},
  ): Promise<{ bytes: Uint8Array; warnings: string[] }> {
    const session = this.getSession(sessionId);
    const hasVisibleNurbs = session.doc.surfaces.some((s) => s.visible);
    const hasVisibleSubd = session.doc.subdivisions.some((s) => s.visible);
    const tessellation = normalizeExportTessellation(options.tessellation);
    if (tessellation && format !== 'glb' && format !== 'pov') {
      throw new Tim3dError('Per-export tessellation is supported only for GLB and POV exports');
    }
    if (options.pov !== undefined && format !== 'pov') {
      throw new Tim3dError('POV-Ray scene options are supported only for POV exports');
    }
    if (format === 'glb') {
      return this.exportGlbBytes(sessionId, tessellation);
    }
    if (format === 'pov') {
      const glb = await this.exportGlbBytes(sessionId, tessellation);
      let pov: ReturnType<typeof buildPovScene>;
      try {
        pov = buildPovScene(glb.bytes, options.pov ?? {}, {
          sourceLabel: `${session.doc.title || 'Untitled form'} · rev ${session.doc.revision}`,
        });
      } catch (error) {
        throw new Tim3dError(`POV-Ray scene export failed: ${error instanceof Error ? error.message : String(error)}`);
      }
      return {
        bytes: pov.bytes,
        warnings: [...new Set([...glb.warnings, ...pov.warnings])],
      };
    }
    if (format === '3dm') {
      const snapshot = await this.getSnapshot(sessionId);
      const rs = await this.ensureRhino();
      const result = await build3dm(rs, {
        doc: session.doc,
        meshes: snapshot.meshes,
        assembly: snapshot.assembly,
        warnings: snapshot.warnings,
      });
      return { bytes: result.bytes, warnings: result.warnings };
    }
    if (format === 'png') {
      const preview = await this.renderPreview(sessionId, options);
      return { bytes: preview.png, warnings: preview.warnings };
    }
    if (hasVisibleNurbs || hasVisibleSubd) {
      const freeform = [hasVisibleNurbs ? 'NURBS surfaces' : '', hasVisibleSubd ? 'SubD surfaces' : ''].filter(Boolean).join(' and ');
      throw new Tim3dError(
        `Format .${format} carries Sculta solids only, but the scene has visible ${freeform}. Use .glb or .3dm (or hide them).`,
      );
    }
    const runtime = await this.ensureRuntime(session);
    if (!runtime) throw new Tim3dError(session.lastError ?? 'Sculta runtime is unavailable');
    let count = 0;
    try {
      count = Object.keys(runtime.inspect().parts ?? {}).length;
    } catch {
      count = 0;
    }
    if (count === 0) throw new Tim3dError(`Nothing to export as .${format}: the scene has no Sculta solids`);
    if (format === 'svg') {
      return { bytes: utf8ToBytes(runtime.session.exportSceneSvg()), warnings: runtime.warnings };
    }
    const bytes = runtime.session.exportSceneBytes(format);
    return { bytes: new Uint8Array(bytes), warnings: runtime.warnings };
  }

  /** Export binary data for the browser download route. */
  async exportBytes(sessionId: string, formatRaw: string, options: ExportOptions = {}): Promise<{ bytes: Uint8Array; format: ExportFormat; filename: string; mime: string; warnings: string[] }> {
    const format = normalizeFormat(formatRaw);
    const session = this.getSession(sessionId);
    const { bytes, warnings } = await this.exportBytesNamed(sessionId, format, options);
    const title = sanitizeFilePart(session.doc.title || 'form');
    const viewSuffix = format === 'png' && options.view && options.view !== 'iso'
      ? `-${sanitizeFilePart(options.view)}`
      : '';
    return {
      bytes,
      format,
      filename: `${title}-r${session.doc.revision}${viewSuffix}${FORMAT_EXT[format]}`,
      mime: FORMAT_MIME[format],
      warnings: warnings.map(redactLocalPaths),
    };
  }

  /** Write an export to a path (defaults to the host's export location). */
  async exportToFile(sessionId: string, formatRaw: string, targetPath?: string, options: ExportOptions = {}): Promise<ExportResult> {
    const format = normalizeFormat(formatRaw);
    const session = this.getSession(sessionId);
    const resolved = this.resolveTarget(session, format, targetPath);
    const { bytes, warnings } = await this.exportBytesNamed(sessionId, format, options);
    this.ports.files.ensureParent(resolved);
    this.ports.files.write(resolved, bytes);
    return { path: resolved, format, bytes: bytes.byteLength, warnings: warnings.map(redactLocalPaths) };
  }

  /** Public format helper for routes and tools. */
  normalizeFormat(raw: string): ExportFormat {
    return normalizeFormat(raw);
  }

  formatMime(format: ExportFormat): string {
    return FORMAT_MIME[format];
  }

  /** Remove stale handles; mostly for tests/CLI. */
  dispose(): void {
    for (const session of this.sessions.values()) {
      session.runtime?.free();
      session.runtime = null;
    }
    this.sessions.clear();
  }
}
