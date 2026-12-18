/**
 * Rational B-spline curves: evaluation, derivatives, global interpolation,
 * exact knot insertion and arc-length resampling.
 */

import {
  basisFunctions,
  findKnotSpan,
  knotMultiplicity,
} from './basis.js';
import {
  chordLengthParams,
  dot,
  EPS,
  isFiniteNumber,
  isVec3,
  lerp,
  solveLinearSystem,
  sub,
  type Vec3,
} from '../math.js';

export interface NurbsCurve {
  degree: number;
  knots: number[];
  controlPoints: Vec3[];
  weights: number[];
}

export function validateCurve(curve: NurbsCurve): void {
  if (!Number.isInteger(curve.degree) || curve.degree < 1) {
    throw new Error('NURBS curve degree must be an integer >= 1');
  }
  const p = curve.degree;
  const nCtrl = curve.controlPoints.length;
  if (nCtrl < p + 1) throw new Error('NURBS curve needs at least degree + 1 control points');
  if (!Array.isArray(curve.controlPoints) || !curve.controlPoints.every(isVec3)) {
    throw new Error('NURBS curve control points must be finite [x, y, z] triples');
  }
  if (curve.knots.length !== nCtrl + p + 1) {
    throw new Error(`NURBS curve knot count ${curve.knots.length} != controlPoints ${nCtrl} + degree ${p} + 1`);
  }
  for (let i = 0; i < curve.knots.length; i++) {
    if (!isFiniteNumber(curve.knots[i])) throw new Error('NURBS curve knots must be finite');
    if (i > 0 && curve.knots[i]! < curve.knots[i - 1]!) throw new Error('NURBS curve knots must be non-decreasing');
  }
  if (curve.weights.length !== nCtrl) throw new Error('NURBS curve weight count must match control points');
  if (!curve.weights.every((w) => isFiniteNumber(w) && w > 0)) {
    throw new Error('NURBS curve weights must be finite and strictly positive');
  }
  if (!(curve.knots[p]! < curve.knots[nCtrl]!)) throw new Error('NURBS curve domain is empty');
}

export function curveDomain(curve: NurbsCurve): [number, number] {
  return [curve.knots[curve.degree]!, curve.knots[curve.controlPoints.length]!];
}

export function cloneCurve(curve: NurbsCurve): NurbsCurve {
  return {
    degree: curve.degree,
    knots: [...curve.knots],
    controlPoints: curve.controlPoints.map((p) => [p[0], p[1], p[2]] as Vec3),
    weights: [...curve.weights],
  };
}

/** Homogeneous control points (x*w, y*w, z*w, w). */
function homogeneous(curve: NurbsCurve): number[][] {
  return curve.controlPoints.map((p, i) => {
    const w = curve.weights[i]!;
    return [p[0] * w, p[1] * w, p[2] * w, w];
  });
}

/** Evaluate C(u) exactly through its rational basis. */
export function evalCurve(curve: NurbsCurve, uRaw: number): Vec3 {
  const [lo, hi] = curveDomain(curve);
  const u = Math.min(hi, Math.max(lo, uRaw));
  const p = curve.degree;
  const n = curve.controlPoints.length - 1;
  const span = findKnotSpan(n, p, u, curve.knots);
  const N = basisFunctions(span, u, p, curve.knots);
  let x = 0;
  let y = 0;
  let z = 0;
  let w = 0;
  for (let j = 0; j <= p; j++) {
    const idx = span - p + j;
    const weight = curve.weights[idx]! * N[j]!;
    const point = curve.controlPoints[idx]!;
    x += point[0] * weight;
    y += point[1] * weight;
    z += point[2] * weight;
    w += weight;
  }
  if (Math.abs(w) <= EPS) throw new Error('NURBS curve evaluation has zero denominator');
  return [x / w, y / w, z / w];
}

