/** Core polygon-cage types for semantic subdivision surfaces. */

import type { Vec3 } from '../math.js';

export type SubdivisionScheme = 'catmull-clark' | 'loop';

export interface PolygonMesh {
  /** Control-cage vertex positions. */
  vertices: Vec3[];
  /** Face vertex loops, in consistent surface winding. */
  faces: number[][];
}

export interface PolygonMeshSummary {
  vertexCount: number;
  edgeCount: number;
  faceCount: number;
  boundaryEdges: number;
  boundaryLoops: number;
  components: number;
  eulerCharacteristic: number;
  genus: number | null;
  closed: boolean;
}

export interface PolygonEdge {
  id: number;
  /** Endpoint indices, sorted (a < b). */
  a: number;
  b: number;
  /** One face on a boundary edge, two on an interior edge. */
  faceIds: number[];
  boundary: boolean;
}

export const MAX_SUBDIVISION_LEVELS = 6;

export function assertSubdivisionLevels(levels: number): void {
  if (!Number.isInteger(levels) || levels < 0 || levels > MAX_SUBDIVISION_LEVELS) {
    throw new Error(`Subdivision levels must be an integer from 0 through ${MAX_SUBDIVISION_LEVELS}`);
  }
}

export function clonePolygonMesh(mesh: PolygonMesh): PolygonMesh {
  return {
    vertices: mesh.vertices.map((vertex) => [vertex[0], vertex[1], vertex[2]] as Vec3),
    faces: mesh.faces.map((face) => [...face]),
  };
}
