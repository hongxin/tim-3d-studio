/**
 * Pure, platform-neutral GLB -> POV-Ray 3.8 SDL conversion.
 *
 * This is the library form of the research GLB-to-POV bridge. It reads the
 * unified Tim 3D Studio GLB (or a native Sculta scene GLB), retains the source
 * PBR factors, node transforms and instanced nodes, and emits self-contained
 * POV-Ray SDL with a studio camera and lighting rig. It performs no file I/O
 * or external command execution so it can live in the browser-safe studio core.
 */

import { hexToLinear } from '../color.js';

const VERSION = '0.1.0';
const DEG = Math.PI / 180;
const DEFAULT_SOURCE_LABEL = 'Tim 3D Studio session';
const IDENTITY: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const COMPONENT_SIZE: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const TYPE_COMPONENTS: Record<string, number> = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT2: 4,
  MAT3: 9,
  MAT4: 16,
};
const HEX_COLOR_PATTERN = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g;

export type PovQuality = 'preview' | 'final';
/**
 * Automotive surface-inspection render modes. `zebra` turns the selected
 * materials into mirrors and reflects broad light bands; `reflection-lines`
 * uses narrow bright bands so reflection-line breaks are easier to see.
 */
export type PovInspectionMode = 'off' | 'zebra' | 'reflection-lines';
export type PovInspectionAxis = 'x' | 'y' | 'z';
export type PovVec3 = [number, number, number];

export interface PovExtraLight {
  x: number;
  y: number;
  z: number;
  r: number;
  g: number;
  b: number;
}

export interface PovExportOptions {
  /** Width used for camera framing; this is not an SDL render directive. */
  width: number;
  /** Height used for camera framing; this is not an SDL render directive. */
  height: number;
  fov: number;
  azimuth: number;
  elevation: number;
  margin: number;
  quality: PovQuality;
  radiosity: boolean;
  floor: boolean;
  glassIor: number;
  rigScale: number;
  /**
   * Optional sky gradient as a bridge-style sRGB hex string:
   * "#RRGGBB" (one color) or "#RRGGBB,#RRGGBB" (top,bottom).
   * null keeps the dark studio gradient.
   */
  background: string | null;
  /** Optional sRGB floor color. null keeps the dark polished floor. */
  floorColor: string | null;
  floorReflection: number;
  floorRoughness: number;
  /** Optional automotive surface inspection mode (default off). */
  inspection: PovInspectionMode;
  /**
   * Material names to turn into mirrors in inspection mode. Empty means every
   * opaque material. Transparent/glass materials always retain their finish.
   */
  inspectionMaterials: string[];
  /** Number of reflected light bands (2..96). */
  inspectionCount: number;
  /** Stripe normal axis: x = vertical light sheets, y = horizontal, z = cross-car. */
  inspectionAxis: PovInspectionAxis;
  /** Extra point lights in POV coordinates (metres, linear RGB). */
  extraLights: PovExtraLight[];
}

export interface PovExportMeta {
  /**
   * Human-readable provenance label, for example a session title and revision.
   * This module never accepts or derives a local filesystem path.
   */
  sourceLabel?: string;
}

export interface PovMaterialStats {
  name: string;
  color: PovVec3;
  alpha: number;
  metallic: number;
  roughness: number;
  alphaMode: string;
  doubleSided: boolean;
  emissive: PovVec3;
}

export interface PovMeshStats {
  mesh: string;
  node: string | null;
  path: string;
  material: string;
  vertices: number;
  triangles: number;
  closed: boolean;
  transparent: boolean;
  glass: boolean;
}

export interface PovCameraStats {
  position: PovVec3;
  target: PovVec3;
  fov: number;
  radius: number;
  distance: number;
  axis: 'Y-up';
  center: PovVec3;
  extents: PovVec3;
}

export interface PovExportStats {
  kind: 't3s2pov';
  version: string;
  sourceLabel: string;
  sourceBytes: number;
  generator?: string;
  assetVersion?: string;
  export: {
    parts: number;
    triangles: number;
    vertices: number;
    bboxMeters: {
      min: PovVec3;
      max: PovVec3;
      size: PovVec3;
      diagonal: number;
    };
    materials: PovMaterialStats[];
    meshes: PovMeshStats[];
  };
  camera: PovCameraStats;
  floorY: number | null;
  radiosity: boolean;
  rigScale: number;
  extraLights: PovExtraLight[];
  environment: {
    backgroundHex: [string, string] | null;
    floorColorHex: string | null;
    floorReflection: number;
    floorRoughness: number;
  };
  inspection: {
    mode: PovInspectionMode;
    materials: string[];
    count: number;
    axis: PovInspectionAxis;
  };
  quality: PovQuality;
  options: {
    width: number;
    height: number;
    fov: number;
    azimuth: number;
    elevation: number;
    margin: number;
    glassIor: number;
  };
  warnings: string[];
}

export interface PovExportResult {
  bytes: Uint8Array;
  stats: PovExportStats;
  warnings: string[];
}

/** Defaults matching the research bridge's command-line defaults. */
export const DEFAULT_POV_OPTIONS: PovExportOptions = {
  width: 1600,
  height: 1000,
  fov: 32,
  azimuth: 38,
  elevation: 22,
  margin: 1.08,
  quality: 'preview',
  radiosity: true,
  floor: true,
  glassIor: 1.5,
  rigScale: 1.0,
  background: null,
  floorColor: null,
  floorReflection: 1.0,
  floorRoughness: 0.025,
  inspection: 'off',
  inspectionMaterials: [],
  inspectionCount: 16,
  inspectionAxis: 'x',
  extraLights: [],
};

const OPTION_KEYS = new Set<keyof PovExportOptions>([
  'width',
  'height',
  'fov',
  'azimuth',
  'elevation',
  'margin',
  'quality',
  'radiosity',
  'floor',
  'glassIor',
  'rigScale',
  'background',
  'floorColor',
  'floorReflection',
  'floorRoughness',
  'inspection',
  'inspectionMaterials',
  'inspectionCount',
  'inspectionAxis',
  'extraLights',
]);

function numberOption(
  value: number | undefined,
  name: string,
  fallback: number,
  requirement: string,
  valid: (value: number) => boolean,
): number {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isFinite(value) || !valid(value)) {
    throw new Error(`POV option "${name}" ${requirement}`);
  }
  return value;
}

function booleanOption(value: boolean | undefined, name: string, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  if (typeof value !== 'boolean') throw new Error(`POV option "${name}" must be a boolean`);
  return value;
}

function hexColorOption(value: unknown, name: string): string {
  if (typeof value !== 'string') throw new Error(`POV option "${name}" must be an sRGB hex color`);
  const trimmed = value.trim();
  if (!HEX_COLOR_PATTERN.test(trimmed)) {
    throw new Error(`POV option "${name}" must be #RRGGBB or #RGB (sRGB hex)`);
  }
  return trimmed;
}

/**
 * Parse the bridge's "--background" syntax. One color becomes both stops;
 * two comma-separated colors are top,bottom. Returns the trimmed string.
 */
function parseBackgroundParts(value: string): { top: string; bottom: string } {
  const parts = value.split(',').map((part) => part.trim()).filter(Boolean);
  if (parts.length < 1 || parts.length > 2) {
    throw new Error('POV option "background" must be #RRGGBB or #RRGGBB,#RRGGBB (top,bottom)');
  }
  const top = hexColorOption(parts[0], 'background');
  const bottom = parts[1] === undefined ? top : hexColorOption(parts[1], 'background');
  return { top, bottom };
}

