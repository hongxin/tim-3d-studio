# Changelog

All notable changes to Tim 3D Studio are documented here.

## [Unreleased]

- Add the first Design Intent Layer slice: document schema v3 carries named
  surface features and versioned design intents with exact probes, typed
  requirements and explicit approval records.
- Add `tim3d_intent` (`inspect`, `defineFeature`, `removeFeature`, `add`,
  `revise`, `retire`) over the shared service and stdio MCP bridge. Active
  intents whose target surfaces change are evaluated before a geometry candidate
  commits; a violation throws `design_intent_blocked` before live geometry,
  history or the revision number changes. Explicit revisions/retirements
  require a note and record actor/time approval.
- Expose design intents in `StudioSnapshot.design`, `tim3d_studio(action="inspect")`,
  the embedded `intents` reference topic, the `tim-3d-modeling` skill and a
  read-only Design tab in the browser Inspector. Version-1 and version-2
  documents migrate to v3 with empty design collections.
- Add the Asteria 60 seven-intent revision replay fixture and regression
  (`tests/asteria-intent-replay.test.ts`): A4 is blocked by the min-radius and
  transverse center-drop intents; A5 is blocked by the two protected wheel-arch
  lip intents until they are explicitly revised; retry passes all seven.
  Document the first slice, trade semantics and limits in `docs/INTENTS.md`.
- Bind the live Asteria 60 document to a six-feature/seven-intent A5 baseline
  (current min-radius, arch-lip, U-rise and center-drop thresholds all pass) so
  the Design tab reflects the actual project contract rather than an empty
  ledger. The arch-lip rationales explicitly mark the lowered boundary as the
  current baseline, not a retroactive user approval.
- Correct Design-tab logic: the tab count now matches the full intent list
  (active + retired), feature lines name the fixed and running axes, a
  pass/violation/probe-error summary is shown, approval records include actor
  and time, the empty-state and action copy point to the agent workflow, and
  the panel states that this slice probes NURBS surfaces only.
- Harden the design-intent gate after the 2026-12-29 code audit:
  collapsed/zero-area surfaces now produce a probe error instead of an infinite
  minimum radius, while planar patches still read as infinite; transient
  control-point commits route through the single gated transaction and block
  concurrent commits/undo until committed or cancelled; retired intents may
  keep historical feature references but cannot be reactivated or have their
  requirements changed after their target disappears; and profile probes reuse
  one NURBS evaluator per report with a per-probe cache. Local 120×120-net,
  10-intent/401-sample microbenchmark: 7.23 s → 10 ms (distinct profiles
  ~53 ms). Add regression tests, including a 2 s performance ceiling.
- Add `SurfaceQuality.transverseCrown`: exact-sampled world-Z comparison of the
  V-midpoint against both side maxima, with the worst point and U reported by
  `tim3d_nurbs(action="inspect")`. This is a design-intent diagnostic for
  horizontal panels, complementary to G2/curvature/minimum-radius checks.
- Document the Asteria 60 crown-intent pass: the generator's canopy-shelf
  centreline had been reused for the exposed hood and rear deck while the
  wheel-arch fender crown rose independently. The body's global center drop
  went from 9.790 mm to 5.538 mm; exposed hood/tail maxima are 2.60/4.30 mm.
- Expose `tim3d_studio(action="setTitle")` and `tim3d title` for the document
  title; the Asteria 60 study document is renamed to "Asteria 60 — 1:8 Endurance
  GT Study". Add a tool-path test for the title action.
- Add regression coverage for the signed transverse-crown read-out and update
  the surface-quality guide with the root-cause/checker-gap lesson.

## [0.4.0] - 2026-12-25

Offline finish handoff, Wish reliability, assembly editing and field retrospective.

