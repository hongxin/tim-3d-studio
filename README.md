# Tim 3D Studio

**An AI-native 3D workbench for DeepSeek Harness: exact rational NURBS, semantic Catmull–Clark/Loop subdivision surfaces, and Sculta watertight solids in one live document shared by the chat agent and the browser Studio.**

[![License: GPL-3.0-or-later](https://img.shields.io/badge/license-GPL--3.0--or--later-blue.svg)](LICENSE)
[![DeepSeek Harness plugin](https://img.shields.io/badge/DeepSeek%20Harness-plugin-6f42c1.svg)](https://github.com/deepseek-ai/deepseek-harness)
[![Node.js >= 22.19](https://img.shields.io/badge/node-%E2%89%A522.19-3c873a.svg)](https://nodejs.org/)
[![CI](https://github.com/hongxin/tim-3d-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/hongxin/tim-3d-studio/actions/workflows/ci.yml)

[English](README.md) | [简体中文](README.zh-CN.md)

![Tim 3D Studio showing the Tidal Vessel study: an exact rational NURBS vase on a Sculta base and brass ring](docs/screenshots/hero-vessel-dark.png)

## What it is

Tim 3D Studio is a native [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH) plugin, not a separate desktop application. It adds a **3D Studio** tab beside **Chat** and six agent tools. A tool call from DeepSeek and a drag in the viewport land on the same revision of the same document, with one undo history for both.

Three geometry sources share that document:

- **Exact rational NURBS** — surfaces stay as control nets, rational weights and knots, not as a preview mesh. Create grids, lofts, rotation-minimizing sweeps and exact surfaces of revolution; edit points and weights; insert knots; inspect curvature and continuity; analyze seams analytically; fit to silhouettes; bake to a solid.
- **Semantic subdivision surfaces** — Catmull–Clark or Loop cages with display levels, crease and semi-sharp edge tags, corners, per-vertex limit probes, cage refinement and ring-loop insertion. The smooth mesh is derived, never the source of truth.
- **Sculta watertight solids** — transactional [Sculta](https://github.com/wrong-nebula/sculta) (formerly Forma) programs for CSG, bevels, shells, pipes, gears, threads and CAD/print exports. NURBS sheets can be baked into Sculta solids when they need booleans, thickness or STEP.

The package name is `tim-harness-3d-modeling`; the product and repository name is **Tim 3D Studio**.

## Highlights

- **Built for DeepSeek Harness.** Six tools (`tim3d_solid`, `tim3d_nurbs`, `tim3d_subd`, `tim3d_studio`, `tim3d_ddg`, `tim3d_fit`), a registered `tim-3d-modeling` skill when the host exposes skills, on-demand syntax references, and a shared service behind both the agent and the browser.
- **More direct than a headless pipeline.** Open the Studio beside Chat and watch the same document change live. Drag NURBS control points, toggle isocurves and curvature shading, pick objects, inspect geometry, and scrub the shared history without exporting or importing anything.
- **Real NURBS, not a mesh approximation.** Cox–de Boor evaluation, exact rational derivatives, Boehm knot insertion, shared-basis lofting, RMF sweeps, exact rational circles on revolve, Gauss–Legendre area, and analytic Gaussian/mean curvature. See [NURBS in Tim 3D Studio](docs/NURBS.md).
- **Inspectable geometry diagnostics.** `tim3d_ddg` reports topology, genus, triangle quality, discrete curvature, cotan Laplacian residuals, boundary seams, boundary-to-surface gaps and optional solid containment on derived meshes. `tim3d_nurbs(action="analyze")` reports exact rational/parameter facts and analytic G0/G1/G2 seam relations without tessellating.
- **Silhouette fitting.** `tim3d_fit` fits a live NURBS control net (and optional non-anchor weights) or a SubD cage to orthographic silhouette targets using analytic gradients and L-BFGS. Dry-run by default; `apply=true` commits one undoable revision.
- **One-step transactions.** Every successful mutation is a single revision and one undo step. Failed Sculta programs roll back statically; strict mode rejects non-watertight results before they reach the document.
- **Local-first.** Documents are JSON on disk, the browser uses same-origin `/tim3d/*` routes with a custom client header, and the plugin makes no external network requests at runtime.
- **One tool surface, more than one client.** The same six tools are served over stdio MCP for other MCP clients.

## Tim 3D Studio and Sculta

Tim 3D Studio is built on Sculta and is **not** a fork of the Sculta repository. [Sculta](https://github.com/wrong-nebula/sculta) (formerly Forma) is a headless pure-Rust polyhedral engine by wrong-nebula, available as CLI, WebAssembly, npm package and MCP server. Tim 3D Studio integrates the published `sculta-3d` package as its solid kernel and adds a DSH-native workbench around it.

| | Sculta | Tim 3D Studio |
| --- | --- | --- |
| Primary form | Headless polyhedral engine, CLI, WASM, MCP | DSH bundle with chat tools and a live browser 3D Studio tab |
| NURBS | Polyhedral kernel; no native rational NURBS surface layer | Exact rational NURBS surfaces: control nets, weights, knots, curvature, analytic seam analysis, fitting |
| Subdivision | Crease-aware Catmull–Clark `subsurf` in the solid kernel | Native semantic Catmull–Clark/Loop cages with display levels, creases, semi-sharp tags, corners, limit probes and ring loops |
| Human interaction | Renders and scripts; no shared live viewport with the agent | Draggable NURBS control points, inspector, curvature shading, isocurves, and shared history with the agent |
| Agent surfaces | CLI, npm/WASM, MCP | DSH host plugin (six tools + embedded skill) and the same stdio MCP bridge |
| License | GPL-3.0-or-later | GPL-3.0-or-later (combined work; see [Provenance and licensing](docs/PROVENANCE.md)) |

For an agent-only, headless hard-surface job, Sculta's CLI/MCP is direct and lean. For a chat-plus-canvas workflow with freeform surfaces, the shared Studio and the native NURBS layer are the reason to use Tim 3D Studio. The solid layer is the same Sculta engine, so forms can move between the two worlds through the same Sculta-Pipe language and export formats.

Sculta is used under its GPL-3.0-or-later license. Its copyright remains with the Sculta authors and contributors; Tim 3D Studio does not relicense Sculta. See [Provenance and licensing](docs/PROVENANCE.md) for the exact record.

## Quick start

Requirements:

- [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) `>=0.2.2-rc.5 <0.3.0` with the **Web** profile (the `3D Studio` tab is a Web client extension)
- Node.js `>=22.19` for building from source

### Install the prebuilt release

Download `tim-harness-3d-modeling.tgz` from [Releases](https://github.com/hongxin/tim-3d-studio/releases/latest), then install it into the Web profile:

```bash
dsh plugin --profile web add ./tim-harness-3d-modeling.tgz
```

A prebuilt tarball contains `lib/`, `bin/`, `src/` and the notices, so no build step is needed on your machine. If you prefer a GitHub source install, use `dsh plugin --profile web add github:hongxin/tim-3d-studio`; pnpm will ask you to allow the package's `prepare` build. The tarball avoids that extra permission.

### Install from a checkout

```bash
git clone https://github.com/hongxin/tim-3d-studio
cd tim-3d-studio
npm ci
npm run build
dsh plugin --profile web add "$PWD"
```

You can also install a local checkout from the DSH UI: **Plugins → Add plugin**, select this directory. Then refresh the DSH page. The **3D Studio** tab appears beside **Chat**; the host tools and the optional embedded skill are active in the profile.

Headless DSH sessions still get the six tools. Only the browser Studio tab needs the Web server.

State and exports default to `~/.tim-3d-studio/sessions` and `~/.tim-3d-studio/exports`. Override them with `TIM3D_STATE_DIR` and `TIM3D_EXPORT_DIR`.

## Try it

Open the **3D Studio** tab. On an empty session choose **Aurora Canopy**, **Tidal Vessel** or **Solar Sail**, or describe a form in chat:

```text
In the 3D Studio, make a leaf-shaped shell resting on a mountain-shaped base.
Use exact NURBS control nets for the leaf and Sculta for the base.

Raise control point P[2,2] by 20 mm, then export both .3dm and GLB.

Make a gearbox housing with ribs and bores, check WT=ok NM=0, and export STEP.
```

A good agent loop is: `tim3d_studio(action="inspect")` → create or edit with the appropriate kernel → read the returned geometry facts → render or export only when valid. `tim3d_studio(action="reference", topic="nurbs" | "subd" | "ddg" | "sculta")` loads the built-in syntax reference on demand.

### Tools

| Tool | Purpose |
| --- | --- |
| `tim3d_solid` | Run one transactional Sculta-Pipe program: watertight solids, CSG, bevels, shells, pipes, gears, threads and materials. `strict` mode rolls back non-watertight results. |
| `tim3d_nurbs` | Create exact rational NURBS surfaces (`grid`, `loft`, `sweep`, `revolve`), inspect, edit points/weights/knots/materials, delete, bake to a Sculta solid, or run the read-only analytic craft analysis. |
| `tim3d_subd` | Create, inspect, edit or delete semantic Catmull–Clark/Loop cages: cage points, display level, creases, semi-sharp tags, corners, cage refinement, ring loops and limit probes. |
| `tim3d_studio` | Inspect the live scene, load syntax references, render, export, undo/redo, or reset. |
| `tim3d_ddg` | Read-only mesh/DDG diagnostics over Sculta parts, welded NURBS tessellations and derived SubD meshes. |
| `tim3d_fit` | Fit a live NURBS surface or SubD cage to orthographic silhouette targets. Dry-run unless `apply=true`. |

Every tool shares the same document and the same service as the browser Studio. Mutations are one revision and one undo step.

## The NURBS layer

NURBS is the main modeling extension relative to the Sculta kernel, and it is an exact surface representation rather than a mesh importer or exporter.

- **Constructors**: point-grid interpolation, shared-basis section lofting, rotation-minimizing-frame sweeps, and exact surfaces of revolution about +Z. Revolve uses rational quadratic arcs, so circles are exact.
- **Editing**: indexed control points, positive rational weights, exact knot insertion in U or V, materials and visibility. Several operations can be applied atomically.
- **Inspection**: degree, control-net size, knot multiplicities, rational-weight range, area, bounds, Gaussian K and mean H, continuity, seam closure, collapsed poles, degenerate samples and boundary status.
- **Analysis**: `tim3d_nurbs(action="analyze")` computes per-surface parameter-domain facts and a cross-surface seam graph with symmetric G0 gaps, oriented and tangent-plane G1 angles, and G2 directional normal-curvature mismatch when G0/G1 pass. It uses the exact evaluator, not a mesh.
- **Fitting**: `tim3d_fit` moves NURBS control points and optional non-anchor rational weights (or a SubD cage) toward multi-view orthographic silhouette targets.
- **Baking**: a welded tessellation of an open sheet is solidified; a closed sheet is loaded directly; the result is a watertight Sculta part and the NURBS source stays in the document, hidden by default.
- **Exact exchange**: `.3dm` writes `NurbsSurface` objects (plus solid and derived SubD meshes); GLB carries the tessellated display geometry.

The kernel already contains degree elevation, Coons patch and ruled surface constructions, covered by the test suite, but those three are not yet exposed through the `tim3d_nurbs` action. NURBS surfaces are single untrimmed tensor-product patches; use Sculta booleans, shells or a bake for trimmed solids.

Read [NURBS in Tim 3D Studio](docs/NURBS.md) for the representation, tool parameters, analysis semantics and limits.

## Using the 3D Studio

On the right, the inspector has three tabs:

- **Objects** — NURBS surfaces, SubD cages and Sculta solids; visibility and object facts.
- **Surface** — generator, degree, control net, area, bounds, seam/boundary status, Gaussian K and mean H ranges, material, control-point editing, baking and deletion.
- **History** — the shared revision log with human and agent entries.

The toolbar provides undo/redo, fit view, view presets, control nets, isocurves, curvature shading, export and the inspector toggle. Export formats: GLB, exact Rhino `.3dm`, PNG, STEP, STL, OBJ, 3MF and SVG. GLB and `.3dm` can carry freeform geometry; the solid-only formats need visible NURBS/SubD hidden or baked.

| Empty studio | SubD inspector |
| --- | --- |
| ![Empty studio](docs/screenshots/empty-light.png) | ![Subdivision inspector](docs/screenshots/subd-inspector-level2-light.png) |

| Quiet Leaf study (NURBS + Sculta) | Tidal Vessel study |
| --- | --- |
| ![Quiet Leaf](docs/screenshots/live-quiet-leaf-dark.png) | ![Tidal Vessel](docs/screenshots/hero-vessel-dark.png) |

## MCP bridge

The same six tools are also a stdio MCP server (newline-delimited JSON-RPC 2.0) over the same `StudioService` and document. It speaks `initialize`, `notifications/initialized`, `tools/list` and `tools/call`; diagnostics go to stderr and protocol traffic goes to stdout.

The bridge imports the DSH tool-definition API. DSH supplies that API as a peer dependency when the plugin runs in a profile; outside DSH, install the matching `@deepseek-ai/dsh-tools` package or run the bridge from a source checkout (where it is installed as a development dependency).

```bash
npm run build
node bin/tim3d-mcp.mjs --help
node bin/tim3d-mcp.mjs --version
```

Example client entry:

```json
{
  "mcpServers": {
    "tim3d": {
      "command": "node",
      "args": ["/absolute/path/to/tim-3d-studio/bin/tim3d-mcp.mjs"],
      "cwd": "/absolute/path/to/tim-3d-studio",
      "env": {
        "TIM3D_STATE_DIR": "/absolute/path/to/state",
        "TIM3D_EXPORT_DIR": "/absolute/path/to/exports",
        "TIM3D_MCP_SESSION": "default"
      }
    }
  }
}
```

Bridge options: `--session`, `--state-dir`, `--export-dir`, `--help` and `--version`. Equivalent environment variables: `TIM3D_MCP_SESSION`, `TIM3D_STATE_DIR` and `TIM3D_EXPORT_DIR`.

## CLI

The same service and persisted documents power a headless CLI:

```bash
node bin/tim3d.mjs demo vessel
node bin/tim3d.mjs demo aurora --format glb --out ./aurora.glb
node bin/tim3d.mjs demo vessel --format 3dm --out ./vessel.3dm
node bin/tim3d.mjs inspect cli-vessel
node bin/tim3d.mjs bake cli-vessel tidal_vessel
node bin/tim3d.mjs export cli-vessel --format step --out ./vessel.step
node bin/tim3d.mjs render cli-vessel --out ./vessel.png --view iso --size 1600
node bin/tim3d.mjs sessions
```

Run `node bin/tim3d.mjs help` for the full command list. State defaults to `~/.tim-3d-studio/sessions`; override it with `--state-dir`/`--export-dir` or the environment variables above.

## Development

```bash
npm ci
npm run typecheck
npm test          # 150 unit/integration tests at this release
npm run build
npm run test:ui   # Playwright against the real StudioView + /tim3d/* protocol
npm run studio    # build and serve the development QA harness
```

`test:ui` requires Chrome/Chromium or Playwright's bundled browser (`npx playwright install chromium`). The CI workflow runs typecheck, tests and the production build.

Source layout:

- `src/core/` — platform-neutral document, NURBS, SubD, Sculta adapter, geometry, DDG, differentiable geometry and the Studio core service.
- `src/service/` — Node adapters for document persistence, engines and the service facade.
- `src/host/` — DSH tool definitions and the `/tim3d/*` browser routes.
- `src/client/` — the browser Studio view, WebGL renderer and inspector.
- `src/mcp/` and `src/cli/` — headless entry points.
- `tests/` — unit, integration, gradient, geometry and browser smoke tests.
- `docs/` — architecture, NURBS notes, provenance, plugin detail image and screenshots.

See [Architecture](docs/ARCHITECTURE.md) for the runtime topology, document model, transactions and kernel boundaries.

## Limits

- NURBS surfaces are single untrimmed tensor-product patches. There is no trim-curve editing; use Sculta booleans, shells or a bake for trimmed solids.
- `.3dm` is export-only. Sculta solids are written as meshes, not parametric B-reps; SubD is written as a derived mesh. Native import and Rhino round trips are not implemented.
- SubD is a semantic cage with a derived preview, not a complete production SubD kernel. UI cage-point and crease-tag editing, open tagged-cage limit previews and some boundary/tag interactions remain incomplete; `tim3d_subd` can edit cage points and tags.
- Coons patches, ruled surfaces and degree elevation exist in the NURBS kernel but are not exposed through the `tim3d_nurbs` tool yet.
- Baking uses tessellation. A thick, strongly twisted sheet can self-intersect; reduce the thickness.
- DDG diagnostics run on derived triangle meshes and are tessellation-dependent. The NURBS craft analysis is the exact-curvature/seam path.
- Silhouette fitting is a local optimizer around supplied targets. Silhouette edge sets, visibility signs and nearest-target assignments are held fixed for a run; it is not a renderer and does not recover arbitrary topology.
- No model-specific fine-tuning is included. The plugin exposes ordinary DSH tools, a live Studio view and an MCP bridge.

## Data and security

- Studio documents are JSON under the configured state directory; exports go under the export directory or to a caller-supplied path. Use `TIM3D_STATE_DIR` and `TIM3D_EXPORT_DIR` to move defaults.
- One process should own a state directory/session at a time. The DSH host, CLI and MCP bridge cache documents in memory and do not merge concurrent writes.
- Browser routes require the custom `x-tim3d-client` header and check the request origin. Cross-origin simple requests cannot set the header, and the routes answer no CORS preflights.
- The plugin makes no external network requests at runtime. Sculta, OpenNURBS/rhino3dm and the NURBS kernel run locally; the MCP bridge talks to its parent over stdio.
- The plugin scopes its CSS under `.tim3d-root` and does not modify the host application outside its view.

## License, provenance and credits

**GNU General Public License v3.0 or later (GPL-3.0-or-later).** The full license text is in [LICENSE](LICENSE). Copyright and third-party notices are in [NOTICE.md](NOTICE.md) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md); the detailed provenance record is in [Provenance and licensing](docs/PROVENANCE.md).

Tim 3D Studio was inspired by and built on [Sculta](https://github.com/wrong-nebula/sculta) (formerly Forma). Sculta is distributed under GPL-3.0-or-later; Tim 3D Studio is a combined work and is therefore distributed under the same license. Sculta's copyright and license remain with its authors. The project is an independent work and is not endorsed by or affiliated with wrong-nebula, DeepSeek, Robert McNeel & Associates or Zhejiang University.

With thanks to:

- **wrong-nebula / Sculta** — the polyhedral engine, Sculta-Pipe, renderer and solid export machinery that the solid half is built on.
- **Robert McNeel & Associates / OpenNURBS / rhino3dm** — the `.3dm` export path.
- **three.js** — the WebGL viewport renderer.
- **DeepSeek Harness** — the plugin, tool, skill and session architecture that this project extends.
- **Zhejiang University computer-graphics course material** — a cross-checking reference for the NURBS implementation. Tim 3D Studio is an independent project and is not an official Zhejiang University product.

## Documentation

- [Architecture](docs/ARCHITECTURE.md) — runtime topology, document model, transactions, NURBS/SubD kernels, Sculta integration, transport and exports.
- [NURBS in Tim 3D Studio](docs/NURBS.md) — representation, constructors, editing, analysis, fitting and baking.
- [Provenance and licensing](docs/PROVENANCE.md) — what is original, what comes from Sculta and other projects, and how the licenses fit together.
- [Changelog](CHANGELOG.md) — release history.
- [Contributing](CONTRIBUTING.md) — development workflow and licensing of contributions.
- [Security](SECURITY.md) — how to report a vulnerability.
- [Third-party notices](THIRD_PARTY_NOTICES.md) — dependency versions and license texts.
- [Plugin detail image](docs/DETAIL.md) / [中文](docs/DETAIL.zh.md) — the installed plugin's detail page.
