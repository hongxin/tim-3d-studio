/**
 * High-level freeform constructors built on the ZJU rational B-spline kernel.
 *
 * Constructors are deterministic and return explicit NURBS control nets, so
 * every generated form remains editable at control-point / weight / knot
 * level. They never bake to a mesh unless the caller explicitly tessellates.
 */

import {
  basisFunctions,
  findKnotSpan,
} from './basis.js';
import {
  cross,
  dot,
  EPS,
  isVec2,
  isVec3,
  len,
  linspace,
  normalize,
  radians,
  rotateAroundAxis,
  rotationBetween,
  scale,
  solveLinearSystem,
  sub,
  add,
  type Vec2,
  type Vec3,
} from '../math.js';
import {
  interpolationKnots,
  interpolateCurve,
  sampleCurveArcLength,
  validateCurve,
  type NurbsCurve,
} from './curve.js';
import {
  validateSurface,
  type NurbsSurface,
} from './surface.js';

function validatePointGrid(grid: Vec3[][], label: string): { rows: number; cols: number } {
  if (!Array.isArray(grid) || grid.length < 2) throw new Error(`${label}: at least two rows are required`);
  const cols = grid[0]?.length ?? 0;
  if (cols < 2) throw new Error(`${label}: at least two columns are required`);
  for (const row of grid) {
    if (!Array.isArray(row) || row.length !== cols) throw new Error(`${label}: grid must be rectangular`);
    if (!row.every(isVec3)) throw new Error(`${label}: every grid entry must be a finite [x,y,z] triple`);
  }
  return { rows: grid.length, cols };
}

function lineParams(points: readonly Vec3[]): number[] | null {
  let total = 0;
  const cumulative = [0];
  for (let i = 1; i < points.length; i++) {
    const d = len(sub(points[i]!, points[i - 1]!));
    total += d;
    cumulative.push(total);
  }
  if (total <= EPS) return null;
  return cumulative.map((x) => x / total);
}

function averageRowParams(grid: Vec3[][]): number[] {
  const rows = grid.length;
  const cols = grid[0]!.length;
  const sums = new Array<number>(rows).fill(0);
  let count = 0;
  for (let j = 0; j < cols; j++) {
    const p = lineParams(grid.map((row) => row[j]!));
    if (!p) continue;
    for (let i = 0; i < rows; i++) sums[i]! += p[i]!;
    count++;
  }
  if (count === 0) return linspace(0, 1, rows);
  return sums.map((v) => v / count);
}
function averageColumnParams(grid: Vec3[][]): number[] {
  const rows = grid.length;
  const cols = grid[0]!.length;
  const sums = new Array<number>(cols).fill(0);
  let count = 0;
  for (let i = 0; i < rows; i++) {
    const p = lineParams(grid[i]!);
    if (!p) continue;
    for (let j = 0; j < cols; j++) sums[j]! += p[j]!;
    count++;
  }
  if (count === 0) return linspace(0, 1, cols);
  return sums.map((v) => v / count);
}

function strictParams(params: number[], count: number): number[] {
  if (params.length !== count) return linspace(0, 1, count);
  for (let i = 1; i < params.length; i++) {
    if (!(params[i]! > params[i - 1]! + 1e-12)) return linspace(0, 1, count);
  }
  if (Math.abs(params[0]!) > 1e-12 || Math.abs(params[params.length - 1]! - 1) > 1e-12) {
    return linspace(0, 1, count);
  }
  return params;
}

function basisRowMatrix(params: readonly number[], p: number, knots: readonly number[], nCtrl: number): number[][] {
  const n = nCtrl - 1;
  return params.map((u) => {
    const row = new Array<number>(nCtrl).fill(0);
    const span = findKnotSpan(n, p, u, knots);
    const N = basisFunctions(span, u, p, knots);
    for (let j = 0; j <= p; j++) row[span - p + j] = N[j]!;
    return row;
  });
}

/**
 * Global tensor-product B-spline surface interpolation through a rectangular
 * data grid. U corresponds to grid rows, V to grid columns. Chord-length
 * parameters are averaged across rows/columns, then the two tridiagonal-like
 * interpolation systems are solved in the two tensor directions.
 */
