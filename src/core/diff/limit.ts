/**
 * N3-d/N3-e/N3-f limit-map derivatives (positions, tangents and interior unit normals).
 *
 * Limit positions are linear in cage vertices. `limitPositionGradient`
 * distributes an upstream limit-point gradient through the exact one-ring
 * stencil; a non-quad Catmull-Clark stencil is pulled back through one
 * Catmull-Clark refinement step. `limitNormalGradient` additionally applies
 * the normalized cross-product derivative through the exact tangent stencils.
 * The normal orientation sign is treated as fixed; tangent derivatives retain
 * the tangent mask's sign convention (targets are direction-sensitive).
 * Boundary normals/tangents, crease tags and adaptive topology remain outside
 * this module.
 */

import { catmullClarkStep } from '../subdivision/catmull-clark.js';
import { evaluateLimit, limitPosition, limitPositionStencil, limitTangentStencil } from '../subdivision/limit.js';
import type { PolygonMesh, SubdivisionScheme } from '../subdivision/types.js';
import { cross, dot, len, type Vec3 } from '../math.js';
import { pullbackCatmullClarkStep } from './subdivision.js';

function zeros(count: number): Vec3[] {
  return Array.from({ length: count }, () => [0, 0, 0] as Vec3);
}

function addScaled(target: Vec3, source: Vec3, scale: number): void {
  target[0] += source[0] * scale;
  target[1] += source[1] * scale;
  target[2] += source[2] * scale;
}

/** Gradient of one limit position with respect to the current cage vertices. */
export function limitPositionGradient(
  mesh: PolygonMesh,
  scheme: SubdivisionScheme,
  vertex: number,
  upstream: Vec3,
): Vec3[] {
  const stencil = limitPositionStencil(mesh, scheme, vertex);
  const workingMesh = stencil.needsRefine ? catmullClarkStep(mesh) : mesh;
  const gradient = zeros(workingMesh.vertices.length);
  for (const term of stencil.terms) addScaled(gradient[term.vertex]!, upstream, term.weight);
  if (stencil.needsRefine) return pullbackCatmullClarkStep(mesh, gradient);
  return gradient;
}

/**
 * Gradient of a unit limit normal with respect to the current cage vertices.
 * The normal's orientation (the sign chosen from the cage winding) is treated
 * as fixed; boundary vertices use the one-sided masks and work as well;
 * degenerate normals return null.
 */
export function limitNormalGradient(
  mesh: PolygonMesh,
  scheme: SubdivisionScheme,
  vertex: number,
  upstream: Vec3,
): Vec3[] | null {
  if (!upstream.every(Number.isFinite)) throw new Error('limit normal upstream gradient must be finite');
  const stencil = limitTangentStencil(mesh, scheme, vertex);
  if (!stencil) return null;
  const evaluation = evaluateLimit(mesh, scheme, vertex);
  if (!evaluation.normal || !evaluation.tangents) return null;
  const workingMesh = stencil.needsRefine ? catmullClarkStep(mesh) : mesh;
  const t1: Vec3 = [0, 0, 0];
  const t2: Vec3 = [0, 0, 0];
  for (const term of stencil.t1) addScaled(t1, workingMesh.vertices[term.vertex]!, term.weight);
  for (const term of stencil.t2) addScaled(t2, workingMesh.vertices[term.vertex]!, term.weight);
  const raw = cross(t1, t2);
  const rawLength = len(raw);
  if (!(rawLength > 1e-14)) return null;
  const sign = dot(raw, evaluation.normal) < 0 ? -1 : 1;
  const normal = evaluation.normal;
  const normalUpstream = dot(normal, upstream);
  const gRaw: Vec3 = [
    (upstream[0] - normal[0] * normalUpstream) / rawLength,
    (upstream[1] - normal[1] * normalUpstream) / rawLength,
    (upstream[2] - normal[2] * normalUpstream) / rawLength,
  ];
  const gT1 = cross(t2, gRaw);
  const gT2 = cross(gRaw, t1);
  const gradient = zeros(workingMesh.vertices.length);
  for (const term of stencil.t1) addScaled(gradient[term.vertex]!, gT1, sign * term.weight);
  for (const term of stencil.t2) addScaled(gradient[term.vertex]!, gT2, sign * term.weight);
  if (stencil.needsRefine) return pullbackCatmullClarkStep(mesh, gradient);
  return gradient;
}

export type LimitTangentIndex = 1 | 2;

/**
 * Gradient of dot(raw limit tangent t_i, upstream) with respect to the current
 * cage vertices. The raw tangent is the linear limit tangent mask, not a unit
 * vector; boundary vertices use the one-sided masks. Like the normal gradient, non-quad
 * Catmull-Clark cages are pulled back through one exact refinement step.
 */
