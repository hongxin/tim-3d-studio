/**
 * Versioned Wish evaluation data and evidence aggregation.
 *
 * The dataset is deliberately independent of the modeling agent: it fixes the
 * prompts, categories, measurable targets and human-review prompts. The harness
 * validates WishCheck manifests produced for those cases and reports which
 * automated gates passed. It does not run an LLM or claim to judge likeness,
 * composition or finish quality; those remain manual review.
 */

import { VALID_UNITS, nowIso, type Unit } from '../document.js';
import { WISH_CATEGORY_IDS, type WishCategory } from './categories.js';
import type { WishCheckReport } from './check.js';

export const WISH_EVAL_SCHEMA = 'tim3d.wish-eval/1';
export const WISH_EVAL_RESULT_SCHEMA = 'tim3d.wish-eval-result/1';

export interface WishEvalRequirements {
  requireFinishStage: boolean;
  requireFinishNoteWhenExternal: boolean;
  requirePromptMatch: boolean;
  requireRenderEvidence: boolean;
  requireMultiviewEvidence: boolean;
  /** Require a verified, labeled turnaround plan rather than any labeled multi-view sheet. */
  requireTurnaroundEvidence: boolean;
  requireExportEvidence: boolean;
  requireFreshEvidence: boolean;
}

export interface WishEvalExpectations {
  unit: Unit;
  maxDimension?: number;
  tolerancePercent?: number;
  /**
   * Defaults to true when maxDimension is present. A reference-only anchor is
   * recorded for manual review but is not enforced by the automated eval gate
   * because the prompt does not pin a scale.
   */
  maxDimensionRequired?: boolean;
  minVisibleSolids?: number;
  solidOnlyReady?: boolean;
}

export interface WishEvalCase {
  id: string;
  title: string;
  category: WishCategory;
  prompt: string;
  promptEn?: string;
  notes?: string;
  expected: WishEvalExpectations;
  manualAcceptance: string[];
}

export interface WishEvalDataset {
  schema: typeof WISH_EVAL_SCHEMA;
  version: string;
  createdAt: string;
  description?: string;
  requirements: WishEvalRequirements;
  wishes: WishEvalCase[];
}

export interface WishEvalManifest {
  report: WishCheckReport;
  path?: string;
}

export type WishEvalCaseStatus = 'pass' | 'pass-with-warnings' | 'fail' | 'missing' | 'invalid';

export interface WishEvalCaseOutcome {
  id: string;
  title: string;
  category: WishCategory;
  status: WishEvalCaseStatus;
  manifestPath?: string;
  revision?: number;
  verdict?: string;
  /** Automated treatment of the size anchor, when the case has one. */
  dimensionAnchor?: 'required' | 'reference-only';
  reasons: string[];
  warnings: string[];
  /** Manual visual review is required even for an automated pass. */
  manualReviewRequired: true;
}

export interface WishEvalCategorySummary {
  total: number;
  pass: number;
  passWithWarnings: number;
  fail: number;
  missing: number;
  invalid: number;
}

export interface WishEvalSummary {
  schema: typeof WISH_EVAL_RESULT_SCHEMA;
  generatedAt: string;
  datasetVersion: string;
  datasetCaseCount: number;
  total: number;
  pass: number;
  passWithWarnings: number;
  fail: number;
  missing: number;
  invalid: number;
  automatedPass: number;
  requirements: WishEvalRequirements;
  byCategory: Partial<Record<WishCategory, WishEvalCategorySummary>>;
  outcomes: WishEvalCaseOutcome[];
  unmatchedManifests: number;
  manualReviewRequired: true;
}

const DEFAULT_REQUIREMENTS: WishEvalRequirements = {
  requireFinishStage: true,
  requireFinishNoteWhenExternal: true,
  requirePromptMatch: true,
  requireRenderEvidence: true,
  requireMultiviewEvidence: false,
  requireTurnaroundEvidence: false,
  requireExportEvidence: true,
  requireFreshEvidence: true,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`${label} must be a non-empty string`);
  return value;
}

function optionalText(value: unknown, label: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') throw new Error(`${label} must be a string`);
  return value;
}

