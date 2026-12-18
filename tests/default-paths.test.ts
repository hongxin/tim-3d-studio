import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { defaultExportDir, defaultStateDir } from '../src/service/default-paths.js';

test('default studio data locations are writable user paths outside the package', () => {
  const stateDir = defaultStateDir();
  const exportDir = defaultExportDir();
  assert.equal(path.isAbsolute(stateDir), true);
  assert.equal(path.isAbsolute(exportDir), true);
  assert.equal(path.relative(os.homedir(), stateDir).startsWith('..'), false);
  assert.equal(path.relative(os.homedir(), exportDir).startsWith('..'), false);
  assert.equal(path.basename(stateDir), 'sessions');
  assert.equal(path.basename(exportDir), 'exports');
  assert.equal(path.basename(path.dirname(stateDir)), '.tim-3d-studio');
  assert.equal(path.basename(path.dirname(exportDir)), '.tim-3d-studio');
});
