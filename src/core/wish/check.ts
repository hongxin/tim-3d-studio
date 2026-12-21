/**
 * Read-only WishCheck acceptance report.
 *
 * WishCheck validates the live document and its delivery readiness. It is
 * intentionally deterministic and document-local: it can prove watertightness,
 * topology, visibility and declared dimensions, but not likeness, composition,
 * or whether a rendered finish is plausible. The latter stays a human/agent
 * visual review and is documented as such in the report.
 */

import type { ScultaObservation } from 'sculta-3d';
import type { StudioSnapshot } from '../../shared/contract.js';
import type { SceneDocument, Unit } from '../document.js';
import { nowIso } from '../document.js';
import type { Vec3 } from '../math.js';
import { getWishCategorySpec, isWishFinishStage, type WishCategory, type WishFinishStage } from './categories.js';
import type { ReviewSheetAnalysis } from './review-sheet.js';

export type WishCheckStatus = 'pass' | 'warn' | 'fail' | 'info';

export interface WishCheckItem {
  id: string;
  title: string;
  status: WishCheckStatus;
  detail: string;
}

export interface WishFileEvidence {
  path: string;
  /** null means the host could not inspect files. */
  exists: boolean | null;
  bytes?: number;
  mtimeMs?: number;
  /** Optional heuristic structure report for a multi-view review PNG. */
  reviewSheet?: ReviewSheetAnalysis;
}

export interface WishFinishRecord {
  stage: WishFinishStage;
  note?: string;
  render?: WishFileEvidence & { fresh: boolean | null };
  multiview?: WishFileEvidence & { fresh: boolean | null };
  export?: WishFileEvidence & { fresh: boolean | null };
}

export interface WishCheckBounds {
  min: Vec3;
  max: Vec3;
  size: Vec3;
  longestEdge: number;
}

export interface WishSolidRecord {
  name: string;
  tris: number;
  watertight: boolean;
  nonManifoldEdges: number;
  boundaryEdges: number;
  components: number;
  degenerateFaces: number;
  consistentWinding: boolean;
}

export interface WishSurfaceRecord {
  name: string;
  visible: boolean;
  boundaryClosed: boolean;
}

export interface WishSubdivisionRecord {
  name: string;
  visible: boolean;
  closed: boolean;
  displayTriangles: number;
  boundaryLoops: number;
}

export interface WishCheckReport {
  schema: 'tim3d.wishcheck/1';
  category: WishCategory;
  categoryLabel: string;
  generatedAt: string;
  sessionId: string;
  documentId: string;
  title: string;
  revision: number;
  unit: Unit;
  caseId?: string;
  prompt?: string;
  expectedUnit?: Unit;
  expectedMaxDimension?: number;
  tolerancePercent?: number;
  runtimeError?: string;
  categoryContract: {
    requiresSolid: boolean;
    requiresSolidOnly: boolean;
    expectedDeliverables: string[];
    acceptance: string[];
  };
  scene: {
    visible: { solids: number; surfaces: number; subdivisions: number; total: number };
    hidden: { surfaces: number; subdivisions: number };
    assembly: {
      groups: Array<{ path: string; meshNodeCount: number; origin?: Vec3 }>;
      meshNodeCount: number;
      baseSolidNodeCount: number;
      instanceNodeCount: number;
      sharedMeshes: Array<{ meshIndex: number; nodes: string[] }>;
    } | null;
    solidTriangles: number;
    surfaceOpenNames: string[];
    subdivisionOpenNames: string[];
    multiComponentSolids: Array<{ name: string; components: number }>;
    degenerateSolids: string[];
    booleanApproximate: boolean | null;
    bounds: WishCheckBounds | null;
    snapshotWarnings: string[];
  };
  solids: WishSolidRecord[];
  surfaces: WishSurfaceRecord[];
  subdivisions: WishSubdivisionRecord[];
  checks: WishCheckItem[];
  summary: {
    ok: boolean;
    verdict: 'ready' | 'ready-with-warnings' | 'blocked';
    pass: number;
    warn: number;
    fail: number;
    info: number;
  };
  deliverables: {
    expected: string[];
    solidOnlyReady: boolean;
  };
  finish: WishFinishRecord;
}

