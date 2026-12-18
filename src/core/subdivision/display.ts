/**
 * Deterministic triangulation/normal generation for SubD previews and exports.
 *
 * Display geometry is always derived from the semantic cage. Triangles use a
 * fan for polygon faces; after one Catmull-Clark step (or for Loop cages) the
 * faces are quads/triangles, which is the normal display path. Level-0 n-gon
 * display shares the simple fan limitation for non-convex polygons.
 */

import { cross, normalize, sub, type Vec3 } from '../math.js';
import { subdivide } from './subdivide.js';
import { evaluateLimits } from './limit.js';
import { subdivideTagged, type SubdivisionTags } from './tagged.js';
import { PolygonTopology } from './topology.js';
import { assertSubdivisionLevels, MAX_SUBDIVISION_LEVELS, type PolygonMesh, type SubdivisionScheme } from './types.js';

export interface SubdTriangleMesh {
  /** Model-space positions, Float32 for the render/export boundary. */
  positions: Float32Array;
  /** Model-space area-weighted vertex normals. */
  normals: Float32Array;
  indices: Uint32Array;
}

export function triangulatePolygonMesh(mesh: PolygonMesh): SubdTriangleMesh {
  const vertexCount = mesh.vertices.length;
  const positions = new Float32Array(vertexCount * 3);
  for (let i = 0; i < vertexCount; i++) {
    const v = mesh.vertices[i]!;
    positions[i * 3] = v[0];
    positions[i * 3 + 1] = v[1];
    positions[i * 3 + 2] = v[2];
  }
  const indices: number[] = [];
  for (const face of mesh.faces) {
    if (face.length === 3) {
      indices.push(face[0]!, face[1]!, face[2]!);
    } else {
      // Level-0 arbitrary polygon fan; valid refinements produce quads/triangles.
      for (let i = 1; i + 1 < face.length; i++) indices.push(face[0]!, face[i]!, face[i + 1]!);
    }
  }
  const idx = Uint32Array.from(indices);
  const normalAccum = new Float64Array(vertexCount * 3);
  const point = (vertex: number): Vec3 => [positions[vertex * 3]!, positions[vertex * 3 + 1]!, positions[vertex * 3 + 2]!];
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t]!;
    const b = idx[t + 1]!;
    const c = idx[t + 2]!;
    const faceNormal = cross(sub(point(b), point(a)), sub(point(c), point(a)));
    for (const vertex of [a, b, c]) {
      normalAccum[vertex * 3] = normalAccum[vertex * 3]! + faceNormal[0];
      normalAccum[vertex * 3 + 1] = normalAccum[vertex * 3 + 1]! + faceNormal[1];
      normalAccum[vertex * 3 + 2] = normalAccum[vertex * 3 + 2]! + faceNormal[2];
    }
  }
  const normals = new Float32Array(vertexCount * 3);
  for (let vertex = 0; vertex < vertexCount; vertex++) {
    const n = normalize([normalAccum[vertex * 3]!, normalAccum[vertex * 3 + 1]!, normalAccum[vertex * 3 + 2]!]);
    normals[vertex * 3] = n[0];
    normals[vertex * 3 + 1] = n[1];
    normals[vertex * 3 + 2] = n[2];
  }
  return { positions, normals, indices: idx };
}

/**
 * Tag-aware exact limit preview for a closed cage. Semi-sharp edges are refined
 * until their finite sharpness decays away, then the remaining infinite crease
 * and corner rules are applied at the refined cage vertices. Boundary-crease
 * interactions are intentionally out of scope for this closed-cage path; open
 * tagged cages should use the ordinary display mesh until boundary-crease limit
 * masks are implemented. Normals on this preview mesh are area-weighted from
 * the limit positions, not exact crease normals.
 */
