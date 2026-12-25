# Wish reliability

*A product and engineering plan for turning Wish mode from a prompt technique into an acceptance contract.*

The Wish gallery proved that the geometry kernels can build complex, varied objects. It also showed where the product stops: specification defaults live in long, hand-written prompts; acceptance is mostly a watertight check plus a look at one render; the final hero image often needs an external render step; and assembled results are flat lists of named parts rather than structured, editable objects.

The first slice addressed specification defaults, acceptance, and the SubD/NURBS bridges. The second slice adds a versioned evaluation set, an evidence harness, and a concrete finish/deliverable-evidence contract. The third slice started integrating Sculta's native assembly structure. The fourth slice adds an explicit multi-view evidence gate. The fifth slice adds whole-part transforms for NURBS and SubD. The sixth slice records the first full fresh 14-case baseline and exposes a hidden size anchor and workspace-level benchmark visibility. The seventh slice adds editable base-part group membership through the service, tools, CLI and Inspector. The eighth slice adds a four-side front/right/back/left turnaround review sheet. The ninth slice versions the size-anchor contract and re-scores the fresh baseline without the hidden P02 gate. The tenth slice carries native group paths into 3DM as flat Rhino groups with ancestor membership. The eleventh slice adds a structural review-sheet check for multi-view evidence. The twelfth slice adds runtime-only packaging and a one-case repository-free pilot. The thirteenth slice exposes group origins and adds editable group pivots through the service, tools, CLI and Inspector. The fourteenth slice embeds a verifiable view plan in Studio review sheets, verifies it in WishCheck, and requires a named turnaround in dataset v2.1. The fifteenth slice adds instance-node membership editing by rewriting literal `inst()` group arguments through the service, tools, CLI and Inspector. The sixteenth slice records the full 14-case v2.1 clean-room baseline. The seventeenth slice adds a nested Rhino layer tree to 3DM exports. The eighteenth slice adds group-subtree translation through the service, Studio action, MCP tool, CLI and Inspector. The nineteenth slice adds base-part group rotation around the group's current origin. The twentieth slice adds base-part group scaling around the same origin. The twenty-first slice adds a fresh-render pixel comparison for verified review sheets in WishCheck. The twenty-second slice lets `renameGroup` rewrite literal instance-node `group=` arguments together with base-part group assignments; non-literal group expressions and instance-bearing rotation/scaling remain open.

## First slice shipped

### 1. A category contract instead of one more prompt rule

`tim3d_studio(action="reference", topic="wish")` returns a Wish contract with five categories: `general`, `landmark`, `plush`, `mechanical`, and `vessel`. Each category defines:

- defaults that used to be repeated in gallery prompts (scale class, base, exclusions, finish, expected deliverables);
- a fill-in-the-blank prompt template;
- whether the deliverable requires a Sculta solid;
- whether visible NURBS/SubD sources are allowed in the final deliverable;
- what to look for before calling the wish complete.

Category contracts sit in `src/core/wish/categories.ts` and are embedded in the `tim-3d-modeling` skill. They are advisory for modeling and mechanically enforced where possible by WishCheck.

### 2. WishCheck: a read-only acceptance gate

`tim3d_studio(action="check", category=..., prompt=..., path=...)` produces a `tim3d.wishcheck/1` report and optional JSON manifest. It reports:

- visible solids, NURBS surfaces and SubD cages, plus hidden freeform sources;
- source bounds and longest edge (visible solids, NURBS bounds, SubD cage bounds);
- watertightness, non-manifold edges, boundary edges, winding, connected components and degenerate faces for every solid;
- open visible NURBS surfaces and open visible SubD cages;
- whether the current replay accepted an approximate Boolean;
- optional expected document unit and longest-edge target (with a tolerance);
- solid-only delivery readiness (no visible freeform sources and valid solids);
- PASS / WARN / FAIL / INFO items plus a `ready` / `ready-with-warnings` / `blocked` verdict.

WishCheck is document-level. It deliberately does **not** judge likeness, composition, or whether an external finishing step (for example Cycles fur) is present in the GLB. The 3/4 render still has to be inspected by the agent or user; the reference guide tells them to do so.

```text
tim3d_studio action="check" category="landmark" prompt="<original wish>" path="./wishcheck.json"
```

The JSON manifest is written only when `path` is supplied, and the live document, revision history and geometry are never changed. The CLI exposes the same report as `tim3d check`.

### 3. SubD-to-Sculta bridge

`tim3d_subd(action="bake")` turns a semantic SubD cage into a watertight Sculta solid:

- closed cages load their derived mesh directly;
- open cages are solidified using an explicit or automatic thickness;
- tagged and limit-preview cages use the same derived mesh rules as the viewport;
- the source cage stays in the document, hidden by default;
- the generated solid block follows the same strict replay, undo and manifest semantics as the NURBS bake.

