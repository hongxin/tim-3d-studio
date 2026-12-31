/**
 * Agent-facing Tim 3D tools. They delegate every mutation to StudioService, the
 * same service the browser Studio talks to, so an agent edit and a human edit
 * are the same operation with the same undo semantics.
 */

import { defineTool } from '@deepseek-ai/dsh-tools';
import type { StudioService } from '../service/studio-service.js';
import { findSubdByName, findSurfaceByName, VALID_UNITS } from '../core/document.js';
import { knotSummary } from '../core/nurbs/basis.js';
import { surfaceQuality } from '../core/nurbs/surface.js';
import { formatNurbsCraftReport } from '../core/nurbs/craft.js';
import type { SubdivisionView, SurfaceView } from '../shared/contract.js';
import type { DdgSessionReport } from '../core/ddg/session.js';
import { fmtNum, truncate } from './format.js';
import { publicErrorMessage } from '../core/errors.js';
import { WISH_CATEGORY_IDS, WISH_FINISH_STAGES } from '../core/wish/categories.js';
import type { ExportOptions } from '../core/export/exporters.js';

interface ToolExecLike {
  agent?: { id?: string };
}

function sessionOf(exec: ToolExecLike | undefined): string {
  return String(exec?.agent?.id ?? 'default');
}

function errorText(error: unknown): string {
  return `ERROR: ${truncate(publicErrorMessage(error), 2400)}`;
}

const textOutput = {
  schema: { type: 'string' as const },
  render: (_args: unknown, value: string) => [{ type: 'text' as const, text: value }],
};

function surfaceQualityText(view: SurfaceView): string {
  const q = view.quality;
  const cont = (c: { min: number; internal: unknown[] }): string => `C${c.min}${c.internal.length ? '* ' : ''}`;
  return [
    `${view.name} [${view.generator}${view.visible ? '' : ', hidden'}]: deg U/V ${q.degree.u}/${q.degree.v}, net ${q.controlNet.u}×${q.controlNet.v}, area ${fmtNum(q.area, 2)}, K [${fmtNum(q.gaussian.min, 5)}, ${fmtNum(q.gaussian.max, 5)}], H [${fmtNum(q.meanCurvature.min, 5)}, ${fmtNum(q.meanCurvature.max, 5)}], continuity U/V ${cont(q.continuityU)}/${cont(q.continuityV)}, span-closed U/V ${q.closedU}/${q.closedV}, degenerate ${q.degenerateSamples}`,
  ].join('');
}

/** Compact single-surface report used by tim3d_nurbs inspect. */
function surfaceReport(service: StudioService, sessionId: string, name: string): string {
  const session = service.getSession(sessionId);
  const part = findSurfaceByName(session.doc, name);
  if (!part) {
    const names = session.doc.surfaces.map((s) => s.name).join(', ') || '(none)';
    return `ERROR: no NURBS surface "${name}". Available: ${names}`;
  }
  const q = surfaceQuality(part.surface);
  const s = part.surface;
  const weights = s.weights.flat();
  const ku = knotSummary(s.knotsU);
  const kv = knotSummary(s.knotsV);
  const lines = [
    `Surface "${part.name}" (${part.generator}, ${part.visible ? 'visible' : 'hidden'})`,
    `- degree U/V: ${q.degree.u}/${q.degree.v}; control net: ${q.controlNet.u}×${q.controlNet.v} (i∈[0,${q.controlNet.u - 1}], j∈[0,${q.controlNet.v - 1}])`,
    `- weight range: ${fmtNum(Math.min(...weights), 4)}..${fmtNum(Math.max(...weights), 4)}; rational=${weights.some((w) => Math.abs(w - 1) > 1e-12)}`,
    `- knots U: ${ku.map((k) => `${fmtNum(k.value, 3)}×${k.multiplicity}`).join(' ')}`,
    `- knots V: ${kv.map((k) => `${fmtNum(k.value, 3)}×${k.multiplicity}`).join(' ')}`,
    `- area: ${fmtNum(q.area, 3)}; bbox: [${q.bboxMin.map((x) => fmtNum(x, 2)).join(', ')}]..[${q.bboxMax.map((x) => fmtNum(x, 2)).join(', ')}] (unit ${session.doc.unit})`,
    `- Gaussian K range: [${fmtNum(q.gaussian.min, 6)}, ${fmtNum(q.gaussian.max, 6)}]; |K|max ${fmtNum(q.gaussian.maxAbs, 6)}; mean H range: [${fmtNum(q.meanCurvature.min, 6)}, ${fmtNum(q.meanCurvature.max, 6)}]`,
    `- principal curvature range: [${fmtNum(q.principalCurvature.min, 6)}, ${fmtNum(q.principalCurvature.max, 6)}]; |k|max ${fmtNum(q.principalCurvature.maxAbs, 6)}; minimum radius ${q.principalCurvature.minRadius === null ? '∞ (planar samples)' : `${fmtNum(q.principalCurvature.minRadius, 4)} ${session.doc.unit} at [${q.principalCurvature.minRadiusPoint!.map((x) => fmtNum(x, 2)).join(', ')}]`}`,
    `- transverse crown (world Z): max center drop ${fmtNum(q.transverseCrown.maxCenterDrop, 3)} ${session.doc.unit}${q.transverseCrown.maxCenterDropAt ? ` at [${q.transverseCrown.maxCenterDropAt.map((x) => fmtNum(x, 2)).join(', ')}] (U ${fmtNum(q.transverseCrown.maxCenterDropU ?? 0, 4)})` : ''}; positive = V midpoint lower than both sides`,
    `- continuity: U min C${q.continuityU.min}, V min C${q.continuityV.min}; seam-closed U/V: ${q.closedU}/${q.closedV}; boundary-free: ${q.boundaryClosed}; degenerate samples: ${q.degenerateSamples}`,
    `- material: color ${part.material.color}, metallic ${part.material.metallic}, roughness ${part.material.roughness}, opacity ${part.material.opacity}`,
  ];
  return lines.join('\n');
}

function listSurfaces(service: StudioService, sessionId: string): string {
  const session = service.getSession(sessionId);
  if (session.doc.surfaces.length === 0) return 'NURBS surfaces: none';
  const lines = ['NURBS surfaces:'];
  for (const part of session.doc.surfaces) {
    const q = surfaceQuality(part.surface);
    lines.push(`- ${part.name} [${part.generator}${part.visible ? '' : ', hidden'}]: deg ${part.surface.degreeU}/${part.surface.degreeV}, net ${part.surface.controlPoints.length}×${part.surface.controlPoints[0]!.length}, area ${fmtNum(q.area, 2)}, K [${fmtNum(q.gaussian.min, 4)}, ${fmtNum(q.gaussian.max, 4)}], closed U/V ${q.closedU}/${q.closedV}`);
  }
  return lines.join('\n');
}

function sceneSummarySafe(service: StudioService, sessionId: string): string {
  try {
    return service.sceneSummary(service.getSession(sessionId));
  } catch {
    return '';
  }
}


function nullableNum(value: number | null, digits = 4): string {
  if (value === null) return 'n/a';
  return Math.abs(value) < 0.5 * 10 ** -digits ? '0' : fmtNum(value, digits);
}

