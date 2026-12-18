/**
 * Adjoints (pullbacks) of uniform Catmull-Clark and Loop refinement.
 *
 * These are exact transposes of one refinement step. They map a gradient on
 * the refined vertex positions back to the coarse cage. Limits, crease tags
 * and adaptive refinement are not handled here.
 */

import { loopBeta } from '../subdivision/loop.js';
import { catmullClarkStep } from '../subdivision/catmull-clark.js';
import { loopStep } from '../subdivision/loop.js';
import { PolygonTopology } from '../subdivision/topology.js';
import { assertSubdivisionLevels, type PolygonMesh, type SubdivisionScheme } from '../subdivision/types.js';
import type { Vec3 } from '../math.js';

function zeros(count: number): Vec3[] {
  return Array.from({ length: count }, () => [0, 0, 0] as Vec3);
}

function addScaled(target: Vec3, source: Vec3, scale: number): void {
  target[0] += source[0] * scale;
  target[1] += source[1] * scale;
  target[2] += source[2] * scale;
}

function assertGradientLength(gradient: Vec3[], expected: number, label: string): void {
  if (gradient.length !== expected) throw new Error(`${label} gradient length ${gradient.length} does not match ${expected} vertices`);
}

/**
 * Transpose of one Catmull-Clark step.
 *
 * Refined indices are [moved originals | edge points | face points]. Face and
 * edge midpoint intermediates are separately accumulated before being mapped
 * to the old vertices.
 */
export function pullbackCatmullClarkStep(mesh: PolygonMesh, gradient: Vec3[]): Vec3[] {
  const topology = new PolygonTopology(mesh);
  const vertexCount = mesh.vertices.length;
  const edgeCount = topology.edges.length;
  const faceCount = mesh.faces.length;
  assertGradientLength(gradient, vertexCount + edgeCount + faceCount, 'Catmull-Clark');
  const gOld = zeros(vertexCount);
  const gFaceMid = zeros(faceCount);
  const gEdgeMid = zeros(edgeCount);

  for (let face = 0; face < faceCount; face++) {
    addScaled(gFaceMid[face]!, gradient[vertexCount + edgeCount + face]!, 1);
  }

  for (const edge of topology.edges) {
    const ge = gradient[vertexCount + edge.id]!;
    if (edge.faceIds.length === 2) {
      addScaled(gOld[edge.a]!, ge, 0.25);
      addScaled(gOld[edge.b]!, ge, 0.25);
      addScaled(gFaceMid[edge.faceIds[0]!]!, ge, 0.25);
      addScaled(gFaceMid[edge.faceIds[1]!]!, ge, 0.25);
    } else {
      addScaled(gOld[edge.a]!, ge, 0.5);
      addScaled(gOld[edge.b]!, ge, 0.5);
    }
  }

  for (let vertex = 0; vertex < vertexCount; vertex++) {
    const gv = gradient[vertex]!;
    const boundary = topology.boundaryNeighbors[vertex];
    if (boundary) {
      addScaled(gOld[vertex]!, gv, 0.75);
      addScaled(gOld[boundary[0]!]!, gv, 0.125);
      addScaled(gOld[boundary[1]!]!, gv, 0.125);
      continue;
    }
    const incidentEdges = topology.incidentEdges[vertex]!;
    const incidentFaces = topology.incidentFaces[vertex]!;
    const n = incidentEdges.length;
    if (incidentFaces.length !== n) {
      throw new Error(`Catmull-Clark interior vertex ${vertex} has ${incidentFaces.length} faces and ${n} edges`);
    }
    addScaled(gOld[vertex]!, gv, (n - 3) / n);
    for (const face of incidentFaces) addScaled(gFaceMid[face]!, gv, 1 / (n * n));
    for (const edge of incidentEdges) addScaled(gEdgeMid[edge]!, gv, 2 / (n * n));
  }

  for (let face = 0; face < faceCount; face++) {
    const gf = gFaceMid[face]!;
    const faceVertices = mesh.faces[face]!;
    const scale = 1 / faceVertices.length;
    for (const vertex of faceVertices) addScaled(gOld[vertex]!, gf, scale);
  }
  for (const edge of topology.edges) {
    const gm = gEdgeMid[edge.id]!;
    addScaled(gOld[edge.a]!, gm, 0.5);
    addScaled(gOld[edge.b]!, gm, 0.5);
  }
  return gOld;
}