function bool(value: unknown, label: string, fallback?: boolean): boolean {
  if (value === undefined && fallback !== undefined) return fallback;
  if (typeof value !== 'boolean') throw new Error(`${label} must be true or false`);
  return value;
}

function parseRequirements(value: unknown): WishEvalRequirements {
  if (value === undefined) return { ...DEFAULT_REQUIREMENTS };
  if (!isRecord(value)) throw new Error('requirements must be an object');
  return {
    requireFinishStage: bool(value.requireFinishStage, 'requirements.requireFinishStage', DEFAULT_REQUIREMENTS.requireFinishStage),
    requireFinishNoteWhenExternal: bool(value.requireFinishNoteWhenExternal, 'requirements.requireFinishNoteWhenExternal', DEFAULT_REQUIREMENTS.requireFinishNoteWhenExternal),
    requirePromptMatch: bool(value.requirePromptMatch, 'requirements.requirePromptMatch', DEFAULT_REQUIREMENTS.requirePromptMatch),
    requireRenderEvidence: bool(value.requireRenderEvidence, 'requirements.requireRenderEvidence', DEFAULT_REQUIREMENTS.requireRenderEvidence),
    requireMultiviewEvidence: bool(value.requireMultiviewEvidence, 'requirements.requireMultiviewEvidence', DEFAULT_REQUIREMENTS.requireMultiviewEvidence),
    requireTurnaroundEvidence: bool(value.requireTurnaroundEvidence, 'requirements.requireTurnaroundEvidence', DEFAULT_REQUIREMENTS.requireTurnaroundEvidence),
    requireExportEvidence: bool(value.requireExportEvidence, 'requirements.requireExportEvidence', DEFAULT_REQUIREMENTS.requireExportEvidence),
    requireFreshEvidence: bool(value.requireFreshEvidence, 'requirements.requireFreshEvidence', DEFAULT_REQUIREMENTS.requireFreshEvidence),
  };
}

function parseExpected(value: unknown, id: string): WishEvalExpectations {
  if (!isRecord(value)) throw new Error(`${id}.expected must be an object`);
  if (typeof value.unit !== 'string' || !(VALID_UNITS as readonly string[]).includes(value.unit)) {
    throw new Error(`${id}.expected.unit must be one of ${VALID_UNITS.join(', ')}`);
  }
  const unit = value.unit as Unit;
  let maxDimension: number | undefined;
  if (value.maxDimension !== undefined) {
    maxDimension = Number(value.maxDimension);
    if (!Number.isFinite(maxDimension) || maxDimension <= 0) throw new Error(`${id}.expected.maxDimension must be finite and > 0`);
  }
  let tolerancePercent: number | undefined;
  if (value.tolerancePercent !== undefined) {
    tolerancePercent = Number(value.tolerancePercent);
    if (!Number.isFinite(tolerancePercent) || tolerancePercent < 0 || tolerancePercent > 100) {
      throw new Error(`${id}.expected.tolerancePercent must be finite from 0 through 100`);
    }
  }
  let maxDimensionRequired: boolean | undefined;
  if (value.maxDimensionRequired !== undefined) {
    if (typeof value.maxDimensionRequired !== 'boolean') {
      throw new Error(`${id}.expected.maxDimensionRequired must be true or false`);
    }
    maxDimensionRequired = value.maxDimensionRequired;
  }
  if (maxDimensionRequired === false && maxDimension === undefined) {
    throw new Error(`${id}.expected.maxDimensionRequired=false requires maxDimension`);
  }
  let minVisibleSolids: number | undefined;
  if (value.minVisibleSolids !== undefined) {
    minVisibleSolids = Number(value.minVisibleSolids);
    if (!Number.isInteger(minVisibleSolids) || minVisibleSolids < 0) throw new Error(`${id}.expected.minVisibleSolids must be an integer >= 0`);
  }
  let solidOnlyReady: boolean | undefined;
  if (value.solidOnlyReady !== undefined) {
    if (typeof value.solidOnlyReady !== 'boolean') throw new Error(`${id}.expected.solidOnlyReady must be true or false`);
    solidOnlyReady = value.solidOnlyReady;
  }
  return {
    unit,
    ...(maxDimension !== undefined ? { maxDimension } : {}),
    ...(tolerancePercent !== undefined ? { tolerancePercent } : {}),
    ...(maxDimensionRequired !== undefined ? { maxDimensionRequired } : {}),
    ...(minVisibleSolids !== undefined ? { minVisibleSolids } : {}),
    ...(solidOnlyReady !== undefined ? { solidOnlyReady } : {}),
  };
}

