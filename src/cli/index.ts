/**
 * Tim 3D Studio command line.
 *
 * The studio's shared StudioService and its persisted scene documents are the
 * source of truth here too: `tim3d` can load a study, inspect a live session
 * and export the same GLB / 3DM / PNG / STEP / STL files the agent and web
 * studio produce. It never opens a second, divergent document path.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StudioService, type ExportFormat } from '../service/studio-service.js';
import { defaultExportDir, defaultStateDir } from '../service/default-paths.js';
import type { DemoId } from '../core/demos.js';
import type { PreviewOptions } from '../core/export/exporters.js';
import { fmtNum } from '../host/format.js';
import { surfaceQuality } from '../core/nurbs/surface.js';
import { formatWishEvalSummary, parseWishCheckReport, parseWishEvalDataset, summarizeWishEval, type WishEvalManifest } from '../core/wish/eval.js';
import type { ExportOptions } from '../core/export/exporters.js';

const DEMOS: readonly DemoId[] = ['aurora', 'vessel', 'sail'];
const FORMATS: readonly ExportFormat[] = ['glb', '3dm', 'pov', 'png', 'step', 'stl', 'obj', '3mf', 'svg'];
const EXT_FORMAT: Record<string, ExportFormat> = {
  '.glb': 'glb',
  '.gltf': 'glb',
  '.3dm': '3dm',
  '.pov': 'pov',
  '.png': 'png',
  '.step': 'step',
  '.stp': 'step',
  '.stl': 'stl',
  '.obj': 'obj',
  '.3mf': '3mf',
  '.svg': 'svg',
};

const VALUE_FLAGS = new Set([
  'session',
  'format',
  'out',
  'view',
  'size',
  'state-dir',
  'export-dir',
  'title',
  'thickness',
  'name',
  'category',
  'expected-unit',
  'expected-max',
  'tolerance',
  'prompt',
  'case-id',
  'finish-stage',
  'finish-note',
  'render',
  'multiview',
  'export',
  'manifests',
  'group',
  'pivot',
  'by',
  'rotate',
  'scale',
  'tessellation',
  'width',
  'height',
  'fov',
  'azimuth',
  'elevation',
  'margin',
  'quality',
  'background',
  'floor-color',
  'floor-reflection',
  'floor-roughness',
  'rig-scale',
  'glass-ior',
  'inspection',
  'inspection-material',
  'inspection-count',
  'inspection-axis',
  'extra-light',
]);
const BOOLEAN_FLAGS = new Set([
  'json',
  'help',
  'version',
  'transparent',
  'labels',
  'keep-source',
  'auto-thickness',
  'no-floor',
  'no-radiosity',
]);

interface CliArguments {
  positionals: string[];
  options: Record<string, string | boolean>;
  /** Repeated value flags, e.g. --extra-light. */
  lists: Record<string, string[]>;
}

function packageRoot(): string {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 6; i++) {
    if (fs.existsSync(path.join(dir, 'package.json'))) return dir;
    dir = path.dirname(dir);
  }
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
}

function packageVersion(): string {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(packageRoot(), 'package.json'), 'utf8')) as { version?: string };
    return pkg.version ?? 'unknown';
  } catch {
    return 'unknown';
  }
}

function parseArguments(argv: string[]): CliArguments {
  const positionals: string[] = [];
  const options: Record<string, string | boolean> = {};
  const lists: Record<string, string[]> = {};
  const assign = (key: string, value: string): void => {
    if (key === 'extra-light') {
      (lists[key] ??= []).push(value);
    } else {
      options[key] = value;
    }
  };
  const takeValue = (raw: string, index: number): [string, number] => {
    const eq = raw.indexOf('=');
    const rawKey = eq >= 0 ? raw.slice(0, eq) : raw;
    const key = alias(rawKey);
    if (!VALUE_FLAGS.has(key)) {
      if (BOOLEAN_FLAGS.has(key)) {
        if (eq >= 0) throw new Error(`Option --${key} does not take a value`);
        options[key] = true;
        return [rawKey, index];
      }
      throw new Error(`Unknown option ${raw}`);
    }
    if (eq >= 0) {
      assign(key, raw.slice(eq + 1));
      return [rawKey, index];
    }
    const next = argv[index + 1];
    if (next === undefined || next.startsWith('-')) throw new Error(`Option --${key} needs a value`);
    assign(key, next);
    return [rawKey, index + 1];
  };
  const alias = (key: string): string => {
    switch (key.replace(/^-+/, '')) {
      case 's':
      case 'session':
        return 'session';
      case 'f':
      case 'format':
        return 'format';
      case 'o':
      case 'out':
        return 'out';
      case 'h':
      case 'help':
        return 'help';
      case 'v':
      case 'version':
        return 'version';
      case 'json':
        return 'json';
      case 'view':
        return 'view';
      case 'size':
        return 'size';
      case 'transparent':
        return 'transparent';
      case 'labels':
        return 'labels';
      case 'state-dir':
        return 'state-dir';
      case 'export-dir':
        return 'export-dir';
      case 'title':
        return 'title';
      case 'thickness':
        return 'thickness';
      case 'name':
        return 'name';
      case 'keep-source':
        return 'keep-source';
      case 'auto-thickness':
        return 'auto-thickness';
      case 'expected-unit':
        return 'expected-unit';
      case 'expected-max':
        return 'expected-max';
      case 'case-id':
        return 'case-id';
      case 'finish-stage':
        return 'finish-stage';
      case 'finish-note':
        return 'finish-note';
      case 'm':
        return 'manifests';
      default:
        return key.replace(/^-+/, '');
    }
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (arg.startsWith('-') && arg !== '-') {
      const [rawKey, consumed] = takeValue(arg, i);
      i = consumed;
      if (!rawKey) throw new Error('Empty option');
    } else {
      positionals.push(arg);
    }
  }
  return { positionals, options, lists };
}

