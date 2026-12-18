/**
 * N3-f: fixed-topology L-BFGS fitting to smooth SubD limit maps.
 *
 * This optimizer combines the N3-d limit-position energy, the N3-e
 * limit-normal energy and the N3-f unit-tangent energy. Positions are linear in
 * cage vertices; interior and one-sided boundary normal/tangent masks come from
 * the exact tangent stencils. Crease tags, semi-sharp rules and adaptive
 * topology are not handled. The cage topology is fixed for the whole
 * run. Tangent targets are direction-sensitive (they follow the tangent-mask
 * sign convention).
 */

import { buildPolygonTopology } from '../subdivision/topology.js';
import type { PolygonMesh, SubdivisionScheme } from '../subdivision/types.js';
import type { Vec3 } from '../math.js';
import {
  subdLimitNormalFitGradient,
  subdLimitPointFitGradient,
  subdLimitTangentFitGradient,
  type LimitNormalFitEvaluation,
  type LimitNormalSample,
  type LimitPointFitEvaluation,
  type LimitPointSample,
  type LimitTangentFitEvaluation,
  type LimitTangentSample,
} from './limit.js';
import { minimizeLbfgs, type LbfgsOptions, type LbfgsResult } from './optimize.js';

export interface SubdLimitFitObjectiveOptions {
  scheme: SubdivisionScheme;
  points?: readonly LimitPointSample[];
  normals?: readonly LimitNormalSample[];
  tangents?: readonly LimitTangentSample[];
  /** Multiplier on the limit point-fit energy. Default 1. */
  pointWeight?: number;
  /** Multiplier on the limit normal-fit energy. Default 1. */
  normalWeight?: number;
  /** Multiplier on the interior unit-tangent fit energy. Default 1. */
  tangentWeight?: number;
}

export interface SubdLimitFitObjective {
  /** pointWeight * pointValue + normalWeight * normalValue + tangentWeight * tangentValue. */
  value: number;
  gradient: Vec3[];
  /** Raw, unweighted point-fit energy (0 when not evaluated). */
  pointValue: number;
  /** Raw, unweighted normal-fit energy (0 when not evaluated). */
  normalValue: number;
  /** Raw, unweighted unit-tangent fit energy (0 when not evaluated). */
  tangentValue: number;
  pointWeight: number;
  normalWeight: number;
  tangentWeight: number;
  pointSampleCount: number;
  normalSampleCount: number;
  tangentSampleCount: number;
}

export interface SubdLimitFitMetrics {
  value: number;
  gradientNorm: number;
  pointValue: number;
  normalValue: number;
  tangentValue: number;
}

export interface SubdLimitFitResult {
  mesh: PolygonMesh;
  lbfgs: LbfgsResult;
  initial: SubdLimitFitMetrics;
  final: SubdLimitFitMetrics;
  pointSamples: number;
  normalSamples: number;
  tangentSamples: number;
}

function addScaled(target: Vec3, source: Vec3, scale: number): void {
  target[0] += source[0] * scale;
  target[1] += source[1] * scale;
  target[2] += source[2] * scale;
}

function checkWeight(value: number | undefined, label: string): number {
  const weight = value ?? 1;
  if (!Number.isFinite(weight) || weight < 0) throw new Error(`${label} must be finite and non-negative`);
  return weight;
}