This closes the previously documented gap where the workflow guide told agents to bake a SubD cage but the tool surface had no bake action. NURBS and SubD now have a comparable bridge to the solid layer.

### 4. More robust NURBS bake defaults

When NURBS bake is called without a thickness, it now attempts a descending thickness ladder and commits the first watertight result. An explicit thickness keeps its exact value by default; `autoThickness=true` opts into the same retry behavior. Failed attempts are discarded and never enter history. The style of failure that the Sydney Opera House shells exposed — "inverts offset faces / self-intersects" — now produces a usable smaller-thickness fallback when thickness is omitted, or a clear error that carries the failing thickness when it was explicitly requested.

### 5. Automated checks

- `tests/bridge.test.ts`: closed/open SubD bake, explicit NURBS auto-thickness fallback.
- `tests/wish.test.ts`: empty-scene blocking, watertight pass, multi-component reporting, open-NURBS warnings, category solid-only gating, unit/size checks, manifest writing and non-mutation.
- MCP bridge coverage for the new `check` action and SubD bake action.

## Second slice shipped: evidence and finish boundary

WishCheck now records optional `caseId` and finish evidence:

- `finishStage` is one of `unspecified`, `studio`, `external`, or `mixed`; external/mixed finishes require a `finishNote` to state what the render contains that the GLB does not.
- `renderPath` and `exportPath` are recorded with existence, byte size, mtime and freshness relative to the current document. Missing or empty files fail; stale files warn. The live document is never changed.
- The reference guide and the Wish contract describe the distinction explicitly: a hero image with Cycles fur is not evidence that the GLB contains fur.

The fixed benchmark is in [`docs/wish-eval/wishes.v2.1.json`](wish-eval/wishes.v2.1.json) (v2, v1.1 and v1 remain archived) with a runbook in [docs/wish-eval/README.md](wish-eval/README.md). It contains 14 cases across all five categories, with size anchors, minimum solid gates, finish/evidence requirements and manual-acceptance checklists. The manifest harness is `tim3d eval` (CLI), which validates a dataset, matches manifests by `caseId`, checks the automated gates, and reports pass / pass-with-warnings / fail / missing / invalid. It does not run an LLM and cannot replace visual review. The first full fresh 14-case run is recorded in [`docs/wish-eval/baseline-v1.1-fresh.md`](wish-eval/baseline-v1.1-fresh.md): **12 pass, 1 pass-with-warnings, 1 fail** under the old contract (P02 failed a 455 mm size anchor absent from its prompt), with P01 requiring a timeout/resume and a non-read-isolated workspace. Dataset v2 removes that hidden size gate; its [rescore of the same manifests](wish-eval/baseline-v2-rescore.md) is **12 pass, 2 pass-with-warnings, 0 fail, automatedPass 14** without a new model run. Dataset v2.1 adds the required runtime-stamped turnaround view plan; the full clean-room run is now recorded in [`docs/wish-eval/baseline-v2.1-clean.md`](wish-eval/baseline-v2.1-clean.md): **13 pass, 1 pass-with-warnings, 0 fail, automatedPass 14**, while the older manifests predate the embedded plan. The earlier audit in [`docs/wish-eval/baseline-v1.md`](wish-eval/baseline-v1.md) remains as a hybrid 13-historical-plus-M02 report. It also exposed that multi-component warnings were too broad; grouped detail parts are now reported as informational.


## Third slice shipped: native assembly surface

Sculta already had `group()`, `inst()`, `array`/`pattern_linear`/`pattern_radial`, transforms and deterministic `rand` scatter. The gap was that Tim 3D flattened the result, could not show its structure, and did not preserve the hierarchy on export. This slice surfaces that native structure instead of creating a second scene graph:

- The GLB scene reader retains group paths, mesh nodes and shared-mesh instances while still flattening geometry for display. `StudioSnapshot.assembly` carries the same facts.
- The Objects panel has an Assembly section, `tim3d_studio(action="inspect")` reports groups/shared meshes, and `WishCheck` records assembly groups, visible mesh nodes, instance nodes and shared meshes. Overall bounds now include instanced geometry. Named base-solid counts remain separate.
- For scenes with only visible Sculta solids, GLB export uses Sculta's native scene export and preserves groups, node names and shared-mesh instances. Mixed scenes with visible NURBS/SubD fall back to the unified flat GLB and carry an explicit warning.
- A new `assembly` reference topic, plus Workflow/Wish guide links, gives recipes for groups, instances, patterns, placement and scatter. `tim3d_solid` also points to it.

At that point NURBS/SubD transforms were still separate (see the fifth slice); freeform instancing, a visual group editor, 3DM group hierarchy and instance-aware `minVisibleSolids` semantics remain open. Automated coverage includes the native group/instance snapshot, WishCheck bounds and GLB preservation.


## Fourth slice shipped: multi-view evidence

The finish contract now has a separate multi-view review file in addition to the 3/4 hero:

