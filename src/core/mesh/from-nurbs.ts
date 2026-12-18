/**
 * Analysis adapter for exact NURBS surfaces.
 *
 * NURBS are tessellated in model space, then seam/pole duplicates are welded
 * for connectivity analysis. This derived mesh is not the NURBS source and
 * does not replace exact curvature from the NURBS evaluator.
 */

import type { Unit } from '../document.js';
import { weldTriangleMesh } from '../geometry/weld.js';
import { tessellateSurface, type NurbsSurface, type SurfaceTessOptions } from '../nurbs/surface.js';
import { type AnalysisMesh, assertAnalysisMesh, compactAnalysisMesh, type MeshSourceInfo } from './mesh.js';

export interface AnalysisMeshFromSurfaceOptions {
  unit: Unit;
  label: string;
  source: MeshSourceInfo;
  tessellation?: SurfaceTessOptions;
  weldTolerance?: number;
  id?: string;
}

export function analysisMeshFromSurface(surface: NurbsSurface, options: AnalysisMeshFromSurfaceOptions): AnalysisMesh {
  const tess = tessellateSurface(surface, options.tessellation ?? {});
  if (tess.indices.length === 0) throw new Error(`NURBS surface "${options.label}" produced no non-degenerate triangles`);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < tess.positions.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const value = tess.positions[i + k]!;
      if (value < min[k]!) min[k] = value;
      if (value > max[k]!) max[k] = value;
    }
  }
  const diagonal = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  const tolerance = options.weldTolerance ?? Math.max(diagonal * 1e-6, 1e-9);
  const welded = weldTriangleMesh({ positions: tess.positions, indices: tess.indices }, tolerance);
  if (welded.indices.length === 0) throw new Error(`NURBS surface "${options.label}" has no non-degenerate triangles after welding`);
  const mesh: AnalysisMesh = {
    id: options.id ?? `nurbs:${options.source.name ?? options.label}`,
    label: options.label,
    unit: options.unit,
    source: options.source,
    positions: new Float64Array(welded.positions),
    indices: welded.indices,
  };
  assertAnalysisMesh(mesh);
  return compactAnalysisMesh(mesh);
}