export function limitTangentGradient(
  mesh: PolygonMesh,
  scheme: SubdivisionScheme,
  vertex: number,
  tangent: LimitTangentIndex,
  upstream: Vec3,
): Vec3[] | null {
  if (!upstream.every(Number.isFinite)) throw new Error('limit tangent upstream gradient must be finite');
  const stencil = limitTangentStencil(mesh, scheme, vertex);
  if (!stencil) return null;
  const workingMesh = stencil.needsRefine ? catmullClarkStep(mesh) : mesh;
  const gradient = zeros(workingMesh.vertices.length);
  const terms = tangent === 1 ? stencil.t1 : stencil.t2;
  for (const term of terms) addScaled(gradient[term.vertex]!, upstream, term.weight);
  if (stencil.needsRefine) return pullbackCatmullClarkStep(mesh, gradient);
  return gradient;
}

/**
 * Gradient of dot(unit(raw limit tangent t_i), upstream) with respect to the
 * current cage vertices. Returns null when the raw tangent is degenerate; both
 * interior and boundary vertices are supported. The target orientation follows the tangent mask's
 * existing sign convention (it is not sign-invariant).
 */
export function limitUnitTangentGradient(
  mesh: PolygonMesh,
  scheme: SubdivisionScheme,
  vertex: number,
  tangent: LimitTangentIndex,
  upstream: Vec3,
): Vec3[] | null {
  if (!upstream.every(Number.isFinite)) throw new Error('limit unit-tangent upstream gradient must be finite');
  const stencil = limitTangentStencil(mesh, scheme, vertex);
  if (!stencil) return null;
  const evaluation = evaluateLimit(mesh, scheme, vertex);
  const rawTangent = evaluation.tangents?.[tangent === 1 ? 0 : 1];
  if (!rawTangent) return null;
  const rawLength = len(rawTangent);
  if (!(rawLength > 1e-14)) return null;
  const unit: Vec3 = [rawTangent[0] / rawLength, rawTangent[1] / rawLength, rawTangent[2] / rawLength];
  const projection = dot(unit, upstream);
  const gRaw: Vec3 = [
    (upstream[0] - unit[0] * projection) / rawLength,
    (upstream[1] - unit[1] * projection) / rawLength,
    (upstream[2] - unit[2] * projection) / rawLength,
  ];
  const workingMesh = stencil.needsRefine ? catmullClarkStep(mesh) : mesh;
  const gradient = zeros(workingMesh.vertices.length);
  const terms = tangent === 1 ? stencil.t1 : stencil.t2;
  for (const term of terms) addScaled(gradient[term.vertex]!, gRaw, term.weight);
  if (stencil.needsRefine) return pullbackCatmullClarkStep(mesh, gradient);
  return gradient;
}

export interface LimitTangentSample {
  vertex: number;
  /** Which exact limit tangent mask vector (t1 or t2) to fit. */
  tangent: LimitTangentIndex;
  /** Direction target; normalized before use. Orientation follows the tangent mask convention. */
  target: Vec3;
  weight?: number;
}

export interface LimitTangentFitEvaluation {
  value: number;
  gradient: Vec3[];
  sampleCount: number;
}

/**
 * Fit unit limit tangent directions with
 *   E = 1/2 sum_i w_i || unit(t_{s_i}(P)) - target_i ||^2.
 * Targets are normalized direction vectors in the tangent mask's sign
 * convention. Boundary vertices and degenerate tangents are rejected.
 */
export function subdLimitTangentFitGradient(
  mesh: PolygonMesh,
  scheme: SubdivisionScheme,
  samples: readonly LimitTangentSample[],
): LimitTangentFitEvaluation {
  const gradient = zeros(mesh.vertices.length);
  let value = 0;
  for (const sample of samples) {
    const { vertex, tangent, target } = sample;
    const weight = sample.weight ?? 1;
    if (!Number.isFinite(weight) || weight < 0) throw new Error('limit tangent-fit weight must be finite and non-negative');
    if (!Array.isArray(target) || target.length !== 3 || target.some((component) => !Number.isFinite(component))) {
      throw new Error('limit tangent-fit target must be a finite [x,y,z] triple');
    }
    const targetLength = Math.hypot(target[0], target[1], target[2]);
    if (!(targetLength > 1e-12)) throw new Error('limit tangent-fit target must be non-zero');
    const targetUnit: Vec3 = [target[0] / targetLength, target[1] / targetLength, target[2] / targetLength];
    if (weight === 0) continue;
    const evaluation = evaluateLimit(mesh, scheme, vertex);
    const rawTangent = evaluation.tangents?.[tangent === 1 ? 0 : 1];
    if (!rawTangent) throw new Error(`limit tangent is not defined for vertex ${vertex} (boundary or degenerate)`);
    const length = len(rawTangent);
    if (!(length > 1e-14)) throw new Error(`limit tangent is not defined for vertex ${vertex} (boundary or degenerate)`);
    const unit: Vec3 = [rawTangent[0] / length, rawTangent[1] / length, rawTangent[2] / length];
    const residual: Vec3 = [unit[0] - targetUnit[0], unit[1] - targetUnit[1], unit[2] - targetUnit[2]];
    value += 0.5 * weight * dot(residual, residual);
    const gradientAtTangent: Vec3 = [residual[0] * weight, residual[1] * weight, residual[2] * weight];
    const contribution = limitUnitTangentGradient(mesh, scheme, vertex, tangent, gradientAtTangent);
    if (!contribution) throw new Error(`limit tangent gradient is not defined for vertex ${vertex}`);
    for (let i = 0; i < gradient.length; i++) addScaled(gradient[i]!, contribution[i]!, 1);
  }
  return { value, gradient, sampleCount: samples.length };
}