- `tim3d_studio(action="check")` accepts `multiviewPath`; CLI uses `--multiview`. WishCheck records existence, size, mtime and freshness and fails if the multi-view path overlaps the hero render or export path. The report records `finish.multiview`.
- Dataset v1.1 adds `requireMultiviewEvidence`; it requires a labeled multi-view review sheet (front/right/top/iso quad, 2048 px) while keeping v1 intact for archived manifests. `tim3d eval` enforces the new requirement.
- Default Wish deliverables now include the labeled multi-view PNG. The Workflow/Wish guides and eval runbook instruct producing it separately from the 3/4 render.
- The 13 historical gallery sessions were re-audited against v1.1 with new labeled quad sheets; the automated score did not change (10 pass, 3 pass-with-warnings, 1 missing).

The gate verifies file evidence, not image content: the quad preset does not include a true back/left view, and silhouette comparison is still future work. The eighth slice below adds a separate four-side turnaround; the eleventh slice adds a structural review-sheet check, while semantic view/label validation remains open.


## Fifth slice shipped: freeform object transforms

`tim3d_nurbs` and `tim3d_subd` edit ops now accept `op="transform"` with optional `translate`, `rotateDeg`, positive `scale` and `pivot`. Scale is applied first, then rotation (right-handed X, then Y, then Z), then translation, all about the pivot. The default pivot is the control-net/cage bounding-box center; pass `[0,0,0]` to use the world origin. NURBS surfaces are transformed exactly (knots and weights unchanged); SubD cages transform while preserving topology and tags. The whole edit call is atomic and undoable.

The transform fields are part of both tool schemas and are documented in the NURBS, SubD, Assembly and Workflow guides. Tests cover the expected affine result, explicit pivots, rotation order, topology/tag preservation and invalid input rollback.

Still missing: freeform repetition/instancing, membership in the Sculta scene tree or an editable group UI, transform handles in the Inspector, 3DM grouping, and a decision on counting instance copies in `minVisibleSolids`.


## Sixth slice shipped: the first full fresh baseline

All 14 fixed prompts were run in new isolated headless sessions with the plugin built from commit `614a408`. The evaluator re-rendered and checked the final sessions; results were **12 pass, 1 pass-with-warnings and 1 fail**. P02 failed only because its 455 mm target is absent from the prompt, P01 timed out at 40 minutes and completed after a 73.6-minute resumed session, and the agents could read repository artifacts, so this is fresh but not clean-room. The report and contact sheets are in [`docs/wish-eval/baseline-v1.1-fresh.md`](wish-eval/baseline-v1.1-fresh.md). The old hybrid audit remains in `baseline-v1.md`.

## Seventh slice shipped: editable base-part group membership

The native Sculta scene now has first-class editing surfaces instead of only read-only group evidence:

- `tim3d_studio(action="setSolidGroup", part=..., group=...)` moves a named Sculta base part to a native group path; `group=""` returns it to the scene root. `tim3d_studio(action="renameGroup", from=..., to=...)` rewrites a group prefix for all named base parts below it and preserves descendant suffixes.
- Both operations append normal Sculta `group(...)` blocks. Sculta's last-call-wins membership semantics prevent duplicate base nodes, and every edit remains code-visible, transactional, undoable and exportable. Neither operation moves NURBS/SubD sources.
- CLI commands mirror the tool: `tim3d group <session> <part> --group <path>` and `tim3d rename-group <session> <from> <to>`.
- The Objects panel exposes a per-solid Group selector plus a New group form. Assembly group rows support inline rename when the group contains only base solids. Groups containing `inst()` instance nodes are explained as code-managed and are not offered for inline rename.
- Validation reports unknown parts, invalid paths, no-op moves, target collisions and self-nested renames. The tool also warns when moving the base node of a shared-mesh part leaves the instance copies in their existing groups. Renaming does not recreate group `pivot=` overrides.
- Coverage includes service, Studio-action, GLB, MCP and CLI tests, plus a real-browser group-editing flow in the UI smoke test.

At that slice, instance-node membership, group pivot editing in the Inspector and freeform grouping/instancing remained open; group pivots are addressed in the thirteenth slice and instance membership in the fifteenth, while freeform grouping/instancing remains open. 3DM grouping is addressed in the tenth slice. Clean-room isolation remains planned work; the hidden size anchor is addressed in the ninth slice.

## Eighth slice shipped: four-side turnaround review sheets

The preview renderer now supports `view="turnaround"`, a 2×2 review sheet of the front, right, back and left views:

- [Sculta's single-view previews](https://github.com/wrong-nebula/sculta) are rendered into four labeled panels and composed into one PNG with a dependency-light 8-bit PNG reader/writer. The sheet is 2048×2048 for a 2048 request and includes true back and left coverage that the F/R/T/ISO quad lacks.
- `tim3d_studio(action="render", view="turnaround", labels=true)` and `tim3d_studio(action="export", format="png", view="turnaround", ...)` work in preview/export paths; CLI uses `--view turnaround`; the browser export menu adds a "PNG · turnaround review" item and downloads with a `-turnaround` filename suffix.
- The Wish guide, category defaults and eval runbook now accept the turnaround as multi-view evidence alongside the quad. At that point WishCheck performed file-level evidence checks only; this slice improves the camera coverage of that evidence, not its semantic validation. The eleventh slice adds structural review-sheet diagnostics.
- Coverage includes PNG round-trip/composition tests, service and CLI turnaround tests, schema checks, and a browser export-menu check.

The eleventh slice adds a structural review-sheet check; semantic verification of the actual views and labels, silhouette comparison, and requiring a named turnaround in a future dataset version remain open.

## Ninth slice shipped: version 2 size-anchor contract

Dataset v2 keeps the v1.1 prompts, categories, manual acceptance items and required labeled multi-view evidence, but distinguishes required size anchors from reference-only gallery values:

- `expected.maxDimensionRequired` defaults to true. `G04`, `P01`, `P02` and `V01` set it to false because their prompts do not pin a scale.
- `tim3d eval` skips automated target checks for reference-only anchors, records `dimensionAnchor: "reference-only"` in outcomes, and lists those anchors in the text summary. Required anchors keep the existing target and tolerance checks.
- The eval runbook now instructs evaluators to omit `expectedMaxDimension` for reference-only anchors (or treat it as reference-only), so future manifests do not turn optional gallery sizes into target failures.
- Re-scoring the 14 v1.1 fresh-session manifests produces **14/14 present; 12 pass, 2 pass-with-warnings, 0 fail; automatedPass 14**. P02 changes from fail to pass-with-warnings; its old manifest still carries the 455 mm `dimensions.expected` warning because that check was generated under v1.1.
- No new model sessions were run, so this corrects the hidden size gate in the benchmark contract but does not make the result clean-room. P01's timeout/resume, workspace visibility and manual acceptance remain open.

See the [v2 rescore report](wish-eval/baseline-v2-rescore.md) for the method and caveats.

## Tenth slice shipped: 3DM group paths

The `.3dm` export now carries the native Sculta grouping into Rhino:

- Each assembly group path becomes a flat Rhino group named by that path (for example `roof` and `roof/panels`). Rhino groups cannot nest, so the full path is the hierarchy.
- Every exported Sculta mesh node is added to its own group and to each ancestor group. Shared-mesh instance nodes receive the same treatment because they are named mesh nodes with a group path.
- The existing `tim3d_studio` export route, CLI and browser 3DM export use the same exporter, so no new flag is needed. NURBS surfaces and SubD meshes remain ungrouped because they are not members of the Sculta group tree.
- Group-table and membership round-tripping is covered by a test that reads the written `.3dm` back through OpenNURBS.

Instance-node membership editing, freeform grouping/instancing, and a nested Rhino layer tree remain open at this slice. Group pivots are addressed in the thirteenth slice and instance membership in the fifteenth.

## Eleventh slice shipped: review-sheet structure check

WishCheck now performs a content-level structural check on a supplied multi-view PNG when the host can read the file:

- It reads the image through the optional file port, decodes it with the in-repo 8-bit PNG helper, and records a `finish.multiview.reviewSheet` report.
- The check requires a square, even-dimensioned, half-splittable image at least 512 px on an edge, four non-blank panels and label-like marks near each panel's upper-left corner. A structured sheet records PASS; a mismatch records a WARN (`deliverables.multiview-content`), which is advisory in the current contract.
- Panel thumbnail distinctness is recorded for diagnostics but is not required, so a rotationally symmetric object with four legitimate, visually similar views still passes the structure check.
- The check still does not prove that the panels are specifically F/R/T/ISO or F/R/B/L views or that labels are semantically correct; that remains a manual visual review. Hosts without file reads report the content as uninspected.
- Tests cover labeled turnaround sheets, labeled single views, blank/malformed images, and the end-to-end WishCheck evidence section.

## Twelfth slice shipped: runtime-only package and clean-room pilot

The clean-room path now has a reproducible runtime packaging step and a validated one-case pilot:

- `npm run pack:runtime -- --out <dir>` builds a tarball containing only the built CLI/host/client/MCP bundles, locale, notices and the DSH patch. Its file list is checked against `docs/`, `src/`, `scripts/`, `tests/` and `.qa/`; the normal checkout package still ships docs and examples.
- The pilot used a separate `DSH_HOME`, profile, `HOME`, workspace and state/export directories outside the checkout, with a temporary credential copy and a minimal environment. The repository path was absent from cwd, home, package and environment.
- Fresh G02 under v2 passed the evaluator-side checks (`1/1 pass`, verdict `ready`) with a 2048 px labeled quad; its logs contained no checkout path or dataset-file name, though the run directory used the G02 label. The run took 197.4 s and 67 tool calls, with one failed `bash` call because the harness itself was nested under a sandbox that denied recursive `sandbox-exec`.
- The pilot is not the full clean-room baseline. The repository is still present on the machine, network access remains, and the pilot had no working inner shell. See the [pilot report](wish-eval/baseline-v2-clean-pilot.md) and [clean-room protocol](wish-eval/clean-room.md).

## Thirteenth slice shipped: editable group pivots

Group origins are now both visible and editable, without reopening the membership rules:

- The GLB scene reader records each group node's world origin and the snapshot exposes it in document units. `inspect`, `tim3d_studio` text and the WishCheck assembly section report group origins; the Objects panel shows non-zero pivot origins next to the group.
- `tim3d_studio(action="setGroupPivot", group=..., pivot=...)` appends a membership-neutral `group(path, [], pivot=...)` block. `"origin"` clears the override; `"center"` and `"base"` resolve from descendant world bounds; `[x,y,z]` or `"x,y,z"` sets a world point. The CLI form is `tim3d group-pivot <session> <group> --pivot origin|center|base|x,y,z`.
- Pivot-only calls work for groups containing `inst()` instance nodes: membership, child groups, child pivots, instance nodes and world-space geometry all stay in place. Parent pivots preserve descendant group structure and child pivots. Only the exported group origin (and its local translation relative to the parent) changes.
- The Inspector adds an inline pivot editor on every assembly group row: origin, bounding-box center, bounding-box base, or a custom world point. Inline rename eligibility still excludes instance-bearing groups; pivot editing does not.
- Coverage includes service tests for leaf, parent and instance-only pivots, membership/bounds preservation, undo, validation, Studio action, CLI, MCP, snapshot/WishCheck origins, plus a real-browser pivot flow in the UI smoke test.

This closes group-pivot editing and read-only group-origin evidence. Instance-node membership editing is addressed in the fifteenth slice; group transforms and freeform repetition remain open.

## Fourteenth slice shipped: view plans and required turnaround evidence

Review-sheet evidence now carries its own view semantics, and the benchmark can require the stronger turnaround sheet:

- The preview renderer stamps every labeled or unlabeled quad/turnaround review PNG with a PNG `tEXt` view plan: schema, sheet kind, canonical ordered views and labels, label/transparency flags, sheet size, document id/revision/unit, yaw and a SHA-256 digest. The digest covers the canonical plan fields and the decoded RGBA pixels, so swapping or editing the image invalidates the embedded plan. Single-view PNGs and ordinary renders are not stamped.
- `analyzeReviewSheetPng` now records `viewPlanStatus` (`verified` / `invalid` / `missing`) and the parsed plan. WishCheck adds a `deliverables.multiview-viewplan` check: verified plans pass, identity/revision/label mismatches warn, invalid plans warn, and unstamped sheets fall back to the old structural-only heuristic with an info note. Structural and view-plan checks are independent.
- Dataset v2.1 keeps every v2 prompt, category, anchor, tolerance and manual acceptance item but sets `requirements.requireTurnaroundEvidence`. `tim3d eval` now fails a case unless the manifest contains a verified F/R/B/L turnaround plan: canonical views and labels, labels rendered, no yaw, matching document id/revision/unit, a fresh file and the four-panel structural check. A quad or an unstamped sheet reads as a required-turnaround failure.
- Default Wish deliverables and guidance now name the labeled F/R/B/L turnaround instead of either quad or turnaround. The old v2 dataset still accepts a quad; the new default and v2.1 make the stronger evidence the normal path.
- Coverage includes SHA-256 vectors, PNG tEXt insertion/replacement, stamped quad/turnaround plans, pixel-binding tamper detection, JSON-plan tamper detection, WishCheck plan checks, v2.1 dataset validation and an end-to-end v2.1 pass/fail test with real generated sheets.

This verifies the rendered view order, label mapping, document revision and pixel identity for Studio-rendered review sheets. It is not OCR of arbitrary screenshots: unstamped external images still rely on manual review, and silhouette comparison remains open. A full clean-room baseline under v2.1 is recorded in [the clean-room baseline report](wish-eval/baseline-v2.1-clean.md).

## Fifteenth slice shipped: editable instance membership

Instance nodes generated by `inst()` can now move between groups without rewriting the model by hand:

- `src/core/sculta/inst-source.ts` scans Sculta blocks for `inst()` calls whose group is a literal string (or omitted, meaning the scene root) in the exact source group. It replaces that `group=` value, or inserts a new argument when absent, while preserving comments, strings, nested argument syntax, trailing commas and all other source text.
- `tim3d_studio(action="moveInstances", from=..., to=...)`, the service, and `tim3d move-instances <session> <from> <to>` move the instance nodes currently directly in the source group. Both paths accept `""` for the scene root. All copies produced by a rewritten call move together; base parts, descendant groups and other groups stay untouched. The source block is edited in place and the edit is one undo step.
- Before committing, the candidate is replayed and its exported node paths are compared with the original instance nodes. If a call uses a non-literal group expression, its nodes cannot be moved automatically and the edit is rejected without a partial commit.
- The Objects panel adds a Move instances action to group rows that hold direct instance nodes, with an inline target path. Inline rename still applies only to groups without instance nodes; group pivots remain editable on both. The new action's icon and bilingual labels explain that only direct nodes move and that an empty path returns to the scene root.
- Coverage includes source-scanner tests (comments, strings, omitted groups, root and non-root calls, trailing commas, exact-group matching), service tests with singleton and multi-copy instances, base parts and descendant groups, validation and rollback, undo/redo, GLB verification, MCP tool, Studio action and CLI persistence, plus a real-browser Inspector flow.

This closes instance-node membership editing for literal `inst()` group arguments. It does not make instance groups renameable through `renameGroup`, does not cover non-literal group expressions, and does not provide a root-instance row in the Inspector; those cases remain tool/CLI or manual source edits. Source-path pivot overrides stay with the old path, while an existing target keeps its own pivot; a new target starts with the default origin. Group transforms and freeform repetition remain open.

## Sixteenth slice shipped: the full v2.1 clean-room baseline

The benchmark gap is now closed for the current 14 prompts:

- Built the runtime-only package at commit `cbc6a5a` with no docs, source, scripts, tests, `.qa/` or source maps, installed it into a private DSH profile, and copied that clean home/profile once per case. Each case ran under an opaque `r01`–`r14` root with its own workspace, state and export tree; prompts and case ids stayed evaluator-side.
- All 14 sessions completed under DSH 0.3.0-rc.2, `deepseek-official/deepseek-flash`, `reasoningEffort=max`, four concurrent workers and a 60-minute per-case cap. There was no timeout or resume. Because recursive `sandbox-exec` was unavailable on this host, the child shell used `danger-full-access`; repository paths were absent from the cwd, home, profile, PATH and environment, but OS-level read denial and network isolation remain absent.
- The evaluator produced an iso hero, a separate labeled F/R/B/L turnaround with a verified embedded view plan, a GLB and a v2.1 WishCheck report for every session, supplying size targets only for prompts that require one. All 14 review sheets were structured and `viewPlanStatus=verified`. Results: **13 pass, 1 pass-with-warnings, 0 fail, 0 missing, 0 invalid, automatedPass 14**. The one warning was L01's torus segment clamps.
- Reference-only anchors behaved as specified: without repository access, four unpinned cases chose 174.2 mm (G04), 324.3 mm (P01), 326.9 mm (P02) and 212 mm (V01).
- The working shell let agents explore external finishing. Five agents declared `finishStage=mixed` and produced external G02, P01, P02, V01 and V02 heroes (Cycles/Blender); the automated benchmark still evaluates standardized Studio renders and a studio finish stage, so those external looks are shown separately on the mixed-finish contact sheet and are not in the evaluated GLB.
- No agent session or log contained the local checkout path or read the local dataset. M01 saw the CLI help's `docs/wish-eval/wishes.v2.1.json` path and V01 read the runtime package's public GitHub URL, but neither accessed the checkout or dataset. V01 also grepped the shared case-parent directory and matched generic installed plugin files, including sibling installs; it did not read sibling prompts, state or DSH session logs. Network access and the enumerable shared parent remain strict-blindness limits.
- Coverage includes the committed bilingual [baseline report](wish-eval/baseline-v2.1-clean.md), [Chinese report](wish-eval/baseline-v2.1-clean.zh-CN.md), three contact sheets, the [clean-room protocol](wish-eval/clean-room.md), and the runtime-package source-map test. Local evidence is under `.qa/wish-eval-clean-full/` and is intentionally not committed.

This closes the full clean-room baseline gap. Formal per-case `manualAcceptance` sign-off, a network-isolated/public-source blind rerun, and semantic verification of external finishes remain separate work.

## Seventeenth slice shipped: nested Rhino layers

The `.3dm` export now carries the group hierarchy twice:

- Each native Sculta group path still becomes a flat Rhino group named by its full path, and each Sculta mesh node joins every ancestor group. Existing group-based workflows are unchanged.
- The exporter also builds a nested Rhino layer tree from the same paths: every group segment is a layer, each child is parented to the preceding layer (Rhino full paths use `::`), and each Sculta mesh sits on its deepest group layer. Ungrouped and freeform objects stay on the default layer.
- The scene default layer is named `Default` unless a top-level group already uses that name, in which case the next free `Default N` is used. The exporter warns if Rhino renames a requested layer or if layer creation fails; flat groups still export independently.
- The existing tool, CLI and browser 3DM export routes use the same exporter, so no new flag or control is required.
- Coverage includes nested layer paths and parent ids, object layer indices, a `Default` group-name collision, duplicate child names under different parents, a NURBS sheet remaining on the default layer, and preservation of flat groups plus ancestor membership.

This closes the nested Rhino layer tree gap. NURBS/SubD parts still have no group membership and remain on the default layer; group rotation/scale, explicit origin transforms and freeform repetition remain open.

## Eighteenth slice shipped: group-subtree translation

`translateGroup` is the first group transform:

- `tim3d_studio(action="translateGroup", group="hall/roof", by=[0,0,10])` and `tim3d translate-group <session> <group> --by x,y,z` translate every base part and instance node at or below that group by one vector. Sibling groups keep their positions.
- Base parts move through one appended `part = part | move(dx, dy, dz)` block. Literal `inst()` calls under the subtree have their `at=` expressions wrapped in a translation comprehension; list, list-comprehension, variable-list and single-tuple forms are supported. Calls with non-literal `group=` expressions are rejected rather than partially moved.
- Before one undoable commit, the candidate is replayed and each scene node's world-space GLB geometry center and group path are compared with the before state. This rejects missed target nodes, unsupported expressions and accidental movement of nodes outside the subtree; group membership must be unchanged.
- Group pivot definitions are not rewritten. Derived `center`/`base` origins follow the moved geometry, while explicit origins keep their coordinates. The Inspector Assembly row exposes the action as a four-way arrow with X/Y/Z fields; MCP, CLI and the Studio action share the service path.
- Coverage includes subtree/sibling behavior, base-part plus instance moves, list/comprehension/variable/tuple `at=` forms, non-literal group rejection, no-commit validation, undo/redo, group-origin semantics, CLI persistence, MCP and the browser form.

This delivers group-subtree translation but not the whole group-transform item: rotation/scale, explicit group-node origin movement, freeform repetition/instancing and the `minVisibleSolids` instance-count decision remain open.

## Nineteenth slice shipped: base-part group rotation

`rotateGroup` adds the next group transform:

- `tim3d_studio(action="rotateGroup", group="rig/frame", rotateDeg=[0,0,90])` and `tim3d rotate-group <session> <group> --rotate x,y,z` rotate the base parts in a group subtree around the group's current origin. Sculta applies X, then Y, then Z in degrees.
- Instance-bearing subtrees are rejected explicitly; they need composed per-instance rotations that the source rewriter cannot read reliably. Translation remains available for those groups.
- The edit is one appended block per member: `move(-origin) | rot(x, y, z) | move(origin)`. Before one undoable commit, the candidate is replayed and every scene node's world-space GLB geometry center is checked against the same Euler rotation around the preserved group origin. Siblings and group membership must not change; volumes stay unchanged and pivot definitions are not rewritten.
- The Inspector Assembly row exposes a Rotate form (θX/θY/θZ) only for base-part-only groups. MCP, CLI and the Studio action share the service path.
- Coverage includes rotation around a custom group origin, sibling isolation, explicit pivot preservation, combined-angle order, volume preservation, instance rejection with no commit, undo/redo, CLI persistence and the browser form.

This closes base-part group rotation. Rotation of instance-bearing subtrees, group scale, explicit group-origin transforms, freeform repetition/instancing and the `minVisibleSolids` instance-count decision remain open.

## Twentieth slice shipped: base-part group scaling

`scaleGroup` completes the base-part group-transform trio with translation and rotation:

- `tim3d_studio(action="scaleGroup", group="rig/frame", scale=[2,1,1.5])` and `tim3d scale-group <session> <group> --scale factor|x,y,z` scale the base parts in a group subtree around the group's current origin. A scalar factor is uniform; a three-component factor is per-axis; all factors must be positive.
- Instance-bearing subtrees are rejected explicitly. Translation remains available for those groups; rotation/scaling need per-instance source composition that the rewriter does not support.
- The edit is one appended block per member: `move(-origin) | scale(sx, sy, sz) | move(origin)`. Before one undoable commit, the candidate is replayed and every scene node's world-space GLB geometry center is checked against the same scale around the preserved group origin. Siblings and group membership must not change; pivot definitions are not rewritten. Tests also confirm that volumes scale by the factor product.
- The Inspector Assembly row exposes a Scale form (sX/sY/sZ, default 1) only for base-part-only groups. MCP, CLI and the Studio action share the service path.
- Coverage includes per-axis factors around a custom pivot, volume scaling, sibling/membership isolation, uniform factors, invalid-factor and instance rejection without commit, undo/redo, CLI persistence, MCP and the browser form.

This completes base-part group translation, rotation and scaling. Rotation/scaling of instance-bearing subtrees, explicit group-origin transforms, freeform repetition/instancing and the `minVisibleSolids` instance-count decision remain open.

## Twenty-first slice shipped: review-sheet model re-render verification

WishCheck now checks that a Studio review sheet still matches the current model, not only that its embedded plan is self-consistent:

- When the embedded view plan is verified and its document id/revision/unit match the current document, and the image is structurally readable and at most 4096 px, the service re-renders the sheet from the live session using the plan's kind, width, labelsRendered, transparent and yawDeg settings, then compares decoded RGBA pixels with the supplied file.
- For documents with visible SubD parts, it also tries the global `limitPreview` render variant because that option is not part of the plan; either matching variant counts as a match.
- `deliverables.multiview-render` reports pass on a match, warn when a self-consistent plan decodes to pixels that differ from the current model, and info when comparison is skipped (missing/invalid plan, document mismatch, unreadable structure, >4096 px, or render error). The result is stored as `finish.multiview.reviewSheet.modelMatch` in the manifest.
- A stale plan whose revision differs skips the comparison, but the existing view-plan revision warning remains. Unplanned external images, label OCR and silhouette comparison remain outside the check.
- Coverage includes a matching Studio sheet, a stale-plan skip, a tampered sheet re-stamped with a self-consistent plan that warns on model mismatch, and a SubD limit-preview sheet variant.

This strengthens multi-view evidence with a model-pixel check while keeping arbitrary external-image semantics, label OCR and silhouette comparison as separate work. The recorded 14-case clean-room baseline predates this check and was not rerun for it.

## Twenty-second slice shipped: instance-aware group rename

`renameGroup` now renames a whole group subtree for base parts and instance nodes:

- Base parts under the old path get appended `group()` assignments under the new path. Literal `inst()` calls under the old path have their `group=` arguments rewritten in place, including calls in descendant groups. One revision remains undoable.
- The candidate is replayed and every scene node's resulting group path is compared with the old-to-new mapping. Non-literal instance `group=` expressions are not editable automatically and reject the whole rename without committing; target collisions, self-nesting, non-existent groups and empty groups keep their existing errors.
- Instance-only groups, mixed base/instance groups and descendant suffixes are covered. Group pivot overrides still stay with the old path, as with base-only renames.
- The Inspector's inline rename is now offered for any group with mesh nodes, including instance-bearing groups. `moveInstances` still handles direct instance membership changes; the tool, CLI, Studio action and UI share the same service path.
- Coverage includes instance-only and parent renames, mixed base/instance renames, source rewrites, non-literal rejection with no commit, undo/redo and the browser rename form.

This closes the instance-group rename limitation. Non-literal `group=` expressions remain source-level work, and instance-bearing rotation/scaling, freeform repetition and deeper external-image semantics remain open.

## Planned next slices

These are intentionally outside the current slice:

1. **Finish the release gate around the recorded baseline.** The full v2.1 clean-room automated run is recorded (13 pass, 1 pass-with-warnings, 0 fail, automatedPass 14) with per-case roots, a working shell and no timeouts. Remaining work is formal per-case `manualAcceptance` sign-off (including the five mixed external heroes), and optionally a stricter blind rerun with package metadata stripped or network isolated.
2. **Freeform assembly and instance semantics.** Whole-part NURBS/SubD transforms now exist, group membership, naming and pivots are editable through the service, tools, CLI and Inspector (including renames of literal instance-node groups), instance nodes can move between groups through `moveInstances`, group subtrees can be translated through `translateGroup`, base-part-only subtrees can be rotated/scaled through `rotateGroup`/`scaleGroup`, and 3DM carries flat path-named Rhino groups with ancestor membership plus a nested layer tree. Remaining work is freeform repetition/instancing, rotation/scaling of instance-bearing subtrees and explicit origin transforms, and deciding whether `minVisibleSolids` should count instance copies as separate solids. The native Sculta group/instance/pattern surface already exists.
3. **Visual evidence depth.** Studio review sheets carry a verified, pixel-bound view plan, WishCheck records it and now re-renders verified sheets from the current document for a pixel comparison, dataset v2.1 requires a named F/R/B/L turnaround, and the full v2.1 clean-room baseline has verified plans for all 14 cases. Remaining work is semantic verification of arbitrary external images/screenshots (beyond Studio provenance), label OCR, and optional silhouette comparison. The old v1.1/v2 baselines remain archived.
4. **Kernel limits that remain real.** NURBS surfaces are still untrimmed tensor-product patches. Sculta boolean approximation can still occur and is surfaced as a warning, not repaired. The Viewport still has the z-fighting limit for coincident decal shells. These are known boundaries, not regressions.
5. **A first-class native finish stage (optional strategic bet).** Current contract labels external finishing rather than embedding it. If Studio-native hero parity becomes a product goal, integrate a finish/material stage rather than hiding external work in a companion script.

> **v0.4.0 status:** the first structured handoff now ships as the `pov` export: a render-ready POV-Ray 3.8 scene generated from the same GLB, with per-export NURBS tessellation and explicit finish-stage docs. It is intentionally still an external handoff; POV-Ray is not bundled or invoked. The native finish/material stage above remains future work. See [Offline finish with POV-Ray](POVRAY.md).

## The rule that every new Wish feature should preserve

A Wish result must be reconstructible from evidence: the category, the model, the acceptance report and the deliverable paths. A nice hero image alone is not an acceptance result, and a rendered finish must not be presented as an asset of the GLB if it is not actually in the GLB.
