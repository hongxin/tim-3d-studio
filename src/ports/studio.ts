/**
 * Ports for the platform-neutral Tim 3D Studio core.
 *
 * The core owns the document model, transactions, NURBS/Sculta orchestration,
 * snapshots and export byte generation. A host supplies three narrow ports:
 * persisted session JSON, local file targets, and WASM geometry engines. The
 * Node host uses fs/path and the installed WASM packages; a future browser
 * A browser host can supply OPFS/IndexedDB and Web Worker loaders without
 * changing the core.
 *
 * Persistence is deliberately synchronous to match the live Studio's current
 * interaction contract (getSession / snapshot are synchronous reads from an
 * already loaded session). A browser port can keep a synchronous in-memory
 * view and flush asynchronously in the background; moving the whole service to
 * async storage is part of the later browser-surface work, not this port seam.
 */

import type { ScultaEngine } from 'sculta-3d';
import type rhino3dmFactory from 'rhino3dm';

export type RhinoModule = Awaited<ReturnType<typeof rhino3dmFactory>>;

export interface StudioDocumentStore {
  /** Create the backing location if necessary. */
  ensure(): void;
  /**
   * Return the saved JSON for a session, or undefined when no document exists
   * yet. A read error may throw; the core will quarantine and start fresh.
   */
  read(sessionId: string): string | undefined;
  /** Atomically persist the JSON text for a session. */
  write(sessionId: string, json: string): void;
  /** Best-effort preservation of an unreadable document (for diagnostics). */
  quarantine?(sessionId: string, reason: string): void;
}

export interface StudioFileHost {
  /** Create the default export location if necessary. */
  ensure(): void;
  /** Resolve a generated file name under the default export location. */
  defaultExportPath(filename: string): string;
  /**
   * Resolve a caller-supplied path using host path semantics. If the target has
   * no extension, append defaultExtension. Return the extension (with dot).
   */
  resolveUserPath(targetPath: string, defaultExtension: string): { path: string; extension: string };
  /** Ensure the parent directory of an export target exists. */
  ensureParent(path: string): void;
  /** Write export bytes. */
  write(path: string, bytes: Uint8Array): void;
  /**
   * Optional read-only file metadata used by WishCheck evidence. Hosts without
   * filesystem access may omit it; the report then marks file existence as
   * unverified instead of guessing.
   */
  stat?(path: string): { exists: boolean; bytes?: number; mtimeMs?: number };
  /**
   * Optional read-only bytes for evidence content checks (currently review-sheet
   * PNG structure). Hosts without filesystem access may omit it.
   */
  read?(path: string): Uint8Array | undefined;
}

export interface StudioEngineHost {
  /** Load (and cache if desired) the Sculta WASM engine. */
  sculta(): Promise<ScultaEngine>;
  /** Load (and cache if desired) the OpenNURBS/rhino3dm WASM module. */
  rhino(): Promise<RhinoModule>;
}

export interface StudioPorts {
  documents: StudioDocumentStore;
  files: StudioFileHost;
  engines: StudioEngineHost;
}
