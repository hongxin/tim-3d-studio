#!/usr/bin/env node
/**
 * Development-only QA server (not installed with the DSH plugin).
 *
 * Reuses the real StudioService and the real /tim3d/* route handlers, and
 * serves the standalone StudioView bundle + a small token/theme shell. Use:
 *
 *   node --import tsx tools/studio-server.mjs
 *   node --import tsx tools/studio-server.mjs --port 4183
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StudioService } from '../src/service/studio-service.ts';
import { registerTim3dRoutes } from '../src/host/routes.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const portArg = args.indexOf('--port');
const port = Number(portArg >= 0 ? args[portArg + 1] : process.env.TIM3D_DEV_PORT || 4183);
const stateDir = process.env.TIM3D_DEV_STATE_DIR
  ? path.resolve(process.env.TIM3D_DEV_STATE_DIR)
  : path.join(root, '.qa', 'state');
const exportDir = process.env.TIM3D_DEV_EXPORT_DIR
  ? path.resolve(process.env.TIM3D_DEV_EXPORT_DIR)
  : path.join(root, '.qa', 'exports');

const service = new StudioService({ stateDir, exportDir, title: 'Untitled form' });

const routes = new Map();
const fakeCtx = {
  webServer: {
    register(route) {
      routes.set(route.path, route.handler);
      return () => routes.delete(route.path);
    },
  },
};
registerTim3dRoutes(fakeCtx, service);

const html = String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Tim 3D Studio — QA</title>
<style>
  :root {
    color-scheme: light;
    --dsw-alias-label-primary: #0f1115;
    --dsw-alias-label-secondary: #61666b;
    --dsw-alias-label-tertiary: #81858c;
    --dsw-alias-bg-base: #ffffff;
    --dsw-alias-bg-layer-1: #ffffff;
    --dsw-alias-border-l2: rgba(0, 0, 0, 0.1);
    --dsw-alias-border-l3: rgba(0, 0, 0, 0.12);
    --dsw-alias-interactive-bg-hover: rgba(38, 49, 72, 0.06);
    --dsw-alias-interactive-bg-active: rgba(38, 49, 72, 0.1);
    --dsw-alias-brand-primary: #0f1115;
    --dsw-alias-state-business-primary: rgb(65, 118, 230);
    --dsw-alias-state-success-primary: #22c55e;
    --dsw-alias-state-error-primary: #ec1313;
  }
  [data-theme='dark'] {
    color-scheme: dark;
    --dsw-alias-label-primary: #f9fafb;
    --dsw-alias-label-secondary: #cfd3d6;
    --dsw-alias-label-tertiary: #adb2b8;
    --dsw-alias-bg-base: #151517;
    --dsw-alias-bg-layer-1: #232324;
    --dsw-alias-border-l2: rgba(255, 255, 255, 0.12);
    --dsw-alias-border-l3: rgba(255, 255, 255, 0.16);
    --dsw-alias-interactive-bg-hover: rgba(255, 255, 255, 0.08);
    --dsw-alias-interactive-bg-active: rgba(255, 255, 255, 0.14);
    --dsw-alias-brand-primary: #f9fafb;
    --dsw-alias-state-business-primary: rgb(122, 170, 255);
    --dsw-alias-state-success-primary: #22c55e;
    --dsw-alias-state-error-primary: #f25a5a;
  }
  html, body { height: 100%; margin: 0; }
  body {
    overflow: hidden;
    background: var(--dsw-alias-bg-base);
    color: var(--dsw-alias-label-primary);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  }
  #root { width: 100%; height: 100%; }
</style>
</head>
<body>
<div id="root"></div>
<script src="/standalone.js"></script>
</body>
</html>`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${port}`);
  const pathname = url.pathname;
  if (pathname === '/' || pathname === '/index.html') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(html);
    return;
  }
  if (pathname === '/favicon.ico') {
    res.writeHead(204, { 'cache-control': 'no-store' });
    res.end();
    return;
  }
  if (pathname === '/standalone.js') {
    const file = path.join(root, 'dev-out', 'standalone.js');
    if (!fs.existsSync(file)) {
      res.writeHead(500, { 'content-type': 'text/plain' });
      res.end('Run: node scripts/build.mjs standalone');
      return;
    }
    res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
    res.end(fs.readFileSync(file));
    return;
  }
  const route = routes.get(pathname);
  if (route) {
    Promise.resolve()
      .then(() => route(req, res))
      .catch((error) => {
        if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain' });
        res.end(error instanceof Error ? error.message : String(error));
      });
    return;
  }
  res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
  res.end('not found');
});

server.listen(port, '127.0.0.1', () => {
  const address = server.address();
  const actualPort = address && typeof address === 'object' ? address.port : port;
  console.log(`Tim 3D QA studio: http://127.0.0.1:${actualPort}`);
  console.log(`state: ${stateDir}`);
});

const shutdown = () => {
  server.close(() => {
    service.dispose();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 1500).unref();
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
