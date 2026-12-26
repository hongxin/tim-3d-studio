/**
 * Rational tensor-product B-spline surfaces.
 *
 * Conventions:
 *   - controlPoints[i][j] is the (U=i, V=j) control point; model space is Z-up.
 *   - knotsU has length (nu + degreeU + 1); knotsV likewise.
 *   - weights are always stored explicitly and are strictly positive.
 *
 * The evaluation code uses homogeneous derivatives followed by the rational
 * quotient identities, which yields the exact first and second partial
 * derivatives needed for normals and Gaussian/mean curvature.
 */

import {
  basisFunctions,
  findKnotSpan,
  knotMultiplicity,
  spanSamples,
} from './basis.js';
import { evalCurve, insertCurveKnot, validateCurve, type NurbsCurve } from './curve.js';
import {
  cross,
  dot,
  EPS,
  isFiniteNumber,
  isVec3,
  len,
  normalize,
  sub,
  type Vec3,
} from '../math.js';
import type { NurbsSurface, SurfaceQuality } from '../../shared/nurbs-types.js';

export type { NurbsSurface, SurfaceQuality } from '../../shared/nurbs-types.js';

export interface SurfaceEval {
  point: Vec3;
  su: Vec3;
  sv: Vec3;
  suu: Vec3;
  suv: Vec3;
  svv: Vec3;
  normal: Vec3;
  gaussian: number | null;
  mean: number | null;
  degenerate: boolean;
}

export interface SurfaceMesh {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
  gaussian: Float32Array;
  mean: Float32Array;
  /** Number of sampled grid rows along U. */
  uCount: number;
  /** Number of sampled grid columns along V. */
  vCount: number;
}

export interface SurfaceTessOptions {
  /** Subdivisions per nonzero knot span in U. */
  uPerSpan?: number;
  /** Subdivisions per nonzero knot span in V. */
  vPerSpan?: number;
  /** Hard ceiling on sampled rows/columns to keep browser payloads bounded. */
  maxSamples?: number;
}

export function validateSurface(surface: NurbsSurface): void {
  const { degreeU, degreeV } = surface;
  if (!Number.isInteger(degreeU) || degreeU < 1 || !Number.isInteger(degreeV) || degreeV < 1) {
    throw new Error('NURBS surface degrees must be integers >= 1');
  }
  const nu = surface.controlPoints.length;
  if (nu < degreeU + 1) throw new Error('NURBS surface has too few control rows in U');
  if (nu === 0) throw new Error('NURBS surface is empty');
  const nv = surface.controlPoints[0]!.length;
  if (nv < degreeV + 1 || surface.controlPoints.some((row) => row.length !== nv)) {
    throw new Error('NURBS surface control net must be rectangular and support degreeV');
  }
  if (!surface.controlPoints.every((row) => row.every(isVec3))) {
    throw new Error('NURBS surface control points must be finite [x,y,z] triples');
  }
  if (surface.knotsU.length !== nu + degreeU + 1) {
    throw new Error('NURBS surface U knot count must equal nu + degreeU + 1');
  }
  if (surface.knotsV.length !== nv + degreeV + 1) {
    throw new Error('NURBS surface V knot count must equal nv + degreeV + 1');
  }
  for (const [name, knots] of [['U', surface.knotsU], ['V', surface.knotsV]] as const) {
    for (let i = 0; i < knots.length; i++) {
      if (!isFiniteNumber(knots[i])) throw new Error(`NURBS surface ${name} knots must be finite`);
      if (i > 0 && knots[i]! < knots[i - 1]!) throw new Error(`NURBS surface ${name} knots must be non-decreasing`);
    }
  }
  if (!(surface.knotsU[degreeU]! < surface.knotsU[nu]!)) throw new Error('NURBS surface U domain is empty');
  if (!(surface.knotsV[degreeV]! < surface.knotsV[nv]!)) throw new Error('NURBS surface V domain is empty');
  if (surface.weights.length !== nu || surface.weights.some((row) => row.length !== nv)) {
    throw new Error('NURBS surface weight net must match the control net');
  }
  if (!surface.weights.every((row) => row.every((w) => isFiniteNumber(w) && w > 0))) {
    throw new Error('NURBS surface weights must be finite and strictly positive');
  }
}

export function surfaceDomainU(surface: NurbsSurface): [number, number] {
  return [surface.knotsU[surface.degreeU]!, surface.knotsU[surface.controlPoints.length]!];
}
export function surfaceDomainV(surface: NurbsSurface): [number, number] {
  const nv = surface.controlPoints[0]!.length;
  return [surface.knotsV[surface.degreeV]!, surface.knotsV[nv]!];
}

export function cloneSurface(surface: NurbsSurface): NurbsSurface {
  return {
    degreeU: surface.degreeU,
    degreeV: surface.degreeV,
    knotsU: [...surface.knotsU],
    knotsV: [...surface.knotsV],
    controlPoints: surface.controlPoints.map((row) => row.map((p) => [p[0], p[1], p[2]] as Vec3)),
    weights: surface.weights.map((row) => [...row]),
  };
}

