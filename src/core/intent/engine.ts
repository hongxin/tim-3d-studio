/**
 * The first Design Intent Layer slice.
 *
 * Intents are executable design commitments, not comments. A probe reads an
 * exact NURBS surface; a typed requirement says what the value must satisfy.
 * Geometry commits are checked against active intents before they can become
 * the live revision.
 */

import {
  assertName,
  findSurfaceById,
  findSurfaceByName,
  type SceneDocument,
  type SurfacePart,
} from '../document.js';
import { Tim3dError } from '../errors.js';
import { createSurfaceEvaluator, surfaceDomainU, surfaceDomainV, surfaceQuality } from '../nurbs/surface.js';
import type { NurbsSurface } from '../nurbs/surface.js';
import type {
  DesignFeature,
  DesignInspection,
  DesignIntent,
  DesignProbe,
  DesignReport,
  DesignRequirement,
  FeatureProfileProbe,
  IntentEvaluation,
  IntentKind,
  IntentStatus,
  ProbeCoordinate,
  ProfileMetric,
  SurfaceMinRadiusProbe,
} from '../../shared/intent-types.js';

const PROFILE_METRICS: readonly ProfileMetric[] = [
  'min',
  'max',
  'start',
  'end',
  'rise',
  'localMaxima',
  'localMinima',
  'centerDrop',
];

const COUNT_METRICS: readonly ProfileMetric[] = ['localMaxima', 'localMinima'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requiredString(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) throw new Tim3dError(`${label} is required`);
  return value.trim();
}

function optionalString(value: unknown, label: string, maxLength: number): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') throw new Tim3dError(`${label} must be a string`);
  const text = value.trim();
  if (text.length > maxLength) throw new Tim3dError(`${label} is too long (limit ${maxLength} chars)`);
  return text.length > 0 ? text : undefined;
}

function finiteNumber(value: unknown, label: string): number {
  const n = Number(value);
  if (!Number.isFinite(n)) throw new Tim3dError(`${label} must be a finite number`);
  return n;
}

function normalizedParameter(value: unknown, label: string): number {
  const n = finiteNumber(value, label);
  if (n < 0 || n > 1) throw new Tim3dError(`${label} must be normalized to [0, 1]`);
  return n;
}

function resolveSurfaceRef(doc: SceneDocument, ref: unknown): SurfacePart {
  const text = requiredString(ref, 'surface');
  return findSurfaceById(doc, text) ?? findSurfaceByName(doc, text) ?? (() => {
    const names = doc.surfaces.map((s) => s.name).join(', ') || '(none)';
    throw new Tim3dError(`No NURBS surface "${text}" for a design probe. Available: ${names}`);
  })();
}

export function resolveFeatureRef(doc: SceneDocument, ref: unknown): DesignFeature {
  const text = requiredString(ref, 'feature');
  const exact = doc.features.find((f) => f.id === text || f.name === text);
  if (exact) return exact;
  const lower = text.toLowerCase();
  const loose = doc.features.find((f) => f.name.toLowerCase() === lower);
  if (loose) return loose;
  const names = doc.features.map((f) => f.name).join(', ') || '(none)';
  throw new Tim3dError(`No design feature "${text}". Available: ${names}`);
}

export function designFeatureReferences(doc: SceneDocument, surfaceId: string): DesignFeature[] {
  return doc.features.filter((feature) => feature.surfaceId === surfaceId);
}

export function designIntentReferences(doc: SceneDocument, featureId: string): DesignIntent[] {
  return doc.intents.filter((intent) => intent.probe.kind === 'feature-profile' && intent.probe.featureId === featureId);
}

/** Reject a surface deletion that would leave a named design feature dangling. */
export function assertNoDesignFeaturesOnSurface(doc: SceneDocument, surfaceId: string): void {
  const refs = designFeatureReferences(doc, surfaceId);
  if (refs.length > 0) {
    throw new Tim3dError(
      `Surface is referenced by ${refs.length} design feature(s): ${refs.map((f) => f.name).join(', ')}. Remove those features first with tim3d_intent(action="removeFeature").`,
      'design_reference_blocked',
    );
  }
}

