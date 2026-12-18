/**
 * Quad-ring edge-loop insertion (closed and open rings).
 *
 * Starting at a seed edge, the operation walks the ring of quads across
 * opposite edges. Every ring edge is split at a parametrized point and the
 * two new points are connected through each ring quad. That inserts one new
 * edge loop, closed when the walk returns to the seed and open when it reaches
 * a boundary. Open rings may start at a boundary seed or at an interior seed
 * (both directions then terminate at boundaries).
 *
 * This is the topological primitive behind Polycount-style support loops: an
 * author inserts a loop, then uses set_point to slide the new rail. Only quad
 * rings are supported; hitting a non-quad ring face is rejected instead of
 * guessing a partial cut. Offset and flip are defined by a coherent rail that
 * is propagated across faces and checked at a closed-ring closure.
 */

import type { Vec3 } from '../math.js';
import { PolygonTopology } from './topology.js';
import type { PolygonMesh } from './types.js';

export interface RingLoopSplitEdge {
  edge: [number, number];
  midpoint: number;
}

export interface RingLoopResult {
  mesh: PolygonMesh;
  closed: boolean;
  ringFaceCount: number;
  ringEdgeCount: number;
  splitEdges: RingLoopSplitEdge[];
  loopEdges: [number, number][];
}

export interface RingLoopOptions {
  /** Position between the two rails, strictly between 0 and 1 (default 0.5). */
  offset?: number;
  /** Swap the rail used as offset zero. */
  flip?: boolean;
}

