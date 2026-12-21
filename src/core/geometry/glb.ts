/**
 * Minimal, dependency-free GLB reader/writer for the dual-kernel scene.
 *
 * Reader: supports the geometry subset Sculta emits and more generally glTF 2.0
 * triangle meshes: indexed/non-indexed primitives, node TRS/matrix hierarchies,
 * PBR metallic-roughness materials. Textures and animations are intentionally
 * ignored (Sculta's geometry exchange carries factors, not images).
 *
 * Writer: emits a single-buffer GLB from display-space (glTF Y-up, metres)
 * triangle meshes with PBR factors, used for the unified NURBS + Sculta export.
 */

import { normalize, type Vec3 } from '../math.js';

export interface GlbMaterial {
  name?: string;
  /** Linear RGB + alpha, exactly as glTF stores it. */
  color: [number, number, number, number];
  metallic: number;
  roughness: number;
  alphaMode?: string;
  doubleSided?: boolean;
}

export interface ParsedPrimitive {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
  material: GlbMaterial | null;
}

export interface ParsedPart {
  name: string;
  primitives: ParsedPrimitive[];
}

/** One named container node in the source glTF scene graph. */
export interface GlbSceneGroup {
  /** Slash-joined ancestor chain, e.g. "roof/panels". */
  path: string;
  /** Number of descendant mesh nodes. */
  meshNodeCount: number;
  /** World-space position of the group node's origin, in glTF display units (metres). */
  origin?: Vec3;
}

/** One leaf mesh node after world transforms, retaining its parent group path. */
export interface GlbSceneMeshNode {
  name: string;
  meshIndex: number;
  groupPath?: string;
}

/** Mesh indices reused by more than one scene node (glTF mesh instancing). */
export interface GlbSceneMeshShare {
  meshIndex: number;
  nodes: string[];
}

/**
 * Source scene structure retained while flattening geometry for display.
 * Tim 3D keeps Sculta's native group and shared-mesh information so Studio and
 * WishCheck can describe the assembly without creating a second scene graph.
 */
export interface GlbSceneStructure {
  groups: GlbSceneGroup[];
  meshNodes: GlbSceneMeshNode[];
  sharedMeshes: GlbSceneMeshShare[];
}

export interface ParsedGlb {
  parts: ParsedPart[];
  warnings: string[];
  generator?: string;
  unit?: string;
  sceneStructure?: GlbSceneStructure;
}

type Mat4 = number[];

const IDENTITY: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const COMPONENT_SIZE: Record<number, number> = {
  5120: 1,
  5121: 1,
  5122: 2,
  5123: 2,
  5125: 4,
  5126: 4,
};
const TYPE_COMPONENTS: Record<string, number> = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT2: 4,
  MAT3: 9,
  MAT4: 16,
};

function mul4(a: Mat4, b: Mat4): Mat4 {
  const out = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + r]! * b[c * 4 + k]!;
      out[c * 4 + r] = sum;
    }
  }
  return out;
}

function quatToMat4(q: readonly number[], t: readonly number[], s: readonly number[]): Mat4 {
  const [x, y, z, w] = [q[0] ?? 0, q[1] ?? 0, q[2] ?? 0, q[3] ?? 1];
  const xx = x * x;
  const yy = y * y;
  const zz = z * z;
  const xy = x * y;
  const xz = x * z;
  const yz = y * z;
  const wx = w * x;
  const wy = w * y;
  const wz = w * z;
  const sx = s[0] ?? 1;
  const sy = s[1] ?? 1;
  const sz = s[2] ?? 1;
  const tx = t[0] ?? 0;
  const ty = t[1] ?? 0;
  const tz = t[2] ?? 0;
  return [
    (1 - 2 * (yy + zz)) * sx,
    (2 * (xy + wz)) * sx,
    (2 * (xz - wy)) * sx,
    0,
    (2 * (xy - wz)) * sy,
    (1 - 2 * (xx + zz)) * sy,
    (2 * (yz + wx)) * sy,
    0,
    (2 * (xz + wy)) * sz,
    (2 * (yz - wx)) * sz,
    (1 - 2 * (xx + yy)) * sz,
    0,
    tx,
    ty,
    tz,
    1,
  ];
}

