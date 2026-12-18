/**
 * N3-f: fixed-topology triangle-mesh fitting to orthographic silhouette targets.
 *
 * The objective is a weighted sum of the existing orthographic silhouette
 * Chamfer energies from several camera views. It differentiates the silhouette
 * samples, edge interpolation and orthographic projection, while the local
 * nearest-target assignment, visibility signs and silhouette-edge set are
 * treated as fixed. No pixel rasterizer, visibility-change handling or
 * topology change is implied. Input vertices are never mutated.
 */

import { orthographicSilhouetteChamferGradient, type OrthographicCamera, type Point2, type SilhouetteOptions } from './silhouette.js';
import { minimizeLbfgs, type LbfgsOptions, type LbfgsResult } from './optimize.js';
import { cotanLaplacianQuadraticGradient } from './cotan.js';
import type { DiffTriangleMesh } from './mesh.js';
import type { Vec3 } from '../math.js';

export interface SilhouetteMeshFitView {
  camera: OrthographicCamera;
  targets: readonly Point2[];
  /** Multiplier for this view's Chamfer energy; default 1. */
  weight?: number;
}

export interface SilhouetteMeshFitOptions {
  views: readonly SilhouetteMeshFitView[];
  /** Shared silhouette sampling options (includeBoundary, samplesPerEdge). */
  silhouette?: SilhouetteOptions;
  /** Optional raw multiplier on the cotan Laplacian-quadratic regularization (default 0). */
  cotanWeight?: number;
  lbfgs?: LbfgsOptions;
}

export interface SilhouetteMeshFitEvaluation {
  /** Weighted silhouette energy plus cotan regularization (when enabled). */
  value: number;
  /** Per-view silhouette energies, before view weights and regularization. */
  viewValues: number[];
  /** Unweighted cotan Laplacian-quadratic energy when cotanWeight > 0, otherwise 0. */
  regularizationValue: number;
  gradient: Vec3[];
}

export interface SilhouetteMeshFitResult {
  mesh: DiffTriangleMesh;
  lbfgs: LbfgsResult;
  initial: SilhouetteMeshFitEvaluation;
  final: SilhouetteMeshFitEvaluation;
  viewCount: number;
}

function zeroGradient(vertexCount: number): Vec3[] {
  return Array.from({ length: vertexCount }, () => [0, 0, 0] as Vec3);
}

function cotanWeightOf(weight: number | undefined): number {
  const value = weight ?? 0;
  if (!Number.isFinite(value) || value < 0) throw new Error('cotan weight must be finite and non-negative');
  return value;
}

function flatten(vertices: readonly Vec3[]): number[] {
  const flat = new Array<number>(vertices.length * 3);
  for (let i = 0; i < vertices.length; i++) {
    flat[i * 3] = vertices[i]![0];
    flat[i * 3 + 1] = vertices[i]![1];
    flat[i * 3 + 2] = vertices[i]![2];
  }
  return flat;
}

function unflatten(flat: readonly number[]): Vec3[] {
  const vertices: Vec3[] = [];
  for (let i = 0; i + 2 < flat.length; i += 3) vertices.push([flat[i]!, flat[i + 1]!, flat[i + 2]!]);
  return vertices;
}

function viewWeights(views: readonly SilhouetteMeshFitView[]): number[] {
  if (!Array.isArray(views) || views.length === 0) throw new Error('silhouette optimizer needs at least one view');
  const weights = views.map((view, index) => {
    const weight = view.weight ?? 1;
    if (!Number.isFinite(weight) || weight < 0) throw new Error(`silhouette view ${index} weight must be finite and non-negative`);
    return weight;
  });
  if (!weights.some((weight) => weight > 0)) throw new Error('silhouette optimizer needs at least one positive view weight');
  return weights;
}

function evaluate(
  triangles: DiffTriangleMesh['triangles'],
  vertices: readonly Vec3[],
  views: readonly SilhouetteMeshFitView[],
  weights: readonly number[],
  options: SilhouetteOptions | undefined,
  cotanWeight: number,
): SilhouetteMeshFitEvaluation {
  const mesh: DiffTriangleMesh = { vertices: [...vertices], triangles };
  const gradient = zeroGradient(vertices.length);
  const viewValues: number[] = [];
  let value = 0;
  for (let viewIndex = 0; viewIndex < views.length; viewIndex++) {
    const weight = weights[viewIndex]!;
    if (weight === 0) {
      viewValues.push(0);
      continue;
    }
    const view = views[viewIndex]!;
    const result = orthographicSilhouetteChamferGradient(mesh, view.camera, view.targets, options);
    viewValues.push(result.value);
    value += weight * result.value;
    for (let vertex = 0; vertex < gradient.length; vertex++) {
      for (let axis = 0; axis < 3; axis++) gradient[vertex]![axis] += weight * result.gradient[vertex]![axis]!;
    }
  }
  let regularizationValue = 0;
  if (cotanWeight > 0) {
    const regularization = cotanLaplacianQuadraticGradient(mesh);
    regularizationValue = regularization.value;
    value += cotanWeight * regularization.value;
    for (let vertex = 0; vertex < gradient.length; vertex++) {
      for (let axis = 0; axis < 3; axis++) gradient[vertex]![axis] += cotanWeight * regularization.gradient[vertex]![axis]!;
    }
  }
  return { value, viewValues, regularizationValue, gradient };
}

/** Evaluate the weighted multi-view silhouette objective without optimizing. */
export function evaluateSilhouetteMeshFit(
  mesh: DiffTriangleMesh,
  options: Pick<SilhouetteMeshFitOptions, 'views' | 'silhouette' | 'cotanWeight'>,
): SilhouetteMeshFitEvaluation {
  const weights = viewWeights(options.views);
  return evaluate(mesh.triangles, mesh.vertices, options.views, weights, options.silhouette, cotanWeightOf(options.cotanWeight));
}

/**
 * Fit a fixed-topology triangle mesh to supplied 2D silhouette targets from one
 * or more orthographic views. The returned mesh is a new object; the input mesh
 * is not modified.
 */
export function optimizeSilhouetteMesh(mesh: DiffTriangleMesh, options: SilhouetteMeshFitOptions): SilhouetteMeshFitResult {
  const weights = viewWeights(options.views);
  const cotanWeight = cotanWeightOf(options.cotanWeight);
  const evaluateFlat = (flat: readonly number[]): SilhouetteMeshFitEvaluation =>
    evaluate(mesh.triangles, unflatten(flat), options.views, weights, options.silhouette, cotanWeight);
  const initial = evaluate(mesh.triangles, mesh.vertices, options.views, weights, options.silhouette, cotanWeight);
  const lbfgs = minimizeLbfgs(
    (flat) => {
      const current = evaluateFlat(flat);
      return { value: current.value, gradient: flatten(current.gradient) };
    },
    flatten(mesh.vertices),
    options.lbfgs,
  );
  const final = evaluateFlat(lbfgs.x);
  return {
    mesh: { vertices: unflatten(lbfgs.x), triangles: mesh.triangles },
    lbfgs,
    initial,
    final,
    viewCount: options.views.length,
  };
}