export function interpolateSurface(grid: Vec3[][], degreeU = 3, degreeV = 3): NurbsSurface {
  const { rows, cols } = validatePointGrid(grid, 'interpolateSurface');
  const p = Math.max(1, Math.min(Math.floor(degreeU), rows - 1));
  const q = Math.max(1, Math.min(Math.floor(degreeV), cols - 1));
  const uParams = strictParams(averageRowParams(grid), rows);
  const vParams = strictParams(averageColumnParams(grid), cols);
  const knotsU = interpolationKnots(uParams, p);
  const knotsV = interpolationKnots(vParams, q);
  const AU = basisRowMatrix(uParams, p, knotsU, rows);
  const AV = basisRowMatrix(vParams, q, knotsV, cols);
  const P: Vec3[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => [0, 0, 0] as Vec3),
  );
  for (let c = 0; c < 3; c++) {
    // Solve along U for every V column in one multi-RHS solve.
    const BU: number[][] = grid.map((row) => row.map((pt) => pt[c]!));
    const X = solveLinearSystem(AU, BU); // [u-control][v-data]
    // Then solve along V for every U coefficient.
    const BV: number[][] = Array.from({ length: cols }, (_, j) => Array.from({ length: rows }, (_, i) => X[i]![j]!));
    const Y = solveLinearSystem(AV, BV); // [v-control][u-control]
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) P[i]![j]![c] = Y[j]![i]!;
    }
  }
  const surface: NurbsSurface = {
    degreeU: p,
    degreeV: q,
    knotsU,
    knotsV,
    controlPoints: P,
    weights: Array.from({ length: rows }, () => new Array<number>(cols).fill(1)),
  };
  validateSurface(surface);
  return surface;
}

/** Parameters used by interpolateSurface for a data grid (exposed for verification/tools). */
export function interpolationGridParams(grid: Vec3[][]): { u: number[]; v: number[] } {
  const { rows, cols } = validatePointGrid(grid, 'interpolationGridParams');
  return {
    u: strictParams(averageRowParams(grid), rows),
    v: strictParams(averageColumnParams(grid), cols),
  };
}

export interface LoftOptions {
  /** Number of arc-length samples used to fit each section profile. */
  vSamples?: number;
  /** Append a copy of the first point to each section loop. */
  closedSections?: boolean;
}

interface FittedSections {
  sections: Vec3[][];
  vSamples: number;
}

function prepareSections(sections: Vec3[][], options: LoftOptions): FittedSections {
  if (!Array.isArray(sections) || sections.length < 2) {
    throw new Error('loft: at least two sections are required');
  }
  const vSamples = Math.max(4, Math.min(64, Math.floor(options.vSamples ?? 16)));
  const prepared: Vec3[][] = [];
  for (let si = 0; si < sections.length; si++) {
    let pts = sections[si];
    if (!Array.isArray(pts) || pts.length < 2) throw new Error(`loft: section ${si} needs at least 2 points`);
    if (!pts.every(isVec3)) throw new Error(`loft: section ${si} contains a non-finite point`);
    pts = pts.map((p) => [p[0], p[1], p[2]] as Vec3);
    if (options.closedSections) {
      const a = pts[0]!;
      const b = pts[pts.length - 1]!;
      if (len(sub(a, b)) > 1e-9) pts = [...pts, [a[0], a[1], a[2]] as Vec3];
    }
    const curveDegree = Math.min(3, pts.length - 1);
    const fit = interpolateCurve(pts, curveDegree);
    const sampled = sampleCurveArcLength(fit, vSamples).points;
    prepared.push(sampled);
  }
  return { sections: prepared, vSamples };
}

/**
 * Shared-basis skinning: every section is first fitted to an interpolating
 * B-spline of a common V knot vector (so each section is reproduced exactly at
 * its U position), then the control-point rows are interpolated across U.
 */
