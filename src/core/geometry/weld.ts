/** Mesh utilities for bridging tessellated NURBS to watertight solid builders. */

import { cross, len, sub, type Vec3 } from '../math.js';

export interface TriangleMesh {
  positions: Float32Array;
  indices: Uint32Array;
}

/**
 * Merge vertices whose quantized coordinates coincide and drop collapsed
 * triangles. Closed tensor-product surfaces have duplicated seam columns;
 * welding turns them into a manifold sheet that Sculta's solidify/boolean
 * pipeline can process. Normals are intentionally not carried here because
 * STL and boolean consumers recompute them.
 */
export function weldTriangleMesh(mesh: TriangleMesh, tolerance = 1e-5): TriangleMesh {
  const tol = Math.max(1e-12, tolerance);
  const map = new Map<string, number>();
  const remap = new Uint32Array(mesh.positions.length / 3);
  const handNew: number[] = [];
  for (let i = 0; i < remap.length; i++) {
    const x = mesh.positions[i * 3]!;
    const y = mesh.positions[i * 3 + 1]!;
    const z = mesh.positions[i * 3 + 2]!;
    const key = `${Math.round(x / tol)},${Math.round(y / tol)},${Math.round(z / tol)}`;
    let idx = map.get(key);
    if (idx === undefined) {
      idx = handNew.length / 3;
      map.set(key, idx);
      handNew.push(x, y, z);
    }
    remap[i] = idx;
  }
  const positions = new Float32Array(handNew);
  const indices: number[] = [];
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const a = remap[mesh.indices[t]!]!;
    const b = remap[mesh.indices[t + 1]!]!;
    const c = remap[mesh.indices[t + 2]!]!;
    if (a === b || b === c || a === c) continue;
    const pa: Vec3 = [positions[a * 3]!, positions[a * 3 + 1]!, positions[a * 3 + 2]!];
    const pb: Vec3 = [positions[b * 3]!, positions[b * 3 + 1]!, positions[b * 3 + 2]!];
    const pc: Vec3 = [positions[c * 3]!, positions[c * 3 + 1]!, positions[c * 3 + 2]!];
    if (len(cross(sub(pb, pa), sub(pc, pa))) < 1e-16) continue;
    indices.push(a, b, c);
  }
  return { positions, indices: Uint32Array.from(indices) };
}

/** Build an edge-use histogram for diagnostics (returns counts and boundary edge count). */
export function meshTopologyReport(mesh: TriangleMesh): { edges: number; boundaryEdges: number; nonManifoldEdges: number } {
  const map = new Map<string, number>();
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const tri = [mesh.indices[t]!, mesh.indices[t + 1]!, mesh.indices[t + 2]!];
    for (let e = 0; e < 3; e++) {
      const a = tri[e]!;
      const b = tri[(e + 1) % 3]!;
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      map.set(key, (map.get(key) ?? 0) + 1);
    }
  }
  let boundaryEdges = 0;
  let nonManifoldEdges = 0;
  for (const count of map.values()) {
    if (count === 1) boundaryEdges++;
    else if (count > 2) nonManifoldEdges++;
  }
  return { edges: map.size, boundaryEdges, nonManifoldEdges };
}