function ddgReportText(report: DdgSessionReport): string {
  const lines: string[] = [];
  lines.push(`Mesh / DDG analysis (read-only) — "${report.title}", rev ${report.revision}, unit ${report.unit}`);
  lines.push('Derived triangle meshes only; the document, history and source geometry are unchanged.');
  if (report.parts.length === 0) lines.push('No NURBS surfaces, SubD surfaces or Sculta solids matched the request.');
  const groups = [
    { kind: 'nurbs' as const, heading: 'NURBS tessellations' },
    { kind: 'subdivision' as const, heading: 'Subdivision derived meshes' },
    { kind: 'sculta' as const, heading: 'Sculta solids' },
  ];
  for (const group of groups) {
    const items = report.parts.filter((part) => part.source.kind === group.kind);
    if (items.length === 0) continue;
    lines.push(`${group.heading} (${items.length}):`);
    for (const part of items) {
      const t = part.topology;
      const genus = t.genus === null ? 'n/a' : String(t.genus);
      lines.push(
        `- ${part.label}: V=${t.vertexCount} E=${t.edgeCount} F=${t.faceCount}; components=${t.components}; χ=${t.eulerCharacteristic}; genus=${genus}; closed=${t.closed}; manifold=${t.manifold}`,
      );
      lines.push(
        `  boundaryEdges=${t.boundaryEdges}; nonManifoldEdges=${t.nonManifoldEdges}; nonManifoldVertices=${t.nonManifoldVertices}; inconsistentWinding=${t.inconsistentWindingEdges}; degenerateFaces=${t.degenerateFaces}`,
      );
      lines.push(
        `  area=${fmtNum(part.area, 3)} ${report.unit}²; zeroAreaFaces=${part.zeroAreaFaces}; sliverFaces=${part.sliverFaces}; triangle quality min/mean=${fmtNum(part.triangleQuality.min, 3)}/${fmtNum(part.triangleQuality.mean, 3)}; minAngle=${fmtNum(part.triangleQuality.minAngleDeg, 1)}°`,
      );
      lines.push(
        `  Gaussian K interior mean=${nullableNum(part.curvature.gaussian.mean, 5)} max|K|=${nullableNum(part.curvature.gaussian.maxAbs, 5)}; mean H interior mean=${nullableNum(part.curvature.meanCurvature.mean, 5)} max|H|=${nullableNum(part.curvature.meanCurvature.maxAbs, 5)}; Gauss-Bonnet residual=${nullableNum(part.curvature.gaussBonnetResidual, 3)}`,
      );
      lines.push(
        `  cotan Laplacian rows=${part.laplacian.rows}; rowSumMax=${fmtNum(part.laplacian.rowSumMaxAbs, 6)}; constantResidual=${fmtNum(part.laplacian.constantResidualMaxAbs, 6)}; negativeCotan=${fmtNum(part.laplacian.negativeCotanFraction * 100, 2)}%`,
      );
    }
  }
  if (report.parts.length > 0) {
    if (report.seam.parts.length === 0) {
      lines.push('Boundary seam report: no open-boundary parts (closed shells use the Sculta contact lint below).');
    } else {
      lines.push(`Boundary seam report (boundary-to-boundary; tolerance ${fmtNum(report.seam.tolerance, 4)} ${report.unit}, ${report.seam.toleranceSource}):`);
      lines.push(`- open-boundary parts: ${report.seam.parts.map((part) => `${part.label} [${part.sourceKind}; ${part.boundaryEdges} edges, ${part.boundaryVertices} vertices, length ${fmtNum(part.boundaryLength, 2)}]`).join('; ')}`);
      const candidatePairs = report.seam.pairs.filter((pair) => pair.withinTolerance);
      const shownPairs = candidatePairs.length > 0 ? candidatePairs.slice(0, 12) : report.seam.pairs.slice(0, 3);
      if (report.seam.pairs.length === 0) {
        lines.push('- no pair of open-boundary parts.');
      } else {
        if (candidatePairs.length === 0) lines.push(`- no boundary pair within tolerance; showing ${shownPairs.length} closest over-tolerance pair(s).`);
        for (const pair of shownPairs) {
          lines.push(
            `- ${pair.withinTolerance ? 'gap<=tol' : 'closest'} ${pair.a} (${pair.sourceKindA}) <-> ${pair.b} (${pair.sourceKindB}): gap=${fmtNum(pair.minDistance, 4)} ${report.unit}; unoriented normal angle=${pair.normalAngleDeg === null ? 'n/a' : `${fmtNum(pair.normalAngleDeg, 2)}°`}; boundary coverage A/B=${fmtNum(pair.nearFractionA * 100, 1)}%/${fmtNum(pair.nearFractionB * 100, 1)}%; closestA=[${pair.closestA.map((v) => fmtNum(v, 2)).join(', ')}], closestB=[${pair.closestB.map((v) => fmtNum(v, 2)).join(', ')}]`,
          );
        }
        if (candidatePairs.length > 12) lines.push(`- … ${candidatePairs.length - 12} more gap<=tol pair(s).`);
      }
    }
  }
  if (report.parts.length > 0 && report.boundaryToSurface.pairs.length > 0) {
    const b2s = report.boundaryToSurface;
    const b2sCandidates = b2s.pairs.filter((pair) => pair.withinTolerance);
    const b2sShown = b2sCandidates.length > 0 ? b2sCandidates.slice(0, 12) : b2s.pairs.slice(0, 3);
    lines.push(`Boundary-to-surface report (unique boundary vertices + edge midpoints; tolerance ${fmtNum(b2s.tolerance, 4)} ${report.unit}, ${b2s.toleranceSource}):`);
    if (b2sCandidates.length === 0) lines.push('- no boundary sample within tolerance of another part; showing the closest over-tolerance candidates.');
    for (const pair of b2sShown) {
      const side = pair.targetClosed
        ? `; side test inside/outside/ambiguous=${pair.insideTargetSamples}/${pair.outsideTargetSamples}/${pair.ambiguousTargetSamples} of ${pair.boundarySamples}`
        : '; side test unavailable (target is not closed)';
      lines.push(
        `- ${pair.withinTolerance ? 'near' : 'closest'} boundary ${pair.boundary} (${pair.sourceKindBoundary}) -> surface ${pair.target} (${pair.sourceKindTarget}): distance=${fmtNum(pair.minDistance, 4)} ${report.unit}; near samples=${fmtNum(pair.nearFraction * 100, 1)}% of ${pair.boundarySamples}; normal angle=${pair.normalAngleDeg === null ? 'n/a' : `${fmtNum(pair.normalAngleDeg, 2)}°`}${side}; boundary point=[${pair.closestBoundary.map((v) => fmtNum(v, 2)).join(', ')}], surface point=[${pair.closestSurface.map((v) => fmtNum(v, 2)).join(', ')}]`,
      );
    }
    if (b2sCandidates.length > 12) lines.push(`- … ${b2sCandidates.length - 12} more near boundary->surface pair(s).`);
  }
  if (report.containment) {
    const containment = report.containment;
    lines.push(`Solid containment sampling (closed, manifold, winding-consistent parts; ${containment.vertexSampleLimit} vertex samples per source; ${containment.eligibleParts} eligible parts):`);
    if (containment.pairs.length === 0) lines.push('- no closed part pair with a source vertex inside the other part.');
    for (const pair of containment.pairs.slice(0, 12)) {
      lines.push(
        `- ${pair.a} -> ${pair.b}: inside/outside/ambiguous=${pair.aInsideB.insideTarget}/${pair.aInsideB.outsideTarget}/${pair.aInsideB.ambiguousTarget} of ${pair.aInsideB.samples}; ${pair.b} -> ${pair.a}: inside/outside/ambiguous=${pair.bInsideA.insideTarget}/${pair.bInsideA.outsideTarget}/${pair.bInsideA.ambiguousTarget} of ${pair.bInsideA.samples}`,
      );
    }
    if (containment.pairs.length > 12) lines.push(`- … ${containment.pairs.length - 12} more containment pair(s).`);
  }
  if (report.lint) {
    lines.push(`Sculta contact lint (${report.lint.clean ? 'clean' : 'findings'}): ${report.lint.text.replace(/\n/g, ' | ')}`);
    for (const finding of report.lint.findings.slice(0, 8)) lines.push(`- lint ${finding.severity} ${finding.code} ${finding.part}: ${finding.message}`);
    for (const contact of report.lint.contacts.slice(0, 20)) {
      lines.push(`- contact ${contact.a}<->${contact.b}: ${contact.kind}, min_distance=${fmtNum(contact.minDistance, 4)}`);
    }
  }
  if (report.errors.length > 0) {
    lines.push('Errors:');
    for (const error of report.errors.slice(0, 12)) lines.push(`- ${error.source}/${error.name} [${error.stage}]: ${error.message}`);
  }
  if (report.warnings.length > 0) {
    lines.push('Warnings:');
    for (const warning of report.warnings.slice(0, 12)) lines.push(`- ${warning}`);
  }
  lines.push('Notes: NURBS results use a welded tessellation; Sculta results use per-part model-space STL (Float32). Discrete K/H summaries exclude boundary vertices and are not exact CAD curvature; use tim3d_nurbs(action="inspect") for exact NURBS curvature. Boundary-to-boundary seams compare open boundary polylines; boundary-to-surface compares unique boundary vertices + edge midpoints to other part triangles. For closed, consistently oriented targets, the boundary-to-surface report classifies each boundary sample by generalized winding number (inside/outside/ambiguous) as an inward/outward side test. Both are tessellation-dependent; normal angles compare unoriented normals. They do not create a trim/intended-adjacency graph.');
  return lines.join('\n');
}


function subdReportText(name: string, view: SubdivisionView, detailed = false){
  const lines = [
    `Subdivision "${name}" [${view.scheme}, level ${view.displayLevel}, ${view.visible ? 'visible' : 'hidden'}]`,
    `- topology: ${view.topology.triangleFaceCount} tri / ${view.topology.quadFaceCount} quad / ${view.topology.ngonFaceCount} n-gon; ${view.topology.irregularInteriorVertexCount}/${view.topology.interiorVertexCount} irregular interior vertex/vertices; boundary vertices ${view.topology.boundaryVertexCount}`,
    ...view.topology.notes.map((note) => `- topology note: ${note}`),
    `- cage: ${view.cage.vertexCount} vertices, ${view.cage.edgeCount} edges, ${view.cage.faceCount} faces; ${view.cage.components} component(s); ${view.cage.boundaryLoops} boundary loop(s); ${view.cage.boundaryEdges} boundary edges; χ=${view.cage.eulerCharacteristic}; genus=${view.cage.genus === null ? 'n/a' : view.cage.genus}; closed=${view.cage.closed}`,
    `- tags: ${view.cage.creaseEdgeCount} infinitely sharp crease edge(s), ${view.cage.semiSharpEdgeCount} semi-sharp edge(s), ${view.cage.cornerCount} fixed corner(s)`,
    `- derived display: ${view.display.vertexCount} vertices, ${view.display.triangleCount} triangles (level ${view.displayLevel})`,
    `- material: color ${view.material.color}, metallic ${fmtNum(view.material.metallic, 3)}, roughness ${fmtNum(view.material.roughness, 3)}, opacity ${fmtNum(view.material.opacity, 3)}; generator ${view.generator}`,
  ];
  if (detailed) lines.push(`- created ${view.createdAt}; updated ${view.updatedAt}; use tim3d_subd(action="edit", name="${name}", ops=[...]) to edit cage points or display level.`);
  return lines.join('\n');
}

