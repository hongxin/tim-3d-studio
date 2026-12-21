/**
 * Heuristic structure checks for a 2×2 multi-view review sheet.
 *
 * This is intentionally not an image classifier. It verifies that a PNG is a
 * square, half-splittable sheet with four non-blank panels and label-like
 * marks near each panel's upper-left corner. It cannot prove that the panels
 * are specifically F/R/T/ISO or F/R/B/L views, or that symmetric views differ;
 * that remains a human/agent visual review. The service can additionally attach
 * a modelMatch result after comparing a verified plan with a fresh Studio
 * render of the current document.
 */

import { decodePng } from '../image/png.js';
import {
  readReviewSheetPlan,
  type ReviewSheetPlanStatus,
  type ReviewSheetViewPlan,
} from '../image/review-sheet-plan.js';

export type ReviewSheetStatus = 'structured' | 'unstructured' | 'unreadable';

export interface ReviewSheetModelMatch {
  status: 'matched' | 'mismatched' | 'skipped';
  reasons: string[];
}

export interface ReviewSheetAnalysis {
  status: ReviewSheetStatus;
  format: 'png' | 'unknown';
  width?: number;
  height?: number;
  panels: Array<{ nonBlank: boolean; labelLike: boolean }>;
  nonBlankPanels: number;
  labelLikePanels: number;
  distinctPanels: number;
  reasons: string[];
  /** Embedded renderer view plan, if the PNG was produced by Tim 3D Studio. */
  viewPlan?: ReviewSheetViewPlan;
  viewPlanStatus: ReviewSheetPlanStatus;
  viewPlanReasons: string[];
  /**
   * Optional service-side comparison with a fresh Studio re-render of the
   * current document. Pure image analysis leaves this unset.
   */
  modelMatch?: ReviewSheetModelMatch;
}

const MIN_EDGE = 512;
const NON_BLANK_RANGE = 8;
const LABEL_DARK = 140;
const LABEL_DARK_PIXELS = 20;
const THUMB_SIZE = 16;
const DISTINCT_DIFF = 6;

function luminance(r: number, g: number, b: number, alpha: number): number {
  const a = Math.max(0, Math.min(255, alpha)) / 255;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) * a + 255 * (1 - a);
}

function panelThumbnail(
  rgba: Uint8Array,
  width: number,
  height: number,
  x0: number,
  y0: number,
  panelWidth: number,
  panelHeight: number,
): number[] {
  const thumb = new Array<number>(THUMB_SIZE * THUMB_SIZE * 3).fill(0);
  for (let ty = 0; ty < THUMB_SIZE; ty++) {
    const cy0 = Math.floor((ty * panelHeight) / THUMB_SIZE);
    const cy1 = Math.max(cy0 + 1, Math.floor(((ty + 1) * panelHeight) / THUMB_SIZE));
    for (let tx = 0; tx < THUMB_SIZE; tx++) {
      const cx0 = Math.floor((tx * panelWidth) / THUMB_SIZE);
      const cx1 = Math.max(cx0 + 1, Math.floor(((tx + 1) * panelWidth) / THUMB_SIZE));
      let r = 0;
      let g = 0;
      let b = 0;
      let count = 0;
      for (let y = cy0; y < cy1 && y < panelHeight; y++) {
        for (let x = cx0; x < cx1 && x < panelWidth; x++) {
          const offset = ((y0 + y) * width + x0 + x) * 4;
          const alpha = rgba[offset + 3]! / 255;
          r += rgba[offset]! * alpha + 255 * (1 - alpha);
          g += rgba[offset + 1]! * alpha + 255 * (1 - alpha);
          b += rgba[offset + 2]! * alpha + 255 * (1 - alpha);
          count++;
        }
      }
      const base = (ty * THUMB_SIZE + tx) * 3;
      thumb[base] = r / Math.max(1, count);
      thumb[base + 1] = g / Math.max(1, count);
      thumb[base + 2] = b / Math.max(1, count);
    }
  }
  return thumb;
}

function thumbnailDistance(left: readonly number[], right: readonly number[]): number {
  let total = 0;
  for (let i = 0; i < left.length; i++) total += Math.abs(left[i]! - right[i]!);
  return total / Math.max(1, left.length);
}

