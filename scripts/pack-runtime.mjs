#!/usr/bin/env node
/**
 * Build a runtime-only npm tarball for Tim 3D Studio.
 *
 * The normal package (`npm pack`) intentionally carries docs and examples, but
 * a benchmark or other isolated agent run must not receive the Wish prompts,
 * historical gallery evidence or baseline reports. This script copies only the
 * files needed to run the DSH plugin, the CLI and the MCP bridge, then writes a
 * tarball whose file list is verified to contain no such material.
 *
 *   node scripts/pack-runtime.mjs [--out <dir>] [--json]
 *
 * `lib/` must already be built (run `npm run build` first).
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const RUNTIME_FILES = [
  'lib',
  'bin',
  'cordis.patch.yml',
  'locale',
  'icon.svg',
  'LICENSE',
  'NOTICE.md',
  'THIRD_PARTY_NOTICES.md',
];

export const FORBIDDEN_PACKAGE_PREFIXES = ['docs/', 'src/', 'scripts/', 'tests/', '.qa/', '.github/'];

/** Return the package.json that should be shipped inside a runtime tarball. */
export function runtimePackageJson(pkg) {
  const result = { ...pkg };
  delete result.scripts;
  delete result.devDependencies;
  result.files = [...RUNTIME_FILES];
  return result;
}

/** Source maps embed source text, notes and local paths; omit them from a blind benchmark package. */
export function removeRuntimeSourceMaps(directory) {
  let removed = 0;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) removed += removeRuntimeSourceMaps(full);
    else if (entry.isFile() && entry.name.endsWith('.map')) {
      fs.rmSync(full);
      removed++;
    }
  }
  return removed;
}

function fail(message) {
  console.error(`pack-runtime: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  let outDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  let root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  let json = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') json = true;
    else if (arg === '--root') {
      if (!argv[i + 1]) fail('--root requires a directory');
      root = argv[++i];
    } else if (arg.startsWith('--root=')) root = arg.slice(7);
    else if (arg === '--out') {
      if (!argv[i + 1]) fail('--out requires a directory');
      outDir = argv[++i];
    } else if (arg.startsWith('--out=')) outDir = arg.slice(6);
    else if (!arg.startsWith('-')) outDir = arg;
    else fail(`unknown option ${arg}`);
  }
  return { root: path.resolve(root), outDir: path.resolve(outDir), json };
}

export function packRuntime({ root, outDir }) {
  const libIndex = path.join(root, 'lib', 'index.js');
  if (!fs.existsSync(libIndex)) fail('lib/index.js is missing; run "npm run build" first');
  fs.mkdirSync(outDir, { recursive: true });
  const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'tim3d-runtime-'));
  const npmCache = fs.mkdtempSync(path.join(os.tmpdir(), 'tim3d-runtime-npm-'));
  try {
    for (const entry of RUNTIME_FILES) {
      const source = path.join(root, entry);
      if (!fs.existsSync(source)) fail(`runtime input is missing: ${entry}`);
      fs.cpSync(source, path.join(staging, entry), { recursive: true });
    }
    const excludedSourceMaps = removeRuntimeSourceMaps(path.join(staging, 'lib'));
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    fs.writeFileSync(path.join(staging, 'package.json'), `${JSON.stringify(runtimePackageJson(pkg), null, 2)}\n`);
    const packed = spawnSync(
      'npm',
      ['pack', '--json', '--ignore-scripts', '--pack-destination', outDir],
      {
        cwd: staging,
        encoding: 'utf8',
        env: { ...process.env, npm_config_cache: npmCache },
      },
    );
    if (packed.status !== 0) fail(packed.stderr || packed.stdout || 'npm pack failed');
    let report;
    try {
      report = JSON.parse(packed.stdout);
    } catch {
      fail(`npm pack did not return JSON: ${packed.stdout}`);
    }
    const result = Array.isArray(report) ? report[0] : report;
    if (!result?.filename) fail('npm pack did not report a tarball filename');
    const bad = (result.files ?? []).map((file) => file.path).filter(
      (file) => FORBIDDEN_PACKAGE_PREFIXES.some((prefix) => file.startsWith(prefix)),
    );
    if (bad.length > 0) fail(`runtime tarball contains excluded paths: ${bad.join(', ')}`);
    const tarball = path.join(outDir, result.filename);
    return {
      tarball,
      version: pkg.version,
      files: (result.files ?? []).map((file) => file.path),
      size: result.size,
      unpackedSize: result.unpackedSize,
      shasum: result.shasum,
      excludedSourceMaps,
    };
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
    fs.rmSync(npmCache, { recursive: true, force: true });
  }
}

const invoked = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  const { root, outDir, json } = parseArgs(process.argv.slice(2));
  const result = packRuntime({ root, outDir });
  if (json) console.log(JSON.stringify(result, null, 2));
  else {
    console.log(
      `${result.tarball}\n${result.files.length} files, ${result.size} compressed bytes; runtime-only; source maps excluded: ${result.excludedSourceMaps}`,
    );
  }
}