export function registerTim3dTools(ctx: any, service: StudioService): void {
  ctx.tools.register(defineTool({
    name: 'tim3d_solid',
    description: [
      'Run a transactional Sculta-Pipe program in the live 3D Studio document. Use this for watertight polyhedral/CSG solids: mechanical parts, gears, enclosures, booleans, shells, threads, and print/STEP solids. Sculta also supports group(), inst() shared-mesh copies, array/pattern_linear/pattern_radial repetition, move/rot/scale placement and deterministic scatter; load tim3d_studio reference topic="assembly" for the current wiring. Every call adds one persistent block and is one undo step; named parts and scalar variables persist for later calls.',
      'Coordinates are in the document unit (usually mm) and Z-up. Do not add units(...) unless it matches the document. Use semantic selectors (vertical, top, top_rim, bottom_rim) instead of indices. Verify WT=ok NM=0 in the returned facts.',
      'Before the first solid, you may call tim3d_studio(action="reference", topic="sculta") for the concise official language reference. Use tim3d_nurbs for smooth freeform surfaces, and bake those into Sculta solids when they need booleans or printing.',
    ].join(' '),
    parameters: {
      code: {
        type: 'string',
        required: true,
        description: 'Sculta-Pipe source. Example: base = box(100,60,8,z0=0) | bevel(vertical,3,segs=2) | mat("steel", color=(0.55,0.68,0.85), metallic=0.9, roughness=0.25).',
      },
      strict: { type: 'boolean', description: 'Reject any non-watertight/non-manifold result and roll back (default true).' },
      label: { type: 'string', description: 'Short operation label shown in the Studio history.' },
    },
    output: textOutput,
    async execute(args: { code: string; strict?: boolean; label?: string }, exec: ToolExecLike) {
      try {
        const result = await service.addSolidBlock(sessionOf(exec), {
          code: args.code,
          ...(args.strict !== undefined ? { strict: args.strict } : {}),
          ...(args.label !== undefined ? { label: args.label } : {}),
          actor: 'agent',
        });
        return truncate(result.text, 6000);
      } catch (error) {
        return errorText(error);
      }
    },
  }));

  ctx.tools.register(defineTool({
    name: 'tim3d_nurbs',
    description: [
      'Create, edit, inspect, delete, analyze or bake exact rational B-spline (NURBS) surfaces in the live 3D Studio document. Works with real control nets (points, weights, knot insertion), not mesh approximations.',
      'Kinds: grid = interpolating B-spline surface through a 2D row grid of 3D points (degree 3 where the grid allows); loft = skinned sections; sweep = 2D profile along a 3D rail; revolve = [r,z] profile around +Z (exact rational circles). Use action="edit" with several ops for atomic point/weight/knot/material changes, including whole-surface affine transforms via op="transform" (translate/rotateDeg/scale about a pivot). Use action="bake" to convert a sheet into a watertight Sculta solid (keeps the NURBS source hidden by default). With thickness omitted, bake automatically retries smaller thicknesses when solidify self-intersects; explicit thickness can opt in with autoThickness=true.',
      'All coordinates use the document unit and Z-up. Call action="inspect" to get indices and quality before editing. For a detailed recipe call tim3d_studio(action="reference", topic="nurbs").',
      'Action analyze runs read-only Craft Graph diagnostics: exact parameter-domain/rational-weight facts, plus analytic boundary seam relations with symmetric G0 distances, oriented and tangent-plane G1 angles, and G2 directional normal-curvature mismatch when G0/G1 are within threshold. It uses exact NURBS evaluation, not a mesh; it does not modify geometry or history. Nearest boundary relations are reported even outside tolerance (wide untrimmed gaps remain visible).',
      'Geometry edits are preflighted against active design intents; a violating candidate is rejected before commit. Inspect or explicitly revise the intent ledger with tim3d_intent before retrying an intentional trade.',
    ].join(' '),
    parameters: {
      action: { type: 'string', enum: ['create', 'edit', 'delete', 'inspect', 'bake', 'analyze'], required: true, description: 'Operation to perform.' },
      name: { type: 'string', description: 'Surface name. Required for create/edit/delete/bake; optional for inspect; analyze always covers the whole document.' },
      seamTolerance: { type: 'number', description: 'For analyze: G0 seam tolerance in document units; default 0.1% of the combined NURBS bbox diagonal.' },
      g1ToleranceDeg: { type: 'number', description: 'For analyze: maximum unoriented tangent-plane angle treated as G1 (degrees, default 1).' },
      samples: { type: 'integer', description: 'For analyze: boundary samples used for seam metrics (3–257, default 65).' },
      kind: { type: 'string', enum: ['grid', 'loft', 'sweep', 'revolve'], description: 'Constructor for create.' },
      grid: { type: 'array', items: { type: 'array' }, description: 'For kind=grid: rows of [x,y,z] points, at least 2×2.' },
      sections: { type: 'array', items: { type: 'array' }, description: 'For kind=loft: array of 3D section curves (each a list of [x,y,z]).' },
      profile: { type: 'array', items: { type: 'array' }, description: 'For sweep: [x,y] profile points; for revolve: [r,z] profile points.' },
      path: { type: 'array', items: { type: 'array' }, description: 'For kind=sweep: 3D rail points [x,y,z].' },
      angleDeg: { type: 'number', description: 'Revolve angle in degrees (default 360, |angle| <= 360).' },
      closedSections: { type: 'boolean', description: 'Loft: append the first point to close every section loop.' },
      closedProfile: { type: 'boolean', description: 'Sweep: close the profile (default true).' },
      vSamples: { type: 'integer', description: 'Profile samples/resampling resolution (4..64).' },
      pathSamples: { type: 'integer', description: 'Sweep rail stations (2..48).' },
      color: { type: 'string', description: 'Create material color, #RRGGBB.' },
      metallic: { type: 'number', description: 'Create material metallic factor 0..1.' },
      roughness: { type: 'number', description: 'Create material roughness factor 0..1.' },
      opacity: { type: 'number', description: 'Create material opacity 0.02..1.' },
      ops: {
        type: 'array',
        description: 'For action=edit: atomic list of operations.',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            op: { type: 'string', enum: ['set_point', 'set_weight', 'insert_knot', 'set_material', 'set_visible', 'transform'], required: true },
            i: { type: 'integer', description: 'Control row index (U) for set_point/set_weight.' },
            j: { type: 'integer', description: 'Control column index (V) for set_point/set_weight.' },
            point: { type: 'array', items: { type: 'number' }, description: 'New world [x,y,z] for set_point.' },
            translate: { type: 'array', items: { type: 'number' }, description: 'For op=transform: [x,y,z] translation applied after scale/rotation.' },
            rotateDeg: { type: 'array', items: { type: 'number' }, description: 'For op=transform: [rx,ry,rz] degrees around the pivot, right-handed, X then Y then Z.' },
            scale: { type: 'array', items: { type: 'number' }, description: 'For op=transform: positive [sx,sy,sz] scale factors around the pivot.' },
            pivot: { type: 'array', items: { type: 'number' }, description: 'For op=transform: optional [x,y,z] pivot; default is the current control-net bounding-box center.' },
            weight: { type: 'number', description: 'Positive rational weight for set_weight.' },
            direction: { type: 'string', enum: ['u', 'v'], description: 'Knot direction for insert_knot.' },
            value: { type: 'number', description: 'Knot parameter inside the domain for insert_knot.' },
            times: { type: 'integer', description: 'Insertion count for insert_knot.' },
            color: { type: 'string', description: 'Material color #RRGGBB.' },
            metallic: { type: 'number' },
            roughness: { type: 'number' },
            opacity: { type: 'number' },
            visible: { type: 'boolean' },
          },
        },
      },
      thickness: { type: 'number', description: 'For action=bake: solidify thickness in document units (open sheets only).' },
      solidName: { type: 'string', description: 'For action=bake: name of the resulting Sculta part (default <name>_solid).' },
      hideSource: { type: 'boolean', description: 'For action=bake: hide the NURBS source (default true).' },
      autoThickness: { type: 'boolean', description: 'For action=bake: retry an explicit thickness as smaller values until the bridge succeeds; omitted thickness already searches a small fallback ladder.' },
    },
    output: textOutput,
    async execute(args: any, exec: ToolExecLike) {
      const sessionId = sessionOf(exec);
      try {
        switch (args.action) {
          case 'create': {
            if (!args.name) return 'ERROR: name is required for create';
            if (!args.kind) return 'ERROR: kind is required for create';
            const result = await service.createFreeform(sessionId, {
              name: args.name,
              kind: args.kind,
              ...(args.grid !== undefined ? { grid: args.grid } : {}),
              ...(args.sections !== undefined ? { sections: args.sections } : {}),
              ...(args.profile !== undefined ? { profile: args.profile } : {}),
              ...(args.path !== undefined ? { path: args.path } : {}),
              ...(args.angleDeg !== undefined ? { angleDeg: args.angleDeg } : {}),
              ...(args.closedSections !== undefined ? { closedSections: args.closedSections } : {}),
              ...(args.closedProfile !== undefined ? { closedProfile: args.closedProfile } : {}),
              ...(args.vSamples !== undefined ? { vSamples: args.vSamples } : {}),
              ...(args.pathSamples !== undefined ? { pathSamples: args.pathSamples } : {}),
              ...(args.color !== undefined ? { color: args.color } : {}),
              ...(args.metallic !== undefined ? { metallic: args.metallic } : {}),
              ...(args.roughness !== undefined ? { roughness: args.roughness } : {}),
              ...(args.opacity !== undefined ? { opacity: args.opacity } : {}),
            }, 'agent');
            return truncate([
              result.summary,
              `Control indices: i∈[0,${result.part.surface.controlPoints.length - 1}], j∈[0,${result.part.surface.controlPoints[0]!.length - 1}]. Use tim3d_nurbs(action="inspect", name="${result.part.name}") for full data.`,
              sceneSummarySafe(service, sessionId),
            ].join('\n'), 5500);
          }
          case 'edit': {
            if (!args.name) return 'ERROR: name is required for edit';
            if (!Array.isArray(args.ops)) return 'ERROR: ops[] is required for edit';
            const result = await service.editFreeform(sessionId, { name: args.name, ops: args.ops, actor: 'agent' });
            return truncate(`${result.summary}\n${sceneSummarySafe(service, sessionId)}`, 5500);
          }
          case 'delete': {
            if (!args.name) return 'ERROR: name is required for delete';
            const result = await service.deleteFreeform(sessionId, args.name, 'agent');
            return `${result.summary}\n${sceneSummarySafe(service, sessionId)}`;
          }
          case 'inspect': {
            if (args.name) return truncate(surfaceReport(service, sessionId, args.name), 5000);
            return truncate(listSurfaces(service, sessionId), 5000);
          }
          case 'analyze': {
            if (args.name) return 'ERROR: analyze covers the whole document; omit name (single-surface focus is not supported)';
            const report = await service.analyzeNurbsCraft(sessionId, {
              ...(args.seamTolerance !== undefined ? { tolerance: Number(args.seamTolerance) } : {}),
              ...(args.g1ToleranceDeg !== undefined ? { g1ToleranceDeg: Number(args.g1ToleranceDeg) } : {}),
              ...(args.samples !== undefined ? { boundarySamples: Number(args.samples) } : {}),
            });
            return truncate(formatNurbsCraftReport(report), 8000);
          }
          case 'bake': {
            if (!args.name) return 'ERROR: name is required for bake';
            const session = service.getSession(sessionId);
            const part = findSurfaceByName(session.doc, args.name);
            if (!part) return `ERROR: no NURBS surface "${args.name}"`;
            const result = await service.bakeSurface(
              sessionId,
              part.id,
              args.thickness,
              args.solidName,
              args.hideSource !== false,
              'agent',
              args.autoThickness === true,
            );
            return truncate(`${result.summary}\n${sceneSummarySafe(service, sessionId)}`, 5500);
          }
          default:
            return `ERROR: unsupported action "${String(args.action)}"`;
        }
      } catch (error) {
        return errorText(error);
      }
    },
  }));

  ctx.tools.register(defineTool({
    name: 'tim3d_intent',
    description: [
      'Maintain the versioned design-intent ledger for the live Tim 3D Studio document. A named feature binds a semantic surface iso-line to a stable id; an intent binds a typed requirement to an exact probe. This is the durable memory of the user\'s design decisions and the recorded approval history, not a comment or a render.',
      'This first slice supports surface iso-line features (U-line at fixed V, or V-line at fixed U, normalized parameters) and two exact probes: surface-min-radius and feature-profile. Profile metrics: min, max, start, end, rise, localMaxima, localMinima, centerDrop. Requirements have atMost and/or atLeast.',
      'Active intents are enforced before a geometry candidate can commit. If a geometry change would violate an active intent, the candidate is rejected before the live document or history changes — including when the boundary was recorded in an earlier turn. To accept an intentional trade, first call action="revise" (or action="retire") with a non-empty note recording user approval; then retry the geometry edit. Such an approval is an explicit, auditable action; it can never be a silent side effect of controlling points. This first slice enforces both hard and soft intents as gates; kind remains semantic.',
      'Actions: inspect = feature/intent ledger plus current evaluation; defineFeature = add a named surface iso-line; removeFeature = delete a feature with no active intent references (retired historical references are allowed; reactivation then fails); add = create an active intent; revise = explicitly revise title/statement/kind/status/requirement/rationale with an approval note; retire = retire an active intent with an approval note. Use tim3d_studio(action="reference", topic="intents") for the short guide.',
    ].join(' '),
    parameters: {
      action: { type: 'string', enum: ['inspect', 'defineFeature', 'removeFeature', 'add', 'revise', 'retire'], required: true, description: 'Operation to perform.' },
      id: { type: 'string', description: 'For revise/retire: intent id. For removeFeature: feature id or name.' },
      name: { type: 'string', description: 'For defineFeature: unique feature name (letters, digits, _ or -).' },
      surface: { type: 'string', description: 'For defineFeature (or probe kind=surface-min-radius): surface name or id.' },
      axis: { type: 'string', enum: ['u', 'v'], description: 'For defineFeature: axis the feature runs along. axis=u means a U-line at fixed V=at; axis=v means a V-line at fixed U=at.' },
      at: { type: 'number', description: 'For defineFeature: normalized [0,1] fixed parameter on the other axis.' },
      from: { type: 'number', description: 'For defineFeature: normalized [0,1] start along the feature axis.' },
      to: { type: 'number', description: 'For defineFeature: normalized [0,1] end along the feature axis (may be less than from; direction defines start/end metrics).' },
      description: { type: 'string', description: 'For defineFeature: optional human description.' },
      title: { type: 'string', description: 'For add (required) or revise: intent title.' },
      statement: { type: 'string', description: 'For add or revise: user-facing requirement statement.' },
      kind: { type: 'string', enum: ['hard', 'soft'], description: 'For add or revise: hard invariant or soft preference. Both require explicit approval before a violating geometry edit can commit in this slice.' },
      status: { type: 'string', enum: ['active', 'retired'], description: 'For revise: lifecycle status.' },
      probe: {
        type: 'object',
        description: 'For add: {kind:"surface-min-radius", surface} or {kind:"feature-profile", feature, coordinate?, samples?}.',
        additionalProperties: false,
        properties: {
          kind: { type: 'string', enum: ['surface-min-radius', 'feature-profile'], required: true },
          surface: { type: 'string', description: 'Surface name/id for surface-min-radius.' },
          feature: { type: 'string', description: 'Feature name/id for feature-profile.' },
          coordinate: { type: 'string', enum: ['x', 'y', 'z'], description: 'Profile coordinate (default z).' },
          samples: { type: 'integer', description: 'Profile samples 9–401 (default 101).' },
        },
      },
      requirement: {
        type: 'object',
        description: 'For add or revise: {metric, atMost?, atLeast?}. At least one bound is required.',
        additionalProperties: false,
        properties: {
          metric: { type: 'string', description: 'minRadius for surface-min-radius; min|max|start|end|rise|localMaxima|localMinima|centerDrop for feature-profile.' },
          atMost: { type: 'number' },
          atLeast: { type: 'number' },
        },
      },
      rationale: { type: 'string', description: 'For add or revise: why this commitment exists.' },
      note: { type: 'string', description: 'For revise/retire: required non-empty note recording the user approval for this contract change.' },
    },
    output: textOutput,
    async execute(args: any, exec: ToolExecLike) {
      const sessionId = sessionOf(exec);
      try {
        switch (args.action) {
          case 'inspect':
            return truncate(service.designLedgerText(sessionId), 8000);
          case 'defineFeature': {
            if (!args.name) return 'ERROR: name is required for defineFeature';
            if (!args.surface) return 'ERROR: surface is required for defineFeature';
            if (!args.axis) return 'ERROR: axis is required for defineFeature';
            if (args.at === undefined || args.from === undefined || args.to === undefined) return 'ERROR: at, from and to are required for defineFeature';
            const result = service.defineDesignFeature(sessionId, {
              name: args.name,
              surface: args.surface,
              axis: args.axis,
              at: args.at,
              from: args.from,
              to: args.to,
              ...(args.description !== undefined ? { description: args.description } : {}),
            }, 'agent');
            return truncate(`${result.summary}\n${service.designLedgerText(sessionId)}`, 8000);
          }
          case 'removeFeature': {
            if (!args.id) return 'ERROR: id is required for removeFeature';
            const result = service.removeDesignFeature(sessionId, args.id, 'agent');
            return result.summary;
          }
          case 'add': {
            if (!args.title) return 'ERROR: title is required for add';
            if (!args.kind) return 'ERROR: kind is required for add';
            if (!args.probe) return 'ERROR: probe is required for add';
            if (!args.requirement) return 'ERROR: requirement is required for add';
            const result = service.addDesignIntent(sessionId, {
              title: args.title,
              kind: args.kind,
              probe: args.probe,
              requirement: args.requirement,
              ...(args.statement !== undefined ? { statement: args.statement } : {}),
              ...(args.rationale !== undefined ? { rationale: args.rationale } : {}),
            }, 'agent');
            return truncate(`${result.summary}\n\n${service.designLedgerText(sessionId)}`, 9000);
          }
          case 'revise': {
            if (!args.id) return 'ERROR: id is required for revise';
            if (!args.note) return 'ERROR: note is required for revise (record the user approval)';
            const result = service.reviseDesignIntent(sessionId, {
              id: args.id,
              note: args.note,
              ...(args.title !== undefined ? { title: args.title } : {}),
              ...(args.statement !== undefined ? { statement: args.statement } : {}),
              ...(args.kind !== undefined ? { kind: args.kind } : {}),
              ...(args.status !== undefined ? { status: args.status } : {}),
              ...(args.requirement !== undefined ? { requirement: args.requirement } : {}),
              ...(args.rationale !== undefined ? { rationale: args.rationale } : {}),
            }, 'agent');
            return truncate(`${result.summary}\n\n${service.designLedgerText(sessionId)}`, 9000);
          }
          case 'retire': {
            if (!args.id) return 'ERROR: id is required for retire';
            if (!args.note) return 'ERROR: note is required for retire (record the user approval)';
            const result = service.retireDesignIntent(sessionId, args.id, args.note, 'agent');
            return truncate(`${result.summary}\n\n${service.designLedgerText(sessionId)}`, 9000);
          }
          default:
            return `ERROR: unsupported action "${String(args.action)}"`;
        }
      } catch (error) {
        return errorText(error);
      }
    },
  }));

  ctx.tools.register(defineTool({
    name: 'tim3d_subd',
    description: [
      'Create, edit, inspect, or delete semantic subdivision surfaces in the live 3D Studio document. A SubD object is a face-vertex control cage with a Catmull–Clark or Loop scheme; the smooth surface is derived non-destructively from the cage at displayLevel. The cage may be arbitrary topology (Catmull–Clark supports n-gons; Loop requires triangles), open or closed, with boundary loops.',
      'Create with action="create" and explicit vertices/faces arrays. Use action="edit" with atomic ops to move cage vertices (set_point by vertex index), apply whole-cage affine transforms (op="transform"), change displayLevel (0–4), material or visibility, refine the cage once/twice while preserving the limit surface (subdivide_cage; reduces displayLevel), insert a closed edge loop through a closed quad ring at edge midpoints (insert_ring_loop), or replace crease/corner tags: set_creases for infinitely sharp edges, set_semi_sharp for finite-positive semi-sharp edges, and set_corners for fixed corners. Crease tags affect the derived smooth mesh immediately; one incident sharp edge is a dart (smooth rule), two use the crease rule, three or more act as automatic corners; explicit corners stay fixed.',
      'The derived display mesh is generated in the Studio viewport and GLB export; .3dm writes it as a mesh. STEP/STL/OBJ/3MF/SVG remain Sculta-solid formats and require visible SubD (like NURBS) to be hidden or baked. Use action="bake" to convert a SubD cage into a watertight Sculta solid; closed cages load their derived mesh directly, open cages use solidify with a thickness. The source cage stays editable and is hidden by default. Semi-sharp crease tags are persisted and exposed here; exact smooth limit positions and interior/boundary limit normals are implemented in the core and can be probed per cage vertex with action="limit" (probe is untagged only); `limitPreview`/`set_limit_preview` request exact limit projection in the viewport/snapshot for smooth cages and closed tagged cages via crease/corner rules, while open tagged cages fall back with a warning, and the Inspector exposes the toggle; cage limits are 32,000 vertices/faces with display estimate up to 300,000 faces. Coordinates use the document unit and Z-up. Inspect returns cage statistics, face-type/valence topology notes, tag counts and derived display counts. Load tim3d_studio(action="reference", topic="subd") for the cage format, rules and limits.',
    ].join(' '),
    parameters: {
      action: { type: 'string', enum: ['create', 'edit', 'delete', 'inspect', 'limit', 'bake'], required: true, description: 'Operation to perform.' },
      name: { type: 'string', description: 'Subdivision name. Required for create/edit/delete/limit/bake; optional name filter for inspect.' },
      scheme: { type: 'string', enum: ['catmull-clark', 'loop'], description: 'For create: subdivision scheme (default catmull-clark). Loop requires a triangle cage.' },
      vertices: { type: 'array', items: { type: 'array' }, description: 'For create: cage vertex positions [[x,y,z], ...] in document units.' },
      faces: { type: 'array', items: { type: 'array' }, description: 'For create: face loops of cage vertex indices [[i,j,k,...], ...].' },
      displayLevel: { type: 'integer', description: 'For create: non-destructive display refinement level, 0–4 (default 2).' },
      limitPreview: { type: 'boolean', description: 'For create: start with exact limit-preview geometry (smooth or closed tagged cages; open tagged cages fall back).' },
      vertex: { type: 'integer', description: 'For action=limit: cage vertex index to probe with the exact smooth limit masks.' },
      thickness: { type: 'number', description: 'For action=bake: solidify thickness in document units for an open cage. Omit for an automatic thickness (closed cages ignore it).' },
      solidName: { type: 'string', description: 'For action=bake: name of the resulting Sculta part (default <name>_solid).' },
      hideSource: { type: 'boolean', description: 'For action=bake: hide the SubD source (default true).' },
      autoThickness: { type: 'boolean', description: 'For action=bake: retry an explicit thickness as smaller values until the bridge succeeds; omitted thickness already searches a small fallback ladder.' },
      color: { type: 'string', description: 'Create material color, #RRGGBB.' },
      metallic: { type: 'number', description: 'Create material metallic factor 0..1.' },
      roughness: { type: 'number', description: 'Create material roughness factor 0..1.' },
      opacity: { type: 'number', description: 'Create material opacity 0.02..1.' },
      creaseEdges: { type: 'array', items: { type: 'array' }, description: 'For create: infinitely sharp crease edges as [i,j] cage vertex-index pairs.' },
      semiSharpEdges: { type: 'array', items: { type: 'object', additionalProperties: false, properties: { edge: { type: 'array', items: { type: 'number' } }, sharpness: { type: 'number' } } }, description: 'For create: finite-positive semi-sharp edges as [{edge:[i,j], sharpness:n}, ...].' },
      corners: { type: 'array', items: { type: 'number' }, description: 'For create: fixed corner vertex indices.' },
      ops: {
        type: 'array',
        description: 'For action=edit: atomic list of operations.',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            op: { type: 'string', enum: ['set_point', 'subdivide_cage', 'insert_ring_loop', 'set_creases', 'set_semi_sharp', 'set_corners', 'set_display_level', 'set_limit_preview', 'set_material', 'set_visible', 'transform'], required: true },
            i: { type: 'integer', description: 'Cage vertex index for set_point.' },
            point: { type: 'array', items: { type: 'number' }, description: 'New model-space [x,y,z] for set_point.' },
            translate: { type: 'array', items: { type: 'number' }, description: 'For op=transform: [x,y,z] translation applied after scale/rotation.' },
            rotateDeg: { type: 'array', items: { type: 'number' }, description: 'For op=transform: [rx,ry,rz] degrees around the pivot, right-handed, X then Y then Z.' },
            scale: { type: 'array', items: { type: 'number' }, description: 'For op=transform: positive [sx,sy,sz] scale factors around the pivot.' },
            pivot: { type: 'array', items: { type: 'number' }, description: 'For op=transform: optional [x,y,z] pivot; default is the current cage bounding-box center.' },
            edges: { type: 'array', items: { type: 'array' }, description: 'For set_creases: full replacement list of [i,j] infinitely sharp crease edges. Empty list clears creases.' },
            semiSharpEdges: { type: 'array', items: { type: 'object', additionalProperties: false, properties: { edge: { type: 'array', items: { type: 'number' } }, sharpness: { type: 'number' } } }, description: 'For set_semi_sharp: full replacement list of {edge:[i,j], sharpness}. Empty list clears semi-sharp edges.' },
            corners: { type: 'array', items: { type: 'number' }, description: 'For set_corners: full replacement list of corner vertex indices. Empty list clears corners.' },
            levels: { type: 'integer', description: 'For subdivide_cage: uniform cage refinement levels 1–2 (default 1). The limit surface is preserved; displayLevel is reduced by the same amount.' },
            edge: { type: 'array', items: { type: 'number' }, description: 'For insert_ring_loop: a seed edge [i,j] of an all-quad ring (closed, open, or starting at a boundary edge). Inserts one edge loop for later support-loop positioning.' },
            offset: { type: 'number', description: 'For insert_ring_loop: rail fraction strictly between 0 and 1 (default 0.5). Use a small offset to place a support loop near one rail.' },
            flip: { type: 'boolean', description: 'For insert_ring_loop: swap the two wire rails used for the offset.' },
            level: { type: 'integer', description: 'Display level 0–4 for set_display_level.' },
            limitPreview: { type: 'boolean', description: 'For set_limit_preview: true projects smooth and closed tagged cages to the exact limit surface in the viewport/derived snapshot; open tagged cages fall back. False restores ordinary display refinement.' },
            color: { type: 'string', description: 'Material color #RRGGBB.' },
            metallic: { type: 'number' },
            roughness: { type: 'number' },
            opacity: { type: 'number' },
            visible: { type: 'boolean' },
          },
        },
      },
    },
    output: textOutput,
    async execute(args: any, exec: ToolExecLike) {
      const sessionId = sessionOf(exec);
      try {
        switch (args.action) {
          case 'create': {
            if (!args.name) return 'ERROR: name is required for create';
            const result = await service.createSubdivision(sessionId, {
              name: args.name,
              ...(args.scheme !== undefined ? { scheme: args.scheme } : {}),
              ...(args.vertices !== undefined ? { vertices: args.vertices } : {}),
              ...(args.faces !== undefined ? { faces: args.faces } : {}),
              ...(args.displayLevel !== undefined ? { displayLevel: args.displayLevel } : {}),
              ...(args.limitPreview !== undefined ? { limitPreview: args.limitPreview === true } : {}),
              ...(args.color !== undefined ? { color: args.color } : {}),
              ...(args.metallic !== undefined ? { metallic: args.metallic } : {}),
              ...(args.roughness !== undefined ? { roughness: args.roughness } : {}),
              ...(args.opacity !== undefined ? { opacity: args.opacity } : {}),
              ...(args.creaseEdges !== undefined ? { creaseEdges: args.creaseEdges } : {}),
              ...(args.semiSharpEdges !== undefined ? { semiSharpEdges: args.semiSharpEdges } : {}),
              ...(args.corners !== undefined ? { corners: args.corners } : {}),
            });
            return truncate(result.summary, 4000);
          }
          case 'edit': {
            if (!args.name) return 'ERROR: name is required for edit';
            if (!Array.isArray(args.ops) || args.ops.length === 0) return 'ERROR: edit needs a non-empty ops array';
            const result = await service.editSubdivision(sessionId, { name: args.name, ops: args.ops });
            return truncate(result.summary, 4000);
          }
          case 'delete': {
            if (!args.name) return 'ERROR: name is required for delete';
            const result = await service.deleteSubdivision(sessionId, args.name);
            return truncate(result.summary, 4000);
          }
          case 'inspect': {
            const session = service.getSession(sessionId);
            const snapshot = await service.getSnapshot(sessionId);
            const items = snapshot.subdivisions;
            if (args.name) {
              const part = findSubdByName(session.doc, args.name);
              if (!part) return `ERROR: no subdivision surface "${args.name}". Available: ${items.map((s) => s.name).join(', ') || '(none)'}`;
              const view = items.find((s) => s.id === part.id);
              if (!view) return `ERROR: subdivision "${args.name}" is missing from the snapshot`;
              return truncate(subdReportText(part.name, view, true), 4000);
            }
            if (items.length === 0) return 'Subdivision surfaces: none';
            const lines = [`Subdivision surfaces (${items.length}):`];
            for (const view of items.slice(0, 25)) {
              lines.push(`- ${view.name} [${view.scheme}, level ${view.displayLevel}${view.visible ? '' : ', hidden'}]: cage ${view.cage.vertexCount}V/${view.cage.edgeCount}E/${view.cage.faceCount}F, boundary loops ${view.cage.boundaryLoops}, components ${view.cage.components}, display ${view.display.triangleCount} tris`);
            }
            if (items.length > 25) lines.push(`- … ${items.length - 25} more`);
            return truncate(lines.join('\n'), 4000);
          }
          case 'limit': {
            if (!args.name) return 'ERROR: name is required for limit';
            if (!Number.isInteger(args.vertex)) return 'ERROR: integer vertex is required for limit';
            const result = await service.probeSubdivisionLimit(sessionId, args.name, Number(args.vertex));
            const evaluation = result.evaluation;
            const formatPoint = (point: readonly number[] | null): string => point === null ? 'n/a' : `[${point.map((value) => fmtNum(value, 5)).join(', ')}]`;
            const tangents = evaluation.tangents === null
              ? 'n/a'
              : `t1=${formatPoint(evaluation.tangents[0])}, t2=${formatPoint(evaluation.tangents[1])}`;
            return truncate([
              `Limit probe for SubD "${result.partName}" (${result.scheme}), vertex ${evaluation.vertex}, unit ${service.getSession(sessionId).doc.unit}`,
              `boundary=${evaluation.boundary}; valence=${evaluation.valence}`,
              `position=${formatPoint(evaluation.position)}`,
              `normal=${formatPoint(evaluation.normal)}`,
              `tangents=${tangents}`,
              'Scope: untagged smooth limit masks; crease/semi-sharp/corner tags are rejected. This is a per-vertex limit probe, not a viewport limit preview.',
            ].join('\n'), 4000);
          }
          case 'bake': {
            if (!args.name) return 'ERROR: name is required for bake';
            const session = service.getSession(sessionId);
            const part = findSubdByName(session.doc, args.name);
            if (!part) return `ERROR: no subdivision surface "${args.name}"`;
            const result = await service.bakeSubdivision(
              sessionId,
              part.name,
              args.thickness,
              args.solidName,
              args.hideSource !== false,
              'agent',
              args.autoThickness === true,
            );
            return truncate(`${result.summary}\n${sceneSummarySafe(service, sessionId)}`, 5500);
          }
          default:
            return `ERROR: unsupported action "${String(args.action)}"`;
        }
      } catch (error) {
        return errorText(error);
      }
    },
  }));

  ctx.tools.register(defineTool({
    name: 'tim3d_studio',
    description: [
      'Inspect, edit the document title or assembly structure, reference, render, export, check, or time-travel the live Tim 3D Studio document.',
      'Actions: inspect = semantic scene + geometry facts + assembly groups/instances + design-intent status + warnings; setTitle = rename the NURBS/Sculta document (one undoable revision); setSolidGroup = move one named Sculta base part to a native group path (group="" returns it to the scene root); renameGroup = rename a group path and all descendants for base parts and literal inst() instance nodes (non-literal inst() group expressions are rejected); setGroupPivot = set an existing group pivot to origin/center/base or a world point without changing membership; moveInstances = move all inst() instance nodes that currently sit directly in group "from" to group "to" by editing literal inst() group= arguments in place (all copies from rewritten calls move; non-literal group expressions are rejected); translateGroup = translate every base part and instance node in a group subtree by a vector, wrapping literal inst() at= expressions and appending one move block for base parts (group pivot definitions stay fixed; center/base-derived origins follow geometry; non-literal group expressions and unsupported at= forms cannot be edited); rotateGroup = rotate the base parts in a group subtree around the group\'s current origin using Sculta X-then-Y-then-Z degrees (instance-bearing subtrees are rejected; pivot definitions stay fixed); scaleGroup = scale the base parts in a group subtree around the group\'s current origin by positive uniform or per-axis factors (instance-bearing subtrees are rejected; pivot definitions stay fixed); reference = load tool syntax on demand (topics workflow, intents, wish, nurbs, subd, ddg, assembly, finish, surface-quality, sculta, sculta:deform, sculta:curves, ...); check = WishCheck acceptance report (watertight/manifold solids, winding, component groups, visible open NURBS/SubD, units, optional size target, approximate Boolean, solid-only readiness, scene assembly facts, declared finish stage, optional render/multi-view/export deliverable-file evidence, structural plus embedded view-plan verification when a multi-view PNG can be read, and a fresh-render pixel match when a verified plan matches the current document), optionally write a JSON manifest; render = write a studio PNG (view=turnaround composes a front/right/back/left review sheet and stamps both sheet kinds with a view plan; optionally limitPreview for SubD; closed tagged cages use crease/corner rules, open tagged cages fall back); export = write GLB, 3DM, POV-Ray scene (.pov), STEP, STL, OBJ, 3MF, SVG, or PNG (POV-Ray is a render-ready scene export; the tool does not run POV-Ray); undo/redo; reset (clears geometry, itself undoable).' ,
      'GLB includes all visible NURBS and solids; 3DM contains exact NURBS surfaces plus solid meshes via OpenNURBS, native Sculta group paths as flat Rhino groups with ancestor membership, and a matching nested Rhino layer tree for those groups; POV .pov files are GLB-derived POV-Ray 3.8 scenes for an external ray tracer, not rendered images; STEP/STL/OBJ/3MF/SVG carry Sculta solids only and require NURBS surfaces to be hidden or baked. Relative paths resolve to the current working directory; omitted paths go to the configured exports folder.',
    ].join(' '),
    parameters: {
      action: { type: 'string', enum: ['inspect', 'setTitle', 'setSolidGroup', 'renameGroup', 'setGroupPivot', 'moveInstances', 'translateGroup', 'rotateGroup', 'scaleGroup', 'reference', 'render', 'export', 'check', 'undo', 'redo', 'reset'], required: true },
      title: { type: 'string', description: 'For action=setTitle: new document title.' },
      part: { type: 'string', description: 'For action=setSolidGroup: existing named Sculta base part to move.' },
      group: { type: 'string', description: 'For action=setSolidGroup: target group path, or "" to move the part to the scene root. For setGroupPivot, translateGroup, rotateGroup and scaleGroup: existing group path. Load reference topic="assembly" for path rules.' },
      from: { type: 'string', description: 'For action=renameGroup: existing group path to rename. For moveInstances: exact source group path whose direct inst() instance nodes move ("" for the scene root).' },
      to: { type: 'string', description: 'For action=renameGroup: new, unused group path; instance nodes are reparented only when their inst() group= expression is literal. For moveInstances: target group path ("" for the scene root); all copies from rewritten inst() calls move together.' },
      pivot: { type: 'string', description: 'For action=setGroupPivot: "origin" (clear override), "center", "base", or a world point "x,y,z" in document units. Membership is unchanged.' },
      by: { type: 'string', description: 'For action=translateGroup: translation vector "x,y,z" in document units. All base parts and instance nodes in the group subtree move; group pivot definitions are not rewritten.' },
      rotateDeg: { type: 'string', description: 'For action=rotateGroup: Euler angles "x,y,z" in degrees, applied X then Y then Z around the group\'s current origin. Only base-part-only subtrees are supported.' },
      scale: { type: 'string', description: 'For action=scaleGroup: positive uniform factor "2" or vector "x,y,z" applied around the group\'s current origin. Only base-part-only subtrees are supported.' },
      topic: { type: 'string', description: 'For reference: workflow | intents | wish | nurbs | subd | ddg | assembly | finish | surface-quality | sculta | sculta:<topic>.' },
      format: { type: 'string', enum: ['glb', '3dm', 'pov', 'png', 'step', 'stl', 'obj', '3mf', 'svg'], description: 'For export: output format. pov writes a render-ready POV-Ray 3.8 scene; it does not invoke POV-Ray.' },
      pov: {
        type: 'object',
        description: 'For export format=pov: optional POV-Ray scene settings. The auto camera uses width/height only for aspect and framing; render the .pov file with matching POV-Ray dimensions. floor default true (use false for room interiors); background/floorColor are sRGB hex; extraLights are POV-Ray metres and linear RGB. inspection enables mirror zebra/reflection-line finish studies for surface-quality review.',
        additionalProperties: false,
        properties: {
          width: { type: 'number', description: 'Render width used for camera aspect (default 1600). Not encoded in the SDL.' },
          height: { type: 'number', description: 'Render height used for camera aspect (default 1000). Not encoded in the SDL.' },
          fov: { type: 'number', description: 'Camera horizontal field of view in degrees (default 32).' },
          azimuth: { type: 'number', description: 'Camera azimuth in degrees (default 38).' },
          elevation: { type: 'number', description: 'Camera elevation in degrees (default 22).' },
          margin: { type: 'number', description: 'Framing margin factor (default 1.08).' },
          quality: { type: 'string', enum: ['preview', 'final'], description: 'Radiosity/light sampling preset (default preview).' },
          radiosity: { type: 'boolean', description: 'Emit global illumination/radiosity (default true).' },
          floor: { type: 'boolean', description: 'Generate the grounded studio floor (default true; false for room interiors).' },
          glassIor: { type: 'number', description: 'Refraction index for transparent closed meshes (default 1.5).' },
          rigScale: { type: 'number', description: 'Multiply the three studio area lights (default 1).' },
          background: { type: 'string', description: 'Sky gradient #RRGGBB or #RRGGBB,#RRGGBB (top,bottom), sRGB.' },
          floorColor: { type: 'string', description: 'Studio floor color #RRGGBB, sRGB.' },
          floorReflection: { type: 'number', description: 'Studio floor Fresnel reflection ceiling 0..1 (default 1).' },
          floorRoughness: { type: 'number', description: 'Studio floor highlight roughness (default 0.025).' },
          inspection: { type: 'string', enum: ['off', 'zebra', 'reflection-lines'], description: 'For POV exports: automotive surface-inspection render mode. zebra reflects broad light bands; reflection-lines reflects narrow bright lines. Selected opaque materials become mirrors; transparent materials keep their glass finish.' },
          inspectionMaterials: { type: 'array', items: { type: 'string' }, description: 'For POV exports: material names to convert to mirrors in inspection mode. Empty means every opaque material.' },
          inspectionCount: { type: 'integer', description: 'For POV exports: reflected light bands, 2..96 (default 16).' },
          inspectionAxis: { type: 'string', enum: ['x', 'y', 'z'], description: 'For POV exports: stripe normal axis; x gives parallel light sheets across the car length, y gives horizontal sheets, z gives cross-car sheets (default x).' },
          extraLights: {
            type: 'array',
            description: 'Additional point lights in POV-Ray metres and linear RGB.',
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                x: { type: 'number' }, y: { type: 'number' }, z: { type: 'number' },
                r: { type: 'number' }, g: { type: 'number' }, b: { type: 'number' },
              },
            },
          },
        },
      },
      tessellation: {
        type: 'object',
        description: 'For GLB or POV exports: per-export NURBS tessellation override without changing the interactive Studio snapshot. uPerSpan/vPerSpan 1..64, maxSamples 8..512. Use 16,16,512 for final NURBS stills.',
        additionalProperties: false,
        properties: {
          uPerSpan: { type: 'integer', description: 'U samples per knot span (1..64; default 8).' },
          vPerSpan: { type: 'integer', description: 'V samples per knot span (1..64; default 8).' },
          maxSamples: { type: 'integer', description: 'Maximum samples per direction (8..512; default 160).' },
        },
      },
      path: { type: 'string', description: 'For render/export: output path (absolute, or relative to cwd). Extension must match format. For check: optional .json manifest path.' },
      view: { type: 'string', enum: ['quad', 'turnaround', 'front', 'back', 'right', 'left', 'top', 'iso'], description: 'PNG camera view (default iso). turnaround composes a 2×2 front/right/back/left review sheet.' },
      size: { type: 'integer', description: 'PNG size in pixels (256..2048).' },
      transparent: { type: 'boolean', description: 'PNG transparent background (render/export png).' },
      labels: { type: 'boolean', description: 'PNG view labels (default false).' },
      limitPreview: { type: 'boolean', description: 'For render/export PNG: use exact SubD limit previews where available.' },
      category: { type: 'string', enum: [...WISH_CATEGORY_IDS], description: 'For action=check: wish category (general, landmark, plush, mechanical, vessel); default general.' },
      caseId: { type: 'string', description: 'For action=check: optional stable evaluation-case id recorded in the report/manifest.' },
      prompt: { type: 'string', description: 'For action=check: optional original wish text recorded in the report/manifest.' },
      finishStage: { type: 'string', enum: [...WISH_FINISH_STAGES], description: 'For action=check: studio (Studio-native finish), external (external finish not in GLB), mixed, or unspecified; default unspecified.' },
      finishNote: { type: 'string', description: 'For action=check: description of an external/mixed finishing step and the tool used.' },
      renderPath: { type: 'string', description: 'For action=check: optional path to the rendered PNG; existence, size and freshness are recorded.' },
      multiviewPath: { type: 'string', description: 'For action=check: optional path to a separate labeled F/R/B/L turnaround PNG (or legacy quad); existence, size, freshness, embedded view plan and path overlap are checked.' },
      exportPath: { type: 'string', description: 'For action=check: optional path to the exported GLB/STEP/STL; existence, size and freshness are recorded.' },
      expectedUnit: { type: 'string', enum: [...VALID_UNITS], description: 'For action=check: optional expected document unit.' },
      expectedMaxDimension: { type: 'number', description: 'For action=check: optional expected longest visible edge in the document unit.' },
      tolerancePercent: { type: 'number', description: 'For action=check: size tolerance percentage for expectedMaxDimension (default 10).' },
    },
    output: textOutput,
    async execute(args: any, exec: ToolExecLike) {
      const sessionId = sessionOf(exec);
      try {
        switch (args.action) {
          case 'inspect': {
            const snapshot = await service.getSnapshot(sessionId);
            const lines: string[] = [];
            lines.push(`Studio "${snapshot.title}" — rev ${snapshot.revision}, unit ${snapshot.unit}, document ${snapshot.documentId}`);
            if (snapshot.surfaces.length === 0) lines.push('NURBS surfaces: none');
            else {
              lines.push(`NURBS surfaces (${snapshot.surfaces.length}):`);
              for (const s of snapshot.surfaces.slice(0, 20)) lines.push(`- ${surfaceQualityText(s)}`);
              if (snapshot.surfaces.length > 20) lines.push(`- … ${snapshot.surfaces.length - 20} more`);
            }
            if (snapshot.subdivisions.length === 0) lines.push('Subdivision surfaces: none');
            else {
              lines.push(`Subdivision surfaces (${snapshot.subdivisions.length}):`);
              for (const s of snapshot.subdivisions.slice(0, 20)) {
                lines.push(`- ${s.name}: ${s.scheme}, level ${s.displayLevel}${s.visible ? '' : ', hidden'}, cage ${s.cage.vertexCount}V/${s.cage.edgeCount}E/${s.cage.faceCount}F, display ${s.display.triangleCount} tris`);
              }
              if (snapshot.subdivisions.length > 20) lines.push(`- … ${snapshot.subdivisions.length - 20} more`);
            }
            if (snapshot.solids.length === 0) lines.push('Sculta solids: none');
            else {
              lines.push(`Sculta solids (${snapshot.solids.length}):`);
              for (const s of snapshot.solids.slice(0, 20)) {
                lines.push(`- ${s.name}: WT=${s.watertight ? 'ok' : 'BAD'} NM=${s.nonManifoldEdges} B=${s.boundaryEdges}, V=${s.verts} F=${s.faces}, vol ${fmtNum(s.volume, 2)} unit³, bbox ${s.size.map((x) => fmtNum(x, 2)).join('×')}`);
              }
            }
            const design = service.designInspection(sessionId);
            if (design.features.length > 0 || design.intents.length > 0) {
              const failures = design.report.evaluations.filter((evaluation) => evaluation.evaluation !== 'pass');
              lines.push(`Design intents (${design.features.length} feature(s), ${design.report.active} active of ${design.intents.length}; ${failures.length} current violation(s)):`);
              for (const failure of failures.slice(0, 3)) {
                lines.push(`- [${failure.intentId}] "${failure.title}" (${failure.kind}, ${failure.evaluation}): ${failure.message ?? `current ${failure.value === null ? '∞' : fmtNum(failure.value, 3)} ${snapshot.unit}`}`);
              }
              lines.push('Use tim3d_intent(action="inspect") for the full design ledger, requirements and approval history.');
            }
            if (snapshot.warnings.length) lines.push(`Warnings: ${snapshot.warnings.slice(0, 5).join(' | ')}`);
            if (snapshot.assembly && (snapshot.assembly.groups.length > 0 || snapshot.assembly.sharedMeshes.length > 0)) {
              lines.push(`Assembly (${snapshot.assembly.groups.length} group(s), ${snapshot.assembly.meshNodeCount} mesh node(s)):`);
              for (const group of snapshot.assembly.groups.slice(0, 8)) {
                const origin = group.origin
                  ? `, origin (${group.origin.map((value) => fmtNum(value, 3)).join(', ')}) ${snapshot.unit}`
                  : '';
                lines.push(`- group "${group.path}": ${group.meshNodeCount} mesh node(s)${origin}`);
              }
              if (snapshot.assembly.groups.length > 8) lines.push(`- … ${snapshot.assembly.groups.length - 8} more group(s)`);
              for (const share of snapshot.assembly.sharedMeshes.slice(0, 4)) {
                lines.push(`- shared mesh ${share.meshIndex}: ${share.nodes.slice(0, 8).join(', ')}${share.nodes.length > 8 ? `, … ${share.nodes.length - 8} more` : ''}`);
              }
            }
            if (snapshot.history.length) {
              lines.push('Recent actions:');
              for (const h of snapshot.history.slice(-5)) lines.push(`- ${h.actor} · ${h.label} (rev ${h.rev})`);
            }
            lines.push('Use tim3d_studio(action="reference", topic="workflow") for the recommended loop.');
            return truncate(lines.join('\n'), 6000);
          }
          case 'setTitle': {
            if (!args.title) return 'ERROR: title is required for setTitle';
            const state = service.setTitle(sessionId, String(args.title), 'agent');
            return `Document title set to "${state.doc.title}" (rev ${state.doc.revision}).`;
          }
          case 'reference':
            return truncate(await service.referenceText(args.topic ?? 'workflow'), 9000);
          case 'check': {
            const result = await service.wishCheck(sessionId, {
              ...(args.category !== undefined ? { category: args.category } : {}),
              ...(args.caseId !== undefined ? { caseId: args.caseId } : {}),
              ...(args.prompt !== undefined ? { prompt: args.prompt } : {}),
              ...(args.finishStage !== undefined ? { finishStage: args.finishStage } : {}),
              ...(args.finishNote !== undefined ? { finishNote: args.finishNote } : {}),
              ...(args.renderPath !== undefined ? { renderPath: args.renderPath } : {}),
              ...(args.multiviewPath !== undefined ? { multiviewPath: args.multiviewPath } : {}),
              ...(args.exportPath !== undefined ? { exportPath: args.exportPath } : {}),
              ...(args.expectedUnit !== undefined ? { expectedUnit: args.expectedUnit } : {}),
              ...(args.expectedMaxDimension !== undefined ? { expectedMaxDimension: args.expectedMaxDimension } : {}),
              ...(args.tolerancePercent !== undefined ? { tolerancePercent: args.tolerancePercent } : {}),
              ...(args.path !== undefined ? { path: args.path } : {}),
            });
            return truncate(`${result.text}${result.manifestPath ? `\nManifest: ${result.manifestPath}` : ''}`, 7000);
          }
          case 'setSolidGroup': {
            if (typeof args.part !== 'string' || typeof args.group !== 'string') {
              return 'ERROR: setSolidGroup requires part and group strings (use group="" to return to the scene root).';
            }
            const result = await service.setSolidGroup(sessionId, args.part, args.group, 'agent');
            return truncate(result.text, 4000);
          }
          case 'setGroupPivot': {
            if (typeof args.group !== 'string' || args.pivot === undefined) {
              return 'ERROR: setGroupPivot requires group and pivot arguments.';
            }
            const result = await service.setGroupPivot(sessionId, args.group, args.pivot, 'agent');
            return truncate(result.text, 4000);
          }
          case 'moveInstances': {
            if (typeof args.from !== 'string' || typeof args.to !== 'string') {
              return 'ERROR: moveInstances requires from and to group strings (use "" for the scene root).';
            }
            const result = await service.moveInstances(sessionId, args.from, args.to, 'agent');
            return truncate(result.text, 4000);
          }
          case 'translateGroup': {
            if (typeof args.group !== 'string' || typeof args.by !== 'string') {
              return 'ERROR: translateGroup requires group and by ("x,y,z") arguments.';
            }
            const result = await service.translateGroup(sessionId, args.group, args.by, 'agent');
            return truncate(result.text, 4000);
          }
          case 'rotateGroup': {
            if (typeof args.group !== 'string' || typeof args.rotateDeg !== 'string') {
              return 'ERROR: rotateGroup requires group and rotateDeg ("x,y,z" degrees) arguments.';
            }
            const result = await service.rotateGroup(sessionId, args.group, args.rotateDeg, 'agent');
            return truncate(result.text, 4000);
          }
          case 'scaleGroup': {
            if (typeof args.group !== 'string' || typeof args.scale !== 'string') {
              return 'ERROR: scaleGroup requires group and scale ("factor" or "x,y,z") arguments.';
            }
            const result = await service.scaleGroup(sessionId, args.group, args.scale, 'agent');
            return truncate(result.text, 4000);
          }
          case 'renameGroup': {
            if (typeof args.from !== 'string' || typeof args.to !== 'string') {
              return 'ERROR: renameGroup requires from and to strings.';
            }
            const result = await service.renameGroup(sessionId, args.from, args.to, 'agent');
            return truncate(result.text, 4000);
          }
          case 'render': {
            const result = await service.exportToFile(sessionId, 'png', args.path, {
              ...(args.view ? { view: args.view } : {}),
              ...(args.size !== undefined ? { size: Number(args.size) } : {}),
              ...(args.transparent !== undefined ? { transparent: args.transparent === true } : {}),
              ...(args.labels !== undefined ? { labels: args.labels === true } : {}),
              ...(args.limitPreview !== undefined ? { limitPreview: args.limitPreview === true } : {}),
            });
            return `Rendered ${result.path} (${result.bytes} bytes).${result.warnings.length ? ` Warnings: ${result.warnings.slice(0, 3).join(' | ')}` : ''}`;
          }
          case 'export': {
            if (!args.format) return 'ERROR: format is required for export';
            const options: ExportOptions = {
              ...(args.view ? { view: args.view } : {}),
              ...(args.size !== undefined ? { size: Number(args.size) } : {}),
              ...(args.transparent !== undefined ? { transparent: args.transparent === true } : {}),
              ...(args.labels !== undefined ? { labels: args.labels === true } : {}),
              ...(args.limitPreview !== undefined ? { limitPreview: args.limitPreview === true } : {}),
              ...(args.pov !== undefined ? { pov: args.pov } : {}),
              ...(args.tessellation !== undefined ? { tessellation: args.tessellation } : {}),
            };
            const result = await service.exportToFile(sessionId, args.format, args.path, options);
            const povNote = result.format === 'pov' ? ' POV-Ray was not invoked; render the .pov scene with POV-Ray 3.8.' : '';
            return truncate(`Exported ${result.format}: ${result.path} (${result.bytes} bytes).${povNote}${result.warnings.length ? ` Warnings: ${result.warnings.slice(0, 4).join(' | ')}` : ''}`, 4000);
          }
          case 'undo': {
            service.undo(sessionId, 'agent');
            return `Undone. rev ${service.getSession(sessionId).doc.revision}\n${sceneSummarySafe(service, sessionId)}`;
          }
          case 'redo': {
            service.redo(sessionId, 'agent');
            return `Redone. rev ${service.getSession(sessionId).doc.revision}\n${sceneSummarySafe(service, sessionId)}`;
          }
          case 'reset': {
            service.reset(sessionId, 'agent');
            return `Scene geometry cleared (undoable). rev ${service.getSession(sessionId).doc.revision}`;
          }
          default:
            return `ERROR: unsupported action "${String(args.action)}"`;
        }
      } catch (error) {
        return errorText(error);
      }
    },
  }));
  ctx.tools.register(defineTool({
    name: 'tim3d_ddg',
    description: [
      'Read-only discrete-differential-geometry (DDG) diagnostics for the live 3D Studio document. Analyzes every Sculta solid from model-space per-part meshes, every NURBS surface from a welded model-space tessellation, and every SubD surface from its derived display-level mesh; reports half-edge topology, components, Euler characteristic/genus, closed/manifold status, boundary and non-manifold counts, triangle quality, discrete Gaussian/mean curvature, cotan Laplacian residuals, and Sculta inter-part contact lint.',
      'Use this to quantify seams, gaps, non-manifold patches, slivers, curvature/Laplacian outliers and assembly contacts before editing or exporting. It also compares open boundary polylines of parts: boundary-to-boundary minimum gap, closest points, unoriented normal angle, and the fraction of boundary vertices near the other part, with a configurable gap tolerance. Separately, it tests the boundary samples of each open part (unique boundary vertices and edge midpoints) against the triangle surface of every other part to find boundaries terminating on or near the interior of another part. It is read-only: no geometry, revision or history changes. It does not apply smoothing; Sculta CSG, NURBS untrimmed semantics and SubD cages remain unchanged. Optional name/source filters select a single NURBS surface, SubD surface or Sculta part; SubD tags (including semi-sharp) feed the derived analysis mesh. Boundary-to-surface pairs also report inside/outside/ambiguous sample counts when the target is closed and consistently oriented. Optional `containment=true` adds vertex-sample inside/outside/ambiguous counts for every pair of closed, manifold, winding-consistent parts; it is a bounded sample diagnostic, not a Boolean containment graph or volume fill.',
      'Results are tessellation-dependent. Exact NURBS curvature remains available via tim3d_nurbs(action="inspect"); this tool compares/analyzes the derived discrete mesh. Call tim3d_studio(action="reference", topic="ddg") for conventions and current limits.',
    ].join(' '),
    parameters: {
      action: { type: 'string', enum: ['inspect'], required: true, description: 'inspect = read-only DDG diagnostics.' },
      name: { type: 'string', description: 'Optional NURBS surface, SubD surface or Sculta part name filter.' },
      source: { type: 'string', enum: ['nurbs', 'sculta', 'subdivision'], description: 'Optional source filter; omit to analyze all three.' },
      seamTolerance: { type: 'number', description: 'Optional boundary seam tolerance in document units; default is 0.1% of the scene bounding-box diagonal.' },
      containment: { type: 'boolean', description: 'Optional solid-to-solid vertex containment sampling for closed manifold parts; default false.' },
    },
    output: textOutput,
    async execute(args: { action: string; name?: string; source?: 'nurbs' | 'sculta' | 'subdivision'; seamTolerance?: number; containment?: boolean }, exec: ToolExecLike) {
      try {
        if (args.action !== 'inspect') return `ERROR: unsupported action "${String(args.action)}"`;
        const report = await service.analyzeDdg(sessionOf(exec), {
          ...(args.name ? { name: args.name } : {}),
          ...(args.source ? { source: args.source } : {}),
          ...(args.seamTolerance !== undefined ? { seamTolerance: Number(args.seamTolerance) } : {}),
          ...(args.containment ? { containment: true } : {}),
        });
        return truncate(ddgReportText(report), 7000);
      } catch (error) {
        return errorText(error);
      }
    },
  }));

  ctx.tools.register(defineTool({
    name: 'tim3d_fit',
    description: [
      'Fit a live NURBS surface control net (and optional non-anchor rational weights) or a live SubD cage to orthographic silhouette targets using analytic gradients and L-BFGS. Targets are 2D points per view in model units; view cameras supply right/up basis vectors and optional scale/offset/weight. Silhouette edge sets, visibility signs and nearest-target assignments are held locally fixed.',
      'Dry-run by default: nothing is committed. Set apply=true to write the fitted surface/cage as one undoable revision. NURBS options optimizeControlPoints/optimizeWeights/weightAnchor/uSamples/vSamples apply to NURBS; SubD uses its scheme and displayLevel. This is a fitting tool, not a renderer or topology editor; inspect/render/export remain in tim3d_studio.',
    ].join(' '),
    parameters: {
      action: { type: 'string', enum: ['silhouette'], required: true, description: 'silhouette = fit a live NURBS or SubD part to supplied 2D silhouette targets.' },
      name: { type: 'string', required: true, description: 'Live NURBS surface or SubD name to fit.' },
      views: {
        type: 'array', required: true,
        description: 'Orthographic views. Each view supplies right/up basis vectors, non-empty targets [[u,v], ...], and optional scale, offset [u,v] and weight.',
        items: {
          type: 'object', additionalProperties: false,
          properties: {
            right: { type: 'array', items: { type: 'number' } },
            up: { type: 'array', items: { type: 'number' } },
            targets: { type: 'array', items: { type: 'array' } },
            scale: { type: 'number' },
            offset: { type: 'array', items: { type: 'number' } },
            weight: { type: 'number' },
          },
        },
      },
      apply: { type: 'boolean', description: 'Commit the optimized surface/cage as one undoable revision; default false (dry-run).' },
      samplesPerEdge: { type: 'integer', description: 'Silhouette samples per edge 1–8 (default 1).' },
      includeBoundary: { type: 'boolean', description: 'Include open boundary edges as silhouette candidates (default true).' },
      cotanWeight: { type: 'number', description: 'Optional cotan Laplacian-quadratic regularization of the fitted display mesh.' },
      optimizeControlPoints: { type: 'boolean', description: 'NURBS: optimize control-point positions (default true).' },
      optimizeWeights: { type: 'boolean', description: 'NURBS: optimize non-anchor rational weights in log space (default false).' },
      weightAnchor: { type: 'array', items: { type: 'integer' }, description: 'NURBS: fixed [i,j] weight anchor for weight optimization (default [0,0]).' },
      uSamples: { type: 'integer', description: 'NURBS: uniform parameter samples along U (default 9, >=2).' },
      vSamples: { type: 'integer', description: 'NURBS: uniform parameter samples along V (default 18, >=2).' },
      maxIterations: { type: 'integer', description: 'L-BFGS iteration cap (default 200).' },
      initialStep: { type: 'number', description: 'L-BFGS initial line-search step (library default 1; the unit-scale validation uses 0.01).' },
      maxBacktracks: { type: 'integer', description: 'L-BFGS backtracking limit (library default 40).' },
    },
    output: textOutput,
    async execute(args: any, exec: ToolExecLike) {
      const sessionId = sessionOf(exec);
      try {
        if (args.action !== 'silhouette') return `ERROR: unsupported action "${String(args.action)}"`;
        if (typeof args.name !== 'string' || !args.name) return 'ERROR: name is required for silhouette fitting';
        const result = await service.fitSilhouette(sessionId, {
          name: args.name,
          views: args.views,
          ...(args.apply !== undefined ? { apply: args.apply === true } : {}),
          ...(args.samplesPerEdge !== undefined ? { samplesPerEdge: args.samplesPerEdge } : {}),
          ...(args.includeBoundary !== undefined ? { includeBoundary: args.includeBoundary } : {}),
          ...(args.cotanWeight !== undefined ? { cotanWeight: args.cotanWeight } : {}),
          ...(args.optimizeControlPoints !== undefined ? { optimizeControlPoints: args.optimizeControlPoints } : {}),
          ...(args.optimizeWeights !== undefined ? { optimizeWeights: args.optimizeWeights } : {}),
          ...(args.weightAnchor !== undefined ? { weightAnchor: args.weightAnchor } : {}),
          ...(args.uSamples !== undefined ? { uSamples: args.uSamples } : {}),
          ...(args.vSamples !== undefined ? { vSamples: args.vSamples } : {}),
          ...(args.maxIterations !== undefined ? { maxIterations: args.maxIterations } : {}),
          ...(args.initialStep !== undefined ? { initialStep: args.initialStep } : {}),
          ...(args.maxBacktracks !== undefined ? { maxBacktracks: args.maxBacktracks } : {}),
        });
        return truncate(result.summary, 4000);
      } catch (error) {
        return errorText(error);
      }
    },
  }));
}
