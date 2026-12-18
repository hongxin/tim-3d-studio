/**
 * Catmull-Clark refinement for manifold polygon cages.
 *
 * Rules (uniform, primal):
 * - face point = centroid of the face;
 * - interior edge point = (a + b + facePoint1 + facePoint2) / 4;
 * - boundary edge point = midpoint(a, b);
 * - interior vertex point = (Q + 2R + (n-3)V) / n, where Q averages incident
 *   face points and R averages incident old edge midpoints;
 * - boundary vertex point = 3/4 V + 1/8 P_prev + 1/8 P_next.
 *
 * The regular region is the bicubic uniform B-spline. Boundary curves use the
 * cubic B-spline rule. Crease/corner tags are a later semantic layer; this
 * core always uses the smooth boundary rule. All faces become quads after the
 * first refinement.
 */

import type { Vec3 } from '../math.js';
import { PolygonTopology } from './topology.js';
import {
  assertSubdivisionLevels,
  clonePolygonMesh,
  type PolygonMesh,
} from './types.js';

function average(points: readonly Vec3[]): Vec3 {
  let x = 0;
  let y = 0;
  let z = 0;
  for (const p of points) {
    x += p[0];
    y += p[1];
    z += p[2];
  }
  const inverse = 1 / points.length;
  return [x * inverse, y * inverse, z * inverse];
}

export function catmullClarkStep(mesh: PolygonMesh): PolygonMesh {
  const topology = new PolygonTopology(mesh);
  const { vertices, faces } = mesh;
  const faceCount = faces.length;
  const edgeCount = topology.edges.length;
  const vertexCount = vertices.length;

  const facePoints: Vec3[] = faces.map((face) => average(face.map((vertex) => vertices[vertex]!)));

  const edgeMidpoints: Vec3[] = topology.edges.map((edge) => {
    const a = vertices[edge.a]!;
    const b = vertices[edge.b]!;
    return [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5];
  });

  // New vertices: moved originals, edge points, face points.
  const newVertices: Vec3[] = new Array(vertexCount + edgeCount + faceCount);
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
    const incidentFaces = topology.incidentFaces[vertex]!;
    const incidentEdges = topology.incidentEdges[vertex]!;
    const valence = incidentEdges.length;
    const q = average(incidentFaces.map((faceId) => facePoints[faceId]!));
    const r = average(incidentEdges.map((edgeId) => edgeMidpoints[edgeId]!));
    newVertices[vertex] = [
      (q[0] + 2 * r[0] + (valence - 3) * point[0]) / valence,
      (q[1] + 2 * r[1] + (valence - 3) * point[1]) / valence,
      (q[2] + 2 * r[2] + (valence - 3) * point[2]) / valence,
    ];
  }

  for (const edge of topology.edges) {
    const a = vertices[edge.a]!;
    const b = vertices[edge.b]!;
    if (edge.faceIds.length === 2) {
      const f0 = facePoints[edge.faceIds[0]!]!;
      const f1 = facePoints[edge.faceIds[1]!]!;
      newVertices[vertexCount + edge.id] = [
        (a[0] + b[0] + f0[0] + f1[0]) * 0.25,
        (a[1] + b[1] + f0[1] + f1[1]) * 0.25,
        (a[2] + b[2] + f0[2] + f1[2]) * 0.25,
      ];
    } else {
      newVertices[vertexCount + edge.id] = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5];
    }
  }
  for (let faceId = 0; faceId < faceCount; faceId++) {
    newVertices[vertexCount + edgeCount + faceId] = facePoints[faceId]!;
  }

  const newFaces: number[][] = [];
  for (let faceId = 0; faceId < faceCount; faceId++) {
    const face = faces[faceId]!;
    const facePointIndex = vertexCount + edgeCount + faceId;
    const edgeIds = topology.faceEdgeIds[faceId]!;
    for (let i = 0; i < face.length; i++) {
      const previousEdge = edgeIds[(i - 1 + face.length) % face.length]!;
      const nextEdge = edgeIds[i]!;
      newFaces.push([face[i]!, vertexCount + nextEdge, facePointIndex, vertexCount + previousEdge]);
    }
  }
  return { vertices: newVertices, faces: newFaces };
}

/** Apply `levels` uniform Catmull-Clark refinements. Level 0 returns a copy. */
export function subdivideCatmullClark(mesh: PolygonMesh, levels = 1): PolygonMesh {
  assertSubdivisionLevels(levels);
  if (levels === 0) return clonePolygonMesh(mesh);
  let current = mesh;
  for (let level = 0; level < levels; level++) current = catmullClarkStep(current);
  return current;
}
