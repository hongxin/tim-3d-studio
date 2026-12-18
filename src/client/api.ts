/**
 * Browser transport for the Tim 3D Studio host routes.
 *
 * Every request carries X-Tim3D-Client so cross-origin simple requests from
 * other local pages cannot read or mutate a studio document. EventSource cannot
 * set headers, so the SSE channel uses fetch streaming with a reconnect loop.
 */

import type { StudioAction, StudioSnapshot } from '../shared/contract.js';

const HEADERS = { 'x-tim3d-client': '1' } as const;

export class StudioApiError extends Error {
  readonly status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.name = 'StudioApiError';
    this.status = status;
  }
}

async function readError(response: Response): Promise<string> {
  try {
    const text = await response.text();
    try {
      const parsed = JSON.parse(text) as { error?: string; message?: string };
      return parsed.error ?? parsed.message ?? text;
    } catch {
      return text || `HTTP ${response.status}`;
    }
  } catch {
    return `HTTP ${response.status}`;
  }
}

export async function fetchSnapshot(sessionId: string, signal?: AbortSignal): Promise<StudioSnapshot> {
  const url = `/tim3d/state?sessionId=${encodeURIComponent(sessionId)}`;
  const response = await fetch(url, {
    method: 'GET',
    headers: { ...HEADERS, accept: 'application/json' },
    credentials: 'same-origin',
    cache: 'no-store',
    ...(signal ? { signal } : {}),
  });
  if (!response.ok) throw new StudioApiError(await readError(response), response.status);
  return (await response.json()) as StudioSnapshot;
}

export async function postAction(
  sessionId: string,
  action: StudioAction,
  signal?: AbortSignal,
): Promise<{ ok: boolean; snapshot?: StudioSnapshot; error?: string }> {
  const response = await fetch('/tim3d/action', {
    method: 'POST',
    headers: { ...HEADERS, 'content-type': 'application/json', accept: 'application/json' },
    credentials: 'same-origin',
    cache: 'no-store',
    body: JSON.stringify({ sessionId, action }),
    ...(signal ? { signal } : {}),
  });
  if (!response.ok) throw new StudioApiError(await readError(response), response.status);
  return (await response.json()) as { ok: boolean; snapshot?: StudioSnapshot; error?: string };
}

export interface ExportMenuOptions {
  view?: string;
  size?: number;
  transparent?: boolean;
  labels?: boolean;
}

/** Fetch an export, then hand it to the browser as a file download. */
export async function downloadStudioExport(
  sessionId: string,
  format: string,
  options: ExportMenuOptions = {},
): Promise<void> {
  const params = new URLSearchParams({ sessionId, format });
  if (options.view) params.set('view', options.view);
  if (options.size) params.set('size', String(options.size));
  if (options.transparent) params.set('transparent', '1');
  if (options.labels) params.set('labels', '1');
  const response = await fetch(`/tim3d/export?${params.toString()}`, {
    method: 'GET',
    headers: { ...HEADERS, accept: '*/*' },
    credentials: 'same-origin',
    cache: 'no-store',
  });
  if (!response.ok) throw new StudioApiError(await readError(response), response.status);
  const blob = await response.blob();
  const disposition = response.headers.get('content-disposition') ?? '';
  const match = /filename="([^"]+)"/i.exec(disposition);
  const filename = match?.[1] ?? `tim3d-export.${format === '3dm' ? '3dm' : format}`;
  const localUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = localUrl;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(localUrl), 10_000);
}

function parseSseBlock(block: string): { event: string; data: string } | null {
  let event = 'message';
  const data: string[] = [];
  for (const rawLine of block.split('\n')) {
    const line = rawLine.replace(/\r$/, '');
    if (!line || line.startsWith(':')) continue;
    const colon = line.indexOf(':');
    const field = colon >= 0 ? line.slice(0, colon) : line;
    const value = colon >= 0 ? line.slice(colon + 1).replace(/^ /, '') : '';
    if (field === 'event') event = value;
    else if (field === 'data') data.push(value);
  }
  if (data.length === 0) return null;
  return { event, data: data.join('\n') };
}

export interface StudioEvent {
  sessionId: string;
  revision: number;
  actor: 'agent' | 'human' | 'system' | string;
  action: string;
  label: string;
  at: string;
}

/**
 * Connect to the session event stream. Resolves only when aborted; throws on
 * terminal transport failure after the caller-owned signal aborts. `onEvent`
 * is called for each revision (and never for heartbeats).
 */
export async function streamStudioEvents(
  sessionId: string,
  onEvent: (event: StudioEvent) => void,
  signal: AbortSignal,
  onOpen?: () => void,
): Promise<void> {
  const response = await fetch(`/tim3d/events?sessionId=${encodeURIComponent(sessionId)}`, {
    method: 'GET',
    headers: { ...HEADERS, accept: 'text/event-stream' },
    credentials: 'same-origin',
    cache: 'no-store',
    signal,
  });
  if (!response.ok) throw new StudioApiError(await readError(response), response.status);
  if (!response.body) throw new StudioApiError('Event stream has no body', response.status);
  onOpen?.();
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (!signal.aborted) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
    let idx = buffer.indexOf('\n\n');
    while (idx >= 0) {
      const block = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      const parsed = parseSseBlock(block);
      if (parsed && parsed.event === 'revision') {
        try {
          onEvent(JSON.parse(parsed.data) as StudioEvent);
        } catch {
          // A malformed peer frame must not tear down the stream.
        }
      }
      idx = buffer.indexOf('\n\n');
    }
  }
  if (!signal.aborted) throw new StudioApiError('Event stream closed');
}

export function decodeBase64<T extends Float32Array | Uint32Array>(
  base64: string,
  ArrayType: new (buffer: ArrayBuffer) => T,
): T {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new ArrayType(bytes.buffer);
}

export function abortError(): Error {
  const error = new Error('Aborted');
  error.name = 'AbortError';
  return error;
}