function binomial(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let out = 1;
  for (let i = 1; i <= k; i++) out = (out * (n - k + i)) / i;
  return out;
}

type HomPoint = number[];

function evalHomogeneousCurve(net: HomPoint[], knots: readonly number[], degree: number, u: number): HomPoint {
  const n = net.length - 1;
  const span = findKnotSpan(n, degree, u, knots);
  const N = basisFunctions(span, u, degree, knots);
  const out = new Array<number>(net[0]!.length).fill(0);
  for (let j = 0; j <= degree; j++) {
    const p = net[span - degree + j]!;
    const b = N[j]!;
    for (let c = 0; c < out.length; c++) out[c]! += p[c]! * b;
  }
  return out;
}

function derivativeHomogeneousCurve(
  net: HomPoint[],
  knots: readonly number[],
  degree: number,
): { net: HomPoint[]; knots: number[]; degree: number } | null {
  if (degree < 1 || net.length < 2) return null;
  const out: HomPoint[] = [];
  for (let i = 0; i < net.length - 1; i++) {
    const denom = knots[i + degree + 1]! - knots[i + 1]!;
    const factor = Math.abs(denom) > 1e-15 ? degree / denom : 0;
    out.push(net[i + 1]!.map((v, c) => factor * (v - net[i]![c]!)));
  }
  return { net: out, knots: [...knots.slice(1, -1)], degree: degree - 1 };
}

/**
 * Exact derivatives of a rational B-spline curve at u, up to `order`.
 * Homogeneous B-spline derivatives are generated with the exact derivative
 * control net Q_i = p/(U_{i+p+1}-U_{i+1}) (P_{i+1}-P_i) and its trimmed knot
 * vector; the rational quotient recursion then converts them. This handles
 * clamped endpoints and C0 joins without division-by-zero limit tricks.
 */
export function evalCurveDerivatives(curve: NurbsCurve, uRaw: number, order: number): Vec3[] {
  validateCurve(curve);
  const [lo, hi] = curveDomain(curve);
  const u = Math.min(hi, Math.max(lo, uRaw));
  const nDers = Math.max(0, order);
  const hom = homogeneous(curve);
  const A: Vec3[] = Array.from({ length: nDers + 1 }, () => [0, 0, 0]);
  const W = new Array<number>(nDers + 1).fill(0);
  let current: { net: HomPoint[]; knots: number[]; degree: number } = {
    net: hom,
    knots: [...curve.knots],
    degree: curve.degree,
  };
  for (let k = 0; k <= nDers; k++) {
    const val = evalHomogeneousCurve(current.net, current.knots, current.degree, u);
    A[k] = [val[0]!, val[1]!, val[2]!];
    W[k] = val[3]!;
    const next = derivativeHomogeneousCurve(current.net, current.knots, current.degree);
    if (!next) break;
    current = next;
  }
  if (Math.abs(W[0]!) <= EPS) throw new Error('NURBS curve evaluation has zero denominator');
  const C: Vec3[] = Array.from({ length: nDers + 1 }, () => [0, 0, 0]);
  C[0] = [A[0]![0] / W[0]!, A[0]![1] / W[0]!, A[0]![2] / W[0]!];
  for (let k = 1; k <= nDers; k++) {
    let acc: Vec3 = [A[k]![0], A[k]![1], A[k]![2]];
    for (let i = 1; i <= k; i++) {
      const coeff = binomial(k, i) * W[i]!;
      const prev = C[k - i]!;
      acc = [acc[0] - coeff * prev[0], acc[1] - coeff * prev[1], acc[2] - coeff * prev[2]];
    }
    C[k] = [acc[0] / W[0]!, acc[1] / W[0]!, acc[2] / W[0]!];
  }
  return C;
}