function optionString(options: Record<string, string | boolean>, key: string): string | undefined {
  const value = options[key];
  return typeof value === 'string' ? value : undefined;
}

function resolveStateDirs(options: Record<string, string | boolean>): { stateDir: string; exportDir: string } {
  return {
    stateDir: path.resolve(optionString(options, 'state-dir') ?? process.env.TIM3D_STATE_DIR ?? defaultStateDir()),
    exportDir: path.resolve(optionString(options, 'export-dir') ?? process.env.TIM3D_EXPORT_DIR ?? defaultExportDir()),
  };
}

function makeService(options: Record<string, string | boolean>): StudioService {
  const { stateDir, exportDir } = resolveStateDirs(options);
  return new StudioService({
    stateDir,
    exportDir,
    title: optionString(options, 'title') ?? 'Untitled form',
  });
}

function sessionFrom(args: CliArguments, fallback?: string): string {
  const session = optionString(args.options, 'session') ?? args.positionals[0] ?? fallback;
  if (!session) throw new Error('A session id is required (--session <id> or positional <session>)');
  return session;
}

function formatFromOptions(
  args: CliArguments,
  service: StudioService,
  required: boolean,
): ExportFormat | null {
  const explicit = optionString(args.options, 'format');
  if (explicit) return service.normalizeFormat(explicit);
  const out = optionString(args.options, 'out');
  if (out) {
    const inferred = EXT_FORMAT[path.extname(out).toLowerCase()];
    if (inferred) return inferred;
  }
  if (required) {
    throw new Error(`A format is required (--format ${FORMATS.join('|')}), or use an output path with a known extension`);
  }
  return null;
}

function previewOptions(args: CliArguments): PreviewOptions {
  const options: PreviewOptions = {};
  const view = optionString(args.options, 'view');
  if (view) {
    if (!['quad', 'turnaround', 'front', 'back', 'right', 'left', 'top', 'iso'].includes(view)) {
      throw new Error(`Unknown view "${view}" (use quad, turnaround, front, back, right, left, top, or iso)`);
    }
    options.view = view as PreviewOptions['view'];
  }
  const size = optionString(args.options, 'size');
  if (size !== undefined) {
    const n = Number(size);
    if (!Number.isFinite(n) || n <= 0) throw new Error('--size must be a positive number');
    options.size = n;
  }
  if (args.options['transparent'] === true) options.transparent = true;
  if (args.options['labels'] === true) options.labels = true;
  return options;
}

type PovOptions = NonNullable<ExportOptions['pov']>;

function numericOption(args: CliArguments, name: string): number | undefined {
  const raw = optionString(args.options, name);
  if (raw === undefined) return undefined;
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new Error(`--${name} must be a finite number`);
  return value;
}

function parseExtraLight(raw: string): { x: number; y: number; z: number; r: number; g: number; b: number } {
  const parts = raw.split(',').map(Number);
  if (parts.length !== 6 || parts.some((value) => !Number.isFinite(value))) {
    throw new Error('--extra-light must be x,y,z,r,g,b with six finite numbers (POV metres and linear RGB)');
  }
  return { x: parts[0]!, y: parts[1]!, z: parts[2]!, r: parts[3]!, g: parts[4]!, b: parts[5]! };
}