function nodeMatrix(node: Record<string, unknown>): Mat4 {
  if (Array.isArray(node.matrix) && node.matrix.length === 16) return (node.matrix as number[]).map(Number);
  const t = Array.isArray(node.translation) ? (node.translation as number[]) : [0, 0, 0];
  const r = Array.isArray(node.rotation) ? (node.rotation as number[]) : [0, 0, 0, 1];
  const s = Array.isArray(node.scale) ? (node.scale as number[]) : [1, 1, 1];
  return quatToMat4(r, t, s);
}

function transformPoint(m: Mat4, x: number, y: number, z: number): Vec3 {
  const w = m[3]! * x + m[7]! * y + m[11]! * z + m[15]!;
  const iw = Math.abs(w) > 1e-12 ? 1 / w : 1;
  return [
    (m[0]! * x + m[4]! * y + m[8]! * z + m[12]!) * iw,
    (m[1]! * x + m[5]! * y + m[9]! * z + m[13]!) * iw,
    (m[2]! * x + m[6]! * y + m[10]! * z + m[14]!) * iw,
  ];
}

function upper3x3InverseTranspose(m: Mat4): number[] {
  const a = m[0]!;
  const b = m[4]!;
  const c = m[8]!;
  const d = m[1]!;
  const e = m[5]!;
  const f = m[9]!;
  const g = m[2]!;
  const h = m[6]!;
  const i = m[10]!;
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  if (Math.abs(det) < 1e-20) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const inv = 1 / det;
  const cof = [
    e * i - f * h,
    -(d * i - f * g),
    d * h - e * g,
    -(b * i - c * h),
    a * i - c * g,
    -(a * h - b * g),
    b * f - c * e,
    -(a * f - c * d),
    a * e - b * d,
  ];
  // inverse = cofactor^T / det; we need inverse-transpose, which is cofactor/det.
  return [cof[0]! * inv, cof[1]! * inv, cof[2]! * inv, cof[3]! * inv, cof[4]! * inv, cof[5]! * inv, cof[6]! * inv, cof[7]! * inv, cof[8]! * inv];
}

function transformNormal(nm: number[], x: number, y: number, z: number): Vec3 {
  const n = normalize([nm[0]! * x + nm[3]! * y + nm[6]! * z, nm[1]! * x + nm[4]! * y + nm[7]! * z, nm[2]! * x + nm[5]! * y + nm[8]! * z]);
  return n;
}

function materialFromGlb(raw: Record<string, unknown> | undefined): GlbMaterial | null {
  if (!raw) return null;
  const pbr = (raw.pbrMetallicRoughness ?? {}) as Record<string, unknown>;
  const bc = Array.isArray(pbr.baseColorFactor) ? (pbr.baseColorFactor as number[]) : [1, 1, 1, 1];
  return {
    name: typeof raw.name === 'string' ? raw.name : undefined,
    color: [Number(bc[0] ?? 1), Number(bc[1] ?? 1), Number(bc[2] ?? 1), Number(bc[3] ?? 1)],
    metallic: typeof pbr.metallicFactor === 'number' ? pbr.metallicFactor : 1,
    roughness: typeof pbr.roughnessFactor === 'number' ? pbr.roughnessFactor : 1,
    alphaMode: typeof raw.alphaMode === 'string' ? raw.alphaMode : 'OPAQUE',
    doubleSided: raw.doubleSided === true,
  };
}

