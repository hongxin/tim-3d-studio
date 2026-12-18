/**
 * Manifold face-vertex topology for subdivision cages.
 *
 * A cage may contain arbitrary n-gons, multiple boundary loops and multiple
 * closed components, but every edge must have one or two faces (never zero or
 * more than two), interior edges must have opposite winding, every boundary
 * component must be a loop (two boundary edges per boundary vertex), and every
 * vertex link must be one disk/half-disk fan. Invalid cages are rejected before
 * any refinement; no implicit repair is attempted.
 */

import { len, sub, type Vec3 } from '../math.js';
import type { PolygonEdge, PolygonMesh, PolygonMeshSummary } from './types.js';

class UnionFind {
  private readonly parent: number[];
  private readonly rank: Uint8Array;

  constructor(size: number) {
    this.parent = Array.from({ length: size }, (_, i) => i);
    this.rank = new Uint8Array(size);
  }

  find(x: number): number {
    let root = x;
    while (this.parent[root]! !== root) root = this.parent[root]!;
    let current = x;
    while (this.parent[current]! !== current) {
      const next = this.parent[current]!;
      this.parent[current] = root;
      current = next;
    }
    return root;
  }

  union(a: number, b: number): void {
    let ra = this.find(a);
    let rb = this.find(b);
    if (ra === rb) return;
    if (this.rank[ra]! < this.rank[rb]!) [ra, rb] = [rb, ra];
    this.parent[rb] = ra;
    if (this.rank[ra] === this.rank[rb]) this.rank[ra]! += 1;
  }
}

interface EdgeOccurrence {
  face: number;
  from: number;
  to: number;
}

function vectorArea(vertices: readonly Vec3[], face: readonly number[]): Vec3 {
  let x = 0;
  let y = 0;
  let z = 0;
  for (let i = 0; i < face.length; i++) {
    const p = vertices[face[i]!]!;
    const q = vertices[face[(i + 1) % face.length]!]!;
    x += p[1] * q[2] - p[2] * q[1];
    y += p[2] * q[0] - p[0] * q[2];
    z += p[0] * q[1] - p[1] * q[0];
  }
  return [x * 0.5, y * 0.5, z * 0.5];
}

function linkEdgeSet(faces: readonly number[][], vertex: number, incidentFaces: readonly number[]): Map<number, Set<number>> {
  const link = new Map<number, Set<number>>();
  const add = (a: number, b: number): void => {
    if (!link.has(a)) link.set(a, new Set());
    if (!link.has(b)) link.set(b, new Set());
    link.get(a)!.add(b);
    link.get(b)!.add(a);
  };
  for (const faceId of incidentFaces) {
    const face = faces[faceId]!;
    const at = face.indexOf(vertex);
    if (at < 0) continue;
    const prev = face[(at - 1 + face.length) % face.length]!;
    const next = face[(at + 1) % face.length]!;
    add(prev, next);
  }
  return link;
}

export class PolygonTopology {
  readonly mesh: PolygonMesh;
  readonly edges: PolygonEdge[];
  readonly faceEdgeIds: number[][];
  readonly incidentFaces: number[][];
  readonly incidentEdges: number[][];
  readonly boundaryEdges: number[];
  readonly boundaryNeighbors: Array<readonly [number, number] | null>;
  readonly vertexValence: number[];
  readonly summary: PolygonMeshSummary;