export interface WishCheckInput {
  doc: SceneDocument;
  snapshot: StudioSnapshot;
  observation: ScultaObservation | null;
  category: WishCategory;
  caseId?: string;
  prompt?: string;
  expectedUnit?: Unit;
  expectedMaxDimension?: number;
  tolerancePercent?: number;
  runtimeError?: string;
  finishStage?: WishFinishStage;
  finishNote?: string;
  renderFile?: WishFileEvidence;
  multiviewFile?: WishFileEvidence;
  exportFile?: WishFileEvidence;
  now?: string;
}

function rounded(value: number, digits = 3): number {
  if (!Number.isFinite(value)) return value;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function visibleBounds(doc: SceneDocument, snapshot: StudioSnapshot): WishCheckBounds | null {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  let any = false;
  const include = (lo: readonly number[], hi: readonly number[]): void => {
    any = true;
    for (let k = 0; k < 3; k++) {
      if (lo[k]! < min[k]!) min[k] = lo[k]!;
      if (hi[k]! > max[k]!) max[k] = hi[k]!;
    }
  };
  for (const solid of snapshot.solids) include(solid.bboxMin, solid.bboxMax);
  if (snapshot.assembly?.bounds) include(snapshot.assembly.bounds.min, snapshot.assembly.bounds.max);
  for (const surface of snapshot.surfaces) {
    if (!surface.visible) continue;
    include(surface.quality.bboxMin, surface.quality.bboxMax);
  }
  for (const subdivision of snapshot.subdivisions) {
    if (!subdivision.visible) continue;
    const source = doc.subdivisions.find((part) => part.id === subdivision.id);
    if (!source) continue;
    const lo: Vec3 = [Infinity, Infinity, Infinity];
    const hi: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (const point of source.cage.vertices) {
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k]!, point[k]!);
        hi[k] = Math.max(hi[k]!, point[k]!);
      }
    }
    if (lo[0]! < Infinity) include(lo, hi);
  }
  if (!any) return null;
  const size: Vec3 = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  return {
    min: min.map((value) => rounded(value)) as Vec3,
    max: max.map((value) => rounded(value)) as Vec3,
    size: size.map((value) => rounded(value)) as Vec3,
    longestEdge: rounded(Math.max(...size)),
  };
}

function finishFileEvidence(
  file: WishFileEvidence | undefined,
  updatedAt: string,
): (WishFileEvidence & { fresh: boolean | null }) | undefined {
  if (!file) return undefined;
  const updatedMs = Date.parse(updatedAt);
  const fresh = file.exists === true && file.mtimeMs !== undefined && Number.isFinite(updatedMs)
    ? file.mtimeMs >= updatedMs - 2000
    : null;
  return { ...file, fresh };
}

function describeEvidence(file: (WishFileEvidence & { fresh: boolean | null }) | undefined): string {
  if (!file) return 'not supplied';
  if (file.exists === null) return `${file.path} (existence unverified)`;
  if (!file.exists) return `${file.path} (missing)`;
  const size = file.bytes !== undefined ? `, ${file.bytes} bytes` : '';
  return `${file.path} (exists${size}${file.fresh === false ? ', older than document' : file.fresh === true ? ', fresh' : ''})`;
}

function statusLabel(status: WishCheckStatus): string {
  switch (status) {
    case 'pass': return 'PASS';
    case 'warn': return 'WARN';
    case 'fail': return 'FAIL';
    case 'info': return 'INFO';
  }
}

