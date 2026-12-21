# Contributing

Issues and pull requests are welcome. This project is a DeepSeek Harness plugin
for 3D modeling; changes should keep the shared document, the agent tools and
the browser Studio on the same semantics.

## Development setup

```bash
npm ci
npm run typecheck
npm test
npm run build
```

`npm test` currently runs 168 unit/integration tests. `npm run test:ui` drives
the real StudioView and `/tim3d/*` protocol with Playwright and needs Chrome or
Chromium. `npm run studio` serves the development QA harness.

Node.js `>=22.19` and DeepSeek Harness `>=0.2.2-rc.5 <0.3.0` are supported.

## Before opening a pull request

- Run `npm run typecheck`, `npm test` and `npm run build`.
- Add or update a test when behavior changes. Geometry changes should cover
  exactness, rollback and export paths where relevant.
- Keep the live document synchronous and transactional: mutations must go
  through the service, validate a candidate document, commit one revision and
  publish an SSE event.
- Do not regress the local-only guarantees: no unrequested network calls, no
  unauthenticated cross-origin routes, no changes to the host outside the
  Studio view.
- Update the relevant documentation in `docs/` and the notices when you add a
  dependency, a tool field or a new capability.

## Licensing of contributions

Tim 3D Studio is licensed under **GPL-3.0-or-later**. By contributing, you agree
that your contribution is licensed under the same terms, and that you have the
right to submit it. Use the Developer Certificate of Origin sign-off:

```bash
git commit -s
```

If a change includes third-party code, identify it, keep its upstream
copyright and license notice, update [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md),
and do not add a license that conflicts with GPL-3.0-or-later. Code copied or
adapted from Sculta remains under GPL-3.0-or-later and must be attributed to
Sculta. See [docs/PROVENANCE.md](docs/PROVENANCE.md).

AI-assisted contributions are welcome, but the person submitting them is
responsible for reviewing the result, the tests and the licensing.

## Scope

- Do not commit local research libraries, reference PDFs, private session data,
  exports, credentials or generated caches.
- Do not vendor DSH, Sculta or other dependency source trees.
- Keep the bundled dependency conventions used by package.json: Sculta, rhino3dm
  and three are runtime dependencies; `@deepseek-ai/dsh-tools` is a peer and a
  development dependency.

## Documentation

The key documents are:

- [README.md](README.md) / [README.zh-CN.md](README.zh-CN.md)
- [Architecture](docs/ARCHITECTURE.md)
- [NURBS](docs/NURBS.md)
- [Provenance and licensing](docs/PROVENANCE.md)
- [Third-party notices](THIRD_PARTY_NOTICES.md)

Keep tool parameters and examples consistent with the source definitions in
`src/host/tools.ts` and the embedded reference text in `src/core/manual.ts`.