function safeVec(v: Vec3): Vec3 {
  return [isFiniteNumber(v[0]) ? v[0] : 0, isFiniteNumber(v[1]) ? v[1] : 0, isFiniteNumber(v[2]) ? v[2] : 0];
}

type HomPoint = number[];
interface HomNet {
  net: HomPoint[][];
  knotsU: number[];
  knotsV: number[];
  degreeU: number;
  degreeV: number;
}

function toHomogeneousNet(surface: NurbsSurface): HomNet {
  return {
    net: surface.controlPoints.map((row, i) =>
      row.map((pt, j) => {
        const w = surface.weights[i]![j]!;
        return [pt[0] * w, pt[1] * w, pt[2] * w, w] as HomPoint;
      }),
    ),
    knotsU: [...surface.knotsU],
    knotsV: [...surface.knotsV],
    degreeU: surface.degreeU,
    degreeV: surface.degreeV,
  };
}

/** Exact derivative control net and trimmed knot vector for a homogeneous surface. */
function derivativeHomNet(net: HomNet, direction: 'u' | 'v'): HomNet | null {
  const nu = net.net.length;
  const nv = net.net[0]!.length;
  if (direction === 'u') {
    const p = net.degreeU;
    if (p < 1 || nu < 2) return null;
    const out: HomPoint[][] = Array.from({ length: nu - 1 }, () =>
      Array.from({ length: nv }, () => [0, 0, 0, 0] as HomPoint),
    );
    for (let i = 0; i < nu - 1; i++) {
      const denom = net.knotsU[i + p + 1]! - net.knotsU[i + 1]!;
      const factor = Math.abs(denom) > 1e-15 ? p / denom : 0;
      for (let j = 0; j < nv; j++) {
        const a = net.net[i + 1]![j]!;
        const b = net.net[i]![j]!;
        out[i]![j] = [factor * (a[0]! - b[0]!), factor * (a[1]! - b[1]!), factor * (a[2]! - b[2]!), factor * (a[3]! - b[3]!)];
      }
    }
    return {
      net: out,
      knotsU: net.knotsU.slice(1, -1),
      knotsV: net.knotsV,
      degreeU: p - 1,
      degreeV: net.degreeV,
    };
  }
  const q = net.degreeV;
  if (q < 1 || nv < 2) return null;
  const out: HomPoint[][] = Array.from({ length: nu }, () =>
    Array.from({ length: nv - 1 }, () => [0, 0, 0, 0] as HomPoint),
  );
  for (let j = 0; j < nv - 1; j++) {
    const denom = net.knotsV[j + q + 1]! - net.knotsV[j + 1]!;
    const factor = Math.abs(denom) > 1e-15 ? q / denom : 0;
    for (let i = 0; i < nu; i++) {
      const a = net.net[i]![j + 1]!;
      const b = net.net[i]![j]!;
      out[i]![j] = [factor * (a[0]! - b[0]!), factor * (a[1]! - b[1]!), factor * (a[2]! - b[2]!), factor * (a[3]! - b[3]!)];
    }
  }
  return {
    net: out,
    knotsU: net.knotsU,
    knotsV: net.knotsV.slice(1, -1),
    degreeU: net.degreeU,
    degreeV: q - 1,
  };
}

function evalHomNet(net: HomNet, uRaw: number, vRaw: number): HomPoint {
  const nu = net.net.length;
  const nv = net.net[0]!.length;
  const p = net.degreeU;
  const q = net.degreeV;
  const uLo = net.knotsU[p]!;
  const uHi = net.knotsU[nu]!;
  const vLo = net.knotsV[q]!;
  const vHi = net.knotsV[nv]!;
  const u = Math.min(uHi, Math.max(uLo, uRaw));
  const v = Math.min(vHi, Math.max(vLo, vRaw));
  const spanU = findKnotSpan(nu - 1, p, u, net.knotsU);
  const spanV = findKnotSpan(nv - 1, q, v, net.knotsV);
  const bu = basisFunctions(spanU, u, p, net.knotsU);
  const bv = basisFunctions(spanV, v, q, net.knotsV);
  const out: HomPoint = [0, 0, 0, 0];
  for (let iu = 0; iu <= p; iu++) {
    const i = spanU - p + iu;
    for (let iv = 0; iv <= q; iv++) {
      const j = spanV - q + iv;
      const w = bu[iu]! * bv[iv]!;
      const hp = net.net[i]![j]!;
      out[0]! += hp[0]! * w;
      out[1]! += hp[1]! * w;
      out[2]! += hp[2]! * w;
      out[3]! += hp[3]! * w;
    }
  }
  return out;
}

export interface SurfaceEvaluator {
  eval(u: number, v: number): SurfaceEval;
}

/**
 * Build a reusable evaluator for one NURBS surface. All exact derivative
 * control nets are precomputed once, so scanning a tessellation or curvature
 * grid stays O(number of samples) instead of rebuilding nets per point.
 */