/** Validate and normalize the versioned Wish evaluation dataset. */
export function parseWishEvalDataset(value: unknown): WishEvalDataset {
  if (!isRecord(value)) throw new Error('Wish evaluation dataset must be a JSON object');
  if (value.schema !== WISH_EVAL_SCHEMA) throw new Error(`Wish evaluation schema must be "${WISH_EVAL_SCHEMA}"`);
  const version = text(value.version, 'version');
  const createdAt = text(value.createdAt, 'createdAt');
  const description = optionalText(value.description, 'description');
  const requirements = parseRequirements(value.requirements);
  if (!Array.isArray(value.wishes) || value.wishes.length === 0) throw new Error('wishes must be a non-empty array');
  const seen = new Set<string>();
  const wishes: WishEvalCase[] = value.wishes.map((raw, index) => {
    if (!isRecord(raw)) throw new Error(`wishes[${index}] must be an object`);
    const id = text(raw.id, `wishes[${index}].id`);
    if (!/^[A-Za-z0-9._-]{1,100}$/.test(id)) throw new Error(`wishes[${index}].id may contain only letters, digits, dot, underscore and dash`);
    if (seen.has(id)) throw new Error(`duplicate Wish evaluation id "${id}"`);
    seen.add(id);
    const title = text(raw.title, `${id}.title`);
    const category = text(raw.category, `${id}.category`);
    if (!(WISH_CATEGORY_IDS as readonly string[]).includes(category)) {
      throw new Error(`${id}.category must be one of ${WISH_CATEGORY_IDS.join(', ')}`);
    }
    const prompt = text(raw.prompt, `${id}.prompt`);
    const promptEn = optionalText(raw.promptEn, `${id}.promptEn`);
    const notes = optionalText(raw.notes, `${id}.notes`);
    const expected = parseExpected(raw.expected, id);
    if (!Array.isArray(raw.manualAcceptance) || raw.manualAcceptance.length === 0 || raw.manualAcceptance.some((item) => typeof item !== 'string' || item.trim() === '')) {
      throw new Error(`${id}.manualAcceptance must be a non-empty array of non-empty strings`);
    }
    return {
      id,
      title,
      category: category as WishCategory,
      prompt,
      ...(promptEn !== undefined ? { promptEn } : {}),
      ...(notes !== undefined ? { notes } : {}),
      expected,
      manualAcceptance: raw.manualAcceptance as string[],
    };
  });
  return {
    schema: WISH_EVAL_SCHEMA,
    version,
    createdAt,
    ...(description !== undefined ? { description } : {}),
    requirements,
    wishes,
  };
}

/** Basic manifest validation; return the report or throw with a readable reason. */
export function parseWishCheckReport(value: unknown): WishCheckReport {
  if (!isRecord(value)) throw new Error('manifest must be a JSON object');
  if (value.schema !== 'tim3d.wishcheck/1') throw new Error(`manifest schema must be "tim3d.wishcheck/1", got ${JSON.stringify(value.schema)}`);
  if (typeof value.category !== 'string') throw new Error('manifest category is missing');
  if (!Array.isArray(value.checks) || value.checks.some((item) => !isRecord(item) || typeof item.id !== 'string' || typeof item.status !== 'string')) {
    throw new Error('manifest checks must be an array of {id,status,...}');
  }
  if (!isRecord(value.summary) || typeof value.summary.ok !== 'boolean' || typeof value.summary.verdict !== 'string') throw new Error('manifest summary is incomplete');
  if (!isRecord(value.scene) || !isRecord(value.scene.visible) || typeof value.scene.visible.solids !== 'number') throw new Error('manifest scene.visible.solids is missing');
  if (!isRecord(value.deliverables) || typeof value.deliverables.solidOnlyReady !== 'boolean') throw new Error('manifest deliverables is incomplete');
  if (value.finish !== undefined && (!isRecord(value.finish) || typeof value.finish.stage !== 'string')) throw new Error('manifest finish is incomplete');
  // Added as an additive field in the same v1 format: older manifests have no finish block
  // and are treated as unspecified, which the evidence requirements will then reject.
  return {
    ...value,
    finish: value.finish ?? { stage: 'unspecified' },
  } as unknown as WishCheckReport;
}