/**
 * Reject feature removal while active intents still target it. Retired intents
 * may keep historical references to a removed feature; reactivation and
 * requirement edits validate the target again in normalizeIntentRevisionInput.
 */
export function assertNoDesignIntentsOnFeature(doc: SceneDocument, featureId: string): void {
  const refs = designIntentReferences(doc, featureId).filter((intent) => intent.status === 'active');
  if (refs.length > 0) {
    throw new Tim3dError(
      `Feature is referenced by ${refs.length} active design intent(s): ${refs.map((i) => i.id).join(', ')}. Retire those intents before removing the feature.`,
      'design_reference_blocked',
    );
  }
}

export interface DesignFeatureInput {
  name: string;
  surface: string;
  axis: 'u' | 'v';
  at: number;
  from: number;
  to: number;
  description?: string;
}

/** Validate a feature definition and resolve its surface by stable id. */
export function normalizeFeatureInput(
  doc: SceneDocument,
  raw: DesignFeatureInput,
): Omit<DesignFeature, 'id' | 'createdAt' | 'updatedAt'> {
  const name = assertName(raw.name, 'design feature name');
  if (doc.features.some((feature) => feature.name.toLowerCase() === name.toLowerCase())) {
    throw new Tim3dError(`A design feature named "${name}" already exists`);
  }
  if (raw.axis !== 'u' && raw.axis !== 'v') throw new Tim3dError('feature axis must be "u" or "v"');
  const surface = resolveSurfaceRef(doc, raw.surface);
  const at = normalizedParameter(raw.at, 'feature at');
  const from = normalizedParameter(raw.from, 'feature from');
  const to = normalizedParameter(raw.to, 'feature to');
  if (Math.abs(to - from) < 1e-6) throw new Tim3dError('feature from/to must describe a non-degenerate segment');
  const description = optionalString(raw.description, 'feature description', 600);
  return {
    name,
    kind: 'surface-isoline',
    surfaceId: surface.id,
    axis: raw.axis,
    at,
    from,
    to,
    ...(description ? { description } : {}),
  };
}

export type DesignProbeInput =
  | { kind: 'surface-min-radius'; surface: string }
  | { kind: 'feature-profile'; feature: string; coordinate?: ProbeCoordinate; samples?: number };

export interface NormalizedProbe {
  probe: DesignProbe;
  feature?: DesignFeature;
}

function asCoordinate(value: unknown): ProbeCoordinate {
  if (value === undefined) return 'z';
  if (value === 'x' || value === 'y' || value === 'z') return value;
  throw new Tim3dError('profile coordinate must be "x", "y" or "z"');
}

function asSamples(value: unknown): number {
  if (value === undefined) return 101;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 9 || n > 401) throw new Tim3dError('profile samples must be an integer from 9 through 401');
  return n;
}

/** Validate and resolve a probe; surfaces/features are bound by stable id. */
export function normalizeProbeInput(doc: SceneDocument, raw: unknown): NormalizedProbe {
  if (!isRecord(raw)) throw new Tim3dError('design probe is required');
  if (raw.kind === 'surface-min-radius') {
    const surface = resolveSurfaceRef(doc, raw.surface);
    return { probe: { kind: 'surface-min-radius', surfaceId: surface.id } };
  }
  if (raw.kind === 'feature-profile') {
    const feature = resolveFeatureRef(doc, raw.feature);
    return {
      probe: { kind: 'feature-profile', featureId: feature.id, coordinate: asCoordinate(raw.coordinate), samples: asSamples(raw.samples) },
      feature,
    };
  }
  throw new Tim3dError('probe kind must be "surface-min-radius" or "feature-profile"');
}