export function createSurfaceEvaluator(surface: NurbsSurface, validate = true): SurfaceEvaluator {
  if (validate) validateSurface(surface);
  const base = toHomogeneousNet(surface);
  const du = derivativeHomNet(base, 'u');
  const dv = derivativeHomNet(base, 'v');
  const duu = du ? derivativeHomNet(du, 'u') : null;
  const dvv = dv ? derivativeHomNet(dv, 'v') : null;
  const duv = du ? derivativeHomNet(du, 'v') : null;
  const zero: HomPoint = [0, 0, 0, 0];
  return {
    eval(uRaw: number, vRaw: number): SurfaceEval {
      const [uLo, uHi] = surfaceDomainU(surface);
      const [vLo, vHi] = surfaceDomainV(surface);
      const u = Math.min(uHi, Math.max(uLo, uRaw));
      const v = Math.min(vHi, Math.max(vLo, vRaw));
      const h0 = evalHomNet(base, u, v);
      const hu = du ? evalHomNet(du, u, v) : zero;
      const hv = dv ? evalHomNet(dv, u, v) : zero;
      const huu = duu ? evalHomNet(duu, u, v) : zero;
      const hvv = dvv ? evalHomNet(dvv, u, v) : zero;
      const huv = duv ? evalHomNet(duv, u, v) : zero;
      const w0 = h0[3]!;
      if (Math.abs(w0) <= EPS) throw new Error('NURBS surface evaluation has zero denominator');
      const point: Vec3 = safeVec([h0[0]! / w0, h0[1]! / w0, h0[2]! / w0]);
      const su: Vec3 = safeVec([
        (hu[0]! - hu[3]! * point[0]) / w0,
        (hu[1]! - hu[3]! * point[1]) / w0,
        (hu[2]! - hu[3]! * point[2]) / w0,
      ]);
      const sv: Vec3 = safeVec([
        (hv[0]! - hv[3]! * point[0]) / w0,
        (hv[1]! - hv[3]! * point[1]) / w0,
        (hv[2]! - hv[3]! * point[2]) / w0,
      ]);
      const suu: Vec3 = safeVec([
        (huu[0]! - huu[3]! * point[0] - 2 * hu[3]! * su[0]) / w0,
        (huu[1]! - huu[3]! * point[1] - 2 * hu[3]! * su[1]) / w0,
        (huu[2]! - huu[3]! * point[2] - 2 * hu[3]! * su[2]) / w0,
      ]);
      const svv: Vec3 = safeVec([
        (hvv[0]! - hvv[3]! * point[0] - 2 * hv[3]! * sv[0]) / w0,
        (hvv[1]! - hvv[3]! * point[1] - 2 * hv[3]! * sv[1]) / w0,
        (hvv[2]! - hvv[3]! * point[2] - 2 * hv[3]! * sv[2]) / w0,
      ]);
      const suv: Vec3 = safeVec([
        (huv[0]! - huv[3]! * point[0] - hu[3]! * sv[0] - hv[3]! * su[0]) / w0,
        (huv[1]! - huv[3]! * point[1] - hu[3]! * sv[1] - hv[3]! * su[1]) / w0,
        (huv[2]! - huv[3]! * point[2] - hu[3]! * sv[2] - hv[3]! * su[2]) / w0,
      ]);
      const rawNormal = cross(su, sv);
      const nLen = len(rawNormal);
      const degenerate = nLen <= 1e-12;
      const normal: Vec3 = degenerate ? [0, 0, 1] : [rawNormal[0] / nLen, rawNormal[1] / nLen, rawNormal[2] / nLen];
      const E = dot(su, su);
      const F = dot(su, sv);
      const G = dot(sv, sv);
      const L = dot(suu, normal);
      const M = dot(suv, normal);
      const N = dot(svv, normal);
      const denom = E * G - F * F;
      let gaussian: number | null = null;
      let mean: number | null = null;
      if (Math.abs(denom) > 1e-20) {
        gaussian = (L * N - M * M) / denom;
        mean = (E * N - 2 * F * M + G * L) / (2 * denom);
        if (!Number.isFinite(gaussian)) gaussian = null;
        if (!Number.isFinite(mean)) mean = null;
      }
      return { point, su, sv, suu, suv, svv, normal, gaussian, mean, degenerate };
    },
  };
}

/**
 * Full geometric evaluation at (u, v): position, first/second partials,
 * normal, Gaussian and mean curvature.
 */
export function evalSurface(surface: NurbsSurface, uRaw: number, vRaw: number): SurfaceEval {
  return createSurfaceEvaluator(surface).eval(uRaw, vRaw);
}

export function surfacePoint(surface: NurbsSurface, u: number, v: number): Vec3 {
  return evalSurface(surface, u, v).point;
}