export function formatWishCheckReport(report: WishCheckReport): string {
  const counts = report.summary;
  const verdict = counts.verdict === 'blocked' ? 'BLOCKED' : counts.verdict === 'ready-with-warnings' ? 'READY WITH WARNINGS' : 'READY';
  const lines = [
    `WishCheck [${report.category}] — "${report.title}" — rev ${report.revision} — ${verdict}`,
    `Unit ${report.unit}; solids ${report.scene.visible.solids} (${report.scene.solidTriangles} tris), visible NURBS ${report.scene.visible.surfaces}, visible SubD ${report.scene.visible.subdivisions}; hidden NURBS ${report.scene.hidden.surfaces}, hidden SubD ${report.scene.hidden.subdivisions}.`,
    report.scene.bounds
      ? `Bounds (visible geometry): ${report.scene.bounds.size.map((value) => rounded(value)).join(' × ')} ${report.unit}; longest edge ${report.scene.bounds.longestEdge} ${report.unit}.`
      : 'Bounds: no visible geometry.',
    ...(report.scene.assembly && (report.scene.assembly.groups.length > 0 || report.scene.assembly.instanceNodeCount > 0)
      ? [`Assembly: ${report.scene.assembly.groups.length} group(s), ${report.scene.assembly.meshNodeCount} mesh node(s), ${report.scene.assembly.instanceNodeCount} instance node(s), ${report.scene.assembly.sharedMeshes.length} shared mesh group(s).`]
      : []),
    `Solid-only formats ready: ${report.deliverables.solidOnlyReady ? 'yes' : 'no'}; expected: ${report.deliverables.expected.join('; ')}.`,
    `Finish: ${report.finish.stage}${report.finish.note ? ` — ${report.finish.note}` : ''}; render: ${describeEvidence(report.finish.render)}; multi-view: ${describeEvidence(report.finish.multiview)}; export: ${describeEvidence(report.finish.export)}${report.caseId ? `; case: ${report.caseId}` : ''}.`,
    `Checks (${counts.pass} pass, ${counts.warn} warn, ${counts.fail} fail, ${counts.info} info):`,
    ...report.checks.map((check) => `  [${statusLabel(check.status)}] ${check.id} — ${check.title}: ${check.detail}`),
    'Scope: document-level acceptance only. Inspect the 3/4 render and (when complex) a side/back view for likeness and finish; this check cannot judge image composition.',
  ];
  return lines.join('\n');
}

