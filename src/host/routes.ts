/**
 * Browser transport for Tim 3D Studio.
 *
 * Routes live on the DSH web server, are same-origin only, and require a
 * custom X-Tim3D-Client header. That header makes cross-origin simple requests
 * fail closed (no CORS preflight is answered) and avoids exposing document
 * mutation to arbitrary local web pages.
 */

import type { StudioService } from '../service/studio-service.js';
import type { ActionResponse, StudioAction } from '../shared/contract.js';
import type { PreviewOptions } from '../core/export/exporters.js';
import { publicErrorMessage } from '../core/errors.js';

interface NodeRequest {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
  on(event: string, listener: (...args: any[]) => void): unknown;
  destroy?(): void;
}
interface NodeResponse {
  statusCode: number;
  setHeader(name: string, value: string): void;
  writeHead(statusCode: number, headers?: Record<string, string>): void;
  write(chunk: string | Uint8Array): boolean;
  end(chunk?: string | Uint8Array): void;
  flushHeaders?(): void;
  destroy?(): void;
  on?(event: string, listener: (...args: any[]) => void): unknown;
}

const MAX_BODY = 1_000_000;

function json(res: NodeResponse, status: number, value: unknown): void {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  res.end(body);
}

function text(res: NodeResponse, status: number, body: string): void {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
  res.end(body);
}

function sameOrigin(req: NodeRequest): boolean {
  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.length > 0) {
    try {
      const parsed = new URL(origin);
      if (parsed.host !== req.headers.host) return false;
    } catch {
      return false;
    }
  }
  return true;
}

function allowed(req: NodeRequest): boolean {
  const marker = req.headers['x-tim3d-client'];
  return (marker === '1' || marker === 'true') && sameOrigin(req);
}

function sessionIdFromQuery(url: URL): string | null {
  const sessionId = url.searchParams.get('sessionId');
  if (!sessionId || sessionId.length > 200 || /[\u0000-\u001f]/.test(sessionId)) return null;
  return sessionId;
}

function parsePreviewQuery(url: URL): PreviewOptions {
  const sizeRaw = Number(url.searchParams.get('size') ?? '');
  const view = url.searchParams.get('view') ?? undefined;
  const allowedViews = new Set(['quad', 'front', 'back', 'right', 'left', 'top', 'iso', 'turnaround']);
  const options: PreviewOptions = {};
  if (view && allowedViews.has(view)) options.view = view as PreviewOptions['view'];
  if (Number.isFinite(sizeRaw) && sizeRaw >= 128) options.size = Math.min(2048, Math.floor(sizeRaw));
  if (url.searchParams.get('transparent') === '1') options.transparent = true;
  if (url.searchParams.get('labels') === '1') options.labels = true;
  return options;
}