function readFloats(
  json: Record<string, any>,
  bin: Uint8Array,
  accessorIndex: number,
): number[] {
  const accessor = json.accessors?.[accessorIndex];
  if (!accessor) throw new Error(`accessor ${accessorIndex} missing`);
  const view = json.bufferViews?.[accessor.bufferView];
  if (!view) throw new Error(`bufferView for accessor ${accessorIndex} missing`);
  const components = TYPE_COMPONENTS[accessor.type as string];
  if (!components) throw new Error(`unsupported accessor type ${String(accessor.type)}`);
  const compSize = COMPONENT_SIZE[accessor.componentType as number];
  if (!compSize) throw new Error(`unsupported component type ${String(accessor.componentType)}`);
  const count = Number(accessor.count);
  const stride = Number(view.byteStride ?? compSize * components);
  const base = Number(view.byteOffset ?? 0) + Number(accessor.byteOffset ?? 0);
  const out: number[] = new Array(count * components);
  const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < components; c++) {
      const off = base + i * stride + c * compSize;
      let value: number;
      switch (accessor.componentType) {
        case 5126:
          value = dv.getFloat32(off, true);
          break;
        case 5123:
          value = dv.getUint16(off, true);
          break;
        case 5125:
          value = dv.getUint32(off, true);
          break;
        case 5121:
          value = dv.getUint8(off);
          break;
        case 5122:
          value = dv.getInt16(off, true);
          break;
        case 5120:
          value = dv.getInt8(off);
          break;
        default:
          throw new Error(`unsupported componentType ${accessor.componentType}`);
      }
      if (accessor.normalized && [5120, 5121, 5122, 5123].includes(accessor.componentType)) {
        const max: Record<number, number> = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
        value = Math.max(-1, value / max[accessor.componentType as number]!);
      }
      out[i * components + c] = value;
    }
  }
  return out;
}

function readIndices(json: Record<string, any>, bin: Uint8Array, accessorIndex: number): Uint32Array {
  return Uint32Array.from(readFloats(json, bin, accessorIndex).map((x) => Math.max(0, Math.floor(x))));
}

function computeAccumulatedNormals(positions: Float32Array, indices: Uint32Array): Float32Array {
  const normals = new Float32Array(positions.length);
  for (let t = 0; t < indices.length; t += 3) {
    const ia = indices[t]!;
    const ib = indices[t + 1]!;
    const ic = indices[t + 2]!;
    const ax = positions[ia * 3]!;
    const ay = positions[ia * 3 + 1]!;
    const az = positions[ia * 3 + 2]!;
    const bx = positions[ib * 3]!;
    const by = positions[ib * 3 + 1]!;
    const bz = positions[ib * 3 + 2]!;
    const cx = positions[ic * 3]!;
    const cy = positions[ic * 3 + 1]!;
    const cz = positions[ic * 3 + 2]!;
    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const vx = cx - ax;
    const vy = cy - ay;
    const vz = cz - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    for (const i of [ia, ib, ic]) {
      normals[i * 3] += nx;
      normals[i * 3 + 1] += ny;
      normals[i * 3 + 2] += nz;
    }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const n = normalize([normals[i]!, normals[i + 1]!, normals[i + 2]!]);
    normals[i] = n[0];
    normals[i + 1] = n[1];
    normals[i + 2] = n[2];
  }
  return normals;
}