function fileRequirement(
  file: unknown,
  requirement: boolean,
  requireFresh: boolean,
  label: string,
): { ok: boolean; reason?: string } {
  if (!requirement) return { ok: true };
  if (!isRecord(file)) return { ok: false, reason: `${label} evidence was not supplied` };
  if (file.exists === null) return { ok: false, reason: `${label} existence could not be verified` };
  if (file.exists !== true) return { ok: false, reason: `${label} file does not exist` };
  if (file.bytes === 0) return { ok: false, reason: `${label} file is empty` };
  if (requireFresh && file.fresh !== true) return { ok: false, reason: `${label} file is not fresh relative to the document` };
  return { ok: true };
}

function caseWarnings(report: WishCheckReport): string[] {
  return report.checks
    .filter((check) => check.status === 'warn')
    .map((check) => `${check.id}: ${check.detail}`);
}

function dimensionAnchorFor(expected: WishEvalExpectations): 'required' | 'reference-only' | undefined {
  if (expected.maxDimension === undefined) return undefined;
  return expected.maxDimensionRequired === false ? 'reference-only' : 'required';
}

function evaluateManifest(caseSpec: WishEvalCase, manifest: WishEvalManifest, requirements: WishEvalRequirements): WishEvalCaseOutcome {
  const report = manifest.report;
  const reasons: string[] = [];
  const warnings = caseWarnings(report);
  const finish = report.finish;
  if (report.caseId !== caseSpec.id) reasons.push(`caseId mismatch (manifest ${JSON.stringify(report.caseId)}, expected ${JSON.stringify(caseSpec.id)})`);
  if (report.category !== caseSpec.category) reasons.push(`category mismatch (manifest ${report.category}, expected ${caseSpec.category})`);
  if (report.summary.ok !== true) {
    const failures = report.checks.filter((check) => check.status === 'fail').map((check) => `${check.id}: ${check.detail}`);
    reasons.push(`WishCheck is blocked${failures.length ? ` (${failures.slice(0, 3).join('; ')})` : ''}`);
  }
  if (requirements.requirePromptMatch && report.prompt !== caseSpec.prompt) {
    reasons.push('prompt does not match the versioned dataset prompt');
  }
  if (requirements.requireFinishStage && finish.stage === 'unspecified') reasons.push('finish stage was not declared');
  if (requirements.requireFinishNoteWhenExternal && (finish.stage === 'external' || finish.stage === 'mixed') && !finish.note) {
    reasons.push('external/mixed finish was declared without a finish note');
  }
  const render = fileRequirement(finish.render, requirements.requireRenderEvidence, requirements.requireFreshEvidence, 'render');
  if (!render.ok && render.reason) reasons.push(render.reason);
  const multiview = fileRequirement(finish.multiview, requirements.requireMultiviewEvidence, requirements.requireFreshEvidence, 'multi-view');
  if (!multiview.ok && multiview.reason) reasons.push(multiview.reason);
  if (requirements.requireTurnaroundEvidence) {
    const sheet = finish.multiview?.reviewSheet;
    if (!sheet) {
      reasons.push('multi-view turnaround evidence was not inspected');
    } else if (sheet.viewPlanStatus !== 'verified' || !sheet.viewPlan) {
      const planReasons = sheet.viewPlanReasons ?? [];
      reasons.push(`multi-view sheet has no verified turnaround view plan${planReasons.length ? ` (${planReasons.join('; ')})` : ''}`);
    } else {
      const plan = sheet.viewPlan;
      if (plan.kind !== 'turnaround') reasons.push(`multi-view view plan is ${plan.kind}, expected turnaround`);
      if (!plan.labelsRendered) reasons.push('turnaround view plan was rendered without labels');
      if (plan.documentId !== report.documentId) reasons.push('turnaround view plan belongs to a different document');
      if (plan.revision !== report.revision) reasons.push(`turnaround view plan was rendered at revision ${plan.revision}, manifest revision is ${report.revision}`);
      if (plan.unit !== report.unit) reasons.push(`turnaround view plan unit ${plan.unit} does not match manifest unit ${report.unit}`);
      if (Math.abs(plan.yawDeg) > 1e-9) reasons.push('turnaround view plan is yaw-rotated; canonical F/R/B/L views require yawDeg=0');
      if (sheet.status !== 'structured' || sheet.labelLikePanels !== 4 || sheet.nonBlankPanels !== 4) {
        reasons.push('turnaround sheet did not pass the structural four-panel label check');
      }
    }
  }
  const exportFile = fileRequirement(finish.export, requirements.requireExportEvidence, requirements.requireFreshEvidence, 'export');
  if (!exportFile.ok && exportFile.reason) reasons.push(exportFile.reason);
  if (report.expectedUnit !== caseSpec.expected.unit) {
    reasons.push(`expected unit was not verified as ${caseSpec.expected.unit} (report expectedUnit=${JSON.stringify(report.expectedUnit)})`);
  }
  const dimensionAnchor = dimensionAnchorFor(caseSpec.expected);
  if (caseSpec.expected.maxDimension !== undefined && dimensionAnchor !== 'reference-only') {
    if (report.expectedMaxDimension !== caseSpec.expected.maxDimension) reasons.push('dimension target does not match the versioned dataset');
    const tolerance = caseSpec.expected.tolerancePercent ?? 10;
    if ((report.tolerancePercent ?? 10) !== tolerance) reasons.push('dimension tolerance does not match the versioned dataset');
    const check = report.checks.find((item) => item.id === 'dimensions.expected');
    if (!check || check.status !== 'pass') reasons.push('dimension check did not pass');
  }
  if (caseSpec.expected.minVisibleSolids !== undefined && report.scene.visible.solids < caseSpec.expected.minVisibleSolids) {
    reasons.push(`visible solids ${report.scene.visible.solids} < required ${caseSpec.expected.minVisibleSolids}`);
  }
  if (caseSpec.expected.solidOnlyReady !== undefined && report.deliverables.solidOnlyReady !== caseSpec.expected.solidOnlyReady) {
    reasons.push(`solidOnlyReady=${report.deliverables.solidOnlyReady}, expected ${caseSpec.expected.solidOnlyReady}`);
  }
  const status: WishEvalCaseStatus = reasons.length > 0 ? 'fail' : warnings.length > 0 ? 'pass-with-warnings' : 'pass';
  return {
    id: caseSpec.id,
    title: caseSpec.title,
    category: caseSpec.category,
    status,
    ...(manifest.path !== undefined ? { manifestPath: manifest.path } : {}),
    revision: report.revision,
    verdict: report.summary.verdict,
    ...(dimensionAnchor !== undefined ? { dimensionAnchor } : {}),
    reasons,
    warnings,
    manualReviewRequired: true,
  };
}