/** Exact Boehm knot insertion in either U or V. Geometry is invariant. */
export function insertSurfaceKnot(
  surface: NurbsSurface,
  direction: 'u' | 'v',
  value: number,
  times = 1,
): NurbsSurface {
  validateSurface(surface);
  const pU = surface.degreeU;
  const pV = surface.degreeV;
  const nu = surface.controlPoints.length;
  const nv = surface.controlPoints[0]!.length;
  if (direction === 'u') {
    const columns: NurbsCurve[] = [];
    for (let j = 0; j < nv; j++) {
      columns.push(
        insertCurveKnot(
          {
            degree: pU,
            knots: [...surface.knotsU],
            controlPoints: surface.controlPoints.map((row) => row[j]!),
            weights: surface.weights.map((row) => row[j]!),
          },
          value,
          times,
        ),
      );
    }
    const newNu = columns[0]!.controlPoints.length;
    const controlPoints: Vec3[][] = Array.from({ length: newNu }, (_, i) =>
      Array.from({ length: nv }, (_, j) => columns[j]!.controlPoints[i]!),
    );
    const weights: number[][] = Array.from({ length: newNu }, (_, i) =>
      Array.from({ length: nv }, (_, j) => columns[j]!.weights[i]!),
    );
    const out: NurbsSurface = {
      degreeU: pU,
      degreeV: pV,
      knotsU: [...columns[0]!.knots],
      knotsV: [...surface.knotsV],
      controlPoints,
      weights,
    };
    validateSurface(out);
    return out;
  }
  const rows: NurbsCurve[] = [];
  for (let i = 0; i < nu; i++) {
    rows.push(
      insertCurveKnot(
        {
          degree: pV,
          knots: [...surface.knotsV],
          controlPoints: [...surface.controlPoints[i]!],
          weights: [...surface.weights[i]!],
        },
        value,
        times,
      ),
    );
  }
  const newNv = rows[0]!.controlPoints.length;
  const controlPoints: Vec3[][] = Array.from({ length: nu }, (_, i) => rows[i]!.controlPoints);
  const weights: number[][] = Array.from({ length: nu }, (_, i) => rows[i]!.weights);
  const out: NurbsSurface = {
    degreeU: pU,
    degreeV: pV,
    knotsU: [...surface.knotsU],
    knotsV: [...rows[0]!.knots],
    controlPoints: controlPoints.map((row) => row.map((q) => q)),
    weights,
  };
  void newNv;
  validateSurface(out);
  return out;
}

function clampCount(n: number, max: number): number {
  return Math.max(2, Math.min(max, Math.floor(n)));
}

/**
 * Tessellate to a smooth quad grid, triangulated for WebGL/glTF.
 * Normals are analytic; degenerate pole normals fall back to averaged faces.
 * Missing curvature at degenerate points is stored as 0 and excluded from stats.
 */
export function tessellateSurface(surface: NurbsSurface, options: SurfaceTessOptions = {}): SurfaceMesh {
  validateSurface(surface);
  const maxSamples = Math.max(8, Math.min(512, options.maxSamples ?? 200));
  const uPerSpan = Math.max(1, Math.min(64, Math.floor(options.uPerSpan ?? 8)));
  const vPerSpan = Math.max(1, Math.min(64, Math.floor(options.vPerSpan ?? 8)));
  const uParams = spanSamples(surface.knotsU, surface.degreeU, surface.controlPoints.length, uPerSpan);
  const vParams = spanSamples(
    surface.knotsV,
    surface.degreeV,
    surface.controlPoints[0]!.length,
    vPerSpan,
  );
  const uCount = clampCount(uParams.length, maxSamples);
  const vCount = clampCount(vParams.length, maxSamples);
  // If clamping reduced the sample count, resample uniformly over the domain
  // so large payload requests degrade gracefully instead of silently cropping.
  const makeParams = (params: number[], count: number, lo: number, hi: number): number[] => {
    if (params.length <= count) return params;
    const out: number[] = [];
    for (let i = 0; i < count; i++) out.push(lo + ((hi - lo) * i) / (count - 1));
    return out;
  };
  const [uLo, uHi] = surfaceDomainU(surface);
  const [vLo, vHi] = surfaceDomainV(surface);
  const us = makeParams(uParams, uCount, uLo, uHi);
  const vs = makeParams(vParams, vCount, vLo, vHi);
  const nU = us.length;
  const nV = vs.length;
  const evaluator = createSurfaceEvaluator(surface, false);
  const positions = new Float32Array(nU * nV * 3);
  const normals = new Float32Array(nU * nV * 3);
  const gaussian = new Float32Array(nU * nV);
  const mean = new Float32Array(nU * nV);
  const normalValid = new Uint8Array(nU * nV);
  for (let i = 0; i < nU; i++) {
    for (let j = 0; j < nV; j++) {
      const idx = i * nV + j;
      const e = evaluator.eval(us[i]!, vs[j]!);
      positions[idx * 3] = e.point[0];
      positions[idx * 3 + 1] = e.point[1];
      positions[idx * 3 + 2] = e.point[2];
      normals[idx * 3] = e.normal[0];
      normals[idx * 3 + 1] = e.normal[1];
      normals[idx * 3 + 2] = e.normal[2];
      if (!e.degenerate) normalValid[idx] = 1;
      gaussian[idx] = e.gaussian ?? 0;
      mean[idx] = e.mean ?? 0;
    }
  }
  const indexArray: number[] = [];
  for (let i = 0; i < nU - 1; i++) {
    for (let j = 0; j < nV - 1; j++) {
      const a = i * nV + j;
      const b = (i + 1) * nV + j;
      const c = (i + 1) * nV + j + 1;
      const d = i * nV + j + 1;
      if (triArea(positions, a, b, c) > 1e-24) indexArray.push(a, b, c);
      if (triArea(positions, a, c, d) > 1e-24) indexArray.push(a, c, d);
    }
  }
  // Fill degenerate normals from adjacent faces (poles of revolved surfaces).
  if (normalValid.some((x) => x === 0)) {
    const sums = new Float32Array(nU * nV * 3);
    for (let t = 0; t < indexArray.length; t += 3) {
      const a = indexArray[t]!;
      const b = indexArray[t + 1]!;
      const c = indexArray[t + 2]!;
      const pa = vecAt(positions, a);
      const pb = vecAt(positions, b);
      const pc = vecAt(positions, c);
      const fn = cross(sub(pb, pa), sub(pc, pa));
      for (const v of [a, b, c]) {
        sums[v * 3] += fn[0];
        sums[v * 3 + 1] += fn[1];
        sums[v * 3 + 2] += fn[2];
      }
    }
    for (let idx = 0; idx < nU * nV; idx++) {
      if (normalValid[idx] === 1) continue;
      const n = normalize([sums[idx * 3]!, sums[idx * 3 + 1]!, sums[idx * 3 + 2]!], [0, 0, 1]);
      normals[idx * 3] = n[0];
      normals[idx * 3 + 1] = n[1];
      normals[idx * 3 + 2] = n[2];
    }
  }
  return {
    positions,
    normals,
    indices: new Uint32Array(indexArray),
    gaussian,
    mean,
    uCount: nU,
    vCount: nV,
  };
}