/** Evaluate the combined weighted limit-fit energy and its cage gradient. */
export function subdLimitFitObjective(
  mesh: PolygonMesh,
  options: SubdLimitFitObjectiveOptions,
): SubdLimitFitObjective {
  const pointWeight = checkWeight(options.pointWeight, 'pointWeight');
  const normalWeight = checkWeight(options.normalWeight, 'normalWeight');
  const tangentWeight = checkWeight(options.tangentWeight, 'tangentWeight');
  const points = options.points ?? [];
  const normals = options.normals ?? [];
  const tangents = options.tangents ?? [];
  const usePoints = pointWeight > 0 && points.length > 0;
  const useNormals = normalWeight > 0 && normals.length > 0;
  const useTangents = tangentWeight > 0 && tangents.length > 0;
  if (!usePoints && !useNormals && !useTangents) {
    throw new Error('limit-fit objective needs at least one point, normal or tangent sample with positive weight');
  }
  const gradient = Array.from({ length: mesh.vertices.length }, () => [0, 0, 0] as Vec3);
  let pointValue = 0;
  let normalValue = 0;
  let tangentValue = 0;
  let value = 0;
  if (usePoints) {
    const point: LimitPointFitEvaluation = subdLimitPointFitGradient(mesh, options.scheme, points);
    pointValue = point.value;
    value += pointWeight * pointValue;
    for (let i = 0; i < gradient.length; i++) addScaled(gradient[i]!, point.gradient[i]!, pointWeight);
  }
  if (useNormals) {
    const normal: LimitNormalFitEvaluation = subdLimitNormalFitGradient(mesh, options.scheme, normals);
    normalValue = normal.value;
    value += normalWeight * normalValue;
    for (let i = 0; i < gradient.length; i++) addScaled(gradient[i]!, normal.gradient[i]!, normalWeight);
  }
  if (useTangents) {
    const tangent: LimitTangentFitEvaluation = subdLimitTangentFitGradient(mesh, options.scheme, tangents);
    tangentValue = tangent.value;
    value += tangentWeight * tangentValue;
    for (let i = 0; i < gradient.length; i++) addScaled(gradient[i]!, tangent.gradient[i]!, tangentWeight);
  }
  return {
    value,
    gradient,
    pointValue,
    normalValue,
    tangentValue,
    pointWeight,
    normalWeight,
    tangentWeight,
    pointSampleCount: usePoints ? points.length : 0,
    normalSampleCount: useNormals ? normals.length : 0,
    tangentSampleCount: useTangents ? tangents.length : 0,
  };
}

function flattenVertices(vertices: readonly Vec3[]): number[] {
  const flat = new Array<number>(vertices.length * 3);
  for (let i = 0; i < vertices.length; i++) {
    flat[i * 3] = vertices[i]![0];
    flat[i * 3 + 1] = vertices[i]![1];
    flat[i * 3 + 2] = vertices[i]![2];
  }
  return flat;
}

function verticesFromFlat(flat: readonly number[], vertexCount: number): Vec3[] {
  return Array.from({ length: vertexCount }, (_, index) => [
    flat[index * 3]!,
    flat[index * 3 + 1]!,
    flat[index * 3 + 2]!,
  ] as Vec3);
}

function withVertices(mesh: PolygonMesh, flat: readonly number[]): PolygonMesh {
  return { vertices: verticesFromFlat(flat, mesh.vertices.length), faces: mesh.faces };
}

function metricsOf(objective: SubdLimitFitObjective): SubdLimitFitMetrics {
  let gradientNorm = 0;
  for (const component of objective.gradient) {
    for (const value of component) gradientNorm = Math.max(gradientNorm, Math.abs(value));
  }
  return {
    value: objective.value,
    gradientNorm,
    pointValue: objective.pointValue,
    normalValue: objective.normalValue,
    tangentValue: objective.tangentValue,
  };
}

export interface SubdLimitFitOptions extends SubdLimitFitObjectiveOptions {
  lbfgs?: LbfgsOptions;
}

/**
 * Fit cage vertices to smooth limit-position, interior-normal and/or interior
 * unit-tangent targets. The input cage is never mutated. Point targets may be
 * on boundary vertices; normal and tangent targets use interior or one-sided
 * boundary limit data. Tangent targets are direction-sensitive.
 */
export function optimizeSubdLimitFit(cage: PolygonMesh, options: SubdLimitFitOptions): SubdLimitFitResult {
  buildPolygonTopology(cage);
  const flat0 = flattenVertices(cage.vertices);
  const evaluate = (flat: number[]): { value: number; gradient: number[]; objective: SubdLimitFitObjective } => {
    const objective = subdLimitFitObjective(withVertices(cage, flat), options);
    return { value: objective.value, gradient: flattenVertices(objective.gradient), objective };
  };
  const initialEvaluation = evaluate(flat0);
  const lbfgs = minimizeLbfgs((flat) => {
    const result = evaluate(flat);
    return { value: result.value, gradient: result.gradient };
  }, flat0, options.lbfgs);
  const finalEvaluation = evaluate(lbfgs.x);
  return {
    mesh: withVertices(cage, lbfgs.x),
    lbfgs,
    initial: metricsOf(initialEvaluation.objective),
    final: metricsOf(finalEvaluation.objective),
    pointSamples: initialEvaluation.objective.pointSampleCount,
    normalSamples: initialEvaluation.objective.normalSampleCount,
    tangentSamples: initialEvaluation.objective.tangentSampleCount,
  };
}