function povOptions(args: CliArguments): PovOptions | undefined {
  const options: PovOptions = {};
  for (const name of [
    'width',
    'height',
    'fov',
    'azimuth',
    'elevation',
    'margin',
    'floor-reflection',
    'floor-roughness',
    'rig-scale',
    'glass-ior',
  ] as const) {
    const value = numericOption(args, name);
    if (value === undefined) continue;
    switch (name) {
      case 'width': options.width = value; break;
      case 'height': options.height = value; break;
      case 'fov': options.fov = value; break;
      case 'azimuth': options.azimuth = value; break;
      case 'elevation': options.elevation = value; break;
      case 'margin': options.margin = value; break;
      case 'floor-reflection': options.floorReflection = value; break;
      case 'floor-roughness': options.floorRoughness = value; break;
      case 'rig-scale': options.rigScale = value; break;
      case 'glass-ior': options.glassIor = value; break;
    }
  }
  const quality = optionString(args.options, 'quality');
  if (quality !== undefined) {
    if (quality !== 'preview' && quality !== 'final') throw new Error('--quality must be "preview" or "final"');
    options.quality = quality;
  }
  const background = optionString(args.options, 'background');
  if (background !== undefined) options.background = background;
  const floorColor = optionString(args.options, 'floor-color');
  if (floorColor !== undefined) options.floorColor = floorColor;
  const inspection = optionString(args.options, 'inspection');
  if (inspection !== undefined) {
    if (inspection !== 'off' && inspection !== 'zebra' && inspection !== 'reflection-lines') {
      throw new Error('--inspection must be "off", "zebra" or "reflection-lines"');
    }
    options.inspection = inspection;
  }
  const inspectionMaterial = optionString(args.options, 'inspection-material');
  if (inspectionMaterial !== undefined) {
    options.inspectionMaterials = inspectionMaterial.split(',').map((name) => name.trim()).filter(Boolean);
  }
  const inspectionCount = numericOption(args, 'inspection-count');
  if (inspectionCount !== undefined) {
    if (!Number.isInteger(inspectionCount)) throw new Error('--inspection-count must be an integer');
    options.inspectionCount = inspectionCount;
  }
  const inspectionAxis = optionString(args.options, 'inspection-axis');
  if (inspectionAxis !== undefined) {
    if (inspectionAxis !== 'x' && inspectionAxis !== 'y' && inspectionAxis !== 'z') {
      throw new Error('--inspection-axis must be "x", "y" or "z"');
    }
    options.inspectionAxis = inspectionAxis;
  }
  const extra = args.lists['extra-light'] ?? [];
  if (extra.length > 0) options.extraLights = extra.map(parseExtraLight);
  if (args.options['no-floor'] === true) options.floor = false;
  if (args.options['no-radiosity'] === true) options.radiosity = false;
  return Object.keys(options).length > 0 ? options : undefined;
}

function tessellationOption(args: CliArguments): ExportOptions['tessellation'] | undefined {
  const raw = optionString(args.options, 'tessellation');
  if (raw === undefined) return undefined;
  const parts = raw.split(',').map(Number);
  if (parts.length !== 3 || parts.some((value) => !Number.isInteger(value))) {
    throw new Error('--tessellation must be u,v,max with three integers');
  }
  return { uPerSpan: parts[0]!, vPerSpan: parts[1]!, maxSamples: parts[2]! };
}

function exportOptions(args: CliArguments, format: ExportFormat): ExportOptions {
  const options: ExportOptions = previewOptions(args);
  const pov = povOptions(args);
  if (pov) {
    if (format !== 'pov') throw new Error('POV-Ray scene options are only valid with --format pov');
    options.pov = pov;
  }
  const tessellation = tessellationOption(args);
  if (tessellation) {
    if (format !== 'glb' && format !== 'pov') throw new Error('--tessellation is only supported for GLB and POV exports');
    options.tessellation = tessellation;
  }
  return options;
}

function exportInfo(result: { path: string; format: string; bytes: number; warnings: string[] }): void {
  console.log(`Exported ${result.format.toUpperCase()} → ${result.path} (${result.bytes.toLocaleString()} bytes)`);
  for (const warning of result.warnings) console.log(`  note: ${warning}`);
}

function printSummary(service: StudioService, sessionId: string, extra?: string): void {
  const session = service.getSession(sessionId);
  const doc = session.doc;
  const surfaces = doc.surfaces;
  const solids = Object.keys(session.runtime?.inspect().parts ?? {}).length;
  console.log(
    `${doc.title || '(untitled)'} — session "${doc.sessionId}" · ${doc.unit} · rev ${doc.revision} · ${surfaces.length} NURBS surface${surfaces.length === 1 ? '' : 's'}${solids ? ` · ${solids} Sculta solid${solids === 1 ? '' : 's'}` : ''}`,
  );
  if (extra) console.log(extra);
}

