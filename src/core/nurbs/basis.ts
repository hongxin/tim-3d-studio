/**
 * Cox–de Boor basis and derivative machinery.
 *
 * Implemented following the Algorithms A2.2 / A2.3 of Piegl & Tiller,
 * "The NURBS Book" (2nd ed.), with the ZJU CG course's emphasis on local
 * support, knot multiplicity and exact derivatives. Only the nonzero local
 * basis functions are returned.
 */

import { clampParam, EPS } from '../math.js';

/** Safe division for degenerate knot spans (zero numerator is the normal case). */
function div(a: number, b: number): number {
  return Math.abs(b) <= 1e-15 ? 0 : a / b;
}

/** Find the knot span index j with U[j] <= u < U[j+1], following Algorithm A2.1. */
export function findKnotSpan(n: number, p: number, u: number, U: readonly number[]): number {
  if (u >= U[n + 1]!) return n;
  if (u <= U[p]!) return p;
  let low = p;
  let high = n + 1;
  let mid = Math.floor((low + high) / 2);
  while (u < U[mid]! || u >= U[mid + 1]!) {
    if (u < U[mid]!) high = mid;
    else low = mid;
    mid = Math.floor((low + high) / 2);
  }
  return mid;
}

/** Evaluate all nonzero basis functions N[0..p] at u (Algorithm A2.2). */
export function basisFunctions(span: number, u: number, p: number, U: readonly number[]): number[] {
  const N = new Array<number>(p + 1).fill(0);
  const left = new Array<number>(p + 1).fill(0);
  const right = new Array<number>(p + 1).fill(0);
  N[0] = 1;
  for (let j = 1; j <= p; j++) {
    left[j] = u - U[span + 1 - j]!;
    right[j] = U[span + j]! - u;
    let saved = 0;
    for (let r = 0; r < j; r++) {
      const denom = right[r + 1]! + left[j - r]!;
      const temp = div(N[r]!, denom);
      N[r] = saved + right[r + 1]! * temp;
      saved = left[j - r]! * temp;
    }
    N[j] = saved;
  }
  return N;
}

/**
 * First derivatives of the nonzero local basis functions.
 *
 * Uses the exact B-spline derivative relation
 *   N_i,p'(u) = p/(U[i+p]-U[i]) N_i,p-1(u) - p/(U[i+p+1]-U[i+1]) N_{i+1,p-1}(u)
 * with the lower-degree basis evaluated on the same knot span. The returned
 * array aligns with the p+1 nonzeros returned by basisFunctions(span, ...).
 */
export function basisFunctionDerivatives1(span: number, u: number, p: number, U: readonly number[]): number[] {
  if (p === 0) return [0];
  const previous = basisFunctions(span, u, p - 1, U);
  const out = new Array<number>(p + 1).fill(0);
  for (let k = 0; k <= p; k++) {
    const i = span - p + k;
    const left = basisFunctionsDenominator(U, i + p, i);
    const right = basisFunctionsDenominator(U, i + p + 1, i + 1);
    const first = k >= 1 ? (p * previous[k - 1]!) / left : 0;
    const second = k < p ? (p * previous[k]!) / right : 0;
    out[k] = first - second;
  }
  return out;
}

function basisFunctionsDenominator(U: readonly number[], hi: number, lo: number): number {
  const value = U[hi]! - U[lo]!;
  return Math.abs(value) <= 1e-15 ? Number.POSITIVE_INFINITY : value;
}

/** Number of times a value appears in a knot vector. */
export function knotMultiplicity(knots: readonly number[], value: number, tol = 1e-10): number {
  let count = 0;
  for (const k of knots) if (Math.abs(k - value) <= tol) count++;
  return count;
}

/** Unique knot values with their multiplicities. */
export function knotSummary(knots: readonly number[], tol = 1e-10): Array<{ value: number; multiplicity: number }> {
  const out: Array<{ value: number; multiplicity: number }> = [];
  for (const k of knots) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.value - k) <= tol) last.multiplicity++;
    else out.push({ value: k, multiplicity: 1 });
  }
  return out;
}

/**
 * Build a clamped knot vector with uniform interior spans from a degree p and
 * control point count. Equivalent to a "clamped uniform" B-spline basis.
 */
export function clampedUniformKnots(controlPointCount: number, degree: number, spacing = 1): number[] {
  const p = Math.min(degree, controlPointCount - 1);
  const knots: number[] = [];
  for (let i = 0; i <= p; i++) knots.push(0);
  const interior = controlPointCount - p - 1;
  for (let i = 1; i <= interior; i++) knots.push(i * spacing);
  for (let i = 0; i <= p; i++) knots.push(interior * spacing);
  return knots;
}

/** Parameters inside each nonzero knot span, including the final domain endpoint. */
export function spanSamples(knots: readonly number[], degree: number, ctrlCount: number, perSpan: number): number[] {
  const out: number[] = [];
  const lo = knots[degree]!;
  const hi = knots[ctrlCount]!;
  for (let i = degree; i < ctrlCount; i++) {
    const a = knots[i]!;
    const b = knots[i + 1]!;
    if (b - a <= EPS) continue;
    const n = Math.max(1, Math.floor(perSpan));
    for (let s = 0; s < n; s++) {
      const t = s / n;
      const value = a + (b - a) * t;
      if (out.length === 0 || Math.abs(value - out[out.length - 1]!) > 1e-14) out.push(value);
    }
  }
  if (out.length === 0 || Math.abs(out[out.length - 1]! - hi) > 1e-14) out.push(hi);
  return out;
}

/** Clamp a parameter into a knot-vector's open domain. */
export function clampDomain(u: number, lo: number, hi: number): number {
  return clampParam(u, lo, hi);
}