function edgeKey(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function interpolate(a: Vec3, b: Vec3, t: number): Vec3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function oppositeTopAcrossFace(face: readonly number[], p: number, top: number): number {
  const v0 = face[p]!;
  const v1 = face[(p + 1) % 4]!;
  const v2 = face[(p + 2) % 4]!;
  const v3 = face[(p + 3) % 4]!;
  if (top === v0) return v3;
  if (top === v1) return v2;
  throw new Error('Loop insertion rail propagation lost a ring-edge endpoint');
}

interface RingFace {
  face: number;
  edgeId: number;
  oppositeEdgeId: number;
  p: number;
}

interface RingTrace {
  closed: boolean;
  pieces: RingFace[];
  endEdgeId?: number;
}

function faceEdgePosition(mesh: PolygonMesh, topology: PolygonTopology, faceId: number, edgeId: number): number {
  const face = mesh.faces[faceId]!;
  const edge = topology.edges[edgeId]!;
  for (let i = 0; i < face.length; i++) {
    const a = face[i]!;
    const b = face[(i + 1) % face.length]!;
    if ((a === edge.a && b === edge.b) || (a === edge.b && b === edge.a)) return i;
  }
  return -1;
}

function traceRing(mesh: PolygonMesh, topology: PolygonTopology, seedId: number, startFace: number): RingTrace {
  let face = startFace;
  let edgeId = seedId;
  const pieces: RingFace[] = [];
  const seenFaces = new Set<number>();
  while (true) {
    if (seenFaces.has(face)) throw new Error('Loop insertion ring revisited a face; topology is not a simple quad ring');
    seenFaces.add(face);
    const faceVertices = mesh.faces[face]!;
    if (faceVertices.length !== 4) {
      throw new Error('Loop insertion requires every face in the ring to be a quad');
    }
    const p = faceEdgePosition(mesh, topology, face, edgeId);
    if (p < 0) throw new Error('Loop insertion failed to find the current ring edge in its face');
    const oppositeKey = edgeKey(faceVertices[(p + 2) % 4]!, faceVertices[(p + 3) % 4]!);
    let oppositeEdgeId = -1;
    for (const candidate of topology.faceEdgeIds[face]!) {
      const edge = topology.edges[candidate]!;
      if (edgeKey(edge.a, edge.b) === oppositeKey) {
        oppositeEdgeId = candidate;
        break;
      }
    }
    if (oppositeEdgeId < 0) throw new Error('Loop insertion failed to find the opposite ring edge');
    pieces.push({ face, edgeId, oppositeEdgeId, p });
    if (oppositeEdgeId === seedId) return { closed: true, pieces };
    const oppositeEdge = topology.edges[oppositeEdgeId]!;
    const nextFace = oppositeEdge.faceIds.find((candidate) => candidate !== face);
    if (nextFace === undefined) return { closed: false, pieces, endEdgeId: oppositeEdgeId };
    if (mesh.faces[nextFace]!.length !== 4) {
      throw new Error('Loop insertion requires every face in the ring to be a quad');
    }
    face = nextFace;
    edgeId = oppositeEdgeId;
    if (pieces.length > mesh.faces.length) throw new Error('Loop insertion ring did not close after visiting every face');
  }
}

function assignRailLabel(map: Map<number, number>, edgeId: number, vertex: number): void {
  const existing = map.get(edgeId);
  if (existing !== undefined && existing !== vertex) throw new Error('Loop insertion found inconsistent rail labels across ring faces');
  map.set(edgeId, vertex);
}

export function insertRingLoop(mesh: PolygonMesh, seedEdge: readonly [number, number], options: RingLoopOptions = {}): RingLoopResult {
  const offset = options.offset ?? 0.5;
  const flip = options.flip ?? false;
  if (!Number.isFinite(offset) || offset <= 0 || offset >= 1) throw new Error('Loop insertion offset must be strictly between 0 and 1');
  if (seedEdge.length !== 2 || seedEdge[0] === seedEdge[1]) {
    throw new Error('Loop insertion needs two distinct cage vertex indices');
  }
  const topology = new PolygonTopology(mesh);
  const edgeByKey = new Map<string, number>();
  for (const edge of topology.edges) edgeByKey.set(edgeKey(edge.a, edge.b), edge.id);
  const seedId = edgeByKey.get(edgeKey(seedEdge[0]!, seedEdge[1]!));
  if (seedId === undefined) throw new Error(`Cage has no edge (${seedEdge[0]}, ${seedEdge[1]})`);
  const seed = topology.edges[seedId]!;
  const seedFaces = seed.faceIds;
  if (seedFaces.length === 0) throw new Error('Loop insertion seed edge has no adjacent face');
  const startFace = seedFaces[0]!;
  const startFaceVertices = mesh.faces[startFace]!;
  if (startFaceVertices.length !== 4) {
    throw new Error('Loop insertion requires every face in the ring to be a quad');
  }
  const startPosition = faceEdgePosition(mesh, topology, startFace, seedId);
  if (startPosition < 0) throw new Error('Loop insertion failed to find the seed edge in its face');
  const topSeed = flip ? startFaceVertices[startPosition]! : startFaceVertices[(startPosition + 1) % 4]!;

  const traces: RingTrace[] = [];
  const first = traceRing(mesh, topology, seedId, startFace);
  if (first.closed) {
    if (seedFaces.length !== 2) throw new Error('Loop insertion found a closed ring from a boundary seed');
    traces.push(first);
  } else {
    traces.push(first);
    if (seedFaces.length === 2) {
      const second = traceRing(mesh, topology, seedId, seedFaces[1]!);
      if (second.closed) throw new Error('Loop insertion found one closed and one boundary ring direction; topology is inconsistent');
      traces.push(second);
    } else if (seedFaces.length !== 1) {
      throw new Error('Loop insertion seed edge has an unsupported number of adjacent faces');
    }
  }

  const allPieces = traces.flatMap((trace) => trace.pieces);
  const seenFaces = new Set<number>();
  for (const piece of allPieces) {
    if (seenFaces.has(piece.face)) throw new Error('Loop insertion ring encountered the same face twice');
    seenFaces.add(piece.face);
  }

  const topByRingEdge = new Map<number, number>();
  for (const trace of traces) {
    let topEntry = topSeed;
    for (const piece of trace.pieces) {
      const topExit = oppositeTopAcrossFace(mesh.faces[piece.face]!, piece.p, topEntry);
      assignRailLabel(topByRingEdge, piece.edgeId, topEntry);
      assignRailLabel(topByRingEdge, piece.oppositeEdgeId, topExit);
      topEntry = topExit;
    }
    if (trace.closed && topEntry !== topSeed) {
      throw new Error('Loop insertion ring has inconsistent rail orientation around its closure');
    }
  }

  const ringEdgeIds = new Set<number>();
  const usage = new Map<number, number>();
  for (const piece of allPieces) {
    for (const id of [piece.edgeId, piece.oppositeEdgeId]) {
      ringEdgeIds.add(id);
      usage.set(id, (usage.get(id) ?? 0) + 1);
    }
  }
  if (traces.length === 1 && traces[0]!.closed) {
    for (const id of ringEdgeIds) {
      if (usage.get(id) !== 2) throw new Error('Closed loop insertion found a ring edge that is not shared by two ring faces');
    }
  } else {
    let openEnds = 0;
    for (const id of ringEdgeIds) {
      const count = usage.get(id);
      if (count === 1) openEnds++;
      else if (count !== 2) throw new Error('Open loop insertion found a ring edge shared by more than two ring faces');
    }
    if (openEnds !== 2) throw new Error('Open loop insertion requires exactly two boundary ring-edge ends');
  }

  const vertices: Vec3[] = mesh.vertices.map((point) => [point[0], point[1], point[2]]);
  const splitPoints = new Map<number, number>();
  for (const id of ringEdgeIds) {
    const edge = topology.edges[id]!;
    const top = topByRingEdge.get(id);
    if (top === undefined) throw new Error('Loop insertion found a ring edge without a rail label');
    const other = top === edge.a ? edge.b : top === edge.b ? edge.a : undefined;
    if (other === undefined) throw new Error('Loop insertion rail label is not an endpoint of its ring edge');
    const index = vertices.length;
    vertices.push(interpolate(mesh.vertices[top]!, mesh.vertices[other]!, offset));
    splitPoints.set(id, index);
  }

  const replacements = new Map<number, number[][]>();
  const loopEdges: [number, number][] = [];
  for (const piece of allPieces) {
    const faceVertices = mesh.faces[piece.face]!;
    const p = piece.p;
    const a = faceVertices[p]!;
    const b = faceVertices[(p + 1) % 4]!;
    const c = faceVertices[(p + 2) % 4]!;
    const d = faceVertices[(p + 3) % 4]!;
    const pointCurrent = splitPoints.get(piece.edgeId)!;
    const pointOpposite = splitPoints.get(piece.oppositeEdgeId)!;
    replacements.set(piece.face, [
      [a, pointCurrent, pointOpposite, d],
      [pointCurrent, b, c, pointOpposite],
    ]);
    loopEdges.push([pointCurrent, pointOpposite]);
  }

  const faces: number[][] = [];
  for (let i = 0; i < mesh.faces.length; i++) {
    const replacement = replacements.get(i);
    if (replacement) faces.push(...replacement);
    else faces.push([...mesh.faces[i]!]);
  }
  const result: PolygonMesh = { vertices, faces };
  new PolygonTopology(result);
  const splitEdges: RingLoopSplitEdge[] = [...ringEdgeIds].map((id) => {
    const edge = topology.edges[id]!;
    return { edge: [edge.a, edge.b], midpoint: splitPoints.get(id)! };
  });
  return {
    mesh: result,
    closed: traces.length === 1 && traces[0]!.closed,
    ringFaceCount: allPieces.length,
    ringEdgeCount: ringEdgeIds.size,
    splitEdges,
    loopEdges,
  };
}

/**
 * Compatibility wrapper: require a closed all-quad ring. Existing callers that
 * specifically need the closed case keep the old boundary/closure errors.
 */
export function insertClosedRingLoop(mesh: PolygonMesh, seedEdge: readonly [number, number], options: RingLoopOptions = {}): RingLoopResult {
  const topology = new PolygonTopology(mesh);
  const edgeByKey = new Map<string, number>();
  for (const edge of topology.edges) edgeByKey.set(edgeKey(edge.a, edge.b), edge.id);
  const seedId = edgeByKey.get(edgeKey(seedEdge[0]!, seedEdge[1]!));
  if (seedId === undefined) throw new Error(`Cage has no edge (${seedEdge[0]}, ${seedEdge[1]})`);
  if (topology.edges[seedId]!.faceIds.length !== 2) {
    throw new Error('Closed quad-ring loop insertion requires a seed edge with two adjacent faces (not a boundary edge)');
  }
  const result = insertRingLoop(mesh, seedEdge, options);
  if (!result.closed) {
    throw new Error('Closed quad-ring loop insertion requires a closed ring; this ring reaches an open boundary');
  }
  return result;
}