/** Unit tangent at u; returns the zero vector for a degenerate derivative. */
export function evalcCurveUnitTangent(curve: NurbsCurve, u: number): Vec3 {
  const d = evalCurveDerivatives(curve, u, 1)[1]!;
  const l = Math.hypot(d[0], d[1], d[2]);
  return l > EPS ? [d[0] / l, d[1] / l, d[2] / l] : [0, 0, 0];
}

/** Build a clamped knot vector for interpolation through params, degree p. */
export function interpolationKnots(params: readonly number[], p: number): number[] {
  const n = params.length - 1;
  if (p < 1 || p > n) throw new Error('interpolationKnots: invalid degree');
  const m = n + p + 1;
  const U = new Array<number>(m + 1).fill(0);
  for (let i = 0; i <= p; i++) U[i] = params[0]!;
  for (let i = m - p; i <= m; i++) U[i] = params[n]!;
  for (let j = 1; j <= n - p; j++) {
    let sum = 0;
    for (let i = j; i <= j + p - 1; i++) sum += params[i]!;
    U[j + p] = sum / p;
  }
  return U;
}

export function interpolationMatrix(params: readonly number[], p: number, knots: readonly number[]): number[][] {
  const n = params.length - 1;
  const A: number[][] = Array.from({ length: params.length }, () => new Array<number>(params.length).fill(0));
  for (let row = 0; row < params.length; row++) {
    const u = params[row]!;
    const span = findKnotSpan(n, p, u, knots);
    const N = basisFunctions(span, u, p, knots);
    for (let j = 0; j <= p; j++) A[row]![span - p + j] = N[j]!;
  }
  return A;
}

/**
 * Global interpolation through points (chord-length parameterization).
 * Degree is clamped to points.length - 1.
 */
export function interpolateCurve(points: Vec3[], degree = 3): NurbsCurve {
  if (points.length < 2) throw new Error('interpolateCurve: at least two points are required');
  if (!points.every(isVec3)) throw new Error('interpolateCurve: points must be finite [x,y,z] triples');
  for (let i = 1; i < points.length; i++) {
    const d = sub(points[i]!, points[i - 1]!);
    if (Math.hypot(d[0], d[1], d[2]) <= EPS) {
      throw new Error('interpolateCurve: consecutive points must not coincide (use a distinct closing point)');
    }
  }
  const p = Math.max(1, Math.min(Math.floor(degree), points.length - 1));
  const params = chordLengthParams(points);
  const knots = interpolationKnots(params, p);
  const A = interpolationMatrix(params, p, knots);
  const RHS: number[][] = points.map((q) => [q[0], q[1], q[2]]);
  const solved = solveLinearSystem(A, RHS);
  const controlPoints: Vec3[] = points.map((_, i) => [solved[i]![0]!, solved[i]![1]!, solved[i]![2]!]);
  const curve: NurbsCurve = {
    degree: p,
    knots,
    controlPoints,
    weights: new Array<number>(points.length).fill(1),
  };
  validateCurve(curve);
  return curve;
}

/** Insert one knot into a homogeneous curve by Boehm's algorithm (A5.1). */
function insertHomogeneousOnce(
  H: number[][],
  p: number,
  U: readonly number[],
  u: number,
  maxMultiplicity = p,
): { H: number[][]; U: number[] } {
  const n = H.length - 1;
  const m = n + p + 1;
  if (u < U[p]! - 1e-12 || u > U[n + 1]! + 1e-12) {
    throw new Error('insertKnot: parameter is outside the curve domain');
  }
  const s = knotMultiplicity(U, u);
  if (u <= U[p]! + 1e-12 || u >= U[n + 1]! - 1e-12) {
    throw new Error('insertKnot: cannot insert a knot at a clamped domain endpoint');
  }
  if (s >= maxMultiplicity) {
    throw new Error(`insertKnot: knot multiplicity would exceed degree ${p}`);
  }
  const k = findKnotSpan(n, p, u, U);
  const Q: number[][] = Array.from({ length: n + 2 }, () => new Array<number>(H[0]!.length).fill(0));
  for (let i = 0; i <= k - p; i++) Q[i] = [...H[i]!];
  for (let i = k - s + 1; i <= n + 1; i++) Q[i] = [...H[i - 1]!];
  for (let i = k - p + 1; i <= k - s; i++) {
    const denom = U[i + p]! - U[i]!;
    const alpha = Math.abs(denom) <= EPS ? 0 : (u - U[i]!) / denom;
    const a = H[i]!;
    const b = H[i - 1]!;
    Q[i] = a.map((v, idx) => alpha * v + (1 - alpha) * b[idx]!);
  }
  const newU: number[] = [];
  for (let i = 0; i <= k; i++) newU.push(U[i]!);
  newU.push(u);
  for (let i = k + 1; i <= m; i++) newU.push(U[i]!);
  return { H: Q, U: newU };
}