function vecAt(arr: Float32Array, idx: number): Vec3 {
  return [arr[idx * 3]!, arr[idx * 3 + 1]!, arr[idx * 3 + 2]!];
}
function triArea(arr: Float32Array, a: number, b: number, c: number): number {
  return len(cross(sub(vecAt(arr, b), vecAt(arr, a)), sub(vecAt(arr, c), vecAt(arr, a)))) * 0.5;
}

const GL4_X = [-0.8611363115940526, -0.3399810435848563, 0.3399810435848563, 0.8611363115940526];
const GL4_W = [0.3478548451374538, 0.6521451548625461, 0.6521451548625461, 0.3478548451374538];

function uniqueSpans(knots: readonly number[], degree: number, nCtrl: number): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  for (let i = degree; i < nCtrl; i++) {
    const a = knots[i]!;
    const b = knots[i + 1]!;
    if (b - a > 1e-12) spans.push([a, b]);
  }
  return spans;
}

/** Numerical surface area with 4x4 Gauss–Legendre quadrature per knot cell. */
export function surfaceArea(surface: NurbsSurface): number {
  validateSurface(surface);
  const uSpans = uniqueSpans(surface.knotsU, surface.degreeU, surface.controlPoints.length);
  const vSpans = uniqueSpans(
    surface.knotsV,
    surface.degreeV,
    surface.controlPoints[0]!.length,
  );
  const evaluator = createSurfaceEvaluator(surface, false);
  let area = 0;
  for (const [ua, ub] of uSpans) {
    const midU = (ua + ub) / 2;
    const halfU = (ub - ua) / 2;
    for (const [va, vb] of vSpans) {
      const midV = (va + vb) / 2;
      const halfV = (vb - va) / 2;
      for (let a = 0; a < 4; a++) {
        for (let b = 0; b < 4; b++) {
          const u = midU + halfU * GL4_X[a]!;
          const v = midV + halfV * GL4_X[b]!;
          const e = evaluator.eval(u, v);
          area += GL4_W[a]! * GL4_W[b]! * halfU * halfV * len(cross(e.su, e.sv));
        }
      }
    }
  }
  return area;
}

export function surfaceBBoxFromSamples(surface: NurbsSurface, perSpan = 6): { min: Vec3; max: Vec3 } {
  const us = spanSamples(surface.knotsU, surface.degreeU, surface.controlPoints.length, perSpan);
  const vs = spanSamples(
    surface.knotsV,
    surface.degreeV,
    surface.controlPoints[0]!.length,
    perSpan,
  );
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const u of us) {
    for (const v of vs) {
      const p = surfacePoint(surface, u, v);
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k]!, p[k]!);
        max[k] = Math.max(max[k]!, p[k]!);
      }
    }
  }
  return { min, max };
}

