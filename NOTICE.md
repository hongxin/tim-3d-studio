# Notices

**Tim 3D Studio**  
Copyright (C) 2026 Hongxin Zhang <hongxin.zhang@gmail.com>  
Copyright (C) 2026 Tim 3D Studio contributors

This program is free software: you can redistribute it and/or modify it under
the terms of the GNU General Public License as published by the Free Software
Foundation, either version 3 of the License, or (at your option) any later
version. See [LICENSE](LICENSE) for the complete license text.

This program is distributed in the hope that it will be useful, but WITHOUT ANY
WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A
PARTICULAR PURPOSE. See the GNU General Public License for more details.

## The Sculta relationship

Tim 3D Studio was inspired by and is built on **Sculta** (formerly **Forma**),
the headless polyhedral modeling engine by **wrong-nebula**. Sculta is
distributed under **GPL-3.0-or-later** and is available at
<https://github.com/wrong-nebula/sculta>.

This project uses Sculta through the published `sculta-3d` 0.4.7 npm package for
polyhedral solids, Sculta-Pipe evaluation, solid export and studio rendering.
The Sculta source tree is not vendored in this repository. Sculta's copyright
and license remain with the Sculta authors and contributors; Tim 3D Studio does
not relicense Sculta. Because Tim 3D Studio is a combined work with Sculta, the
whole distribution is licensed under GPL-3.0-or-later.

Tim 3D Studio is an independent project. It is not a fork of the Sculta
repository and is not an official or endorsed Sculta, DeepSeek, Robert McNeel &
Associates or Zhejiang University product.

The detailed provenance record is [docs/PROVENANCE.md](docs/PROVENANCE.md).

## Upstream and third-party work

- **Sculta / sculta-3d** — headless polyhedral modeling engine and Sculta-Pipe
  language by wrong-nebula; **GPL-3.0-or-later**. Sculta's engine, language,
  renderer and solid exporters are Sculta's work. See
  [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for the version used.
- **OpenNURBS / rhino3dm** — Robert McNeel & Associates distributes OpenNURBS
  and the `rhino3dm` WebAssembly bindings under a permissive MIT-style license.
  Tim 3D Studio uses `rhino3dm` 9.2.0 to write Rhino-compatible `.3dm` files.
- **three.js** — the WebGL viewport renderer; MIT. Its copyright and permission
  notice is retained in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and in
  the built browser bundle's legal comments.
- **DeepSeek Harness / @deepseek-ai/dsh-tools** — the plugin, tool, skill and
  session architecture this project extends; MIT. DSH packages are supplied by
  the host as peer dependencies and are not vendored here.
- **Archify** — the diagram engine and viewer by tt-a1i / Cocoon AI used to
  generate the runtime-topology and shared-revision sequence diagrams in
  `docs/architecture/`; **Apache-2.0**, with MIT-licensed historical
  contributions and third-party notices. The interactive HTML files embed
  Archify's viewer runtime. Archify is a documentation-only tool and is not part
  of the plugin runtime. See [docs/architecture](docs/architecture/README.md)
  for the license, notice and third-party files.
- **Zhejiang University computer-graphics course material** — an independent
  cross-checking reference for the NURBS implementation. The NURBS code in
  `src/core/nurbs/` was written for this project from standard published
  algorithms (Cox–de Boor, Boehm, B-spline interpolation, degree elevation,
  rational derivatives, and standard geometry-processing constructions). No
  third-party NURBS source code is vendored, and the course material itself is
  not redistributed here. Tim 3D Studio is an independent project and is not an
  official Zhejiang University product.

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for versions, license
identifiers and full notices for the distributed dependencies.
