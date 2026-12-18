import { subdivideCatmullClark } from './catmull-clark.js';
import { subdivideLoop } from './loop.js';
import {
  assertSubdivisionLevels,
  type PolygonMesh,
  type SubdivisionScheme,
} from './types.js';

export * from './types.js';
export * from './topology.js';
export * from './catmull-clark.js';
export * from './loop.js';

/** Refine a validated cage with one of the supported uniform schemes. */
export function subdivide(mesh: PolygonMesh, scheme: SubdivisionScheme, levels = 1): PolygonMesh {
  assertSubdivisionLevels(levels);
  if (scheme === 'catmull-clark') return subdivideCatmullClark(mesh, levels);
  if (scheme === 'loop') return subdivideLoop(mesh, levels);
  throw new Error(`Unsupported subdivision scheme: ${String(scheme)}`);
}

export * from './tagged.js';
export * from './limit.js';
export * from './display.js';
export * from './topology-lint.js';
export * from './ring-loop.js';
