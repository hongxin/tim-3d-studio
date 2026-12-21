/**
 * Machine-readable view plan embedded in Studio review-sheet PNGs.
 *
 * The plan records the ordered camera views and label strings used by the
 * renderer and binds them to the decoded pixels with a SHA-256 digest. It is
 * provenance for a Studio-rendered sheet, not OCR for arbitrary images.
 */

import { Tim3dError } from '../errors.js';
import { sha256Hex } from '../hash/sha256.js';
import { addPngTextChunk, decodePng, readPngTextChunk, type PngImage } from './png.js';

export const REVIEW_SHEET_PLAN_KEYWORD = 'tim3d.review-sheet';
export const REVIEW_SHEET_PLAN_SCHEMA = 'tim3d.review-sheet/1';

export const REVIEW_SHEET_DEFINITIONS = {
  quad: {
    views: ['front', 'right', 'top', 'iso'],
    labels: ['F', 'R', 'T', 'ISO'],
  },
  turnaround: {
    views: ['front', 'right', 'back', 'left'],
    labels: ['FRONT', 'RIGHT', 'BACK', 'LEFT'],
  },
} as const;

export type ReviewSheetKind = keyof typeof REVIEW_SHEET_DEFINITIONS;

export interface ReviewSheetViewPlan {
  schema: typeof REVIEW_SHEET_PLAN_SCHEMA;
  kind: ReviewSheetKind;
  layout: '2x2';
  views: string[];
  labels: string[];
  labelsRendered: boolean;
  transparent: boolean;
  width: number;
  height: number;
  documentId: string;
  revision: number;
  unit: string;
  yawDeg: number;
  /** SHA-256 of the canonical plan fields (without this digest) plus decoded RGBA pixels. */
  sha256: string;
}

export type ReviewSheetPlanStatus = 'verified' | 'invalid' | 'missing';

export interface ReviewSheetPlanInspection {
  status: ReviewSheetPlanStatus;
  plan?: ReviewSheetViewPlan;
  reasons: string[];
}

export interface ReviewSheetPlanSource {
  kind: ReviewSheetKind;
  labelsRendered: boolean;
  transparent: boolean;
  yawDeg: number;
  documentId: string;
  revision: number;
  unit: string;
}

function concatBytes(left: Uint8Array, right: Uint8Array): Uint8Array {
  const out = new Uint8Array(left.length + right.length);
  out.set(left, 0);
  out.set(right, left.length);
  return out;
}

function canonicalPlanFields(plan: Omit<ReviewSheetViewPlan, 'sha256'>): Omit<ReviewSheetViewPlan, 'sha256'> {
  return {
    schema: plan.schema,
    kind: plan.kind,
    layout: plan.layout,
    views: plan.views,
    labels: plan.labels,
    labelsRendered: plan.labelsRendered,
    transparent: plan.transparent,
    width: plan.width,
    height: plan.height,
    documentId: plan.documentId,
    revision: plan.revision,
    unit: plan.unit,
    yawDeg: plan.yawDeg,
  };
}

function planDigest(plan: Omit<ReviewSheetViewPlan, 'sha256'>, image: PngImage): string {
  const canonical = JSON.stringify(canonicalPlanFields(plan));
  return sha256Hex(concatBytes(new TextEncoder().encode(canonical), image.rgba));
}

function isKind(value: unknown): value is ReviewSheetKind {
  return value === 'quad' || value === 'turnaround';
}