/**
 * Exact Boehm knot insertion for rational curves. Geometry is invariant;
 * only the representation gains one control point per inserted knot.
 */
export function insertCurveKnot(curve: NurbsCurve, u: number, times = 1): NurbsCurve {
  validateCurve(curve);
  if (!Number.isInteger(times) || times < 1) throw new Error('insertCurveKnot: times must be an integer >= 1');
  const p = curve.degree;
  let H = homogeneous(curve);
  let U = [...curve.knots];
  for (let t = 0; t < times; t++) {
    const r = insertHomogeneousOnce(H, p, U, u);
    H = r.H;
    U = r.U;
  }
  const controlPoints: Vec3[] = H.map((h) => [h[0]! / h[3]!, h[1]! / h[3]!, h[2]! / h[3]!]);
  const weights = H.map((h) => h[3]!);
  const out: NurbsCurve = { degree: p, knots: U, controlPoints, weights };
  validateCurve(out);
  return out;
}

/** Evaluate the curve roughly at equal arc-length increments. */
export function resampleCurve(curve: NurbsCurve, count: number, dense = 320): Vec3[] {
  validateCurve(curve);
  if (!Number.isInteger(count) || count < 2) throw new Error('resampleCurve: count must be >= 2');
  const [lo, hi] = curveDomain(curve);
  const N = Math.max(64, dense);
  const us: number[] = [];
  const pts: Vec3[] = [];
  const s: number[] = [0];
  for (let i = 0; i <= N; i++) {
    const u = lo + ((hi - lo) * i) / N;
    const q = evalCurve(curve, u);
    us.push(u);
    pts.push(q);
    if (i > 0) {
      const a = pts[i - 1]!;
      const b = q;
      s.push(s[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
    }
  }
  const total = s[s.length - 1]!;
  if (total <= EPS) throw new Error('resampleCurve: zero-length curve');
  const out: Vec3[] = [];
  let seg = 0;
  for (let k = 0; k < count; k++) {
    const target = (total * k) / (count - 1);
    while (seg < N - 1 && s[seg + 1]! < target) seg++;
    const s0 = s[seg]!;
    const s1 = s[seg + 1]!;
    const frac = s1 - s0 <= EPS ? 0 : (target - s0) / (s1 - s0);
    const u = us[seg]! + (us[seg + 1]! - us[seg]!) * frac;
    out.push(evalCurve(curve, Math.min(hi, Math.max(lo, u))));
  }
  return out;
}

/** Sample points at equal parameter increments. */
export function sampleCurve(curve: NurbsCurve, count: number): Vec3[] {
  const [lo, hi] = curveDomain(curve);
  const out: Vec3[] = [];
  for (let i = 0; i < count; i++) {
    out.push(evalCurve(curve, lo + ((hi - lo) * i) / Math.max(1, count - 1)));
  }
  return out;
}

export function curveArcLength(curve: NurbsCurve, samples = 512): number {
  const [lo, hi] = curveDomain(curve);
  let prev = evalCurve(curve, lo);
  let total = 0;
  for (let i = 1; i <= samples; i++) {
    const q = evalCurve(curve, lo + ((hi - lo) * i) / samples);
    total += Math.hypot(q[0] - prev[0], q[1] - prev[1], q[2] - prev[2]);
    prev = q;
  }
  return total;
}


/** Sample at equal arc-length increments and return both points and exact tangents. */
export function sampleCurveArcLength(
  curve: NurbsCurve,
  count: number,
): { points: Vec3[]; tangents: Vec3[]; params: number[] } {
  validateCurve(curve);
  if (!Number.isInteger(count) || count < 2) throw new Error('sampleCurveArcLength: count must be >= 2');
  const [lo, hi] = curveDomain(curve);
  const N = 512;
  const params: number[] = [];
  const cumulative: number[] = [0];
  for (let i = 0; i <= N; i++) params.push(lo + ((hi - lo) * i) / N);
  let prev = evalCurve(curve, params[0]!);
  for (let i = 1; i <= N; i++) {
    const q = evalCurve(curve, params[i]!);
    cumulative.push(cumulative[i - 1]! + Math.hypot(q[0] - prev[0], q[1] - prev[1], q[2] - prev[2]));
    prev = q;
  }
  const total = cumulative[cumulative.length - 1]!;
  if (total <= EPS) throw new Error('sampleCurveArcLength: zero-length curve');
  const outParams: number[] = [];
  const points: Vec3[] = [];
  const tangents: Vec3[] = [];
  let seg = 0;
  for (let k = 0; k < count; k++) {
    const target = (total * k) / (count - 1);
    while (seg < N - 1 && cumulative[seg + 1]! < target) seg++;
    const s0 = cumulative[seg]!;
    const s1 = cumulative[seg + 1]!;
    const frac = s1 - s0 <= EPS ? 0 : (target - s0) / (s1 - s0);
    const u = params[seg]! + (params[seg + 1]! - params[seg]!) * frac;
    const clamped = Math.min(hi, Math.max(lo, u));
    outParams.push(clamped);
    points.push(evalCurve(curve, clamped));
    const d = evalCurveDerivatives(curve, clamped, 1)[1]!;
    const dl = Math.hypot(d[0], d[1], d[2]);
    tangents.push(dl > EPS ? [d[0] / dl, d[1] / dl, d[2] / dl] : [0, 0, 0]);
  }
  return { points, tangents, params: outParams };
}

/** Convenience: point at normalized curve parameter t in [0,1]. */
export function curvePointAt(curve: NurbsCurve, t: number): Vec3 {
  const [lo, hi] = curveDomain(curve);
  return evalCurve(curve, lo + (hi - lo) * Math.max(0, Math.min(1, t)));
}

/** Curve degree-elevation by one, preserving geometry with Bézier decomposition. */
export function elevateCurveDegree(curve: NurbsCurve, targetDegree = curve.degree + 1): NurbsCurve {
  validateCurve(curve);
  if (targetDegree <= curve.degree) return cloneCurve(curve);
  if (targetDegree > 11) throw new Error('elevateCurveDegree: Rhino-style degrees above 11 are not supported');
  // Insert knots to get Bézier segments, elevate each segment, then rebuild a
  // single clamped spline with C0 knot multiplicities at the segment joins.
  // This is intentionally conservative: it is exact but not a minimal-knot
  // representation. The geometry, including weights, is preserved.
  let work = cloneCurve(curve);
  const p = work.degree;
  const internal = [...new Set(work.knots.slice(p + 1, work.controlPoints.length))].filter(
    (k) => k > work.knots[p]! + 1e-12 && k < work.knots[work.controlPoints.length]! - 1e-12,
  );
  for (const k of internal) {
    const mult = knotMultiplicity(work.knots, k);
    if (mult < p) work = insertCurveKnot(work, k, p - mult);
  }
  const segments = (work.controlPoints.length - 1) / p;
  const H = homogeneous(work);
  const segs: number[][][] = [];
  for (let s = 0; s < segments; s++) {
    segs.push(H.slice(s * p, s * p + p + 1));
  }
  const elevated: number[][][] = segs.map((seg) => {
    const out: number[][] = [];
    for (let i = 0; i <= p + 1; i++) {
      const a = i <= p ? seg[i]! : seg[p]!;
      const b = i > 0 ? seg[i - 1]! : seg[0]!;
      const alpha = i / (p + 1);
      out.push(a.map((v, idx) => alpha * b[idx]! + (1 - alpha) * v));
    }
    return out;
  });
  // If target is exactly p+1 (the common case), concatenate the segments.
  // Further elevations are applied segmentwise with the same worker.
  let degree = p + 1;
  let result = elevated;
  while (degree < targetDegree) {
    result = result.map((seg) => {
      const q = seg[0]!.length - 1;
      const out: number[][] = [];
      for (let i = 0; i <= q + 1; i++) {
        const a = i <= q ? seg[i]! : seg[q]!;
        const b = i > 0 ? seg[i - 1]! : seg[0]!;
        const alpha = i / (q + 1);
        out.push(a.map((v, idx) => alpha * b[idx]! + (1 - alpha) * v));
      }
      return out;
    });
    degree++;
  }
  const Hnew: number[][] = [];
  const Unew: number[] = [];
  const P = degree;
  for (let i = 0; i <= P; i++) Unew.push(0);
  result.forEach((seg, si) => {
    const s = seg[0]!;
    const only = seg.slice();
    if (si > 0) {
      // Remove the first elevated control point: it's the shared joint.
      only.shift();
    }
    Hnew.push(...only);
    if (si < result.length - 1) {
      // C0 joint: insert P copies of the joint knot in the new knot vector.
      // This makes this function usable for exact tests and conversion, but
      // the knot vector is not minimal. Callers should prefer `insertCurveKnot`
      // unless they explicitly need a higher degree.
      Unew.push(si + 1);
      for (let k = 1; k < P; k++) Unew.push(si + 1);
    }
  });
  for (let k = 0; k <= P; k++) Unew.push(result.length);
  // The control points at the shared joints are not duplicated in the result
  // calculation above because the segment was sliced. This construction is
  // retained only if the number of control points agrees with the knot count.
  if (Hnew.length + P + 1 !== Unew.length) {
    throw new Error('elevateCurveDegree: internal representation error');
  }
  const controlPoints: Vec3[] = Hnew.map((h) => [h[0]! / h[3]!, h[1]! / h[3]!, h[2]! / h[3]!]);
  const weights = Hnew.map((h) => h[3]!);
  void degree;
  void internal;
  const out: NurbsCurve = { degree: P, knots: Unew.slice(0, Hnew.length + P + 1), controlPoints, weights };
  validateCurve(out);
  return out;
}

// Re-exported for users who want to inspect where a curve has C^0/C^1 joins.
export { knotMultiplicity };

/** Useful invariant for tests and inspectors: C^0/C^1/... continuity at internal knots. */
export function curveContinuity(curve: NurbsCurve): { min: number; internal: Array<{ value: number; multiplicity: number; continuity: number }> } {
  const p = curve.degree;
  const [lo, hi] = curveDomain(curve);
  const internal: Array<{ value: number; multiplicity: number; continuity: number }> = [];
  for (let i = p + 1; i < curve.controlPoints.length; i++) {
    const k = curve.knots[i]!;
    if (k <= lo + 1e-12 || k >= hi - 1e-12) continue;
    if (internal.some((row) => Math.abs(row.value - k) <= 1e-12)) continue;
    const mult = knotMultiplicity(curve.knots, k);
    internal.push({ value: k, multiplicity: mult, continuity: p - mult });
  }
  return { min: internal.length ? Math.min(...internal.map((x) => x.continuity)) : p, internal };
}
