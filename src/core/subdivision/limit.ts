/**
 * Exact limit-evaluation helpers for the native subdivision core (N2-b3a).
 *
 * Loop interior limit positions are the one-ring vertex mask
 *   (3 P + 8 beta sum(neighbors)) / (3 + 8 n beta),
 * obtained from the stationary left eigenvector of Loop refinement; the
 * boundary limit of Loop and Catmull-Clark is the cubic-spline mask
 * (P_prev + 4 P + P_next)/6.
 *
 * Catmull-Clark limit positions use Halstead's one-ring formula on a quad
 * mesh: (n^2 P + 4 sum(edge-neighbors) + sum(face-diagonals)) / (n(n+5)).
 * A non-quad cage is refined once first. Boundary positions use the same
 * cubic-spline limit mask as Loop.
 *
 * Interior vertices of both schemes get cyclic limit tangents/normals. The
 * Catmull-Clark tangent masks are the Halstead/Loop-Schaefer masks on the
 * cyclic edge-neighbor ring and its interleaved face diagonals. Boundary
 * vertices use the one-sided Catmull-Clark/Loop crease tangent masks (with the
 * boundary edges as the two crease ends), so their limit normal is defined from
 * the boundary-tangent and inward cross-tangent. The crease-tangent mask
 * formulas follow OpenSubdiv's Catmull-Clark/Loop crease-limit rules
 * (Biermann et al.; Hoppe/DeRose), implemented independently here.
 * Crease/corner tags and semi-sharp rules are not applied here; this is the
 * untagged limit scheme.
 */

import { cross, dot, len, normalize, type Vec3 } from '../math.js';
import { catmullClarkStep } from './catmull-clark.js';
import { loopBeta } from './loop.js';
import { PolygonTopology } from './topology.js';
import type { PolygonMesh, SubdivisionScheme } from './types.js';

export interface LimitEvaluation {
  scheme: SubdivisionScheme;
  vertex: number;
  boundary: boolean;
  valence: number;
  position: Vec3;
  /** Limit tangent-mask vectors (one-sided at boundaries). */
  tangents: [Vec3, Vec3] | null;
  /** Unit normal oriented by the cage winding; one-sided at boundaries. */
  normal: Vec3 | null;
}

export interface LimitStencilTerm {
  vertex: number;
  weight: number;
}

export interface LimitPositionStencil {
  scheme: SubdivisionScheme;
  vertex: number;
  boundary: boolean;
  valence: number;
  /**
   * Terms index the working mesh: the input cage, or the once-refined cage
   * when needsRefine is true (non-quad Catmull-Clark input).
   */
  needsRefine: boolean;
  terms: LimitStencilTerm[];
}

interface ResolvedLimitStencil extends LimitPositionStencil {
  workingMesh: PolygonMesh;
  topology: PolygonTopology;
}

interface CatmullClarkStencilContext {
  needsRefine: boolean;
  workingMesh: PolygonMesh;
  topology: PolygonTopology;
}

export interface LimitTangentStencil {
  scheme: SubdivisionScheme;
  vertex: number;
  boundary: boolean;
  valence: number;
  /** Terms index the working mesh (the once-refined mesh when needsRefine is true). */
  needsRefine: boolean;
  t1: LimitStencilTerm[];
  t2: LimitStencilTerm[];
}

function addScaled(target: Vec3, point: Vec3, weight: number): void {
  target[0] += point[0] * weight;
  target[1] += point[1] * weight;
  target[2] += point[2] * weight;
}

function vertexPoint(mesh: PolygonMesh, vertex: number): Vec3 {
  const point = mesh.vertices[vertex];
  if (!point) throw new Error(`limit evaluation: vertex ${vertex} is out of range`);
  return point;
}

function cellVertexIndex(mesh: PolygonMesh, vertex: number): number {
  if (!Number.isInteger(vertex) || vertex < 0 || vertex >= mesh.vertices.length) {
    throw new Error(`limit evaluation: vertex index ${String(vertex)} is out of range`);
  }
  return vertex;
}