function validatePlan(raw: unknown, image: PngImage): { plan?: ReviewSheetViewPlan; reasons: string[] } {
  const reasons: string[] = [];
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { reasons: ['view plan is not a JSON object'] };
  }
  const value = raw as Record<string, unknown>;
  if (value.schema !== REVIEW_SHEET_PLAN_SCHEMA) reasons.push(`view plan schema must be ${REVIEW_SHEET_PLAN_SCHEMA}`);
  const kind = isKind(value.kind) ? value.kind : null;
  if (!kind) reasons.push('view plan kind must be quad or turnaround');
  if (value.layout !== '2x2') reasons.push('view plan layout must be 2x2');
  if (!Array.isArray(value.views) || value.views.some((item) => typeof item !== 'string')) {
    reasons.push('view plan views must be a string array');
  }
  if (!Array.isArray(value.labels) || value.labels.some((item) => typeof item !== 'string')) {
    reasons.push('view plan labels must be a string array');
  }
  if (typeof value.labelsRendered !== 'boolean') reasons.push('view plan labelsRendered must be boolean');
  if (typeof value.transparent !== 'boolean') reasons.push('view plan transparent must be boolean');
  if (!Number.isInteger(value.width) || !Number.isInteger(value.height)) reasons.push('view plan width/height must be integers');
  if (typeof value.documentId !== 'string' || value.documentId.length === 0) reasons.push('view plan documentId is missing');
  if (!Number.isInteger(value.revision) || (value.revision as number) < 0) reasons.push('view plan revision must be a non-negative integer');
  if (typeof value.unit !== 'string' || value.unit.length === 0) reasons.push('view plan unit is missing');
  if (typeof value.yawDeg !== 'number' || !Number.isFinite(value.yawDeg)) reasons.push('view plan yawDeg must be finite');
  if (typeof value.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(value.sha256)) reasons.push('view plan sha256 must be 64 lowercase hex characters');

  if (kind) {
    const definition = REVIEW_SHEET_DEFINITIONS[kind];
    if (Array.isArray(value.views) && JSON.stringify(value.views) !== JSON.stringify(definition.views)) {
      reasons.push(`view plan views must match the canonical ${kind} order`);
    }
    if (typeof value.labelsRendered === 'boolean' && Array.isArray(value.labels)) {
      const expectedLabels = value.labelsRendered ? definition.labels : [];
      if (JSON.stringify(value.labels) !== JSON.stringify(expectedLabels)) {
        reasons.push(`view plan labels must match the canonical ${kind} labels when labels are rendered`);
      }
    }
  }
  if (Number.isInteger(value.width) && value.width !== image.width) reasons.push('view plan width does not match the PNG');
  if (Number.isInteger(value.height) && value.height !== image.height) reasons.push('view plan height does not match the PNG');

  if (reasons.length > 0) return { reasons };
  const plan = value as unknown as ReviewSheetViewPlan;
  const digest = planDigest(plan, image);
  if (digest !== plan.sha256) {
    return { plan, reasons: ['view plan digest does not match the PNG pixels and plan fields'] };
  }
  return { plan, reasons: [] };
}

/**
 * Stamp a Studio review-sheet PNG with a view plan and return the new bytes.
 * The pixel data is not changed.
 */
export function stampReviewSheetPlan(
  pngBytes: Uint8Array,
  source: ReviewSheetPlanSource,
): { bytes: Uint8Array; plan: ReviewSheetViewPlan } {
  const image = decodePng(pngBytes);
  if (image.width !== image.height || image.width < 2 || image.width % 2 !== 0) {
    throw new Tim3dError('Review-sheet view plans require an even square sheet PNG');
  }
  if (!isKind(source.kind)) throw new Tim3dError('Review-sheet view plan kind must be quad or turnaround');
  if (!Number.isFinite(source.yawDeg)) throw new Tim3dError('Review-sheet view plan yawDeg must be finite');
  const definition = REVIEW_SHEET_DEFINITIONS[source.kind];
  const base: Omit<ReviewSheetViewPlan, 'sha256'> = {
    schema: REVIEW_SHEET_PLAN_SCHEMA,
    kind: source.kind,
    layout: '2x2',
    views: [...definition.views],
    labels: source.labelsRendered ? [...definition.labels] : [],
    labelsRendered: source.labelsRendered,
    transparent: source.transparent,
    width: image.width,
    height: image.height,
    documentId: source.documentId,
    revision: source.revision,
    unit: source.unit,
    yawDeg: source.yawDeg,
  };
  const plan: ReviewSheetViewPlan = { ...base, sha256: planDigest(base, image) };
  return {
    bytes: addPngTextChunk(pngBytes, REVIEW_SHEET_PLAN_KEYWORD, JSON.stringify(plan)),
    plan,
  };
}

/**
 * Read and verify the embedded view plan. A missing plan is reported as
 * `missing`; a present but malformed or pixel-mismatched plan is `invalid`.
 */
export function readReviewSheetPlan(pngBytes: Uint8Array, decoded?: PngImage): ReviewSheetPlanInspection {
  let image = decoded;
  if (!image) {
    try {
      image = decodePng(pngBytes);
    } catch (error) {
      return {
        status: 'missing',
        reasons: [`review-sheet PNG could not be decoded (${error instanceof Error ? error.message : String(error)})`],
      };
    }
  }
  const text = readPngTextChunk(pngBytes, REVIEW_SHEET_PLAN_KEYWORD);
  if (text === undefined) return { status: 'missing', reasons: ['no embedded tim3d review-sheet view plan'] };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { status: 'invalid', reasons: ['view plan metadata is not valid JSON'] };
  }
  const validation = validatePlan(parsed, image);
  if (validation.reasons.length > 0) return { status: 'invalid', ...(validation.plan ? { plan: validation.plan } : {}), reasons: validation.reasons };
  return { status: 'verified', plan: validation.plan!, reasons: [] };
}
