/**
 * Convert the semantic document + Sculta runtime into the single snapshot the
 * studio UI needs: exact surface data, PBR render meshes, curvature arrays,
 * isoparametric overlays, solid invariants and bounded history.
 */

import { hexToLinear } from './color.js';
import { redactLocalPaths } from './errors.js';
import {
  displayToModel,
  modelToDisplay,
  normalize,
  type Vec3,
} from './math.js';
import {
  createSurfaceEvaluator,
  surfaceQuality,
  surfaceDomainU,
  surfaceDomainV,
  tessellateSurface,
  type NurbsSurface,
  type SurfaceQuality,
} from './nurbs/surface.js';
import {
  parseGlb,
  type GlbMaterial,
  type ParsedGlb,
} from './geometry/glb.js';
import type {
  AssemblyView,
  MeshView,
  RenderMaterial,
  SolidPartView,
  StudioSnapshot,
  SubdivisionView,
  SurfaceView,
  IsoLinesView,
  MeshView as MeshViewContract,
} from '../shared/contract.js';
import {
  unitToMeters,
  type HistoryEntry,
  type Material,
  type SceneDocument,
  type SurfacePart,
  type Unit,
} from './document.js';
import type { ScultaRuntime } from './sculta/runtime.js';
import { PolygonTopology } from './subdivision/topology.js';
import { analyzeSubdTopology } from './subdivision/topology-lint.js';
import { refineToLimitTriangleMesh, refineToTaggedLimitTriangleMesh, refineToTriangleMesh } from './subdivision/display.js';
import { type SubdPart } from './document.js';
import type { ScultaObservation } from 'sculta-3d';
import { base64ToBytes, bytesToBase64 } from './encoding.js';
import { buildDesignInspection } from './intent/engine.js';

export const DEFAULT_TESSELLATION = { uPerSpan: 8, vPerSpan: 8, maxSamples: 160 } as const;

