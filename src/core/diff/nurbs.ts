/**
 * Analytic gradients for rational NURBS objectives (N3-a).
 *
 * These routines hold the knot vectors, degrees and control-net topology fixed
 * and differentiate with respect to control-point positions and, where
 * supported, rational weights. Quadrature nodes are explicit; no finite
 * differences are used by the production code.
 */

import { basisFunctionDerivatives1, basisFunctions, findKnotSpan } from '../nurbs/basis.js';
import {
  surfaceDomainU,
  surfaceDomainV,
  validateSurface,
  type NurbsSurface,
} from '../nurbs/surface.js';
import { cross, dot, EPS, isFiniteNumber, isVec3, len, type Vec3 } from '../math.js';
import { NonDifferentiableError } from '../errors.js';
import type { DiffEvaluation, DiffGradient, NurbsObjective } from './types.js';

export interface NurbsPointFitSample {
  u: number;
  v: number;
  target: Vec3;
  /** Optional non-negative sample weight (default 1). */
  weight?: number;
}

export interface NurbsQuadratureNode {
  u: number;
  v: number;
  /** Integration weight on parameter space. */
  weight: number;
}

export interface NurbsQuadratureOptions {
  /** Gauss-Legendre nodes per nonzero knot span and direction (1..3). */
  perSpan?: 1 | 2 | 3;
  /** Explicit tensor-product quadrature nodes; overrides perSpan. */
  nodes?: NurbsQuadratureNode[];
}

interface LocalBasis {
  iuStart: number;
  ivStart: number;
  value: number[][];
  du: number[][];
  dv: number[][];
  /** Unweighted tensor basis values N_i * M_j. */
  unweighted: number[][];
  homogeneous: number;
}

function checkParameter(surface: NurbsSurface, u: number, v: number): void {
  if (!isFiniteNumber(u) || !isFiniteNumber(v)) throw new RangeError('NURBS parameter must be finite');
  const [u0, u1] = surfaceDomainU(surface);
  const [v0, v1] = surfaceDomainV(surface);
  const tol = 1e-12 * Math.max(1, Math.abs(u1 - u0), Math.abs(v1 - v0));
  if (u < u0 - tol || u > u1 + tol || v < v0 - tol || v > v1 + tol) {
    throw new RangeError(`NURBS parameter (${u}, ${v}) is outside domain [${u0}, ${u1}] × [${v0}, ${v1}]`);
  }
}

function localBasis(surface: NurbsSurface, u: number, v: number): LocalBasis {
  checkParameter(surface, u, v);
  const p = surface.degreeU;
  const q = surface.degreeV;
  const nu = surface.controlPoints.length;
  const nv = surface.controlPoints[0]!.length;
  const spanU = findKnotSpan(nu - 1, p, u, surface.knotsU);
  const spanV = findKnotSpan(nv - 1, q, v, surface.knotsV);
  const N = basisFunctions(spanU, u, p, surface.knotsU);
  const dN = basisFunctionDerivatives1(spanU, u, p, surface.knotsU);
  const M = basisFunctions(spanV, v, q, surface.knotsV);
  const dM = basisFunctionDerivatives1(spanV, v, q, surface.knotsV);
  const iuStart = spanU - p;
  const ivStart = spanV - q;
  const value = Array.from({ length: p + 1 }, () => new Array<number>(q + 1).fill(0));
  const du = Array.from({ length: p + 1 }, () => new Array<number>(q + 1).fill(0));
  const dv = Array.from({ length: p + 1 }, () => new Array<number>(q + 1).fill(0));
  const unweighted = Array.from({ length: p + 1 }, () => new Array<number>(q + 1).fill(0));
  let homogeneous = 0;
  let homogeneousU = 0;
  let homogeneousV = 0;
  for (let i = 0; i <= p; i++) {
    for (let j = 0; j <= q; j++) {
      const a = N[i]! * M[j]!;
      const w = surface.weights[iuStart + i]![ivStart + j]!;
      homogeneous += a * w;
      homogeneousU += dN[i]! * M[j]! * w;
      homogeneousV += N[i]! * dM[j]! * w;
    }
  }
  if (!(homogeneous > 0) || !Number.isFinite(homogeneous)) {
    throw new NonDifferentiableError('NURBS rational denominator is zero or invalid at this sample');
  }
  for (let i = 0; i <= p; i++) {
    for (let j = 0; j <= q; j++) {
      const a = N[i]! * M[j]!;
      const aU = dN[i]! * M[j]!;
      const aV = N[i]! * dM[j]!;
      const w = surface.weights[iuStart + i]![ivStart + j]!;
      const valueIJ = (a * w) / homogeneous;
      unweighted[i]![j] = a;
      value[i]![j] = valueIJ;
      du[i]![j] = (aU * w) / homogeneous - valueIJ * (homogeneousU / homogeneous);
      dv[i]![j] = (aV * w) / homogeneous - valueIJ * (homogeneousV / homogeneous);
    }
  }
  return { iuStart, ivStart, value, du, dv, unweighted, homogeneous };
}