function skinSections(sections: Vec3[][], degreeU = 3, sectionVValues?: number[], vDegree?: number): NurbsSurface {
  const K = sections.length;
  const M = sections[0]!.length;
  if (K < 2 || M < 2) throw new Error('skinSections: need a K x M grid with K,M >= 2');
  if (sections.some((row) => row.length !== M)) throw new Error('skinSections: rows must have equal length');
  const q = Math.max(1, Math.min(vDegree ?? 3, M - 1));
  const vParams = linspace(0, 1, M);
  const knotsV = interpolationKnots(vParams, q);
  const AV = basisRowMatrix(vParams, q, knotsV, M);
  // Section control points C[k][j] = solve A_V * C = sectionPoints.
  const RHSV: number[][] = Array.from({ length: M }, (_, j) =>
    Array.from({ length: K * 3 }, (_, kc) => sections[Math.floor(kc / 3)]![j]![kc % 3]!),
  );
  const solvedV = solveLinearSystem(AV, RHSV); // [v-control][section*3]
  const C: Vec3[][] = Array.from({ length: K }, () => Array.from({ length: M }, () => [0, 0, 0] as Vec3));
  for (let j = 0; j < M; j++) {
    for (let k = 0; k < K; k++) {
      C[k]![j] = [solvedV[j]![k * 3]!, solvedV[j]![k * 3 + 1]!, solvedV[j]![k * 3 + 2]!];
    }
  }
  const p = Math.max(1, Math.min(Math.floor(degreeU), K - 1));
  let uParams: number[];
  if (sectionVValues && sectionVValues.length === K) {
    uParams = strictParams(sectionVValues, K);
  } else {
    const distances: number[] = [0];
    for (let k = 1; k < K; k++) {
      let sum = 0;
      for (let j = 0; j < M; j++) sum += len(sub(sections[k]![j]!, sections[k - 1]![j]!));
      distances.push(distances[k - 1]! + sum / M);
    }
    const total = distances[distances.length - 1]!;
    uParams = total <= EPS ? linspace(0, 1, K) : strictParams(distances.map((x) => x / total), K);
  }
  const knotsU = interpolationKnots(uParams, p);
  const AU = basisRowMatrix(uParams, p, knotsU, K);
  const RHS_U: number[][] = Array.from({ length: K }, (_, k) =>
    Array.from({ length: M * 3 }, (_, jc) => C[k]![Math.floor(jc / 3)]![jc % 3]!),
  );
  const solvedU = solveLinearSystem(AU, RHS_U); // [u-control][v-control*3]
  const P: Vec3[][] = Array.from({ length: K }, (_, i) =>
    Array.from({ length: M }, (_, j) => [
      solvedU[i]![j * 3]!,
      solvedU[i]![j * 3 + 1]!,
      solvedU[i]![j * 3 + 2]!,
    ] as Vec3),
  );
  const surface: NurbsSurface = {
    degreeU: p,
    degreeV: q,
    knotsU,
    knotsV,
    controlPoints: P,
    weights: Array.from({ length: K }, () => new Array<number>(M).fill(1)),
  };
  validateSurface(surface);
  return surface;
}

/**
 * Loft / skin a sequence of cross-section curves. Sections are smoothly
 * interpolated (or linear for 2 points), resampled at equal arc length and
 * skinned. The U direction runs across sections, V runs along each section.
 */
export function loftSurface(sections: Vec3[][], options: LoftOptions = {}): NurbsSurface {
  const prepared = prepareSections(sections, options);
  return skinSections(prepared.sections, 3);
}

export interface SweepOptions {
  /** Number of stations sampled along the rail. */
  pathSamples?: number;
  /** Number of samples along the profile. */
  vSamples?: number;
  /** Treat the profile as a closed loop (default true). */
  closedProfile?: boolean;
  /** Optional scaling at the end of the rail. Linear in U. */
  scaleEnd?: number;
}

/**
 * Sweep a 2D profile along a 3D spline rail using parallel-transport
 * (rotation-minimizing) frames. Profile x maps to the normal, profile y to the
 * binormal. The generated sections are skinned into a NURBS surface.
 */
