import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { publicErrorMessage, redactLocalPaths } from '../src/core/errors.js';

test('local filesystem paths are redacted from user-facing errors', () => {
  const posixPath = path.join(os.tmpdir(), 'tim3d-private-state.json');
  const secondPosixPath = path.join(os.tmpdir(), 'tim3d-other-state.json');
  const windowsPath = 'C:\\Temp\\tim3d\\private-state.json';
  const barePath = path.join(os.tmpdir(), 'tim3d-exports', 'form.3dm');
  const cases = [
    `EACCES: permission denied, open '${posixPath}'`,
    `ENOENT: no such file or directory, open '${secondPosixPath}'`,
    `ENOENT: no such file or directory, open "${windowsPath}"`,
    `could not write ${barePath}`,
  ];
  for (const message of cases) {
    const redacted = redactLocalPaths(message);
    assert.equal(redacted.includes(posixPath), false);
    assert.equal(redacted.includes(secondPosixPath), false);
    assert.equal(redacted.includes(windowsPath), false);
    assert.equal(redacted.includes(barePath), false);
    assert.match(redacted, /<path>/);
  }
});

test('ordinary diagnostics remain readable after path redaction', () => {
  const message = 'triangle index 5 is outside 3 vertices; knot value 1.0 is outside the surface domain';
  assert.equal(redactLocalPaths(message), message);
  assert.equal(publicErrorMessage(new Error(message)), message);
  assert.equal(publicErrorMessage('plain failure'), 'plain failure');
});
