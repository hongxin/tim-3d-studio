# Provenance and licensing

Tim 3D Studio is an independent open-source project. It was started after and inspired by **Sculta** (formerly **Forma**), and it integrates Sculta's published `sculta-3d` package as its solid kernel. This page records what is original, what comes from other projects, and how the licenses fit together. It is an engineering provenance record, not legal advice.

## At a glance

| Item | Detail |
| --- | --- |
| Project | Tim 3D Studio — <https://github.com/hongxin/tim-3d-studio> |
| Copyright | © 2026 Hongxin Zhang and Tim 3D Studio contributors |
| License | GPL-3.0-or-later |
| Solid kernel | `sculta-3d` 0.4.7, GPL-3.0-or-later, by wrong-nebula |
| Sculta role | Runtime dependency; provides polyhedral solids, Sculta-Pipe, studio renders and solid exports |
| Sculta source | <https://github.com/wrong-nebula/sculta> |
| Relationship | Independent downstream work; not a fork of the Sculta repository and not an official Sculta project |
| Endorsement | None claimed from wrong-nebula, DeepSeek, Robert McNeel & Associates or Zhejiang University |

The repository is named **Tim 3D Studio**; the installable DSH bundle and npm package are named **`tim-harness-3d-modeling`**.

## What is original to this project

Unless a file says otherwise, the following are original Tim 3D Studio work:

- the document model, transaction/undo system, service facade and port interfaces;
- the rational NURBS kernel, its constructors, exact rational treatment, curvature, tessellation, seam/collapsed-boundary detection and the analytic craft graph;
- the native Catmull–Clark and Loop subdivision implementation, crease/semi-sharp/corner rules, limit evaluation, ring-loop insertion and topology diagnostics;
- the DDG diagnostics, differentiable-geometry gradients and silhouette fitting;
- the DSH host plugin, tool definitions, `/tim3d/*` routes, embedded skill, CLI and stdio MCP bridge;
- the React/Three.js browser Studio, inspector, renderer and styling;
- the build scripts, tests, documentation, icon and its raster/social variants, preview rendering and screenshots.

The NURBS implementation was written for this project from standard published algorithms — Cox–de Boor evaluation, Boehm knot insertion, B-spline interpolation, degree elevation, rational derivatives and standard geometry-processing constructions. It was cross-checked against Zhejiang University computer-graphics course material. No third-party NURBS source code is vendored. The course material itself is not redistributed in this repository.

The public repository does not redistribute the internal research reference library (course PDFs, papers, third-party reference images or validation artifacts) used during development. Those materials remain under their own terms.

## What comes from Sculta

**Sculta** (formerly Forma) is a headless pure-Rust 3D polyhedral modeling engine by **wrong-nebula**, available as a CLI, WebAssembly library, npm package and MCP server. It is licensed under **GPL-3.0-or-later**. Copyright in Sculta is held by its authors and contributors.

Tim 3D Studio uses Sculta's published npm package, `sculta-3d` 0.4.7, at runtime for:

- the polyhedral solid kernel and watertight checks;
- the Sculta-Pipe language and transactional evaluation;
- per-part STL and other solid exports;
- the studio renderer used for PNG previews and certain exports.

The Sculta source tree is not vendored under `src/`. The adapter in `src/core/sculta/runtime.ts` and the surrounding Sculta calls are Tim 3D Studio code written against Sculta's public API. Sculta's engine, language semantics, renderer and exporters remain Sculta's work and remain under Sculta's copyright and license.

**No ownership of Sculta is claimed, and Sculta is not relicensed.** The project is a combined work: because it links to GPL-3.0-or-later Sculta code and is distributed as one DSH plugin, Tim 3D Studio is distributed under **GPL-3.0-or-later**. Copyright in any Sculta code that is part of the installed dependency remains with the Sculta authors and is governed by GPL-3.0-or-later.

If a future change copies or adapts code from Sculta into this repository, that code must retain its upstream copyright and license notice, remain under GPL-3.0-or-later, and be recorded here and in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).

Sculta was renamed from Forma during its development; older identifiers may still use the Forma name. This project refers to the current name, Sculta, except where it points at historical identifiers.

## Why GPL-3.0-or-later

Sculta is GPL-3.0-or-later. Tim 3D Studio calls into Sculta's engine, so the distributed plugin is a combined work and must be distributed under a GPL-compatible license. We chose GPL-3.0-or-later for the whole project:

- it is compatible with Sculta's license and with the permissive licenses of the other dependencies (MIT, Apache-2.0);
- every user receives the freedom to use, study, share and modify the software;
- improvements to the combined work remain available to the community.

The GPL does not transfer copyright away from the authors. Copyright in the original code remains with Hongxin Zhang and the project's contributors, and the authors may continue independent research and development. This distribution, however, is offered to everyone under GPL-3.0-or-later.

## GPL compliance record

This release is intended to satisfy the GPL-3.0-or-later source and notice obligations:

- **License text** — the complete GPL v3 text is in [LICENSE](../LICENSE).
- **"or later" grant** — stated in [NOTICE.md](../NOTICE.md), [README.md](../README.md), `package.json`, this page and the bundle banners.
- **Copyright notices** — in [NOTICE.md](../NOTICE.md), `package.json`, source banners and this page.
- **Third-party notices** — direct dependencies, versions, licenses and license texts are in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).
- **Source availability** — the complete source is in this repository and is also included in the published package's `src/` directory, together with build scripts and instructions.
- **Combined work** — Sculta is identified, credited and used under its GPL-3.0-or-later license.
- **Sculta source** — available from <https://github.com/wrong-nebula/sculta> and in the installed `sculta-3d` package with its LICENSE file.
- **No restricted research assets** — third-party research PDFs and reference images are not part of the public repository.
- **Build artifacts** — license banners and legal comments are retained in bundled output; the client bundle keeps the Three.js MIT notice in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) and in its bundled legal comments.

If you redistribute Tim 3D Studio (for example as a modified tarball or inside another product), keep the license and notices, include the corresponding source, and do not add restrictions that conflict with GPL-3.0-or-later.

## Other components

Direct runtime dependencies:

- **rhino3dm / OpenNURBS** 9.2.0 — MIT, by Robert McNeel & Associates and contributors; used for `.3dm` writing.
- **three.js** 0.187.0 — MIT; used for the browser viewport. Three.js is included in the built client bundle, so its copyright and permission notice is included in this repository's notices and in the bundle's legal comments.
- **@deepseek-ai/dsh-tools** 0.2.2-rc.5 — MIT, by DeepSeek; provided by the DeepSeek Harness host as a peer dependency and used by the DSH tool and MCP definitions.

Development and test dependencies (not loaded by the installed plugin at runtime) include TypeScript (Apache-2.0), esbuild (MIT), tsx (MIT), Playwright (Apache-2.0), React and React DOM (MIT). Versions and license texts are recorded in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) and `package-lock.json`.

## Research references and names

- **Zhejiang University computer-graphics course material** was used as an independent cross-check for NURBS algorithms. Tim 3D Studio is not an official Zhejiang University product and claims no endorsement by the university.
- **DeepSeek Harness**, **sculta-3d**, **Sculta**, **Forma**, **Rhino**, **OpenNURBS**, **three.js**, **Zhejiang University** and other names are the names of their respective projects or institutions and are used here descriptively. No trademark rights are granted by this project.

## Contact

Questions about provenance or licensing can be sent to **Hongxin Zhang** at <hongxin.zhang@gmail.com>, or raised as an issue at <https://github.com/hongxin/tim-3d-studio/issues>.