export interface NurbsLocalControlSensitivity {
  i: number;
  j: number;
  /** dS/dP_ij = value * I for each coordinate axis. */
  value: number;
}

export interface NurbsLocalWeightSensitivity {
  i: number;
  j: number;
  /** dS/dw_ij at fixed control points. */
  vector: Vec3;
}

export interface NurbsPositionSensitivity {
  point: Vec3;
  derivatives: { u: Vec3; v: Vec3 };
  controlBasis: NurbsLocalControlSensitivity[];
  weightSensitivity: NurbsLocalWeightSensitivity[];
  homogeneous: number;
}

function zeroControlGradient(surface: NurbsSurface): Vec3[][] {
  return surface.controlPoints.map((row) => row.map(() => [0, 0, 0] as Vec3));
}

function zeroWeightGradient(surface: NurbsSurface): number[][] {
  return surface.weights.map((row) => row.map(() => 0));
}

function assertSampleWeights(samples: NurbsPointFitSample[]): void {
  if (samples.length === 0) throw new Error('point-fit objective needs at least one sample');
  for (const sample of samples) {
    if (!isVec3(sample.target)) throw new Error('point-fit target must be a finite [x,y,z] triple');
    if (sample.weight !== undefined && (!Number.isFinite(sample.weight) || sample.weight < 0)) {
      throw new Error('point-fit sample weight must be finite and non-negative');
    }
  }
}

function samplePoint(surface: NurbsSurface, local: LocalBasis): Vec3 {
  const point: Vec3 = [0, 0, 0];
  for (let i = 0; i < local.value.length; i++) {
    for (let j = 0; j < local.value[i]!.length; j++) {
      const p = surface.controlPoints[local.iuStart + i]![local.ivStart + j]!;
      const r = local.value[i]![j]!;
      point[0] += r * p[0];
      point[1] += r * p[1];
      point[2] += r * p[2];
    }
  }
  return point;
}

/** Point-fit loss 1/2 Σ α_k |S(u_k,v_k) - target_k|² with control and weight gradients. */
export function nurbsPointFitGradient(surface: NurbsSurface, samples: NurbsPointFitSample[]): DiffEvaluation {
  validateSurface(surface);
  assertSampleWeights(samples);
  const controlGradient = zeroControlGradient(surface);
  const weightGradient = zeroWeightGradient(surface);
  let value = 0;
  for (const sample of samples) {
    const alpha = sample.weight ?? 1;
    const local = localBasis(surface, sample.u, sample.v);
    const point = samplePoint(surface, local);
    const residual: Vec3 = [
      point[0] - sample.target[0],
      point[1] - sample.target[1],
      point[2] - sample.target[2],
    ];
    value += 0.5 * alpha * dot(residual, residual);
    for (let i = 0; i < local.value.length; i++) {
      for (let j = 0; j < local.value[i]!.length; j++) {
        const r = local.value[i]![j]!;
        const grad = controlGradient[local.iuStart + i]![local.ivStart + j]!;
        grad[0] += alpha * r * residual[0];
        grad[1] += alpha * r * residual[1];
        grad[2] += alpha * r * residual[2];
        const p = surface.controlPoints[local.iuStart + i]![local.ivStart + j]!;
        const dSdw = local.unweighted[i]![j]! / local.homogeneous;
        const interior: Vec3 = [p[0] - point[0], p[1] - point[1], p[2] - point[2]];
        weightGradient[local.iuStart + i]![local.ivStart + j]! += alpha * dSdw * dot(interior, residual);
      }
    }
  }
  return {
    value,
    gradient: { controlPoints: controlGradient, weights: weightGradient },
    method: 'analytic',
    differentiable: true,
  };
}