/** Resolve a stored intent probe back to live surfaces/features before it can be active. */
export function assertDesignIntentProbeTargets(doc: SceneDocument, probe: DesignProbe): void {
  if (probe.kind === 'surface-min-radius') {
    if (!findSurfaceById(doc, probe.surfaceId)) {
      throw new Tim3dError(
        `Design intent target surface "${probe.surfaceId}" no longer exists. Retire the intent or create a new one on a surviving surface.`,
        'design_reference_blocked',
      );
    }
    return;
  }
  const feature = doc.features.find((item) => item.id === probe.featureId);
  if (!feature) {
    throw new Tim3dError(
      `Design intent target feature "${probe.featureId}" no longer exists. Retire the intent or add a new one on a current feature.`,
      'design_reference_blocked',
    );
  }
  if (!findSurfaceById(doc, feature.surfaceId)) {
    throw new Tim3dError(
      `Design intent target feature "${feature.name}" points at missing surface "${feature.surfaceId}".`,
      'design_reference_blocked',
    );
  }
}

export type DesignRequirementInput = {
  metric: string;
  atMost?: number;
  atLeast?: number;
};

/** Validate a requirement against the probe's actual metric vocabulary. */
export function normalizeRequirementInput(
  raw: unknown,
  probe: DesignProbe,
  feature?: DesignFeature,
): DesignRequirement {
  if (!isRecord(raw)) throw new Tim3dError('design requirement is required');
  const metric = requiredString(raw.metric, 'requirement metric') as DesignRequirement['metric'];
  const isProfile = probe.kind === 'feature-profile';
  if (!isProfile) {
    if (metric !== 'minRadius') {
      throw new Tim3dError('surface-min-radius supports only metric "minRadius"');
    }
  } else {
    if (!(PROFILE_METRICS as readonly string[]).includes(metric)) {
      throw new Tim3dError(`feature-profile metric must be one of: ${PROFILE_METRICS.join(', ')}`);
    }
    if (metric === 'centerDrop' && feature?.axis !== 'v') {
      throw new Tim3dError('centerDrop requires a V-direction feature (a widthwise profile)');
    }
  }
  const atMost = raw.atMost === undefined ? undefined : finiteNumber(raw.atMost, 'requirement atMost');
  const atLeast = raw.atLeast === undefined ? undefined : finiteNumber(raw.atLeast, 'requirement atLeast');
  if (atMost === undefined && atLeast === undefined) throw new Tim3dError('design requirement needs atMost and/or atLeast');
  if (atMost !== undefined && atLeast !== undefined && atLeast > atMost) throw new Tim3dError('requirement atLeast must not exceed atMost');
  if ((COUNT_METRICS as readonly string[]).includes(metric)) {
    for (const [label, value] of [['atMost', atMost], ['atLeast', atLeast]] as const) {
      if (value !== undefined && (!Number.isInteger(value) || value < 0)) throw new Tim3dError(`${label} for ${metric} must be a non-negative integer`);
    }
  }
  return {
    metric,
    ...(atLeast !== undefined ? { atLeast } : {}),
    ...(atMost !== undefined ? { atMost } : {}),
  };
}

export interface DesignIntentInput {
  title: string;
  statement?: string;
  kind: IntentKind;
  probe: unknown;
  requirement: unknown;
  rationale?: string;
}

/** Validate a new intent; the caller assigns id/timestamps and commits it. */
export function normalizeIntentInput(
  doc: SceneDocument,
  raw: DesignIntentInput,
): Omit<DesignIntent, 'id' | 'createdAt' | 'updatedAt' | 'status'> {
  const title = requiredString(raw.title, 'intent title');
  if (title.length > 200) throw new Tim3dError('intent title is too long (limit 200 chars)');
  const kind = raw.kind;
  if (kind !== 'hard' && kind !== 'soft') throw new Tim3dError('intent kind must be "hard" or "soft"');
  const context = normalizeProbeInput(doc, raw.probe);
  const requirement = normalizeRequirementInput(raw.requirement, context.probe, context.feature);
  const statement = optionalString(raw.statement, 'intent statement', 2400);
  const rationale = optionalString(raw.rationale, 'intent rationale', 2400);
  return {
    title,
    ...(statement ? { statement } : {}),
    kind,
    probe: context.probe,
    requirement,
    ...(rationale ? { rationale } : {}),
  };
}

export interface DesignIntentRevisionInput {
  id: string;
  title?: string;
  statement?: string;
  kind?: IntentKind;
  status?: IntentStatus;
  requirement?: unknown;
  rationale?: string;
}