function boundaryTerms(vertex: number, neighbors: readonly number[] | undefined): LimitStencilTerm[] {
  if (!neighbors || neighbors.length !== 2) {
    throw new Error(`boundary limit for vertex ${vertex} needs exactly two boundary neighbors`);
  }
  return [
    { vertex, weight: 4 / 6 },
    { vertex: neighbors[0]!, weight: 1 / 6 },
    { vertex: neighbors[1]!, weight: 1 / 6 },
  ];
}

function loopStencil(mesh: PolygonMesh, topology: PolygonTopology, vertex: number): ResolvedLimitStencil {
  const boundaryNeighbors = topology.boundaryNeighbors[vertex];
  if (boundaryNeighbors) {
    return {
      scheme: 'loop',
      vertex,
      boundary: true,
      valence: topology.incidentEdges[vertex]!.length,
      needsRefine: false,
      terms: boundaryTerms(vertex, boundaryNeighbors),
      workingMesh: mesh,
      topology,
    };
  }
  const incidentEdges = topology.incidentEdges[vertex]!;
  const valence = incidentEdges.length;
  if (valence < 3) throw new Error(`Loop interior vertex ${vertex} needs valence at least 3`);
  const beta = loopBeta(valence);
  const denominator = 3 + 8 * valence * beta;
  const centerWeight = 3 / denominator;
  const neighborWeight = (8 * beta) / denominator;
  const terms: LimitStencilTerm[] = [{ vertex, weight: centerWeight }];
  for (const edgeId of incidentEdges) {
    const edge = topology.edges[edgeId]!;
    terms.push({ vertex: edge.a === vertex ? edge.b : edge.a, weight: neighborWeight });
  }
  return {
    scheme: 'loop',
    vertex,
    boundary: false,
    valence,
    needsRefine: false,
    terms,
    workingMesh: mesh,
    topology,
  };
}

function catmullClarkContext(mesh: PolygonMesh): CatmullClarkStencilContext {
  const needsRefine = !mesh.faces.every((face) => face.length === 4);
  const workingMesh = needsRefine ? catmullClarkStep(mesh) : mesh;
  return { needsRefine, workingMesh, topology: new PolygonTopology(workingMesh) };
}

function catmullClarkStencilWithContext(
  mesh: PolygonMesh,
  context: CatmullClarkStencilContext,
  vertex: number,
): ResolvedLimitStencil {
  const { needsRefine, workingMesh, topology } = context;
  const boundaryNeighbors = topology.boundaryNeighbors[vertex];
  if (boundaryNeighbors) {
    return {
      scheme: 'catmull-clark',
      vertex,
      boundary: true,
      valence: topology.incidentEdges[vertex]!.length,
      needsRefine,
      terms: boundaryTerms(vertex, boundaryNeighbors),
      workingMesh,
      topology,
    };
  }
  const incidentEdges = topology.incidentEdges[vertex]!;
  const valence = incidentEdges.length;
  const denominator = valence * (valence + 5);
  const terms: LimitStencilTerm[] = [{ vertex, weight: (valence * valence) / denominator }];
  for (const edgeId of incidentEdges) {
    const edge = topology.edges[edgeId]!;
    terms.push({ vertex: edge.a === vertex ? edge.b : edge.a, weight: 4 / denominator });
  }
  for (const faceId of topology.incidentFaces[vertex]!) {
    const face = workingMesh.faces[faceId]!;
    if (face.length !== 4) throw new Error(`Catmull-Clark limit position needs quads (face ${faceId})`);
    const at = face.indexOf(vertex);
    terms.push({ vertex: face[(at + 2) % 4]!, weight: 1 / denominator });
  }
  return {
    scheme: 'catmull-clark',
    vertex,
    boundary: false,
    valence,
    needsRefine,
    terms,
    workingMesh,
    topology,
  };
}

function catmullClarkStencil(mesh: PolygonMesh, vertex: number): ResolvedLimitStencil {
  return catmullClarkStencilWithContext(mesh, catmullClarkContext(mesh), vertex);
}

function resolveLimitStencil(mesh: PolygonMesh, scheme: SubdivisionScheme, vertex: number): ResolvedLimitStencil {
  if (scheme === 'loop') return loopStencil(mesh, new PolygonTopology(mesh), vertex);
  if (scheme === 'catmull-clark') return catmullClarkStencil(mesh, vertex);
  throw new Error(`Unsupported subdivision scheme: ${String(scheme)}`);
}