function gaussLegendre(order: 1 | 2 | 3): Array<[number, number]> {
  if (order === 1) return [[0, 2]];
  if (order === 2) {
    const a = 1 / Math.sqrt(3);
    return [[-a, 1], [a, 1]];
  }
  const a = Math.sqrt(3 / 5);
  return [[-a, 5 / 9], [0, 8 / 9], [a, 5 / 9]];
}

function spanIntervals(knots: readonly number[], degree: number, controlCount: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = degree; i < controlCount; i++) {
    const a = knots[i]!;
    const b = knots[i + 1]!;
    if (b - a > EPS) out.push([a, b]);
  }
  return out;
}

/** Tensor-product Gauss-Legendre quadrature over all nonzero knot spans. */
export function gaussNurbsQuadrature(surface: NurbsSurface, perSpan: 1 | 2 | 3 = 2): NurbsQuadratureNode[] {
  validateSurface(surface);
  const nu = surface.controlPoints.length;
  const nv = surface.controlPoints[0]!.length;
  const order = gaussLegendre(perSpan);
  const uSpans = spanIntervals(surface.knotsU, surface.degreeU, nu);
  const vSpans = spanIntervals(surface.knotsV, surface.degreeV, nv);
  const nodes: NurbsQuadratureNode[] = [];
  for (const [u0, u1] of uSpans) {
    const uMid = (u0 + u1) / 2;
    const uHalf = (u1 - u0) / 2;
    for (const [v0, v1] of vSpans) {
      const vMid = (v0 + v1) / 2;
      const vHalf = (v1 - v0) / 2;
      for (const [xu, wu] of order) {
        for (const [xv, wv] of order) {
          nodes.push({ u: uMid + uHalf * xu, v: vMid + vHalf * xv, weight: uHalf * wu * vHalf * wv });
        }
      }
    }
  }
  return nodes;
}

function validateQuadrature(nodes: NurbsQuadratureNode[]): void {
  if (nodes.length === 0) throw new Error('quadrature needs at least one node');
  for (const node of nodes) {
    if (!Number.isFinite(node.weight) || node.weight < 0) throw new Error('quadrature weights must be finite and non-negative');
  }
}

function derivativeVectors(surface: NurbsSurface, local: LocalBasis): { su: Vec3; sv: Vec3 } {
  const su: Vec3 = [0, 0, 0];
  const sv: Vec3 = [0, 0, 0];
  for (let i = 0; i < local.du.length; i++) {
    for (let j = 0; j < local.du[i]!.length; j++) {
      const p = surface.controlPoints[local.iuStart + i]![local.ivStart + j]!;
      const du = local.du[i]![j]!;
      const dv = local.dv[i]![j]!;
      su[0] += du * p[0];
      su[1] += du * p[1];
      su[2] += du * p[2];
      sv[0] += dv * p[0];
      sv[1] += dv * p[1];
      sv[2] += dv * p[2];
    }
  }
  return { su, sv };
}

/**
 * Exact first-order position sensitivity at one parameter sample.
 * Control-point sensitivities are scalar rational-basis weights; weight
 * sensitivities are 3-vectors. Only the local support is returned.
 */
export function nurbsPositionSensitivity(surface: NurbsSurface, u: number, v: number): NurbsPositionSensitivity {
  validateSurface(surface);
  const local = localBasis(surface, u, v);
  const point = samplePoint(surface, local);
  const { su, sv } = derivativeVectors(surface, local);
  const controlBasis: NurbsLocalControlSensitivity[] = [];
  const weightSensitivity: NurbsLocalWeightSensitivity[] = [];
  for (let i = 0; i < local.value.length; i++) {
    for (let j = 0; j < local.value[i]!.length; j++) {
      const gi = local.iuStart + i;
      const gj = local.ivStart + j;
      controlBasis.push({ i: gi, j: gj, value: local.value[i]![j]! });
      const p = surface.controlPoints[gi]![gj]!;
      const scale = local.unweighted[i]![j]! / local.homogeneous;
      weightSensitivity.push({
        i: gi,
        j: gj,
        vector: [scale * (p[0] - point[0]), scale * (p[1] - point[1]), scale * (p[2] - point[2])],
      });
    }
  }
  return { point, derivatives: { u: su, v: sv }, controlBasis, weightSensitivity, homogeneous: local.homogeneous };
}