export function normalizeIntentRevisionInput(
  doc: SceneDocument,
  raw: DesignIntentRevisionInput,
): { intent: DesignIntent; patch: Partial<Pick<DesignIntent, 'title' | 'statement' | 'kind' | 'status' | 'requirement' | 'rationale'>> } {
  const id = requiredString(raw.id, 'intent id');
  const intent = doc.intents.find((item) => item.id === id);
  if (!intent) throw new Tim3dError(`No design intent "${id}"`);
  // A retired intent may reference a feature that has already been removed.
  // Editing its history is allowed, but it may only become active (or acquire
  // a new requirement) while its probe still resolves.
  const targetStatus = raw.status ?? intent.status;
  if (targetStatus === 'active' || raw.requirement !== undefined) {
    assertDesignIntentProbeTargets(doc, intent.probe);
  }
  const patch: Partial<Pick<DesignIntent, 'title' | 'statement' | 'kind' | 'status' | 'requirement' | 'rationale'>> = {};
  if (raw.title !== undefined) {
    const title = requiredString(raw.title, 'intent title');
    if (title.length > 200) throw new Tim3dError('intent title is too long (limit 200 chars)');
    patch.title = title;
  }
  if (raw.statement !== undefined) patch.statement = optionalString(raw.statement, 'intent statement', 2400) ?? '';
  if (raw.kind !== undefined) {
    if (raw.kind !== 'hard' && raw.kind !== 'soft') throw new Tim3dError('intent kind must be "hard" or "soft"');
    patch.kind = raw.kind;
  }
  if (raw.status !== undefined) {
    if (raw.status !== 'active' && raw.status !== 'retired') throw new Tim3dError('intent status must be "active" or "retired"');
    patch.status = raw.status;
  }
  if (raw.rationale !== undefined) patch.rationale = optionalString(raw.rationale, 'intent rationale', 2400) ?? '';
  if (raw.requirement !== undefined) {
    let feature: DesignFeature | undefined;
    if (intent.probe.kind === 'feature-profile') feature = doc.features.find((item) => item.id === (intent.probe as FeatureProfileProbe).featureId);
    patch.requirement = normalizeRequirementInput(raw.requirement, intent.probe, feature);
  }
  if (Object.keys(patch).length === 0) throw new Tim3dError('revise needs at least one changed field');
  return { intent, patch };
}

function surfaceGeometryEqual(a: SurfacePart | undefined, b: SurfacePart | undefined): boolean {
  if (!a || !b) return a === b;
  const sa = a.surface;
  const sb = b.surface;
  if (sa.degreeU !== sb.degreeU || sa.degreeV !== sb.degreeV) return false;
  if (sa.knotsU.length !== sb.knotsU.length || sa.knotsV.length !== sb.knotsV.length) return false;
  for (let i = 0; i < sa.knotsU.length; i++) if (sa.knotsU[i] !== sb.knotsU[i]) return false;
  for (let i = 0; i < sa.knotsV.length; i++) if (sa.knotsV[i] !== sb.knotsV[i]) return false;
  if (sa.controlPoints.length !== sb.controlPoints.length) return false;
  for (let i = 0; i < sa.controlPoints.length; i++) {
    const rowA = sa.controlPoints[i]!;
    const rowB = sb.controlPoints[i]!;
    if (rowA.length !== rowB.length) return false;
    for (let j = 0; j < rowA.length; j++) {
      const pa = rowA[j]!;
      const pb = rowB[j]!;
      if (pa[0] !== pb[0] || pa[1] !== pb[1] || pa[2] !== pb[2]) return false;
    }
  }
  for (let i = 0; i < sa.weights.length; i++) {
    const rowA = sa.weights[i]!;
    const rowB = sb.weights[i]!;
    if (rowA.length !== rowB.length) return false;
    for (let j = 0; j < rowA.length; j++) if (rowA[j] !== rowB[j]) return false;
  }
  return true;
}

/**
 * Active intents whose target surfaces actually changed in this candidate.
 * Intent/probe edits are checked at their own revision; entering a stricter
 * requirement must not make later metadata edits impossible.
 */
