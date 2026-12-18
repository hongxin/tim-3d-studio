/**
 * Infinite and semi-sharp crease support for the native SubD core.
 *
 * Infinite crease edges use Hoppe's sharp rules: midpoints, the cubic crease
 * vertex rule, darts (one incident sharp edge) use the smooth vertex rule, and
 * three or more sharp edges make an automatic corner. A new finite-sharpness
 * slice follows DeRose et al.'s hybrid subdivision:
 *
 * - edge sharpness s >= 1 uses the sharp edge point; 0 < s < 1 blends the smooth
 *   and sharp edge points;
 * - an interior vertex with two sharp edges uses the crease rule, or blends the
 *   crease and corner masks when the average incident sharpness is below 1;
 * - a vertex with three or more sharp edges is a corner; one sharp edge is a
 *   dart using the smooth vertex rule;
 * - child sharpness follows Chaikin averaging minus one, clamped at zero.
 *
 * The child-sharpness neighbor is taken from the other sharp edge at a
 * two-crease vertex. At darts and corners, where no unique crease neighbor
 * exists, the parent sharpness is used as the fallback; this is exact for
 * constant-sharpness creases. Semi-sharp boundary edges are rejected. Both
 * infinite and finite tags are persisted by the semantic SubdPart layer.
 */

import { assertSubdivisionLevels, clonePolygonMesh, type PolygonMesh, type SubdivisionScheme } from './types.js';
import { PolygonTopology } from './topology.js';
import { catmullClarkStep } from './catmull-clark.js';
import { loopStep } from './loop.js';
import type { Vec3 } from '../math.js';

export type CreaseEdge = [number, number];

export interface SemiSharpEdge {
  edge: CreaseEdge;
  /** Finite positive sharpness. Infinite creases belong in `creaseEdges`. */
  sharpness: number;
}

export interface SubdivisionTags {
  /** Undirected cage edges with infinite sharpness; both endpoints are cage vertex indices. */
  creaseEdges: CreaseEdge[];
  /** Optional finite-positive semi-sharp edges; semantics and tools persist these. */
  semiSharpEdges?: SemiSharpEdge[];
  /** Vertices whose positions stay fixed through refinement. */
  corners: number[];
}

export interface TaggedSubdivision {
  mesh: PolygonMesh;
  tags: SubdivisionTags;
}

interface SharpEdgeRecord {
  edge: CreaseEdge;
  sharpness: number;
  edgeId: number;
}

interface NormalizedTags {
  creaseEdges: CreaseEdge[];
  semiSharpEdges: SemiSharpEdge[];
  corners: number[];
  topology: PolygonTopology;
  sharpEdges: SharpEdgeRecord[];
  incidentSharp: Map<number, number[]>;
}