async function inspectSession(service: StudioService, sessionId: string, asJson: boolean): Promise<void> {
  const session = service.getSession(sessionId);
  const snapshot = await service.getSnapshot(sessionId);
  if (asJson) {
    const summary = {
      sessionId: session.doc.sessionId,
      title: session.doc.title,
      unit: session.doc.unit,
      revision: session.doc.revision,
      createdAt: session.doc.createdAt,
      updatedAt: session.doc.updatedAt,
      surfaces: snapshot.surfaces.map((s) => ({
        name: s.name,
        generator: s.generator,
        visible: s.visible,
        degree: s.surface.degreeU + '/' + s.surface.degreeV,
        controlNet: s.surface.controlPoints.length + 'x' + (s.surface.controlPoints[0]?.length ?? 0),
        area: s.quality.area,
        closedU: s.quality.closedU,
        closedV: s.quality.closedV,
        boundaryClosed: s.quality.boundaryClosed,
        material: s.material,
      })),
      solids: snapshot.solids.map((s) => ({
        name: s.name,
        tris: s.tris,
        watertight: s.watertight,
        volume: s.volume,
        surfaceArea: s.surfaceArea,
        bbox: s.size,
      })),
      assembly: snapshot.assembly,
      warnings: snapshot.warnings,
      history: session.doc.history.length,
    };
    console.log(JSON.stringify(summary, null, 2));
    return;
  }
  const doc = session.doc;
  console.log(`${doc.title || '(untitled)'}`);
  console.log(`session: ${doc.sessionId} · unit: ${doc.unit} · revision: ${doc.revision}`);
  if (doc.surfaces.length === 0) {
    console.log('NURBS surfaces: none');
  } else {
    console.log('NURBS surfaces:');
    for (const surface of snapshot.surfaces) {
      const q = surfaceQuality(session.doc.surfaces.find((s) => s.id === surface.id)!.surface);
      console.log(
        `  ${surface.visible ? '●' : '○'} ${surface.name} · ${surface.generator} · deg ${surface.surface.degreeU}/${surface.surface.degreeV} · net ${surface.surface.controlPoints.length}×${surface.surface.controlPoints[0]?.length ?? 0} · area ${fmtNum(q.area, 2)} · boundary ${q.boundaryClosed ? 'closed' : 'open'}`,
      );
    }
  }
  if (snapshot.solids.length === 0) {
    console.log('Sculta solids: none');
  } else {
    console.log('Sculta solids:');
    for (const solid of snapshot.solids) {
      console.log(
        `  ${solid.name} · ${solid.tris} tris · ${solid.watertight ? 'watertight' : 'open'} · volume ${fmtNum(solid.volume, 2)} ${doc.unit}³`,
      );
    }
  }
  if (snapshot.assembly && (snapshot.assembly.groups.length > 0 || snapshot.assembly.sharedMeshes.length > 0)) {
    console.log(`Assembly: ${snapshot.assembly.groups.length} group(s), ${snapshot.assembly.meshNodeCount} mesh node(s)`);
    for (const group of snapshot.assembly.groups) {
      const origin = group.origin ? ` · origin (${group.origin.map((value) => fmtNum(value, 3)).join(', ')}) ${doc.unit}` : '';
      console.log(`  group ${group.path} · ${group.meshNodeCount} mesh node(s)${origin}`);
    }
    for (const share of snapshot.assembly.sharedMeshes) console.log(`  shared mesh ${share.meshIndex} · ${share.nodes.join(', ')}`);
  }
  for (const warning of snapshot.warnings) console.log(`warn: ${warning}`);
  const last = doc.history.at(-1);
  if (last) console.log(`last change: ${last.label} (rev ${last.rev}, ${last.actor})`);
}

function listSessions(stateDir: string, exportDir: string, asJson: boolean): void {
  let files: string[] = [];
  try {
    files = fs.readdirSync(stateDir).filter((name) => name.endsWith('.json'));
  } catch {
    files = [];
  }
  const rows: Array<{
    sessionId: string;
    revision: number;
    title: string;
    surfaces: number;
    solids: number;
    file: string;
  }> = [];
  for (const file of files) {
    try {
      const doc = JSON.parse(fs.readFileSync(path.join(stateDir, file), 'utf8')) as {
        sessionId?: string;
        title?: string;
        revision?: number;
        surfaces?: unknown[];
        sculta?: { blocks?: unknown[] };
      };
      rows.push({
        sessionId: doc.sessionId ?? file.replace(/\.json$/, ''),
        revision: Number(doc.revision ?? 0),
        title: doc.title ?? '(untitled)',
        surfaces: Array.isArray(doc.surfaces) ? doc.surfaces.length : 0,
        solids: 0,
        file,
      });
    } catch {
      // Ignore corrupt files; the service reports them when a session is opened.
    }
  }
  rows.sort((a, b) => a.title.localeCompare(b.title));
  if (asJson) {
    console.log(JSON.stringify({ stateDir, exportDir, sessions: rows }, null, 2));
    return;
  }
  if (rows.length === 0) {
    console.log(`No saved sessions in ${stateDir}`);
    return;
  }
  const idWidth = Math.max(7, ...rows.map((r) => r.sessionId.length));
  console.log(`${'SESSION'.padEnd(idWidth)}  REV  NURBS  TITLE`);
  for (const row of rows) {
    console.log(`${row.sessionId.padEnd(idWidth)}  ${String(row.revision).padStart(3)}  ${String(row.surfaces).padStart(5)}  ${row.title}`);
  }
  console.log(`\nstate: ${stateDir}`);
  console.log(`exports: ${exportDir}`);
}

async function exportCommand(args: CliArguments, service: StudioService): Promise<void> {
  const sessionId = sessionFrom(args);
  const format = formatFromOptions(args, service, true)!;
  const target = optionString(args.options, 'out');
  const options = exportOptions(args, format);
  const result = await service.exportToFile(sessionId, format, target, options);
  exportInfo(result);
}

function surfacePositional(args: CliArguments): string | undefined {
  return optionString(args.options, 'session') !== undefined ? args.positionals[0] : args.positionals[1];
}

/** Return the nth positional after the optional session positional. */
function positionalAfterSession(args: CliArguments, offset = 0): string | undefined {
  const start = optionString(args.options, 'session') !== undefined ? 0 : 1;
  return args.positionals[start + offset];
}

