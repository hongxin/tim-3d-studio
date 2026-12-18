import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { registerTim3dRoutes } from '../src/host/routes.js';
import { StudioService } from '../src/service/studio-service.js';

interface RouteRequest {
  method: string;
  url: string;
  headers: Record<string, string>;
  on(event: string, listener: (...args: any[]) => void): void;
}

interface RouteResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
  writeHead(status: number, headers?: Record<string, string>): void;
  end(chunk?: string | Uint8Array): void;
  setHeader(name: string, value: string): void;
  write(chunk: string | Uint8Array): boolean;
}

function request(headers: Record<string, string> = { 'x-tim3d-client': '1' }): RouteRequest {
  return {
    method: 'GET',
    url: '/tim3d/health',
    headers,
    on() {
      // Health checks do not read a request body.
    },
  };
}

function response(): RouteResponse {
  return {
    statusCode: 200,
    headers: {},
    body: '',
    writeHead(status, headers = {}) {
      this.statusCode = status;
      this.headers = { ...this.headers, ...headers };
    },
    end(chunk) {
      if (chunk !== undefined) this.body += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
    },
    setHeader(name, value) {
      this.headers[name] = value;
    },
    write(chunk) {
      this.body += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
      return true;
    },
  };
}

test('health reports readiness without exposing local storage paths', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tim3d-routes-'));
  const stateDir = path.join(dir, 'state');
  const exportDir = path.join(dir, 'exports');
  const service = new StudioService({ stateDir, exportDir });
  const routes = new Map<string, (req: RouteRequest, res: RouteResponse) => unknown>();
  const dispose = registerTim3dRoutes(
    {
      webServer: {
        register(route: { path: string; handler: (req: RouteRequest, res: RouteResponse) => unknown }) {
          routes.set(route.path, route.handler);
          return () => routes.delete(route.path);
        },
      },
    },
    service,
  );
  try {
    const health = routes.get('/tim3d/health');
    assert.ok(health, 'health route must be registered');

    const res = response();
    await health(request(), res);
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body) as Record<string, unknown>;
    assert.equal(body.ok, true);
    assert.equal(body.name, 'tim3d-studio');
    assert.equal(body.protocol, 1);
    assert.equal('stateDir' in body, false);
    assert.equal('exportDir' in body, false);
    assert.equal(res.body.includes(stateDir), false);
    assert.equal(res.body.includes(exportDir), false);

    const forbidden = response();
    await health(request({}), forbidden);
    assert.equal(forbidden.statusCode, 403);

    const invalidSession = response();
    const state = routes.get('/tim3d/state');
    assert.ok(state, 'state route must be registered');
    await state(
      {
        ...request(),
        url: '/tim3d/state?sessionId=%00',
      },
      invalidSession,
    );
    assert.equal(invalidSession.statusCode, 400);

    const secretPath = path.join(os.tmpdir(), 'tim3d-secret-state.json');
    (service as any).getSnapshot = async () => {
      throw new Error(`EACCES: permission denied, open '${secretPath}'`);
    };
    const failedState = response();
    await state(
      {
        ...request(),
        url: '/tim3d/state?sessionId=clean',
      },
      failedState,
    );
    assert.equal(failedState.statusCode, 500);
    const failure = JSON.parse(failedState.body) as { error?: string };
    assert.match(failure.error ?? '', /<path>/);
    assert.equal((failure.error ?? '').includes(secretPath), false);
  } finally {
    dispose();
    service.dispose();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
