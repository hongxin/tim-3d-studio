/**
 * OpenNURBS interchange through the official rhino3dm WebAssembly build.
 *
 * The .3dm file receives the exact rational tensor-product NURBS surfaces
 * (degrees, knots, control points and weights) plus the current Sculta solids
 * as reference meshes. Units match the studio document.
 */

import { displayToModel, type Vec3 } from '../math.js';
import { unitToMeters, type SceneDocument, type Unit } from '../document.js';
import { hexToRgba } from '../color.js';
import type { AssemblyView, MeshView } from '../../shared/contract.js';
import { decodeMeshView } from '../snapshot.js';
import type { RhinoModule } from '../../ports/studio.js';

export type { RhinoModule } from '../../ports/studio.js';

export interface Build3dmOptions {
  doc: SceneDocument;
  meshes: MeshView[];
  /** Native Sculta assembly paths applied as flat Rhino groups. */
  assembly?: AssemblyView | null;
  warnings?: string[];
}

function unitToRhino(rs: RhinoModule, unit: Unit): any {
  const table: Record<Unit, unknown> = {
    m: rs.UnitSystem.Meters,
    cm: rs.UnitSystem.Centimeters,
    mm: rs.UnitSystem.Millimeters,
    um: rs.UnitSystem.Microns,
    in: rs.UnitSystem.Inches,
    ft: rs.UnitSystem.Feet,
  };
  return table[unit];
}

function attrsWith(rs: RhinoModule, name: string, color: { r: number; g: number; b: number; a: number }): any {
  const attrs = new rs.ObjectAttributes();
  attrs.name = name;
  attrs.colorSource = rs.ObjectColorSource.ColorFromObject;
  attrs.objectColor = color;
  return attrs;
}

function colorFromMaterial(mesh: MeshView): { r: number; g: number; b: number; a: number } {
  const c = mesh.material.color;
  return {
    r: Math.round(Math.max(0, Math.min(1, c[0])) * 255),
    g: Math.round(Math.max(0, Math.min(1, c[1])) * 255),
    b: Math.round(Math.max(0, Math.min(1, c[2])) * 255),
    a: Math.round(Math.max(0, Math.min(1, c[3] ?? 1)) * 255),
  };
}

function groupAncestors(path: string): string[] {
  const segments = path.split('/');
  const ancestors: string[] = [];
  for (let length = 1; length <= segments.length; length++) ancestors.push(segments.slice(0, length).join('/'));
  return ancestors;
}

/**
 * Write a .3dm file. Returns the number of placed objects.
 * Rhino3dm throws on invalid geometry here; callers convert that to a user-facing error.
 */
export async function build3dm(rs: RhinoModule, options: Build3dmOptions): Promise<{ bytes: Uint8Array; objects: number; groups: number; warnings: string[] }> {
  const { doc, meshes } = options;
  const warnings = [...(options.warnings ?? [])];
  const file = new rs.File3dm();
  file.settings.modelUnitSystem = unitToRhino(rs, doc.unit);
  const groupIndices = new Map<string, number>();
  const ensureGroup = (path: string): number | undefined => {
    const existing = groupIndices.get(path);
    if (existing !== undefined) return existing;
    try {
      const index = file.allGroups.addGroup();
      if (!Number.isInteger(index) || index < 0) {
        warnings.push(`3DM group "${path}" could not be created`);
        return undefined;
      }
      const group = file.allGroups.get(index) as any;
      if (group) group.name = path;
      groupIndices.set(path, index);
      return index;
    } catch (error) {
      warnings.push(`3DM group "${path}" could not be created: ${error instanceof Error ? error.message : String(error)}`);
      return undefined;
    }
  };
  const groupPathByPart = new Map<string, string>();
  for (const group of options.assembly?.groups ?? []) ensureGroup(group.path);
  for (const node of options.assembly?.meshNodes ?? []) {
    if (node.groupPath) groupPathByPart.set(node.name, node.groupPath);
  }
  const assignGroups = (attrs: any, partName: string): void => {
    const groupPath = groupPathByPart.get(partName);
    if (!groupPath) return;
    for (const ancestor of groupAncestors(groupPath)) {
      const index = ensureGroup(ancestor);
      if (index === undefined) continue;
      try {
        attrs.addToGroup(index);
      } catch (error) {
        warnings.push(`3DM group "${ancestor}" could not include "${partName}": ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  };
  let objects = 0;
  for (const part of doc.surfaces) {
    if (!part.visible) continue;
    const s = part.surface;
    try {
      const nu = s.controlPoints.length;
      const nv = s.controlPoints[0]!.length;
      const ns = rs.NurbsSurface.create(3, true, s.degreeU + 1, s.degreeV + 1, nu, nv);
      for (let i = 0; i < nu; i++) {
        for (let j = 0; j < nv; j++) {
          const p = s.controlPoints[i]![j]!;
          const w = s.weights[i]![j]!;
          const ok = ns.points.setPoint(i, j, new rs.Point3d(p[0], p[1], p[2]), w);
          if (!ok) throw new Error(`rhino3dm rejected control point (${i},${j})`);
        }
      }
      // rhino3dm/openNURBS stores the knot vector without its first and last
      // entries; the clamped endpoints are implicit in the ON_NurbsSurface.
      const ku = s.knotsU.slice(1, -1);
      const kv = s.knotsV.slice(1, -1);
      if (ku.length !== ns.knotsU.count || kv.length !== ns.knotsV.count) {
        throw new Error(`knot count mismatch for rhino3dm (${ku.length}/${ns.knotsU.count}, ${kv.length}/${ns.knotsV.count})`);
      }
      for (let i = 0; i < ku.length; i++) ns.knotsU.set(i, ku[i]!);
      for (let j = 0; j < kv.length; j++) ns.knotsV.set(j, kv[j]!);
      const rgba = hexToRgba(part.material.color, part.material.opacity);
      const attrs = attrsWith(rs, part.name, {
        r: Math.round(rgba[0] * 255),
        g: Math.round(rgba[1] * 255),
        b: Math.round(rgba[2] * 255),
        a: Math.round((rgba[3] ?? 1) * 255),
      });
      file.objects.addSurface(ns, attrs);
      objects++;
    } catch (error) {
      warnings.push(`NURBS surface "${part.name}" was not written to 3dm: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  const unitScale = unitToMeters(doc.unit);
  for (const view of meshes) {
    if (view.source !== 'sculta' && view.source !== 'subdivision') continue;
    try {
      const mesh = decodeMeshView(view);
      const rm = new rs.Mesh();
      for (let i = 0; i < mesh.positions.length; i += 3) {
        const p = displayToModel(
          [mesh.positions[i]!, mesh.positions[i + 1]!, mesh.positions[i + 2]!],
          unitScale,
        );
        rm.vertices.add(p[0], p[1], p[2]);
      }
      for (let t = 0; t < mesh.indices.length; t += 3) {
        rm.faces.addFace(mesh.indices[t]!, mesh.indices[t + 1]!, mesh.indices[t + 2]!);
      }
      const attrs = attrsWith(rs, view.partName, colorFromMaterial(view));
      if (view.source === 'sculta') assignGroups(attrs, view.partName);
      file.objects.addMesh(rm, attrs);
      objects++;
    } catch (error) {
      warnings.push(`Solid mesh "${view.partName}" was not written to 3dm: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  const bytes = file.toByteArray();
  if (!bytes || bytes.byteLength === 0) throw new Error('rhino3dm produced an empty 3dm file');
  return { bytes: new Uint8Array(bytes), objects, groups: groupIndices.size, warnings };
}