export function surfaceContinuity(
  surface: NurbsSurface,
  direction: 'u' | 'v',
): { min: number; internal: Array<{ value: number; multiplicity: number; continuity: number }> } {
  const p = direction === 'u' ? surface.degreeU : surface.degreeV;
  const knots = direction === 'u' ? surface.knotsU : surface.knotsV;
  const nCtrl = direction === 'u' ? surface.controlPoints.length : surface.controlPoints[0]!.length;
  const lo = knots[p]!;
  const hi = knots[nCtrl]!;
  const internal: Array<{ value: number; multiplicity: number; continuity: number }> = [];
  for (let i = p + 1; i < nCtrl; i++) {
    const k = knots[i]!;
    if (k <= lo + 1e-12 || k >= hi - 1e-12) continue;
    if (internal.some((x) => Math.abs(x.value - k) <= 1e-12)) continue;
    const mult = knotMultiplicity(knots, k);
    internal.push({ value: k, multiplicity: mult, continuity: p - mult });
  }
  return { min: internal.length ? Math.min(...internal.map((x) => x.continuity)) : p, internal };
}

/** Test whether opposite surface boundaries coincide geometrically. */
export function surfaceClosed(surface: NurbsSurface, direction: 'u' | 'v', samples = 7): boolean {
  const [u0, u1] = surfaceDomainU(surface);
  const [v0, v1] = surfaceDomainV(surface);
  const tol = 1e-6;
  for (let i = 0; i < samples; i++) {
    const t = i / (samples - 1);
    if (direction === 'u') {
      const v = v0 + (v1 - v0) * t;
      const a = surfacePoint(surface, u0, v);
      const b = surfacePoint(surface, u1, v);
      if (len(sub(a, b)) > tol) return false;
    } else {
      const u = u0 + (u1 - u0) * t;
      const a = surfacePoint(surface, u, v0);
      const b = surfacePoint(surface, u, v1);
      if (len(sub(a, b)) > tol) return false;
    }
  }
  return true;
}

function boundaryCollapsed(
  surface: NurbsSurface,
  edge: 'u0' | 'u1' | 'v0' | 'v1',
  tolerance: number,
): boolean {
  const [u0, u1] = surfaceDomainU(surface);
  const [v0, v1] = surfaceDomainV(surface);
  const u = edge === 'u0' ? u0 : edge === 'u1' ? u1 : 0;
  const v = edge === 'v0' ? v0 : edge === 'v1' ? v1 : 0;
  const base = edge === 'u0' || edge === 'u1' ? surfacePoint(surface, u, v0) : surfacePoint(surface, u0, v);
  for (let i = 1; i < 7; i++) {
    const t = i / 6;
    const p = edge === 'u0' || edge === 'u1'
      ? surfacePoint(surface, u, v0 + (v1 - v0) * t)
      : surfacePoint(surface, u0 + (u1 - u0) * t, v);
    if (len(sub(p, base)) > tolerance) return false;
  }
  return true;
}