export interface LimitPointSample {
  vertex: number;
  target: Vec3;
  weight?: number;
}

export interface LimitPointFitEvaluation {
  value: number;
  gradient: Vec3[];
  sampleCount: number;
}

/**
 * Point-fit energy on smooth limit positions:
 *   E = 1/2 sum_i w_i || limit(P, v_i) - target_i ||^2.
 * The returned gradient is with respect to the current cage vertices.
 */
export function subdLimitPointFitGradient(
  mesh: PolygonMesh,
  scheme: SubdivisionScheme,
  samples: readonly LimitPointSample[],
): LimitPointFitEvaluation {
  const gradient = zeros(mesh.vertices.length);
  let value = 0;
  for (const sample of samples) {
    const { vertex, target } = sample;
    const weight = sample.weight ?? 1;
    if (!Number.isFinite(weight) || weight < 0) throw new Error('limit point-fit weight must be finite and non-negative');
    if (!Array.isArray(target) || target.length !== 3 || target.some((component) => !Number.isFinite(component))) {
      throw new Error('limit point-fit target must be a finite [x,y,z] triple');
    }
    const position = limitPosition(mesh, scheme, vertex);
    const residual: Vec3 = [position[0] - target[0], position[1] - target[1], position[2] - target[2]];
    value += 0.5 * weight * (residual[0] * residual[0] + residual[1] * residual[1] + residual[2] * residual[2]);
    if (weight === 0) continue;
    const upstream: Vec3 = [residual[0] * weight, residual[1] * weight, residual[2] * weight];
    const contribution = limitPositionGradient(mesh, scheme, vertex, upstream);
    for (let i = 0; i < gradient.length; i++) addScaled(gradient[i]!, contribution[i]!, 1);
  }
  return { value, gradient, sampleCount: samples.length };
}


export interface LimitNormalSample {
  vertex: number;
  /** Direction target; normalized before use. */
  target: Vec3;
  weight?: number;
}

export interface LimitNormalFitEvaluation {
  value: number;
  gradient: Vec3[];
  sampleCount: number;
}

/**
 * Fit limit normals to target directions with E = 1/2 sum w ||n - t||^2.
 * Boundary vertices are supported through the one-sided normal/tangent masks.
 * Degenerate normals are rejected.
 */
export function subdLimitNormalFitGradient(
  mesh: PolygonMesh,
  scheme: SubdivisionScheme,
  samples: readonly LimitNormalSample[],
): LimitNormalFitEvaluation {
  const gradient = zeros(mesh.vertices.length);
  let value = 0;
  for (const sample of samples) {
    const { vertex, target } = sample;
    const weight = sample.weight ?? 1;
    if (!Number.isFinite(weight) || weight < 0) throw new Error('limit normal-fit weight must be finite and non-negative');
    if (!Array.isArray(target) || target.length !== 3 || target.some((component) => !Number.isFinite(component))) {
      throw new Error('limit normal-fit target must be a finite [x,y,z] triple');
    }
    const targetLength = Math.hypot(target[0], target[1], target[2]);
    if (!(targetLength > 1e-12)) throw new Error('limit normal-fit target must be non-zero');
    const targetUnit: Vec3 = [target[0] / targetLength, target[1] / targetLength, target[2] / targetLength];
    if (weight === 0) continue;
    const evaluation = evaluateLimit(mesh, scheme, vertex);
    if (!evaluation.normal) throw new Error(`limit normal is not defined for vertex ${vertex} (boundary or degenerate)`);
    const residual: Vec3 = [
      evaluation.normal[0] - targetUnit[0],
      evaluation.normal[1] - targetUnit[1],
      evaluation.normal[2] - targetUnit[2],
    ];
    value += 0.5 * weight * dot(residual, residual);
    const gradientAtNormal: Vec3 = [residual[0] * weight, residual[1] * weight, residual[2] * weight];
    const contribution = limitNormalGradient(mesh, scheme, vertex, gradientAtNormal);
    if (!contribution) throw new Error(`limit normal gradient is not defined for vertex ${vertex}`);
    for (let i = 0; i < gradient.length; i++) addScaled(gradient[i]!, contribution[i]!, 1);
  }
  return { value, gradient, sampleCount: samples.length };
}
