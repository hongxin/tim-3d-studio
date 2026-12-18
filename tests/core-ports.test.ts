import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { parseGlb } from '../src/core/geometry/glb.js';
import { StudioCore } from '../src/core/studio/service.js';
import type { StudioPorts } from '../src/ports/studio.js';

interface MemoryWorld {
  documents: Map<string, string>;
  quarantined: Array<{ sessionId: string; reason: string }>;
  files: Map<string, Uint8Array>;
  engineCalls: number;
}

function memoryPorts(world: MemoryWorld): StudioPorts {
  return {
    documents: {
      ensure() {},
      read(sessionId) {
        return world.documents.get(sessionId);
      },
      write(sessionId, json) {
        world.documents.set(sessionId, json);
      },
      quarantine(sessionId, reason) {
        world.quarantined.push({ sessionId, reason });
      },
    },
    files: {
      ensure() {},
      defaultExportPath(filename) {
        return `/virtual/exports/${filename}`;
      },
      resolveUserPath(targetPath, defaultExtension) {
        let resolved = targetPath.startsWith('/') ? targetPath : `/virtual/work/${targetPath}`;
        const slash = resolved.lastIndexOf('/');
        const dot = resolved.lastIndexOf('.');
        let extension = dot > slash ? resolved.slice(dot).toLowerCase() : '';
        if (!extension) {
          resolved += defaultExtension;
          extension = defaultExtension;
        }
        return { path: resolved, extension };
      },
      ensureParent() {},
      write(target, bytes) {
        world.files.set(target, bytes);
      },
    },
    engines: {
      async sculta() {
        world.engineCalls += 1;
        throw new Error('Sculta engine must not be loaded for a NURBS-only document');
      },
      async rhino() {
        world.engineCalls += 1;
        throw new Error('rhino3dm must not be loaded for a GLB export');
      },
    },
  };
}

function memoryWorld(): MemoryWorld {
  return { documents: new Map(), quarantined: [], files: new Map(), engineCalls: 0 };
}

const saddle = [
  [[-20, -20, 0], [0, -20, 8], [20, -20, 0]],
  [[-20, 0, 8], [0, 0, 22], [20, 0, 8]],
  [[-20, 20, 0], [0, 20, 8], [20, 20, 0]],
] as const;

test('StudioCore runs NURBS create/persist/export entirely through ports', async () => {
  const world = memoryWorld();
  const core = new StudioCore({ ports: memoryPorts(world), title: 'Core Port Test' });
  try {
    await core.createFreeform('ports-case', {
      name: 'port_saddle',
      kind: 'grid',
      grid: saddle,
      color: '#64D2C4',
    }, 'agent');
    core.setTitle('ports-case', 'Port Saddle', 'human');
    assert.equal(core.getSession('ports-case').doc.revision, 2);

    const stored = world.documents.get('ports-case');
    assert.ok(stored, 'the document port must hold the persisted JSON');
    assert.match(stored, /"title":"Port Saddle"/);

    const snapshot = await core.getSnapshot('ports-case');
    assert.equal(snapshot.surfaces.length, 1);
    assert.equal(snapshot.solids.length, 0);

    const exported = await core.exportToFile('ports-case', 'glb', 'custom/port-saddle');
    assert.equal(exported.format, 'glb');
    assert.equal(exported.path, '/virtual/work/custom/port-saddle.glb');
    const bytes = world.files.get(exported.path);
    assert.ok(bytes && bytes.byteLength === exported.bytes);
    assert.ok(bytes.byteLength > 1000);
    const parsed = parseGlb(bytes);
    assert.ok(parsed.parts.some((part) => part.name === 'port_saddle'));

    assert.equal(world.engineCalls, 0, 'a NURBS-only scene must not need WASM engines');

    core.dispose();
    const reopened = new StudioCore({ ports: memoryPorts(world), title: 'Fresh default' });
    try {
      const doc = reopened.getSession('ports-case').doc;
      assert.equal(doc.title, 'Port Saddle');
      assert.equal(doc.revision, 2);
      assert.equal(doc.surfaces.length, 1);
      assert.equal(doc.surfaces[0]?.name, 'port_saddle');
    } finally {
      reopened.dispose();
    }
  } finally {
    core.dispose();
  }
});

test('StudioCore asks the document port to quarantine unreadable JSON', () => {
  const world = memoryWorld();
  world.documents.set('bad-case', '{ not json');
  const core = new StudioCore({ ports: memoryPorts(world), title: 'Recovered Form' });
  try {
    const session = core.getSession('bad-case');
    assert.match(session.lastError ?? '', /Could not read saved state/);
    assert.equal(session.doc.title, 'Recovered Form');
    assert.equal(session.doc.surfaces.length, 0);
    assert.equal(world.quarantined.length, 1);
    assert.equal(world.quarantined[0]?.sessionId, 'bad-case');
  } finally {
    core.dispose();
  }
});


test('the platform-neutral StudioCore bundles for a browser platform', async () => {
  const entry = fileURLToPath(new URL('../src/core/studio/service.ts', import.meta.url));
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    platform: 'browser',
    format: 'esm',
    target: 'es2022',
    logLevel: 'silent',
  });
  assert.equal(result.outputFiles.length, 1);
  assert.ok(result.outputFiles[0]!.text.length > 100_000);
  assert.doesNotMatch(result.outputFiles[0]!.text, /from\s+["']node:/);
});