function readJson(req: NodeRequest): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let rejected = false;
    req.on('data', (chunk: Buffer) => {
      if (rejected) return;
      total += chunk.byteLength;
      if (total > MAX_BODY) {
        rejected = true;
        reject(new Error('Request body is too large'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (rejected) return;
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', (error: Error) => reject(error));
  });
}

function contentType(req: NodeRequest): string {
  const value = req.headers['content-type'];
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

/**
 * Register the /tim3d/* routes. Returns a disposer to call on plugin unload.
 * ctx.webServer.register() is used directly so the same transport works on any
 * DSH web host, including Desktop's forwarded HTTP carrier.
 */
export function registerTim3dRoutes(ctx: any, service: StudioService): () => void {
  const routes: Array<() => void> = [];
  const server = ctx.webServer;
  if (!server || typeof server.register !== 'function') return () => {};

  routes.push(server.register({
    kind: 'exact',
    path: '/tim3d/state',
    auth: 'required',
    handler: async (req: NodeRequest, res: NodeResponse) => {
      if (req.method !== 'GET') return text(res, 405, 'method not allowed');
      if (!allowed(req)) return text(res, 403, 'forbidden');
      try {
        const url = new URL(String(req.url || '/'), 'http://127.0.0.1');
        const sessionId = sessionIdFromQuery(url);
        if (!sessionId) return json(res, 400, { error: 'sessionId is required' });
        const snapshot = await service.getSnapshot(sessionId);
        return json(res, 200, snapshot);
      } catch (error) {
        return json(res, 500, { error: publicErrorMessage(error) });
      }
    },
  }));

  routes.push(server.register({
    kind: 'exact',
    path: '/tim3d/action',
    auth: 'required',
    handler: async (req: NodeRequest, res: NodeResponse) => {
      if (req.method !== 'POST') return text(res, 405, 'method not allowed');
      if (!allowed(req)) return text(res, 403, 'forbidden');
      if (!contentType(req).toLowerCase().includes('application/json')) return text(res, 415, 'application/json required');
      let body: Record<string, unknown>;
      try {
        const parsed = await readJson(req);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return text(res, 400, 'body must be an object');
        body = parsed as Record<string, unknown>;
      } catch (error) {
        return text(res, 400, error instanceof Error ? error.message : 'invalid body');
      }
      const sessionId = typeof body.sessionId === 'string' ? body.sessionId : '';
      if (!sessionId) return text(res, 400, 'sessionId is required');
      if (typeof body.action !== 'object' || body.action === null) return text(res, 400, 'action is required');
      const action = body.action as StudioAction;
      if (typeof (action as { action?: unknown }).action !== 'string') return text(res, 400, 'action.action is required');
      try {
        const result: ActionResponse = await service.handleAction(sessionId, action);
        return json(res, 200, result);
      } catch (error) {
        return json(res, 500, { ok: false, error: publicErrorMessage(error) });
      }
    },
  }));

  routes.push(server.register({
    kind: 'exact',
    path: '/tim3d/events',
    auth: 'required',
    handler: async (req: NodeRequest, res: NodeResponse) => {
      if (req.method !== 'GET') return text(res, 405, 'method not allowed');
      if (!allowed(req)) return text(res, 403, 'forbidden');
      const url = new URL(String(req.url || '/'), 'http://127.0.0.1');
      const sessionId = sessionIdFromQuery(url);
      if (!sessionId) return text(res, 400, 'sessionId is required');
      let revision: number;
      try {
        revision = service.getSession(sessionId).doc.revision;
      } catch (error) {
        return json(res, 400, { error: publicErrorMessage(error) });
      }
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        connection: 'keep-alive',
        'x-accel-buffering': 'no',
      });
      res.flushHeaders?.();
      let closed = false;
      const send = (event: string, data: unknown): void => {
        if (closed) return;
        try {
          res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        } catch {
          closed = true;
        }
      };
      send('ready', { sessionId, revision });
      const unsubscribe = service.subscribe(sessionId, (event) => send('revision', event));
      const heartbeat = setInterval(() => {
        if (closed) return;
        try {
          res.write(`: heartbeat ${Date.now()}\n\n`);
        } catch {
          closed = true;
        }
      }, 20_000);
      heartbeat.unref?.();
      const cleanup = (): void => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        unsubscribe();
      };
      req.on('close', cleanup);
      req.on('error', cleanup);
      res.on?.('close', cleanup);
    },
  }));

  routes.push(server.register({
    kind: 'exact',
    path: '/tim3d/export',
    auth: 'required',
    handler: async (req: NodeRequest, res: NodeResponse) => {
      if (req.method !== 'GET') return text(res, 405, 'method not allowed');
      if (!allowed(req)) return text(res, 403, 'forbidden');
      try {
        const url = new URL(String(req.url || '/'), 'http://127.0.0.1');
        const sessionId = sessionIdFromQuery(url);
        if (!sessionId) return text(res, 400, 'sessionId is required');
        const format = url.searchParams.get('format') || 'glb';
        const result = await service.exportBytes(sessionId, format, parsePreviewQuery(url));
        const headers: Record<string, string> = {
          'content-type': result.mime,
          'content-length': String(result.bytes.byteLength),
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
          'content-disposition': `attachment; filename="${result.filename.replace(/["\\]/g, '_')}"`,
        };
        if (result.warnings.length) headers['x-tim3d-warnings'] = encodeURIComponent(result.warnings.slice(0, 4).join(' | ').slice(0, 800));
        res.writeHead(200, headers);
        res.end(Buffer.from(result.bytes));
      } catch (error) {
        return text(res, 400, publicErrorMessage(error));
      }
    },
  }));

  routes.push(server.register({
    kind: 'exact',
    path: '/tim3d/health',
    auth: 'required',
    handler: (req: NodeRequest, res: NodeResponse) => {
      if (req.method !== 'GET') return text(res, 405, 'method not allowed');
      if (!allowed(req)) return text(res, 403, 'forbidden');
      return json(res, 200, {
        ok: true,
        name: 'tim3d-studio',
        protocol: 1,
        tessellation: service.tessellation,
      });
    },
  }));

  return () => {
    for (const dispose of routes) {
      try {
        dispose();
      } catch {
        // The server may already be gone during shutdown; cleanup is best-effort.
      }
    }
  };
}