export function buildWishCheck(input: WishCheckInput): WishCheckReport {
  const { doc, snapshot, observation, category } = input;
  const spec = getWishCategorySpec(category);
  const tolerancePercent = input.tolerancePercent === undefined ? 10 : Number(input.tolerancePercent);
  if (!Number.isFinite(tolerancePercent) || tolerancePercent < 0 || tolerancePercent > 100) {
    throw new Error('tolerancePercent must be a finite number from 0 through 100');
  }
  if (input.expectedMaxDimension !== undefined && (!Number.isFinite(input.expectedMaxDimension) || input.expectedMaxDimension <= 0)) {
    throw new Error('expectedMaxDimension must be finite and > 0');
  }
  if (input.finishStage !== undefined && !isWishFinishStage(input.finishStage)) {
    throw new Error(`finishStage must be one of ${['unspecified', 'studio', 'external', 'mixed'].join(', ')}`);
  }
  const finishStage: WishFinishStage = input.finishStage ?? 'unspecified';
  const finishNote = input.finishNote?.trim() || undefined;
  const renderFile = finishFileEvidence(input.renderFile, doc.updatedAt);
  const multiviewFile = finishFileEvidence(input.multiviewFile, doc.updatedAt);
  const exportFile = finishFileEvidence(input.exportFile, doc.updatedAt);
  const solids: WishSolidRecord[] = snapshot.solids.map((part) => ({
    name: part.name,
    tris: part.tris,
    watertight: part.watertight,
    nonManifoldEdges: part.nonManifoldEdges,
    boundaryEdges: part.boundaryEdges,
    components: part.components,
    degenerateFaces: part.degenerateFaces,
    consistentWinding: part.consistentWinding,
  }));
  const surfaces: WishSurfaceRecord[] = snapshot.surfaces.map((part) => ({
    name: part.name,
    visible: part.visible,
    boundaryClosed: part.quality.boundaryClosed,
  }));
  const subdivisions: WishSubdivisionRecord[] = snapshot.subdivisions.map((part) => ({
    name: part.name,
    visible: part.visible,
    closed: part.cage.closed,
    displayTriangles: part.display.triangleCount,
    boundaryLoops: part.cage.boundaryLoops,
  }));
  const baseSolidNames = new Set(snapshot.solids.map((solid) => solid.name));
  const assembly = snapshot.assembly
    ? {
        groups: snapshot.assembly.groups.map((group) => ({
          path: group.path,
          meshNodeCount: group.meshNodeCount,
          ...(group.origin ? { origin: group.origin } : {}),
        })),
        meshNodeCount: snapshot.assembly.meshNodeCount,
        baseSolidNodeCount: snapshot.solids.filter((solid) => snapshot.assembly!.meshNodes.some((node) => node.name === solid.name)).length,
        instanceNodeCount: snapshot.assembly.sharedMeshes.reduce((sum, share) => sum + Math.max(0, share.nodes.length - share.nodes.filter((name) => baseSolidNames.has(name)).length), 0),
        sharedMeshes: snapshot.assembly.sharedMeshes.map((share) => ({ meshIndex: share.meshIndex, nodes: [...share.nodes] })),
      }
    : null;
  const visibleSurfaces = surfaces.filter((part) => part.visible);
  const visibleSubdivisions = subdivisions.filter((part) => part.visible);
  const visibleTotal = solids.length + visibleSurfaces.length + visibleSubdivisions.length;
  const surfaceOpenNames = visibleSurfaces.filter((part) => !part.boundaryClosed).map((part) => part.name);
  const subdivisionOpenNames = visibleSubdivisions.filter((part) => !part.closed).map((part) => part.name);
  const multiComponentSolids = solids.filter((part) => part.components > 1).map((part) => ({ name: part.name, components: part.components }));
  const degenerateSolids = solids.filter((part) => part.degenerateFaces > 0).map((part) => part.name);
  const bounds = visibleBounds(doc, snapshot);
  const solidTriangles = solids.reduce((sum, part) => sum + part.tris, 0);
  const booleanApproximate = observation?.boolean_approximate ?? null;
  const badWatertight = solids.filter((part) => !part.watertight || part.boundaryEdges > 0).map((part) => part.name);
  const badManifold = solids.filter((part) => part.nonManifoldEdges > 0).map((part) => part.name);
  const badWinding = solids.filter((part) => !part.consistentWinding).map((part) => part.name);
  const solidOnlyReady = solids.length > 0
    && visibleSurfaces.length === 0
    && visibleSubdivisions.length === 0
    && solids.every((part) => part.watertight && part.nonManifoldEdges === 0 && part.consistentWinding);
  const checks: WishCheckItem[] = [];
  const add = (id: string, title: string, status: WishCheckStatus, detail: string): void => {
    checks.push({ id, title, status, detail });
  };

  if (visibleTotal === 0) add('scene.non-empty', 'Visible geometry', 'fail', 'No visible NURBS, SubD or Sculta geometry.');
  else add('scene.non-empty', 'Visible geometry', 'pass', `${visibleTotal} visible object(s): ${solids.length} solid(s), ${visibleSurfaces.length} NURBS, ${visibleSubdivisions.length} SubD.`);

  if (input.runtimeError) add('sculta.runtime', 'Sculta runtime', 'fail', input.runtimeError);
  else if (doc.sculta.blocks.length > 0 || Object.keys(doc.sculta.assets).length > 0) add('sculta.runtime', 'Sculta runtime', 'pass', 'The Sculta layer replayed.');

  if (spec.requiresSolid) {
    if (solids.length === 0) add('category.requires-solid', 'Category solid contract', 'fail', `${spec.label} requires at least one Sculta solid; none is present.`);
    else add('category.requires-solid', 'Category solid contract', 'pass', `${spec.label} requires a solid; ${solids.length} present.`);
  } else {
    add('category.requires-solid', 'Category solid contract', 'info', `${spec.label} allows surface-based delivery.`);
  }
  if (spec.requiresSolidOnly) {
    if (visibleSurfaces.length + visibleSubdivisions.length > 0) {
      add('category.solid-only', 'Category solid-only contract', 'fail', `Visible freeform sources remain: ${[...visibleSurfaces.map((part) => part.name), ...visibleSubdivisions.map((part) => part.name)].join(', ')}. Hide or bake them.`);
    } else {
      add('category.solid-only', 'Category solid-only contract', 'pass', 'No visible NURBS/SubD sources.');
    }
  }

  if (solids.length > 0) {
    add('solids.watertight', 'Watertight solids', badWatertight.length === 0 ? 'pass' : 'fail', badWatertight.length === 0 ? `${solids.length}/${solids.length} solids watertight, 0 boundary edges.` : `Not watertight / boundary edges: ${badWatertight.slice(0, 8).join(', ')}${badWatertight.length > 8 ? '…' : ''}.`);
    add('solids.manifold', 'Manifold solids', badManifold.length === 0 ? 'pass' : 'fail', badManifold.length === 0 ? '0 non-manifold edges.' : `Non-manifold edges: ${badManifold.slice(0, 8).join(', ')}${badManifold.length > 8 ? '…' : ''}.`);
    add('solids.winding', 'Consistent winding', badWinding.length === 0 ? 'pass' : 'fail', badWinding.length === 0 ? `${solids.length}/${solids.length} solids consistently wound.` : `Inconsistent winding: ${badWinding.slice(0, 8).join(', ')}${badWinding.length > 8 ? '…' : ''}.`);
    add('solids.single-component', 'Solid component groups', multiComponentSolids.length === 0 ? 'pass' : 'info', multiComponentSolids.length === 0 ? `${solids.length}/${solids.length} solids have one connected component.` : `Parts with multiple connected components: ${multiComponentSolids.slice(0, 8).map((part) => `${part.name} (${part.components})`).join(', ')}${multiComponentSolids.length > 8 ? '…' : ''}. Grouped detail parts are legitimate; inspect the primary body separately.`);
    add('solids.degenerate', 'Degenerate faces', degenerateSolids.length === 0 ? 'pass' : 'warn', degenerateSolids.length === 0 ? '0 degenerate faces reported.' : `Degenerate faces: ${degenerateSolids.slice(0, 8).join(', ')}${degenerateSolids.length > 8 ? '…' : ''}.`);
  }

  if (visibleSurfaces.length > 0) {
    if (surfaceOpenNames.length > 0) add('nurbs.open', 'Visible open NURBS', 'warn', `Open NURBS surfaces are visible: ${surfaceOpenNames.slice(0, 8).join(', ')}${surfaceOpenNames.length > 8 ? '…' : ''}. They are GLB/3DM content; a bake needs a positive thickness.`);
    else add('nurbs.visible', 'Visible NURBS', 'info', `${visibleSurfaces.length} visible NURBS surface(s) are included in GLB/3DM; solid-only formats require baking or hiding.`);
  }
  if (visibleSubdivisions.length > 0) {
    if (subdivisionOpenNames.length > 0) add('subd.open', 'Visible open SubD', 'warn', `Open SubD cages are visible: ${subdivisionOpenNames.slice(0, 8).join(', ')}${subdivisionOpenNames.length > 8 ? '…' : ''}. They are GLB/3DM content; bake them for solid-only formats.`);
    else add('subd.visible', 'Visible SubD', 'info', `${visibleSubdivisions.length} visible SubD surface(s) are included in GLB/3DM; solid-only formats require baking or hiding.`);
  }
  if (booleanApproximate !== null) {
    add('sculta.boolean-approximate', 'Exact Boolean replay', booleanApproximate ? 'warn' : 'pass', booleanApproximate ? 'The Sculta layer accepted an approximate Boolean; visual and watertight checks may pass, but exact CSG is not guaranteed.' : 'No approximate Boolean was accepted in the current replay.');
  }
  if (snapshot.warnings.length > 0) add('scene.snapshot-warnings', 'Snapshot warnings', 'warn', snapshot.warnings.slice(0, 5).join(' | '));
  if (assembly && (assembly.groups.length > 0 || assembly.instanceNodeCount > 0)) {
    add('scene.assembly', 'Assembly structure', 'info', `${assembly.groups.length} group(s), ${assembly.meshNodeCount} visible mesh node(s), ${assembly.instanceNodeCount} instance node(s); ${assembly.sharedMeshes.length} shared mesh group(s). Grouping and instancing remain editable in Sculta code.`);
  }
  if (input.expectedUnit !== undefined) {
    add('unit.expected', 'Document unit', doc.unit === input.expectedUnit ? 'pass' : 'fail', doc.unit === input.expectedUnit ? `Document unit is ${doc.unit}.` : `Expected ${input.expectedUnit}, document is ${doc.unit}.`);
  }
  if (input.expectedMaxDimension !== undefined) {
    if (!bounds) add('dimensions.expected', 'Overall size', 'fail', `Expected a longest edge of ${input.expectedMaxDimension} ${doc.unit}, but there is no visible geometry.`);
    else {
      const allowed = input.expectedMaxDimension * (1 - tolerancePercent / 100);
      const high = input.expectedMaxDimension * (1 + tolerancePercent / 100);
      const within = bounds.longestEdge >= allowed && bounds.longestEdge <= high;
      add('dimensions.expected', 'Overall size', within ? 'pass' : 'warn', `Longest visible edge is ${bounds.longestEdge} ${doc.unit}; expected ${input.expectedMaxDimension} ± ${tolerancePercent}%.`);
    }
  }
  if (finishStage === 'unspecified') {
    add('finish.stage', 'Finish stage', 'info', 'Not declared. Pass finishStage=studio|external|mixed so the evidence records how the final images relate to the GLB.');
  } else if (finishStage === 'studio') {
    add('finish.stage', 'Finish stage', 'pass', 'Studio-native finish declared.');
  } else if (!finishNote) {
    add('finish.stage', 'Finish stage', 'warn', `${finishStage} finish declared without finishNote; record the external tool/effect and note that it is not in the GLB.`);
  } else {
    add('finish.stage', 'Finish stage', 'pass', `${finishStage} finish declared: ${finishNote} (this finish is not in the GLB unless the note says otherwise).`);
  }
  const fileCheck = (id: string, title: string, file: (WishFileEvidence & { fresh: boolean | null }) | undefined): void => {
    if (!file) return;
    if (file.exists === null) {
      add(id, title, 'info', `${file.path}: this host cannot verify file existence.`);
    } else if (!file.exists) {
      add(id, title, 'fail', `${file.path} does not exist.`);
    } else if (file.bytes === 0) {
      add(id, title, 'fail', `${file.path} exists but is empty.`);
    } else if (file.fresh === false) {
      add(id, title, 'warn', `${file.path} exists but is older than the current document revision; regenerate it before delivery.`);
    } else {
      add(id, title, 'pass', `${file.path} exists${file.bytes !== undefined ? ` (${file.bytes} bytes)` : ''}${file.fresh === true ? ' and is fresh' : '; freshness not verified'}.`);
    }
  };
  if (renderFile || multiviewFile || exportFile) {
    fileCheck('deliverables.render', 'Render deliverable', renderFile);
    fileCheck('deliverables.export', 'Export deliverable', exportFile);
    if (
      multiviewFile
      && ((renderFile && multiviewFile.path === renderFile.path) || (exportFile && multiviewFile.path === exportFile.path))
    ) {
      add('deliverables.multiview', 'Multi-view deliverable', 'fail', 'Multi-view path overlaps with the hero render or export path; supply a separate labeled review sheet (F/R/T/ISO quad or F/R/B/L turnaround).');
    } else {
      fileCheck('deliverables.multiview', 'Multi-view deliverable', multiviewFile);
    }
  } else {
    add('deliverables.evidence', 'Deliverable files', 'info', 'No renderPath/multiviewPath/exportPath supplied; file existence and freshness were not verified.');
  }
  if (multiviewFile?.reviewSheet) {
    const sheet = multiviewFile.reviewSheet;
    if (sheet.status === 'structured') {
      add(
        'deliverables.multiview-content',
        'Multi-view content',
        'pass',
        `Heuristic review-sheet check passed: ${sheet.width}×${sheet.height}; ${sheet.nonBlankPanels}/4 non-blank panels, ${sheet.labelLikePanels}/4 label-like marks. ${sheet.viewPlanStatus === 'verified' ? 'Embedded view plan verified.' : 'Camera views and label semantics still require manual review.'}`,
      );
    } else {
      add(
        'deliverables.multiview-content',
        'Multi-view content',
        'warn',
        `Heuristic review-sheet check: ${sheet.status === 'unreadable' ? 'file could not be decoded' : `${sheet.width}×${sheet.height}`} — ${sheet.reasons.join('; ') || 'no readable 2×2 review-sheet structure'}. Confirm that the expected four labeled camera views are present.`,
      );
    }
    if (sheet.viewPlanStatus === 'verified' && sheet.viewPlan) {
      const plan = sheet.viewPlan;
      const mismatches: string[] = [];
      if (plan.documentId !== doc.id) mismatches.push(`document id ${plan.documentId} does not match ${doc.id}`);
      if (plan.revision !== doc.revision) mismatches.push(`view plan revision ${plan.revision} does not match document revision ${doc.revision}`);
      if (plan.unit !== doc.unit) mismatches.push(`view plan unit ${plan.unit} does not match document unit ${doc.unit}`);
      if (!plan.labelsRendered) mismatches.push('the view plan records that labels were not rendered');
      if (mismatches.length > 0) {
        add(
          'deliverables.multiview-viewplan',
          'Multi-view view plan',
          'warn',
          `Machine-readable ${plan.kind} view plan found, but ${mismatches.join('; ')}. Re-render the review sheet from the current document revision.`,
        );
      } else {
        add(
          'deliverables.multiview-viewplan',
          'Multi-view view plan',
          'pass',
          `Verified ${plan.kind} view plan: ${plan.views.join('/')}; labels ${plan.labelsRendered ? `"${plan.labels.join('", "')}"` : 'not rendered'}; pixels bound to the plan digest; document ${plan.documentId} rev ${plan.revision}.`,
        );
      }
    } else if (sheet.viewPlanStatus === 'invalid') {
      add(
        'deliverables.multiview-viewplan',
        'Multi-view view plan',
        'warn',
        `Embedded view plan did not verify: ${sheet.viewPlanReasons.join('; ')}. The structural heuristic still applies, but view order, labels and pixel identity are not machine-verified.`,
      );
    } else {
      add(
        'deliverables.multiview-viewplan',
        'Multi-view view plan',
        'info',
        'No embedded Tim 3D review-sheet view plan was found; only the structural heuristic ran. Re-rendering this sheet with Studio embeds the ordered views, labels and a pixel-bound digest.',
      );
    }
    if (sheet.modelMatch) {
      if (sheet.modelMatch.status === 'matched') {
        add(
          'deliverables.multiview-render',
          'Multi-view model match',
          'pass',
          'The supplied review-sheet pixels match a fresh Studio re-render of the current document revision.',
        );
      } else if (sheet.modelMatch.status === 'mismatched') {
        add(
          'deliverables.multiview-render',
          'Multi-view model match',
          'warn',
          'The supplied review-sheet pixels do not match a fresh Studio re-render of the current document revision. The view plan may be self-consistent, but the image is stale, externally composed, or uses unrecorded render options; regenerate or confirm it.',
        );
      } else {
        add(
          'deliverables.multiview-render',
          'Multi-view model match',
          'info',
          `Model re-render comparison was skipped: ${sheet.modelMatch.reasons.join('; ') || 'not available'}.`,
        );
      }
    }
  } else if (multiviewFile?.exists === true) {
    add(
      'deliverables.multiview-content',
      'Multi-view content',
      'info',
      'Review-sheet content was not inspected (the host cannot read the file or it exceeds the inspection limit).',
    );
  }

  const summary = {
    ok: checks.every((check) => check.status !== 'fail'),
    verdict: checks.some((check) => check.status === 'fail')
      ? 'blocked' as const
      : checks.some((check) => check.status === 'warn')
        ? 'ready-with-warnings' as const
        : 'ready' as const,
    pass: checks.filter((check) => check.status === 'pass').length,
    warn: checks.filter((check) => check.status === 'warn').length,
    fail: checks.filter((check) => check.status === 'fail').length,
    info: checks.filter((check) => check.status === 'info').length,
  };

  return {
    schema: 'tim3d.wishcheck/1',
    category: spec.id,
    categoryLabel: spec.label,
    generatedAt: input.now ?? nowIso(),
    sessionId: doc.sessionId,
    documentId: doc.id,
    title: doc.title,
    revision: doc.revision,
    unit: doc.unit,
    ...(input.caseId !== undefined ? { caseId: input.caseId } : {}),
    ...(input.prompt !== undefined ? { prompt: input.prompt } : {}),
    ...(input.expectedUnit !== undefined ? { expectedUnit: input.expectedUnit } : {}),
    ...(input.expectedMaxDimension !== undefined ? { expectedMaxDimension: input.expectedMaxDimension } : {}),
    ...(input.tolerancePercent !== undefined ? { tolerancePercent: input.tolerancePercent } : {}),
    ...(input.runtimeError !== undefined ? { runtimeError: input.runtimeError } : {}),
    categoryContract: {
      requiresSolid: spec.requiresSolid,
      requiresSolidOnly: spec.requiresSolidOnly,
      expectedDeliverables: [...spec.deliverables],
      acceptance: [...spec.acceptance],
    },
    scene: {
      visible: {
        solids: solids.length,
        surfaces: visibleSurfaces.length,
        subdivisions: visibleSubdivisions.length,
        total: visibleTotal,
      },
      hidden: {
        surfaces: surfaces.length - visibleSurfaces.length,
        subdivisions: subdivisions.length - visibleSubdivisions.length,
      },
      assembly,
      solidTriangles,
      surfaceOpenNames,
      subdivisionOpenNames,
      multiComponentSolids,
      degenerateSolids,
      booleanApproximate,
      bounds,
      snapshotWarnings: [...snapshot.warnings],
    },
    solids,
    surfaces,
    subdivisions,
    checks,
    summary,
    deliverables: {
      expected: [...spec.deliverables],
      solidOnlyReady,
    },
    finish: {
      stage: finishStage,
      ...(finishNote !== undefined ? { note: finishNote } : {}),
      ...(renderFile !== undefined ? { render: renderFile } : {}),
      ...(multiviewFile !== undefined ? { multiview: multiviewFile } : {}),
      ...(exportFile !== undefined ? { export: exportFile } : {}),
    },
  };
}
