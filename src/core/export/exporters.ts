/** Runtime exports that need both kernels: unified GLB and the Sculta studio preview. */

import type { ScultaEngine } from 'sculta-3d';
import type { SceneDocument, Unit } from '../document.js';
import { unitToMeters } from '../document.js';
import { hexToRgba } from '../color.js';
import { tessellateSurface } from '../nurbs/surface.js';
import { meshToBinaryStl } from '../geometry/stl.js';
import { meshTopologyReport, weldTriangleMesh } from '../geometry/weld.js';
import { refineToLimitTriangleMesh, refineToTaggedLimitTriangleMesh, refineToTriangleMesh } from '../subdivision/display.js';
import { writeGlb, type GlbMaterial, type GlbOutPart } from '../geometry/glb.js';
import { decodeMeshView } from '../snapshot.js';
import type { StudioSnapshot } from '../../shared/contract.js';
import { Tim3dError } from '../errors.js';
import { base64ToBytes } from '../encoding.js';
import { composePngGrid } from '../image/png.js';
import { stampReviewSheetPlan } from '../image/review-sheet-plan.js';
import type { PovExportOptions } from './povray.js';

export interface PreviewOptions {
  view?: 'quad' | 'front' | 'back' | 'right' | 'left' | 'top' | 'iso' | 'turnaround';
  size?: number;
  transparent?: boolean;
  labels?: boolean;
  /** For PNG preview only: project smooth SubD cages to exact limit geometry; closed tagged cages use crease/corner rules, open tagged cages fall back. */
  limitPreview?: boolean;
  /** For PNG preview only: rotate the complete preview scene about world Z (degrees) without changing the document. Useful for matching a reference camera's left/right orientation. */
  yawDeg?: number;
}

/** Per-export tessellation budget for derived NURBS meshes. */
export interface ExportTessellation {
  uPerSpan: number;
  vPerSpan: number;
  maxSamples: number;
}

/**
 * Export options extend preview options without turning PNG-specific fields
 * into document state. POV options and tessellation are interpreted only by
 * the formats that support them.
 */
export interface ExportOptions extends PreviewOptions {
  pov?: Partial<PovExportOptions>;
  tessellation?: ExportTessellation;
}

export interface PreviewResult {
  png: Uint8Array;
  warnings: string[];
}

function toGlbMaterial(view: StudioSnapshot['meshes'][number]['material']): GlbMaterial {
  return {
    ...(view.name ? { name: view.name } : {}),
    color: [...view.color] as [number, number, number, number],
    metallic: view.metallic,
    roughness: view.roughness,
    alphaMode: view.alphaMode,
    doubleSided: view.doubleSided,
  };
}

/**
 * One GLB containing all currently visible NURBS (tessellated, curvature and
 * studio materials preserved) and Sculta solids. Positions in the snapshot are
 * already display-space glTF Y-up metres.
 */
export function buildUnifiedGlb(snapshot: StudioSnapshot): Uint8Array {
  const groups = new Map<string, GlbOutPart>();
  for (const view of snapshot.meshes) {
    const decoded = decodeMeshView(view);
    let group = groups.get(view.partId);
    if (!group) {
      group = { name: view.partName, primitives: [] };
      groups.set(view.partId, group);
    }
    group.primitives.push({
      positions: decoded.positions,
      normals: decoded.normals,
      indices: decoded.indices,
      material: toGlbMaterial(view.material),
    });
  }
  if (groups.size === 0) throw new Tim3dError('Nothing to export: the studio scene has no visible geometry');
  return writeGlb([...groups.values()]);
}

function safeGlbPathLabel(view: StudioSnapshot['meshes'][number]): string {
  return `${view.partName}:${view.id}`;
}

/**
 * Render a studio preview with Sculta's zero-GPU renderer. Solid blocks are
 * replayed; visible NURBS surfaces and derived SubD meshes are injected as
 * temporary assets so solids and freeform surfaces share one camera, light rig
 * and ground.
 */
