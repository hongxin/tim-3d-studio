/**
 * Turn a Sculta/model-space binary STL into an analysis mesh.
 *
 * The STL export is intentionally used as a first adapter because it carries
 * model-space coordinates and, per Sculta's API, can be requested for a single
 * named part. The adapter welds STL's triangle soup; it never welds different
 * parts to each other. STL is Float32, so until Sculta exposes a direct
 * Float64 part accessor this layer retains Float32-origin coordinate precision.
 */

import type { Unit } from '../document.js';
import { parseBinaryStl } from '../geometry/stl.js';
import { weldTriangleMesh } from '../geometry/weld.js';
import { type AnalysisMesh, assertAnalysisMesh, meshBoundsDiagonal, type MeshSourceInfo } from './mesh.js';

export interface AnalysisMeshFromStlOptions {
  unit: Unit;
  label: string;
  source: MeshSourceInfo;
  /** Absolute welding tolerance in document units. Defaults to diagonal * 1e-6. */
  weldTolerance?: number;
  id?: string;
}

export function analysisMeshFromStl(bytes: Uint8Array, options: AnalysisMeshFromStlOptions): AnalysisMesh {
  const parsed = parseBinaryStl(bytes);
  if (parsed.triangleCount === 0) throw new Error(`Binary STL for "${options.label}" contains no triangles`);
  let min = [Infinity, Infinity, Infinity];
  let max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < parsed.positions.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const value = parsed.positions[i + k]!;
      if (value < min[k]!) min[k] = value;
      if (value > max[k]!) max[k] = value;
    }
  }
  const diagonal = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  const tolerance = options.weldTolerance ?? Math.max(diagonal * 1e-6, 1e-9);
  const welded = weldTriangleMesh(parsed, tolerance);
  if (welded.indices.length === 0) throw new Error(`Binary STL for "${options.label}" has no non-degenerate triangles after welding`);
  const mesh: AnalysisMesh = {
    id: options.id ?? `${options.source.kind}:${options.source.name ?? options.label}`,
    label: options.label,
    unit: options.unit,
    source: options.source,
    positions: new Float64Array(welded.positions),
    indices: welded.indices,
  };
  assertAnalysisMesh(mesh);
  return mesh;
}

/** Suggested welding tolerance for a raw STL before it becomes an AnalysisMesh. */
export function stlWeldTolerance(mesh: AnalysisMesh): number {
  return Math.max(meshBoundsDiagonal(mesh) * 1e-6, 1e-9);
}
