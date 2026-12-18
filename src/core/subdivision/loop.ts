/**
 * Loop refinement for manifold triangle cages.
 *
 * Rules:
 * - interior edge: 3/8(a + b) + 1/8(c + d), c/d opposite vertices of the two
 *   adjacent triangles; boundary edge: midpoint;
 * - interior vertex: (1 - n*beta)V + beta * sum(neighbors), with
 *   beta = (1/n)[5/8 - (3/8 + 1/4 cos(2*pi/n))^2];
 * - boundary vertex: 3/4 V + 1/8 P_prev + 1/8 P_next.
 *
 * The regular region is the quartic box spline. Creases/corners are deferred
 * to the semantic layer; the core smooths boundaries by the cubic-like rule.
 */

import type { Vec3 } from '../math.js';
import { PolygonTopology } from './topology.js';
import {
  assertSubdivisionLevels,
  clonePolygonMesh,
  type PolygonMesh,
} from './types.js';

function isTriangle(mesh: PolygonMesh): boolean {
  return mesh.faces.every((face) => face.length === 3);
}

/** Loop interior vertex weight beta(n); the pullback and refinement share it. */
export function loopBeta(n: number): number {
  return (1 / n) * (5 / 8 - (3 / 8 + Math.cos((2 * Math.PI) / n) / 4) ** 2);
}

export function loopStep(mesh: PolygonMesh): PolygonMesh {
  if (!isTriangle(mesh)) throw new Error('Loop subdivision requires a triangle cage');
  const topology = new PolygonTopology(mesh);
  const { vertices, faces } = mesh;
  const vertexCount = vertices.length;
  const edgeCount = topology.edges.length;

  const newVertices: Vec3[] = new Array(vertexCount + edgeCount);
  for (let vertex = 0; vertex < vertexCount; vertex++) {
    const point = vertices[vertex]!;
    const boundary = topology.boundaryNeighbors[vertex];
    if (boundary) {
      const p0 = vertices[boundary[0]]!;
      const p1 = vertices[boundary[1]]!;
      newVertices[vertex] = [
        0.75 * point[0] + 0.125 * p0[0] + 0.125 * p1[0],
        0.75 * point[1] + 0.125 * p0[1] + 0.125 * p1[1],
        0.75 * point[2] + 0.125 * p0[2] + 0.125 * p1[2],
      ];
      continue;
    }
    const incidentEdges = topology.incidentEdges[vertex]!;
    const n = incidentEdges.length;
    if (n < 2) throw new Error(`Loop vertex ${vertex} has valence ${n}; an interior vertex needs at least two incident edges`);
    const beta = loopBeta(n);
    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (const edgeId of incidentEdges) {
      const edge = topology.edges[edgeId]!;
      const neighbor = vertices[edge.a === vertex ? edge.b : edge.a]!;
      sx += neighbor[0];
      sy += neighbor[1];
      sz += neighbor[2];
    }
    const keep = 1 - n * beta;
    newVertices[vertex] = [
      keep * point[0] + beta * sx,
      keep * point[1] + beta * sy,
      keep * point[2] + beta * sz,
    ];
  }

  for (const edge of topology.edges) {
    const a = vertices[edge.a]!;
    const b = vertices[edge.b]!;
    if (edge.faceIds.length === 2) {
      const f0 = faces[edge.faceIds[0]!]!;
      const f1 = faces[edge.faceIds[1]!]!;
      const c = f0.find((vertex) => vertex !== edge.a && vertex !== edge.b);
      const d = f1.find((vertex) => vertex !== edge.a && vertex !== edge.b);
      if (c === undefined || d === undefined) throw new Error(`Loop edge (${edge.a}, ${edge.b}) has no opposite vertex`);
      const pc = vertices[c]!;
      const pd = vertices[d]!;
      newVertices[vertexCount + edge.id] = [
        0.375 * (a[0] + b[0]) + 0.125 * (pc[0] + pd[0]),
        0.375 * (a[1] + b[1]) + 0.125 * (pc[1] + pd[1]),
        0.375 * (a[2] + b[2]) + 0.125 * (pc[2] + pd[2]),
      ];
    } else {
      newVertices[vertexCount + edge.id] = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5];
    }
  }

  const newFaces: number[][] = [];
  for (let faceId = 0; faceId < faces.length; faceId++) {
    const [a, b, c] = faces[faceId]!;
    const edgeIds = topology.faceEdgeIds[faceId]!;
    const eAB = vertexCount + edgeIds[0]!;
    const eBC = vertexCount + edgeIds[1]!;
    const eCA = vertexCount + edgeIds[2]!;
    newFaces.push([a!, eAB, eCA], [eAB, b!, eBC], [eCA, eBC, c!], [eAB, eBC, eCA]);
  }
  return { vertices: newVertices, faces: newFaces };
}

/** Apply `levels` uniform Loop refinements. Level 0 returns a copy. */
export function subdivideLoop(mesh: PolygonMesh, levels = 1): PolygonMesh {
  assertSubdivisionLevels(levels);
  if (levels === 0) return clonePolygonMesh(mesh);
  let current = mesh;
  for (let level = 0; level < levels; level++) current = loopStep(current);
  return current;
}