- Add a first-class `pov` export: a pure GLB-to-POV-Ray 3.8 SDL converter in `src/core/export/povray.ts`, exposed through the Studio export menu, CLI, agent tool and export route. POV-Ray is an external renderer; the plugin never invokes it and no POV-Ray source or binary is bundled.
- Add render-ready POV options for auto-camera framing, studio floor/material, background, rig scale, glass IOR, radiosity quality and extra point lights, with path-free SDL provenance and comment sanitization.
- Add per-export NURBS tessellation for GLB and POV exports (`--tessellation u,v,max` / `tessellation: { uPerSpan, vPerSpan, maxSamples }`); it builds a transient export snapshot and does not replace the cached interactive snapshot.
- Add the `finish` reference topic, Agent tool schema, CLI help, Studio label, 9-format documentation and POV-Ray finish guide.
- Add POV converter, service, CLI, instance-preservation, option-validation and export-menu tests; end-to-end verification used the POV-Ray 3.8 binary built for the research bridge.
- Publish the modeling-practice retrospective in English and Chinese (`docs/RETROSPECTIVE.md`, `docs/RETROSPECTIVE.zh-CN.md`): practice metrics, four evidence separations, limitations and the next finish slice.
- Add the optional project-level `taste-3d` review skill (`.agents/skills/taste-3d/`) for a separate critic role: technical gates, 10-item rubric, multi-view/target-scale evidence, batch review and POV finish references; include source attribution and the upstream MIT notice.
- Record the unreleased v0.4.0 Wish reliability and assembly work below: 241 unit/integration tests in the release baseline.
- Add the Wish category contract as `tim3d_studio(action="reference", topic="wish")`: five categories with defaults, fill-in templates, delivery expectations and category requirements.
- Add read-only WishCheck as `tim3d_studio(action="check")`: watertight/manifold/winding/component checks, open visible NURBS/SubD, approximate-Boolean state, optional unit and size targets, solid-only readiness, and an optional `tim3d.wishcheck/1` JSON manifest. The same report is available from `tim3d check` in the CLI.
- Add `tim3d_subd(action="bake")`: closed SubD cages load directly; open cages solidify with an explicit or automatic thickness; the editable source stays hidden by default.
- Make NURBS bake search a smaller-thickness fallback when thickness is omitted, or when `autoThickness=true` is passed.
- Add bridge and WishCheck tests plus MCP bridge coverage for the new actions; document the Wish reliability plan and its remaining limits.
- Record optional `caseId`, `finishStage`, `finishNote`, `renderPath` and `exportPath` in WishCheck; verify deliverable files exist, are non-empty and are fresh relative to the document.
- Add a versioned 14-case Wish evaluation dataset (`docs/wish-eval/`) and `tim3d eval` CLI to validate datasets and aggregate WishCheck evidence by case id.
- Report grouped multi-component parts as informational instead of warnings, and record the retrospective 13-case baseline audit with its findings and limits.
- Surface Sculta-native assembly structure: group/shared-mesh parsing, Objects-panel Assembly section, inspect and WishCheck assembly facts, instance-aware bounds, and a new `assembly` reference topic.
- Preserve native Sculta group/shared-mesh hierarchy in solid-only GLB exports; warn when the unified mixed-source export has to flatten it.
- Add required multi-view evidence to WishCheck and the v1.1 evaluation dataset: a separate labeled quad review PNG with existence, freshness and path-overlap checks.
- Add whole-part affine transforms (`translate`/`rotateDeg`/`scale`/`pivot`) to NURBS and SubD edit operations, with object-center pivots, validation and tests.
- Record a fresh current-plugin M02 spur-gear run and merge it with the 13-case historical audit for a 14/14 hybrid benchmark result.
- Record the first full 14-case fresh Wish baseline with contact sheets and effort metrics; document the P02 hidden size anchor, P01 timeout/resume and workspace visibility limits.
- Add editable native base-part group membership: `tim3d_studio(action="setSolidGroup")` assigns a named Sculta base part to a group path (or root), and `renameGroup` rewrites a group prefix while preserving descendant paths. CLI commands `group` and `rename-group` mirror both operations.
- Expose group membership in the Studio Inspector: selected solids have a Group selector and New group form; eligible Assembly group rows rename inline. Instance-node groups stay code-managed and are not offered for inline rename.
- Cover group editing with service, Studio-action, GLB, MCP, CLI and browser UI smoke tests, and document the remaining instance/pivot/freeform limits.
- Add `view="turnaround"` previews: a 2×2 labeled front/right/back/left review sheet with true back and left visibility, exposed through the Studio tool, CLI `--view turnaround`, the export route and a new Studio export-menu item.
- Add a dependency-light 8-bit PNG decoder/encoder/compositor for review sheets (`fflate` direct runtime dependency) and include the `-turnaround` download filename suffix.
- Accept the turnaround alongside the F/R/T/ISO quad in category defaults, Wish guides and the evaluation runbook; keep WishCheck's evidence checks file-level and document the content-validation gap.
- Add PNG, service, CLI and browser export-menu coverage for the turnaround.
- Publish Wish dataset v2: add per-case `expected.maxDimensionRequired` and mark the four unpinned gallery anchors (`G04`, `P01`, `P02`, `V01`) reference-only instead of required.
- Extend `tim3d eval` to skip enforcement for reference-only anchors, record `dimensionAnchor` in outcomes, and list those anchors in the summary. Re-score the existing 14 fresh-session manifests under v2 to 14/14 automated pass, with P02 changing from fail to pass-with-warnings.
- Record the v2 rescore and its limits (no new model run, still not clean-room) in English and Chinese reports.
- Carry native Sculta group paths into `.3dm` as flat path-named Rhino groups; add every Sculta solid mesh to its own and ancestor groups, with OpenNURBS round-trip coverage.
- Add an optional file-read evidence path and heuristic review-sheet diagnostics to WishCheck: square 2×2 PNG structure, four non-blank panels and label-like marks in each panel. Mismatches produce an advisory WARN, and the diagnostics are recorded in `finish.multiview.reviewSheet`.
- Add `npm run pack:runtime` for a verified runtime-only tarball (no docs, sources, scripts, tests or benchmark material), with coverage for the excluded-file list.
- Document the repository-free clean-room protocol and record a one-case G02 pilot under dataset v2; the full 14-case clean-room baseline, OS-level read isolation and a working nested shell remain open.
- Expose native Sculta group origins in snapshots, `inspect`, WishCheck and the Objects panel, and add membership-neutral group-pivot editing: `tim3d_studio(action="setGroupPivot")` and CLI `group-pivot` accept `origin`, `center`, `base` or a world point. Pivot-only `group(path, [], pivot=...)` blocks preserve membership, child groups, child pivots, instance nodes and world geometry.
- Add an inline group-pivot editor to the Inspector (origin, center, base or custom point), with origin readout for non-zero pivots; instance-bearing groups remain pivot-editable even though inline rename remains limited to base groups.
- Cover group pivots with service, Studio action, CLI, MCP, snapshot/WishCheck, undo and real-browser UI smoke tests; at that slice, true instance-node membership editing, group transforms and freeform repetition remained open.
- Embed a verifiable view plan in Studio quad/turnaround review PNGs: canonical ordered views and labels, document id/revision/unit, yaw, and a SHA-256 digest of the plan fields plus decoded pixels. Add a dependency-free SHA-256 implementation and PNG `tEXt` chunk helpers; pixels are unchanged.
- Verify embedded plans in `analyzeReviewSheetPng` and WishCheck, adding `deliverables.multiview-viewplan` (verified / invalid / missing) with document-revision and label checks. The structural 2×2 heuristic remains independent.
- Publish Wish evaluation dataset v2.1: same prompts and anchors as v2, plus `requirements.requireTurnaroundEvidence`. A verified labeled F/R/B/L turnaround with matching document revision and no yaw is now required; a quad or unstamped sheet fails.
- Make the labeled F/R/B/L turnaround the default Wish deliverable in category guidance, the Wish reference, CLI help and READMEs; keep legacy v2 acceptance of a quad.
- Add hash, PNG metadata, view-plan tamper, WishCheck view-plan and v2.1 end-to-end tests; document that external/relabelled screenshots, OCR and silhouette comparison remain open, and that v2.1 still needs a full clean-room run.
- Add `src/core/sculta/inst-source.ts` to scan persisted Sculta blocks for `inst()` calls and rewrite literal `group=` arguments in place, including omitted root groups, trailing commas, comments and nested argument syntax.
- Add `moveInstances` to the service, Studio actions, tool, CLI (`tim3d move-instances`) and Inspector: move the instance nodes directly in a source group, with replay plus exported-node-path verification, no-op and non-literal-expression rejection, undo/redo, base-part/descendant preservation, and root support from the tool and CLI.
- Add an Inspector Move instances button and inline target field for groups with direct instance nodes, with bilingual labels and a new icon; keep inline rename restricted to instance-free groups.
- Cover instance membership with source-scanner, service, MCP tool, CLI, GLB and real-browser UI tests; document that non-literal `group=` expressions, instance-group rename, group transforms and freeform membership remain open.
- Strip source maps from runtime-only benchmark packages so source text, guide prose and local paths are not shipped; test the exclusion and document it in the clean-room protocol.
- Record the full 14-case v2.1 clean-room baseline: 13 pass, 1 pass-with-warnings, 0 fail, 0 missing, automatedPass 14; all 14 turnaround view plans verified, per-case isolated homes/workspaces and no timeouts.
- Add the bilingual clean-room baseline report and hero/turnaround/mixed-finish contact sheets; document the nested-host `danger-full-access` shell fallback, the reference-only anchor behavior, five mixed external heroes, and the remaining public-network/package-metadata limits.
- Cover the full clean-room method: per-case opaque roots, a bootstrap profile from the source-map-free runtime package, all 14 case sessions completing under the 60-minute cap, and source/GLB spot checks for manual review.
- Document that the clean-room scan found no local checkout or dataset read, but saw public package/CLI metadata and one shell traversal of the shared case-parent (generic sibling plugin files only); formal per-case manual sign-off and a strict public-source blind rerun remain open.
- Add a nested Rhino layer tree to 3DM export alongside the existing flat path-named groups: each group segment becomes a layer, child layers inherit their parent, objects sit on their deepest group layer, and ungrouped/freeform objects stay on the Default layer. Handle a top-level `Default` group collision with a `Default N` fallback and warn when Rhino renames layers.
- Cover nested layer paths, parent ids, object layer indices, duplicate child segment names, a `Default` group collision, NURBS default layers and preserved flat-group ancestor membership; update the 3DM export docs and CLI/tool descriptions.
- Add `translateGroup` to the service, Studio action, MCP tool, CLI (`tim3d translate-group <session> <group> --by x,y,z`) and Inspector: move every base part and instance node in a group subtree by one vector. Base parts use one appended move block; literal `inst()` calls have their `at=` expressions wrapped in a translation comprehension, supporting list, comprehension, variable-list and single-tuple forms.
- Replay and compare every scene node's world-space GLB geometry center and group path before one undoable commit; reject zero/missing targets, non-literal instance groups, unsupported `at=` forms and accidental movement outside the subtree. Group pivot definitions stay in place while center/base-derived origins follow the moved geometry.
- Cover subtree/sibling behavior, base plus instance moves, source forms, failure rollback, undo/redo, CLI/MCP persistence and the browser form; document that group rotation/scale, explicit group-origin transforms and freeform repetition remain open.
- Add `rotateGroup` to the service, Studio action, MCP tool, CLI (`tim3d rotate-group <session> <group> --rotate x,y,z`) and Inspector: rotate base-part-only group subtrees around the group's current origin with Sculta X-then-Y-then-Z degrees. Instance-bearing subtrees are rejected; translation remains available for them.
- Append one move-to-origin / rotate / move-back block per member, replay the candidate, and compare every scene node's world-space center against the same Euler rotation before one undoable commit. Preserve group membership, siblings, volumes and pivot definitions; cover custom-origin rotation, combined-angle order, instance rejection, undo/redo, CLI/MCP and the browser form.
- Add `scaleGroup` to the service, Studio action, MCP tool, CLI (`tim3d scale-group <session> <group> --scale factor|x,y,z`) and Inspector: scale base-part-only group subtrees around the group's current origin with positive uniform or per-axis factors. Instance-bearing subtrees are rejected.
- Append one move-to-origin / scale / move-back block per member, replay, and compare centers plus volumes and membership before one undoable commit; cover per-axis and uniform factors, custom origins, invalid/instance rejection without commit, undo/redo, CLI/MCP and the browser form.
- Add a WishCheck model re-render comparison for verified Studio review sheets: when the view plan matches the current document id/revision/unit, re-render the sheet from the live session (trying the SubD limit-preview variant) and compare decoded pixels. Record `reviewSheet.modelMatch` and a `deliverables.multiview-render` pass/warn/info check.
- Cover a matching sheet, stale-plan skips and a modified sheet re-stamped with a self-consistent plan that warns on model mismatch; document that external unplanned images, label OCR and silhouette comparison remain open.
- Make `renameGroup` rewrite literal `inst()` `group=` arguments together with appended base-part `group()` assignments for the whole descendant subtree; replay and verify every node's mapped path, and reject non-literal instance expressions without committing.
- Enable inline Inspector rename for groups with mesh nodes including instance-bearing groups; add tests for instance-only, mixed and descendant renames, non-literal rollback, undo/redo and the browser form, and update docs.