export function relevantIntentIds(previous: SceneDocument, candidate: SceneDocument): string[] {
  const out: string[] = [];
  for (const intent of candidate.intents) {
    if (intent.status !== 'active') continue;
    const targetIds: string[] = [];
    let unresolved = false;
    if (intent.probe.kind === 'surface-min-radius') {
      const probe = intent.probe as SurfaceMinRadiusProbe;
      if (!findSurfaceById(candidate, probe.surfaceId)) unresolved = true;
      else targetIds.push(probe.surfaceId);
    } else {
      const probe = intent.probe as FeatureProfileProbe;
      const feature = candidate.features.find((item) => item.id === probe.featureId);
      if (!feature || !findSurfaceById(candidate, feature.surfaceId)) unresolved = true;
      else targetIds.push(feature.surfaceId);
    }
    if (unresolved) {
      out.push(intent.id);
      continue;
    }
    for (const id of targetIds) {
      if (!surfaceGeometryEqual(findSurfaceById(previous, id), findSurfaceById(candidate, id))) {
        out.push(intent.id);
        break;
      }
    }
  }
  return out;
}

function profileCoordinate(point: [number, number, number], coordinate: ProbeCoordinate): number {
  return coordinate === 'x' ? point[0] : coordinate === 'y' ? point[1] : point[2];
}

interface ProfileAnalysis {
  values: number[];
  centerValue: number | null;
  leftMax: number | null;
  rightMax: number | null;
}

function sampleFeatureProfile(surface: NurbsSurface, feature: DesignFeature, probe: FeatureProfileProbe): ProfileAnalysis {
  const [u0, u1] = surfaceDomainU(surface);
  const [v0, v1] = surfaceDomainV(surface);
  const count = probe.samples;
  const values: number[] = [];
  const evaluator = createSurfaceEvaluator(surface);
  const at = (t: number): number => {
    const along = feature.from + (feature.to - feature.from) * t;
    const rawU = feature.axis === 'u'
      ? u0 + (u1 - u0) * along
      : u0 + (u1 - u0) * feature.at;
    const rawV = feature.axis === 'u'
      ? v0 + (v1 - v0) * feature.at
      : v0 + (v1 - v0) * along;
    return profileCoordinate(evaluator.eval(rawU, rawV).point, probe.coordinate);
  };
  for (let i = 0; i < count; i++) values.push(at(i / (count - 1)));
  let centerValue: number | null = null;
  let leftMax: number | null = null;
  let rightMax: number | null = null;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    if (t < 0.5) leftMax = leftMax === null ? values[i]! : Math.max(leftMax, values[i]!);
    else if (t > 0.5) rightMax = rightMax === null ? values[i]! : Math.max(rightMax, values[i]!);
  }
  if (feature.axis === 'v') centerValue = at(0.5);
  return { values, centerValue, leftMax, rightMax };
}

function profileMetrics(analysis: ProfileAnalysis, axis: 'u' | 'v'): Record<ProfileMetric, number | null> {
  const values = analysis.values;
  const span = Math.max(...values) - Math.min(...values);
  const epsilon = Math.max(1e-9, span * 1e-6);
  let localMaxima = 0;
  let localMinima = 0;
  for (let i = 1; i < values.length - 1; i++) {
    const before = values[i - 1]!;
    const here = values[i]!;
    const after = values[i + 1]!;
    if (here > before + epsilon && here > after + epsilon) localMaxima++;
    if (here < before - epsilon && here < after - epsilon) localMinima++;
  }
  const centerDrop = axis === 'v' && analysis.centerValue !== null && analysis.leftMax !== null && analysis.rightMax !== null
    ? Math.min(analysis.leftMax, analysis.rightMax) - analysis.centerValue
    : null;
  return {
    min: Math.min(...values),
    max: Math.max(...values),
    start: values[0]!,
    end: values[values.length - 1]!,
    rise: Math.max(...values) - values[0]!,
    localMaxima,
    localMinima,
    centerDrop,
  };
}

