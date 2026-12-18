/**
 * Node host adapter for the platform-neutral StudioCore.
 *
 * The DSH host, CLI, MCP bridge and tests keep their historical StudioService
 * constructor (stateDir/exportDir) while the actual document logic and export
 * byte generation live in src/core/studio/service.ts behind ports.
 */

import path from 'node:path';
import { StudioCore, type StudioCoreOptions, type StudioTessellation } from '../core/studio/service.js';
import { createNodeStudioPorts } from './studio-node-ports.js';

export * from '../core/studio/service.js';

export interface StudioServiceOptions {
  /** Persistent per-session JSON document directory. */
  stateDir: string;
  /** Default directory for UI/tool exports when no path is supplied. */
  exportDir: string;
  /** Base title for fresh documents. */
  title?: string;
  /** Default agent-facing rendering options. */
  tessellation?: StudioTessellation;
}

export class StudioService extends StudioCore {
  readonly stateDir: string;
  readonly exportDir: string;

  constructor(options: StudioServiceOptions) {
    const stateDir = path.resolve(options.stateDir);
    const exportDir = path.resolve(options.exportDir);
    const coreOptions: StudioCoreOptions = {
      ports: createNodeStudioPorts({ stateDir, exportDir }),
      ...(options.title !== undefined ? { title: options.title } : {}),
      ...(options.tessellation !== undefined ? { tessellation: options.tessellation } : {}),
    };
    super(coreOptions);
    this.stateDir = stateDir;
    this.exportDir = exportDir;
  }
}