function edgeKey(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function midpoint(a: Vec3, b: Vec3): Vec3 {
  return [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5];
}

function blend(a: Vec3, b: Vec3, t: number): Vec3 {
  const s = 1 - t;
  return [a[0] * s + b[0] * t, a[1] * s + b[1] * t, a[2] * s + b[2] * t];
}

function creaseVertexPosition(center: Vec3, left: Vec3, right: Vec3): Vec3 {
  return [
    0.75 * center[0] + 0.125 * left[0] + 0.125 * right[0],
    0.75 * center[1] + 0.125 * left[1] + 0.125 * right[1],
    0.75 * center[2] + 0.125 * left[2] + 0.125 * right[2],
  ];
}

function otherEndpoint(edge: CreaseEdge, vertex: number): number {
  return edge[0] === vertex ? edge[1] : edge[0];
}

function childSharpness(center: number, neighbor: number): number {
  if (center === Infinity || neighbor === Infinity) return Infinity;
  return Math.max((neighbor + 3 * center) / 4 - 1, 0);
}

function averageSharpness(a: number, b: number): number {
  if (a === Infinity || b === Infinity) return Infinity;
  return (a + b) * 0.5;
}

function normalizeTags(mesh: PolygonMesh, tags: Partial<SubdivisionTags> | undefined): NormalizedTags {
  const topology = new PolygonTopology(mesh);
  const edgesByKey = new Map<string, number>();
  for (const edge of topology.edges) edgesByKey.set(edgeKey(edge.a, edge.b), edge.id);

  const corners: number[] = [];
  for (const corner of tags?.corners ?? []) {
    if (!Number.isInteger(corner) || corner < 0 || corner >= mesh.vertices.length) {
      throw new Error(`corner vertex ${String(corner)} is out of range`);
    }
    if (corners.includes(corner)) throw new Error(`duplicate corner vertex ${corner}`);
    corners.push(corner);
  }

  const creaseEdges: CreaseEdge[] = [];
  const semiSharpEdges: SemiSharpEdge[] = [];
  const sharpEdges: SharpEdgeRecord[] = [];
  const seen = new Set<string>();

  const addSharpEdge = (rawA: unknown, rawB: unknown, sharpness: number, label: string): void => {
    const a = rawA as number;
    const b = rawB as number;
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || a >= mesh.vertices.length || b >= mesh.vertices.length) {
      throw new Error(`${label} edge (${String(a)}, ${String(b)}) has an out-of-range endpoint`);
    }
    if (a === b) throw new Error(`${label} edge (${a}, ${b}) is degenerate`);
    const [lo, hi] = a < b ? [a, b] : [b, a];
    const key = edgeKey(lo, hi);
    if (seen.has(key)) throw new Error(`duplicate crease edge (${lo}, ${hi})`);
    const edgeId = edgesByKey.get(key);
    if (edgeId === undefined) throw new Error(`${label} edge (${lo}, ${hi}) does not exist in the cage`);
    seen.add(key);
    sharpEdges.push({ edge: [lo, hi], sharpness, edgeId });
  };

  for (const raw of tags?.creaseEdges ?? []) {
    addSharpEdge(raw[0], raw[1], Infinity, 'crease');
    creaseEdges.push([Math.min(raw[0], raw[1]), Math.max(raw[0], raw[1])]);
  }

  for (const raw of tags?.semiSharpEdges ?? []) {
    if (!raw || !Array.isArray(raw.edge) || raw.edge.length !== 2) {
      throw new Error('semi-sharp edge must be an object with an [i,j] edge');
    }
    if (typeof raw.sharpness !== 'number' || !Number.isFinite(raw.sharpness) || raw.sharpness <= 0) {
      throw new Error('semi-sharp edge sharpness must be finite and positive');
    }
    const a = raw.edge[0]!;
    const b = raw.edge[1]!;
    addSharpEdge(a, b, raw.sharpness, 'semi-sharp');
    const edgeId = edgesByKey.get(edgeKey(a, b))!;
    if (topology.edges[edgeId]!.boundary) {
      throw new Error(`semi-sharp edge (${Math.min(a, b)}, ${Math.max(a, b)}) lies on the boundary`);
    }
    semiSharpEdges.push({ edge: [Math.min(a, b), Math.max(a, b)], sharpness: raw.sharpness });
  }

  const incidentSharp = new Map<number, number[]>();
  for (let index = 0; index < sharpEdges.length; index++) {
    const record = sharpEdges[index]!;
    for (const vertex of record.edge) {
      const list = incidentSharp.get(vertex) ?? [];
      list.push(index);
      incidentSharp.set(vertex, list);
    }
  }
  return { creaseEdges, semiSharpEdges, corners, topology, sharpEdges, incidentSharp };
}

function stepTagged(mesh: PolygonMesh, scheme: SubdivisionScheme, tags: Partial<SubdivisionTags> | undefined): TaggedSubdivision {
  const normalized = normalizeTags(mesh, tags);
  const base = scheme === 'catmull-clark' ? catmullClarkStep(mesh) : loopStep(mesh);
  const vertexCount = mesh.vertices.length;
  const cornerSet = new Set(normalized.corners);

  for (let vertex = 0; vertex < vertexCount; vertex++) {
    if (cornerSet.has(vertex)) {
      base.vertices[vertex] = [...mesh.vertices[vertex]!] as Vec3;
      continue;
    }
    if (normalized.topology.boundaryNeighbors[vertex]) continue;
    const incident = normalized.incidentSharp.get(vertex) ?? [];
    if (incident.length === 2) {
      const first = normalized.sharpEdges[incident[0]!]!;
      const second = normalized.sharpEdges[incident[1]!]!;
      const neighborA = otherEndpoint(first.edge, vertex);
      const neighborB = otherEndpoint(second.edge, vertex);
      const crease = creaseVertexPosition(mesh.vertices[vertex]!, mesh.vertices[neighborA]!, mesh.vertices[neighborB]!);
      const vertexSharpness = averageSharpness(first.sharpness, second.sharpness);
      base.vertices[vertex] = vertexSharpness >= 1
        ? crease
        : blend(mesh.vertices[vertex]!, crease, vertexSharpness);
    } else if (incident.length >= 3) {
      base.vertices[vertex] = [...mesh.vertices[vertex]!] as Vec3;
    }
  }

  for (const record of normalized.sharpEdges) {
    const [a, b] = record.edge;
    const edgePoint = vertexCount + record.edgeId;
    if (record.sharpness >= 1 || record.sharpness === Infinity) {
      base.vertices[edgePoint] = midpoint(mesh.vertices[a]!, mesh.vertices[b]!);
    } else {
      const smooth = base.vertices[edgePoint]!;
      base.vertices[edgePoint] = blend(smooth, midpoint(mesh.vertices[a]!, mesh.vertices[b]!), record.sharpness);
    }
  }

  const childCreases: CreaseEdge[] = [];
  const childSemiSharp: SemiSharpEdge[] = [];
  const childSeen = new Set<string>();
  for (let index = 0; index < normalized.sharpEdges.length; index++) {
    const record = normalized.sharpEdges[index]!;
    const [a, b] = record.edge;
    const edgePoint = vertexCount + record.edgeId;
    const incidentA = normalized.incidentSharp.get(a) ?? [];
    const incidentB = normalized.incidentSharp.get(b) ?? [];
    const neighborA = incidentA.length === 2
      ? normalized.sharpEdges[incidentA.find((candidate) => candidate !== index)!]!.sharpness
      : record.sharpness;
    const neighborB = incidentB.length === 2
      ? normalized.sharpEdges[incidentB.find((candidate) => candidate !== index)!]!.sharpness
      : record.sharpness;
    const childPairs: Array<{ edge: CreaseEdge; sharpness: number }> = [
      { edge: [Math.min(a, edgePoint), Math.max(a, edgePoint)], sharpness: childSharpness(record.sharpness, neighborA) },
      { edge: [Math.min(edgePoint, b), Math.max(edgePoint, b)], sharpness: childSharpness(record.sharpness, neighborB) },
    ];
    for (const child of childPairs) {
      const key = edgeKey(child.edge[0], child.edge[1]);
      if (childSeen.has(key)) continue;
      childSeen.add(key);
      if (child.sharpness === Infinity) childCreases.push(child.edge);
      else if (child.sharpness > 0) childSemiSharp.push({ edge: child.edge, sharpness: child.sharpness });
    }
  }

  return {
    mesh: base,
    tags: {
      creaseEdges: childCreases,
      semiSharpEdges: childSemiSharp,
      corners: [...normalized.corners],
    },
  };
}