function resolveBackground(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') {
    throw new Error('POV option "background" must be #RRGGBB or #RRGGBB,#RRGGBB (top,bottom), or null');
  }
  const parsed = parseBackgroundParts(value);
  return `${parsed.top},${parsed.bottom}`;
}

function resolveFloorColor(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  return hexColorOption(value, 'floorColor');
}

function resolveExtraLights(value: PovExtraLight[] | undefined): PovExtraLight[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error('POV option "extraLights" must be an array');
  return value.map((entry, index) => {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw new Error(`POV option "extraLights[${index}]" must be an object`);
    }
    const raw = entry as unknown as Record<string, unknown>;
    const unknown = Object.keys(raw).filter((key) => !['x', 'y', 'z', 'r', 'g', 'b'].includes(key));
    if (unknown.length > 0) {
      throw new Error(`POV option "extraLights[${index}]" has unknown field(s): ${unknown.join(', ')}`);
    }
    for (const field of ['x', 'y', 'z', 'r', 'g', 'b'] as const) {
      if (typeof raw[field] !== 'number' || !Number.isFinite(raw[field] as number)) {
        throw new Error(`POV option "extraLights[${index}].${field}" must be a finite number`);
      }
    }
    return {
      x: raw.x as number,
      y: raw.y as number,
      z: raw.z as number,
      r: raw.r as number,
      g: raw.g as number,
      b: raw.b as number,
    };
  });
}

function resolveInspectionMode(value: PovInspectionMode | undefined): PovInspectionMode {
  if (value === undefined) return DEFAULT_POV_OPTIONS.inspection;
  if (value !== 'off' && value !== 'zebra' && value !== 'reflection-lines') {
    throw new Error('POV option "inspection" must be "off", "zebra" or "reflection-lines"');
  }
  return value;
}

function resolveInspectionMaterials(value: string[] | undefined): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error('POV option "inspectionMaterials" must be an array of material names');
  return value.map((entry, index) => {
    if (typeof entry !== 'string' || entry.trim().length === 0) {
      throw new Error(`POV option "inspectionMaterials[${index}]" must be a non-empty string`);
    }
    return entry.trim();
  });
}

function resolveInspectionAxis(value: PovInspectionAxis | undefined): PovInspectionAxis {
  if (value === undefined) return DEFAULT_POV_OPTIONS.inspectionAxis;
  if (value !== 'x' && value !== 'y' && value !== 'z') {
    throw new Error('POV option "inspectionAxis" must be "x", "y" or "z"');
  }
  return value;
}

/**
 * Merge and validate POV options. Validation is intentionally stricter than
 * the research CLI around values that would make a camera or material nonsensical,
 * while keeping every default byte-for-byte compatible with the bridge.
 */
export function resolvePovOptions(input: Partial<PovExportOptions> = {}): PovExportOptions {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('POV options must be an object');
  }
  const unknown = Object.keys(input).filter((key) => !OPTION_KEYS.has(key as keyof PovExportOptions));
  if (unknown.length > 0) throw new Error(`Unknown POV option(s): ${unknown.join(', ')}`);

  if (input.quality !== undefined && input.quality !== 'preview' && input.quality !== 'final') {
    throw new Error('POV option "quality" must be "preview" or "final"');
  }

  return {
    width: numberOption(input.width, 'width', DEFAULT_POV_OPTIONS.width, 'must be an integer of at least 16', (v) => Number.isInteger(v) && v >= 16),
    height: numberOption(input.height, 'height', DEFAULT_POV_OPTIONS.height, 'must be an integer of at least 16', (v) => Number.isInteger(v) && v >= 16),
    fov: numberOption(input.fov, 'fov', DEFAULT_POV_OPTIONS.fov, 'must be greater than 0 and less than 180 degrees', (v) => v > 0 && v < 180),
    azimuth: numberOption(input.azimuth, 'azimuth', DEFAULT_POV_OPTIONS.azimuth, 'must be a finite number', () => true),
    elevation: numberOption(input.elevation, 'elevation', DEFAULT_POV_OPTIONS.elevation, 'must be a finite number', () => true),
    margin: numberOption(input.margin, 'margin', DEFAULT_POV_OPTIONS.margin, 'must be greater than 0', (v) => v > 0),
    quality: input.quality ?? DEFAULT_POV_OPTIONS.quality,
    radiosity: booleanOption(input.radiosity, 'radiosity', DEFAULT_POV_OPTIONS.radiosity),
    floor: booleanOption(input.floor, 'floor', DEFAULT_POV_OPTIONS.floor),
    glassIor: numberOption(input.glassIor, 'glassIor', DEFAULT_POV_OPTIONS.glassIor, 'must be zero or greater', (v) => v >= 0),
    rigScale: numberOption(input.rigScale, 'rigScale', DEFAULT_POV_OPTIONS.rigScale, 'must be greater than 0', (v) => v > 0),
    background: resolveBackground(input.background),
    floorColor: resolveFloorColor(input.floorColor),
    floorReflection: numberOption(input.floorReflection, 'floorReflection', DEFAULT_POV_OPTIONS.floorReflection, 'must be between 0 and 1', (v) => v >= 0 && v <= 1),
    floorRoughness: numberOption(input.floorRoughness, 'floorRoughness', DEFAULT_POV_OPTIONS.floorRoughness, 'must be greater than 0', (v) => v > 0),
    inspection: resolveInspectionMode(input.inspection),
    inspectionMaterials: resolveInspectionMaterials(input.inspectionMaterials),
    inspectionCount: numberOption(
      input.inspectionCount,
      'inspectionCount',
      DEFAULT_POV_OPTIONS.inspectionCount,
      'must be an integer from 2 through 96',
      (v) => Number.isInteger(v) && v >= 2 && v <= 96,
    ),
    inspectionAxis: resolveInspectionAxis(input.inspectionAxis),
    extraLights: resolveExtraLights(input.extraLights),
  };
}