function surfaceByName(service: StudioService, sessionId: string, name: string | undefined): { id: string; name: string } {
  if (!name) throw new Error('A NURBS surface name is required (positional after the session)');
  const surface = service.getSession(sessionId).doc.surfaces.find((s) => s.name === name);
  if (!surface) throw new Error(`No NURBS surface "${name}" in session "${sessionId}"`);
  return { id: surface.id, name: surface.name };
}

async function groupCommand(args: CliArguments, service: StudioService): Promise<void> {
  const sessionId = sessionFrom(args);
  const part = positionalAfterSession(args, 0);
  if (!part) throw new Error('A Sculta part name is required (positional after the session)');
  const group = optionString(args.options, 'group');
  if (group === undefined) {
    throw new Error('A group path is required with --group <path> (use --group "" for the scene root)');
  }
  const result = await service.setSolidGroup(sessionId, part, group, 'human');
  console.log(result.text);
}

async function renameGroupCommand(args: CliArguments, service: StudioService): Promise<void> {
  const sessionId = sessionFrom(args);
  const from = positionalAfterSession(args, 0);
  const to = positionalAfterSession(args, 1);
  if (!from || !to) throw new Error('An existing group and a new group path are required (positional after the session)');
  const result = await service.renameGroup(sessionId, from, to, 'human');
  console.log(result.text);
}

async function groupPivotCommand(args: CliArguments, service: StudioService): Promise<void> {
  const sessionId = sessionFrom(args);
  const group = positionalAfterSession(args, 0);
  if (!group) throw new Error('An existing group path is required (positional after the session)');
  const pivot = optionString(args.options, 'pivot');
  if (pivot === undefined) {
    throw new Error('A pivot is required with --pivot origin|center|base|x,y,z');
  }
  const result = await service.setGroupPivot(sessionId, group, pivot, 'human');
  console.log(result.text);
}

async function moveInstancesCommand(args: CliArguments, service: StudioService): Promise<void> {
  const sessionId = sessionFrom(args);
  const from = positionalAfterSession(args, 0);
  const to = positionalAfterSession(args, 1);
  if (from === undefined || to === undefined) {
    throw new Error('Source and target group paths are required (use "" for the scene root)');
  }
  const result = await service.moveInstances(sessionId, from, to, 'human');
  console.log(result.text);
}

async function translateGroupCommand(args: CliArguments, service: StudioService): Promise<void> {
  const sessionId = sessionFrom(args);
  const group = positionalAfterSession(args, 0);
  if (!group) throw new Error('An existing group path is required (positional after the session)');
  const by = optionString(args.options, 'by');
  if (by === undefined) {
    throw new Error('A translation vector is required with --by x,y,z');
  }
  const result = await service.translateGroup(sessionId, group, by, 'human');
  console.log(result.text);
}

async function rotateGroupCommand(args: CliArguments, service: StudioService): Promise<void> {
  const sessionId = sessionFrom(args);
  const group = positionalAfterSession(args, 0);
  if (!group) throw new Error('An existing group path is required (positional after the session)');
  const rotate = optionString(args.options, 'rotate');
  if (rotate === undefined) {
    throw new Error('Euler angles are required with --rotate x,y,z (degrees)');
  }
  const result = await service.rotateGroup(sessionId, group, rotate, 'human');
  console.log(result.text);
}

async function scaleGroupCommand(args: CliArguments, service: StudioService): Promise<void> {
  const sessionId = sessionFrom(args);
  const group = positionalAfterSession(args, 0);
  if (!group) throw new Error('An existing group path is required (positional after the session)');
  const scale = optionString(args.options, 'scale');
  if (scale === undefined) {
    throw new Error('A scale factor is required with --scale <factor|x,y,z>');
  }
  const result = await service.scaleGroup(sessionId, group, scale, 'human');
  console.log(result.text);
}

async function bakeCommand(args: CliArguments, service: StudioService): Promise<void> {
  const sessionId = sessionFrom(args);
  const name = surfacePositional(args);
  if (!name) throw new Error('A NURBS surface or SubD cage name is required (positional after the session)');
  const thicknessRaw = optionString(args.options, 'thickness');
  const thickness = thicknessRaw !== undefined ? Number(thicknessRaw) : undefined;
  if (thickness !== undefined && (!Number.isFinite(thickness) || thickness <= 0)) {
    throw new Error('--thickness must be a positive number');
  }
  const autoThickness = args.options['auto-thickness'] === true;
  const session = service.getSession(sessionId);
  const surface = session.doc.surfaces.find((item) => item.name === name);
  if (surface) {
    const result = await service.bakeSurface(
      sessionId,
      surface.id,
      thickness,
      optionString(args.options, 'name'),
      args.options['keep-source'] !== true,
      'human',
      autoThickness,
    );
    console.log(result.summary);
    return;
  }
  const subdivision = session.doc.subdivisions.find((item) => item.name === name);
  if (subdivision) {
    const result = await service.bakeSubdivision(
      sessionId,
      subdivision.name,
      thickness,
      optionString(args.options, 'name'),
      args.options['keep-source'] !== true,
      'human',
      autoThickness,
    );
    console.log(result.summary);
    return;
  }
  throw new Error(`No NURBS surface or SubD "${name}" in session "${sessionId}"`);
}