/** Aggregate validated manifests against a dataset. Does not mutate any report. */
export function summarizeWishEval(
  dataset: WishEvalDataset,
  manifests: readonly WishEvalManifest[],
  options: { now?: string } = {},
): WishEvalSummary {
  const byCase = new Map<string, WishEvalManifest[]>();
  let unmatchedManifests = 0;
  const known = new Set(dataset.wishes.map((item) => item.id));
  for (const manifest of manifests) {
    const id = manifest.report.caseId;
    if (!id || !known.has(id)) {
      unmatchedManifests++;
      continue;
    }
    const list = byCase.get(id) ?? [];
    list.push(manifest);
    byCase.set(id, list);
  }
  const outcomes: WishEvalCaseOutcome[] = dataset.wishes.map((spec) => {
    const dimensionAnchor = dimensionAnchorFor(spec.expected);
    const anchorField = dimensionAnchor !== undefined ? { dimensionAnchor } : {};
    const found = byCase.get(spec.id) ?? [];
    if (found.length === 0) {
      return {
        id: spec.id,
        title: spec.title,
        category: spec.category,
        status: 'missing',
        ...anchorField,
        reasons: ['no WishCheck manifest found for this case'],
        warnings: [],
        manualReviewRequired: true,
      };
    }
    if (found.length > 1) {
      return {
        id: spec.id,
        title: spec.title,
        category: spec.category,
        status: 'invalid',
        ...anchorField,
        reasons: [`multiple manifests (${found.length}) found for this case`],
        warnings: [],
        manualReviewRequired: true,
      };
    }
    return evaluateManifest(spec, found[0]!, dataset.requirements);
  });
  const count = (status: WishEvalCaseStatus): number => outcomes.filter((item) => item.status === status).length;
  const byCategory: Partial<Record<WishCategory, WishEvalCategorySummary>> = {};
  for (const outcome of outcomes) {
    const entry = byCategory[outcome.category] ?? { total: 0, pass: 0, passWithWarnings: 0, fail: 0, missing: 0, invalid: 0 };
    entry.total++;
    if (outcome.status === 'pass') entry.pass++;
    else if (outcome.status === 'pass-with-warnings') entry.passWithWarnings++;
    else if (outcome.status === 'fail') entry.fail++;
    else if (outcome.status === 'missing') entry.missing++;
    else entry.invalid++;
    byCategory[outcome.category] = entry;
  }
  return {
    schema: WISH_EVAL_RESULT_SCHEMA,
    generatedAt: options.now ?? nowIso(),
    datasetVersion: dataset.version,
    datasetCaseCount: dataset.wishes.length,
    total: outcomes.length,
    pass: count('pass'),
    passWithWarnings: count('pass-with-warnings'),
    fail: count('fail'),
    missing: count('missing'),
    invalid: count('invalid'),
    automatedPass: count('pass') + count('pass-with-warnings'),
    requirements: { ...dataset.requirements },
    byCategory,
    outcomes,
    unmatchedManifests,
    manualReviewRequired: true,
  };
}