function positionFromTerms(mesh: PolygonMesh, terms: readonly LimitStencilTerm[]): Vec3 {
  const position: Vec3 = [0, 0, 0];
  for (const term of terms) addScaled(position, vertexPoint(mesh, term.vertex), term.weight);
  return position;
}

function sumTerms(mesh: PolygonMesh, terms: readonly LimitStencilTerm[]): Vec3 {
  const sum: Vec3 = [0, 0, 0];
  for (const term of terms) addScaled(sum, vertexPoint(mesh, term.vertex), term.weight);
  return sum;
}

function cyclicOneRing(mesh: PolygonMesh, topology: PolygonTopology, vertex: number): number[] {
  const link = new Map<number, number[]>();
  const add = (a: number, b: number): void => {
    const list = link.get(a) ?? [];
    if (!list.includes(b)) list.push(b);
    link.set(a, list);
  };
  for (const faceId of topology.incidentFaces[vertex]!) {
    const face = mesh.faces[faceId]!;
    if (face.length !== 3) throw new Error(`Loop tangent mask needs a triangle mesh (face ${faceId})`);
    const at = face.indexOf(vertex);
    const prev = face[(at + 2) % 3]!;
    const next = face[(at + 1) % 3]!;
    add(prev, next);
    add(next, prev);
  }
  if (link.size === 0) return [];
  const start = link.keys().next().value as number;
  const ring: number[] = [start];
  let previous = -1;
  let current = start;
  for (let guard = 0; guard < link.size + 2; guard++) {
    const candidates = link.get(current) ?? [];
    const next = candidates.find((candidate) => candidate !== previous && candidate !== start) ??
      candidates.find((candidate) => candidate !== previous);
    if (next === undefined) break;
    if (next === start) break;
    ring.push(next);
    previous = current;
    current = next;
  }
  if (ring.length !== link.size) {
    throw new Error(`Loop tangent mask: vertex ${vertex} has a non-cyclic one-ring`);
  }
  return ring;
}

function loopTangentTerms(mesh: PolygonMesh, topology: PolygonTopology, vertex: number, valence: number): { t1: LimitStencilTerm[]; t2: LimitStencilTerm[] } {
  const ring = cyclicOneRing(mesh, topology, vertex);
  if (ring.length !== valence) {
    throw new Error(`Loop tangent mask: expected ${valence} one-ring neighbors, found ${ring.length}`);
  }
  const t1: LimitStencilTerm[] = [];
  const t2: LimitStencilTerm[] = [];
  for (let i = 0; i < ring.length; i++) {
    const angle = (2 * Math.PI * i) / ring.length;
    t1.push({ vertex: ring[i]!, weight: Math.cos(angle) });
    t2.push({ vertex: ring[i]!, weight: Math.sin(angle) });
  }
  return { t1, t2 };
}

function loopTangents(mesh: PolygonMesh, topology: PolygonTopology, vertex: number, valence: number): [Vec3, Vec3] {
  const terms = loopTangentTerms(mesh, topology, vertex, valence);
  return [sumTerms(mesh, terms.t1), sumTerms(mesh, terms.t2)];
}

function normalFromTangents(mesh: PolygonMesh, topology: PolygonTopology, vertex: number, tangents: [Vec3, Vec3]): Vec3 | null {
  const rawNormal = cross(tangents[0], tangents[1]);
  if (len(rawNormal) <= 1e-14) return null;
  const ref = referenceNormal(mesh, topology, vertex);
  const oriented = dot(rawNormal, ref) < 0 ? [-rawNormal[0], -rawNormal[1], -rawNormal[2]] as Vec3 : rawNormal;
  return normalize(oriented);
}