function collectJsonFiles(target: string, depth = 0): string[] {
  let info: fs.Stats;
  try {
    info = fs.statSync(target);
  } catch {
    throw new Error(`Cannot read manifests path "${target}"`);
  }
  if (info.isFile()) return target.toLowerCase().endsWith('.json') ? [target] : [];
  if (!info.isDirectory()) return [];
  if (depth > 6) throw new Error(`Manifests directory is nested too deeply: ${target}`);
  const files: string[] = [];
  for (const name of fs.readdirSync(target)) {
    files.push(...collectJsonFiles(path.join(target, name), depth + 1));
  }
  return files;
}

async function evalCommand(args: CliArguments): Promise<void> {
  const datasetArg = args.positionals[0];
  if (!datasetArg) throw new Error('A Wish evaluation dataset JSON path is required');
  let datasetRaw: unknown;
  try {
    datasetRaw = JSON.parse(fs.readFileSync(path.resolve(datasetArg), 'utf8'));
  } catch (error) {
    throw new Error(`Cannot read Wish evaluation dataset "${datasetArg}": ${error instanceof Error ? error.message : String(error)}`);
  }
  const dataset = parseWishEvalDataset(datasetRaw);
  const manifestsArg = optionString(args.options, 'manifests');
  if (manifestsArg === undefined) {
    if (args.options['json'] === true) {
      console.log(JSON.stringify({ schema: dataset.schema, version: dataset.version, cases: dataset.wishes.length, requirements: dataset.requirements }, null, 2));
    } else {
      console.log(`Wish eval dataset v${dataset.version}: ${dataset.wishes.length} case(s), schema ${dataset.schema}.`);
      console.log('No --manifests directory supplied; only the dataset was validated.');
    }
    return;
  }
  const manifestPaths = collectJsonFiles(path.resolve(manifestsArg));
  const manifests: WishEvalManifest[] = [];
  const manifestErrors: string[] = [];
  for (const file of manifestPaths) {
    try {
      const raw: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (typeof raw === 'object' && raw !== null && (raw as { schema?: unknown }).schema !== 'tim3d.wishcheck/1') continue;
      const report = parseWishCheckReport(raw);
      manifests.push({ report, path: file });
    } catch (error) {
      manifestErrors.push(`${file}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  const summary = summarizeWishEval(dataset, manifests);
  if (args.options['json'] === true) {
    console.log(JSON.stringify({ ...summary, manifestErrors }, null, 2));
  } else {
    console.log(formatWishEvalSummary(summary));
    for (const error of manifestErrors) console.log(`Manifest error: ${error}`);
  }
  if (summary.fail + summary.missing + summary.invalid + manifestErrors.length > 0) process.exitCode = 1;
}

async function checkCommand(args: CliArguments, service: StudioService): Promise<void> {
  const sessionId = sessionFrom(args);
  const result = await service.wishCheck(sessionId, {
    ...(optionString(args.options, 'category') !== undefined ? { category: optionString(args.options, 'category')! } : {}),
    ...(optionString(args.options, 'case-id') !== undefined ? { caseId: optionString(args.options, 'case-id')! } : {}),
    ...(optionString(args.options, 'prompt') !== undefined ? { prompt: optionString(args.options, 'prompt')! } : {}),
    ...(optionString(args.options, 'finish-stage') !== undefined ? { finishStage: optionString(args.options, 'finish-stage')! } : {}),
    ...(optionString(args.options, 'finish-note') !== undefined ? { finishNote: optionString(args.options, 'finish-note')! } : {}),
    ...(optionString(args.options, 'render') !== undefined ? { renderPath: optionString(args.options, 'render')! } : {}),
    ...(optionString(args.options, 'multiview') !== undefined ? { multiviewPath: optionString(args.options, 'multiview')! } : {}),
    ...(optionString(args.options, 'export') !== undefined ? { exportPath: optionString(args.options, 'export')! } : {}),
    ...(optionString(args.options, 'expected-unit') !== undefined ? { expectedUnit: optionString(args.options, 'expected-unit')! } : {}),
    ...(optionString(args.options, 'expected-max') !== undefined ? { expectedMaxDimension: optionString(args.options, 'expected-max')! } : {}),
    ...(optionString(args.options, 'tolerance') !== undefined ? { tolerancePercent: optionString(args.options, 'tolerance')! } : {}),
    ...(optionString(args.options, 'out') !== undefined ? { path: optionString(args.options, 'out')! } : {}),
  });
  if (args.options['json'] === true) {
    console.log(JSON.stringify(result.report, null, 2));
    if (result.manifestPath) console.error(`Manifest: ${result.manifestPath}`);
    return;
  }
  console.log(result.text);
  if (result.manifestPath) console.log(`Manifest: ${result.manifestPath}`);
}

async function setVisibilityCommand(args: CliArguments, service: StudioService, visible: boolean): Promise<void> {
  const sessionId = sessionFrom(args);
  const surface = surfaceByName(service, sessionId, surfacePositional(args));
  service.setSurfaceVisibility(sessionId, surface.id, visible, 'human');
  console.log(`${visible ? 'Shown' : 'Hidden'} NURBS surface "${surface.name}" in session "${sessionId}"`);
}

async function titleCommand(args: CliArguments, service: StudioService): Promise<void> {
  const sessionId = sessionFrom(args);
  const title = positionalAfterSession(args, 0);
  if (!title) throw new Error('A document title is required (positional after the session)');
  const state = service.setTitle(sessionId, title, 'human');
  console.log(`Document title set to "${state.doc.title}" in session "${sessionId}"`);
}

async function demoCommand(args: CliArguments, service: StudioService): Promise<void> {
  const demo = args.positionals[0] as DemoId | undefined;
  if (!demo || !DEMOS.includes(demo)) {
    throw new Error(`A study is required: ${DEMOS.join(', ')}`);
  }
  const sessionId = optionString(args.options, 'session') ?? `cli-${demo}`;
  await service.loadDemo(sessionId, demo, 'human');
  printSummary(service, sessionId, `study "${demo}" loaded`);
  const format = formatFromOptions(args, service, false);
  if (format) {
    const options = exportOptions(args, format);
    const result = await service.exportToFile(sessionId, format, optionString(args.options, 'out'), options);
    exportInfo(result);
  } else {
    if (povOptions(args)) throw new Error('POV-Ray scene options require --format pov');
    if (tessellationOption(args)) throw new Error('--tessellation requires --format glb or --format pov');
    if (optionString(args.options, 'out')) {
      console.log('Note: --out was supplied without --format; no file was written.');
    }
  }
}

function printHelp(): void {
  console.log(`Tim 3D Studio ${packageVersion()} — AI-native NURBS, SubD and Sculta modeling for DSH

Usage:
  tim3d demo <${DEMOS.join('|')}> [--session <id>] [--format <fmt>] [--out <file>]
  tim3d export <session> --format <fmt> [--out <file>] [--view <view>] [--size <px>]
                    [--tessellation u,v,max] [POV-Ray scene options]
  tim3d render <session> [--out <file>] [--view <view>] [--size <px>] [--labels] [--transparent]
  tim3d bake <session> <surface|subd> [--thickness <u>] [--name <solid>] [--keep-source] [--auto-thickness]
  tim3d group <session> <part> --group <path>   (--group "" for the scene root)
  tim3d rename-group <session> <from> <to>   (base parts + literal inst groups)
  tim3d group-pivot <session> <group> --pivot origin|center|base|x,y,z
  tim3d move-instances <session> <from> <to>   ("" for the scene root)
  tim3d translate-group <session> <group> --by x,y,z
  tim3d rotate-group <session> <group> --rotate x,y,z   (degrees; base-part groups only)
  tim3d scale-group <session> <group> --scale factor|x,y,z   (base-part groups only)
  tim3d eval <dataset.json> [--manifests <dir|file>] [--json]
  tim3d check <session> [--category general|landmark|plush|mechanical|vessel]
                [--expected-unit <u>] [--expected-max <u>] [--tolerance <pct>]
                [--case-id <id>] [--prompt <wish>] [--finish-stage studio|external|mixed]
                [--finish-note <text>] [--render <png>] [--multiview <png>]
                [--export <glb/step/stl>]
                [--json] [--out <wishcheck.json>]
  tim3d hide <session> <surface>
  tim3d show <session> <surface>
  tim3d title <session> <title>
  tim3d inspect <session> [--json]
  tim3d sessions [--json]
  tim3d version
  tim3d help

Formats:
  glb   Three.js / Blender scene, all visible NURBS tessellated + solids
  3dm   Rhino / OpenNURBS, exact NURBS surfaces + solid meshes + nested group layers
  pov   Render-ready POV-Ray 3.8 scene (external ray tracer; not rendered here)
  png   Sculta studio render (--view quad|turnaround|iso|front|top|... and --size)
  step  analytic B-Rep solids (Sculta solids only)
  stl   3D-print triangle mesh (Sculta solids only)
  obj   3mf  svg   additional Sculta exports

POV-Ray scene options (with --format pov):
  --width <px> --height <px> --fov <deg> --azimuth <deg> --elevation <deg>
  --margin <factor> --quality preview|final --no-floor --no-radiosity
  --floor-color <#RRGGBB> --floor-reflection <0..1> --floor-roughness <r>
  --background <#RRGGBB[,#RRGGBB]> --rig-scale <factor> --glass-ior <n>
  --extra-light x,y,z,r,g,b    repeatable; POV metres and linear RGB
  --tessellation u,v,max       for GLB/POV exports; default 8,8,160
  --inspection off|zebra|reflection-lines   surface-inspection renders
  --inspection-material <names>  comma-separated material targets; default all opaque
  --inspection-count <n>        reflected light bands, 2..96 (default 16)
  --inspection-axis x|y|z       stripe normal axis (default x)

Examples:
  tim3d demo vessel
  tim3d demo aurora --format glb --out ./aurora.glb
  tim3d demo sail --session review --format png --out ./review.png --view iso --size 1600
  tim3d export cli-vessel --format 3dm --out ./vessel.3dm
  tim3d export cli-vessel --format pov --out ./vessel.pov --tessellation 16,16,512
  tim3d export cli-vessel --format pov --out ./room.pov --no-floor --background "#1a2438,#0b1020"
  tim3d render cli-vessel --out ./vessel-turnaround.png --view turnaround --labels --size 2048
  tim3d inspect cli-vessel
  tim3d bake cli-vessel tidal_vessel
  tim3d group cli-vessel rim --group "bike/wheels"
  tim3d rename-group cli-vessel "bike/wheels" "bike/rims"
  tim3d group-pivot cli-vessel "bike/wheels" --pivot base
  tim3d move-instances cli-vessel "roof/panels" "roof/tiles"
  tim3d translate-group cli-vessel "roof/tiles" --by "0,0,10"
  tim3d rotate-group cli-vessel "case/lid" --rotate "0,0,90"
  tim3d scale-group cli-vessel "case/lid" --scale "1.1,1.1,1.1"
  tim3d check cli-vessel --category vessel --expected-unit mm --render ./hero.png --multiview ./quad.png --out ./wishcheck.json
  tim3d eval docs/wish-eval/wishes.v2.1.json --manifests ./wishcheck-manifests
  tim3d export cli-vessel --format step --out ./vessel.step
  tim3d sessions

Data:
  State defaults to ~/.tim-3d-studio/sessions and exports to ~/.tim-3d-studio/exports.
  Override with TIM3D_STATE_DIR / TIM3D_EXPORT_DIR or --state-dir / --export-dir.
  The DSH plugin and the Studio view use the same persisted documents.
  bake turns a NURBS sheet or SubD cage into a Sculta solid; the source is hidden
  by default (pass --keep-source to retain it). check is the read-only WishCheck
  acceptance report; --out writes its JSON manifest. --multiview records a separate
  review sheet (prefer the labeled F/R/B/L turnaround; legacy v2 also accepted
  a quad). Studio stamps sheets with an embedded view plan and the check verifies
  it when it can read the PNG; a verified plan matching the current document is
  also re-rendered and compared pixel-for-pixel. eval validates the versioned Wish evaluation dataset
  and aggregates matching manifests; v2.1 requires a verified labeled turnaround.
  --json makes either command machine-readable. Hiding or baking visible freeform
  sources unlocks STEP/STL/OBJ/3MF/SVG.`);
}

export async function main(argv: string[]): Promise<void> {
  const parsed = parseArguments(argv);
  const command = parsed.positionals[0] ?? 'help';
  // Drop the command token; every subcommand reads only its own arguments.
  const args: CliArguments = {
    positionals: parsed.positionals.slice(1),
    options: parsed.options,
    lists: parsed.lists,
  };
  if (args.options['help'] === true || command === 'help' || command === '--help') {
    printHelp();
    return;
  }
  if (args.options['version'] === true || command === 'version') {
    console.log(`Tim 3D Studio ${packageVersion()}`);
    return;
  }
  if (command === 'sessions') {
    const dirs = resolveStateDirs(args.options);
    listSessions(dirs.stateDir, dirs.exportDir, args.options['json'] === true);
    return;
  }
  if (command === 'eval') {
    await evalCommand(args);
    return;
  }
  const service = makeService(args.options);
  try {
    if (command === 'demo') {
      await demoCommand(args, service);
    } else if (command === 'inspect') {
      const sessionId = sessionFrom(args);
      await inspectSession(service, sessionId, args.options['json'] === true);
    } else if (command === 'export') {
      await exportCommand(args, service);
    } else if (command === 'bake') {
      await bakeCommand(args, service);
    } else if (command === 'group') {
      await groupCommand(args, service);
    } else if (command === 'rename-group') {
      await renameGroupCommand(args, service);
    } else if (command === 'group-pivot') {
      await groupPivotCommand(args, service);
    } else if (command === 'move-instances') {
      await moveInstancesCommand(args, service);
    } else if (command === 'translate-group') {
      await translateGroupCommand(args, service);
    } else if (command === 'rotate-group') {
      await rotateGroupCommand(args, service);
    } else if (command === 'scale-group') {
      await scaleGroupCommand(args, service);
    } else if (command === 'check') {
      await checkCommand(args, service);
    } else if (command === 'hide') {
      await setVisibilityCommand(args, service, false);
    } else if (command === 'show') {
      await setVisibilityCommand(args, service, true);
    } else if (command === 'title') {
      await titleCommand(args, service);
    } else if (command === 'render') {
      const sessionId = sessionFrom(args);
      if (povOptions(args)) throw new Error('POV-Ray scene options require export --format pov, not render');
      if (tessellationOption(args)) throw new Error('--tessellation requires export --format glb|pov, not render');
      const options = previewOptions(args);
      const target = optionString(args.options, 'out');
      const result = await service.exportToFile(sessionId, 'png', target, options);
      exportInfo(result);
    } else {
      throw new Error(`Unknown command "${command}". Run tim3d help.`);
    }
  } finally {
    service.dispose();
  }
}
