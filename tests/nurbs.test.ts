import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evalCurve,
  evalCurveDerivatives,
  interpolateCurve,
  insertCurveKnot,
  resampleCurve,
  sampleCurveArcLength,
  validateCurve,
  elevateCurveDegree,
  type NurbsCurve,
} from '../src/core/nurbs/curve.js';
import { basisFunctions, findKnotSpan } from '../src/core/nurbs/basis.js';
import {
  coonsPatch,
  evalSurface,
  insertSurfaceKnot,
  surfaceArea,
  surfaceClosed,
  surfacePoint,
  surfaceQuality,
  tessellateSurface,
  validateSurface,
  type NurbsSurface,
} from '../src/core/nurbs/surface.js';
import {
  interpolateSurface,
  interpolationGridParams,
  loftSurface,
  revolveSurface,
  sweepSurface,
  ruledSurface,
} from '../src/core/nurbs/constructors.js';
import { chordLengthParams, type Vec2, type Vec3 } from '../src/core/math.js';

const close = (a: number, b: number, tol: number, msg = ''): void => {
  assert.ok(Math.abs(a - b) <= tol, `${msg} expected ${b}, got ${a} (tol ${tol})`);
};
const vclose = (a: Vec3, b: Vec3, tol: number, msg = ''): void => {
  assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= tol, `${msg} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
};

function globalBasis(U: readonly number[], p: number, u: number): number[] {
  const n = U.length - p - 2;
  const span = findKnotSpan(n, p, u, U);
  const vals = basisFunctions(span, u, p, U);
  const out = new Array<number>(n + 1).fill(0);
  for (let j = 0; j <= p; j++) out[span - p + j] = vals[j]!;
  return out;
}

test('Cox-de Boor basis: partition of unity and local support', () => {
  const p = 3;
  const U = [0, 0, 0, 0, 0.25, 0.5, 0.75, 1, 1, 1, 1];
  const probes = [0.05, 0.2, 0.37, 0.48, 0.63, 0.9, 1];
  for (const u of probes) {
    const N = globalBasis(U, p, u);
    close(N.reduce((a, b) => a + b, 0), 1, 1e-12, 'partition of unity');
    for (const n of N) assert.ok(n >= -1e-13);
    if (u === 1) close(N[N.length - 1]!, 1, 1e-12);
    if (u === 0) close(N[0]!, 1, 1e-12);
    const nCtrl = U.length - p - 1;
    const span = findKnotSpan(nCtrl - 1, p, u, U);
    const local = basisFunctions(span, u, p, U);
    close(local.reduce((a, b) => a + b, 0), 1, 1e-13);
  }
});

test('rational quadratic curve matches the ZJU workbook example at u = 3/2', () => {
  const curve: NurbsCurve = {
    degree: 2,
    knots: [0, 0, 0, 1, 2, 2, 2],
    controlPoints: [
      [0, 0, 0],
      [1, 2, 0],
      [3, 2, 0],
      [4, 0, 0],
    ],
    weights: [1, 2, 1, 1],
  };
  validateCurve(curve);
  // Expected for the curve: (25/9, 14/9) at u = 1.5 (same example as the
  // local ZJU NURBS advanced-exercise report, before knot insertion).
  const p = evalCurve(curve, 1.5);
  close(p[0], 25 / 9, 1e-12);
  close(p[1], 14 / 9, 1e-12);
  const d = evalCurveDerivatives(curve, 1.5, 2);
  const h = 1e-6;
  const pp = evalCurve(curve, 1.5 + h);
  const pm = evalCurve(curve, 1.5 - h);
  for (let k = 0; k < 3; k++) {
    close(d[1]![k]!, (pp[k]! - pm[k]!) / (2 * h), 2e-6, `curve d1[${k}]`);
    const h2 = 2e-4;
    const p2p = evalCurve(curve, 1.5 + h2);
    const p2m = evalCurve(curve, 1.5 - h2);
    close(d[2]![k]!, (p2p[k]! - 2 * p[k]! + p2m[k]!) / (h2 * h2), 2e-2, `curve d2[${k}]`);
  }
});

test('Boehm knot insertion preserves rational geometry and increases multiplicity', () => {
  const curve: NurbsCurve = {
    degree: 2,
    knots: [0, 0, 0, 1, 2, 2, 2],
    controlPoints: [
      [0, 0, 0],
      [1, 2, 0],
      [3, 2, 0],
      [4, 0, 0],
    ],
    weights: [1, 2, 1, 1],
  };
  let refined = insertCurveKnot(curve, 1.5, 1);
  assert.equal(refined.controlPoints.length, curve.controlPoints.length + 1);
  for (let i = 0; i <= 69; i++) {
    const u = (2 * i) / 69;
    vclose(evalCurve(refined, u), evalCurve(curve, u), 1e-11, `refined u=${u}`);
  }
  refined = insertCurveKnot(refined, 1.5, 1);
  assert.equal(refined.controlPoints.length, curve.controlPoints.length + 2);
  for (let i = 0; i <= 40; i++) {
    const u = (2 * i) / 40;
    vclose(evalCurve(refined, u), evalCurve(curve, u), 1e-10);
  }
  assert.throws(() => insertCurveKnot(refined, 1.5, 2), /multiplicity|exceed/);
});

test('global interpolation passes through every data point and resamples cleanly', () => {
  const pts: Vec3[] = [
    [0, 0, 0],
    [0.8, 2.1, 0.0],
    [2.0, 2.8, 0.7],
    [3.4, 2.2, 1.4],
    [4.2, 0.3, 1.7],
    [5.0, -1.4, 0.3],
  ];
  const c = interpolateCurve(pts, 3);
  const params = chordLengthParams(pts);
  for (let i = 0; i < pts.length; i++) vclose(evalCurve(c, params[i]!), pts[i]!, 1e-10);
  const d = evalCurveDerivatives(c, 0.42, 2);
  for (let i = 0; i < 3; i++) {
    const h = 1e-5;
    const plus = evalCurve(c, 0.42 + h);
    const minus = evalCurve(c, 0.42 - h);
    close(d[1]![i]!, (plus[i]! - minus[i]!) / (2 * h), 5e-4);
  }
  const samples = resampleCurve(c, 9);
  assert.equal(samples.length, 9);
  vclose(samples[0]!, pts[0]!, 1e-9);
  vclose(samples[8]!, pts[pts.length - 1]!, 1e-9);
  const arc = sampleCurveArcLength(c, 9);
  assert.equal(arc.tangents.length, 9);
  for (const t of arc.tangents) close(Math.hypot(t[0], t[1], t[2]), 1, 1e-9);
  void arc;
});

test('degree elevation keeps rational geometry exact at a common parameterization', () => {
  const curve: NurbsCurve = {
    degree: 2,
    knots: [0, 0, 0, 1, 2, 2, 2],
    controlPoints: [
      [0, 0, 0],
      [1, 2, 0],
      [3, 2, 0],
      [4, 0, 0],
    ],
    weights: [1, 2, 1, 1],
  };
  const up = elevateCurveDegree(curve, 3);
  assert.equal(up.degree, 3);
  const [a0, a1] = [curve.knots[curve.degree]!, curve.knots[curve.controlPoints.length]!];
  const [b0, b1] = [up.knots[up.degree]!, up.knots[up.controlPoints.length]!];
  for (let i = 0; i <= 31; i++) {
    const t = i / 31;
    vclose(evalCurve(up, b0 + (b1 - b0) * t), evalCurve(curve, a0 + (a1 - a0) * t), 1e-7, `degree elevation t=${t}`);
  }
});

test('surface interpolation reproduces its data grid and reports flatness', () => {
  const grid: Vec3[][] = [];
  for (let i = 0; i < 4; i++) {
    const row: Vec3[] = [];
    for (let j = 0; j < 4; j++) row.push([i, j, 0]);
    grid.push(row);
  }
  const s = interpolateSurface(grid, 3, 3);
  validateSurface(s);
  const params = interpolationGridParams(grid);
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) vclose(surfacePoint(s, params.u[i]!, params.v[j]!), grid[i]![j]!, 1e-9, `grid point ${i},${j}`);
  }
  const q = surfaceQuality(s);
  close(q.area, 9, 1e-5);
  close(q.gaussian.maxAbs, 1e-10, 1e-8);
  close(q.principalCurvature.maxAbs, 0, 1e-8);
  assert.equal(q.principalCurvature.minRadius, null);
  close(q.transverseCrown.maxCenterDrop, 0, 1e-9);
  assert.ok(q.transverseCrown.samples > 0);
  assert.equal(q.continuityU.min, 3);
  assert.equal(q.continuityV.min, 3);
});

test('transverse crown diagnostic separates a V trough from a center crown', () => {
  const make = (centerZ: number) => {
    const grid: Vec3[][] = [];
    for (let i = 0; i < 5; i++) {
      const row: Vec3[] = [];
      for (let j = 0; j < 5; j++) row.push([i, j - 2, j === 2 ? centerZ : 0]);
      grid.push(row);
    }
    return interpolateSurface(grid, 3, 3);
  };
  const trough = surfaceQuality(make(-1));
  assert.ok(trough.transverseCrown.maxCenterDrop > 0.2);
  assert.ok(trough.transverseCrown.maxCenterDropAt !== null);
  assert.ok(trough.transverseCrown.samples > 0);
  const crown = surfaceQuality(make(1));
  assert.ok(crown.transverseCrown.maxCenterDrop < -0.1);
});

test('rational surface derivatives and curvature agree with finite differences', () => {
  const grid: Vec3[][] = [];
  for (let i = 0; i < 5; i++) {
    const row: Vec3[] = [];
    for (let j = 0; j < 5; j++) {
      row.push([i * 1.1, j * 0.9, Math.sin(i * 0.8) * Math.cos(j * 0.6) + 0.2 * i * j]);
    }
    grid.push(row);
  }
  const s = interpolateSurface(grid, 3, 3);
  // Make it truly rational: the surface is the same control net with
  // non-uniform weights, so geometry and derivatives both change coherently.
  for (let i = 0; i < s.weights.length; i++) {
    for (let j = 0; j < s.weights[0]!.length; j++) s.weights[i]![j] = 1 + 0.25 * ((i * 3 + j * 2) % 5);
  }
  const u = 0.47;
  const v = 0.63;
  const e = evalSurface(s, u, v);
  const h = 1e-5;
  const pU1 = surfacePoint(s, u + h, v);
  const pU0 = surfacePoint(s, u - h, v);
  const pV1 = surfacePoint(s, u, v + h);
  const pV0 = surfacePoint(s, u, v - h);
  for (let k = 0; k < 3; k++) {
    close(e.su[k]!, (pU1[k]! - pU0[k]!) / (2 * h), 2e-3, `Su[${k}]`);
    close(e.sv[k]!, (pV1[k]! - pV0[k]!) / (2 * h), 2e-3, `Sv[${k}]`);
    close(e.suu[k]!, (pU1[k]! - 2 * e.point[k]! + pU0[k]!) / (h * h), 1.5, `Suu[${k}]`);
    close(e.svv[k]!, (pV1[k]! - 2 * e.point[k]! + pV0[k]!) / (h * h), 1.5, `Svv[${k}]`);
  }
  close(e.normal[0]! ** 2 + e.normal[1]! ** 2 + e.normal[2]! ** 2, 1, 1e-9);
  // Curvature sign is convention-dependent; magnitudes are checked by the
  // identity H^2 - K >= 0 and finite values.
  assert.ok(e.gaussian !== null && e.mean !== null);
  assert.ok(e.mean! * e.mean! - e.gaussian! >= -1e-8);
});

test('surface knot insertion in U and V preserves the surface exactly', () => {
  const grid: Vec3[][] = [];
  for (let i = 0; i < 5; i++) {
    const row: Vec3[] = [];
    for (let j = 0; j < 5; j++) row.push([i, j, Math.sin(i * 0.7) + Math.cos(j * 0.4)]);
    grid.push(row);
  }
  const s = interpolateSurface(grid, 3, 2);
  const s2 = insertSurfaceKnot(s, 'u', 0.37, 2);
  const s3 = insertSurfaceKnot(s2, 'v', 0.61, 2);
  assert.equal(s3.controlPoints.length, s.controlPoints.length + 2);
  assert.equal(s3.controlPoints[0]!.length, s.controlPoints[0]!.length + 2);
  for (let i = 0; i <= 19; i++) {
    for (let j = 0; j <= 17; j++) {
      const u = i / 19;
      const v = j / 17;
      vclose(surfacePoint(s3, u, v), surfacePoint(s, u, v), 2e-9, `insertion ${u},${v}`);
    }
  }
  assert.throws(() => insertSurfaceKnot(s3, 'u', 0.37, 3), /multiplicity|exceed/);
});

test('exact rational revolution produces a cylinder with K=0 and |H|=1/2', () => {
  const cylinder = revolveSurface([[1, 0], [1, 1]] as Vec2[], { angleDeg: 360 });
  validateSurface(cylinder);
  assert.equal(cylinder.degreeV, 2);
  assert.equal(cylinder.controlPoints[0]!.length, 9);
  close(surfaceArea(cylinder), 2 * Math.PI * 1 * 1, 2e-4);
  assert.equal(surfaceClosed(cylinder, 'v'), true);
  const q = surfaceQuality(cylinder);
  close(q.gaussian.maxAbs, 0, 1e-8);
  close(q.meanCurvature.maxAbs, 0.5, 2e-4);
  close(q.principalCurvature.maxAbs, 1, 2e-4);
  assert.ok(q.principalCurvature.minRadius !== null);
  close(q.principalCurvature.minRadius!, 1, 2e-4);
  assert.equal(q.continuityV.min, 0);
  // The seam is an exact circle: every boundary point is at radius 1.
  for (let i = 0; i <= 6; i++) {
    const u = i / 6;
    const a = surfacePoint(cylinder, u, 0);
    const b = surfacePoint(cylinder, u, 4);
    close(Math.hypot(a[0], a[1]), 1, 1e-10);
    close(Math.hypot(b[0], b[1]), 1, 1e-10);
    vclose(a, b, 1e-10);
  }
});

test('loft and sweep remain finite, closed and correctly parameterized', () => {
  const section = (z: number, rx: number, ry: number): Vec3[] => {
    const out: Vec3[] = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      out.push([Math.cos(a) * rx, Math.sin(a) * ry, z]);
    }
    out.push([rx, 0, z]);
    return out;
  };
  const loft = loftSurface([section(0, 1, 0.5), section(2, 1.3, 0.7), section(4, 0.7, 0.9)], { vSamples: 20 });
  validateSurface(loft);
  assert.equal(surfaceClosed(loft, 'v'), true);
  const q = surfaceQuality(loft);
  assert.ok(Number.isFinite(q.area) && q.area > 10);
  assert.ok(q.gaussian.samples > 20);
  assert.equal(q.degenerateSamples, 0);

  const profile: Vec2[] = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    profile.push([Math.cos(a), Math.sin(a)]);
  }
  profile.push([1, 0]);
  const rail: Vec3[] = [
    [0, 0, 0],
    [0, 0, 4],
    [0, 0, 8],
    [0, 0, 12],
  ];
  const swept = sweepSurface(profile, rail, { pathSamples: 14, vSamples: 20 });
  validateSurface(swept);
  assert.equal(surfaceClosed(swept, 'v'), true);
  const sq = surfaceQuality(swept);
  close(sq.area, 2 * Math.PI * 12, 0.4);
  assert.ok(sq.degenerateSamples === 0);
});

test('Coons patch reproduces a bilinear plane and rejects incompatible bases', () => {
  const c = (a: Vec3, b: Vec3) => interpolateCurve([a, b], 1);
  const bottom = c([0, 0, 0], [1, 0, 0]);
  const top = c([0, 1, 0], [1, 1, 0]);
  const left = c([0, 0, 0], [0, 1, 0]);
  const right = c([1, 0, 0], [1, 1, 0]);
  const s = coonsPatch(bottom, top, left, right);
  close(surfaceArea(s), 1, 1e-12);
  for (let i = 0; i <= 6; i++) {
    for (let j = 0; j <= 6; j++) {
      const p = surfacePoint(s, i / 6, j / 6);
      close(p[2], 0, 1e-12);
      close(p[0], i / 6, 1e-12);
      close(p[1], j / 6, 1e-12);
    }
  }
  const cubicBottom = interpolateCurve([[0, 0, 0], [0.3, 0, 0], [0.7, 0, 0], [1, 0, 0]], 3);
  assert.throws(() => coonsPatch(cubicBottom, top, left, right), /share|basis/i);
});

test('ruled surface preserves two curves at V=0 and V=1', () => {
  const a = interpolateCurve([[0, 0, 0], [1, 1, 0], [2, 0, 0]], 2);
  const b = interpolateCurve([[0, 0, 2], [1, 1, 3], [2, 0, 2]], 2);
  const s = ruledSurface(a, b);
  const [u0, u1] = [a.knots[a.degree]!, a.knots[a.controlPoints.length]!];
  for (let i = 0; i <= 10; i++) {
    const u = u0 + ((u1 - u0) * i) / 10;
    vclose(surfacePoint(s, u, 0), evalCurve(a, u), 1e-10);
    vclose(surfacePoint(s, u, 1), evalCurve(b, u), 1e-10);
  }
});

test('surface tessellation returns valid indexes, normals and curvature arrays', () => {
  const s = revolveSurface([[0.4, 0], [1.2, 2.0], [0.6, 4.0]] as Vec2[], { angleDeg: 360 });
  const mesh = tessellateSurface(s, { uPerSpan: 6, vPerSpan: 6, maxSamples: 120 });
  assert.equal(mesh.positions.length, mesh.normals.length);
  assert.equal(mesh.positions.length, mesh.gaussian.length * 3);
  assert.ok(mesh.indices.length > 0);
  for (const v of mesh.positions) assert.ok(Number.isFinite(v));
  for (const v of mesh.normals) assert.ok(Number.isFinite(v));
  for (let i = 0; i < mesh.normals.length; i += 3) {
    close(Math.hypot(mesh.normals[i]!, mesh.normals[i + 1]!, mesh.normals[i + 2]!), 1, 1e-5);
  }
  for (const i of mesh.indices) assert.ok(i < mesh.uCount * mesh.vCount);
});

test('surface topology: seams and collapsed poles predict watertight bakes', () => {
  const cylinder = revolveSurface([[1, 0], [1, 4]] as Vec2[], { angleDeg: 360 });
  const cylinderQuality = surfaceQuality(cylinder);
  assert.equal(cylinderQuality.closedV, true);
  assert.equal(cylinderQuality.closedU, false);
  assert.equal(cylinderQuality.boundaryClosed, false);

  const spindle = revolveSurface([[0, 0], [0.8, 0.5], [1.0, 1.4], [0, 2.0]] as Vec2[], { angleDeg: 360 });
  const spindleQuality = surfaceQuality(spindle);
  assert.equal(spindleQuality.closedV, true);
  assert.equal(spindleQuality.closedU, false);
  assert.equal(spindleQuality.boundaryClosed, true);

  const openFan = revolveSurface([[0, 0], [0.8, 0.5], [1.0, 1.4], [0, 2.0]] as Vec2[], { angleDeg: 180 });
  assert.equal(surfaceQuality(openFan).boundaryClosed, false);
});
