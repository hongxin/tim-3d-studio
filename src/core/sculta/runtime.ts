/**
 * Sculta runtime adapter.
 *
 * Sculta (formerly Forma) is an independent project by wrong-nebula, licensed
 * GPL-3.0-or-later. This file is original Tim 3D Studio code that calls the
 * published sculta-3d package; it does not relicense Sculta.
 *
 * The document keeps Sculta-Pipe blocks, not a mutated WASM heap. Each time the
 * solid layer changes, those blocks are replayed (including any bridge assets)
 * into a fresh transactional Sculta session. Sculta's millisecond-scale
 * evaluation makes this both safer and simpler than trying to persist internal
 * scalar/variable state across undo/version switches.
 */

import type { ScultaEngine, ScultaLintReport, ScultaObservation, ScultaSession } from 'sculta-3d';
import { ScultaReplayError } from '../errors.js';
import type { SceneDocument } from '../document.js';
import { base64ToBytes } from '../encoding.js';

export interface ScultaLayerResult {
  session: ScultaSession;
  observations: ScultaObservation[];
  warnings: string[];
}

/**
 * Replay a document's Sculta layer into a new session. Throws a structured
 * ScultaReplayError when an asset or block cannot be loaded; the partially
 * built session is always freed.
 */
export function replayScultaLayer(engine: ScultaEngine, doc: SceneDocument, options: { strict?: boolean; skipErrors?: boolean } = {}): ScultaLayerResult {
  const session = engine.createSession();
  const observations: ScultaObservation[] = [];
  const warnings: string[] = [];
  try {
    session.setUnit(doc.unit);
    for (const asset of Object.values(doc.sculta.assets)) {
      const result = String(session.insertAsset(asset.name, base64ToBytes(asset.base64)));
      if (!/^ok/i.test(result)) {
        throw new ScultaReplayError(`Sculta asset "${asset.name}" was rejected: ${result}`, 'asset', asset.name, []);
      }
    }
    for (let i = 0; i < doc.sculta.blocks.length; i++) {
      const block = doc.sculta.blocks[i]!;
      try {
        const obs = session.eval(block.code, {
          strict: options.strict ?? block.strict,
        });
        if (!obs.ok) {
          throw new ScultaReplayError(
            `Sculta block "${block.label || block.id}" failed: ${obs.text}`,
            'block',
            block.label || block.id,
            warnings,
          );
        }
        observations.push(obs);
        for (const text of obs.warnings ?? []) warnings.push(text);
      } catch (error) {
        if (error instanceof ScultaReplayError) throw error;
        const message = error instanceof Error ? error.message : String(error);
        throw new ScultaReplayError(
          `Sculta block "${block.label || block.id}" failed: ${message}`,
          'block',
          block.label || block.id,
          warnings,
        );
      }
    }
    return { session, observations, warnings };
  } catch (error) {
    try {
      session.free();
    } catch {
      // A trapped/failed WASM session may already be gone; nothing more to free.
    }
    throw error;
  }
}

export class ScultaRuntime {
  readonly observations: ScultaObservation[];
  readonly warnings: string[];
  readonly session: ScultaSession;

  constructor(session: ScultaSession, observations: ScultaObservation[], warnings: string[]) {
    this.session = session;
    this.observations = observations;
    this.warnings = warnings;
  }

  static replay(engine: ScultaEngine, doc: SceneDocument, strict?: boolean): ScultaRuntime {
    const result = replayScultaLayer(engine, doc, strict === undefined ? {} : { strict });
    return new ScultaRuntime(result.session, result.observations, result.warnings);
  }

  inspect(): ScultaObservation {
    return this.session.inspect();
  }

  /** Named parts available after replaying the Sculta layer. */
  partNames(): string[] {
    return Object.keys(this.inspect().parts ?? {});
  }

  /**
   * Export one part as a binary STL in the session's model space and unit.
   * STL carries no unit; the caller must use the document/session unit.
   */
  exportPartStl(part: string): Uint8Array {
    if (!part || !this.partNames().includes(part)) throw new Error(`Sculta part "${part}" is not present in the current scene`);
    return this.session.exportBytes('stl', { part });
  }

  /** Sculta's craftsmanship + inter-part contact diagnostics (alias: lint). */
  lint(): ScultaLintReport {
    return this.session.lint();
  }

  exportGlb(): Uint8Array {
    return this.session.exportSceneBytes('glb');
  }

  free(): void {
    try {
      this.session.free();
    } catch {
      // Keep teardown idempotent.
    }
  }
}

