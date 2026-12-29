/**
 * Wire contract shared by the DSH host half and the browser studio.
 * Types only: this file must not import Node or host-only modules at runtime.
 */

import type { HistoryActor, HistoryEntry, Material, Unit } from './document-types.js';
import type { NurbsSurface, SurfaceQuality } from './nurbs-types.js';
import type { Vec3 } from './math-types.js';
import type { DesignInspection } from './intent-types.js';

export type { HistoryActor, HistoryEntry, Material, Unit } from './document-types.js';

export interface RenderMaterial {
  name?: string;
  /** Linear RGB + alpha, glTF convention. */
  color: [number, number, number, number];
  metallic: number;
  roughness: number;
  alphaMode: 'OPAQUE' | 'BLEND' | string;
  doubleSided: boolean;
}

export interface MeshView {
  id: string;
  source: 'sculta' | 'nurbs' | 'subdivision';
  partId: string;
  partName: string;
  /** Base64 of Float32Array xyz positions in display space (glTF Y-up, metres). */
  positions: string;
  /** Base64 of Float32Array xyz normals. */
  normals: string;
  /** Base64 of Uint32Array triangle indices. */
  indices: string;
  /** Optional Gaussian/mean curvature per vertex for NURBS surfaces. */
  curvatureK?: string;
  curvatureH?: string;
  material: RenderMaterial;
  vertexCount: number;
  triangleCount: number;
}

export interface SurfaceView {
  id: string;
  name: string;
  visible: boolean;
  generator: string;
  createdAt: string;
  updatedAt: string;
  surface: NurbsSurface;
  material: Material;
  quality: SurfaceQuality;
}

export interface SolidPartView {
  name: string;
  verts: number;
  faces: number;
  tris: number;
  watertight: boolean;
  consistentWinding: boolean;
  nonManifoldEdges: number;
  boundaryEdges: number;
  degenerateFaces: number;
  components: number;
  genus: number;
  volume: number;
  surfaceArea: number;
  bboxMin: Vec3;
  bboxMax: Vec3;
  size: Vec3;
}

export interface SubdivisionCageView {
  vertexCount: number;
  edgeCount: number;
  faceCount: number;
  boundaryEdges: number;
  boundaryLoops: number;
  components: number;
  eulerCharacteristic: number;
  genus: number | null;
  closed: boolean;
  /** Infinitely sharp crease edges (binary tags). */
  creaseEdgeCount: number;
  /** Finite-positive semi-sharp crease edges. */
  semiSharpEdgeCount: number;
  /** Fixed corner vertices. */
  cornerCount: number;
}

export interface SubdivisionTopologyView {
  scheme: 'catmull-clark' | 'loop';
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

export interface SubdivisionView {
  id: string;
  name: string;
  visible: boolean;
  scheme: 'catmull-clark' | 'loop';
  displayLevel: number;
  /** Requested limit-surface preview mode for this SubD. */
  limitPreview: boolean;
  generator: string;
  createdAt: string;
  updatedAt: string;
  material: Material;
  cage: SubdivisionCageView;
  topology: SubdivisionTopologyView;
  display: { vertexCount: number; triangleCount: number };
}

export interface IsoLinesView {
  /** Base64 of Float32Array line-segment endpoints in display space (3 floats per vertex). */
  positions: string;
}

export interface AssemblyGroupView {
  /** Slash-joined ancestor path, e.g. "roof/panels". */
  path: string;
  /** Number of descendant mesh nodes. */
  meshNodeCount: number;
  /** World-space group origin / pivot in document units. */
  origin?: Vec3;
}

export interface AssemblyMeshNodeView {
  name: string;
  meshIndex: number;
  groupPath?: string;
}

export interface AssemblyMeshShareView {
  meshIndex: number;
  nodes: string[];
}

/** Native Sculta assembly structure retained beside the flattened display list. */
export interface AssemblyView {
  groups: AssemblyGroupView[];
  meshNodes: AssemblyMeshNodeView[];
  sharedMeshes: AssemblyMeshShareView[];
  meshNodeCount: number;
  /** Bounds of all visible Sculta mesh nodes (including instances), in document units. */
  bounds: { min: Vec3; max: Vec3; size: Vec3 } | null;
}

export interface StudioSnapshot {
  sessionId: string;
  documentId: string;
  title: string;
  unit: Unit;
  revision: number;
  createdAt: string;
  updatedAt: string;
  surfaces: SurfaceView[];
  subdivisions: SubdivisionView[];
  solids: SolidPartView[];
  meshes: MeshView[];
  assembly: AssemblyView | null;
  isoLines: Record<string, IsoLinesView>;
  /** Persistent design features/intents plus their current exact evaluation. */
  design: DesignInspection;
  history: HistoryEntry[];
  warnings: string[];
  canUndo: boolean;
  canRedo: boolean;
  metadata: {
    app: string;
    engine: string;
    scultaBlocks: number;
    bridgeAssets: number;
    tessellation: { uPerSpan: number; vPerSpan: number; maxSamples: number };
  };
}

export type StudioAction =
  | { action: 'demo'; example?: 'aurora' | 'vessel' | 'sail' }
  | { action: 'undo' }
  | { action: 'redo' }
  | { action: 'reset' }
  | { action: 'setTitle'; title: string }
  | { action: 'setSolidGroup'; part: string; group: string }
  | { action: 'renameGroup'; from: string; to: string }
  | { action: 'setGroupPivot'; group: string; pivot: string | Vec3 }
  | { action: 'moveInstances'; from: string; to: string }
  | { action: 'translateGroup'; group: string; by: string | Vec3 }
  | { action: 'rotateGroup'; group: string; rotateDeg: string | Vec3 }
  | { action: 'scaleGroup'; group: string; scale: string | number | Vec3 }
  | { action: 'setVisibility'; surfaceId: string; visible: boolean }
  | { action: 'setSubdVisibility'; subdId: string; visible: boolean }
  | { action: 'setSubdMaterial'; subdId: string; color?: string; metallic?: number; roughness?: number; opacity?: number }
  | { action: 'setSubdDisplayLevel'; subdId: string; level: number }
  | { action: 'setSubdLimitPreview'; subdId: string; limitPreview: boolean }
  | { action: 'subdivideSubdCage'; subdId: string; levels?: number }
  | { action: 'deleteSubd'; subdId: string }
  | { action: 'deleteSurface'; surfaceId: string }
  | { action: 'setMaterial'; surfaceId: string; color?: string; metallic?: number; roughness?: number; opacity?: number }
  | { action: 'setPoint'; surfaceId: string; i: number; j: number; point: Vec3; mode?: 'single' | 'transient' | 'commit' | 'cancel' }
  | { action: 'setWeight'; surfaceId: string; i: number; j: number; weight: number; mode?: 'single' | 'transient' | 'commit' | 'cancel' }
  | { action: 'insertKnot'; surfaceId: string; direction: 'u' | 'v'; value: number; times?: number }
  | { action: 'bakeSurface'; surfaceId: string; thickness?: number; name?: string; hideSource?: boolean };

export interface ActionResponse {
  ok: boolean;
  snapshot?: StudioSnapshot;
  error?: string;
}

export interface ApiError {
  error: string;
  code?: string;
}

export interface ClientHello {
  protocol: 1;
  client: string;
  sessionId: string;
}