export function refineToTaggedLimitTriangleMesh(
  cage: PolygonMesh,
  scheme: SubdivisionScheme,
  levels: number,
  tags: Partial<SubdivisionTags>,
): SubdTriangleMesh {
  assertSubdivisionLevels(levels);
  const topology = new PolygonTopology(cage);
  if (!topology.summary.closed) throw new Error('tag-aware limit preview requires a closed cage');
  const semiSharp = tags.semiSharpEdges ?? [];
  let refineLevels = Math.max(levels, Math.ceil(Math.max(0, ...semiSharp.map((item) => item.sharpness))));
  if (scheme === 'catmull-clark' && cage.faces.some((face) => face.length !== 4)) refineLevels = Math.max(refineLevels, 1);
  if (refineLevels > MAX_SUBDIVISION_LEVELS) {
    throw new Error(`tag-aware limit preview needs ${refineLevels} refinement levels (limit ${MAX_SUBDIVISION_LEVELS})`);
  }
  let refined = subdivideTagged(cage, scheme, refineLevels, tags);
  while ((refined.tags.semiSharpEdges?.length ?? 0) > 0) {
    if (refineLevels >= MAX_SUBDIVISION_LEVELS) throw new Error('tag-aware limit preview could not resolve semi-sharp tags');
    refined = subdivideTagged(refined.mesh, scheme, 1, refined.tags);
    refineLevels++;
  }
  const smooth = evaluateLimits(refined.mesh, scheme);
  const sharp = Array.from({ length: refined.mesh.vertices.length }, () => new Set<number>());
  for (const [a, b] of refined.tags.creaseEdges) {
    sharp[a]!.add(b);
    sharp[b]!.add(a);
  }
  const corners = new Set(refined.tags.corners);
  const positions: Vec3[] = refined.mesh.vertices.map((point, vertex) => {
    const neighbors = sharp[vertex]!;
    if (corners.has(vertex) || neighbors.size >= 3) return [point[0], point[1], point[2]];
    if (neighbors.size === 2) {
      const [a, b] = [...neighbors] as [number, number];
      const pa = refined.mesh.vertices[a]!;
      const pb = refined.mesh.vertices[b]!;
      return [
        (pa[0] + 4 * point[0] + pb[0]) / 6,
        (pa[1] + 4 * point[1] + pb[1]) / 6,
        (pa[2] + 4 * point[2] + pb[2]) / 6,
      ];
    }
    return smooth[vertex]!.position;
  });
  return triangulatePolygonMesh({ vertices: positions, faces: refined.mesh.faces });
}

/**
 * Refine an untagged smooth cage to a triangle mesh whose vertices are projected
 * to the exact limit surface and whose normals are exact limit normals. Tags
 * (crease/semi-sharp/corner) are intentionally not accepted here because
 * tag-aware limit masks are not implemented.
 */
export function refineToLimitTriangleMesh(
  cage: PolygonMesh,
  scheme: SubdivisionScheme,
  levels: number,
): SubdTriangleMesh {
  const refined = subdivide(cage, scheme, levels);
  const base = triangulatePolygonMesh(refined);
  const evaluations = evaluateLimits(refined, scheme);
  const positions = new Float32Array(evaluations.length * 3);
  const normals = new Float32Array(evaluations.length * 3);
  for (let vertex = 0; vertex < evaluations.length; vertex++) {
    const evaluation = evaluations[vertex]!;
    positions[vertex * 3] = evaluation.position[0];
    positions[vertex * 3 + 1] = evaluation.position[1];
    positions[vertex * 3 + 2] = evaluation.position[2];
    const normal = evaluation.normal ?? [
      base.normals[vertex * 3]!,
      base.normals[vertex * 3 + 1]!,
      base.normals[vertex * 3 + 2]!,
    ] as Vec3;
    normals[vertex * 3] = normal[0];
    normals[vertex * 3 + 1] = normal[1];
    normals[vertex * 3 + 2] = normal[2];
  }
  return { positions, normals, indices: base.indices };
}

/** Refine a cage to the display level, then triangulate it for rendering. */
export function refineToTriangleMesh(
  cage: PolygonMesh,
  scheme: SubdivisionScheme,
  levels: number,
  tags?: Partial<SubdivisionTags>,
): SubdTriangleMesh {
  const hasTags = Boolean(tags?.creaseEdges?.length || tags?.semiSharpEdges?.length || tags?.corners?.length);
  return triangulatePolygonMesh(hasTags ? subdivideTagged(cage, scheme, levels, tags).mesh : subdivide(cage, scheme, levels));
}
