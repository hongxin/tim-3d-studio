#!/usr/bin/env node
/**
 * Build pipeline for Tim 3D Studio.
 *
 *   host       → lib/index.js   (DSH host plugin, all local code bundled,
 *                                 npm packages resolved at runtime)
 *   client     → lib/client.js  (browser plugin wrapped for DSH's lazy-CJS
 *                                 window.__ModuleLoader__ protocol)
 *   cli        → lib/cli.js + bin/tim3d.mjs
 *   mcp        → lib/mcp.js + bin/tim3d-mcp.mjs (stdio bridge for other
 *                                 MCP clients; shares tim3d_* host tools)
 *   standalone → dev-out/       (development-only local harness used for UI QA;
 *                                 it is not part of the installed plugin)
 */

import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const mode = process.argv[2] ?? 'all';
const targets = mode === 'all' ? ['host', 'client', 'cli', 'mcp'] : [mode];

const banner = `Tim 3D Studio ${pkg.version} | ${pkg.license} | Copyright (C) 2026 Hongxin Zhang and Tim 3D Studio contributors | ${String(pkg.homepage || pkg.repository?.url || '').replace(/#readme$/, '')}`;
const legalBanner = `/*! ${banner} */`;

// The browser client bundles three.js and the standalone QA bundle also
// bundles React. Keep their MIT notices in the distributed JavaScript itself
// as well as in THIRD_PARTY_NOTICES.md.
const MIT_LICENSE_TEXT = `Permission is hereby granted, free of charge, to any person obtaining a copy of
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
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;
const THREE_NOTICE = `three.js 0.187.0 — MIT License\nCopyright (c) 2010-2026 three.js authors\n\n${MIT_LICENSE_TEXT}`;
const CLIENT_THIRD_PARTY_BANNER = `/*!\n${THREE_NOTICE}\n*/`;
const STANDALONE_THIRD_PARTY_BANNER = `/*!\nthree.js 0.187.0 — MIT License\nCopyright (c) 2010-2026 three.js authors\n\nReact, React DOM and Scheduler — MIT License\nCopyright (c) Meta Platforms, Inc. and affiliates.\n\n${MIT_LICENSE_TEXT}\n*/`;

const libDir = path.join(root, 'lib');
fs.mkdirSync(libDir, { recursive: true });

function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
}

async function buildHost() {
  await build({
    entryPoints: [path.join(root, 'src/host/index.ts')],
    outfile: path.join(libDir, 'index.js'),
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    packages: 'external',
    sourcemap: true,
    banner: { js: legalBanner },
    legalComments: 'eof',
    logLevel: 'warning',
  });
  console.log('built host  → lib/index.js');
}

const CLIENT_ID = pkg.name;

async function buildClient() {
  const result = await build({
    entryPoints: [path.join(root, 'src/client/index.tsx')],
    bundle: true,
    write: false,
    platform: 'browser',
    format: 'cjs',
    target: ['es2022'],
    external: ['react'],
    jsx: 'transform',
    jsxFactory: 'React.createElement',
    jsxFragment: 'React.Fragment',
    loader: { '.css': 'text' },
    sourcemap: false,
    minify: false,
    legalComments: 'eof',
    logLevel: 'warning',
  });
  if (result.outputFiles.length !== 1) throw new Error('client build produced an unexpected number of outputs');
  const code = result.outputFiles[0].text;
  const wrapped = `${legalBanner}
${CLIENT_THIRD_PARTY_BANNER}
/* Tim 3D Studio client — built for the DeepSeek Harness module loader. */
window.__ModuleLoader__.load({
  id: ${JSON.stringify(CLIENT_ID)},
  factory(require) {
    var module = { exports: {} };
    var exports = module.exports;
${code}
    return module.exports;
  }
});
`;
  const outfile = path.join(libDir, 'client.js');
  fs.writeFileSync(outfile, wrapped);
  // A lightweight syntax gate. The file references a browser global only when evaluated.
  const check = await build({
    stdin: { contents: wrapped, loader: 'js', resolveDir: root },
    write: false,
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    logLevel: 'silent',
  });
  if (check.errors.length) throw new Error('client bundle failed syntax validation');
  console.log(`built client → lib/client.js (${(wrapped.length / 1024).toFixed(1)} kB, id ${CLIENT_ID})`);
}

async function buildCli() {
  await build({
    entryPoints: [path.join(root, 'src/cli/index.ts')],
    outfile: path.join(libDir, 'cli.js'),
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    packages: 'external',
    sourcemap: true,
    banner: { js: legalBanner },
    legalComments: 'eof',
    logLevel: 'warning',
  });
  ensureDir(path.join(root, 'bin'));
  const bin = path.join(root, 'bin/tim3d.mjs');
  fs.writeFileSync(
    bin,
    `#!/usr/bin/env node\n${legalBanner}\nimport { main } from '../lib/cli.js';\nmain(process.argv.slice(2)).catch((error) => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });\n`,
  );
  fs.chmodSync(bin, 0o755);
  console.log('built cli   → lib/cli.js + bin/tim3d.mjs');
}


async function buildMcp() {
  await build({
    entryPoints: [path.join(root, 'src/mcp/index.ts')],
    outfile: path.join(libDir, 'mcp.js'),
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    packages: 'external',
    sourcemap: true,
    banner: { js: legalBanner },
    legalComments: 'eof',
    logLevel: 'warning',
  });
  ensureDir(path.join(root, 'bin'));
  const bin = path.join(root, 'bin/tim3d-mcp.mjs');
  fs.writeFileSync(
    bin,
    `#!/usr/bin/env node\n${legalBanner}\nimport { main } from '../lib/mcp.js';\nmain(process.argv.slice(2)).catch((error) => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });\n`,
  );
  fs.chmodSync(bin, 0o755);
  console.log('built mcp   → lib/mcp.js + bin/tim3d-mcp.mjs');
}

async function buildStandalone() {
  // Development-only standalone mount for the exact same StudioView component
  // and the real /tim3d/* protocol against a local StudioService. It exists
  // for visual QA outside an authenticated DSH browser session.
  const outDir = path.join(root, 'dev-out');
  ensureDir(outDir);
  const result = await build({
    entryPoints: [path.join(root, 'src/client/standalone.tsx')],
    bundle: true,
    write: false,
    platform: 'browser',
    format: 'iife',
    target: ['es2022'],
    jsx: 'transform',
    jsxFactory: 'React.createElement',
    jsxFragment: 'React.Fragment',
    loader: { '.css': 'text' },
    banner: { js: `${legalBanner}\n${STANDALONE_THIRD_PARTY_BANNER}` },
    legalComments: 'eof',
    logLevel: 'warning',
  });
  fs.writeFileSync(path.join(outDir, 'standalone.js'), result.outputFiles[0].text);
  console.log('built QA    → dev-out/standalone.js');
}

for (const target of targets) {
  switch (target) {
    case 'host':
      await buildHost();
      break;
    case 'client':
      await buildClient();
      break;
    case 'cli':
      await buildCli();
      break;
    case 'mcp':
      await buildMcp();
      break;
    case 'standalone':
      await buildStandalone();
      break;
    default:
      throw new Error(`unknown build target "${target}"`);
  }
}
