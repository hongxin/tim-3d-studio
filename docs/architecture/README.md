# Architecture diagrams

The two diagrams used by [Architecture](../ARCHITECTURE.md) are generated with
[Archify](https://github.com/tt-a1i/archify) (3.3.5) from the editable JSON
sources in this folder.

| Diagram | Interactive | Static | Source |
| --- | --- | --- | --- |
| Runtime topology | [runtime-topology.html](runtime-topology.html) | [light](../assets/runtime-topology-light.svg) · [dark](../assets/runtime-topology-dark.svg) | [runtime-topology.architecture.json](runtime-topology.architecture.json) |
| One document, two editors | [live-edit-sequence.html](live-edit-sequence.html) | [light](../assets/live-edit-sequence-light.svg) · [dark](../assets/live-edit-sequence-dark.svg) | [live-edit-sequence.sequence.json](live-edit-sequence.sequence.json) |

The HTML files are self-contained Archify viewers. The Markdown documentation
embeds the static SVGs with a `prefers-color-scheme` switch and links to the
interactive versions. The runtime topology also carries the Archify cards for
the optional hosts, the embedded skill and `rhino3dm`; those cards are visible in
the interactive version.

The code evidence is pinned to
`965e44230251d6a9056cdf6feb80717a1256dba5` (v0.2.4) in each diagram's
`meta.repository`. Archify verifies the per-component `sources` against that
revision, not the working tree. The candidate JSON files are the sources of
truth; the HTML and SVG files are generated.

## Regenerate

Archify is a documentation tool, not a runtime dependency. Install the Archify
skill from its repository, then run these commands from the repository root.
`<archify>` is the installed skill directory.

```bash
node <archify>/bin/archify.mjs finalize architecture \
  docs/architecture/runtime-topology.architecture.json \
  docs/architecture/runtime-topology.html \
  --repo-root . --quality showcase

node <archify>/bin/archify.mjs finalize sequence \
  docs/architecture/live-edit-sequence.sequence.json \
  docs/architecture/live-edit-sequence.html \
  --repo-root . --quality showcase

node <archify>/bin/export-svg.mjs \
  docs/architecture/runtime-topology.html \
  docs/assets/runtime-topology-light.svg light

node <archify>/bin/export-svg.mjs \
  docs/architecture/live-edit-sequence.html \
  docs/assets/live-edit-sequence-light.svg light
```

Use the same commands with `dark` for the dark SVGs. `finalize` includes the
automated browser check. When re-running after a candidate change, give the run
a fresh `--out-dir` so its browser evidence does not overwrite earlier evidence.
The delivery receipts (`*.delivery.json`) sit beside the HTML.

## Licences and credits

Archify is **Apache-2.0**, with MIT-licensed historical contributions and
third-party notices. The generated HTML includes the Archify viewer runtime, so
its notices ship with it in this folder:

- [ARCHIFY-LICENSE](ARCHIFY-LICENSE)
- [ARCHIFY-LICENSE-MIT](ARCHIFY-LICENSE-MIT)
- [ARCHIFY-NOTICE](ARCHIFY-NOTICE)
- [ARCHIFY-THIRD-PARTY-NOTICES.md](ARCHIFY-THIRD-PARTY-NOTICES.md)

Tim 3D Studio remains GPL-3.0-or-later. The diagrams were authored for this
project; Archify's licences cover its runtime and templates, not the project's
model or documentation content.