/** Analyze a supplied review-sheet PNG without changing any document state. */
export function analyzeReviewSheetPng(bytes: Uint8Array): ReviewSheetAnalysis {
  let decoded: ReturnType<typeof decodePng>;
  try {
    decoded = decodePng(bytes);
  } catch (error) {
    const reason = `not a readable PNG (${error instanceof Error ? error.message : String(error)})`;
    return {
      status: 'unreadable',
      format: 'unknown',
      panels: [],
      nonBlankPanels: 0,
      labelLikePanels: 0,
      distinctPanels: 0,
      reasons: [reason],
      viewPlanStatus: 'missing',
      viewPlanReasons: ['review-sheet PNG could not be decoded'],
    };
  }
  const { width, height, rgba } = decoded;
  const planInspection = readReviewSheetPlan(bytes, decoded);
  const planFields = {
    ...(planInspection.plan ? { viewPlan: planInspection.plan } : {}),
    viewPlanStatus: planInspection.status,
    viewPlanReasons: planInspection.reasons,
  };
  const reasons: string[] = [];
  if (width !== height) reasons.push(`image is ${width}×${height}; a 2×2 review sheet should be square`);
  if (width % 2 !== 0 || height % 2 !== 0) {
    reasons.push('image width and height must be even to split into four panels');
  }
  if (width < MIN_EDGE || height < MIN_EDGE) {
    reasons.push(`image is smaller than ${MIN_EDGE} px on an edge`);
  }
  if (width % 2 !== 0 || height % 2 !== 0) {
    return {
      status: 'unstructured',
      format: 'png',
      width,
      height,
      panels: [],
      nonBlankPanels: 0,
      labelLikePanels: 0,
      distinctPanels: 0,
      reasons,
      ...planFields,
    };
  }
  const panelWidth = Math.floor(width / 2);
  const panelHeight = Math.floor(height / 2);
  const panels: Array<{ nonBlank: boolean; labelLike: boolean }> = [];
  const thumbnails: number[][] = [];
  const labelWidth = Math.max(64, Math.floor(panelWidth * 0.3));
  const labelHeight = Math.max(24, Math.floor(panelHeight * 0.05));
  let nonBlankPanels = 0;
  let labelLikePanels = 0;
  for (let row = 0; row < 2; row++) {
    for (let column = 0; column < 2; column++) {
      const x0 = column * panelWidth;
      const y0 = row * panelHeight;
      let minLum = 255;
      let maxLum = 0;
      let darkPixels = 0;
      for (let y = 0; y < panelHeight; y++) {
        for (let x = 0; x < panelWidth; x++) {
          const offset = ((y0 + y) * width + x0 + x) * 4;
          const lum = luminance(rgba[offset]!, rgba[offset + 1]!, rgba[offset + 2]!, rgba[offset + 3]!);
          if (lum < minLum) minLum = lum;
          if (lum > maxLum) maxLum = lum;
          if (x < labelWidth && y < labelHeight && lum < LABEL_DARK) darkPixels++;
        }
      }
      const nonBlank = maxLum - minLum > NON_BLANK_RANGE;
      const labelLike = darkPixels >= LABEL_DARK_PIXELS;
      if (nonBlank) nonBlankPanels++;
      if (labelLike) labelLikePanels++;
      panels.push({ nonBlank, labelLike });
      thumbnails.push(panelThumbnail(rgba, width, height, x0, y0, panelWidth, panelHeight));
    }
  }
  const groups: number[][][] = [];
  for (const thumbnail of thumbnails) {
    const same = groups.find((group) => thumbnailDistance(thumbnail, group[0]!) <= DISTINCT_DIFF);
    if (same) same.push(thumbnail);
    else groups.push([thumbnail]);
  }
  const distinctPanels = groups.length;
  if (nonBlankPanels < 4) reasons.push(`only ${nonBlankPanels}/4 panels are non-blank`);
  if (labelLikePanels < 4) reasons.push(`only ${labelLikePanels}/4 panels have label-like marks near the upper-left corner`);
  const status: ReviewSheetStatus = reasons.length === 0 ? 'structured' : 'unstructured';
  return {
    status,
    format: 'png',
    width,
    height,
    panels,
    nonBlankPanels,
    labelLikePanels,
    distinctPanels,
    reasons,
    ...planFields,
  };
}