## [0.3.0] - 2026-12-19

Documentation.

- Replace the ASCII runtime-topology flowchart with source-backed Archify
  architecture and shared-revision sequence diagrams, plus self-contained
  interactive HTML and light/dark SVG exports.
- Add Archify license and notice files; refresh the stated test counts.

Code quality.

- Break the subdivision display/index import cycle, the core/ports type cycle
  and the core/shared contract type cycle.
- Split the StudioView topbar and view-model helpers; add view-model tests.

Wish mode.

- Add the one-shot Wish quick-start instructions, including kernel and finish
  acceptance, a 2048 px hero, short research and silhouette-first vessels with
  a story.
- Add the seven-object Wish field report with an evaluation table, per-wish
  results and screenshots; link it directly from the README.

## [0.2.4] - 2026-12-18

Inspector auto-refit.

- Re-fit the current scene (View all) automatically when the inspector opens
  or closes and changes the viewport width. The viewing direction and target
  stay unchanged; the camera distance follows the new aspect.
- Add browser UI smoke coverage that closes the inspector after zooming and
  verifies the View all framing is restored.
- No geometry, tool or host changes.

## [0.2.3] - 2026-12-18

Inspector-toggle framing fix.

- Preserve the horizontal field of view when the DSH 0.3.0 inspector docks or
  undocks. The camera direction, target and distance stay untouched, so a model
  fitted across the wide stage is no longer horizontally cropped when the
  inspector narrows it.