function b64(bytes: ArrayBufferView): string {
  return bytesToBase64(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
}

function renderMaterialFromNurbs(material: Material): RenderMaterial {
  const [r, g, b] = hexToLinear(material.color);
  const opacity = Math.min(1, Math.max(0.02, material.opacity));
  return {
    name: material.name ?? 'tim3d_surface',
    color: [r, g, b, opacity],
    metallic: material.metallic,
    roughness: material.roughness,
    alphaMode: opacity < 0.999 ? 'BLEND' : 'OPAQUE',
    doubleSided: true,
  };
}

function renderMaterialFromGlb(material: GlbMaterial | null): RenderMaterial {
  if (!material) {
    return {
      name: 'sculta_default',
      color: [0.8, 0.8, 0.8, 1],
      metallic: 0,
      roughness: 0.55,
      alphaMode: 'OPAQUE',
      doubleSided: false,
    };
  }
  const color = [...material.color] as [number, number, number, number];
  if (color[3] === undefined) color[3] = 1;
  return {
    ...(material.name ? { name: material.name } : {}),
    color,
    metallic: material.metallic,
    roughness: material.roughness,
    alphaMode: color[3] < 0.999 ? 'BLEND' : (material.alphaMode ?? 'OPAQUE'),
    doubleSided: material.doubleSided === true,
  };
}

function surfaceQualitySummary(q: SurfaceQuality): SurfaceQuality {
  // The full structure is JSON-safe already; this function exists as the
  // explicit seam for future size trimming of continuity detail.
  return q;
}

function subdivisionView(part: SubdPart, display: { vertexCount: number; triangleCount: number }): SubdivisionView {
  const topology = analyzeSubdTopology(part.cage, part.scheme);
  let cage: Omit<SubdivisionView['cage'], 'creaseEdgeCount' | 'semiSharpEdgeCount' | 'cornerCount'>;
  try {
    cage = new PolygonTopology(part.cage).summary;
  } catch {
    cage = {
      vertexCount: part.cage.vertices.length,
      edgeCount: 0,
      faceCount: part.cage.faces.length,
      boundaryEdges: 0,
      boundaryLoops: 0,
      components: 0,
      eulerCharacteristic: 0,
      genus: null,
      closed: false,
    };
  }
  return {
    id: part.id,
    name: part.name,
    visible: part.visible,
    scheme: part.scheme,
    displayLevel: part.displayLevel,
    limitPreview: part.limitPreview === true,
    generator: part.generator,
    createdAt: part.createdAt,
    updatedAt: part.updatedAt,
    material: part.material,
    cage: {
      vertexCount: cage.vertexCount,
      edgeCount: cage.edgeCount,
      faceCount: cage.faceCount,
      boundaryEdges: cage.boundaryEdges,
      boundaryLoops: cage.boundaryLoops,
      components: cage.components,
      eulerCharacteristic: cage.eulerCharacteristic,
      genus: cage.genus,
      closed: cage.closed,
      creaseEdgeCount: part.creaseEdges.length,
      semiSharpEdgeCount: (part.semiSharpEdges ?? []).length,
      cornerCount: part.corners.length,
    },
    topology,
    display,
  };
}

function toSurfaceView(part: SurfacePart): SurfaceView {
  return {
    id: part.id,
    name: part.name,
    visible: part.visible,
    generator: part.generator,
    createdAt: part.createdAt,
    updatedAt: part.updatedAt,
    surface: part.surface,
    material: part.material,
    quality: surfaceQualitySummary(surfaceQuality(part.surface)),
  };
}

/** Build display-space isoparametric line segments for one NURBS surface. */
export function isoLineSegments(surface: NurbsSurface, unitScale: number, count = 5, samples = 28): Float32Array {
  const [u0, u1] = surfaceDomainU(surface);
  const [v0, v1] = surfaceDomainV(surface);
  const evaluator = createSurfaceEvaluator(surface, false);
  const out: number[] = [];
  const pushSeg = (a: Vec3, b: Vec3): void => {
    const A = modelToDisplay(a, unitScale);
    const B = modelToDisplay(b, unitScale);
    out.push(A[0], A[1], A[2], B[0], B[1], B[2]);
  };
  for (let k = 0; k < count; k++) {
    const v = v0 + ((v1 - v0) * k) / (count - 1);
    let prev: Vec3 | null = null;
    for (let i = 0; i <= samples; i++) {
      const u = u0 + ((u1 - u0) * i) / samples;
      const p = evaluator.eval(u, v).point;
      if (prev) pushSeg(prev, p);
      prev = p;
    }
  }
  for (let k = 0; k < count; k++) {
    const u = u0 + ((u1 - u0) * k) / (count - 1);
    let prev: Vec3 | null = null;
    for (let i = 0; i <= samples; i++) {
      const v = v0 + ((v1 - v0) * i) / samples;
      const p = evaluator.eval(u, v).point;
      if (prev) pushSeg(prev, p);
      prev = p;
    }
  }
  return new Float32Array(out);
}

function solidPartsFromObservation(observation: ScultaObservation | null): SolidPartView[] {
  if (!observation || !observation.parts) return [];
  return Object.entries(observation.parts).map(([name, inv]) => ({
    name,
    verts: inv.verts,
    faces: inv.faces,
    tris: inv.tris,
    watertight: inv.watertight,
    consistentWinding: inv.consistent_winding,
    nonManifoldEdges: inv.non_manifold_edges,
    boundaryEdges: inv.boundary_edges,
    degenerateFaces: inv.degenerate_faces,
    components: inv.components,
    genus: inv.genus,
    volume: inv.volume,
    surfaceArea: inv.surface_area,
    bboxMin: inv.bbox_min,
    bboxMax: inv.bbox_max,
    size: inv.size,
  }));
}

function solidMeshes(parsed: ParsedGlb): {
  meshes: MeshView[];
  warnings: string[];
  bounds: { min: Vec3; max: Vec3 } | null;
} {
  const meshes: MeshView[] = [];
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  let hasBounds = false;
  for (const part of parsed.parts) {
    part.primitives.forEach((prim, index) => {
      for (let i = 0; i + 2 < prim.positions.length; i += 3) {
        const p = [prim.positions[i]!, prim.positions[i + 1]!, prim.positions[i + 2]!] as const;
        for (let k = 0; k < 3; k++) {
          min[k] = Math.min(min[k]!, p[k]!);
          max[k] = Math.max(max[k]!, p[k]!);
        }
        hasBounds = true;
      }
      meshes.push({
        id: `sculta:${part.name}:${index}`,
        source: 'sculta',
        partId: `sculta:${part.name}`,
        partName: part.name,
        positions: b64(prim.positions),
        normals: b64(prim.normals),
        indices: b64(prim.indices),
        material: renderMaterialFromGlb(prim.material),
        vertexCount: prim.positions.length / 3,
        triangleCount: Math.floor(prim.indices.length / 3),
      });
    });
  }
  return { meshes, warnings: parsed.warnings, bounds: hasBounds ? { min, max } : null };
}

function displayBoundsToModel(
  bounds: { min: Vec3; max: Vec3 } | null,
  unitScale: number,
): { min: Vec3; max: Vec3; size: Vec3 } | null {
  if (!bounds) return null;
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const x of [bounds.min[0], bounds.max[0]]) {
    for (const y of [bounds.min[1], bounds.max[1]]) {
      for (const z of [bounds.min[2], bounds.max[2]]) {
        const p = displayToModel([x!, y!, z!], unitScale);
        for (let k = 0; k < 3; k++) {
          min[k] = Math.min(min[k]!, p[k]!);
          max[k] = Math.max(max[k]!, p[k]!);
        }
      }
    }
  }
  return { min, max, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] };
}

