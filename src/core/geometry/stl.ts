/** Binary STL serialization for NURBS tessellations (used for Sculta bridging and previews). */

import { cross, len, normalize, sub, type Vec3 } from '../math.js';

function vecAt(arr: Float32Array, i: number): Vec3 {
  return [arr[i * 3]!, arr[i * 3 + 1]!, arr[i * 3 + 2]!];
}

export interface StlMeshInput {
  positions: Float32Array;
  indices: Uint32Array;
}

export interface ParsedBinaryStl extends StlMeshInput {
  triangleCount: number;
}

/**
 * Parse a binary STL triangle soup without welding it.
 *
 * STL stores three independent vertices per facet and uses the file's model
 * coordinates; it carries no unit. Callers that need topology must weld the
 * result using a tolerance appropriate to their document unit/scale.
 */
export function parseBinaryStl(bytes: Uint8Array): ParsedBinaryStl {
  if (bytes.byteLength < 84) throw new Error('Binary STL is too short (missing 84-byte header)');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const triangleCount = view.getUint32(80, true);
  const expected = 84 + triangleCount * 50;
  if (expected > bytes.byteLength) {
    throw new Error(`Binary STL is truncated: header declares ${triangleCount} triangles (${expected} bytes), file has ${bytes.byteLength} bytes`);
  }
  const positions = new Float32Array(triangleCount * 9);
  const indices = new Uint32Array(triangleCount * 3);
  for (let t = 0; t < triangleCount; t++) {
    const vertexBase = 84 + t * 50 + 12;
    for (let corner = 0; corner < 3; corner++) {
      const vertex = t * 3 + corner;
      const source = vertexBase + corner * 12;
      positions[vertex * 3] = view.getFloat32(source, true);
      positions[vertex * 3 + 1] = view.getFloat32(source + 4, true);
      positions[vertex * 3 + 2] = view.getFloat32(source + 8, true);
      indices[vertex] = vertex;
    }
  }
  return { positions, indices, triangleCount };
}

/** Serialize a triangle soup to a binary STL. Normals are recomputed from winding. */
export function meshToBinaryStl(mesh: StlMeshInput): Uint8Array {
  const triCount = Math.floor(mesh.indices.length / 3);
  const out = new Uint8Array(84 + triCount * 50);
  const dv = new DataView(out.buffer);
  const header = 'Tim 3D Studio / Sculta bridge';
  for (let i = 0; i < Math.min(80, header.length); i++) out[i] = header.charCodeAt(i);
  dv.setUint32(80, triCount, true);
  let off = 84;
  for (let t = 0; t < triCount; t++) {
    const a = vecAt(mesh.positions, mesh.indices[t * 3]!);
    const b = vecAt(mesh.positions, mesh.indices[t * 3 + 1]!);
    const c = vecAt(mesh.positions, mesh.indices[t * 3 + 2]!);
    const n = normalize(cross(sub(b, a), sub(c, a)), [0, 0, 1]);
    dv.setFloat32(off, n[0], true);
    dv.setFloat32(off + 4, n[1], true);
    dv.setFloat32(off + 8, n[2], true);
    off += 12;
    for (const v of [a, b, c]) {
      dv.setFloat32(off, v[0], true);
      dv.setFloat32(off + 4, v[1], true);
      dv.setFloat32(off + 8, v[2], true);
      off += 12;
    }
    dv.setUint16(off, 0, true);
    off += 2;
  }
  return out;
}

/** Approximate triangle count and bounds without allocating a serialized file. */
export function meshStats(mesh: StlMeshInput): { triangles: number; verts: number; min: Vec3; max: Vec3 } {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < mesh.positions.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k]!, mesh.positions[i + k]!);
      max[k] = Math.max(max[k]!, mesh.positions[i + k]!);
    }
  }
  return { triangles: Math.floor(mesh.indices.length / 3), verts: mesh.positions.length / 3, min, max };
}

export function triangleCount(mesh: StlMeshInput): number {
  return Math.floor(mesh.indices.length / 3);
}

export function meshSurfaceArea(mesh: StlMeshInput): number {
  let area = 0;
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const a = vecAt(mesh.positions, mesh.indices[t]!);
    const b = vecAt(mesh.positions, mesh.indices[t + 1]!);
    const c = vecAt(mesh.positions, mesh.indices[t + 2]!);
    area += len(cross(sub(b, a), sub(c, a))) * 0.5;
  }
  return area;
}
