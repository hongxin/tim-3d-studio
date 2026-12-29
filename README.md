# Tim 3D Studio

**An AI-native 3D workbench for DeepSeek Harness.** A live Studio shared by you and your chat agent, with exact NURBS, semantic subdivision, and Sculta watertight solids.

[![Release](https://img.shields.io/github/v/release/hongxin/tim-3d-studio?label=release)](https://github.com/hongxin/tim-3d-studio/releases/latest)
[![License: GPL-3.0-or-later](https://img.shields.io/badge/license-GPL--3.0--or--later-blue.svg)](LICENSE)
[![DeepSeek Harness plugin](https://img.shields.io/badge/DeepSeek%20Harness-plugin-6f42c1.svg)](https://github.com/deepseek-ai/deepseek-harness)
[![Node.js >= 22.19](https://img.shields.io/badge/node-%E2%89%A522.19-3c873a.svg)](https://nodejs.org/)
[![CI](https://github.com/hongxin/tim-3d-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/hongxin/tim-3d-studio/actions/workflows/ci.yml)

[English](README.md) | [简体中文](README.zh-CN.md)

<p align="center">
  <img src="docs/screenshots/hero-vessel-dark.png" alt="Tim 3D Studio showing the Tidal Vessel study: an exact NURBS vase on a Sculta base and brass ring" width="100%" />
</p>

<p align="center"><strong>Chat on the left. 3D Studio on the right. Same revision, same undo history.</strong></p>

Tim 3D Studio is a native [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH) plugin, not a separate desktop application. It adds a **3D Studio** tab beside **Chat** and seven agent tools. A tool call from the chat agent and a drag in the browser Studio land on the same revision of the same document; every successful change is one undo step for both. The document can also carry versioned **design intents**: named features, exact probes and an approval-aware preflight gate that runs before a geometry candidate commits.

| At a glance | What it means for you |
| --- | --- |
| **3** geometry kernels | exact NURBS surfaces, semantic subdivision cages, and Sculta watertight solids |
| **7** agent tools | solid, NURBS, design intents, SubD, Studio, diagnostics and silhouette fitting |
| **9** export formats | GLB, exact Rhino `.3dm`, render-ready POV-Ray `.pov`, STEP, STL, OBJ, 3MF, SVG and PNG |
| **1** shared document | one revision log and one undo history for you and your agent |
| **0** export/import hops | the agent and your viewport edit the same live document |
| **250** tests | typecheck, unit/integration suite and production build in CI (v0.4.0) |
| **0** runtime network calls | DSH tools, the Studio and all geometry kernels run locally |

**Quick links:** [Wish it](docs/WISHES.md) · [Practice retrospective](docs/RETROSPECTIVE.md) · [Design intent layer](docs/INTENTS.md) · [Asteria 60 NURBS study](docs/examples/asteria-60/README.md) · [Surface quality](docs/SURFACE_QUALITY.md) · [Install](#quick-start) · [Try it](#try-it) · [Why it is different](#why-it-is-different) · [Pick your geometry](#pick-your-geometry) · [NURBS](#nurbs-the-main-extension) · [Compare with Sculta](#tim-3d-studio-and-sculta) · [Agent tools and MCP](#for-agents-and-other-clients) · [Documentation](#documentation)

## Wish it

**One sentence in, one validated object out.** No 3D background needed. Copy one of these sentences into Chat — the agent chooses the kernel, builds, checks, renders and exports. All but the Tidal Vessel are one-shot wish results; the Tidal Vessel is the silhouette-first reference.

For a category-aware wish, start with `tim3d_studio(action="reference", topic="wish")`; it holds the defaults and fill-in templates for landmarks, plush toys, mechanical parts, vessels and general props. Finish with `tim3d_studio(action="check", category=...)`, a document-level WishCheck that reports watertight/manifold solids, connected components, visible freeform sources, units, an optional size target, approximate Booleans, solid-only readiness, a declared finish stage (`studio`, `external` or `mixed`) and optional render, multi-view and export file evidence with freshness. It can also write a JSON manifest. Studio stamps quad/turnaround review sheets with an embedded view plan — ordered views, labels, document revision and a SHA-256 digest over the plan and pixels — and WishCheck verifies it when it can read the PNG; when the plan matches the current document, WishCheck also re-renders the sheet and compares pixels. Dataset v2.1 requires a labeled F/R/B/L turnaround. WishCheck does not judge likeness, composition, or whether a render finish is plausible; inspect the 3/4 render for that. For assemblies, Sculta's native `group()`, `inst()`, `array`/`pattern_*` and transforms are exposed through `tim3d_studio reference topic="assembly"`; `inspect`, the Objects panel and WishCheck surface the resulting groups and shared meshes, and solid-only GLB exports preserve that hierarchy. Group structure can be changed with `setSolidGroup` (base parts), `renameGroup` (base parts and literal `inst()` instance nodes), `setGroupPivot`, and `moveInstances`; whole group subtrees can be translated, rotated or scaled, and all of these are also available through the Inspector. A fixed 14-case benchmark, its evidence harness and the full v2.1 clean-room baseline are documented in [Wish evaluation](docs/wish-eval/README.md). See the [Wish reliability plan](docs/WISH_RELIABILITY.md) for the contract, this slice, and the next priorities.

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/wishes/lego-2x4.png" alt="LEGO 2×4 brick" width="100%" />
      <br /><strong>“Build me a LEGO 2×4 brick, as realistic as possible. Use mm for all dimensions.”</strong>
      <br /><sub>one wish → a 31.8 mm LEGO 2×4 brick</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/wishes/mochi-dino.png" alt="Mochi baby dino" width="100%" />
      <br /><strong>“Sculpt me a chubby little toy dinosaur in matte plastic. Use mm for all dimensions.”</strong>
      <br /><sub>one wish → a palm-sized matte toy</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/wishes/teddy-bear.png" alt="Cream plush teddy bear" width="100%" />
      <br /><strong>“Make me a cream-colored plush teddy bear in a sitting pose, with round ears, a round belly, short arms and legs, a short-pile plush finish, and a dark brown nose and eyes, like a real plush toy. Use mm for all dimensions.”</strong>
      <br /><sub>one wish → a sitting cream teddy bear</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/wishes/cream-bunny.png" alt="Cream plush bunny" width="100%" />
      <br /><strong>“Make me a cream-white plush bunny in a sitting pose, with long ears, a round belly, short arms and legs, a short-pile plush finish, and a pink nose, like a real plush toy. Use mm for all dimensions.”</strong>
      <br /><sub>one wish → a long-eared cream bunny</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/wishes/temple-of-heaven.png" alt="Temple of Heaven, Beijing" width="100%" />
      <br /><strong>“Make me a tabletop architectural model of the Hall of Prayer for Good Harvests at the Temple of Heaven in Beijing: a triple-eaved circular roof in blue glazed tiles, a gilded finial, vermilion columns, and a three-tier white marble terrace. Just the building and its base; no surrounding landscape. Set it on a thin ink-black stone base, about 200 mm along its longest side. Get the silhouette and proportions right first; the details can be simplified—it only needs to be recognizable at a glance. Use mm for all dimensions.”</strong>
      <br /><sub>one wish → a ~20 cm-wide Temple of Heaven architectural model</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/wishes/taj-mahal.png" alt="Taj Mahal" width="100%" />
      <br /><strong>“Make me a tabletop architectural model of the Taj Mahal in Agra, India: white marble, a central onion dome, four minarets at the corners, a great central arch on the main facade, and a white plinth. Just the building and its base; no reflecting pool or surrounding landscape. Set it on a thin ink-black stone base, about 200 mm along its longest side. Get the silhouette and proportions right first; the details can be simplified—it only needs to be recognizable at a glance. Use mm for all dimensions.”</strong>
      <br /><sub>one wish → a ~20 cm-wide Taj Mahal architectural model</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/wishes/colosseum.png" alt="Colosseum" width="100%" />
      <br /><strong>“Make me a tabletop architectural model of the Colosseum in Rome, Italy: an elliptical plan, three continuous arcaded stories on the outer ring with a solid top story above, one side of the upper rim left broken, in cream travertine. Just the building and its base; no surrounding landscape. Set it on a thin ink-black stone base, about 200 mm along its longest side. Get the silhouette and proportions right first; the details can be simplified—it only needs to be recognizable at a glance. Use mm for all dimensions.”</strong>
      <br /><sub>one wish → a ~20 cm-wide Colosseum architectural model</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/wishes/sydney-opera-house.png" alt="Sydney Opera House" width="100%" />
      <br /><strong>“Make me a tabletop architectural model of the Sydney Opera House in Sydney, Australia: three groups of white shell roofs layered over a podium, with rhythmic variation in the shells' size and orientation, like white sails rising from the harbor. The podium and glass curtain walls can be simplified. Just the building and its base; no harbor or surrounding landscape. Set it on a thin ink-black stone base, about 200 mm along its longest side. Get the silhouette and proportions right first—it only needs to be recognizable at a glance. Use mm for all dimensions.”</strong>
      <br /><sub>one wish → a ~20 cm-wide Sydney Opera House architectural model</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/wishes/giza-pyramids.png" alt="Pyramids of Giza" width="100%" />
      <br /><strong>“Make me a tabletop architectural model of the Pyramids of Giza in Egypt: three pyramids of different sizes grouped together, in warm sand-colored limestone, one of them with pale limestone casing at the top, and optionally a small Sphinx in front. Just the pyramids and their base; no desert, camels, or surrounding landscape. Set it on a thin ink-black stone base, about 200 mm along its longest side. Get the silhouette and proportions right first; the details can be simplified—it only needs to be recognizable at a glance. Use mm for all dimensions.”</strong>
      <br /><sub>one wish → a ~20 cm-wide Giza pyramids architectural model</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/wishes/empire-state-building.png" alt="Empire State Building" width="100%" />
      <br /><strong>“Make me a tabletop architectural model of the Empire State Building in New York, USA: Art Deco stepped setbacks, vertical stone piers, a crown, and a slender antenna, with a pale gray limestone facade and dark window bands. Just the building and its base; no surrounding city. Set it on a thin ink-black stone base, about 200 mm tall. Get the silhouette and proportions right first; the details can be simplified—it only needs to be recognizable at a glance. Use mm for all dimensions.”</strong>
      <br /><sub>one wish → a ~20 cm-tall Empire State Building architectural model</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/wishes/machu-picchu.png" alt="Machu Picchu" width="100%" />
      <br /><strong>“Make me a tabletop landscape model of Machu Picchu in Peru: from the classic postcard viewpoint, stone terraces, clusters of stone-wall ruins, and the Guardian's Hut on the ridge, with the massif of Huayna Picchu behind. Use gray-green for the mountains, gray for the stonework, and green for the terrace slopes. Just the ruins and the mountain; no sky, clouds, people, or llamas. Set it on a thin ink-black stone base, about 200 mm along its longest side. Get the outlines and proportions of the ridge, terraces, and ruins right first; the details can be simplified—it only needs to be recognizable at a glance. Use mm for all dimensions.”</strong>
      <br /><sub>one wish → a ~20 cm-wide Machu Picchu citadel landscape model</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/wishes/chichen-itza.png" alt="Chichen Itza" width="100%" />
      <br /><strong>“Make me a tabletop architectural model of El Castillo, the Maya pyramid at Chichen Itza in Mexico: nine stepped terraces on a square plan, a wide staircase centered on each of the four sides, and the Temple of Kukulcán on top, in warm gray-beige limestone. Just the pyramid and its base; no jungle, ball court, or surrounding landscape. Set it on a thin ink-black stone base, about 200 mm along its longest side. Get the silhouette and proportions right first; the details can be simplified—it only needs to be recognizable at a glance. Use mm for all dimensions.”</strong>
      <br /><sub>one wish → a ~20 cm-wide Chichen Itza Maya pyramid model</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/wishes/m8-bolt.png" alt="M8×30 hex bolt" width="100%" />
      <br /><strong>“Make me an M8×30 stainless-steel hex bolt, with threads. Use mm for all dimensions.”</strong>
      <br /><sub>one wish → a threaded M8×30 bolt</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/wishes/tidal-vessel.png" alt="Tidal Vessel" width="100%" />
      <br /><strong>“Make me a Tidal Vessel: use the Tidal Vessel silhouette for the body, with a white porcelain glaze, an ink-black base, and a brass ring. Use mm for all dimensions.”</strong>
      <br /><sub>the silhouette-first reference vase</sub>
    </td>
  </tr>
</table>

> *Note on the images: the gallery renders were generated from the original Chinese wish prompts; the English prompts above are idiomatic translations of those wishes. The images were not regenerated for this edition.*

The initial field report — six wish-mode objects, every check and every file — is in **[Wish it. Hold it. →](docs/WISHES.md)** (also in [简体中文](docs/WISHES.zh.md)). The gallery grew after that benchmark; use the [Wish reliability plan](docs/WISH_RELIABILITY.md) and WishCheck for new evidence.

## Quick start

Requirements:

- **DeepSeek Harness 0.3.0-rc.2 and later 0.3.x**, in a **Web** profile. DSH 0.2.2-rc.5 through 0.2.x is also supported.
- **Node.js** — DSH 0.3.0 requires `^24.22.3` or `>=26.13.1`; building the plugin from source requires only `>=22.19`.

The DSH bundle is named `tim-harness-3d-modeling`; the product is **Tim 3D Studio**.

### Install

**Option A — the prebuilt release (recommended).** Download the tarball and add it to your Web profile:

```bash
curl -fL -o tim-harness-3d-modeling.tgz \
  https://github.com/hongxin/tim-3d-studio/releases/latest/download/tim-harness-3d-modeling.tgz
dsh plugin --profile web add ./tim-harness-3d-modeling.tgz
```

You can also download `tim-harness-3d-modeling.tgz` from [Releases](https://github.com/hongxin/tim-3d-studio/releases/latest). The tarball already contains built `lib/`, `bin/` and `src/`, plus the notices; no local build step is needed.

**Option B — from a checkout.**

```bash
git clone https://github.com/hongxin/tim-3d-studio
cd tim-3d-studio
npm ci
npm run build
dsh plugin --profile web add "$PWD"
```

If you prefer a GitHub source install without a local checkout, `dsh plugin --profile web add github:hongxin/tim-3d-studio` works too. pnpm will ask you to allow the package's `prepare` build script; the tarball avoids that extra permission.

For an isolated agent run that must not receive docs or benchmark material, `npm run pack:runtime -- --out <dir>` writes a runtime-only tarball containing `lib/`, `bin/`, `locale/`, the notices and `cordis.patch.yml`; it excludes `docs/`, `src/`, `scripts/` and `tests/`, and strips source maps that would embed source text and local paths. The [clean-room notes](docs/wish-eval/clean-room.md) describe how the Wish baseline uses it.

**Option C — from the DSH UI.** Go to **Plugins → Add plugin** and select the local checkout directory.

### Open it

Refresh the DSH page. A **3D Studio** tab appears beside **Chat**; your profile now has the seven host tools and the optional `tim-3d-modeling` skill. Headless DSH sessions still get the seven tools; only the browser Studio tab needs the Web server.

Documents are stored as JSON in `~/.tim-3d-studio/sessions`; exports go to `~/.tim-3d-studio/exports`. Override the defaults with `TIM3D_STATE_DIR` and `TIM3D_EXPORT_DIR`.

## Try it

Open **3D Studio**. An empty session offers three built-in studies — **Aurora Canopy**, **Tidal Vessel** and **Solar Sail** — or describe a form in Chat:

<p align="center">
  <img src="docs/screenshots/empty-light.png" alt="Empty 3D Studio with the three built-in studies" width="78%" />
</p>

```text
In the 3D Studio, make a leaf-shaped shell resting on a mountain-shaped base.
Use exact NURBS control nets for the leaf and Sculta for the base.

Raise control point P[2,2] by 20 mm, then export both .3dm and GLB.

Make a gearbox housing with ribs and bores, check WT=ok NM=0, and export STEP.
```

Watch the same document update in the Studio as the agent works. You can drag a NURBS control point in the viewport, inspect the result, and undo — and the agent sees the same revision. There is no export/import round trip between the two.

## Why it is different

Most AI-assisted 3D workflows end in a file: the agent writes a script, the tool exports a mesh, and you open it somewhere else to see what happened. Tim 3D Studio keeps the agent, the viewport, and the history on the same side of that boundary.

| The usual headless path | With Tim 3D Studio |
| --- | --- |
| Describe a model, generate or export it, open it in another app, reimport to inspect. | Chat with the agent and watch the same document change in the Studio. |
| A tessellated preview is all you can inspect. | Exact NURBS control nets and semantic SubD cages remain editable; meshes are derived previews. |
| Freeform NURBS, subdivision, and solid modeling live in separate tools. | Three geometry kernels share one document; NURBS sheets and SubD cages can be baked into Sculta solids. |
| The agent's history and your history are separate. | One revision log and one undo history for both. |
| Headless-only or API-only. | Chat + Studio, headless DSH, the CLI and the MCP (Model Context Protocol) bridge all use the same service. |

```text
DSH Chat (agent)                  Browser 3D Studio (you)
     |  tim3d_* tools                    |  /tim3d/*
     +---------- StudioService -----------+
              one document  ·  one undo history
```

The important architectural choice is that there is **one `StudioService`**. The seven tools, the Studio, the CLI and the MCP bridge are all clients of it. Whatever a client changes becomes one revision, one undo step, and one live update for the other clients.

## Pick your geometry

You do not have to choose a kernel by name. Start with what you are making:

| You want to make… | Start with | Why it fits |
| --- | --- | --- |
| A bottle, canopy, wing, or other smooth freeform | **NURBS** | Exact curved surfaces with editable control points, rational weights, knots, analytic curvature and seam inspection. |
| A leaf, cushion, creature, or other organic form from a simple cage | **SubD** | Catmull–Clark or Loop cages with arbitrary topology, display levels, creases, semi-sharp edges and corners. |
| A gear, bracket, housing, or other print-ready part | **Sculta solids** | CSG (constructive solid geometry, or boolean) operations, bevels, shells, pipes, gears and threads, with strict watertight checks and STEP/STL/3MF export. |
| A mixed object, such as a freeform skin on a solid base | **NURBS + Sculta** | Build both in one document; bake NURBS sheets to solids when you need booleans, thickness or STEP. |

Any of the three can share a document. NURBS control nets and SubD cages are the source of truth in their own layers; Sculta solids are solid geometry; render meshes are derived previews. A NURBS sheet or a SubD cage can be baked into a watertight Sculta solid when you need to cut, shell, print or export it. Visible freeform sources still block solid-only exports until you hide or bake them.

## NURBS: the main extension

NURBS (Non-Uniform Rational B-Splines) is the layer Tim 3D Studio adds beyond a solid or mesh kernel. It is an exact surface representation: the control net, rational weights and knots are the data, not a frozen preview mesh.

| You can… | What it includes |
| --- | --- |
| **Build** | point-grid interpolation, shared-basis section lofts, rotation-minimizing-frame sweeps, and exact revolutions about +Z (rational quadratic arcs, so circles are exact). |
| **Edit** | indexed control points, positive rational weights, exact knot insertion in U or V, materials and visibility; several edits can be committed atomically. |
| **Inspect** | degree, control-net size, knot multiplicities, rational-weight range, area, bounds, Gaussian K and mean H, principal-curvature extrema, minimum sampled principal radius and its location, a world-Z transverse-crown read-out, continuity, seam closure, collapsed poles, degenerate samples and boundary status. |
| **Analyze** | exact G0/G1/G2 (position, tangent-plane and normal-curvature) seam relations across surfaces, using the evaluator rather than a tessellation. |
| **Fit** | NURBS control points and optional non-anchor rational weights, or a SubD cage, toward multi-view orthographic silhouette targets; dry-run by default. |
| **Bake** | open sheets are solidified; closed sheets are loaded directly; when thickness is omitted, a decreasing-thickness ladder is tried on self-intersection. The result is a watertight Sculta part while the source stays in the document, hidden by default. |
| **Exchange** | `.3dm` writes exact `NurbsSurface` objects; GLB carries the tessellated display geometry. |

Under the hood are Cox–de Boor evaluation, exact rational derivatives, Boehm knot insertion, shared-basis lofting, RMF sweeps, rational circles, Gauss–Legendre area and analytic Gaussian/mean curvature. Read [NURBS in Tim 3D Studio](docs/NURBS.md) for the representation, tool parameters, analysis semantics and limits.

For a complete worked example, see **[Asteria 60](docs/examples/asteria-60/README.md)**: a 1:8 endurance GT concept whose exact 43×15 cubic NURBS body master is retained while a derived Sculta shell is cut for a real cockpit opening and two hinged doors. It adds a lowered cabin, pedal box, flat-12 engine, low gearbox and cleaned-up wheel/chassis clearances, for 11 NURBS surfaces and 135 supporting Sculta solids. The case page includes control nets, POV-Ray finishes, exports and an explicit validation and limits section.

NURBS surfaces are single untrimmed tensor-product patches. There is no trim-curve editing; use Sculta booleans, shells or a bake when you need a trimmed solid. The kernel also contains degree elevation, Coons patches and ruled surfaces, but those are not exposed through the `tim3d_nurbs` action yet.

## Tim 3D Studio and Sculta

Tim 3D Studio is built on [Sculta](https://github.com/wrong-nebula/sculta) and is **not** a fork of the Sculta repository. Sculta (formerly Forma) is a headless pure-Rust polyhedral engine by wrong-nebula, available as CLI, WebAssembly, npm package and MCP server. Tim 3D Studio embeds the published `sculta-3d` package as its solid kernel and adds a DSH-native workbench around it.

| | Sculta | Tim 3D Studio |
| --- | --- | --- |
| Primary form | Headless polyhedral engine, CLI, WASM, MCP | DSH plugin with a live browser Studio and chat tools |
| NURBS | Polyhedral kernel; no native rational NURBS surface layer | Exact rational NURBS surfaces: control nets, weights, knots, curvature, analytic seam analysis, fitting |
| Subdivision | Crease-aware Catmull–Clark `subsurf` in the solid kernel | Semantic Catmull–Clark/Loop cages with display levels, creases, semi-sharp tags, corners, limit probes and ring loops |
| Human interaction | Renders and scripts; no shared live viewport with the agent | Draggable NURBS control points, inspector, curvature shading, isocurves and shared history |
| Agent surfaces | CLI, npm/WASM, MCP | DSH host plugin (seven tools + embedded skill) and the same stdio MCP bridge |
| License | GPL-3.0-or-later | GPL-3.0-or-later (combined work; see [Provenance and licensing](docs/PROVENANCE.md)) |

**Choose Sculta** for a small, script-first headless engine when an agent needs solid modeling through a CLI, WASM or MCP without a browser.

**Choose Tim 3D Studio** when you want to work in DeepSeek Harness with a live viewport, when you need exact NURBS or native SubD cages, or when the agent's edits and your edits should share one history. Tim adds the eyes and hands around the engine: a shared Studio, draggable control points, an inspector and a single revision log.

For an agent-only hard-surface job, Sculta's CLI/MCP is direct and lean. For a chat-plus-canvas workflow with freeform surfaces, the shared Studio and the native NURBS layer are the reason to use Tim 3D Studio. The solid layer is the same Sculta engine, so forms can move between the two worlds through the same Sculta-Pipe language and export formats.

Sculta is used under its GPL-3.0-or-later license. Its copyright remains with the Sculta authors and contributors; Tim 3D Studio does not relicense Sculta. See [Provenance and licensing](docs/PROVENANCE.md) for the exact record.

## Inside the Studio

The inspector on the right has three tabs:

| Tab | What you can do |
| --- | --- |
| **Objects** | See NURBS surfaces, SubD cages and Sculta solids; toggle visibility and read object facts. |
| **Surface** | Read generator, degree, control net, area, bounds, seam/boundary status, Gaussian K and mean H ranges and material; edit control points, bake or delete. |
| **History** | Follow the shared revision log, including both human and agent entries. |

The toolbar gives you undo/redo, **view all** (the `Home` key also frames every visible part), view presets, control nets, isocurves, curvature shading, export and the inspector toggle. Opening or closing the inspector re-fits the current view automatically, so the model returns to a full View all framing. Export formats are GLB, exact Rhino `.3dm`, POV-Ray scene (`.pov`), PNG, STEP, STL, OBJ, 3MF and SVG. GLB and `.3dm` can carry freeform geometry; the solid-only formats need any visible NURBS/SubD surfaces hidden. A NURBS surface can be baked from the inspector; a SubD cage can be baked through the agent tools or CLI. The Studio PNG is the fast interaction preview. For a final ray-traced still, export a `.pov` scene and render it with external POV-Ray 3.8; the scene is derived from the same GLB geometry and the plugin does not invoke the renderer. See [Offline finish with POV-Ray](docs/POVRAY.md).

| Quiet Leaf study (NURBS + Sculta) | SubD inspector |
| --- | --- |
| ![Quiet Leaf study](docs/screenshots/live-quiet-leaf-dark.png) | ![SubD inspector](docs/screenshots/subd-inspector-level2-light.png) |

## For agents and other clients

The seven tools are the agent's hands on the same document:

| Tool | Purpose |
| --- | --- |
| `tim3d_solid` | Run one transactional Sculta-Pipe program: watertight solids, CSG, bevels, shells, pipes, gears, threads and materials. `strict` mode rolls back non-watertight results. |
| `tim3d_nurbs` | Create exact rational NURBS surfaces (`grid`, `loft`, `sweep`, `revolve`), inspect, edit points/weights/knots/materials, apply whole-surface affine transforms, delete, bake to a Sculta solid, or run the read-only analytic craft analysis. |
| `tim3d_intent` | Record named surface features and versioned design intents; inspect the ledger and current exact evaluation; add, revise or retire intents with an approval note. Geometry candidates whose target surfaces changed are preflighted: a violating candidate is rejected before the live document or history changes. |
| `tim3d_subd` | Create, inspect, edit or delete semantic Catmull–Clark/Loop cages: cage points, whole-cage affine transforms, display level, creases, semi-sharp tags, corners, cage refinement, ring loops and limit probes; bake closed cages directly or open cages with a solidify thickness into Sculta solids. |
| `tim3d_studio` | Inspect the live scene (including assembly groups/instances and group origins), rename the document (`setTitle`), edit group membership, naming and pivots (`setSolidGroup` / `renameGroup` / `setGroupPivot`), instance membership (`moveInstances`) and group-subtree transforms (`translateGroup` / `rotateGroup` / `scaleGroup`), load syntax references (including `wish`, `assembly` and `finish`), render (including a 2×2 front/right/back/left turnaround review sheet with an embedded view plan), export (including render-ready POV-Ray `.pov` scenes for external finishing), run read-only WishCheck acceptance with finish/file evidence, view-plan verification and current-model re-render comparison, undo/redo, or reset. |
| `tim3d_ddg` | Read-only mesh and discrete differential-geometry (DDG) diagnostics over Sculta parts, welded NURBS tessellations and derived SubD meshes: topology, quality, curvature, Laplacian residuals, seams, boundary-to-surface relations and optional containment sampling. |
| `tim3d_fit` | Fit a live NURBS surface or SubD cage to orthographic silhouette targets. Dry-run unless `apply=true`. |

The host also registers the `tim-3d-modeling` skill when its skills service is available, so the agent can load the full workflow, syntax references and rules on demand. A good agent loop is: `tim3d_studio(action="inspect")` and, when the document has them, `tim3d_intent(action="inspect")` → choose a wish category contract when relevant → create or edit with the appropriate kernel → read the returned geometry facts → run `tim3d_studio(action="check")` for a Wish delivery → render or export only when the result is valid. `tim3d_studio(action="reference", topic="intents" | "wish" | "nurbs" | "subd" | "ddg" | "assembly" | "finish" | "sculta")` loads the built-in syntax reference on demand. Geometry edits are preflighted against active intents; a rejected candidate changes neither live geometry nor history. To accept a design trade, explicitly revise or retire the affected intent with an approval note first; geometry edits cannot bypass an approved boundary. The Studio Inspector's **Design** tab shows the contract and approval history read-only. For a high-quality final still, export the POV scene with per-export `tessellation`, render it externally, and record the finish with WishCheck; the Studio preview is not the finish stage.

The repository also carries an optional project-level review skill, **`taste-3d`**, under `.agents/skills/taste-3d/`. It is a separate critic role for existing models: technical gates, a 10-item visual rubric, multi-view and target-scale evidence, batch comparison and bounded polish loops. It works with the new POV scene handoff. It is part of the source checkout, not embedded in the installed plugin.

### Use the same tools over MCP

The same seven tools are also a stdio MCP (Model Context Protocol) server (newline-delimited JSON-RPC 2.0) over the same `StudioService` and document. It speaks `initialize`, `notifications/initialized`, `tools/list` and `tools/call`; diagnostics go to stderr and protocol traffic goes to stdout.

The bridge imports the DSH tool-definition API. DSH supplies that API as a peer dependency when the plugin runs in a profile; outside DSH, install the matching `@deepseek-ai/dsh-tools` package and its required peer packages, or run the bridge from a source checkout (where the development dependency tree includes them).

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

### Headless CLI

The same service and persisted documents power a headless CLI:

```bash
node bin/tim3d.mjs demo vessel
node bin/tim3d.mjs demo aurora --format glb --out ./aurora.glb
node bin/tim3d.mjs demo vessel --format 3dm --out ./vessel.3dm
node bin/tim3d.mjs inspect cli-vessel
node bin/tim3d.mjs check cli-vessel --category vessel --out ./wishcheck.json
node bin/tim3d.mjs eval docs/wish-eval/wishes.v2.1.json --manifests ./wishcheck-manifests
node bin/tim3d.mjs bake cli-vessel tidal_vessel
node bin/tim3d.mjs group cli-vessel lid --group case/cover
node bin/tim3d.mjs title cli-vessel "Tidal Vessel — concept study"
node bin/tim3d.mjs rename-group cli-vessel case/cover case/lid
node bin/tim3d.mjs group-pivot cli-vessel case/lid --pivot center
node bin/tim3d.mjs translate-group cli-vessel case/lid --by 0,0,10
node bin/tim3d.mjs rotate-group cli-vessel case/lid --rotate 0,0,90
node bin/tim3d.mjs scale-group cli-vessel case/lid --scale 1.1
node bin/tim3d.mjs export cli-vessel --format step --out ./vessel.step
node bin/tim3d.mjs render cli-vessel --out ./vessel.png --view iso --size 1600
node bin/tim3d.mjs render cli-vessel --out ./vessel-turnaround.png --view turnaround --labels --size 2048
node bin/tim3d.mjs sessions
```

Run `node bin/tim3d.mjs help` for the full command list. State defaults to `~/.tim-3d-studio/sessions`; override it with `--state-dir`/`--export-dir` or the environment variables above.

`group` rewrites membership for a named base part. `rename-group` renames a group path for all named base parts and literal `inst()` instance nodes below it; non-literal `group=` expressions are rejected. `move-instances` moves the instance nodes directly in a group by rewriting literal `inst()` group arguments in place; `""` means the scene root. `group-pivot` sets a group's exported origin without changing membership and accepts `origin`, `center`, `base` or `x,y,z`. `translate-group` moves every base part and instance node in a group subtree by a vector (`--by x,y,z`), rewriting literal `inst()` `at=` expressions and appending one move block for base parts; group pivot definitions stay fixed. `rotate-group` rotates base-part-only group subtrees by Euler angles (`--rotate x,y,z`, degrees) around the group's current origin; instance-bearing subtrees are rejected. `scale-group` accepts a positive uniform factor or `x,y,z` (`--scale`) and scales base-part-only subtrees around the same origin; instance-bearing subtrees are rejected.

## Documentation

| I want to… | Start here |
| --- | --- |
| Install and run the Studio | This README: [Quick start](#quick-start) and [Try it](#try-it) |
| Build smooth freeform surfaces | [NURBS in Tim 3D Studio](docs/NURBS.md) |
| Audit exterior surface quality the way automotive Class-A teams do | [Surface quality](docs/SURFACE_QUALITY.md) |
| See a NURBS master with a derived cut body, hinged doors and a flat-12 | [Asteria 60](docs/examples/asteria-60/README.md) |
| Finish a model with an external POV-Ray render | [Offline finish with POV-Ray](docs/POVRAY.md) |
| Understand the runtime, diagrams, document model and transactions | [Architecture](docs/ARCHITECTURE.md) |
| Read the modeling-practice retrospective and design invariants | [From Wish to finish](docs/RETROSPECTIVE.md) |
| Understand versioned design intents, preflight and the Asteria 60 replay | [Design intent layer](docs/INTENTS.md) |
| Review a finished model as a separate critic | [taste-3d review skill](.agents/skills/taste-3d/SKILL.md) |
| See the Wish-mode field report | [Wish it. Hold it.](docs/WISHES.md) |
| Read the Wish reliability plan and WishCheck contract | [Wish reliability](docs/WISH_RELIABILITY.md) |
| Run or review the fixed Wish benchmark | [Wish evaluation](docs/wish-eval/README.md) |
| Review the 14-case hybrid baseline audit | [Wish baseline audit](docs/wish-eval/baseline-v1.md) |
| Review the first full fresh baseline run | [Fresh Wish baseline](docs/wish-eval/baseline-v1.1-fresh.md) |
| Review the v2 size-anchor rescore | [v2 rescore](docs/wish-eval/baseline-v2-rescore.md) |
| Review the repository-free clean-room pilot | [G02 pilot](docs/wish-eval/baseline-v2-clean-pilot.md) · [protocol](docs/wish-eval/clean-room.md) |
| Review the full v2.1 clean-room baseline | [Clean-room baseline](docs/wish-eval/baseline-v2.1-clean.md) |
| Connect another MCP client | [Use the same tools over MCP](#use-the-same-tools-over-mcp) |
| Read the installed plugin's detail page | [Plugin detail](docs/DETAIL.md) · [中文](docs/DETAIL.zh.md) |
| See release history | [Changelog](CHANGELOG.md) |
| Contribute | [Contributing](CONTRIBUTING.md) |
| Report a security issue | [Security](SECURITY.md) |
| Check license and attribution | [Provenance and licensing](docs/PROVENANCE.md) · [Third-party notices](THIRD_PARTY_NOTICES.md) |
| Know the current boundaries | [Limits](#limits) |

## Development

```bash
npm ci
npm run typecheck
npm test          # 241 unit/integration tests at this release
npm run build
npm run test:ui   # Playwright against the real StudioView + /tim3d/* protocol
npm run studio    # build and serve the development QA harness
```

`test:ui` requires Chrome/Chromium or Playwright's bundled browser (`npx playwright install chromium`). The CI workflow runs typecheck, tests and the production build. See [Architecture](docs/ARCHITECTURE.md) for the runtime topology, source-backed diagrams and [Contributing](CONTRIBUTING.md) for the development workflow, test expectations and licensing of contributions.

## Contributing

Issues and pull requests are welcome. Read [Contributing](CONTRIBUTING.md) for the development workflow, tests, Developer Certificate of Origin (DCO) sign-off and scope. For security reports, use [Security](SECURITY.md).

## Limits

- NURBS surfaces are single untrimmed tensor-product patches. There is no trim-curve editing; use Sculta booleans, shells or a bake for trimmed solids.
- `.3dm` is export-only. Sculta solids are written as meshes, not parametric boundary representations (B-reps); SubD is written as a derived mesh. Native import and Rhino round trips are not implemented.
- SubD is a semantic cage with a derived preview, not a complete production SubD kernel. UI cage-point and crease-tag editing, open tagged-cage limit previews and some boundary/tag interactions remain incomplete; `tim3d_subd` can edit cage points and tags. The derived mesh is not a Sculta solid by itself; use `tim3d_subd(action="bake")`, or hide it for solid-only exports.
- Coons patches, ruled surfaces and degree elevation exist in the NURBS kernel but are not exposed through the `tim3d_nurbs` tool yet.
- Baking uses tessellation. A thick, strongly twisted sheet can self-intersect; the default bake retries a decreasing thickness ladder when thickness is omitted, but an explicit thickness still fails rather than silently changing unless `autoThickness=true`.
- WishCheck and `tim3d eval` are document/evidence gates. On hosts that can read files, WishCheck opens a supplied multi-view PNG, runs the structural review-sheet heuristic (square 2×2, four non-blank panels, label-like marks) and verifies any embedded Studio view plan (ordered views, canonical labels, document id/revision/unit and a SHA-256 digest binding the plan to the decoded pixels). When a verified plan matches the current document id/revision/unit, it also re-renders the sheet from the current session (trying the SubD limit-preview variant when needed) and compares decoded pixels, adding `deliverables.multiview-render` pass/warn evidence; this rejects stale or externally modified sheets. Dataset v2.1 requires a labeled F/R/B/L turnaround with a verified plan; v2 accepted a quad or turnaround. Studio stamps quad/turnaround sheets, not single views; arbitrary external images without a valid plan, OCR of label pixels, and silhouette comparison remain manual/unverified. These gates cannot judge whether the model looks like the subject, whether the composition is good, or whether an external finish (for example procedural Cycles fur) is actually present in the GLB. The eval harness validates manifests; it does not run modeling sessions or replace manual review.
- `.pov` is a render-ready **scene handoff**, not a rendered image. It derives from the exported GLB, uses a studio auto-camera/rig, and maps glTF material factors approximately to classic POV-Ray finishes; it does not carry the Studio viewport camera, a document light rig, PBR textures/UVs or emissive practical lights. Set `floor=false` and supply `extraLights`/`rigScale` for interiors; opaque rooms can still occlude the auto camera. POV-Ray 3.8 must be installed and run separately. Per-export `tessellation` affects only GLB/POV exports and only NURBS; SubD detail follows its display level. WishCheck records the declared external finish but cannot verify that an external POV image came from the current `.pov`.
- Assembly facts are reported separately from named base solids: instance node copies appear in assembly counts and bounds, not in the `minVisibleSolids` count. GLB preserves native Sculta group/shared-mesh hierarchy only while no NURBS/SubD source is visible; mixed exports flatten and warn. NURBS/SubD transforms are undoable source edits and are not Sculta scene nodes. Base-part membership, group pivots, group renaming across base and literal-instance nodes, literal `inst()` instance membership, translation of all member geometry in a group subtree, and rotation/scaling of base-part-only group subtrees are editable through the tool, CLI and Inspector; group translation rewrites instance `at=` expressions in place and appends one move block for base parts, while group rotation and scaling use the group's current origin and positive factors. Group pivot definitions stay fixed. Non-literal `group=` expressions, rotation/scaling of instance-bearing subtrees and freeform repetition/membership remain unavailable. 3DM export mirrors group paths as flat path-named Rhino groups with ancestor membership for solid meshes and also writes a matching nested Rhino layer tree; each object sits on its deepest group layer, and ungrouped or freeform objects stay on the Default layer.
- DDG diagnostics run on derived triangle meshes and are tessellation-dependent. The NURBS craft analysis is the exact-curvature/seam path.
- Silhouette fitting is a local optimizer around supplied targets. Silhouette edge sets, visibility signs and nearest-target assignments are held fixed for a run; it is not a renderer and does not recover arbitrary topology.
- Design intents are a first slice: features are NURBS iso-lines, probes are sampled surface minimum radius and exact iso-line profiles, and both hard and soft intents currently block violating commits until explicitly revised or retired. Solid/clearance/SubD probes, per-edit waivers, parameterized recipes, candidate branches, UI editing of the ledger and solver-generated tradeoff frontiers remain future work; see [Design intent layer](docs/INTENTS.md). The gate checks active intents whose target surfaces changed, so title, material and unrelated-part edits are not blocked. Undo/redo and metadata edits are not re-gated.
- The WebGL viewport uses a standard depth buffer and does not apply polygon offset. Coincident or nearly coincident surfaces — for example a separate decal shell on top of a body — can z-fight at small scales. Model color boundaries as part of the body or keep enough surface separation.
- The seven tools are local-host tools. On DSH 0.3.0, calls routed to a remote execution host are refused because the tools do not declare `host: 'independent'`; the Studio document and geometry kernels live on the local host.
- The seven tool bodies do not yet consume DSH 0.3.0's `exec.signal`. A cancelled call may still finish its current local geometry/service operation; inspect the revision before retrying. The Studio document remains transactional.
- No model-specific fine-tuning is included. The plugin exposes ordinary DSH tools, a live Studio view and an MCP bridge.

## Data and security

- Studio documents are JSON under the configured state directory; exports go under the export directory or to a caller-supplied path. Use `TIM3D_STATE_DIR` and `TIM3D_EXPORT_DIR` to move defaults.
- One process should own a state directory/session at a time. The DSH host, CLI and MCP bridge cache documents in memory and do not merge concurrent writes.
- Browser routes require the custom `x-tim3d-client` header and check the request origin. Cross-origin simple requests cannot set the header, and the routes answer no CORS preflights. On DSH 0.3.0 and later, the host also authenticates web routes by default, so `/tim3d/*` requires a normal DSH Web session; unauthenticated calls are refused.
- The plugin makes no external network requests at runtime. Sculta, OpenNURBS/rhino3dm and the NURBS kernel run locally; the MCP bridge talks to its parent over stdio.
- The plugin scopes its CSS under `.tim3d-root` and does not modify the host application outside its view.

## License, provenance and credits

**GNU General Public License v3.0 or later (GPL-3.0-or-later).** The full license text is in [LICENSE](LICENSE). Copyright and third-party notices are in [NOTICE.md](NOTICE.md) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md); the detailed provenance record is in [Provenance and licensing](docs/PROVENANCE.md). The architecture diagrams are generated with [Archify](https://github.com/tt-a1i/archify); its notices are in [docs/architecture](docs/architecture/README.md).

Tim 3D Studio was inspired by and built on [Sculta](https://github.com/wrong-nebula/sculta) (formerly Forma). Sculta is distributed under GPL-3.0-or-later; Tim 3D Studio is a combined work and is therefore distributed under the same license. Sculta's copyright and license remain with its authors. The project is an independent work and is not endorsed by or affiliated with wrong-nebula, DeepSeek, Robert McNeel & Associates or Zhejiang University.

The optional `.pov` export emits a scene for an external POV-Ray 3.8 process. POV-Ray is AGPL-3.0-or-later; this repository does not distribute POV-Ray source or binaries and does not link its API. The generated `.pov` scene and the finish image are user artifacts, not GLB contents.

With thanks to:

- **wrong-nebula / Sculta** — the polyhedral engine, Sculta-Pipe, renderer and solid export machinery that the solid half is built on.
- **Robert McNeel & Associates / OpenNURBS / rhino3dm** — the `.3dm` export path.
- **three.js** — the WebGL viewport renderer.
- **DeepSeek Harness** — the plugin, tool, skill and session architecture that this project extends.
- **Archify** — the diagram engine and viewer used for the source-backed runtime topology and shared-revision sequence.
- **Zhejiang University computer-graphics course material** — a cross-checking reference for the NURBS implementation. Tim 3D Studio is an independent project and is not an official Zhejiang University product.