- Add unit coverage for the horizontal/vertical FOV conversion (152 tests).
- No geometry, tool or host changes.

## [0.2.2] - 2026-12-18

View-all and DSH 0.3.0 viewport sizing fix.

- Size the 3D Studio root to the visible conversation scroll viewport in DSH
  0.3.0. The open inspector no longer stretches the canvas below the fold.
- Make the existing fit action explicit as **View all / 全览**, with a visible
  toolbar label, the `Home` shortcut and an updated operation hint.
- Add browser smoke coverage for the View all control and shortcut.
- Update the English and Chinese READMEs.

## [0.2.1] - 2026-12-18

Documentation and packaging patch.

- Rewrite the Quick start DSH and Node.js requirements in human-readable
  terms; the exact DSH engine range remains in `package.json`.
- Sync the wording to README.zh-CN.md and the DSH community post.
- Repackage the release tarball with the updated README and Chinese README.
- No runtime, geometry, tool or client changes.

## [0.2.0] - 2026-12-18

DeepSeek Harness 0.3.0 compatibility.

- Support DSH 0.3.0-rc.2 and later 0.3.x while retaining 0.2.2-rc.5 and 0.2.x
  support.
- Develop and test against `@deepseek-ai/dsh-tools` 0.3.0-rc.2; widen the
  engine and peer ranges.