/** Transpose of one Loop refinement step (old vertices + edge points). */
export function pullbackLoopStep(mesh: PolygonMesh, gradient: Vec3[]): Vec3[] {
  const topology = new PolygonTopology(mesh);
  const vertexCount = mesh.vertices.length;
  const edgeCount = topology.edges.length;
  assertGradientLength(gradient, vertexCount + edgeCount, 'Loop');
  const gOld = zeros(vertexCount);

  for (let vertex = 0; vertex < vertexCount; vertex++) {
    const gv = gradient[vertex]!;
    const boundary = topology.boundaryNeighbors[vertex];
    if (boundary) {
      addScaled(gOld[vertex]!, gv, 0.75);
      addScaled(gOld[boundary[0]!]!, gv, 0.125);
      addScaled(gOld[boundary[1]!]!, gv, 0.125);
      continue;
    }
    const incidentEdges = topology.incidentEdges[vertex]!;
    const n = incidentEdges.length;
    const beta = loopBeta(n);
    addScaled(gOld[vertex]!, gv, 1 - n * beta);
    for (const edge of incidentEdges) {
      const neighbor = topology.edges[edge]!.a === vertex ? topology.edges[edge]!.b : topology.edges[edge]!.a;
      addScaled(gOld[neighbor]!, gv, beta);
    }
  }

  for (const edge of topology.edges) {
    const ge = gradient[vertexCount + edge.id]!;
    if (edge.faceIds.length === 2) {
      const f0 = mesh.faces[edge.faceIds[0]!]!;
      const f1 = mesh.faces[edge.faceIds[1]!]!;
      const c = f0.find((vertex) => vertex !== edge.a && vertex !== edge.b);
      const d = f1.find((vertex) => vertex !== edge.a && vertex !== edge.b);
      if (c === undefined || d === undefined) throw new Error(`Loop edge (${edge.a}, ${edge.b}) has no opposite vertex`);
      addScaled(gOld[edge.a]!, ge, 0.375);
      addScaled(gOld[edge.b]!, ge, 0.375);
      addScaled(gOld[c]!, ge, 0.125);
      addScaled(gOld[d]!, ge, 0.125);
    } else {
      addScaled(gOld[edge.a]!, ge, 0.5);
      addScaled(gOld[edge.b]!, ge, 0.5);
    }
  }
  return gOld;
}

/**
 * Pull a final-level vertex gradient through `levels` refinements. The
 * supplied cage must be the same topology as the one used to produce the
 * refined geometry whose gradient is passed in.
 */
export function pullbackSubdivision(
  cage: PolygonMesh,
  scheme: SubdivisionScheme,
  levels: number,
  finalGradient: Vec3[],
): Vec3[] {
  if (scheme !== 'catmull-clark' && scheme !== 'loop') throw new Error(`unsupported subdivision scheme: ${String(scheme)}`);
  assertSubdivisionLevels(levels);
  let meshes: PolygonMesh[] = [cage];
  for (let level = 0; level < levels; level++) {
    const current = meshes[meshes.length - 1]!;
    meshes.push(scheme === 'catmull-clark' ? catmullClarkStep(current) : loopStep(current));
  }
  assertGradientLength(finalGradient, meshes[meshes.length - 1]!.vertices.length, 'SubD final');
  let gradient = finalGradient.map((point) => [point[0], point[1], point[2]] as Vec3);
  for (let level = levels - 1; level >= 0; level--) {
    gradient = scheme === 'catmull-clark'
      ? pullbackCatmullClarkStep(meshes[level]!, gradient)
      : pullbackLoopStep(meshes[level]!, gradient);
  }
  return gradient;
}