function quadOneRing(mesh: PolygonMesh, topology: PolygonTopology, vertex: number, valence: number): { ring: number[]; diagonals: number[] } {
  const link = new Map<number, number[]>();
  const faceDiagonal = new Map<string, number>();
  const pairKey = (a: number, b: number): string => (a < b ? `${a}:${b}` : `${b}:${a}`);
  const addLink = (a: number, b: number): void => {
    const list = link.get(a) ?? [];
    if (!list.includes(b)) list.push(b);
    link.set(a, list);
  };
  for (const faceId of topology.incidentFaces[vertex]!) {
    const face = mesh.faces[faceId]!;
    if (face.length !== 4) throw new Error(`Catmull-Clark tangent mask needs quads (face ${faceId})`);
    const at = face.indexOf(vertex);
    const previous = face[(at + 3) % 4]!;
    const next = face[(at + 1) % 4]!;
    const diagonal = face[(at + 2) % 4]!;
    addLink(previous, next);
    addLink(next, previous);
    faceDiagonal.set(pairKey(previous, next), diagonal);
    faceDiagonal.set(pairKey(next, previous), diagonal);
  }
  if (link.size === 0) return { ring: [], diagonals: [] };
  const start = link.keys().next().value as number;
  const ring: number[] = [start];
  let previous = -1;
  let current = start;
  for (let guard = 0; guard < link.size + 2; guard++) {
    const candidates = link.get(current) ?? [];
    const next = candidates.find((candidate) => candidate !== previous && candidate !== start) ??
      candidates.find((candidate) => candidate !== previous);
    if (next === undefined || next === start) break;
    ring.push(next);
    previous = current;
    current = next;
  }
  if (ring.length !== link.size || ring.length !== valence) {
    throw new Error(`Catmull-Clark tangent mask: expected ${valence} one-ring neighbors, found ${ring.length}`);
  }
  const diagonals: number[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const diagonal = faceDiagonal.get(pairKey(a, b));
    if (diagonal === undefined) throw new Error(`Catmull-Clark tangent mask: no face diagonal between ${a} and ${b}`);
    diagonals.push(diagonal);
  }
  return { ring, diagonals };
}

function quadTangentTerms(mesh: PolygonMesh, topology: PolygonTopology, vertex: number, valence: number): { t1: LimitStencilTerm[]; t2: LimitStencilTerm[] } {
  const { ring, diagonals } = quadOneRing(mesh, topology, vertex, valence);
  const n = valence;
  const cosine = Math.cos(Math.PI / n);
  const root = Math.sqrt(4 + cosine * cosine);
  const alphaScale = 1 / n + cosine / (n * root);
  const betaScale = 1 / (n * root);
  const t1: LimitStencilTerm[] = [];
  const t2: LimitStencilTerm[] = [];
  for (let i = 0; i < n; i++) {
    const angle = (2 * Math.PI * i) / n;
    const alpha = alphaScale * Math.cos(angle);
    const beta = betaScale * Math.cos(angle + Math.PI / n);
    t1.push({ vertex: ring[i]!, weight: alpha }, { vertex: diagonals[i]!, weight: beta });
    t2.push({ vertex: ring[(i + 1) % n]!, weight: alpha }, { vertex: diagonals[(i + 1) % n]!, weight: beta });
  }
  return { t1, t2 };
}

interface BoundaryFan {
  ring: number[];
  faces: number[];
  diagonals: Array<number | null>;
}