- Require DSH Web authentication on `/tim3d/*` under 0.3.0 and declare
  `auth: 'required'` explicitly on the five routes.
- Update React developer tooling to 19.3 for the DSH 0.3.0 Web client.
- Verified the six host tools, the 3D Studio conversation view, shared-session
  tool/Studio mutations and authenticated `/tim3d/*` routes under DSH
  0.3.0-rc.2.
- Document DSH 0.3.0's Node 24.22.3 requirement plus the current remote-host
  and `exec.signal` cancellation limits.

## [0.1.1] - 2026-12-18

Documentation release.

- Restructured README.md and README.zh-CN.md around the live DeepSeek Harness
  workflow: quickstart first, at-a-glance facts, a geometry chooser, a
  Sculta comparison and a goal-based documentation table.
- Added a shared-service architecture diagram and a community showcase pack
  for the DSH "Show Your Plugins!" discussion.
- Documented the WebGL viewport depth-buffer limit for coincident surfaces.
- No runtime or geometry code changes.

## [0.1.0] - 2026-12-18

First public release.

### DeepSeek Harness integration

- Native DSH bundle with a `3D Studio` tab beside Chat and a shared live
  document for the agent and the browser.
- Six agent tools: `tim3d_solid`, `tim3d_nurbs`, `tim3d_subd`, `tim3d_studio`,
  `tim3d_ddg` and `tim3d_fit`.