export function surfaceQuality(surface: NurbsSurface): SurfaceQuality {
  validateSurface(surface);
  const perSpan = 5;
  const us = spanSamples(surface.knotsU, surface.degreeU, surface.controlPoints.length, perSpan);
  const vs = spanSamples(
    surface.knotsV,
    surface.degreeV,
    surface.controlPoints[0]!.length,
    perSpan,
  );
  const vMid = (surfaceDomainV(surface)[0] + surfaceDomainV(surface)[1]) / 2;
  let kMin = Infinity;
  let kMax = -Infinity;
  let kSum = 0;
  let kAbs = 0;
  let kCount = 0;
  let hMin = Infinity;
  let hMax = -Infinity;
  let hSum = 0;
  let hAbs = 0;
  let hCount = 0;
  let principalMin = Infinity;
  let principalMax = -Infinity;
  let principalAbs = 0;
  let principalCount = 0;
  let minRadius: number | null = null;
  let minRadiusPoint: Vec3 | null = null;
  const evaluator = createSurfaceEvaluator(surface, false);
  let degenerate = 0;
  let min: Vec3 = [Infinity, Infinity, Infinity];
  let max: Vec3 = [-Infinity, -Infinity, -Infinity];
  let maxCenterDrop = -Infinity;
  let maxCenterDropAt: Vec3 | null = null;
  let maxCenterDropU: number | null = null;
  let crownSamples = 0;
  for (const u of us) {
    let leftMaxZ = -Infinity;
    let rightMaxZ = -Infinity;
    for (const v of vs) {
      const e = evaluator.eval(u, v);
      if (v < vMid) leftMaxZ = Math.max(leftMaxZ, e.point[2]);
      else if (v > vMid) rightMaxZ = Math.max(rightMaxZ, e.point[2]);
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k]!, e.point[k]!);
        max[k] = Math.max(max[k]!, e.point[k]!);
      }
      if (e.degenerate) degenerate++;
      if (e.gaussian !== null) {
        kMin = Math.min(kMin, e.gaussian);
        kMax = Math.max(kMax, e.gaussian);
        kSum += e.gaussian;
        kAbs = Math.max(kAbs, Math.abs(e.gaussian));
        kCount++;
      }
      if (e.mean !== null) {
        hMin = Math.min(hMin, e.mean);
        hMax = Math.max(hMax, e.mean);
        hSum += e.mean;
        hAbs = Math.max(hAbs, Math.abs(e.mean));
        hCount++;
      }
      if (e.gaussian !== null && e.mean !== null) {
        const disc = Math.max(0, e.mean * e.mean - e.gaussian);
        const root = Math.sqrt(disc);
        const k1 = e.mean + root;
        const k2 = e.mean - root;
        principalMin = Math.min(principalMin, k1, k2);
        principalMax = Math.max(principalMax, k1, k2);
        const maxAbs = Math.max(Math.abs(k1), Math.abs(k2));
        principalAbs = Math.max(principalAbs, maxAbs);
        if (maxAbs > 1e-12) {
          const radius = 1 / maxAbs;
          if (minRadius === null || radius < minRadius) {
            minRadius = radius;
            minRadiusPoint = [e.point[0], e.point[1], e.point[2]];
          }
        }
        principalCount++;
      }
    }
    if (Number.isFinite(leftMaxZ) && Number.isFinite(rightMaxZ)) {
      const center = evaluator.eval(u, vMid);
      const drop = Math.min(leftMaxZ, rightMaxZ) - center.point[2];
      crownSamples++;
      if (drop > maxCenterDrop) {
        maxCenterDrop = drop;
        maxCenterDropAt = [center.point[0], center.point[1], center.point[2]];
        maxCenterDropU = u;
      }
    }
  }
  const size: Vec3 = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  const closedU = surfaceClosed(surface, 'u');
  const closedV = surfaceClosed(surface, 'v');
  const tolerance = Math.max(1e-7, Math.max(size[0], size[1], size[2]) * 1e-6);
  const u0Collapsed = boundaryCollapsed(surface, 'u0', tolerance);
  const u1Collapsed = boundaryCollapsed(surface, 'u1', tolerance);
  const v0Collapsed = boundaryCollapsed(surface, 'v0', tolerance);
  const v1Collapsed = boundaryCollapsed(surface, 'v1', tolerance);
  return {
    area: surfaceArea(surface),
    bboxMin: min,
    bboxMax: max,
    size,
    gaussian: {
      min: kCount ? kMin : 0,
      max: kCount ? kMax : 0,
      mean: kCount ? kSum / kCount : 0,
      maxAbs: kAbs,
      samples: kCount,
    },
    meanCurvature: {
      min: hCount ? hMin : 0,
      max: hCount ? hMax : 0,
      mean: hCount ? hSum / hCount : 0,
      maxAbs: hAbs,
      samples: hCount,
    },
    principalCurvature: {
      min: principalCount ? principalMin : 0,
      max: principalCount ? principalMax : 0,
      maxAbs: principalAbs,
      minRadius,
      minRadiusPoint,
      samples: principalCount,
    },
    transverseCrown: {
      maxCenterDrop: crownSamples > 0 ? maxCenterDrop : 0,
      maxCenterDropAt,
      maxCenterDropU,
      samples: crownSamples,
    },
    degenerateSamples: degenerate,
    closedU,
    closedV,
    boundaryClosed: (closedU || (u0Collapsed && u1Collapsed)) && (closedV || (v0Collapsed && v1Collapsed)),
    continuityU: surfaceContinuity(surface, 'u'),
    continuityV: surfaceContinuity(surface, 'v'),
    controlNet: { u: surface.controlPoints.length, v: surface.controlPoints[0]!.length },
    degree: { u: surface.degreeU, v: surface.degreeV },
  };
}

/** Isoparametric curves for the studio overlay (model-space polylines). */
export function surfaceIsoCurves(
  surface: NurbsSurface,
  count = 6,
  samples = 48,
): { uLines: Vec3[][]; vLines: Vec3[][] } {
  const [u0, u1] = surfaceDomainU(surface);
  const [v0, v1] = surfaceDomainV(surface);
  const uLines: Vec3[][] = [];
  const vLines: Vec3[][] = [];
  for (let k = 1; k < count; k++) {
    const u = u0 + ((u1 - u0) * k) / count;
    const line: Vec3[] = [];
    for (let i = 0; i <= samples; i++) line.push(surfacePoint(surface, u, v0 + ((v1 - v0) * i) / samples));
    uLines.push(line);
  }
  for (let k = 1; k < count; k++) {
    const v = v0 + ((v1 - v0) * k) / count;
    const line: Vec3[] = [];
    for (let i = 0; i <= samples; i++) line.push(surfacePoint(surface, u0 + ((u1 - u0) * i) / samples, v));
    vLines.push(line);
  }
  return { uLines, vLines };
}

/** Greville abscissae ξ_i = (u_{i+1}+…+u_{i+p})/p. */
export function grevilleAbscissae(knots: readonly number[], degree: number, nCtrl: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < nCtrl; i++) {
    let sum = 0;
    for (let j = 1; j <= degree; j++) sum += knots[i + j]!;
    out.push(sum / degree);
  }
  return out;
}