function checkRequirement(value: number, requirement: DesignRequirement): boolean {
  if (!Number.isFinite(value)) return requirement.atMost === undefined;
  const epsilon = 1e-9 * Math.max(1, Math.abs(value), Math.abs(requirement.atMost ?? 0), Math.abs(requirement.atLeast ?? 0));
  if (requirement.atLeast !== undefined && value < requirement.atLeast - epsilon) return false;
  if (requirement.atMost !== undefined && value > requirement.atMost + epsilon) return false;
  return true;
}

function evaluateOne(
  doc: SceneDocument,
  intent: DesignIntent,
  qualityCache: Map<string, ReturnType<typeof surfaceQuality>>,
  profileCache: Map<string, ProfileAnalysis>,
): IntentEvaluation {
  const base = {
    intentId: intent.id,
    title: intent.title,
    kind: intent.kind,
    status: intent.status,
    metric: intent.requirement.metric,
    requirement: intent.requirement,
  };
  try {
    if (intent.probe.kind === 'surface-min-radius') {
      const probe = intent.probe as SurfaceMinRadiusProbe;
      const surfacePart = findSurfaceById(doc, probe.surfaceId);
      if (!surfacePart) throw new Tim3dError(`surface ${probe.surfaceId} no longer exists`);
      let quality = qualityCache.get(surfacePart.id);
      if (!quality) {
        quality = surfaceQuality(surfacePart.surface);
        qualityCache.set(surfacePart.id, quality);
      }
      const minRadius = quality.principalCurvature.minRadius;
      let numeric: number;
      if (minRadius === null) {
        const extent = Math.max(quality.size[0]!, quality.size[1]!, quality.size[2]!);
        const areaTolerance = Math.max(Number.MIN_VALUE, extent * extent * 1e-12);
        if (quality.principalCurvature.samples === 0 || !(quality.area > areaTolerance)) {
          throw new Tim3dError(
            `Surface "${surfacePart.name}" collapsed or has no non-degenerate curvature samples; min radius is undefined.`,
          );
        }
        // A nonzero-area planar surface has infinite minimum radius.
        numeric = Number.POSITIVE_INFINITY;
      } else {
        numeric = minRadius;
      }
      const satisfied = checkRequirement(numeric, intent.requirement);
      return {
        ...base,
        value: minRadius,
        surfaceId: surfacePart.id,
        surfaceName: surfacePart.name,
        evaluation: satisfied ? 'pass' : 'fail',
        satisfied,
      };
    }
    const probe = intent.probe as FeatureProfileProbe;
    const feature = doc.features.find((item) => item.id === probe.featureId);
    if (!feature) throw new Tim3dError(`feature ${probe.featureId} no longer exists`);
    const surfacePart = findSurfaceById(doc, feature.surfaceId);
    if (!surfacePart) throw new Tim3dError(`feature "${feature.name}" targets missing surface ${feature.surfaceId}`);
    const profileKey = `${feature.id}:${probe.coordinate}:${probe.samples}`;
    let analysis = profileCache.get(profileKey);
    if (!analysis) {
      analysis = sampleFeatureProfile(surfacePart.surface, feature, probe);
      profileCache.set(profileKey, analysis);
    }
    const metrics = profileMetrics(analysis, feature.axis);
    const value = metrics[intent.requirement.metric as ProfileMetric];
    if (value === null || value === undefined) {
      throw new Tim3dError(`metric "${intent.requirement.metric}" is not available for feature "${feature.name}"`);
    }
    const satisfied = checkRequirement(value, intent.requirement);
    return {
      ...base,
      value,
      featureId: feature.id,
      featureName: feature.name,
      surfaceId: surfacePart.id,
      surfaceName: surfacePart.name,
      evaluation: satisfied ? 'pass' : 'fail',
      satisfied,
    };
  } catch (error) {
    return {
      ...base,
      value: null,
      evaluation: 'error',
      satisfied: null,
      message: error instanceof Error ? error.message : String(error),
    };
  }
}