export function sweepSurface(profile: Vec2[], path: Vec3[], options: SweepOptions = {}): NurbsSurface {
  if (!Array.isArray(profile) || profile.length < 2 || !profile.every(isVec2)) {
    throw new Error('sweep: profile must contain at least two finite [x,y] points');
  }
  if (!Array.isArray(path) || path.length < 2 || !path.every(isVec3)) {
    throw new Error('sweep: path must contain at least two finite [x,y,z] points');
  }
  let prof = profile.map((p) => [p[0], p[1]] as Vec2);
  if (options.closedProfile !== false) {
    const a = prof[0]!;
    const b = prof[prof.length - 1]!;
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-9) prof = [...prof, [a[0], a[1]]];
  }
  const pathCurve = interpolateCurve(path, Math.min(3, path.length - 1));
  const K = Math.max(2, Math.min(48, Math.floor(options.pathSamples ?? 16)));
  const M = Math.max(4, Math.min(64, Math.floor(options.vSamples ?? 24)));
  const sampled = sampleCurveArcLength(pathCurve, K);
  let N: Vec3;
  let B: Vec3;
  let prevT = sampled.tangents[0]!;
  if (len(prevT) <= EPS) prevT = normalize(sub(sampled.points[1]!, sampled.points[0]!));
  const ref: Vec3 = Math.abs(prevT[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  N = normalize(sub(ref, scale(prevT, dot(ref, prevT))));
  if (len(N) <= EPS) N = normalize(sub([0, 1, 0], scale(prevT, prevT[1]!)));
  B = normalize(cross(prevT, N));
  const scaleEnd = options.scaleEnd ?? 1;
  const sections: Vec3[][] = [];
  for (let i = 0; i < K; i++) {
    let T = sampled.tangents[i]!;
    if (len(T) <= EPS) {
      const a = sampled.points[Math.max(0, i - 1)]!;
      const b = sampled.points[Math.min(K - 1, i + 1)]!;
      T = normalize(sub(b, a), prevT);
    }
    if (i > 0) {
      const rot = rotationBetween(prevT, T);
      N = rot(N);
      B = rot(B);
    }
    // Re-orthonormalize after transport to suppress numerical drift.
    B = normalize(cross(T, N), B);
    N = normalize(cross(B, T), N);
    prevT = T;
    const origin = sampled.points[i]!;
    const f = 1 + (scaleEnd - 1) * (i / Math.max(1, K - 1));
    const section: Vec3[] = [];
    for (const p of prof) {
      const pt = add(origin, add(scale(N, p[0] * f), scale(B, p[1] * f)));
      section.push(pt);
    }
    sections.push(section);
  }
  const prepared = prepareSections(sections, { vSamples: M, closedSections: false });
  return skinSections(prepared.sections, 3);
}

export interface RevolveOptions {
  /** Degrees, clockwise allowed, |angle| <= 360. Default 360. */
  angleDeg?: number;
}

/**
 * Exact rational surface of revolution about +Z. The angular direction is
 * represented degree 2 with quarter-circle (or smaller) rational arcs, so
 * circles are exact, not sampled polylines. U follows the profile, V the
 * revolution angle.
 */
export function revolveSurface(profile: Vec2[], options: RevolveOptions = {}): NurbsSurface {
  if (!Array.isArray(profile) || profile.length < 2 || !profile.every(isVec2)) {
    throw new Error('revolve: profile must contain at least two finite [r,z] points');
  }
  for (const p of profile) {
    if (p[0] < -1e-12) throw new Error('revolve: profile radius r must be >= 0');
  }
  const angleDeg = options.angleDeg ?? 360;
  const angleRad = radians(angleDeg);
  if (!Number.isFinite(angleRad) || Math.abs(angleRad) <= 1e-12 || Math.abs(angleRad) > Math.PI * 2 + 1e-12) {
    throw new Error('revolve: angleDeg must satisfy 0 < |angle| <= 360');
  }
  const profile3: Vec3[] = profile.map((p) => [Math.max(0, p[0]), 0, p[1]]);
  const profileCurve = interpolateCurve(profile3, Math.min(3, profile3.length - 1));
  validateCurve(profileCurve);
  const segments = Math.max(1, Math.ceil(Math.abs(angleRad) / (Math.PI / 2) - 1e-12));
  const delta = angleRad / segments;
  const arcAngles: number[] = [0];
  const arcWeights: number[] = [1];
  const arcRadii: number[] = [1];
  for (let s = 0; s < segments; s++) {
    const midWeight = Math.cos(delta / 2);
    arcAngles.push(delta * (s + 0.5));
    arcWeights.push(midWeight);
    // The middle control point of a rational quadratic arc lies at the
    // tangent intersection: radius r / cos(delta/2), not on the circle.
    arcRadii.push(1 / midWeight);
    arcAngles.push(delta * (s + 1));
    arcWeights.push(1);
    arcRadii.push(1);
  }
  const knotsV: number[] = [0, 0, 0];
  for (let s = 1; s < segments; s++) knotsV.push(s, s);
  knotsV.push(segments, segments, segments);
  const nu = profileCurve.controlPoints.length;
  const nv = arcAngles.length;
  const controlPoints: Vec3[][] = [];
  const weights: number[][] = [];
  for (let i = 0; i < nu; i++) {
    const cp = profileCurve.controlPoints[i]!;
    const rowPoints: Vec3[] = [];
    const rowWeights: number[] = [];
    for (let j = 0; j < nv; j++) {
      const theta = arcAngles[j]!;
      const r = cp[0] * arcRadii[j]!;
      rowPoints.push([r * Math.cos(theta), r * Math.sin(theta), cp[2]]);
      rowWeights.push(profileCurve.weights[i]! * arcWeights[j]!);
    }
    controlPoints.push(rowPoints);
    weights.push(rowWeights);
  }
  const surface: NurbsSurface = {
    degreeU: profileCurve.degree,
    degreeV: 2,
    knotsU: [...profileCurve.knots],
    knotsV,
    controlPoints,
    weights,
  };
  validateSurface(surface);
  return surface;
}

/** Exact ruled surface between two curves that share degree and knot vector. */
export function ruledSurface(a: NurbsCurve, b: NurbsCurve): NurbsSurface {
  validateCurve(a);
  validateCurve(b);
  if (a.degree !== b.degree || a.controlPoints.length !== b.controlPoints.length) {
    throw new Error('ruled: curves must have the same degree and control point count');
  }
  for (let i = 0; i < a.knots.length; i++) {
    if (Math.abs(a.knots[i]! - b.knots[i]!) > 1e-12) throw new Error('ruled: curves must share an identical knot vector');
  }
  const nu = a.controlPoints.length;
  const controlPoints: Vec3[][] = Array.from({ length: nu }, (_, i) => [
    [...a.controlPoints[i]!] as Vec3,
    [...b.controlPoints[i]!] as Vec3,
  ]);
  const weights: number[][] = Array.from({ length: nu }, (_, i) => [a.weights[i]!, b.weights[i]!]);
  const surface: NurbsSurface = {
    degreeU: a.degree,
    degreeV: 1,
    knotsU: [...a.knots],
    knotsV: [0, 0, 1, 1],
    controlPoints,
    weights,
  };
  validateSurface(surface);
  return surface;
}

/** Curve sampled from a surface iso-parameter line, useful for further Coons/ruled work. */
export function surfaceIsoCurve(surface: NurbsSurface, fixed: 'u' | 'v', value: number, samples = 32): Vec3[] {
  const u0 = surface.knotsU[surface.degreeU]!;
  const u1 = surface.knotsU[surface.controlPoints.length]!;
  const nv = surface.controlPoints[0]!.length;
  const v0 = surface.knotsV[surface.degreeV]!;
  const v1 = surface.knotsV[nv]!;
  const out: Vec3[] = [];
  for (let i = 0; i < samples; i++) {
    const t = i / (samples - 1);
    if (fixed === 'u') {
      const u = Math.min(u1, Math.max(u0, value));
      const v = v0 + (v1 - v0) * t;
      const row = 0;
      // local evaluation avoids importing a cycle at module load.
      out.push(evalSurfacePoint(surface, u, v));
      void row;
    } else {
      const v = Math.min(v1, Math.max(v0, value));
      const u = u0 + (u1 - u0) * t;
      out.push(evalSurfacePoint(surface, u, v));
    }
  }
  return out;
}

// import at the bottom to keep the constructor module's dependency surface small.
import { surfacePoint as evalSurfacePoint } from './surface.js';