/** Membrane (Dirichlet) energy 1/2 ∫ (|S_u|² + |S_v|²) du dv, control gradients only. */
export function nurbsMembraneGradient(surface: NurbsSurface, nodes: NurbsQuadratureNode[]): DiffEvaluation {
  validateSurface(surface);
  validateQuadrature(nodes);
  const controlGradient = zeroControlGradient(surface);
  let value = 0;
  for (const node of nodes) {
    const local = localBasis(surface, node.u, node.v);
    const { su, sv } = derivativeVectors(surface, local);
    value += 0.5 * node.weight * (dot(su, su) + dot(sv, sv));
    for (let i = 0; i < local.du.length; i++) {
      for (let j = 0; j < local.du[i]!.length; j++) {
        const grad = controlGradient[local.iuStart + i]![local.ivStart + j]!;
        const du = local.du[i]![j]!;
        const dv = local.dv[i]![j]!;
        grad[0] += node.weight * (du * su[0] + dv * sv[0]);
        grad[1] += node.weight * (du * su[1] + dv * sv[1]);
        grad[2] += node.weight * (du * su[2] + dv * sv[2]);
      }
    }
  }
  return {
    value,
    gradient: { controlPoints: controlGradient, weights: null },
    method: 'analytic',
    differentiable: true,
  };
}

/** Surface-area energy ∫ |S_u × S_v| du dv; rejects zero-Jacobian quadrature points. */
export function nurbsAreaGradient(surface: NurbsSurface, nodes: NurbsQuadratureNode[]): DiffEvaluation {
  validateSurface(surface);
  validateQuadrature(nodes);
  const controlGradient = zeroControlGradient(surface);
  let value = 0;
  for (const node of nodes) {
    const local = localBasis(surface, node.u, node.v);
    const { su, sv } = derivativeVectors(surface, local);
    const normalRaw = cross(su, sv);
    const jacobian = len(normalRaw);
    if (jacobian <= EPS) {
      throw new NonDifferentiableError(`surface area is not differentiable at degenerate sample (${node.u}, ${node.v})`);
    }
    const normal: Vec3 = [normalRaw[0] / jacobian, normalRaw[1] / jacobian, normalRaw[2] / jacobian];
    value += node.weight * jacobian;
    const svCrossN = cross(sv, normal);
    const nCrossSu = cross(normal, su);
    for (let i = 0; i < local.du.length; i++) {
      for (let j = 0; j < local.du[i]!.length; j++) {
        const grad = controlGradient[local.iuStart + i]![local.ivStart + j]!;
        const du = local.du[i]![j]!;
        const dv = local.dv[i]![j]!;
        grad[0] += node.weight * (du * svCrossN[0] + dv * nCrossSu[0]);
        grad[1] += node.weight * (du * svCrossN[1] + dv * nCrossSu[1]);
        grad[2] += node.weight * (du * svCrossN[2] + dv * nCrossSu[2]);
      }
    }
  }
  return {
    value,
    gradient: { controlPoints: controlGradient, weights: null },
    method: 'analytic',
    differentiable: true,
  };
}

/** Build a fixed-topology point-fit objective with a uniform loss/gradient entry point. */
export function pointFitObjective(samples: NurbsPointFitSample[]): NurbsObjective {
  return {
    id: 'nurbs.point-fit',
    method: 'analytic',
    weightGradientAvailable: true,
    evaluate: (surface) => nurbsPointFitGradient(surface, samples),
  };
}

/** Build a fixed-topology membrane objective over explicit or generated quadrature. */
export function membraneObjective(options: NurbsQuadratureOptions = {}): NurbsObjective {
  return {
    id: 'nurbs.membrane',
    method: 'analytic',
    weightGradientAvailable: false,
    evaluate: (surface) => {
      const nodes = options.nodes ?? gaussNurbsQuadrature(surface, options.perSpan ?? 2);
      return nurbsMembraneGradient(surface, nodes);
    },
  };
}

/** Build a fixed-topology surface-area objective over explicit or generated quadrature. */
export function areaObjective(options: NurbsQuadratureOptions = {}): NurbsObjective {
  return {
    id: 'nurbs.area',
    method: 'analytic',
    weightGradientAvailable: false,
    evaluate: (surface) => {
      const nodes = options.nodes ?? gaussNurbsQuadrature(surface, options.perSpan ?? 2);
      return nurbsAreaGradient(surface, nodes);
    },
  };
}