/** Evaluate every active intent (or a supplied subset) against one document. */
export function evaluateDesignReport(doc: SceneDocument, options: { intentIds?: Iterable<string> } = {}): DesignReport {
  const selected = options.intentIds ? new Set(options.intentIds) : null;
  const evaluations: IntentEvaluation[] = [];
  const qualityCache = new Map<string, ReturnType<typeof surfaceQuality>>();
  const profileCache = new Map<string, ProfileAnalysis>();
  for (const intent of doc.intents) {
    if (intent.status !== 'active') continue;
    if (selected && !selected.has(intent.id)) continue;
    evaluations.push(evaluateOne(doc, intent, qualityCache, profileCache));
  }
  let passed = 0;
  let failedHard = 0;
  let failedSoft = 0;
  let errors = 0;
  for (const evaluation of evaluations) {
    if (evaluation.evaluation === 'error') errors++;
    if (evaluation.evaluation === 'pass') passed++;
    else if (evaluation.evaluation === 'fail' || evaluation.evaluation === 'error') {
      if (evaluation.kind === 'hard') failedHard++;
      else failedSoft++;
    }
  }
  return {
    revision: doc.revision,
    unit: doc.unit,
    active: evaluations.length,
    passed,
    failedHard,
    failedSoft,
    errors,
    evaluations,
  };
}

export function buildDesignInspection(doc: SceneDocument, options: { intentIds?: Iterable<string> } = {}): DesignInspection {
  return {
    features: doc.features,
    intents: doc.intents,
    report: evaluateDesignReport(doc, options),
  };
}

const NO_UNIT_METRICS = new Set<string>(['localMaxima', 'localMinima']);

function formatNumber(value: number, digits = 3): string {
  if (!Number.isFinite(value)) return '∞';
  return Number(value.toFixed(digits)).toString();
}

export function formatRequirement(requirement: DesignRequirement, unit: string): string {
  const suffix = NO_UNIT_METRICS.has(requirement.metric) ? '' : ` ${unit}`;
  if (requirement.atLeast !== undefined && requirement.atMost !== undefined) {
    return `${requirement.metric} ∈ [${formatNumber(requirement.atLeast)}${suffix}, ${formatNumber(requirement.atMost)}${suffix}]`;
  }
  if (requirement.atLeast !== undefined) return `${requirement.metric} ≥ ${formatNumber(requirement.atLeast)}${suffix}`;
  return `${requirement.metric} ≤ ${formatNumber(requirement.atMost!)}${suffix}`;
}

export function formatIntentStatus(evaluation: IntentEvaluation): string {
  if (evaluation.evaluation === 'pass') return 'PASS';
  if (evaluation.evaluation === 'error') return 'ERROR';
  return evaluation.kind === 'hard' ? 'HARD-VIOLATION' : 'SOFT-VIOLATION';
}

function featureTarget(feature: DesignFeature | undefined, surface: SurfacePart | undefined): string {
  if (!feature) return surface ? `surface "${surface.name}"` : '(missing target)';
  return `feature "${feature.name}" (${feature.axis.toUpperCase()}-line at ${feature.axis === 'u' ? 'v' : 'u'}=${formatNumber(feature.at, 4)}, ${feature.axis === 'u' ? 'u' : 'v'} ${formatNumber(feature.from, 4)}→${formatNumber(feature.to, 4)})`;
}