function safeCommentLabel(value: string, maxLength = 220): string {
  const clean = String(value ?? '')
    .replace(CONTROL_CHARS, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (clean.length <= maxLength) return clean;
  return `${clean.slice(0, Math.max(0, maxLength - 3))}...`;
}

function resolveMeta(meta?: PovExportMeta): { sourceLabel: string } {
  if (meta !== undefined && (meta === null || typeof meta !== 'object' || Array.isArray(meta))) {
    throw new Error('POV export metadata must be an object');
  }
  const raw = meta?.sourceLabel;
  if (raw !== undefined && typeof raw !== 'string') {
    throw new Error('POV export metadata "sourceLabel" must be a string');
  }
  const sourceLabel = safeCommentLabel(raw ?? '', 240) || DEFAULT_SOURCE_LABEL;
  return { sourceLabel };
}

type Mat4 = number[];

interface GltfAccessor {
  bufferView?: number;
  byteOffset?: number;
  componentType?: number;
  normalized?: boolean;
  count?: number;
  type?: string;
  sparse?: unknown;
}

interface GltfBufferView {
  byteOffset?: number;
  byteStride?: number;
}

interface GltfMaterial {
  name?: string;
  pbrMetallicRoughness?: {
    baseColorFactor?: number[];
    metallicFactor?: number;
    roughnessFactor?: number;
  };
  alphaMode?: string;
  doubleSided?: boolean;
  emissiveFactor?: number[];
}

interface GltfPrimitive {
  attributes?: Record<string, number>;
  indices?: number;
  material?: number;
  mode?: number;
}

interface GltfMesh {
  name?: string;
  primitives?: GltfPrimitive[];
}

interface GltfNode {
  name?: string;
  mesh?: number;
  children?: number[];
  matrix?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
}

interface GltfDocument {
  asset?: { generator?: unknown; version?: unknown };
  scene?: number;
  scenes?: Array<{ nodes?: number[] }>;
  nodes?: GltfNode[];
  meshes?: Array<GltfMesh>;
  materials?: Array<GltfMaterial>;
  accessors?: Array<GltfAccessor>;
  bufferViews?: Array<GltfBufferView>;
}

interface GlbData {
  json: GltfDocument;
  bin: Uint8Array;
}

interface AccessorValues {
  values: Float64Array;
  components: number;
  count: number;
}

interface PovBuiltMaterial {
  texture: string;
  modifiers: string[];
  transparent: boolean;
  glass: boolean;
  closed: boolean;
}

interface PovPart {
  material: PovMaterialStats;
  povMaterial: PovBuiltMaterial;
  positions: Float64Array;
  normals: Float64Array;
  triangles: Uint32Array;
  vertexCount: number;
  triangleCount: number;
  min: PovVec3;
  max: PovVec3;
  tolerance: number;
  meshName?: string;
  nodeName?: string | null;
  path?: string;
}

interface PovGeometry {
  parts: PovPart[];
  warnings: string[];
  materials: Map<string, PovMaterialStats>;
}

interface PovCamera {
  position: PovVec3;
  target: PovVec3;
  fov: number;
  radius: number;
  distance: number;
  axis: 'Y-up';
  center: PovVec3;
  extents: PovVec3;
}

interface LinearBackground {
  top: PovVec3;
  bottom: PovVec3;
}

function fmt(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const n = Number(value);
  if (n === 0) return '0';
  const text = Math.abs(n) < 1e-4 || Math.abs(n) >= 1e6 ? n.toExponential(7) : n.toFixed(6);
  // Strip trailing zeros from the mantissa only. A global /0+$/ would also
  // trim the exponent ("4.18e-20" -> "4.18e-2") and magnify tiny coordinates.
  if (text.includes('e')) {
    const [mantissa, exponent] = text.split('e');
    return `${mantissa.replace(/0+$/, '').replace(/\.$/, '')}e${exponent}`;
  }
  return text.replace(/0+$/, '').replace(/\.$/, '');
}

function vec(v: readonly number[]): string {
  return `<${fmt(v[0] ?? 0)}, ${fmt(v[1] ?? 0)}, ${fmt(v[2] ?? 0)}>`;
}

function chunks(items: string[], perLine: number): string {
  const lines: string[] = [];
  for (let i = 0; i < items.length; i += perLine) {
    lines.push(`    ${items.slice(i, i + perLine).join(', ')},`);
  }
  if (lines.length > 0) lines[lines.length - 1] = lines[lines.length - 1].replace(/,$/, '');
  return lines.join('\n');
}

function readGlb(bytes: Uint8Array, label: string): GlbData {
  if (bytes.byteLength < 20) throw new Error(`${label}: too small to be a GLB`);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== 0x46546c67) throw new Error(`${label}: not a GLB (missing glTF magic)`);
  const version = view.getUint32(4, true);
  const length = view.getUint32(8, true);
  if (version !== 2) throw new Error(`${label}: unsupported GLB version ${version}`);
  if (length > bytes.byteLength) throw new Error(`${label}: truncated GLB (declares ${length}, has ${bytes.byteLength})`);
  let jsonText: string | null = null;
  let bin: Uint8Array | null = null;
  let offset = 12;
  const decoder = new TextDecoder();
  while (offset + 8 <= length) {
    const chunkLength = view.getUint32(offset, true);
    const chunkType = view.getUint32(offset + 4, true);
    const start = offset + 8;
    const end = start + chunkLength;
    if (end > length) throw new Error(`${label}: truncated GLB chunk`);
    if (chunkType === 0x4e4f534a) {
      jsonText = decoder.decode(bytes.subarray(start, end)).replace(/\u0000+$/g, '').trim();
    } else if (chunkType === 0x004e4942) {
      bin = bytes.subarray(start, end);
    }
    offset = end;
  }
  if (jsonText === null) throw new Error(`${label}: GLB has no JSON chunk`);
  if (bin === null) throw new Error(`${label}: GLB has no BIN chunk (external buffers are not supported)`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (error) {
    throw new Error(`${label}: invalid GLB JSON (${error instanceof Error ? error.message : String(error)})`);
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(`${label}: GLB JSON root must be an object`);
  }
  return { json: parsed as GltfDocument, bin };
}

function readAccessor(json: GltfDocument, bin: Uint8Array, index: number): AccessorValues {
  const accessor = json.accessors?.[index];
  if (!accessor) throw new Error(`accessor ${index} is missing`);
  if (accessor.sparse) throw new Error(`accessor ${index}: sparse accessors are not supported`);
  const view = accessor.bufferView === undefined ? undefined : json.bufferViews?.[accessor.bufferView];
  if (!view) throw new Error(`accessor ${index}: bufferView is missing`);
  const componentType = Number(accessor.componentType);
  const components = TYPE_COMPONENTS[String(accessor.type)];
  const componentSize = COMPONENT_SIZE[componentType];
  if (!components || !componentSize) throw new Error(`accessor ${index}: unsupported type/componentType`);
  const count = Number(accessor.count);
  if (!Number.isInteger(count) || count < 0) throw new Error(`accessor ${index}: invalid count`);
  const stride = Number(view.byteStride ?? componentSize * components);
  const base = Number(view.byteOffset ?? 0) + Number(accessor.byteOffset ?? 0);
  const end = base + (count === 0 ? 0 : (count - 1) * stride + componentSize * components);
  if (end > bin.byteLength) throw new Error(`accessor ${index}: reads past the BIN chunk`);
  const viewData = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const out = new Float64Array(count * components);
  const normalizedMax: Record<number, number> = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < components; c++) {
      const at = base + i * stride + c * componentSize;
      let value: number;
      switch (componentType) {
        case 5120: value = viewData.getInt8(at); break;
        case 5121: value = viewData.getUint8(at); break;
        case 5122: value = viewData.getInt16(at, true); break;
        case 5123: value = viewData.getUint16(at, true); break;
        case 5125: value = viewData.getUint32(at, true); break;
        case 5126: value = viewData.getFloat32(at, true); break;
        default: throw new Error(`accessor ${index}: unsupported componentType ${componentType}`);
      }
      if (accessor.normalized && normalizedMax[componentType]) {
        value = Math.max(-1, value / normalizedMax[componentType]);
      }
      out[i * components + c] = value;
    }
  }
  return { values: out, components, count };
}

function multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + r] * b[c * 4 + k];
      out[c * 4 + r] = sum;
    }
  }
  return out;
}

