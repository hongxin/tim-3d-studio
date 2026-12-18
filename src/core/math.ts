/**
 * Small, dependency-free vector and linear-algebra helpers shared by the
 * ZJU-style NURBS kernel. Everything here works in model space (Z-up).
 */

import type { Vec2, Vec3 } from '../shared/math-types.js';

export type { Vec2, Vec3 } from '../shared/math-types.js';

export type Mat = number[][];

export const EPS = 1e-12;

export const v2 = (x: number, y: number): Vec2 => [x, y];
export const v3 = (x: number, y: number, z: number): Vec3 => [x, y, z];

export function add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
export function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
export function scale(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}
export function addScaled(a: Vec3, b: Vec3, s: number): Vec3 {
  return [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
}
export function mul(a: Vec3, b: Vec3): Vec3 {
  return [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
}
export function neg(a: Vec3): Vec3 {
  return [-a[0], -a[1], -a[2]];
}
export function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
export function cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
export function len(a: Vec3): number {
  return Math.hypot(a[0], a[1], a[2]);
}
export function lenSq(a: Vec3): number {
  return dot(a, a);
}
export function distance(a: Vec3, b: Vec3): number {
  return len(sub(a, b));
}
export function normalize(a: Vec3, fallback: Vec3 = [0, 0, 1]): Vec3 {
  const l = len(a);
  return l > EPS ? [a[0] / l, a[1] / l, a[2] / l] : fallback;
}
export function lerp(a: Vec3, b: Vec3, t: number): Vec3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
export function rotateAroundAxis(a: Vec3, axis: Vec3, angle: number): Vec3 {
  // Rodrigues' rotation formula; axis must be unit length.
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const d = dot(a, axis);
  const x = cross(axis, a);
  return [
    a[0] * c + x[0] * s + axis[0] * d * (1 - c),
    a[1] * c + x[1] * s + axis[1] * d * (1 - c),
    a[2] * c + x[2] * s + axis[2] * d * (1 - c),
  ];
}
export function rotationBetween(from: Vec3, to: Vec3): (v: Vec3) => Vec3 {
  const a = normalize(from);
  const b = normalize(to);
  const axis = cross(a, b);
  const sin = len(axis);
  if (sin <= 1e-14) return (v: Vec3) => v;
  const angle = Math.atan2(sin, dot(a, b));
  const unitAxis = scale(axis, 1 / sin);
  return (v: Vec3) => rotateAroundAxis(v, unitAxis, angle);
}

export function radians(deg: number): number {
  return (deg * Math.PI) / 180;
}
export function degrees(rad: number): number {
  return (rad * 180) / Math.PI;
}
export function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}
export function lerpNumber(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
export function linspace(a: number, b: number, n: number): number[] {
  if (n <= 1) return [a];
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) out[i] = a + ((b - a) * i) / (n - 1);
  return out;
}
export function isFiniteNumber(x: unknown): x is number {
  return typeof x === 'number' && Number.isFinite(x);
}
export function isVec3(x: unknown): x is Vec3 {
  return Array.isArray(x) && x.length === 3 && x.every(isFiniteNumber);
}
export function isVec2(x: unknown): x is Vec2 {
  return Array.isArray(x) && x.length === 2 && x.every(isFiniteNumber);
}

/** Clamp u into the closed interval. */
export function clampParam(u: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, u));
}

/** Chord-length parameterization normalized to [0, 1]. */
export function chordLengthParams(points: readonly Vec3[]): number[] {
  if (points.length < 2) return [0];
  const d = [0];
  for (let i = 1; i < points.length; i++) {
    const step = distance(points[i]!, points[i - 1]!);
    d.push(d[i - 1]! + step);
  }
  const total = d[d.length - 1]!;
  if (total <= EPS) {
    throw new Error('chordLengthParams: all points coincide');
  }
  return d.map((x) => x / total);
}

/** Project a list of Vec2 into the Z=0 plane. */
export function fromVec2(p: Vec2): Vec3 {
  return [p[0], p[1], 0];
}

/**
 * Solve A X = B by Gaussian elimination with partial pivoting.
 * A is n x n, B is n x m (one column per right-hand side). Returns X (n x m).
 * Throws on a numerically singular matrix.
 */
export function solveLinearSystem(A: readonly number[][], B: readonly number[][]): number[][] {
  const n = A.length;
  if (n === 0) return [];
  const m = B[0]?.length ?? 0;
  if (B.length !== n || B.some((row) => row.length !== m)) {
    throw new Error('solveLinearSystem: incompatible right-hand side');
  }
  const a: number[][] = A.map((row, i) => [...row, ...B[i]!]);
  if (A.some((row) => row.length !== n)) throw new Error('solveLinearSystem: A must be square');
  // Column scaling for a robust pivot test.
  const colScale = new Array<number>(n).fill(1);
  for (let j = 0; j < n; j++) {
    let maxAbs = 0;
    for (let i = 0; i < n; i++) maxAbs = Math.max(maxAbs, Math.abs(a[i]![j]!));
    if (maxAbs === 0) throw new Error('solveLinearSystem: singular matrix (zero column)');
    colScale[j] = maxAbs;
  }
  let globalPivot = 0;
  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let pivotAbs = 0;
    for (let row = col; row < n; row++) {
      const candidate = Math.abs(a[row]![col]!);
      if (candidate > pivotAbs) {
        pivotAbs = candidate;
        pivotRow = row;
      }
    }
    globalPivot = Math.max(globalPivot, pivotAbs / colScale[col]!);
    if (pivotAbs / colScale[col]! < 1e-12) {
      throw new Error('solveLinearSystem: singular or ill-conditioned matrix');
    }
    if (pivotRow !== col) {
      const tmp = a[col]!;
      a[col] = a[pivotRow]!;
      a[pivotRow] = tmp;
    }
    const pivot = a[col]![col]!;
    for (let row = col + 1; row < n; row++) {
      const factor = a[row]![col]! / pivot;
      if (factor === 0) continue;
      a[row]![col] = 0;
      for (let k = col + 1; k < n + m; k++) {
        a[row]![k] = a[row]![k]! - factor * a[col]![k]!;
      }
    }
  }
  void globalPivot;
  const X = Array.from({ length: n }, () => new Array<number>(m).fill(0));
  for (let row = n - 1; row >= 0; row--) {
    for (let rhs = 0; rhs < m; rhs++) {
      let sum = a[row]![n + rhs]!;
      for (let k = row + 1; k < n; k++) sum -= a[row]![k]! * X[k]![rhs]!;
      X[row]![rhs] = sum / a[row]![row]!;
    }
  }
  return X;
}

/** Small deterministic hash used only for naming; never for security. */
export function stableHash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** Axis helper for conversions between display (glTF/Three Y-up) and model (Z-up). */
export function modelToDisplay(p: Vec3, unitScale = 1): Vec3 {
  // Sculta's GLB exporter maps (x, y, z) to (x, z, -y), then scales to metres.
  return [p[0] * unitScale, p[2] * unitScale, -p[1] * unitScale];
}
export function displayToModel(p: Vec3, unitScale = 1): Vec3 {
  const inv = unitScale === 0 ? 1 : 1 / unitScale;
  return [p[0] * inv, -p[2] * inv, p[1] * inv];
}
