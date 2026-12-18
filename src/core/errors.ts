/** Structured, user-facing errors for the Tim 3D service. */

export class Tim3dError extends Error {
  readonly code: string;
  constructor(message: string, code = 'tim3d_error') {
    super(message);
    this.name = 'Tim3dError';
    this.code = code;
  }
}

export class ScultaReplayError extends Tim3dError {
  readonly kind: 'asset' | 'block';
  readonly block: string;
  readonly warnings: readonly string[];
  constructor(message: string, kind: 'asset' | 'block', block: string, warnings: readonly string[]) {
    super(message, 'sculta_replay_failed');
    this.name = 'ScultaReplayError';
    this.kind = kind;
    this.block = block;
    this.warnings = warnings;
  }
}

export class ExporterError extends Tim3dError {
  constructor(message: string) {
    super(message, 'export_failed');
    this.name = 'ExporterError';
  }
}

export class NonDifferentiableError extends Tim3dError {
  constructor(message: string) {
    super(message, 'non_differentiable');
    this.name = 'NonDifferentiableError';
  }
}

const QUOTED_ABSOLUTE_PATH =
  /(['"`])((?:[A-Za-z]:[\/]|\\\\[^\\'"`\r\n]+[\/]|\/)[^'"`\r\n]*)\1/g;
const BARE_ABSOLUTE_PATH =
  /(?<![A-Za-z0-9])(?:\/(?:Applications|Library|System|Users|Volumes|etc|home|opt|private|root|tmp|usr|var|workspace)\/|[A-Za-z]:[\\/])[^\s'"`<>]*/g;

/** Replace filesystem paths in a message before exposing it to a client. */
export function redactLocalPaths(text: string): string {
  return text
    .replace(QUOTED_ABSOLUTE_PATH, '$1<path>$1')
    .replace(BARE_ABSOLUTE_PATH, '<path>');
}

/** User-facing message for an error without leaking local filesystem paths. */
export function publicErrorMessage(error: unknown): string {
  return redactLocalPaths(error instanceof Error ? error.message : String(error));
}
