/**
 * Polycount-oriented cage-topology diagnostics for semantic SubD surfaces.
 *
 * This is a derived, read-only heuristic readout, not a validity verdict.
 * Catmull-Clark treats all-quad, 4-valent interior cages as regular; Loop
 * treats all-triangle, 6-valent interior cages as regular. Non-quad faces and
 * extraordinary vertices are not errors: they are the places where topology
 * controls flow, feature placement and subdivision artifacts. The notes flag
 * them explicitly so an author or agent can decide whether they are intended.
 */

import { PolygonTopology } from './topology.js';
import type { PolygonMesh, SubdivisionScheme } from './types.js';

export interface SubdTopologyLint {
  scheme: SubdivisionScheme;
  faceCount: number;
  triangleFaceCount: number;
  quadFaceCount: number;
  ngonFaceCount: number;
  quadFaceRatio: number;
  regularInteriorValence: number;
  interiorVertexCount: number;
  boundaryVertexCount: number;
  interiorValenceHistogram: Record<string, number>;
  irregularInteriorVertexCount: number;
  lowValenceInteriorVertexCount: number;
  highValenceInteriorVertexCount: number;
  notes: string[];
}

function valenceHistogramText(histogram: Record<string, number>): string {
  return Object.entries(histogram)
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([valence, count]) => `${valence}:${count}`)
    .join(', ');
}

export function analyzeSubdTopology(mesh: PolygonMesh, scheme: SubdivisionScheme): SubdTopologyLint {
  const topology = new PolygonTopology(mesh);
  const triangleFaceCount = mesh.faces.filter((face) => face.length === 3).length;
  const quadFaceCount = mesh.faces.filter((face) => face.length === 4).length;
  const ngonFaceCount = mesh.faces.length - triangleFaceCount - quadFaceCount;
  const regularInteriorValence = scheme === 'loop' ? 6 : 4;
  const valenceCounts = new Map<number, number>();
  let interiorVertexCount = 0;
  let boundaryVertexCount = 0;
  let irregularInteriorVertexCount = 0;
  let lowValenceInteriorVertexCount = 0;
  let highValenceInteriorVertexCount = 0;
  for (let vertex = 0; vertex < mesh.vertices.length; vertex++) {
    if (topology.boundaryNeighbors[vertex]) {
      boundaryVertexCount++;
      continue;
    }
    interiorVertexCount++;
    const valence = topology.incidentEdges[vertex]!.length;
    valenceCounts.set(valence, (valenceCounts.get(valence) ?? 0) + 1);
    if (valence !== regularInteriorValence) {
      irregularInteriorVertexCount++;
      if (valence < regularInteriorValence) lowValenceInteriorVertexCount++;
      else highValenceInteriorVertexCount++;
    }
  }
  const interiorValenceHistogram: Record<string, number> = {};
  for (const [valence, count] of [...valenceCounts.entries()].sort((a, b) => a[0] - b[0])) {
    interiorValenceHistogram[String(valence)] = count;
  }
  const notes: string[] = [];
  if (scheme === 'catmull-clark' && triangleFaceCount + ngonFaceCount > 0) {
    notes.push(
      `${triangleFaceCount} triangle and ${ngonFaceCount} n-gon face(s): Catmull-Clark accepts them, but the first refinement introduces additional extraordinary vertices; quad-dominant cages make loop flow and pole placement more predictable.`,
    );
  }
  if (scheme === 'loop' && triangleFaceCount !== mesh.faces.length) {
    notes.push('Loop requires an all-triangle cage; non-triangle faces are not regular Loop topology.');
  }
  if (irregularInteriorVertexCount > 0) {
    notes.push(
      `${irregularInteriorVertexCount} irregular interior vertex/vertices (${scheme === 'loop' ? 'Loop regular valence 6' : 'Catmull-Clark regular valence 4'}; histogram ${valenceHistogramText(interiorValenceHistogram)}): extraordinary vertices shape the limit surface locally; place them intentionally and keep them away from high-deformation or high-visibility areas when possible.`,
    );
  }
  if (boundaryVertexCount > 0) {
    notes.push(`${boundaryVertexCount} boundary vertex/vertices: the surface is open and uses the boundary curve rule rather than a closed-cage rule.`);
  }
  if (notes.length === 0) {
    notes.push(
      scheme === 'loop'
        ? 'Closed all-triangle cage with regular valence-6 interior vertices.'
        : 'Closed all-quad cage with regular valence-4 interior vertices.',
    );
  }
  return {
    scheme,
    faceCount: mesh.faces.length,
    triangleFaceCount,
    quadFaceCount,
    ngonFaceCount,
    quadFaceRatio: mesh.faces.length > 0 ? quadFaceCount / mesh.faces.length : 0,
    regularInteriorValence,
    interiorVertexCount,
    boundaryVertexCount,
    interiorValenceHistogram,
    irregularInteriorVertexCount,
    lowValenceInteriorVertexCount,
    highValenceInteriorVertexCount,
    notes,
  };
}