  constructor(mesh: PolygonMesh) {
    if (!mesh || !Array.isArray(mesh.vertices) || !Array.isArray(mesh.faces)) throw new Error('Polygon mesh must have vertices and faces arrays');
    const vertices = mesh.vertices;
    const faces = mesh.faces;
    const vertexCount = vertices.length;
    if (vertexCount === 0) throw new Error('Polygon mesh has no vertices');
    for (let i = 0; i < vertices.length; i++) {
      const v = vertices[i]!;
      if (!Array.isArray(v) || v.length !== 3 || !v.every((x) => Number.isFinite(x))) throw new Error(`Polygon mesh vertex ${i} is not a finite [x,y,z] triple`);
    }
    if (faces.length === 0) throw new Error('Polygon mesh has no faces');

    const incidentFaces: number[][] = Array.from({ length: vertexCount }, () => []);
    const faceEdgeIds: number[][] = [];
    const edges: PolygonEdge[] = [];
    const occurrences: EdgeOccurrence[][] = [];
    const edgeMap = new Map<string, number>();

    for (let faceId = 0; faceId < faces.length; faceId++) {
      const face = faces[faceId];
      if (!Array.isArray(face) || face.length < 3) throw new Error(`Face ${faceId} needs at least three vertices`);
      const unique = new Set<number>();
      for (const vertex of face) {
        if (!Number.isInteger(vertex) || vertex < 0 || vertex >= vertexCount) throw new Error(`Face ${faceId} has invalid vertex index ${String(vertex)}`);
        if (unique.has(vertex)) throw new Error(`Face ${faceId} uses vertex ${vertex} more than once`);
        unique.add(vertex);
        incidentFaces[vertex]!.push(faceId);
      }
      const edgeIds: number[] = [];
      for (let i = 0; i < face.length; i++) {
        const from = face[i]!;
        const to = face[(i + 1) % face.length]!;
        const key = from < to ? `${from}:${to}` : `${to}:${from}`;
        let edgeId = edgeMap.get(key);
        if (edgeId === undefined) {
          edgeId = edges.length;
          edgeMap.set(key, edgeId);
          edges.push({ id: edgeId, a: Math.min(from, to), b: Math.max(from, to), faceIds: [], boundary: false });
          occurrences.push([]);
        }
        edgeIds.push(edgeId);
        occurrences[edgeId]!.push({ face: faceId, from, to });
      }
      faceEdgeIds.push(edgeIds);
    }

    for (const edge of edges) {
      const list = occurrences[edge.id]!;
      if (list.length > 2) throw new Error(`Non-manifold cage edge (${edge.a}, ${edge.b}) is used by ${list.length} faces`);
      if (list.length === 2) {
        const first = list[0]!;
        const second = list[1]!;
        if (!(first.from === second.to && first.to === second.from)) {
          throw new Error(`Cage has inconsistent winding around edge (${edge.a}, ${edge.b})`);
        }
      }
      edge.faceIds = list.map((occurrence) => occurrence.face);
      edge.boundary = list.length === 1;
    }

    const incidentEdges: number[][] = Array.from({ length: vertexCount }, () => []);
    for (const edge of edges) {
      incidentEdges[edge.a]!.push(edge.id);
      incidentEdges[edge.b]!.push(edge.id);
    }
    for (let vertex = 0; vertex < vertexCount; vertex++) {
      if (incidentFaces[vertex]!.length === 0) throw new Error(`Cage vertex ${vertex} is isolated`);
    }

    const boundaryEdges = edges.filter((edge) => edge.boundary).map((edge) => edge.id);
    const boundaryIncident: number[][] = Array.from({ length: vertexCount }, () => []);
    for (const edgeId of boundaryEdges) {
      const edge = edges[edgeId]!;
      boundaryIncident[edge.a]!.push(edgeId);
      boundaryIncident[edge.b]!.push(edgeId);
    }
    if (boundaryEdges.length > 0) {
      for (let vertex = 0; vertex < vertexCount; vertex++) {
        if (boundaryIncident[vertex]!.length !== 0 && boundaryIncident[vertex]!.length !== 2) {
          throw new Error(`Boundary vertex ${vertex} must have exactly two boundary edges (found ${boundaryIncident[vertex]!.length})`);
        }
      }
    }
    const boundaryNeighbors: Array<readonly [number, number] | null> = boundaryIncident.map((ids, vertex) => {
      if (ids.length === 0) return null;
      const first = edges[ids[0]!]!;
      const second = edges[ids[1]!]!;
      const n1 = first.a === vertex ? first.b : first.a;
      const n2 = second.a === vertex ? second.b : second.a;
      return [n1, n2] as const;
    });

    // Validate manifold vertex links (one fan; no bow-ties and no overfull links).
    for (let vertex = 0; vertex < vertexCount; vertex++) {
      const link = linkEdgeSet(faces, vertex, incidentFaces[vertex]!);
      if (link.size === 0) {
        // A face always contributes a link edge; this can only happen for an
        // isolated vertex, which was already rejected.
        throw new Error(`Cage vertex ${vertex} has an empty link`);
      }
      const seen = new Set<number>();
      let components = 0;
      for (const start of link.keys()) {
        if (seen.has(start)) continue;
        components += 1;
        const stack = [start];
        seen.add(start);
        while (stack.length > 0) {
          const current = stack.pop()!;
          for (const neighbor of link.get(current) ?? []) {
            if (!seen.has(neighbor)) {
              seen.add(neighbor);
              stack.push(neighbor);
            }
          }
        }
      }
      let degreeOne = 0;
      let invalidDegree = false;
      for (const neighbors of link.values()) {
        if (neighbors.size === 1) degreeOne += 1;
        else if (neighbors.size !== 2) invalidDegree = true;
      }
      const isBoundary = boundaryIncident[vertex]!.length > 0;
      const validDegrees = isBoundary ? degreeOne === 2 : degreeOne === 0;
      if (components !== 1 || invalidDegree || !validDegrees) {
        throw new Error(`Cage vertex ${vertex} is non-manifold (vertex link is not one disk or half-disk)`);
      }
    }

    // Scale-aware geometry safety: zero-length edges and zero-area polygons
    // cannot produce meaningful normals/refinement.
    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;
    for (const v of vertices) {
      minX = Math.min(minX, v[0]);
      minY = Math.min(minY, v[1]);
      minZ = Math.min(minZ, v[2]);
      maxX = Math.max(maxX, v[0]);
      maxY = Math.max(maxY, v[1]);
      maxZ = Math.max(maxZ, v[2]);
    }
    const diagonal = Math.hypot(maxX - minX, maxY - minY, maxZ - minZ);
    const linearEps = diagonal * 1e-12;
    const areaEps = diagonal * diagonal * 1e-16;
    for (const edge of edges) {
      if (len(sub(vertices[edge.b]!, vertices[edge.a]!)) <= linearEps) {
        throw new Error(`Cage edge (${edge.a}, ${edge.b}) has zero or near-zero length`);
      }
    }
    for (let faceId = 0; faceId < faces.length; faceId++) {
      const area = Math.hypot(...vectorArea(vertices, faces[faceId]!));
      if (area <= areaEps) throw new Error(`Cage face ${faceId} is degenerate or zero-area`);
    }

    const faceUf = new UnionFind(faces.length);
    for (const edge of edges) {
      const ids = edge.faceIds;
      for (let i = 1; i < ids.length; i++) faceUf.union(ids[0]!, ids[i]!);
    }
    const faceRoots = new Set<number>();
    for (let face = 0; face < faces.length; face++) faceRoots.add(faceUf.find(face));
    const components = faceRoots.size;

    const boundaryUf = new UnionFind(vertexCount);
    for (const edgeId of boundaryEdges) {
      const edge = edges[edgeId]!;
      boundaryUf.union(edge.a, edge.b);
    }
    const boundaryRoots = new Set<number>();
    for (let vertex = 0; vertex < vertexCount; vertex++) {
      if (boundaryIncident[vertex]!.length > 0) boundaryRoots.add(boundaryUf.find(vertex));
    }
    const boundaryLoops = boundaryRoots.size;
    const eulerCharacteristic = vertexCount - edges.length + faces.length;
    const genusNumerator = 2 * components - eulerCharacteristic - boundaryLoops;
    const genus = genusNumerator >= 0 && Math.abs(genusNumerator - 2 * Math.round(genusNumerator / 2)) < 1e-9
      ? genusNumerator / 2
      : null;

    this.mesh = mesh;
    this.edges = edges;
    this.faceEdgeIds = faceEdgeIds;
    this.incidentFaces = incidentFaces;
    this.incidentEdges = incidentEdges;
    this.boundaryEdges = boundaryEdges;
    this.boundaryNeighbors = boundaryNeighbors;
    this.vertexValence = incidentEdges.map((ids) => ids.length);
    this.summary = {
      vertexCount,
      edgeCount: edges.length,
      faceCount: faces.length,
      boundaryEdges: boundaryEdges.length,
      boundaryLoops,
      components,
      eulerCharacteristic,
      genus,
      closed: boundaryEdges.length === 0,
    };
  }
}

/** Build and validate the manifold topology of a cage. */
export function buildPolygonTopology(mesh: PolygonMesh): PolygonTopology {
  return new PolygonTopology(mesh);
}