/** Parse a binary glTF container into display-space parts. */
export function parseGlb(bytes: Uint8Array): ParsedGlb {
  const warnings: string[] = [];
  if (bytes.byteLength < 20) throw new Error('GLB is too short');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('not a GLB (bad magic)');
  const version = dv.getUint32(4, true);
  if (version !== 2) throw new Error(`unsupported glTF container version ${version}`);
  let offset = 12;
  let json: Record<string, any> | null = null;
  let bin: Uint8Array | null = null;
  while (offset + 8 <= bytes.byteLength) {
    const length = dv.getUint32(offset, true);
    const type = dv.getUint32(offset + 4, true);
    const start = offset + 8;
    if (start + length > bytes.byteLength) throw new Error('GLB chunk exceeds file');
    if (type === 0x4e4f534a) {
      json = JSON.parse(new TextDecoder().decode(bytes.subarray(start, start + length)).replace(/\0+$/g, '').trim());
    } else if (type === 0x004e4942) {
      bin = bytes.subarray(start, start + length);
    }
    offset = start + length;
  }
  if (!json) throw new Error('GLB has no JSON chunk');
  if (!bin) {
    bin = new Uint8Array(0);
    warnings.push('GLB has no BIN chunk');
  }
  const doc = json as Record<string, any>;
  const parts: ParsedPart[] = [];
  const byName = new Map<string, ParsedPart>();
  const nodes: Record<string, any>[] = doc.nodes ?? [];
  const meshes: Record<string, any>[] = doc.meshes ?? [];
  const materials: GlbMaterial[] = (doc.materials ?? []).map((m: Record<string, unknown>) => materialFromGlb(m)!);
  const visited = new Set<number>();
  const groupPaths: string[] = [];
  const knownGroupPaths = new Set<string>();
  const groupOrigins = new Map<string, Vec3>();
  const sceneMeshNodes: GlbSceneMeshNode[] = [];
  const walk = (nodeIndex: number, parentMatrix: Mat4, groupPath: string[]): void => {
    if (nodeIndex < 0 || nodeIndex >= nodes.length || visited.has(nodeIndex)) return;
    const node = nodes[nodeIndex]!;
    visited.add(nodeIndex);
    const world = mul4(parentMatrix, nodeMatrix(node));
    const nm = upper3x3InverseTranspose(world);
    const childNodes: unknown[] = Array.isArray(node.children) ? node.children : [];
    const isGroup = childNodes.length > 0;
    const groupName =
      typeof node.name === 'string' && node.name.trim() !== ''
        ? node.name.trim()
        : `group_${nodeIndex}`;
    const childGroupPath = isGroup ? [...groupPath, groupName] : groupPath;
    if (isGroup) {
      const path = childGroupPath.join('/');
      if (!knownGroupPaths.has(path)) {
        knownGroupPaths.add(path);
        groupPaths.push(path);
        groupOrigins.set(path, [world[12] ?? 0, world[13] ?? 0, world[14] ?? 0]);
      }
    }
    if (node.mesh !== undefined) {
      const mesh = meshes[Number(node.mesh)];
      if (!mesh) {
        warnings.push(`node ${nodeIndex} references a missing mesh`);
      } else {
        const rawName = typeof node.name === 'string' ? node.name : typeof mesh.name === 'string' ? mesh.name : `mesh_${nodeIndex}`;
        sceneMeshNodes.push({
          name: rawName,
          meshIndex: Number(node.mesh),
          ...(groupPath.length > 0 ? { groupPath: groupPath.join('/') } : {}),
        });
        let part = byName.get(rawName);
        if (!part) {
          part = { name: rawName, primitives: [] };
          byName.set(rawName, part);
          parts.push(part);
        }
        const prims: Record<string, any>[] = mesh.primitives ?? [];
        for (let pi = 0; pi < prims.length; pi++) {
          const prim = prims[pi]!;
          const mode = prim.mode ?? 4;
          if (mode !== 4) {
            warnings.push(`skipped non-triangle primitive mode ${mode} in ${rawName}`);
            continue;
          }
          const attrs = prim.attributes ?? {};
          if (attrs.POSITION === undefined) continue;
          const posRaw = readFloats(doc, bin, Number(attrs.POSITION));
          const count = posRaw.length / 3;
          const positions = new Float32Array(posRaw.length);
          for (let i = 0; i < count; i++) {
            const p = transformPoint(world, posRaw[i * 3]!, posRaw[i * 3 + 1]!, posRaw[i * 3 + 2]!);
            positions[i * 3] = p[0];
            positions[i * 3 + 1] = p[1];
            positions[i * 3 + 2] = p[2];
          }
          let indices: Uint32Array;
          if (prim.indices !== undefined) indices = readIndices(doc, bin, Number(prim.indices));
          else {
            indices = new Uint32Array(count);
            for (let i = 0; i < count; i++) indices[i] = i;
          }
          let normals: Float32Array;
          if (attrs.NORMAL !== undefined) {
            const nraw = readFloats(doc, bin, Number(attrs.NORMAL));
            normals = new Float32Array(count * 3);
            for (let i = 0; i < count; i++) {
              const n = transformNormal(nm, nraw[i * 3] ?? 0, nraw[i * 3 + 1] ?? 0, nraw[i * 3 + 2] ?? 0);
              normals[i * 3] = n[0];
              normals[i * 3 + 1] = n[1];
              normals[i * 3 + 2] = n[2];
            }
          } else {
            normals = computeAccumulatedNormals(positions, indices);
          }
          const mat = prim.material !== undefined ? materials[Number(prim.material)] ?? null : null;
          part.primitives.push({
            positions,
            normals,
            indices,
            material: mat
              ? {
                  ...mat,
                  color: [...mat.color] as [number, number, number, number],
                  alphaMode: prim.material !== undefined ? mat.alphaMode : 'OPAQUE',
                }
              : null,
          });
        }
      }
    }
    for (const child of childNodes) walk(Number(child), world, childGroupPath);
  };
  const sceneIndex = typeof doc.scene === 'number' ? doc.scene : 0;
  const scene = doc.scenes?.[sceneIndex];
  const roots: number[] = scene?.nodes ?? nodes.map((_: unknown, i: number) => i).filter((i: number) => !nodes.some((n: any) => (n.children ?? []).includes(i)));
  for (const r of roots) walk(Number(r), IDENTITY, []);
  // Unreachable nodes: still include mesh nodes not visited, matching lenient viewers.
  for (let i = 0; i < nodes.length; i++) if (!visited.has(i)) walk(i, IDENTITY, []);
  const meshNodesByIndex = new Map<number, string[]>();
  for (const node of sceneMeshNodes) {
    const names = meshNodesByIndex.get(node.meshIndex) ?? [];
    names.push(node.name);
    meshNodesByIndex.set(node.meshIndex, names);
  }
  const sceneStructure: GlbSceneStructure = {
    groups: groupPaths.map((path) => ({
      path,
      meshNodeCount: sceneMeshNodes.filter((node) => node.groupPath === path || (node.groupPath?.startsWith(`${path}/`) ?? false)).length,
      ...(groupOrigins.has(path) ? { origin: groupOrigins.get(path)! } : {}),
    })),
    meshNodes: sceneMeshNodes,
    sharedMeshes: [...meshNodesByIndex.entries()]
      .filter(([, names]) => names.length > 1)
      .map(([meshIndex, names]) => ({ meshIndex, nodes: names })),
  };
  return {
    parts,
    warnings,
    generator: typeof doc.asset?.generator === 'string' ? doc.asset.generator : undefined,
    unit: typeof doc.asset?.extras?.sculta_unit === 'string' ? doc.asset.extras.sculta_unit : undefined,
    sceneStructure,
  };
}

