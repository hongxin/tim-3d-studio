/**
 * Model-space mesh input for numerical analysis.
 *
 * This is deliberately separate from `MeshView` (display-space Float32) and
 * from the render/GLB path. Analysis must see document units, Z-up coordinates,
 * per-part provenance and no cross-part welding.
 */

import type { Unit } from '../document.js';
import type { Vec3 } from '../math.js';

export type MeshSourceKind = 'sculta' | 'nurbs' | 'subdivision' | 'imported' | 'custom';

export interface MeshSourceInfo {
  kind: MeshSourceKind;
  name?: string;
  id?: string;
  detail?: string;
}

export interface AnalysisMesh {
  id: string;
  label: string;
  unit: Unit;
  source: MeshSourceInfo;
  /** Model-space coordinates. Z-up; values are in `unit`. */
  positions: Float64Array;
  /** Triangulated indices into positions. */
  indices: Uint32Array;
}

export interface MeshBounds {
  min: Vec3;
  max: Vec3;
  size: Vec3;
}

export function meshVertexCount(mesh: Pick<AnalysisMesh, 'positions'>): number {
  return Math.floor(mesh.positions.length / 3);
}

export function meshFaceCount(mesh: Pick<AnalysisMesh, 'indices'>): number {
  return Math.floor(mesh.indices.length / 3);
}

/** Sort/validate the minimal invariants every downstream mesh operator relies on. */
export function assertAnalysisMesh(mesh: AnalysisMesh): void {
  if (mesh.positions.length % 3 !== 0) throw new Error(`Mesh "${mesh.label}" positions length is not a multiple of 3`);
  if (mesh.indices.length % 3 !== 0) throw new Error(`Mesh "${mesh.label}" indices length is not a multiple of 3`);
  const vertexCount = mesh.positions.length / 3;
  for (let i = 0; i < mesh.positions.length; i++) {
    if (!Number.isFinite(mesh.positions[i]!)) throw new Error(`Mesh "${mesh.label}" has a non-finite coordinate at index ${i}`);
  }
  for (let i = 0; i < mesh.indices.length; i++) {
    const index = mesh.indices[i]!;
    if (index >= vertexCount) throw new Error(`Mesh "${mesh.label}" has index ${index} outside ${vertexCount} vertices`);
  }
}

export function meshBounds(mesh: Pick<AnalysisMesh, 'positions'>): MeshBounds {
  if (mesh.positions.length === 0) {
    return { min: [0, 0, 0], max: [0, 0, 0], size: [0, 0, 0] };
  }
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < mesh.positions.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const value = mesh.positions[i + k]!;
      if (value < min[k]!) min[k] = value;
      if (value > max[k]!) max[k] = value;
    }
  }
  return {
    min,
    max,
    size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]],
  };
}

export function meshBoundsDiagonal(mesh: Pick<AnalysisMesh, 'positions'>): number {
  const size = meshBounds(mesh).size;
  return Math.hypot(size[0], size[1], size[2]);
}

/** Drop unreferenced vertices after seam/pole welding; indices are remapped. */
export function compactAnalysisMesh(mesh: AnalysisMesh): AnalysisMesh {
  assertAnalysisMesh(mesh);
  const vertexCount = mesh.positions.length / 3;
  const remap = new Int32Array(vertexCount).fill(-1);
  let next = 0;
  for (let i = 0; i < mesh.indices.length; i++) {
    const old = mesh.indices[i]!;
    if (remap[old] === -1) remap[old] = next++;
  }
  if (next === vertexCount) return mesh;
  const positions = new Float64Array(next * 3);
  for (let old = 0; old < vertexCount; old++) {
    const mapped = remap[old]!;
    if (mapped === -1) continue;
    positions[mapped * 3] = mesh.positions[old * 3]!;
    positions[mapped * 3 + 1] = mesh.positions[old * 3 + 1]!;
    positions[mapped * 3 + 2] = mesh.positions[old * 3 + 2]!;
  }
  const indices = new Uint32Array(mesh.indices.length);
  for (let i = 0; i < mesh.indices.length; i++) indices[i] = remap[mesh.indices[i]!]!;
  return { ...mesh, positions, indices };
}