export function formatWishEvalSummary(summary: WishEvalSummary): string {
  const lines = [
    `Wish eval — ${summary.total} case(s), dataset v${summary.datasetVersion} — automated pass ${summary.automatedPass}/${summary.total}`,
    `pass ${summary.pass}; pass-with-warnings ${summary.passWithWarnings}; fail ${summary.fail}; missing ${summary.missing}; invalid ${summary.invalid}; unmatched manifests ${summary.unmatchedManifests}.`,
  ];
  const referenceOnly = summary.outcomes
    .filter((outcome) => outcome.dimensionAnchor === 'reference-only')
    .map((outcome) => outcome.id);
  if (referenceOnly.length > 0) {
    lines.push(`Reference-only size anchors (not enforced automatically): ${referenceOnly.join(', ')}.`);
  }
  if (summary.requirements.requireTurnaroundEvidence) {
    lines.push('Required multi-view evidence: verified labeled F/R/B/L turnaround plan.');
  }
  for (const outcome of summary.outcomes) {
    lines.push(
      `- ${outcome.status.toUpperCase()} ${outcome.id}${outcome.dimensionAnchor === 'reference-only' ? ' [size anchor reference-only]' : ''}${outcome.manifestPath ? ` (${outcome.manifestPath})` : ''}${outcome.verdict ? ` — ${outcome.verdict}` : ''}`,
    );
    for (const reason of outcome.reasons) lines.push(`    reason: ${reason}`);
    for (const warning of outcome.warnings.slice(0, 4)) lines.push(`    warning: ${warning}`);
    if (outcome.warnings.length > 4) lines.push(`    … ${outcome.warnings.length - 4} more warning(s)`);
  }
  lines.push('Automated gate only: likeness, composition and finish quality still require manual review for every case.');
  return lines.join('\n');
}
