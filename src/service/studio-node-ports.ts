/**
 * Node adapters for the Tim 3D Studio ports. This is the only service-side
 * module that knows about fs/path/process, the local package engine loaders,
 * and the on-disk session naming scheme.
 */

import fs from 'node:fs';
import path from 'node:path';
import { loadSculta, type ScultaEngine } from 'sculta-3d';
import type { RhinoModule } from '../core/export/rhino3dm.js';
import { stableHash } from '../core/math.js';
import type { StudioPorts } from '../ports/studio.js';

export interface NodeStudioPaths {
  stateDir: string;
  exportDir: string;
}

let scultaPromise: Promise<ScultaEngine> | null = null;
let rhinoPromise: Promise<RhinoModule> | null = null;

/** Load the Sculta WASM engine once per Node process. */
function nodeScultaEngine(): Promise<ScultaEngine> {
  if (!scultaPromise) {
    scultaPromise = loadSculta().catch((error) => {
      scultaPromise = null;
      throw error;
    });
  }
  return scultaPromise;
}

function nodeRhino(): Promise<RhinoModule> {
  if (!rhinoPromise) {
    rhinoPromise = import('rhino3dm')
      .then((mod) => (mod.default as unknown as () => Promise<RhinoModule>)())
      .catch((error) => {
        rhinoPromise = null;
        throw error;
      });
  }
  return rhinoPromise;
}

function sessionFileStem(sessionId: string): string {
  const safe = sessionId.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80);
  return `${safe || 'session'}-${stableHash(sessionId)}`;
}

export function createNodeStudioPorts(paths: NodeStudioPaths): StudioPorts {
  const stateDir = path.resolve(paths.stateDir);
  const exportDir = path.resolve(paths.exportDir);

  const sessionPath = (sessionId: string): string => path.join(stateDir, `${sessionFileStem(sessionId)}.json`);

  return {
    documents: {
      ensure() {
        fs.mkdirSync(stateDir, { recursive: true });
      },
      read(sessionId) {
        const file = sessionPath(sessionId);
        if (!fs.existsSync(file)) return undefined;
        return fs.readFileSync(file, 'utf8');
      },
      write(sessionId, json) {
        const file = sessionPath(sessionId);
        const tmp = `${file}.tmp-${process.pid}`;
        fs.writeFileSync(tmp, json);
        fs.renameSync(tmp, file);
      },
      quarantine(sessionId) {
        const file = sessionPath(sessionId);
        try {
          fs.renameSync(file, `${file}.corrupt-${Date.now()}`);
        } catch {
          // Best effort preservation only.
        }
      },
    },
    files: {
      ensure() {
        fs.mkdirSync(exportDir, { recursive: true });
      },
      defaultExportPath(filename) {
        return path.join(exportDir, filename);
      },
      resolveUserPath(targetPath, defaultExtension) {
        let resolved = path.isAbsolute(targetPath) ? targetPath : path.resolve(process.cwd(), targetPath);
        let extension = path.extname(resolved).toLowerCase();
        if (!extension) {
          resolved += defaultExtension;
          extension = defaultExtension;
        }
        return { path: resolved, extension };
      },
      ensureParent(target) {
        fs.mkdirSync(path.dirname(target), { recursive: true });
      },
      write(target, bytes) {
        fs.writeFileSync(target, bytes);
      },
      stat(target) {
        try {
          const info = fs.statSync(target);
          if (!info.isFile()) return { exists: false };
          return { exists: true, bytes: info.size, mtimeMs: info.mtimeMs };
        } catch {
          return { exists: false };
        }
      },
      read(target) {
        try {
          return new Uint8Array(fs.readFileSync(target));
        } catch {
          return undefined;
        }
      },
    },
    engines: {
      sculta: nodeScultaEngine,
      rhino: nodeRhino,
    },
  };
}
