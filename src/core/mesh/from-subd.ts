/**
 * Analysis adapter for native subdivision surfaces.
 *
 * The source cage stays semantic. Analysis runs on the derived triangulated
 * display mesh (the same subdivision/tag rules used for the viewport and GLB),
 * so the input is a Float32 display mesh; consumers should treat its
 * curvature/Laplacian values as derived-mesh diagnostics.
 */

import type { Unit } from '../document.js';
import { refineToTriangleMesh } from '../subdivision/display.js';
import type { SubdivisionTags } from '../subdivision/tagged.js';
import type { PolygonMesh, SubdivisionScheme } from '../subdivision/types.js';
import { type AnalysisMesh, assertAnalysisMesh, compactAnalysisMesh, type MeshSourceInfo } from './mesh.js';

export interface AnalysisMeshFromSubdOptions {
  unit: Unit;
  label: string;
  source: MeshSourceInfo;
  scheme: SubdivisionScheme;
  displayLevel: number;
  tags?: Partial<SubdivisionTags>;
  id?: string;
}

export function analysisMeshFromSubd(cage: PolygonMesh, options: AnalysisMeshFromSubdOptions): AnalysisMesh {
  const refined = refineToTriangleMesh(cage, options.scheme, options.displayLevel, options.tags);
  if (refined.indices.length === 0) throw new Error(`Subdivision surface "${options.label}" produced no triangles`);
  const mesh: AnalysisMesh = {
    id: options.id ?? `subdivision:${options.source.name ?? options.label}`,
    label: options.label,
    unit: options.unit,
    source: options.source,
    positions: new Float64Array(refined.positions),
    indices: refined.indices,
  };
  assertAnalysisMesh(mesh);
  return compactAnalysisMesh(mesh);
}