function sameBasis(a: NurbsCurve, b: NurbsCurve): boolean {
  if (a.degree !== b.degree || a.knots.length !== b.knots.length) return false;
  if (a.controlPoints.length !== b.controlPoints.length) return false;
  for (let i = 0; i < a.knots.length; i++) if (Math.abs(a.knots[i]! - b.knots[i]!) > 1e-12) return false;
  return true;
}

function curveIsPolynomial(c: NurbsCurve): boolean {
  return c.weights.every((w) => Math.abs(w - 1) <= 1e-15);
}

/**
 * Exact Coons patch from four non-rational B-spline boundary curves.
 * Bottom/top must share a U basis and left/right a V basis. This is the
 * classical bilinearly blended Coons patch expressed in the common
 * tensor-product B-spline space (using Greville abscissae for the linear
 * blending terms). It reproduces all four boundary curves.
 */
export function coonsPatch(
  bottom: NurbsCurve,
  top: NurbsCurve,
  left: NurbsCurve,
  right: NurbsCurve,
): NurbsSurface {
  for (const [name, c] of [['bottom', bottom], ['top', top], ['left', left], ['right', right]] as const) {
    validateCurve(c);
    if (!curveIsPolynomial(c)) {
      throw new Error(`coonsPatch: ${name} boundary must be non-rational (all weights = 1) for exact B-spline Coons construction`);
    }
  }
  if (!sameBasis(bottom, top)) {
    throw new Error('coonsPatch: bottom and top curves must share the same degree and knot vector');
  }
  if (!sameBasis(left, right)) {
    throw new Error('coonsPatch: left and right curves must share the same degree and knot vector');
  }
  const close = (a: Vec3, b: Vec3) => len(sub(a, b)) <= 1e-7;
  const curveStart = (c: NurbsCurve): Vec3 => evalCurve(c, c.knots[c.degree]!);
  const curveEnd = (c: NurbsCurve): Vec3 => evalCurve(c, c.knots[c.controlPoints.length]!);
  if (
    !close(curveStart(bottom), curveStart(left)) ||
    !close(curveEnd(bottom), curveStart(right)) ||
    !close(curveStart(top), curveEnd(left)) ||
    !close(curveEnd(top), curveEnd(right))
  ) {
    throw new Error('coonsPatch: boundary corner points do not agree');
  }
  const nu = bottom.controlPoints.length;
  const nv = left.controlPoints.length;
  const [uLo, uHi] = [bottom.knots[bottom.degree]!, bottom.knots[nu]!];
  const [vLo, vHi] = [left.knots[left.degree]!, left.knots[nv]!];
  const gu = grevilleAbscissae(bottom.knots, bottom.degree, nu).map((x) => (x - uLo) / (uHi - uLo));
  const gv = grevilleAbscissae(left.knots, left.degree, nv).map((x) => (x - vLo) / (vHi - vLo));
  const A = bottom.controlPoints;
  const B = top.controlPoints;
  const C = left.controlPoints;
  const D = right.controlPoints;
  const P00 = curveStart(bottom);
  const P10 = curveEnd(bottom);
  const P01 = curveStart(top);
  const P11 = curveEnd(top);
  const net: Vec3[][] = [];
  for (let i = 0; i < nu; i++) {
    const row: Vec3[] = [];
    for (let j = 0; j < nv; j++) {
      const su = gu[i]!;
      const sv = gv[j]!;
      const p: Vec3 = [
        (1 - sv) * A[i]![0] + sv * B[i]![0] + (1 - su) * C[j]![0] + su * D[j]![0],
        (1 - sv) * A[i]![1] + sv * B[i]![1] + (1 - su) * C[j]![1] + su * D[j]![1],
        (1 - sv) * A[i]![2] + sv * B[i]![2] + (1 - su) * C[j]![2] + su * D[j]![2],
      ];
      const corner: Vec3 = [
        (1 - su) * (1 - sv) * P00[0] + su * (1 - sv) * P10[0] + (1 - su) * sv * P01[0] + su * sv * P11[0],
        (1 - su) * (1 - sv) * P00[1] + su * (1 - sv) * P10[1] + (1 - su) * sv * P01[1] + su * sv * P11[1],
        (1 - su) * (1 - sv) * P00[2] + su * (1 - sv) * P10[2] + (1 - su) * sv * P01[2] + su * sv * P11[2],
      ];
      row.push([p[0] - corner[0], p[1] - corner[1], p[2] - corner[2]]);
    }
    net.push(row);
  }
  const surface: NurbsSurface = {
    degreeU: bottom.degree,
    degreeV: left.degree,
    knotsU: [...bottom.knots],
    knotsV: [...left.knots],
    controlPoints: net,
    weights: Array.from({ length: nu }, () => new Array<number>(nv).fill(1)),
  };
  validateSurface(surface);
  return surface;
}
