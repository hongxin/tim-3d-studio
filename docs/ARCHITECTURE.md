# Architecture

Tim 3D Studio is one DeepSeek Harness (DSH) bundle with two halves:

- a **host plugin** that registers seven agent tools and `/tim3d/*` routes, and
- a **client module** that adds a `3D Studio` tab to the conversation view ring.

Both halves call the same `StudioService`, which wraps the platform-neutral `StudioCore` and owns the persisted scene document. That shared service is why an agent edit and a human edit are the same operation, with the same revision and undo history.

## Runtime topology

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/runtime-topology-dark.svg">
  <img src="assets/runtime-topology-light.svg" alt="Tim 3D Studio runtime topology" width="100%">
</picture>

Both the DSH agent tools and the browser enter the same `StudioService`. The service extends the platform-neutral `StudioCore`; persistence, Sculta and rhino3dm enter through the document, file and engine ports. The browser crosses guarded `/tim3d/*` routes; headless sessions still get the tools. [Open the interactive diagram](architecture/runtime-topology.html) · [source](architecture/runtime-topology.architecture.json). Generated with [Archify](https://github.com/tt-a1i/archify); the light and dark SVGs are the static exports. The interactive version's cards cover the optional hosts, the embedded skill and rhino3dm.

The browser never imports the host service. The only contract between the two halves is `src/shared/contract.ts` and the HTTP routes in `src/host/routes.ts`.

## Core, ports and hosts

`StudioCore` (`src/core/studio/service.ts`) owns the document, undo/redo, NURBS/SubD operations, Sculta replay, snapshots and export byte generation. It imports no `node:*` module, no `Buffer`/`process` global and no engine loader.

Three ports (`src/ports/studio.ts`) separate the core from its host:

- **`StudioDocumentStore`** — read/write/quarantine session JSON.
- **`StudioFileHost`** — default target, relative-path resolution, parent directory and byte writes.
- **`StudioEngineHost`** — loaders for Sculta and rhino3dm.

The Node host (`src/service/studio-service.ts` + `src/service/studio-node-ports.ts`) supplies fs/path and the installed WASM packages. The same core is exercised with in-memory ports in tests, and a browser-platform bundle check guards against accidental Node imports.

The host plugin (`src/host/index.ts`) creates one service, registers the tools, mounts `/tim3d/*` on the DSH web server when one is present, and registers the embedded `tim-3d-modeling` skill when the host exposes a skills service. Headless sessions still receive the tools; only the browser UI requires the Web server.

## Document model

`src/core/document.ts` defines `SceneDocument`:

- `version` (currently 3), `id`, `sessionId`, `title`, `unit`, `revision`, `createdAt`, `updatedAt`;
- `surfaces`: ordered NURBS parts, each with a stable id, name, exact surface, material, visibility, generator and timestamps;
- `subdivisions`: semantic face-vertex cages, each with id, name, scheme, cage, display level, tags, material, visibility, generator and timestamps;
- `features`: named semantic features; the first slice is a NURBS iso-line bound to a stable surface id;
- `intents`: versioned design requirements with an exact probe, a typed range and an optional explicit approval record;
- `sculta`: persistent Sculta-Pipe blocks plus base64 assets for `insertAsset`/`load`;
- `history`: revision entries with actor, action, label and timestamp.

Version-1 documents migrate by adding an empty `subdivisions` array; version-2 documents migrate by adding empty `features` and `intents` arrays. The document stays semantic in all three layers: NURBS control nets, SubD cages and Sculta programs are the sources of truth; meshes, curvature arrays and limits are caches or derived views. Design features and intents sit one level above those geometric sources and are preserved by the same revision/history path.

Sculta state is stored as **programs, not only meshes**. Replaying the named blocks against a fresh Sculta engine reconstructs solids, scalar variables and asset references. Undo restores program state as well as geometry.

## Design intent layer

`src/core/intent/engine.ts` is the first design-intent slice. A `DesignFeature` names a surface iso-line by stable surface id and normalized parameters; a `DesignIntent` binds a typed requirement (`atMost`/`atLeast` on a metric) to an exact probe. Supported probes are `surface-min-radius` (the existing exact surface-quality sampler) and `feature-profile` (min/max/start/end/rise/local extrema/centerDrop on sampled exact NURBS iso-lines). The vocabulary lives in `src/shared/intent-types.ts`; the IDs survive surface renames and are not control-point indices.

The mutation gate lives inside `StudioCore.commit()`. For every non-`design.*` mutation, active intents whose target surfaces actually changed are evaluated on the candidate before the candidate becomes live. A violation or probe error throws `design_intent_blocked`; the live document, history and revision stay untouched. The gate deliberately ignores title, material and unrelated-surface edits. Both hard and soft intents currently block in this first slice; hard is an invariant and soft is a preference that must be traded through an explicit contract revision. `tim3d_intent` can inspect, define features, add intents, revise or retire with a required note, and is exposed through DSH and the stdio MCP bridge. Intent revisions are `design.intent` commits: they may enter a stricter contract even when the current geometry does not satisfy it yet, and they record actor, time, note and the revised requirement.

`StudioSnapshot.design` carries features, intents and their exact evaluation; the Inspector's read-only Design tab renders them. The same data feeds `tim3d_intent(action="inspect")`. Every commit path uses the same service, so agent and human geometry edits meet the same preflight. The Asteria 60 revision fixture (`tests/fixtures/asteria60-intent-replay.json`) replays the fourth-round radius/arch-lip trade. The full behaviour, limits and next steps are in [Design intent layer](INTENTS.md).

### Units and display space

- Document units default to `mm`; Sculta `units(...)` calls that would mix units in one scene are rejected.
- Display and GLB space is Y-up metres. `modelToDisplay` maps `[x, y, z]` to `[x·s, z·s, −y·s]`, where `s` converts the document unit to metres.
- Sculta rendering and `.3dm` writing use model coordinates, with unit metadata handled on export. Z is up.

## Transactions and history

Every mutation ends in one commit path:

1. Clone the current document.
2. Apply and validate the candidate change (surface validation, name uniqueness, material, Sculta replay, unit guards, etc.).
3. For a geometry candidate, evaluate active design intents whose target surfaces changed; reject the candidate before any live change if one is violated.
4. Assign a new revision and a history entry with actor and label.
5. Persist the JSON document atomically.
6. Invalidate cached snapshots and runtime state.
7. Broadcast a revision event to SSE subscribers.

A failed commit leaves the live document untouched. Undo and redo record new revisions, so clients see monotonic revision numbers. Sculta calls are strict by default; a malformed or non-watertight result throws inside the Sculta transaction and never reaches the document. Design-ledger revisions skip the geometry preflight; undo/redo are explicit time travel and are not re-gated (the current ledger report and snapshot warnings still show the resulting state).

Direct manipulation previews a pointer drag locally with the same NURBS tessellator and sends one `mode:"single"` commit on release. The HTTP contract also retains an explicit server-side `transient`/`commit`/`cancel` sequence for API clients; its commit path restores the pre-drag base and runs through the same design-intent gate as every other transaction, while concurrent commits and undo/redo are rejected until the transient edit is committed or cancelled.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/live-edit-sequence-dark.svg">
  <img src="assets/live-edit-sequence-light.svg" alt="One document, two editors: the agent tool edit and the human NURBS drag both commit through StudioService, the browser receives revisions over SSE, and the next agent inspect sees the same revision." width="100%">
</picture>

The commit path in detail: the agent's in-process tool mutation and the human's `POST /tim3d/action` both enter `StudioService`, follow the same clone/validate/history/persist path, advance one revision and broadcast over SSE. The browser previews a drag locally with the same NURBS tessellator and commits only on release. [Open the interactive diagram](architecture/live-edit-sequence.html) · [source](architecture/live-edit-sequence.sequence.json). Generated with [Archify](https://github.com/tt-a1i/archify).

## NURBS kernel

`src/core/nurbs/` is an independent rational B-spline implementation:

| Module | Contents |
| --- | --- |
| `basis.ts` | Cox–de Boor basis, first derivatives, knot spans, knot summaries, clamped uniform knots. |
| `curve.ts` | Rational curve evaluation and derivatives, global interpolation, Boehm knot insertion, degree elevation, arc-length sampling/resampling, continuity. |
| `surface.ts` | Tensor-product evaluation and derivatives, knot insertion per direction, iso-curves, Coons and ruled constructions, validation, curvature-based quality, Gauss–Legendre area, tessellation, seam/boundary topology. |
| `constructors.ts` | Bicubic-where-possible grid interpolation, shared-basis lofting, RMF sweeps, exact rational revolutions, ruled surfaces and iso-curves. |
| `craft.ts` | Read-only exact parameter/rational-weight facts and analytic G0/G1/G2 seam relations. |
| `diff/` | Analytic control-point/weight gradients, Catmull–Clark/Loop pullbacks, cotan/thin-plate/Gaussian energies, silhouette objectives and L-BFGS optimizers. |

`tim3d_nurbs(action="analyze")` calls the exact evaluator and second fundamental form; it never tessellates or mutates history. The surface tool exposes grid, loft, sweep and revolve. Degree elevation, Coons patches and ruled surfaces are implemented and tested in the kernel but not yet exposed through that tool.

`tim3d_nurbs` edit ops include `transform`: translate, rotate (X then Y then Z about a pivot) and positive scale applied to the whole control net. The default pivot is the control-net bounding-box center; the map is affine and exact, leaving knots and weights unchanged. The transform is an undoable source edit, not a Sculta scene node.

The kernel follows standard published algorithms and was cross-checked against Zhejiang University course material. No third-party NURBS source is vendored. See [NURBS in Tim 3D Studio](NURBS.md).

## Subdivision surfaces

`src/core/subdivision/` contains the native SubD representation:

- `PolygonMesh` is a face-vertex cage with polygon faces and positions. Topology validation enforces two-face edges, consistent winding, boundary loops, vertex links and non-degenerate geometry.
- `catmull-clark.ts` implements uniform Catmull–Clark refinement (including n-gons on the first step) with the cubic-like boundary rule and the regular-region mask. `loop.ts` implements uniform Loop refinement with boundary and extraordinary-vertex weights.
- `display.ts` derives the display-level triangle mesh with area-weighted normals. `tagged.ts` and `limit.ts` implement crease, semi-sharp and corner rules plus exact limit positions, tangents and normals. `ring-loop.ts` inserts edge loops; `topology-lint.ts` reports cage facts such as extraordinary vertices.
- A SubD part stores the cage as source. Display, limit previews, GLB, `.3dm` and PNG use derived meshes; README limits document what is still partial.

`tim3d_subd` exposes create/edit/inspect/delete/limit/bake. The inspector lists, selects, hides, deletes, changes material and display level, and toggles limit preview. Cage-point, crease-tag and whole-cage transform edits are available through the tool, not the inspector; transforms preserve topology and tags.

## Sculta runtime and the NURBS bridge

`src/core/sculta/runtime.ts` wraps the published `sculta-3d` package:

- one engine per service and one Sculta session per Studio session;
- replay of stored block programs in order, with persistent assets inserted before `load`;
- structured inspection and warnings;
- per-part model-space STL extraction for diagnostics.

The browser does not permit local filesystem loading in the server environment, so the bridge never relies on it. A generated binary STL is stored as a base64 asset, inserted under a deterministic name, then loaded and optionally solidified inside a Sculta block.

`bakeSurface` tessellates the exact surface, welds the triangle soup, reports boundary/non-manifold edges, detects topologically closed sheets (including collapsed poles), and emits a Sculta block. Open sheets use `solidify(thickness)`; closed sheets use `load()`. `bakeSubdivision` uses the same bridge with the derived SubD mesh: closed cages load directly, open cages solidify. A large thickness on a twisted sheet can self-intersect; with omitted thickness the bridge retries a decreasing-thickness ladder and reports the effective thickness, while an explicit thickness fails unless `autoThickness` is requested. Failed candidates are replayed and discarded without committing.

## Native assembly structure

Sculta's native scene already supports `group()` roots, `inst()` shared-mesh copies, array/radial patterns and transforms. `src/core/geometry/glb.ts` now retains group paths, mesh-node parentage and shared-mesh groups while still flattening primitives for display; `StudioSnapshot.assembly` carries that structure, the Objects panel shows it, and `tim3d_studio(action="inspect")` / WishCheck report it. WishCheck overall bounds include instanced scene geometry, while named base-solid counts remain separate.

For solid-only scenes, GLB export uses Sculta's native scene GLB so groups and shared-mesh nodes survive. Scenes with visible NURBS/SubD still use the unified writer, which flattens the solid hierarchy, and the export path emits an explicit warning. The service exposes group edits (`setSolidGroup`, `renameGroup`, `setGroupPivot` and the corresponding Studio actions) that append native Sculta `group()` blocks, so membership and pivots stay code-visible, undoable and exportable. Pivot-only edits use `group(path, [], pivot=...)`, which leaves membership — including instance-node groups — untouched; snapshot groups and WishCheck report each group's world origin. `moveInstances` handles the one membership class Sculta cannot reparent with `group()`: `src/core/sculta/inst-source.ts` scans the persisted blocks, rewrites the literal `group=` argument (or adds one at the root) of matching `inst()` calls in place, and the candidate is replayed and compared against the exported node paths before one undoable commit. All copies from a rewritten call move together, base parts stay put, and non-literal group expressions are rejected. `renameGroup` rewrites a whole subtree: base parts get appended `group()` assignments and literal `inst()` `group=` arguments are rewritten in place, with a replay check that every node lands at the mapped descendant path; non-literal instance expressions reject the edit. `translateGroup` moves every base part and instance node in a group subtree by one vector: base parts get one appended `name = name | move(dx, dy, dz)` block, while literal `inst()` calls under the subtree have their `at=` expressions wrapped in a translation comprehension (list, comprehension, variable-list and single-tuple forms are supported). Before commit the candidate is replayed and every scene node's world-space GLB geometry center and group path are compared with the before state, so misses, non-literal groups and accidental movement outside the subtree are rejected. `rotateGroup` rotates base-part-only subtrees around the current group origin by Sculta X-then-Y-then-Z degrees: one appended block wraps each member in move-to-origin, rotate and move-back, and a replay compares every node's geometry center against the same rotation and confirms no sibling or membership change. `scaleGroup` applies positive uniform or per-axis factors around that same origin through one move-to-origin / `scale()` / move-back block, with the same replay comparison and membership check. Instance-bearing subtrees are rejected because composing every instance's own rotation/scale is not supported. The Objects panel exposes a per-solid group selector, inline rename for any group with mesh nodes (including literal-instance groups), an inline pivot editor, group translation/rotation/scaling forms, and a Move instances form for groups with direct instance nodes. Group pivot definitions are not rewritten by translation/rotation/scaling; center/base-derived origins follow the moved geometry while explicit origins keep their coordinates. The 3DM exporter creates one flat Rhino group per native group path and adds each Sculta mesh node to every ancestor group; because Rhino groups cannot nest, it also writes a nested Rhino layer tree (one layer per path segment) and puts each object on its deepest group layer. Ungrouped and freeform objects stay on the default layer. Instance-bearing rotation/scaling and freeform grouping remain future work. The `assembly` reference topic documents the workflow; see [Wish reliability](WISH_RELIABILITY.md) for the slice status.

## Offline finish export

`pov` is an export format produced by the pure `src/core/export/povray.ts` module. It reads the same GLB bytes as the GLB export, parses accessors and node transforms without Node-only APIs, and emits a self-contained POV-Ray 3.8 scene. The `pov` branch runs before the solids-only guard, so mixed NURBS/SubD/solid scenes and native-instanced solid scenes are supported. The output is a render-ready **scene**, not an image; the plugin never runs POV-Ray. Device-local paths are not written into SDL comments, and the scene uses a sanitized document title/revision as provenance.

The converter has its own studio auto-camera, floor, area-light rig, optional radiosity and optional extra point lights. Options cover image aspect/framing, camera angles, floor/background colors, floor reflection/roughness, glass IOR, rig scale, quality, and extra lights. Per-export `tessellation` (`GLB` and `POV` only) builds a transient snapshot with a different NURBS sampling budget and never replaces the interactive document snapshot; SubD detail still follows its display level. The resulting `.pov` is validated by an external renderer, and its limits are documented in [Offline finish with POV-Ray](POVRAY.md). The agent-facing contract is the `finish` reference topic.

## WishCheck

`src/core/wish/` defines the Wish category contract and the read-only acceptance report. `tim3d_studio(action="check")` builds a `tim3d.wishcheck/1` report from the live snapshot and Sculta observation: visible counts, source bounds (extended by instance-aware assembly bounds), watertight/manifold/winding/component facts, open freeform visibility, approximate-Boolean state, optional unit and size targets, solid-only readiness and assembly facts. It can write the report as a JSON manifest; it does not mutate the document. The report records an optional case id, declared finish stage/note and render, multi-view and export file evidence (existence and freshness through the optional file-host stat port); the multi-view path must differ from the hero/export paths. Through the optional file read port, a supplied PNG review sheet gets a heuristic structure report (square 2×2, non-blank panels and label-like marks) and, when it carries a Studio `tEXt` view plan, view-plan verification (ordered views, canonical labels, document revision and a SHA-256 digest over the plan and decoded pixels). When that verified plan also matches the current document id/revision/unit, the service re-renders the sheet from the live document (with an optional SubD limit-preview variant) and compares decoded pixels, adding `deliverables.multiview-render` pass/warn evidence; stale or externally modified sheets warn, while unplanned external images still need manual review. The check is intentionally document-level and cannot certify likeness, composition, arbitrary external relabeling, or the presence of an external finishing render.

`src/core/wish/eval.ts` validates the versioned Wish evaluation dataset, matches WishCheck manifests by case id and evaluates the automated requirements. Dataset v2.1 requires a verified labeled F/R/B/L turnaround view plan, not merely a multi-view file. The `tim3d eval` CLI reads the dataset and a manifest directory; it does not start an agent or make a visual judgment.

PNG previews insert visible NURBS/SubD tessellations into the Sculta scene and render the full scene through Sculta's studio renderer. The `turnaround` preview renders Sculta's front/right/back/left single views and composes them into a labeled 2×2 sheet with the in-repo 8-bit PNG helper. Both quad and turnaround sheets are stamped with a view-plan `tEXt` chunk bound to the decoded pixels; single views are not. The interactive viewport uses a separate Three.js renderer over the same snapshot.

## Diagnostics: DDG and exact craft analysis

`tim3d_ddg` is a read-only derived-mesh diagnostic layer:

- **Sculta solids**: one model-space binary STL per named part, never welded together.
- **NURBS**: a welded tessellation of each surface.
- **SubD**: the derived display-level mesh, with crease/semi-sharp/corner tags applied.

It reports half-edge topology, components, Euler characteristic and genus, closed/manifold status, boundary/non-manifold counts, triangle quality, area, discrete Gaussian/mean curvature, cotan Laplacian residuals, Sculta contact lint, boundary-to-boundary seam metrics, boundary-to-surface distances with inside/outside sample counts for closed targets, and optional bounded solid-to-solid containment sampling. It does not smooth, trim, fill or mutate geometry.

`tim3d_nurbs(action="analyze")` is the complementary exact path for NURBS surfaces. It reads the control net and derivatives directly and reports analytic G0/G1/G2 seam relations plus parameter/rational facts. Mesh diagnostics and exact craft analysis are intentionally separate: one describes derived meshes, the other the exact surface.

## Silhouette fitting

`tim3d_fit` exposes the differentiable-geometry layer in `src/core/diff/`:

- NURBS control-point and weight gradients for point-fit, membrane, area, mesh energies and silhouette objectives; tensor Gauss–Legendre quadrature; exact position sensitivities.
- Catmull–Clark/Loop refinement pullbacks and limit-position/normal/tangent gradients.
- L-BFGS optimization with a fixed topology and local silhouette assignments.

The fitter is dry-run by default and commits one revision when `apply=true`. Silhouette edge sets, visibility signs and nearest-target assignments are fixed per run. It is not a renderer and does not change topology.

## Browser Studio and routes

`src/client/StudioView.tsx` is the React shell; `studio-renderer.ts` owns the Three.js scene, camera, picking, control-net overlays, curvature shading and live drag preview. The component fetches `/tim3d/state`, streams `/tim3d/events` and posts actions to `/tim3d/action`.

Routes are registered on the DSH web server:

- `GET /tim3d/state?sessionId=...`
- `GET /tim3d/events?sessionId=...` (SSE)
- `POST /tim3d/action`
- export/render endpoints

They require `x-tim3d-client: 1` and a same-origin `Origin` when one is sent. Cross-origin simple requests cannot set the custom header, and no CORS preflight is answered. Documents and exports are local files; the plugin adds no network service of its own.

## CLI and MCP

`src/cli/index.ts` and `src/mcp/index.ts` reuse the same `StudioService` and stored documents. The MCP bridge captures the host tool definitions and serves `initialize`, `notifications/initialized`, `tools/list` and `tools/call` over stdio. It does not implement resources, prompts, sampling, HTTP transport or tool-list change notifications.

## Build and tests

- `scripts/build.mjs` produces the host, client, CLI and MCP bundles plus the development QA harness.
- Dependency packages are externalized in Node bundles; the browser client bundle includes Three.js. License banners and legal comments are retained in the built artifacts.
- `tests/` contains 241 unit/integration tests plus the browser UI smoke test. CI runs typecheck, tests and build.
- `npm pack` produces a prebuilt installable tarball containing `lib/`, `bin/`, `src/`, docs and notices.

## Licensing and provenance

The project is licensed under GPL-3.0-or-later. Sculta is used through its published `sculta-3d` package and remains under GPL-3.0-or-later; see [Provenance and licensing](PROVENANCE.md) for the copyright, dependency and source-record details.

The runtime topology and shared-revision sequence diagrams are generated with [Archify](https://github.com/tt-a1i/archify) from the editable sources in [`docs/architecture/`](architecture/README.md). Archify is Apache-2.0; its license, notice and third-party notices are included in that folder.