/** Validate and canonicalize crease/corner tags for the semantic layer. */
export function validateSubdivisionTags(mesh: PolygonMesh, tags: Partial<SubdivisionTags> = {}): SubdivisionTags {
  const normalized = normalizeTags(mesh, tags);
  return {
    creaseEdges: normalized.creaseEdges.map((edge) => [edge[0], edge[1]] as CreaseEdge),
    semiSharpEdges: normalized.semiSharpEdges.map((item) => ({ edge: [item.edge[0], item.edge[1]] as CreaseEdge, sharpness: item.sharpness })),
    corners: [...normalized.corners],
  };
}

/** One Catmull-Clark refinement with infinite/semi-sharp creases and corners. */
export function catmullClarkStepTagged(mesh: PolygonMesh, tags: Partial<SubdivisionTags> = {}): TaggedSubdivision {
  return stepTagged(mesh, 'catmull-clark', tags);
}

/** One Loop refinement with infinite/semi-sharp creases and corners. */
export function loopStepTagged(mesh: PolygonMesh, tags: Partial<SubdivisionTags> = {}): TaggedSubdivision {
  return stepTagged(mesh, 'loop', tags);
}

/** Apply tagged uniform refinement. The returned tags refer to the final cage. */
export function subdivideTagged(
  mesh: PolygonMesh,
  scheme: SubdivisionScheme,
  levels: number,
  tags: Partial<SubdivisionTags> = {},
): TaggedSubdivision {
  if (scheme !== 'catmull-clark' && scheme !== 'loop') throw new Error(`Unsupported subdivision scheme: ${String(scheme)}`);
  if (!Number.isInteger(levels) || levels < 0) throw new Error('subdivision levels must be a non-negative integer');
  assertSubdivisionLevels(levels);
  if (levels === 0) {
    const normalized = normalizeTags(mesh, tags);
    return {
      mesh: clonePolygonMesh(mesh),
      tags: {
        creaseEdges: normalized.creaseEdges.map((edge) => [edge[0], edge[1]] as CreaseEdge),
        semiSharpEdges: normalized.semiSharpEdges.map((item) => ({ edge: [item.edge[0], item.edge[1]] as CreaseEdge, sharpness: item.sharpness })),
        corners: [...normalized.corners],
      },
    };
  }
  let current: TaggedSubdivision = {
    mesh,
    tags: {
      creaseEdges: (tags.creaseEdges ?? []).map((edge) => [edge[0], edge[1]] as CreaseEdge),
      semiSharpEdges: (tags.semiSharpEdges ?? []).map((item) => ({ edge: [item.edge[0], item.edge[1]] as CreaseEdge, sharpness: item.sharpness })),
      corners: [...(tags.corners ?? [])],
    },
  };
  for (let level = 0; level < levels; level++) current = stepTagged(current.mesh, scheme, current.tags);
  return current;
}