export function renderScultaPreview(
  engine: ScultaEngine,
  doc: SceneDocument,
  options: PreviewOptions = {},
): PreviewResult {
  const session = engine.createSession();
  const warnings: string[] = [];
  try {
    session.setUnit(doc.unit);
    for (const asset of Object.values(doc.sculta.assets)) {
      const res = String(session.insertAsset(asset.name, base64ToBytes(asset.base64)));
      if (!/^ok/i.test(res)) warnings.push(`Preview asset "${asset.name}" rejected: ${res}`);
    }
    for (const block of doc.sculta.blocks) {
      try {
        const obs = session.eval(block.code, { strict: false });
        if (!obs.ok) warnings.push(`Preview solid "${block.label}" has warnings: ${(obs.text ?? '').slice(0, 200)}`);
        for (const w of obs.warnings ?? []) warnings.push(w);
      } catch (error) {
        warnings.push(`Preview solid "${block.label}" failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    let used = 0;
    const partNames = new Set<string>();
    try {
      for (const name of Object.keys(session.inspect().parts ?? {})) partNames.add(name);
    } catch {
      // Render may still succeed for a partial scene.
    }
    for (let index = 0; index < doc.surfaces.length; index++) {
      const part = doc.surfaces[index]!;
      if (!part.visible) continue;
      const mesh = tessellateSurface(part.surface);
      const welded = weldTriangleMesh({ positions: mesh.positions, indices: mesh.indices });
      const topo = meshTopologyReport(welded);
      if (topo.nonManifoldEdges > 0) warnings.push(`Surface "${part.name}" has non-manifold edges in its preview mesh.`);
      const stl = meshToBinaryStl(welded);
      const assetName = `tim3d_preview_${index}_${used}.stl`;
      const inserted = String(session.insertAsset(assetName, stl));
      if (!/^ok/i.test(inserted)) {
        warnings.push(`Preview surface "${part.name}" asset rejected: ${inserted}`);
        continue;
      }
      let varName = `tim3d_nurbs_${used}`;
      let suffix = 0;
      while (partNames.has(varName)) {
        suffix++;
        varName = `tim3d_nurbs_${used}_${suffix}`;
      }
      partNames.add(varName);
      const rgba = hexToRgba(part.material.color, part.material.opacity);
      const color = rgba[3] < 0.999
        ? `(${rgba[0].toFixed(4)}, ${rgba[1].toFixed(4)}, ${rgba[2].toFixed(4)}, ${rgba[3].toFixed(4)})`
        : `(${rgba[0].toFixed(4)}, ${rgba[1].toFixed(4)}, ${rgba[2].toFixed(4)})`;
      const code = [
        `${varName} = load("${assetName}")`,
        `  | mat("tim3d_${part.name}_mat", color=${color}, metallic=${part.material.metallic.toFixed(3)}, roughness=${part.material.roughness.toFixed(3)}, double_sided=true)`,
      ].join('\n');
      try {
        // Open NURBS sheets are intentionally not watertight; Sculta reports
        // them as invalid solids, and still renders their triangles. Those
        // diagnostics are expected for this preview path and are not surfaced.
        session.eval(code, { strict: false });
      } catch (error) {
        warnings.push(`Preview surface "${part.name}" failed: ${error instanceof Error ? error.message : String(error)}`);
      }
      used++;
    }
    for (let index = 0; index < doc.subdivisions.length; index++) {
      const part = doc.subdivisions[index]!;
      if (!part.visible) continue;
      const hasSubdTags = part.creaseEdges.length > 0 || (part.semiSharpEdges ?? []).length > 0 || part.corners.length > 0;
      let mesh;
      if (options.limitPreview === true || part.limitPreview === true) {
        if (hasSubdTags) {
          try {
            mesh = refineToTaggedLimitTriangleMesh(part.cage, part.scheme, part.displayLevel, {
              creaseEdges: part.creaseEdges,
              semiSharpEdges: part.semiSharpEdges ?? [],
              corners: part.corners,
            });
          } catch (error) {
            warnings.push(`Limit preview for SubD "${part.name}" fell back to display refinement: ${error instanceof Error ? error.message : String(error)}`);
            mesh = refineToTriangleMesh(part.cage, part.scheme, part.displayLevel, {
              creaseEdges: part.creaseEdges,
              semiSharpEdges: part.semiSharpEdges ?? [],
              corners: part.corners,
            });
          }
        } else {
          mesh = refineToLimitTriangleMesh(part.cage, part.scheme, part.displayLevel);
        }
      } else {
        mesh = refineToTriangleMesh(part.cage, part.scheme, part.displayLevel, {
          creaseEdges: part.creaseEdges,
          semiSharpEdges: part.semiSharpEdges ?? [],
          corners: part.corners,
        });
      }
      const stl = meshToBinaryStl({ positions: mesh.positions, indices: mesh.indices });
      const assetName = `tim3d_subd_preview_${index}_${used}.stl`;
      const inserted = String(session.insertAsset(assetName, stl));
      if (!/^ok/i.test(inserted)) {
        warnings.push(`Preview SubD "${part.name}" asset rejected: ${inserted}`);
        continue;
      }
      let varName = `tim3d_subd_${used}`;
      let suffix = 0;
      while (partNames.has(varName)) {
        suffix++;
        varName = `tim3d_subd_${used}_${suffix}`;
      }
      partNames.add(varName);
      const rgba = hexToRgba(part.material.color, part.material.opacity);
      const color = rgba[3] < 0.999
        ? `(${rgba[0].toFixed(4)}, ${rgba[1].toFixed(4)}, ${rgba[2].toFixed(4)}, ${rgba[3].toFixed(4)})`
        : `(${rgba[0].toFixed(4)}, ${rgba[1].toFixed(4)}, ${rgba[2].toFixed(4)})`;
      const code = [
        `${varName} = load("${assetName}")`,
        `  | mat("tim3d_${part.name}_mat", color=${color}, metallic=${part.material.metallic.toFixed(3)}, roughness=${part.material.roughness.toFixed(3)}, double_sided=true)`,
      ].join('\n');
      try {
        // Open SubD sheets are intentionally not watertight; the preview
        // renderer still draws their triangles.
        session.eval(code, { strict: false });
      } catch (error) {
        warnings.push(`Preview SubD "${part.name}" failed: ${error instanceof Error ? error.message : String(error)}`);
      }
      used++;
    }
    let hasParts = false;
    try {
      hasParts = Object.keys(session.inspect().parts ?? {}).length > 0;
    } catch {
      hasParts = false;
    }
    const yawDeg = options.yawDeg;
    if (yawDeg !== undefined && Number.isFinite(yawDeg) && Math.abs(yawDeg) > 1e-9) {
      const names = Object.keys(session.inspect().parts ?? {});
      for (const name of names) {
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
          warnings.push(`Preview yaw skipped non-identifier part "${name}".`);
          continue;
        }
        try {
          // The preview scene can contain intentionally open NURBS/SubD meshes;
          // Sculta therefore reports ok=false for the whole scene even though the
          // per-part rotation itself was applied. Only thrown errors are real here.
          session.eval(`${name} = ${name} | rot(0, 0, ${yawDeg.toFixed(6)})`, { strict: false });
        } catch (error) {
          warnings.push(`Preview yaw failed for "${name}": ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    }
    if (!hasParts) throw new Tim3dError('Nothing to render: add solids, NURBS surfaces or SubD surfaces first');
    const sheetYawDeg = options.yawDeg !== undefined && Number.isFinite(options.yawDeg) ? options.yawDeg : 0;
    const stampSheet = (kind: 'quad' | 'turnaround', png: Uint8Array): Uint8Array => {
      try {
        return stampReviewSheetPlan(png, {
          kind,
          labelsRendered: options.labels === true,
          transparent: options.transparent === true,
          yawDeg: sheetYawDeg,
          documentId: doc.id,
          revision: doc.revision,
          unit: doc.unit,
        }).bytes;
      } catch (error) {
        warnings.push(`Review-sheet view plan was not embedded: ${error instanceof Error ? error.message : String(error)}`);
        return png;
      }
    };
    if (options.view === 'turnaround') {
      const requestedSize = options.size ?? 1024;
      const panelSize = Math.floor(requestedSize / 2);
      if (!Number.isFinite(panelSize) || panelSize < 16) {
        throw new Tim3dError('Turnaround preview size must be at least 32 px');
      }
      const panels = (['front', 'right', 'back', 'left'] as const).map((view) =>
        session.exportViewPngBytes({
          scene: true,
          view,
          size: panelSize,
          transparent: options.transparent === true,
          labels: options.labels === true,
        }),
      );
      return {
        png: stampSheet('turnaround', composePngGrid(panels, 2, { alpha: options.transparent === true })),
        warnings,
      };
    }
    const rawPng = session.exportViewPngBytes({
      scene: true,
      view: options.view ?? 'iso',
      size: options.size ?? 1024,
      transparent: options.transparent === true,
      labels: options.labels === true,
    });
    const png = options.view === 'quad' ? stampSheet('quad', rawPng) : rawPng;
    return { png, warnings };
  } finally {
    session.free();
  }
}

/** Map from document unit to glTF metres (re-exported for convenience). */
export function gltfScaleForUnit(unit: Unit): number {
  return unitToMeters(unit);
}

// Keeps helpers referenced for future export diagnostics.
void safeGlbPathLabel;
