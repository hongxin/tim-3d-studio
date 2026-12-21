# Third-party notices

Tim 3D Studio is licensed under **GPL-3.0-or-later**. The versions below are the
versions resolved by `package-lock.json` at the time of the 0.1.0 release.
Dependencies are installed from their registries; their source is not vendored,
except where the browser bundle includes Three.js code. Sculta's
GPL-3.0-or-later license applies to the combined work.

## Direct runtime dependencies

| Package | Version | License | Use |
| --- | --- | --- | --- |
| `sculta-3d` | 0.4.7 | GPL-3.0-or-later | Headless polyhedral modeling, strict Sculta-Pipe transactions, watertight solids, STEP/STL/OBJ/3MF/SVG export, and studio PNG previews. |
| `rhino3dm` | 9.2.0 | MIT (OpenNURBS) | OpenNURBS WebAssembly bindings used to write exact NURBS surfaces and solid/subdivision meshes to Rhino `.3dm`. |
| `three` | 0.187.0 | MIT | WebGL viewport rendering, ray picking, control-net overlays and curvature shading. Included in the built browser client bundle. |
| `fflate` | 0.8.4 | MIT | Browser-safe zlib compression used by the review-sheet PNG decoder/encoder. |
| `@deepseek-ai/dsh-tools` | 0.2.2-rc.5 | MIT | DSH tool-definition API used by the host plugin and MCP bridge. Declared as a peer dependency and provided by the DeepSeek Harness host; also a development dependency for this repository's tests. |

### Sculta

Sculta (formerly Forma) is a lightweight pure-Rust headless 3D polyhedral
modeling engine, CLI, WebAssembly library and MCP server. Author:
**wrong-nebula**. License: **GPL-3.0-or-later**. Copyright is held by the Sculta
authors and contributors. Project:
<https://github.com/wrong-nebula/sculta>. The package's license text is at
`node_modules/sculta-3d/LICENSE` after installation and the GPL-3.0 text is
also reproduced in this repository's [LICENSE](LICENSE).

Sculta provides the solid kernel and Sculta-Pipe language used by
`tim3d_solid`, the bake target for `tim3d_nurbs`, studio PNG rendering and
several export formats. Sculta is not vendored; it is consumed through the
published npm package. See [docs/PROVENANCE.md](docs/PROVENANCE.md) for the
provenance and GPL compliance record.

### fflate

`fflate` 0.8.4, copyright (c) 2026 Arjun Barrett, is distributed under the MIT
License. Project: <https://github.com/101arrowz/fflate>. It supplies the synchronous
zlib-compatible compression used by the browser-safe PNG compositor for
multi-view review sheets. The package is a direct runtime dependency but not
loaded by the Studio's WebGL viewport.

### OpenNURBS / rhino3dm

`rhino3dm` is a JavaScript/WebAssembly library built on the openNURBS toolkit,
providing RhinoCommon-style APIs and a `.3dm` reader/writer. The packaged
`rhino3dm` 9.2.0 declares MIT in its package metadata and its author is
"Robert McNeel & Associates and contributors". OpenNURBS and its SDKs are made
available by Robert McNeel & Associates under the MIT License (copyright
1993–2026 Robert McNeel & Associates); the same license covers `rhino3dm`.
Project: <https://github.com/mcneel/rhino3dm>. License reference:
<https://developer.rhino3d.com/license/>.

The MIT license permits use, copying, modification, distribution, sublicensing
and sale, provided that the copyright notice and permission notice are included
in all copies or substantial portions of the software. The software is provided
"as is", without warranty of any kind.

### three.js

three.js 0.187.0, copyright 2010–2026 three.js authors, is distributed under
the MIT License. Project: <https://threejs.org>. Three.js is bundled into the
built browser client. Its copyright and permission notice is reproduced here
and retained in the bundle's legal comments.

### DeepSeek Harness tools API

`@deepseek-ai/dsh-tools` 0.2.2-rc.5 is published by DeepSeek under the MIT
License. Project: <https://github.com/deepseek-ai/deepseek-harness>. Tim 3D
Studio's supported DSH range is `>=0.2.2-rc.5 <0.3.0`; the host supplies its
own installed copy of the DSH tools API at runtime.

### React and React DOM (development and standalone only)

The DSH client bundle treats React as external and uses the React instance
supplied by DeepSeek Harness. The standalone QA harness and development tooling
use React and React DOM 19.3.1 under the MIT License. Project:
<https://react.dev/>.

## Build and test dependencies

These packages are not loaded by the installed plugin at runtime. They are used
to build, type-check and test the project.

| Package | Version | License |
| --- | --- | --- |
| `esbuild` | 0.28.2 | MIT |
| `typescript` | 5.9.3 | Apache-2.0 |
| `tsx` | 4.23.16 | MIT |
| `playwright` | 1.64.1 | Apache-2.0 |

The build scripts are original to this project. Playwright is used only for the
browser smoke test and never ships in the plugin's host or client bundles.
TypeScript's Apache-2.0 terms and Playwright's Apache-2.0 terms apply to those
development tools; neither is distributed in the released plugin bundle.

## MIT license text

The following license text applies to `rhino3dm` / OpenNURBS, three.js,
`@deepseek-ai/dsh-tools`, React and React DOM, each under the copyright notice
listed above or below:

- rhino3dm / OpenNURBS: Copyright (c) 1993–2026 Robert McNeel & Associates. All Rights Reserved.
- three.js: Copyright © 2010–2026 three.js authors.
- `@deepseek-ai/dsh-tools`: Copyright (c) 2026 DeepSeek.
- React and React DOM: Copyright (c) Meta Platforms, Inc. and affiliates.

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## Archify (documentation diagrams)

The runtime-topology and shared-revision sequence diagrams are generated with
**Archify** 3.3.5, an open-source interactive diagram engine by tt-a1i / Cocoon
AI: <https://github.com/tt-a1i/archify>. Archify is distributed under the
**Apache License 2.0**, with MIT-licensed historical contributions and its own
third-party notices. The self-contained HTML files under `docs/architecture/`
embed Archify's viewer runtime. Archify is a documentation tool only and is not
part of the Tim 3D Studio plugin runtime.

The Archify license, notice and third-party notices ship with the diagrams in
[docs/architecture](docs/architecture/README.md):

- [ARCHIFY-LICENSE](docs/architecture/ARCHIFY-LICENSE)
- [ARCHIFY-LICENSE-MIT](docs/architecture/ARCHIFY-LICENSE-MIT)
- [ARCHIFY-NOTICE](docs/architecture/ARCHIFY-NOTICE)
- [ARCHIFY-THIRD-PARTY-NOTICES.md](docs/architecture/ARCHIFY-THIRD-PARTY-NOTICES.md)

## Artwork and documentation

`icon.svg`, its raster variants `docs/assets/icon-180.png` and
`docs/assets/icon-512.png`, `docs/assets/social-card.png`, `docs/preview.svg`,
the screenshots under `docs/screenshots/`, and the documentation were created
for Tim 3D Studio, except the two Archify-generated diagrams and their static
SVGs described above. The preview contains a
rendering of the project's own Tidal Vessel study. No third-party research
figures or reference images are redistributed in this repository.

For the full provenance and GPL compliance record, see
[docs/PROVENANCE.md](docs/PROVENANCE.md).