export interface BuildSnapshotOptions {
  doc: SceneDocument;
  runtime: ScultaRuntime | null;
  canUndo: boolean;
  canRedo: boolean;
  lastError?: string;
  tessellation?: { uPerSpan: number; vPerSpan: number; maxSamples: number };
}

export function buildSnapshot(options: BuildSnapshotOptions): StudioSnapshot {
  const { doc, runtime, canUndo, canRedo } = options;
  const tess = options.tessellation ?? DEFAULT_TESSELLATION;
  const warnings: string[] = [];
  const unitScale = unitToMeters(doc.unit as Unit);
  const surfaces = doc.surfaces.map(toSurfaceView);
  const subdivisions: SubdivisionView[] = [];
  const meshes: MeshView[] = [];
  const isoLines: Record<string, IsoLinesView> = {};

  for (const part of doc.surfaces) {
    if (!part.visible) continue;
    try {
      const mesh = tessellateSurface(part.surface, {
        uPerSpan: tess.uPerSpan,
        vPerSpan: tess.vPerSpan,
        maxSamples: tess.maxSamples,
      });
      const positionCount = mesh.uCount * mesh.vCount;
      const positions = new Float32Array(positionCount * 3);
      const normals = new Float32Array(positionCount * 3);
      for (let i = 0; i < positionCount; i++) {
        const p = modelToDisplay(
          [mesh.positions[i * 3]!, mesh.positions[i * 3 + 1]!, mesh.positions[i * 3 + 2]!],
          unitScale,
        );
        positions[i * 3] = p[0];
        positions[i * 3 + 1] = p[1];
        positions[i * 3 + 2] = p[2];
        const n = normalize(
          modelToDisplay([mesh.normals[i * 3]!, mesh.normals[i * 3 + 1]!, mesh.normals[i * 3 + 2]!], 1),
        );
        normals[i * 3] = n[0];
        normals[i * 3 + 1] = n[1];
        normals[i * 3 + 2] = n[2];
      }
      meshes.push({
        id: `nurbs:${part.id}`,
        source: 'nurbs',
        partId: `nurbs:${part.id}`,
        partName: part.name,
        positions: b64(positions),
        normals: b64(normals),
        indices: b64(mesh.indices),
        curvatureK: b64(mesh.gaussian),
        curvatureH: b64(mesh.mean),
        material: renderMaterialFromNurbs(part.material),
        vertexCount: positionCount,
        triangleCount: Math.floor(mesh.indices.length / 3),
      });
      const lines = isoLineSegments(part.surface, unitScale);
      isoLines[part.id] = { positions: b64(lines) };
    } catch (error) {
      warnings.push(`NURBS part "${part.name}" could not be tessellated: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  for (const part of doc.subdivisions) {
    try {
      const hasSubdTags = part.creaseEdges.length > 0 || (part.semiSharpEdges ?? []).length > 0 || part.corners.length > 0;
      let refined;
      if (part.limitPreview === true) {
        if (hasSubdTags) {
          try {
            refined = refineToTaggedLimitTriangleMesh(part.cage, part.scheme, part.displayLevel, {
              creaseEdges: part.creaseEdges,
              semiSharpEdges: part.semiSharpEdges ?? [],
              corners: part.corners,
            });
          } catch (error) {
            warnings.push(`Limit preview for SubD "${part.name}" fell back to display refinement: ${error instanceof Error ? error.message : String(error)}`);
            refined = refineToTriangleMesh(part.cage, part.scheme, part.displayLevel, {
              creaseEdges: part.creaseEdges,
              semiSharpEdges: part.semiSharpEdges ?? [],
              corners: part.corners,
            });
          }
        } else {
          refined = refineToLimitTriangleMesh(part.cage, part.scheme, part.displayLevel);
        }
      } else {
        refined = refineToTriangleMesh(part.cage, part.scheme, part.displayLevel, {
          creaseEdges: part.creaseEdges,
          semiSharpEdges: part.semiSharpEdges ?? [],
          corners: part.corners,
        });
      }
      const display = { vertexCount: refined.positions.length / 3, triangleCount: refined.indices.length / 3 };
      subdivisions.push(subdivisionView(part, display));
      if (!part.visible) continue;
      const positions = new Float32Array(refined.positions.length);
      const normals = new Float32Array(refined.normals.length);
      for (let i = 0; i < refined.positions.length; i += 3) {
        const p = modelToDisplay(
          [refined.positions[i]!, refined.positions[i + 1]!, refined.positions[i + 2]!],
          unitScale,
        );
        positions[i] = p[0];
        positions[i + 1] = p[1];
        positions[i + 2] = p[2];
      }
      for (let i = 0; i < refined.normals.length; i += 3) {
        const n = normalize(
          modelToDisplay([refined.normals[i]!, refined.normals[i + 1]!, refined.normals[i + 2]!], 1),
        );
        normals[i] = n[0];
        normals[i + 1] = n[1];
        normals[i + 2] = n[2];
      }
      meshes.push({
        id: `subdivision:${part.id}`,
        source: 'subdivision',
        partId: `subdivision:${part.id}`,
        partName: part.name,
        positions: b64(positions),
        normals: b64(normals),
        indices: b64(refined.indices),
        material: renderMaterialFromNurbs(part.material),
        vertexCount: display.vertexCount,
        triangleCount: display.triangleCount,
      });
    } catch (error) {
      warnings.push(`SubD part "${part.name}" could not be refined: ${error instanceof Error ? error.message : String(error)}`);
      subdivisions.push(subdivisionView(part, { vertexCount: 0, triangleCount: 0 }));
    }
  }

  let solids: SolidPartView[] = [];
  let assembly: AssemblyView | null = null;
  if (runtime) {
    let observation: ScultaObservation | null = null;
    try {
      observation = runtime.inspect();
      solids = solidPartsFromObservation(observation);
    } catch (error) {
      warnings.push(`Sculta inspection failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (doc.sculta.blocks.length > 0) {
      try {
        const glb = runtime.exportGlb();
        const parsed = parseGlb(glb);
        const result = solidMeshes(parsed);
        meshes.push(...result.meshes);
        warnings.push(...result.warnings);
        if (parsed.sceneStructure) {
          assembly = {
            groups: parsed.sceneStructure.groups.map((group) => ({
              ...group,
              ...(group.origin ? { origin: displayToModel(group.origin, unitScale) } : {}),
            })),
            meshNodes: parsed.sceneStructure.meshNodes,
            sharedMeshes: parsed.sceneStructure.sharedMeshes,
            meshNodeCount: parsed.sceneStructure.meshNodes.length,
            bounds: displayBoundsToModel(result.bounds, unitScale),
          };
        }
      } catch (error) {
        warnings.push(`Sculta mesh extraction failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    for (const w of runtime.warnings) warnings.push(w);
  }
  if (options.lastError) warnings.push(options.lastError);
  const design = buildDesignInspection(doc);
  const designFailures = design.report.evaluations.filter((evaluation) => evaluation.evaluation !== 'pass').length;
  if (design.report.active > 0 && designFailures > 0) {
    warnings.push(
      `Design intents: ${designFailures} active intent${designFailures === 1 ? '' : 's'} currently violated/error (${design.report.failedHard} hard, ${design.report.failedSoft} soft, ${design.report.errors} probe error). Use tim3d_intent to inspect or explicitly revise the ledger before the next geometry edit.`,
    );
  }

  return {
    sessionId: doc.sessionId,
    documentId: doc.id,
    title: doc.title,
    unit: doc.unit,
    revision: doc.revision,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    surfaces,
    subdivisions,
    solids,
    meshes,
    assembly,
    isoLines,
    design,
    history: doc.history.slice(-60),
    warnings: warnings.map(redactLocalPaths),
    canUndo,
    canRedo,
    metadata: {
      app: 'Tim 3D Studio',
      engine: 'rational NURBS + semantic SubD + Sculta WASM',
      scultaBlocks: doc.sculta.blocks.length,
      bridgeAssets: Object.keys(doc.sculta.assets).length,
      tessellation: { ...tess },
    },
  };
}

/** Helper for tests and diagnostics: non-base64 variant of a mesh view. */
export function decodeMeshView(view: MeshView | MeshViewContract): {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
  curvatureK?: Float32Array;
  curvatureH?: Float32Array;
} {
  const dec = (s: string): Uint8Array => base64ToBytes(s);
  const positions = new Float32Array(dec(view.positions).buffer);
  const normals = new Float32Array(dec(view.normals).buffer);
  const indices = new Uint32Array(dec(view.indices).buffer);
  const curvatureK = view.curvatureK ? new Float32Array(dec(view.curvatureK).buffer) : undefined;
  const curvatureH = view.curvatureH ? new Float32Array(dec(view.curvatureH).buffer) : undefined;
  return { positions, normals, indices, curvatureK, curvatureH };
}
