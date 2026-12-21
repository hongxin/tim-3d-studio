import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const packScript = path.join(root, 'scripts', 'pack-runtime.mjs');

test('pack:runtime excludes benchmark material and repo sources', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tim3d-runtime-pack-test-'));
  const fixture = path.join(dir, 'fixture');
  const out = path.join(dir, 'out');
  try {
    for (const [file, content] of Object.entries({
      'package.json': JSON.stringify({ name: 'tim-runtime-fixture', version: '0.0.1', license: 'MIT' }),
      'lib/index.js': 'export {};\n',
      'lib/index.js.map': '{"sources":["src/private.ts"],"sourcesContent":["secret source"]}\n',
      'bin/tim3d.mjs': '#!/usr/bin/env node\n',
      'cordis.patch.yml': '[]\n',
      'locale/en.json': '{}\n',
      'icon.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>\n',
      LICENSE: 'MIT\n',
      'NOTICE.md': '# Notice\n',
      'THIRD_PARTY_NOTICES.md': '# Third-party notices\n',
      'docs/wish-eval/wishes.v2.json': '{"secret":"benchmark"}\n',
      'src/private.ts': 'export const marker = "source";\n',
      'scripts/private.mjs': 'console.log("script");\n',
      'tests/private.test.ts': '// test\n',
      '.qa/private.json': '{"evidence":true}\n',
      '.credentials.yaml': 'refs: {}\n',
      '.env': 'SECRET=do-not-ship\n',
    })) {
      const filePath = path.join(fixture, file);
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, content);
    }
    const result = spawnSync(
      process.execPath,
      [packScript, '--root', fixture, '--out', out, '--json'],
      { cwd: root, encoding: 'utf8' },
    );
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const report = JSON.parse(result.stdout) as { tarball: string; files: string[]; excludedSourceMaps: number };
    assert.ok(fs.existsSync(report.tarball));
    assert.ok(report.files.includes('lib/index.js'));
    assert.ok(report.files.includes('package.json'));
    assert.equal(report.excludedSourceMaps, 1);
    assert.ok(!report.files.includes('lib/index.js.map'));
    for (const forbidden of ['docs/', 'src/', 'scripts/', 'tests/', '.qa/']) {
      assert.ok(!report.files.some((file) => file.startsWith(forbidden)), `${forbidden} leaked into ${report.tarball}`);
    }
    assert.ok(!report.files.includes('.credentials.yaml'));
    assert.ok(!report.files.includes('.env'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
