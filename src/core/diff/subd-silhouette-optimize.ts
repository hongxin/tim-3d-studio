/**
 * N3-f: multi-view silhouette fitting of a smooth SubD cage.
 *
 * Each evaluation subdivides the smooth cage to a fixed display level,
 * fan-triangulates the display faces, evaluates the same orthographic
 * silhouette-sample Chamfer objective used by optimizeSilhouetteMesh, and pulls
 * the display-vertex gradient back through the exact subdivision adjoint.
 * This is still a display-level silhouette objective: it does not use the
 * exact limit surface, crease/semi-sharp tags or adaptive topology. The local
 * silhouette edge set, visibility signs and nearest targets are fixed.
 */

import { evaluateSilhouetteMeshFit, type SilhouetteMeshFitEvaluation, type SilhouetteMeshFitView } from './silhouette-optimize.js';
import type { SilhouetteOptions } from './silhouette.js';
import { pullbackSubdivision } from './subdivision.js';
import { minimizeLbfgs, type LbfgsOptions, type LbfgsResult } from './optimize.js';
import { subdivideCatmullClark } from '../subdivision/catmull-clark.js';
import { subdivideLoop } from '../subdivision/loop.js';
import { assertSubdivisionLevels, type PolygonMesh, type SubdivisionScheme } from '../subdivision/types.js';
import type { DiffTriangleMesh } from './mesh.js';
import type { Vec3 } from '../math.js';

export interface SubdSilhouetteFitOptions {
  scheme: SubdivisionScheme;
  /** Uniform display level used for the silhouette objective (0–6). */
  levels: number;
  views: readonly SilhouetteMeshFitView[];
  silhouette?: SilhouetteOptions;
  /** Optional raw multiplier on the cotan Laplacian-quadratic regularization of the display mesh. */
  cotanWeight?: number;
  lbfgs?: LbfgsOptions;
}

export interface SubdSilhouetteFitResult {
  /** Optimized cage; the input cage is never mutated. */
  cage: PolygonMesh;
  /** Final display-level triangle mesh used by the silhouette objective. */
  displayMesh: DiffTriangleMesh;
  lbfgs: LbfgsResult;
  /** Display-level silhouette evaluations at the start and end. */
  initial: SilhouetteMeshFitEvaluation;
  final: SilhouetteMeshFitEvaluation;
  viewCount: number;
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

function triangulate(mesh: PolygonMesh): DiffTriangleMesh {
  const triangles: DiffTriangleMesh['triangles'] = [];
  for (const face of mesh.faces) {
    for (let i = 1; i + 1 < face.length; i++) triangles.push([face[0]!, face[i]!, face[i + 1]!]);
  }
  return { vertices: mesh.vertices.map((vertex) => [vertex[0], vertex[1], vertex[2]] as Vec3), triangles };
}

function displayOf(cage: PolygonMesh, scheme: SubdivisionScheme, levels: number): PolygonMesh {
  if (levels === 0) return { vertices: cage.vertices.map((vertex) => [vertex[0], vertex[1], vertex[2]] as Vec3), faces: cage.faces.map((face) => [...face]) };
  return scheme === 'catmull-clark' ? subdivideCatmullClark(cage, levels) : subdivideLoop(cage, levels);
}

function evaluateCage(
  cage: PolygonMesh,
  options: SubdSilhouetteFitOptions,
): { display: DiffTriangleMesh; displayEvaluation: SilhouetteMeshFitEvaluation; cageGradient: Vec3[] } {
  const displayPolygon = displayOf(cage, options.scheme, options.levels);
  const display = triangulate(displayPolygon);
  const displayEvaluation = evaluateSilhouetteMeshFit(display, { views: options.views, silhouette: options.silhouette, ...(options.cotanWeight !== undefined ? { cotanWeight: options.cotanWeight } : {}) });
  const cageGradient = pullbackSubdivision(cage, options.scheme, options.levels, displayEvaluation.gradient);
  return { display, displayEvaluation, cageGradient };
}

/**
 * Fit a smooth SubD cage to supplied 2D silhouette targets from one or more
 * orthographic views. The objective is evaluated at the given uniform display
 * level; only the silhouette objective is optimized. Crease/semi-sharp tags,
 * exact limit-surface fitting, topology changes and pixel-level rendering are
 * outside this slice.
 */
export function optimizeSubdCageSilhouette(cage: PolygonMesh, options: SubdSilhouetteFitOptions): SubdSilhouetteFitResult {
  if (options.scheme !== 'catmull-clark' && options.scheme !== 'loop') {
    throw new Error(`unsupported subdivision scheme: ${String(options.scheme)}`);
  }
  assertSubdivisionLevels(options.levels);
  const start = evaluateCage(cage, options);
  const lbfgs = minimizeLbfgs(
    (flat) => {
      const current = evaluateCage({ vertices: unflatten(flat), faces: cage.faces }, options);
      return { value: current.displayEvaluation.value, gradient: flatten(current.cageGradient) };
    },
    flatten(cage.vertices),
    options.lbfgs,
  );
  const finalCage: PolygonMesh = { vertices: unflatten(lbfgs.x), faces: cage.faces.map((face) => [...face]) };
  const end = evaluateCage(finalCage, options);
  return {
    cage: finalCage,
    displayMesh: end.display,
    lbfgs,
    initial: start.displayEvaluation,
    final: end.displayEvaluation,
    viewCount: options.views.length,
  };
}