/** Human-readable ledger for tool/CLI output. */
export function formatDesignInspection(doc: SceneDocument, inspection: DesignInspection): string {
  const lines: string[] = [];
  lines.push(`Design intent ledger — "${doc.title}", rev ${doc.revision}, unit ${doc.unit}`);
  lines.push(`Features (${inspection.features.length}):`);
  if (inspection.features.length === 0) lines.push('- none');
  for (const feature of inspection.features) {
    const surface = findSurfaceById(doc, feature.surfaceId);
    lines.push(`- [${feature.id}] ${feature.name}: ${feature.axis === 'u' ? 'U' : 'V'}-line at ${feature.axis === 'u' ? 'v' : 'u'}=${formatNumber(feature.at, 4)}, ${feature.axis === 'u' ? 'u' : 'v'} ${formatNumber(feature.from, 4)}→${formatNumber(feature.to, 4)} on surface "${surface?.name ?? '(missing)'}"${feature.description ? ` — ${feature.description}` : ''}`);
  }
  lines.push(`Intents (${inspection.intents.length}; ${inspection.report.active} active):`);
  if (inspection.intents.length === 0) lines.push('- none');
  const byId = new Map(inspection.report.evaluations.map((evaluation) => [evaluation.intentId, evaluation]));
  for (const intent of inspection.intents) {
    const evaluation = byId.get(intent.id);
    const kind = intent.kind;
    if (intent.status === 'retired') {
      lines.push(`- [${intent.id}] "${intent.title}" (${kind}, retired): ${formatRequirement(intent.requirement, doc.unit)}${intent.approval ? ` — last approval: ${intent.approval.note}` : ''}`);
      continue;
    }
    const result = evaluation?.evaluation === 'error'
      ? `ERROR: ${evaluation.message ?? 'probe failed'}`
      : evaluation
        ? `${formatIntentStatus(evaluation)} — current ${evaluation.value === null ? '∞' : formatNumber(evaluation.value)} ${NO_UNIT_METRICS.has(intent.requirement.metric) ? '' : doc.unit}`.trim()
        : 'NO EVALUATION';
    const feature = intent.probe.kind === 'feature-profile' ? inspection.features.find((item) => item.id === (intent.probe as FeatureProfileProbe).featureId) : undefined;
    const surface = intent.probe.kind === 'surface-min-radius'
      ? findSurfaceById(doc, (intent.probe as SurfaceMinRadiusProbe).surfaceId)
      : feature ? findSurfaceById(doc, feature.surfaceId) : undefined;
    lines.push(`- [${intent.id}] "${intent.title}" (${kind}, active): ${formatRequirement(intent.requirement, doc.unit)}; ${result}; target ${featureTarget(feature, surface)}`);
    if (intent.rationale) lines.push(`  rationale: ${intent.rationale}`);
    if (intent.approval) lines.push(`  approval: ${intent.approval.actor} at ${intent.approval.at}: ${intent.approval.note}`);
  }
  lines.push(`Summary: ${inspection.report.passed} pass, ${inspection.report.failedHard} hard violation(s), ${inspection.report.failedSoft} soft violation(s), ${inspection.report.errors} probe error(s).`);
  return lines.join('\n');
}

/** Gate message thrown before a violating geometry candidate can commit. */
export function formatDesignGateError(report: DesignReport): string {
  const failures = report.evaluations.filter((evaluation) => evaluation.evaluation !== 'pass');
  if (failures.length === 0) return '';
  const lines: string[] = [];
  lines.push(`Design-intent preflight blocked this change; no geometry was committed (${failures.length} active intent${failures.length === 1 ? '' : 's'} would be violated)`);
  for (const failure of failures.slice(0, 8)) {
    const target = failure.featureName ? `feature "${failure.featureName}"` : failure.surfaceName ? `surface "${failure.surfaceName}"` : 'target';
    if (failure.evaluation === 'error') {
      lines.push(`- [${failure.intentId}] "${failure.title}" (${failure.kind}): probe error on ${target}: ${failure.message ?? 'unknown error'}`);
    } else {
      lines.push(`- [${failure.intentId}] "${failure.title}" (${failure.kind}): ${formatRequirement(failure.requirement, report.unit)}; candidate ${failure.value === null ? '∞' : formatNumber(failure.value)} ${NO_UNIT_METRICS.has(failure.requirement.metric) ? '' : report.unit}`.trim());
    }
  }
  if (failures.length > 8) lines.push(`- … ${failures.length - 8} more intent failure(s)`);
  lines.push('If this trade is intentional, explicitly revise or retire the affected intent(s) with tim3d_intent after user approval, then retry. Approved design boundaries cannot change as a side effect of geometry edits.');
  return lines.join('\n');
}

export function intentEvaluationLabel(evaluation: IntentEvaluation): string {
  return evaluation.evaluation === 'pass' ? 'PASS' : evaluation.evaluation === 'error' ? 'ERROR' : 'VIOLATION';
}

export function requirementHasUnit(metric: string): boolean {
  return !NO_UNIT_METRICS.has(metric);
}