function quatToMat4(q: readonly number[], t: readonly number[], s: readonly number[]): Mat4 {
  const [x, y, z, w] = [q[0] ?? 0, q[1] ?? 0, q[2] ?? 0, q[3] ?? 1];
  const xx = x * x, yy = y * y, zz = z * z, xy = x * y, xz = x * z, yz = y * z, wx = w * x, wy = w * y, wz = w * z;
  const [sx, sy, sz] = [s[0] ?? 1, s[1] ?? 1, s[2] ?? 1];
  const [tx, ty, tz] = [t[0] ?? 0, t[1] ?? 0, t[2] ?? 0];
  return [
    (1 - 2 * (yy + zz)) * sx, (2 * (xy + wz)) * sx, (2 * (xz - wy)) * sx, 0,
    (2 * (xy - wz)) * sy, (1 - 2 * (xx + zz)) * sy, (2 * (yz + wx)) * sy, 0,
    (2 * (xz + wy)) * sz, (2 * (yz - wx)) * sz, (1 - 2 * (xx + yy)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

function localMatrix(node: GltfNode): Mat4 {
  if (Array.isArray(node.matrix) && node.matrix.length === 16) return node.matrix.map(Number);
  return quatToMat4(node.rotation ?? [0, 0, 0, 1], node.translation ?? [0, 0, 0], node.scale ?? [1, 1, 1]);
}

function transformPoint(m: Mat4, x: number, y: number, z: number): PovVec3 {
  const w = m[3] * x + m[7] * y + m[11] * z + m[15];
  const iw = Math.abs(w) > 1e-15 ? 1 / w : 1;
  return [
    (m[0] * x + m[4] * y + m[8] * z + m[12]) * iw,
    (m[1] * x + m[5] * y + m[9] * z + m[13]) * iw,
    (m[2] * x + m[6] * y + m[10] * z + m[14]) * iw,
  ];
}

/** Inverse-transpose of the upper 3x3, returned row-major. */
function normalMatrix(m: Mat4): { det: number; m: number[] } {
  const a = m[0], b = m[4], c = m[8];
  const d = m[1], e = m[5], f = m[9];
  const g = m[2], h = m[6], i = m[10];
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  if (Math.abs(det) < 1e-20) return { det: 1, m: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
  const inv = 1 / det;
  return {
    det,
    m: [
      // (A^-1)^T = cofactor(A) / det(A), row-major
      (e * i - f * h) * inv, -(d * i - f * g) * inv, (d * h - e * g) * inv,
      -(b * i - c * h) * inv, (a * i - c * g) * inv, -(a * h - b * g) * inv,
      (b * f - c * e) * inv, -(a * f - c * d) * inv, (a * e - b * d) * inv,
    ],
  };
}

function transformNormal(nm: { m: number[] }, x: number, y: number, z: number): PovVec3 {
  const nx = nm.m[0] * x + nm.m[1] * y + nm.m[2] * z;
  const ny = nm.m[3] * x + nm.m[4] * y + nm.m[5] * z;
  const nz = nm.m[6] * x + nm.m[7] * y + nm.m[8] * z;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

function flipWinding(triangles: Uint32Array): Uint32Array {
  const out = Uint32Array.from(triangles);
  for (let t = 0; t < out.length; t += 3) {
    const temp = out[t + 1];
    out[t + 1] = out[t + 2];
    out[t + 2] = temp;
  }
  return out;
}

function readMaterial(json: GltfDocument, index: number | undefined): PovMaterialStats {
  const raw = index === undefined ? undefined : json.materials?.[index];
  if (!raw) {
    return {
      name: 'default_material',
      color: [0.8, 0.8, 0.8],
      alpha: 1,
      metallic: 0,
      roughness: 0.5,
      alphaMode: 'OPAQUE',
      doubleSided: false,
      emissive: [0, 0, 0],
    };
  }
  const pbr = raw.pbrMetallicRoughness ?? {};
  const bc = Array.isArray(pbr.baseColorFactor) ? pbr.baseColorFactor : [1, 1, 1, 1];
  const emissive = Array.isArray(raw.emissiveFactor) ? raw.emissiveFactor : [0, 0, 0];
  return {
    name: typeof raw.name === 'string' ? raw.name : `material_${index}`,
    color: [Number(bc[0] ?? 1), Number(bc[1] ?? 1), Number(bc[2] ?? 1)],
    alpha: Number(bc[3] ?? 1),
    metallic: Number(pbr.metallicFactor ?? 1),
    roughness: Number(pbr.roughnessFactor ?? 1),
    alphaMode: typeof raw.alphaMode === 'string' ? raw.alphaMode : 'OPAQUE',
    doubleSided: raw.doubleSided === true,
    emissive: [Number(emissive[0] ?? 0), Number(emissive[1] ?? 0), Number(emissive[2] ?? 0)],
  };
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

function buildPovMaterial(mat: PovMaterialStats, closed: boolean, options: PovExportOptions): PovBuiltMaterial {
  const metallic = clamp01(mat.metallic);
  const roughness = clamp01(mat.roughness);
  const transparent = mat.alpha < 0.999 || (mat.alphaMode === 'BLEND' && mat.alpha < 1);
  const glass = transparent && closed && options.glassIor > 0;
  const inspectionTarget =
    options.inspection !== 'off' &&
    !transparent &&
    (options.inspectionMaterials.length === 0 || options.inspectionMaterials.includes(mat.name));
  if (inspectionTarget) {
    // A neutral mirror finish isolates the surface's reflected-light lines from
    // paint color, roughness, clearcoat and interior detail. The striped
    // environment is emitted separately in inspectionEnvironment().
    const texture = [
      'texture {',
      '    pigment { rgb <1, 1, 1> }',
      '    finish {',
      '      diffuse 0',
      '      ambient 0',
      '      specular 0',
      '      roughness 0.001',
      '      reflection { 1.0 }',
      '      conserve_energy',
      '    }',
      '  }',
    ].join('\n');
    return {
      texture,
      modifiers: mat.doubleSided ? ['double_illuminate'] : [],
      transparent: false,
      glass: false,
      closed,
    };
  }
  const color: PovVec3 = [clamp01(mat.color[0]), clamp01(mat.color[1]), clamp01(mat.color[2])];
  const emit: PovVec3 = [clamp01(mat.emissive[0]), clamp01(mat.emissive[1]), clamp01(mat.emissive[2])];

  // POV-Ray's roughness is a width, so keep the t3s roughness and scale the
  // specular strength down for rough surfaces.
  const specular = clamp01(metallic > 0.5
    ? 0.35 + 0.55 * (1 - roughness)
    : 0.08 + 0.35 * (1 - roughness) * (1 - roughness));
  let diffuse = clamp01((1 - metallic) * (transparent ? 0.0 : 0.72));
  if (glass) diffuse = 0;

  let reflection: string;
  let needsInterior = false;
  if (metallic > 0.5) {
    const amount = clamp01((0.35 + 0.6 * (1 - roughness)) * metallic);
    reflection = `reflection { ${fmt(amount)} metallic ${fmt(metallic)} }`;
  } else if (transparent) {
    if (glass) {
      reflection = 'reflection { 0.0, 1.0 fresnel on }';
      needsInterior = true;
    } else {
      reflection = `reflection { ${fmt(0.02 + 0.06 * (1 - roughness))} }`;
    }
  } else if (roughness <= 0.22) {
    reflection = 'reflection { 0.0, 1.0 fresnel on }';
    needsInterior = true;
  } else {
    reflection = `reflection { ${fmt(0.01 + 0.06 * (1 - roughness))} }`;
  }

  const finishParts = [
    `diffuse ${fmt(diffuse)}`,
    'ambient 0.015',
    `specular ${fmt(specular)}`,
    `roughness ${fmt(Math.max(0.001, roughness))}`,
    reflection,
    'conserve_energy',
  ];
  if (metallic > 0.01) finishParts.push(`metallic ${fmt(metallic)}`);
  if (emit.some((v) => v > 0)) finishParts.push(`emission rgb <${emit.map(fmt).join(', ')}>`);

  const alphaText = transparent
    ? `rgbt <${color.map(fmt).join(', ')}, ${fmt(1 - mat.alpha)}>`
    : `rgb <${color.map(fmt).join(', ')}>`;
  const texture = `texture {\n    pigment { ${alphaText} }\n    finish {\n      ${finishParts.join('\n      ')}\n    }\n  }`;
  const modifiers: string[] = [];
  if (glass) modifiers.push(`interior { ior ${fmt(options.glassIor)} }`);
  else if (needsInterior) modifiers.push('interior { ior 1.5 }');
  if (mat.doubleSided) modifiers.push('double_illuminate');
  return { texture, modifiers, transparent, glass, closed };
}

/** Cheap welded-position closedness check; drives glass refraction. */
function isClosedMesh(positions: Float64Array, triangles: Uint32Array, tolerance: number): boolean {
  const vertexCount = positions.length / 3;
  if (vertexCount < 4 || triangles.length < 12) return false;
  const remap = new Uint32Array(vertexCount);
  const seen = new Map<string, number>();
  let welded = 0;
  for (let i = 0; i < vertexCount; i++) {
    const x = Math.round(positions[i * 3] / tolerance);
    const y = Math.round(positions[i * 3 + 1] / tolerance);
    const z = Math.round(positions[i * 3 + 2] / tolerance);
    const key = `${x},${y},${z}`;
    let index = seen.get(key);
    if (index === undefined) {
      index = welded++;
      seen.set(key, index);
    }
    remap[i] = index;
  }
  const edges = new Map<number, number>();
  const addEdge = (a: number, b: number): boolean => {
    const key = a < b ? a * welded + b : b * welded + a;
    const count = (edges.get(key) ?? 0) + 1;
    if (count > 2) {
      edges.set(key, count);
      return false;
    }
    edges.set(key, count);
    return true;
  };
  for (let t = 0; t < triangles.length; t += 3) {
    const a = remap[triangles[t]];
    const b = remap[triangles[t + 1]];
    const c = remap[triangles[t + 2]];
    if (a === b || b === c || c === a) continue;
    if (!addEdge(a, b) || !addEdge(b, c) || !addEdge(c, a)) return false;
  }
  if (edges.size === 0) return false;
  for (const count of edges.values()) if (count !== 2) return false;
  return true;
}

function computeNormals(positions: Float64Array, triangles: Uint32Array): Float64Array {
  const normals = new Float64Array(positions.length);
  for (let t = 0; t < triangles.length; t += 3) {
    const ia = triangles[t] * 3;
    const ib = triangles[t + 1] * 3;
    const ic = triangles[t + 2] * 3;
    const ax = positions[ia], ay = positions[ia + 1], az = positions[ia + 2];
    const bx = positions[ib], by = positions[ib + 1], bz = positions[ib + 2];
    const cx = positions[ic], cy = positions[ic + 1], cz = positions[ic + 2];
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    for (const i of [ia, ib, ic]) {
      normals[i] += nx;
      normals[i + 1] += ny;
      normals[i + 2] += nz;
    }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const len = Math.hypot(normals[i], normals[i + 1], normals[i + 2]);
    if (len > 1e-15) {
      normals[i] /= len;
      normals[i + 1] /= len;
      normals[i + 2] /= len;
    } else {
      normals[i] = 0;
      normals[i + 1] = 1;
      normals[i + 2] = 0;
    }
  }
  return normals;
}

function convertTriangles(indices: Uint32Array, mode: number): Uint32Array | null {
  if (mode === 4) return indices;
  if (mode === 5) {
    const out: number[] = [];
    for (let i = 0; i + 2 < indices.length; i++) {
      if (i % 2 === 0) out.push(indices[i], indices[i + 1], indices[i + 2]);
      else out.push(indices[i + 1], indices[i], indices[i + 2]);
    }
    return Uint32Array.from(out);
  }
  if (mode === 6) {
    const out: number[] = [];
    for (let i = 1; i + 1 < indices.length; i++) out.push(indices[0], indices[i], indices[i + 1]);
    return Uint32Array.from(out);
  }
  return null;
}

function convertPrimitive(
  glb: GlbData,
  primitive: GltfPrimitive,
  material: PovMaterialStats,
  world: Mat4,
  options: PovExportOptions,
): PovPart {
  const positionIndex = primitive.attributes?.POSITION;
  if (positionIndex === undefined) throw new Error('primitive is missing POSITION');
  const posAccessor = readAccessor(glb.json, glb.bin, positionIndex);
  if (posAccessor.components !== 3) throw new Error('POSITION must be VEC3');
  const vertexCount = posAccessor.count;
  const src = posAccessor.values;
  const positions = new Float64Array(vertexCount * 3);
  const nm = normalMatrix(world);
  for (let i = 0; i < vertexCount; i++) {
    const p = transformPoint(world, src[i * 3], src[i * 3 + 1], src[i * 3 + 2]);
    positions[i * 3] = p[0];
    positions[i * 3 + 1] = p[1];
    positions[i * 3 + 2] = p[2];
  }
  let indices: Uint32Array;
  if (primitive.indices !== undefined) {
    const accessor = readAccessor(glb.json, glb.bin, primitive.indices);
    indices = Uint32Array.from(accessor.values, (v) => Math.trunc(v));
  } else {
    indices = Uint32Array.from({ length: vertexCount }, (_, i) => i);
  }
  let triangles = convertTriangles(indices, primitive.mode ?? 4);
  if (!triangles) throw new Error(`primitive mode ${primitive.mode} is not triangles`);
  // A mirrored node transform (negative determinant) reverses face winding.
  if (nm.det < 0) triangles = flipWinding(triangles);

  let normals: Float64Array;
  const normalIndex = primitive.attributes?.NORMAL;
  if (normalIndex !== undefined) {
    const srcNormals = readAccessor(glb.json, glb.bin, normalIndex);
    normals = new Float64Array(vertexCount * 3);
    for (let i = 0; i < vertexCount; i++) {
      const n = transformNormal(nm, srcNormals.values[i * 3], srcNormals.values[i * 3 + 1], srcNormals.values[i * 3 + 2]);
      normals[i * 3] = n[0];
      normals[i * 3 + 1] = n[1];
      normals[i * 3 + 2] = n[2];
    }
  } else {
    normals = computeNormals(positions, triangles);
  }

  // glTF is right-handed while POV-Ray is left-handed. Mirroring Z for the
  // whole scene (geometry, camera and lights) keeps the composition identical
  // to the source view instead of turning it into a mirror image.
  for (let i = 2; i < positions.length; i += 3) positions[i] = -positions[i];
  for (let i = 2; i < normals.length; i += 3) normals[i] = -normals[i];
  triangles = flipWinding(triangles);

  let min: PovVec3 = [Infinity, Infinity, Infinity];
  let max: PovVec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < vertexCount; i++) {
    for (let c = 0; c < 3; c++) {
      min[c] = Math.min(min[c], positions[i * 3 + c]);
      max[c] = Math.max(max[c], positions[i * 3 + c]);
    }
  }
  const diagonal = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  const tolerance = Number.isFinite(diagonal) ? Math.max(diagonal * 1e-6, 1e-12) : 1e-12;
  const transparent = material.alpha < 0.999 || material.alphaMode === 'BLEND';
  const closed = isClosedMesh(positions, triangles, tolerance);
  const povMaterial = buildPovMaterial(material, closed, options);

  return {
    material,
    povMaterial,
    positions,
    normals,
    triangles,
    vertexCount,
    triangleCount: triangles.length / 3,
    min,
    max,
    tolerance,
  };
}

function collectGeometry(glb: GlbData, options: PovExportOptions, sourceLabel: string): PovGeometry {
  const json = glb.json;
  const nodes = json.nodes ?? [];
  const meshes = json.meshes ?? [];
  const scene = json.scenes?.[json.scene ?? 0];
  let roots: number[] = scene?.nodes ?? [];
  if (roots.length === 0) {
    const referenced = new Set<number>();
    for (const node of nodes) for (const child of node.children ?? []) referenced.add(Number(child));
    roots = nodes.map((_, index) => index).filter((index) => !referenced.has(index));
  }
  const out: PovPart[] = [];
  const warnings: string[] = [];
  const materials = new Map<string, PovMaterialStats>();
  const visited = new Set<number>();
  const ancestors = new Set<number>();

  const visit = (nodeIndex: number, parent: Mat4, trail: string[]): void => {
    if (ancestors.has(nodeIndex)) {
      warnings.push(`node ${nodeIndex} forms a reference cycle; skipping the recursive branch`);
      return;
    }
    if (visited.has(nodeIndex)) warnings.push(`node ${nodeIndex} is referenced more than once; duplicating it`);
    visited.add(nodeIndex);
    const node = nodes[nodeIndex];
    if (!node) return;
    const nodeName = typeof node.name === 'string' && node.name.length > 0 ? node.name : `node_${nodeIndex}`;
    const world = multiply(parent, localMatrix(node));
    if (node.mesh !== undefined) {
      const mesh = meshes[node.mesh];
      if (!mesh) {
        warnings.push(`node "${safeCommentLabel(nodeName)}" references missing mesh ${node.mesh}`);
      } else {
        for (const primitive of mesh.primitives ?? []) {
          if (primitive.attributes?.POSITION === undefined) {
            warnings.push(`mesh "${safeCommentLabel(mesh.name ?? `mesh_${node.mesh}`)}" has a primitive without POSITION`);
            continue;
          }
          const material = readMaterial(json, primitive.material);
          const converted = convertPrimitive(glb, primitive, material, world, options);
          const meshName = typeof mesh.name === 'string' && mesh.name.length > 0
            ? mesh.name
            : (typeof node.name === 'string' && node.name.length > 0 ? node.name : `mesh_${node.mesh}`);
          converted.meshName = meshName;
          converted.nodeName = typeof node.name === 'string' ? node.name : null;
          converted.path = [...trail, nodeName].join('/');
          // A mesh can be instanced; material dedupe is by value, not index.
          const key = JSON.stringify([
            material.color,
            material.alpha,
            material.metallic,
            material.roughness,
            material.alphaMode,
            material.doubleSided,
            material.emissive,
            material.name,
          ]);
          if (!materials.has(key)) materials.set(key, material);
          out.push(converted);
        }
      }
    }
    ancestors.add(nodeIndex);
    const nextTrail = [...trail, nodeName];
    for (const child of node.children ?? []) visit(Number(child), world, nextTrail);
    ancestors.delete(nodeIndex);
  };

  for (const root of roots) visit(Number(root), IDENTITY, []);
  if (out.length === 0) throw new Error(`${sourceLabel}: no triangle geometry found`);
  return { parts: out, warnings, materials };
}

function radiosityBlock(options: PovExportOptions): string {
  const preset = options.quality === 'final'
    ? { count: 160, error: 0.30, recursion: 2, nearest: 8, reuse: 0.4, pretrace: 0.005 }
    : { count: 70, error: 0.55, recursion: 2, nearest: 5, reuse: 0.5, pretrace: 0.01 };
  return `  radiosity {
    pretrace_start 0.08
    pretrace_end ${fmt(preset.pretrace)}
    count ${preset.count}
    nearest_count ${preset.nearest}
    error_bound ${fmt(preset.error)}
    recursion_limit ${preset.recursion}
    low_error_factor 0.5
    gray_threshold 0
    minimum_reuse 0.015
    maximum_reuse ${fmt(preset.reuse)}
    brightness 1.0
    adc_bailout 0.01
  }`;
}

function sceneHeader(
  sourceLabel: string,
  options: PovExportOptions,
  geometry: { parts: number; triangles: number; vertices: number },
  camera: PovCamera,
  floorY: number,
): string {
  const lines: string[] = [];
  lines.push(`// Generated by Tim 3D Studio POV export (t3s2pov ${VERSION})`);
  lines.push(`// Source: ${safeCommentLabel(sourceLabel, 240)}`);
  lines.push('// Source geometry: Tim 3D Studio unified glTF (Y-up, metres, linear PBR factors).');
  lines.push('// Coordinates: glTF (x,y,z) is written as POV-Ray (x,y,-z); scene, camera and lights');
  lines.push('// are mirrored together so the composition matches the right-handed source view.');
  lines.push(`// Geometry: ${geometry.parts} mesh part(s), ${geometry.triangles} triangles, ${geometry.vertices} vertices`);
  lines.push(`// Camera: fov ${fmt(options.fov)}°, azimuth ${fmt(options.azimuth)}°, elevation ${fmt(options.elevation)}°`);
  if (options.floor) lines.push(`// Ground plane at y = ${fmt(floorY)}`);
  lines.push('#version 3.8;');
  lines.push('');
  lines.push('global_settings {');
  lines.push('  assumed_gamma 1.0');
  lines.push('  max_trace_level 14');
  lines.push('  adc_bailout 0.004');
  if (options.radiosity) lines.push(radiosityBlock(options));
  lines.push('}');
  lines.push('');
  return lines.join('\n');
}

function floorAndBackground(
  options: PovExportOptions,
  background: LinearBackground | null,
  floorColor: PovVec3 | null,
  floorY: number,
): string {
  const lines: string[] = [];
  if (background) {
    const { top, bottom } = background;
    const mix = top.map((v, i) => (v + bottom[i]) / 2);
    lines.push('// user-specified studio gradient (top/bottom sRGB hex converted to linear)');
    lines.push('sky_sphere {');
    lines.push('  pigment {');
    lines.push('    gradient y');
    lines.push('    color_map {');
    lines.push(`      [0.00 rgb <${bottom.map(fmt).join(', ')}>]`);
    lines.push(`      [0.50 rgb <${mix.map(fmt).join(', ')}>]`);
    lines.push(`      [1.00 rgb <${top.map(fmt).join(', ')}>]`);
    lines.push('    }');
    lines.push('  }');
    lines.push('}');
  } else {
    lines.push('// background studio gradient');
    lines.push('sky_sphere {');
    lines.push('  pigment {');
    lines.push('    gradient y');
    lines.push('    color_map {');
    lines.push('      [0.00 rgb <0.012, 0.014, 0.020>]');
    lines.push('      [0.42 rgb <0.030, 0.038, 0.052>]');
    lines.push('      [0.62 rgb <0.085, 0.100, 0.125>]');
    lines.push('      [1.00 rgb <0.220, 0.250, 0.300>]');
    lines.push('    }');
    lines.push('  }');
    lines.push('}');
  }
  lines.push('');
  if (options.floor) {
    lines.push('// polished ground: recursive reflections + radiosity bounce');
    lines.push('plane {');
    lines.push(`  <0, 1, 0>, ${fmt(floorY)}`);
    lines.push('  texture {');
    const floor = floorColor ?? [0.018, 0.021, 0.026];
    lines.push(`    pigment { rgb <${floor.map(fmt).join(', ')}> }`);
    lines.push('    finish {');
    lines.push('      diffuse 0.65');
    lines.push('      ambient 0.01');
    lines.push('      specular 0.5');
    lines.push(`      roughness ${fmt(options.floorRoughness)}`);
    lines.push(`      reflection { 0.0, ${fmt(options.floorReflection)} fresnel on }`);
    lines.push('      conserve_energy');
    lines.push('    }');
    lines.push('  }');
    lines.push('  interior { ior 1.5 }');
    lines.push('}');
    lines.push('');
  }
  return lines.join('\n');
}

/**
 * Add a large emissive, camera-invisible striped sphere for inspection mode.
 * It is reflected by the mirror-targeted geometry, giving zebra bands or
 * narrow reflection-line highlights without filling the camera background.
 */
function inspectionEnvironment(options: PovExportOptions, camera: PovCamera): string {
  if (options.inspection === 'off') return '';
  const lines: string[] = [];
  const count = options.inspectionCount;
  const bands = options.inspection === 'zebra'
    ? ['      [0.000 rgb <0, 0, 0>]', '      [0.499 rgb <0, 0, 0>]', '      [0.501 rgb <1, 1, 1>]', '      [1.000 rgb <1, 1, 1>]']
    : ['      [0.000 rgb <0, 0, 0>]', '      [0.988 rgb <0, 0, 0>]', '      [0.992 rgb <1, 1, 1>]', '      [1.000 rgb <1, 1, 1>]'];
  const radius = Math.max(camera.distance * 1.8, camera.radius * 30, 2);
  const axis = options.inspectionAxis;
  lines.push('// ---- surface inspection environment ----');
  lines.push(`// ${options.inspection}: ${count} reflected light bands along ${axis}; mirror materials: ${options.inspectionMaterials.length ? options.inspectionMaterials.join(', ') : 'all opaque'}`);
  lines.push(`#declare SurfCraftInspection = function { 0.5 + 0.5 * sin(${fmt(Math.PI)} * ${count} * ${axis} / ${fmt(radius)}) }`);
  lines.push('sphere {');
  lines.push(`  ${vec(camera.center)}, ${fmt(radius)}`);
  lines.push('  texture {');
  lines.push('    pigment {');
  lines.push('      function { SurfCraftInspection(x, y, z) }');
  lines.push('      color_map {');
  lines.push(...bands);
  lines.push('      }');
  lines.push('    }');
  lines.push('    finish { ambient 0 diffuse 0 specular 0 emission 1 }');
  lines.push('  }');
  lines.push('  no_image no_shadow no_radiosity');
  lines.push('}');
  lines.push('');
  return lines.join('\n');
}

function areaLight(position: PovVec3, color: readonly number[], radius: number, samples = 4): string {
  const side = Math.max(radius * 0.55, 1e-4);
  return [
    'light_source {',
    `  ${vec(position)}`,
    `  color rgb <${color.map(fmt).join(', ')}>`,
    `  area_light <${fmt(side)}, 0, 0>, <0, 0, ${fmt(side)}>, ${samples}, ${samples} adaptive 2 jitter`,
    '  area_illumination on',
    '}',
  ].join('\n');
}

function lighting(center: PovVec3, radius: number, scale: number): string {
  const lines: string[] = [];
  lines.push('// three-point soft light rig (area lights produce ray-traced soft shadows)');
  lines.push(areaLight([center[0] - 1.8 * radius, center[1] + 2.5 * radius, center[2] - 1.9 * radius], [0.39, 0.3705, 0.3432].map((v) => v * scale), radius));
  lines.push(areaLight([center[0] + 2.2 * radius, center[1] + 1.1 * radius, center[2] - 1.5 * radius], [0.189, 0.2214, 0.27].map((v) => v * scale), radius));
  lines.push(areaLight([center[0] + 0.4 * radius, center[1] + 1.8 * radius, center[2] + 2.4 * radius], [0.33, 0.2838, 0.2376].map((v) => v * scale), radius));
  lines.push('');
  return lines.join('\n');
}

function extraLightsBlock(lights: PovExtraLight[]): string {
  const lines = ['// scene-specific practical lights'];
  for (const light of lights) {
    lines.push('light_source {');
    lines.push(`  ${vec([light.x, light.y, light.z])}`);
    lines.push(`  color rgb <${fmt(light.r)}, ${fmt(light.g)}, ${fmt(light.b)}>`);
    lines.push('}');
  }
  lines.push('');
  return lines.join('\n');
}

function cameraBlock(camera: PovCamera): string {
  return [
    'camera {',
    `  location ${vec(camera.position)}`,
    `  look_at ${vec(camera.target)}`,
    `  angle ${fmt(camera.fov)}`,
    '  up <0, 1, 0>',
    '}',
    '',
  ].join('\n');
}

function computeCamera(bbox: { min: PovVec3; max: PovVec3 }, options: PovExportOptions, parts: PovPart[]): PovCamera {
  const center: PovVec3 = [
    (bbox.min[0] + bbox.max[0]) / 2,
    (bbox.min[1] + bbox.max[1]) / 2,
    (bbox.min[2] + bbox.max[2]) / 2,
  ];
  const extents: PovVec3 = [bbox.max[0] - bbox.min[0], bbox.max[1] - bbox.min[1], bbox.max[2] - bbox.min[2]];
  const radius = Math.max(Math.hypot(...extents) / 2, 1e-3);
  const aspect = options.width / options.height;
  const halfH = options.fov * DEG / 2;
  const halfV = Math.atan(Math.tan(halfH) / aspect);
  const az = options.azimuth * DEG;
  const el = options.elevation * DEG;

  // Fit the actual vertices (not the bounding sphere) into the frustum. This
  // keeps wide, low still lifes from being surrounded by wasted background.
  const dir: PovVec3 = [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)];
  const forward: PovVec3 = [-dir[0], -dir[1], -dir[2]];
  const cross = (a: PovVec3, b: PovVec3): PovVec3 => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const normalize = (v: PovVec3): PovVec3 => {
    const len = Math.hypot(...v) || 1;
    return [v[0] / len, v[1] / len, v[2] / len];
  };
  const right = normalize(cross([0, 1, 0], forward));
  const upScreen = normalize(cross(forward, right));
  const tanH = Math.tan(halfH);
  const tanV = Math.tan(halfV);
  let fitDistance = radius * 0.1;
  for (const part of parts) {
    for (let i = 0; i < part.positions.length; i += 3) {
      const vx = part.positions[i] - center[0];
      const vy = part.positions[i + 1] - center[1];
      const vz = part.positions[i + 2] - center[2];
      const lateral = Math.abs(vx * right[0] + vy * right[1] + vz * right[2]);
      const vertical = Math.abs(vx * upScreen[0] + vy * upScreen[1] + vz * upScreen[2]);
      const towardCamera = vx * forward[0] + vy * forward[1] + vz * forward[2];
      const need = Math.max(lateral / tanH, vertical / tanV) - towardCamera;
      if (need > fitDistance) fitDistance = need;
    }
  }
  const distance = fitDistance * options.margin;
  const position: PovVec3 = [
    center[0] + distance * Math.sin(az) * Math.cos(el),
    center[1] + distance * Math.sin(el),
    center[2] - distance * Math.cos(az) * Math.cos(el),
  ];
  return { position, target: center, fov: options.fov, radius, distance, axis: 'Y-up', center, extents };
}

function emitMesh(part: PovPart, index: number): string {
  const { positions, normals, triangles } = part;
  const vertexItems: string[] = [];
  for (let i = 0; i < positions.length; i += 3) {
    vertexItems.push(`<${fmt(positions[i])},${fmt(positions[i + 1])},${fmt(positions[i + 2])}>`);
  }
  const normalItems: string[] = [];
  for (let i = 0; i < normals.length; i += 3) {
    normalItems.push(`<${fmt(normals[i])},${fmt(normals[i + 1])},${fmt(normals[i + 2])}>`);
  }
  const faceItems: string[] = [];
  for (let i = 0; i < triangles.length; i += 3) {
    faceItems.push(`<${triangles[i]},${triangles[i + 1]},${triangles[i + 2]}>`);
  }
  const safeMesh = safeCommentLabel(part.meshName ?? 'mesh');
  const safePath = safeCommentLabel(part.path ?? '');
  const safeMaterial = safeCommentLabel(part.material.name);
  const lines: string[] = [];
  lines.push(`// part ${index + 1}: ${safeMesh}${safePath ? ` (${safePath})` : ''}; ${part.triangleCount} triangles; material "${safeMaterial}"${part.povMaterial.glass ? ' [closed glass: refraction]' : ''}`);
  lines.push('mesh2 {');
  lines.push(`  vertex_vectors {\n    ${positions.length / 3},\n${chunks(vertexItems, 16)}\n  }`);
  lines.push(`  normal_vectors {\n    ${normals.length / 3},\n${chunks(normalItems, 16)}\n  }`);
  lines.push(`  face_indices {\n    ${triangles.length / 3},\n${chunks(faceItems, 16)}\n  }`);
  lines.push('  normal_indices {');
  lines.push(`    ${triangles.length / 3},`);
  lines.push(chunks(faceItems, 16));
  lines.push('  }');
  lines.push(`  ${part.povMaterial.texture}`);
  for (const modifier of part.povMaterial.modifiers) lines.push(`  ${modifier}`);
  lines.push('}');
  return lines.join('\n');
}

/**
 * Convert one GLB scene to self-contained POV-Ray 3.8 SDL bytes.
 *
 * The GLB may be a unified Tim 3D Studio export (visible NURBS, SubD and solids)
 * or Sculta's native solid-only scene GLB. Repeated scene-node references are
 * duplicated, matching glTF scene instancing. Width/height only affect camera
 * framing; no render resolution directive is emitted.
 */
export function buildPovScene(
  glb: Uint8Array,
  optionsInput: Partial<PovExportOptions> = {},
  meta?: PovExportMeta,
): PovExportResult {
  if (!(glb instanceof Uint8Array)) throw new Error('POV scene input must be a Uint8Array GLB');
  const options = resolvePovOptions(optionsInput);
  const { sourceLabel } = resolveMeta(meta);
  const glbData = readGlb(glb, sourceLabel);
  const geometry = collectGeometry(glbData, options, sourceLabel);

  const bbox: { min: PovVec3; max: PovVec3 } = {
    min: [Infinity, Infinity, Infinity],
    max: [-Infinity, -Infinity, -Infinity],
  };
  let totalTriangles = 0;
  let totalVertices = 0;
  for (const part of geometry.parts) {
    if (part.triangleCount === 0) continue;
    for (let c = 0; c < 3; c++) {
      bbox.min[c] = Math.min(bbox.min[c], part.min[c]);
      bbox.max[c] = Math.max(bbox.max[c], part.max[c]);
    }
    totalTriangles += part.triangleCount;
    totalVertices += part.vertexCount;
  }
  if (totalTriangles === 0) throw new Error(`${sourceLabel}: no triangle geometry found`);
  const extents: PovVec3 = [
    bbox.max[0] - bbox.min[0],
    bbox.max[1] - bbox.min[1],
    bbox.max[2] - bbox.min[2],
  ];
  const diagonal = Math.max(Math.hypot(...extents), 1e-6);
  const camera = computeCamera(bbox, options, geometry.parts);
  const floorY = bbox.min[1] - diagonal * 0.004;

  const backgroundParts = options.background ? parseBackgroundParts(options.background) : null;
  const backgroundLinear: LinearBackground | null = backgroundParts
    ? { top: hexToLinear(backgroundParts.top), bottom: hexToLinear(backgroundParts.bottom) }
    : null;
  const floorColorLinear = options.floorColor ? hexToLinear(options.floorColor) : null;

  const materials = [...geometry.materials.values()].map((material) => ({
    ...material,
    name: safeCommentLabel(material.name) || 'default_material',
    color: [...material.color] as PovVec3,
    emissive: [...material.emissive] as PovVec3,
  }));
  const meshes: PovMeshStats[] = geometry.parts.map((part) => ({
    mesh: safeCommentLabel(part.meshName ?? 'mesh'),
    node: part.nodeName === null || part.nodeName === undefined ? null : safeCommentLabel(part.nodeName),
    path: safeCommentLabel(part.path ?? ''),
    material: safeCommentLabel(part.material.name) || 'default_material',
    vertices: part.vertexCount,
    triangles: part.triangleCount,
    closed: part.povMaterial.closed,
    transparent: part.povMaterial.transparent,
    glass: part.povMaterial.glass,
  }));

  const warnings = [...geometry.warnings];
  const stats: PovExportStats = {
    kind: 't3s2pov',
    version: VERSION,
    sourceLabel,
    sourceBytes: glb.byteLength,
    ...(typeof glbData.json.asset?.generator === 'string' ? { generator: glbData.json.asset.generator } : {}),
    ...(typeof glbData.json.asset?.version === 'string' ? { assetVersion: glbData.json.asset.version } : {}),
    export: {
      parts: geometry.parts.length,
      triangles: totalTriangles,
      vertices: totalVertices,
      bboxMeters: {
        min: [...bbox.min] as PovVec3,
        max: [...bbox.max] as PovVec3,
        size: extents,
        diagonal,
      },
      materials,
      meshes,
    },
    camera,
    floorY: options.floor ? floorY : null,
    radiosity: options.radiosity,
    rigScale: options.rigScale,
    extraLights: options.extraLights.map((light) => ({ ...light })),
    environment: {
      backgroundHex: backgroundParts ? [backgroundParts.top, backgroundParts.bottom] : null,
      floorColorHex: options.floorColor,
      floorReflection: options.floorReflection,
      floorRoughness: options.floorRoughness,
    },
    inspection: {
      mode: options.inspection,
      materials: [...options.inspectionMaterials],
      count: options.inspectionCount,
      axis: options.inspectionAxis,
    },
    quality: options.quality,
    options: {
      width: options.width,
      height: options.height,
      fov: options.fov,
      azimuth: options.azimuth,
      elevation: options.elevation,
      margin: options.margin,
      glassIor: options.glassIor,
    },
    warnings: [...warnings],
  };

  const outputParts: string[] = [];
  outputParts.push(sceneHeader(sourceLabel, options, {
    parts: geometry.parts.length,
    triangles: totalTriangles,
    vertices: totalVertices,
  }, camera, floorY));
  outputParts.push('// ---- geometry from Tim 3D Studio ----');
  outputParts.push('');
  geometry.parts.forEach((part, index) => {
    if (part.triangleCount === 0) return;
    outputParts.push(emitMesh(part, index));
    outputParts.push('');
  });
  outputParts.push('// ---- studio rig ----');
  outputParts.push(floorAndBackground(options, backgroundLinear, floorColorLinear, floorY));
  if (options.inspection !== 'off') outputParts.push(inspectionEnvironment(options, camera));
  outputParts.push(lighting(camera.center, camera.radius, options.rigScale));
  if (options.extraLights.length > 0) outputParts.push(extraLightsBlock(options.extraLights));
  outputParts.push(cameraBlock(camera));

  return {
    bytes: new TextEncoder().encode(outputParts.join('\n')),
    stats,
    warnings,
  };
}