- Shared revisions, undo/redo and history for agent and human edits.
- Embedded `tim-3d-modeling` skill registration when the host exposes a skills
  service, plus on-demand syntax references.
- Local-only `/tim3d/*` browser routes with same-origin and client-header
  checks.
- Stdio MCP bridge serving the same tool definitions to other MCP clients.

### Geometry

- Exact rational NURBS surfaces with grid interpolation, shared-basis lofts,
  rotation-minimizing sweeps and exact rational surfaces of revolution.
- Control-point, rational-weight and knot-insertion edits; exact curvature,
  continuity, seam and collapsed-boundary inspection; analytic G0/G1/G2 seam
  analysis.
- Semantic Catmull–Clark/Loop subdivision cages with display levels, creases,
  semi-sharp tags, corners, per-vertex limit probes, cage refinement and
  ring-loop insertion.
- Transactional Sculta solids, NURBS-to-Sculta baking, and strict rollback of
  failed solid programs.
- Read-only DDG diagnostics on derived meshes, including topology, curvature,
  cotan Laplacian residuals, boundary seams, boundary-to-surface comparisons
  and bounded containment sampling.
- Analytic silhouette fitting for live NURBS surfaces and SubD cages.

### Studio, export and packaging

- Interactive browser Studio with selection, inspector, NURBS control-point
  drag, isocurves, curvature shading and shared history.
- Export to GLB, exact Rhino `.3dm`, PNG, STEP, STL, OBJ, 3MF and SVG.
- Headless CLI and persisted JSON sessions.
- DSH bundle metadata, localized plugin details, icon, documentation and
  third-party notices.
- GPL-3.0-or-later licensing, built on Sculta (formerly Forma) through the
  published `sculta-3d` package. See
  [docs/PROVENANCE.md](docs/PROVENANCE.md).