function boundaryPairKey(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

/**
 * Ordered one-sided fan for a boundary vertex. The result is the path of
 * edge-neighbors from boundaryNeighbors[0] to boundaryNeighbors[1]; each
 * consecutive pair determines the incident face and, for quads, the face
 * diagonal vertex used by the OpenSubdiv Catmull-Clark tangent mask.
 */
function boundaryFan(mesh: PolygonMesh, topology: PolygonTopology, vertex: number): BoundaryFan {
  const boundary = topology.boundaryNeighbors[vertex];
  if (!boundary) throw new Error(`boundary tangent mask requested for interior vertex ${vertex}`);
  const link = new Map<number, number[]>();
  const faceByPair = new Map<string, { face: number; diagonal: number | null }>();
  const addLink = (a: number, b: number): void => {
    const listA = link.get(a) ?? [];
    if (!listA.includes(b)) listA.push(b);
    link.set(a, listA);
    const listB = link.get(b) ?? [];
    if (!listB.includes(a)) listB.push(a);
    link.set(b, listB);
  };
  for (const faceId of topology.incidentFaces[vertex] ?? []) {
    const face = mesh.faces[faceId]!;
    const count = face.length;
    const at = face.indexOf(vertex);
    if (at < 0) throw new Error(`boundary tangent mask: face ${faceId} does not contain vertex ${vertex}`);
    const previous = face[(at - 1 + count) % count]!;
    const next = face[(at + 1) % count]!;
    addLink(previous, next);
    const diagonal = count === 4 ? face[(at + 2) % 4]! : null;
    faceByPair.set(boundaryPairKey(previous, next), { face: faceId, diagonal });
  }
  const start = boundary[0];
  const end = boundary[1];
  const ring: number[] = [start];
  const faces: number[] = [];
  const diagonals: Array<number | null> = [];
  let previous = -1;
  let current = start;
  for (let guard = 0; current !== end; guard++) {
    if (guard > topology.vertexValence[vertex]! + 1) {
      throw new Error(`boundary tangent mask: no simple fan path from ${start} to ${end} at vertex ${vertex}`);
    }
    const candidates = link.get(current) ?? [];
    const next = candidates.find((candidate) => candidate !== previous);
    if (next === undefined) {
      throw new Error(`boundary tangent mask: incomplete fan at vertex ${vertex}`);
    }
    if (next === start && ring.length > 1) {
      throw new Error(`boundary tangent mask: fan at vertex ${vertex} closes before reaching ${end}`);
    }
    ring.push(next);
    previous = current;
    current = next;
  }
  for (let i = 0; i + 1 < ring.length; i++) {
    const entry = faceByPair.get(boundaryPairKey(ring[i]!, ring[i + 1]!));
    if (!entry) throw new Error(`boundary tangent mask: no face between ${ring[i]} and ${ring[i + 1]} at vertex ${vertex}`);
    faces.push(entry.face);
    diagonals.push(entry.diagonal);
  }
  if (ring.length !== topology.vertexValence[vertex]!) {
    throw new Error(`boundary tangent mask: expected ${topology.vertexValence[vertex]} edge-neighbors, found ${ring.length}`);
  }
  return { ring, faces, diagonals };
}

function pushTermUnlessZero(terms: LimitStencilTerm[], vertex: number, weight: number): void {
  if (weight !== 0) terms.push({ vertex, weight });
}

function catmullClarkBoundaryTangentTerms(mesh: PolygonMesh, topology: PolygonTopology, vertex: number): { t1: LimitStencilTerm[]; t2: LimitStencilTerm[] } {
  const fan = boundaryFan(mesh, topology, vertex);
  const n = fan.ring.length;
  if (n < 2) throw new Error(`Catmull-Clark boundary tangent mask needs at least two boundary edges at vertex ${vertex}`);
  const t1: LimitStencilTerm[] = [
    { vertex: fan.ring[0]!, weight: 0.5 },
    { vertex: fan.ring[n - 1]!, weight: -0.5 },
  ];
  const t2: LimitStencilTerm[] = [];
  const interiorEdgeCount = n - 2;
  const edgeWeights = new Array<number>(n).fill(0);
  const faceWeights = new Array<number>(n - 1).fill(0);
  let vertexWeight = 0;
  if (interiorEdgeCount === 0) {
    vertexWeight = -6;
    edgeWeights[0] = 3;
    edgeWeights[n - 1] = 3;
  } else if (interiorEdgeCount === 1) {
    vertexWeight = -4 / 6;
    edgeWeights[0] = -1 / 6;
    edgeWeights[1] = 4 / 6;
    edgeWeights[n - 1] = -1 / 6;
    faceWeights[0] = 1 / 6;
    faceWeights[1] = 1 / 6;
  } else {
    const k = interiorEdgeCount + 1;
    const theta = Math.PI / k;
    const cosTheta = Math.cos(theta);
    const sinTheta = Math.sin(theta);
    const denominator = 1 / (k * (3 + cosTheta));
    const ratio = (cosTheta + 1) / sinTheta;
    vertexWeight = 4 * ratio * (cosTheta - 1) * denominator;
    const creaseWeight = -ratio * (1 + 2 * cosTheta) * denominator;
    edgeWeights[0] = creaseWeight;
    edgeWeights[n - 1] = creaseWeight;
    faceWeights[0] = sinTheta * denominator;
    for (let i = 1; i < k; i++) {
      edgeWeights[i] = 4 * Math.sin(i * theta) * denominator;
      faceWeights[i] = (Math.sin(i * theta) + Math.sin((i + 1) * theta)) * denominator;
    }
  }
  pushTermUnlessZero(t2, vertex, vertexWeight);
  for (let i = 0; i < n; i++) pushTermUnlessZero(t2, fan.ring[i]!, edgeWeights[i]!);
  for (let i = 0; i < n - 1; i++) {
    const diagonal = fan.diagonals[i];
    const weight = faceWeights[i]!;
    if (weight === 0) continue;
    if (diagonal === undefined || diagonal === null) {
      throw new Error(`Catmull-Clark boundary tangent mask needs quad faces at vertex ${vertex}`);
    }
    pushTermUnlessZero(t2, diagonal, weight);
  }
  return { t1, t2 };
}

function loopBoundaryTangentTerms(mesh: PolygonMesh, topology: PolygonTopology, vertex: number): { t1: LimitStencilTerm[]; t2: LimitStencilTerm[] } {
  const fan = boundaryFan(mesh, topology, vertex);
  const n = fan.ring.length;
  if (n < 2) throw new Error(`Loop boundary tangent mask needs at least two boundary edges at vertex ${vertex}`);
  const t1: LimitStencilTerm[] = [
    { vertex: fan.ring[0]!, weight: 1.5 },
    { vertex: fan.ring[n - 1]!, weight: -1.5 },
  ];
  const t2: LimitStencilTerm[] = [];
  const interiorEdgeCount = n - 2;
  const edgeWeights = new Array<number>(n).fill(0);
  let vertexWeight = 0;
  if (interiorEdgeCount === 0) {
    vertexWeight = -6;
    edgeWeights[0] = 3;
    edgeWeights[n - 1] = 3;
  } else if (interiorEdgeCount === 1) {
    vertexWeight = -3;
    edgeWeights[1] = 3;
  } else if (interiorEdgeCount === 2) {
    vertexWeight = -Math.sqrt(3);
    edgeWeights[0] = -Math.sqrt(3) / 2;
    edgeWeights[1] = Math.sqrt(3);
    edgeWeights[2] = Math.sqrt(3);
    edgeWeights[n - 1] = -Math.sqrt(3) / 2;
  } else {
    const theta = Math.PI / (interiorEdgeCount + 1);
    const creaseWeight = -3 * Math.sin(theta);
    const interiorCoefficient = -6 * (Math.cos(theta) - 1);
    edgeWeights[0] = creaseWeight;
    edgeWeights[n - 1] = creaseWeight;
    for (let i = 1; i <= interiorEdgeCount; i++) {
      edgeWeights[i] = interiorCoefficient * Math.sin(i * theta);
    }
  }
  pushTermUnlessZero(t2, vertex, vertexWeight);
  for (let i = 0; i < n; i++) pushTermUnlessZero(t2, fan.ring[i]!, edgeWeights[i]!);
  return { t1, t2 };
}

function quadTangents(mesh: PolygonMesh, topology: PolygonTopology, vertex: number, valence: number): [Vec3, Vec3] {
  const terms = quadTangentTerms(mesh, topology, vertex, valence);
  return [sumTerms(mesh, terms.t1), sumTerms(mesh, terms.t2)];
}

function referenceNormal(mesh: PolygonMesh, topology: PolygonTopology, vertex: number): Vec3 {
  const out: Vec3 = [0, 0, 0];
  for (const faceId of topology.incidentFaces[vertex]!) {
    const face = mesh.faces[faceId]!;
    const a = vertexPoint(mesh, face[0]!);
    const b = vertexPoint(mesh, face[1]!);
    const c = vertexPoint(mesh, face[2]!);
    const normal = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
    addScaled(out, normal, 1);
  }
  return out;
}

/**
 * Exact one-ring limit stencil. For a non-quad Catmull-Clark cage the terms
 * index the once-refined cage; callers that need original-cage gradients must
 * pull the stencil back through one Catmull-Clark step.
 */
export function limitPositionStencil(mesh: PolygonMesh, scheme: SubdivisionScheme, vertexRaw: number): LimitPositionStencil {
  const vertex = cellVertexIndex(mesh, vertexRaw);
  const { workingMesh: _workingMesh, topology: _topology, ...stencil } = resolveLimitStencil(mesh, scheme, vertex);
  return stencil;
}

/**
 * Exact tangent stencils for interior and boundary vertices. Boundary stencils
 * use the one-sided crease tangent masks; they are linear in the working-mesh
 * vertices. Terms index the working mesh; callers needing original-cage
 * gradients must pull back through one Catmull-Clark step when needsRefine.
 */
export function limitTangentStencil(mesh: PolygonMesh, scheme: SubdivisionScheme, vertexRaw: number): LimitTangentStencil | null {
  const vertex = cellVertexIndex(mesh, vertexRaw);
  const resolved = resolveLimitStencil(mesh, scheme, vertex);
  const terms = resolved.boundary
    ? scheme === 'loop'
      ? loopBoundaryTangentTerms(resolved.workingMesh, resolved.topology, vertex)
      : catmullClarkBoundaryTangentTerms(resolved.workingMesh, resolved.topology, vertex)
    : scheme === 'loop'
      ? loopTangentTerms(resolved.workingMesh, resolved.topology, vertex, resolved.valence)
      : quadTangentTerms(resolved.workingMesh, resolved.topology, vertex, resolved.valence);
  return {
    scheme,
    vertex,
    boundary: resolved.boundary,
    valence: resolved.valence,
    needsRefine: resolved.needsRefine,
    t1: terms.t1,
    t2: terms.t2,
  };
}

/**
 * Evaluate the limit position (and interior limit tangent/normal data) of one
 * cage vertex.
 */
function evaluationFromStencil(resolved: ResolvedLimitStencil): LimitEvaluation {
  const { scheme, vertex, workingMesh, topology, boundary, valence } = resolved;
  const position = positionFromTerms(workingMesh, resolved.terms);
  const tangents = boundary
    ? scheme === 'loop'
      ? loopBoundaryTangentTerms(workingMesh, topology, vertex)
      : catmullClarkBoundaryTangentTerms(workingMesh, topology, vertex)
    : scheme === 'loop'
      ? loopTangentTerms(workingMesh, topology, vertex, valence)
      : quadTangentTerms(workingMesh, topology, vertex, valence);
  const vectorTangents: [Vec3, Vec3] = [sumTerms(workingMesh, tangents.t1), sumTerms(workingMesh, tangents.t2)];
  return {
    scheme,
    vertex,
    boundary,
    valence,
    position,
    tangents: vectorTangents,
    normal: normalFromTangents(workingMesh, topology, vertex, vectorTangents),
  };
}

export function evaluateLimit(mesh: PolygonMesh, scheme: SubdivisionScheme, vertexRaw: number): LimitEvaluation {
  const vertex = cellVertexIndex(mesh, vertexRaw);
  return evaluationFromStencil(resolveLimitStencil(mesh, scheme, vertex));
}

/**
 * Batch exact smooth-limit evaluation. Builds the subdivision topology once
 * and reuses it for every vertex. For Catmull-Clark cages with non-quad faces
 * the working mesh is refined once, but returned evaluations still correspond
 * to the original input vertices (the first V refined vertices).
 */
export function evaluateLimits(mesh: PolygonMesh, scheme: SubdivisionScheme): LimitEvaluation[] {
  if (scheme === 'catmull-clark') {
    const context = catmullClarkContext(mesh);
    const evaluations: LimitEvaluation[] = [];
    for (let vertex = 0; vertex < mesh.vertices.length; vertex++) {
      evaluations.push(evaluationFromStencil(catmullClarkStencilWithContext(mesh, context, vertex)));
    }
    return evaluations;
  }
  if (scheme === 'loop') {
    const topology = new PolygonTopology(mesh);
    const evaluations: LimitEvaluation[] = [];
    for (let vertex = 0; vertex < mesh.vertices.length; vertex++) {
      evaluations.push(evaluationFromStencil(loopStencil(mesh, topology, vertex)));
    }
    return evaluations;
  }
  throw new Error(`Unsupported subdivision scheme: ${String(scheme)}`);
}

/** Limit position only; convenience wrapper around evaluateLimit. */
export function limitPosition(mesh: PolygonMesh, scheme: SubdivisionScheme, vertex: number): Vec3 {
  return evaluateLimit(mesh, scheme, vertex).position;
}