export interface GlbOutPrimitive {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
  material: GlbMaterial | null;
}

export interface GlbOutPart {
  name: string;
  primitives: GlbOutPrimitive[];
}

/** Serialize parts to a single-buffer GLB. Positions must already be glTF Y-up metres. */
export function writeGlb(parts: GlbOutPart[], generator = 'Tim 3D Studio'): Uint8Array {
  const chunks: Uint8Array[] = [];
  let byteLength = 0;
  const bufferViews: Record<string, number>[] = [];
  const accessors: Record<string, unknown>[] = [];
  const materials: Record<string, unknown>[] = [];
  const materialIndex = new Map<string, number>();
  const meshes: Record<string, unknown>[] = [];
  const nodes: Record<string, unknown>[] = [];
  const push = (data: Uint8Array): number => {
    while (byteLength % 4 !== 0) {
      chunks.push(new Uint8Array(1));
      byteLength++;
    }
    const view: Record<string, number> = { buffer: 0, byteOffset: byteLength, byteLength: data.byteLength };
    chunks.push(data);
    byteLength += data.byteLength;
    bufferViews.push({ buffer: 0, byteOffset: view.byteOffset!, byteLength: data.byteLength });
    return bufferViews.length - 1;
  };
  const materialRef = (mat: GlbMaterial | null): number => {
    const m: GlbMaterial = mat ?? { color: [0.8, 0.8, 0.8, 1], metallic: 0, roughness: 0.6 };
    const key = JSON.stringify(m);
    const existing = materialIndex.get(key);
    if (existing !== undefined) return existing;
    const pbr: Record<string, unknown> = {
      baseColorFactor: m.color,
      metallicFactor: m.metallic,
      roughnessFactor: m.roughness,
    };
    const raw: Record<string, unknown> = {
      name: m.name ?? `tim3d_material_${materials.length}`,
      pbrMetallicRoughness: pbr,
      alphaMode: m.alphaMode ?? (m.color[3] < 0.999 ? 'BLEND' : 'OPAQUE'),
    };
    if (m.doubleSided) raw.doubleSided = true;
    materials.push(raw);
    materialIndex.set(key, materials.length - 1);
    return materials.length - 1;
  };
  for (const part of parts) {
    const prims: Record<string, unknown>[] = [];
    for (const prim of part.primitives) {
      if (prim.indices.length === 0 || prim.positions.length === 0) continue;
      const posBuffer = new Uint8Array(prim.positions.buffer, prim.positions.byteOffset, prim.positions.byteLength);
      const posView = push(posBuffer.slice());
      let min: [number, number, number] = [Infinity, Infinity, Infinity];
      let max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < prim.positions.length; i += 3) {
        for (let k = 0; k < 3; k++) {
          min[k] = Math.min(min[k]!, prim.positions[i + k]!);
          max[k] = Math.max(max[k]!, prim.positions[i + k]!);
        }
      }
      const posAccessor = accessors.length;
      accessors.push({
        bufferView: posView,
        componentType: 5126,
        count: prim.positions.length / 3,
        type: 'VEC3',
        min,
        max,
      });
      const normBuffer = new Uint8Array(prim.normals.buffer, prim.normals.byteOffset, prim.normals.byteLength);
      const normView = push(normBuffer.slice());
      const normAccessor = accessors.length;
      accessors.push({ bufferView: normView, componentType: 5126, count: prim.normals.length / 3, type: 'VEC3' });
      const idxView = push(new Uint8Array(prim.indices.buffer, prim.indices.byteOffset, prim.indices.byteLength).slice());
      const idxAccessor = accessors.length;
      accessors.push({ bufferView: idxView, componentType: 5125, count: prim.indices.length, type: 'SCALAR' });
      prims.push({
        attributes: { POSITION: posAccessor, NORMAL: normAccessor },
        indices: idxAccessor,
        material: materialRef(prim.material),
        mode: 4,
      });
    }
    if (prims.length === 0) continue;
    meshes.push({ name: part.name, primitives: prims });
    nodes.push({ name: part.name, mesh: meshes.length - 1 });
  }
  const binPad = (4 - (byteLength % 4)) % 4;
  if (binPad) {
    chunks.push(new Uint8Array(binPad));
    byteLength += binPad;
  }
  const bin = new Uint8Array(byteLength);
  let off = 0;
  for (const c of chunks) {
    bin.set(c, off);
    off += c.byteLength;
  }
  const jsonObj = {
    asset: { version: '2.0', generator },
    scene: 0,
    scenes: [{ name: 'Tim 3D export', nodes: nodes.map((_, i) => i) }],
    nodes,
    meshes,
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: bin.byteLength }],
  };
  let jsonBytes = new TextEncoder().encode(JSON.stringify(jsonObj));
  const jsonPad = (4 - (jsonBytes.byteLength % 4)) % 4;
  if (jsonPad) {
    const padded = new Uint8Array(jsonBytes.byteLength + jsonPad);
    padded.set(jsonBytes);
    padded.fill(0x20, jsonBytes.byteLength);
    jsonBytes = padded;
  }
  const total = 12 + 8 + jsonBytes.byteLength + 8 + bin.byteLength;
  const out = new Uint8Array(total);
  const outDv = new DataView(out.buffer);
  outDv.setUint32(0, 0x46546c67, true);
  outDv.setUint32(4, 2, true);
  outDv.setUint32(8, total, true);
  outDv.setUint32(12, jsonBytes.byteLength, true);
  outDv.setUint32(16, 0x4e4f534a, true);
  out.set(jsonBytes, 20);
  const binHeader = 20 + jsonBytes.byteLength;
  outDv.setUint32(binHeader, bin.byteLength, true);
  outDv.setUint32(binHeader + 4, 0x004e4942, true);
  out.set(bin, binHeader + 8);
  return out;
}

/** Convert parsed primitives to writer inputs without changing coordinates. */
export function parsedToOut(parts: ParsedPart[]): GlbOutPart[] {
  return parts.map((part) => ({
    name: part.name,
    primitives: part.primitives.map((p) => ({
      positions: p.positions,
      normals: p.normals,
      indices: p.indices,
      material: p.material,
    })),
  }));
}
