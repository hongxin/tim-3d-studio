#!/usr/bin/env node
/**
 * Browser smoke test for the real StudioView and the /tim3d/* protocol.
 *
 * It builds the QA bundle, starts tools/studio-server.mjs on an ephemeral port
 * against a temporary document store, and drives the actual React studio with
 * Chromium: study loading, object selection, indexed control-point editing,
 * undo/redo, external-revision SSE sync, curvature overlay, export-state menu,
 * responsive inspector overlay, a dark-theme pass, and a seeded SubD inspector path.
 *
 * Chrome/Chromium is required. `npm run test:ui` uses an installed Chrome via
 * Playwright's channel fallback; run `npx playwright install chromium` to use
 * Playwright's bundled browser instead.
 */

import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sessionId = 'ui-smoke';
const artifactsDir = process.env.TIM3D_UI_ARTIFACTS
  ? path.resolve(process.env.TIM3D_UI_ARTIFACTS)
  : path.join(root, '.qa', 'ui');
fs.mkdirSync(artifactsDir, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function readStudioCamera(page) {
  return page.evaluate(() => {
    const el = document.querySelector('.tim3d-viewport');
    if (!el) return null;
    const fiberKey = Object.keys(el).find((key) => key.startsWith('__reactFiber$'));
    let fiber = fiberKey ? el[fiberKey] : null;
    let renderer = null;
    while (fiber && !renderer) {
      let hook = fiber.memoizedState;
      while (hook) {
        const value = hook.memoizedState;
        if (value && value.current && value.current.camera && value.current.controls) {
          renderer = value.current;
          break;
        }
        hook = hook.next;
      }
      fiber = fiber.return;
    }
    if (!renderer) return null;
    const camera = renderer.camera;
    return {
      aspect: camera.aspect,
      fov: camera.fov,
      distance: camera.position.distanceTo(renderer.controls.target),
      radius: renderer.sceneRadius,
    };
  });
}

function fitDistanceFor(camera) {
  const vertical = (camera.fov * Math.PI) / 180;
  const horizontal = 2 * Math.atan(Math.tan(vertical / 2) * camera.aspect);
  const fitFov = Math.max(0.1, Math.min(vertical, horizontal));
  return Math.max((camera.radius / Math.sin(fitFov / 2)) * 1.14, camera.radius * 1.2, 0.02);
}

async function buildStandalone() {
  try {
    execFileSync(process.execPath, [path.join(root, 'scripts/build.mjs'), 'standalone'], {
      cwd: root,
      stdio: 'pipe',
      encoding: 'utf8',
    });
  } catch (error) {
    const output = `${error.stdout ?? ''}\n${error.stderr ?? ''}`.trim();
    throw new Error(`Standalone build failed:\n${output || String(error)}`);
  }
}

async function startStudio() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tim3d-ui-'));
  const stateDir = path.join(tempDir, 'state');
  const exportDir = path.join(tempDir, 'exports');
  const child = spawn(
    process.execPath,
    ['--import', 'tsx', path.join(root, 'tools/studio-server.mjs'), '--port', '0'],
    {
      cwd: root,
      env: { ...process.env, TIM3D_DEV_STATE_DIR: stateDir, TIM3D_DEV_EXPORT_DIR: exportDir },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  let logs = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => {
    logs += chunk;
  });
  const baseUrl = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Studio server did not start.\n${logs}`)), 20_000);
    let settled = false;
    child.once('exit', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(`Studio server exited with code ${code}.\n${logs}`));
    });
    const reader = readline.createInterface({ input: child.stdout });
    reader.on('line', (line) => {
      const match = line.match(/Tim 3D QA studio: (http:\/\/127\.0\.0\.1:\d+)/);
      if (!match || settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(match[1]);
    });
  });
  return { child, baseUrl, tempDir, stateDir, exportDir };
}

async function launchBrowser() {
  const args = ['--enable-unsafe-swiftshader'];
  const failures = [];
  for (const options of [{ headless: true, args }, { headless: true, channel: 'chrome', args }]) {
    try {
      return await chromium.launch(options);
    } catch (error) {
      failures.push(error instanceof Error ? error.message.split('\n')[0] : String(error));
    }
  }
  throw new Error(`Could not launch Chromium. Install it with "npx playwright install chromium" or Google Chrome.\n${failures.join('\n')}`);
}

function seedSubdSession(studio) {
  const serviceUrl = pathToFileURL(path.join(root, 'src/service/studio-service.ts')).href;
  const code = `
    import { StudioService } from ${JSON.stringify(serviceUrl)};
    const service = new StudioService({
      stateDir: process.env.TIM3D_SEED_STATE,
      exportDir: process.env.TIM3D_SEED_EXPORT,
    });
    await service.createSubdivision('ui-subd', {
      name: 'ui_soft_cube',
      scheme: 'catmull-clark',
      displayLevel: 1,
      vertices: [
        [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
        [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
      ],
      faces: [
        [0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4],
        [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7],
      ],
      creaseEdges: [[0, 1], [0, 3], [0, 4], [1, 2], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 7], [5, 6], [6, 7]],
      corners: [0, 1, 2, 3, 4, 5, 6, 7],
    });
    service.dispose();
  `;
  execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', code], {
    cwd: root,
    env: { ...process.env, TIM3D_SEED_STATE: studio.stateDir, TIM3D_SEED_EXPORT: studio.exportDir },
    stdio: 'pipe',
    encoding: 'utf8',
  });
}

function seedAssemblySession(studio) {
  const serviceUrl = pathToFileURL(path.join(root, 'src/service/studio-service.ts')).href;
  const code = `
    import { StudioService } from ${JSON.stringify(serviceUrl)};
    const service = new StudioService({
      stateDir: process.env.TIM3D_SEED_STATE,
      exportDir: process.env.TIM3D_SEED_EXPORT,
    });
    await service.addSolidBlock('ui-assembly', {
      label: 'grouped roof',
      strict: true,
      code: \`base = box(10, 10, 2, z0=0) | mat("tile", color=(0.8, 0.2, 0.1))
inst(base, at=[(0,0,0),(20,0,0),(0,20,0)], name="tile", group="roof/panels")\`,
    });
    service.dispose();
  `;
  execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', code], {
    cwd: root,
    env: { ...process.env, TIM3D_SEED_STATE: studio.stateDir, TIM3D_SEED_EXPORT: studio.exportDir },
    stdio: 'pipe',
    encoding: 'utf8',
  });
}

function seedLimitSession(studio) {
  const serviceUrl = pathToFileURL(path.join(root, 'src/service/studio-service.ts')).href;
  const code = `
    import { StudioService } from ${JSON.stringify(serviceUrl)};
    const service = new StudioService({
      stateDir: process.env.TIM3D_SEED_STATE,
      exportDir: process.env.TIM3D_SEED_EXPORT,
    });
    const major = 12;
    const minor = 6;
    const R = 20;
    const r = 7;
    const vertices = [];
    for (let i = 0; i < major; i++) {
      const theta = (2 * Math.PI * i) / major;
      for (let j = 0; j < minor; j++) {
        const phi = (2 * Math.PI * j) / minor;
        const radius = R + r * Math.cos(phi);
        vertices.push([radius * Math.cos(theta), radius * Math.sin(theta), r * Math.sin(phi)]);
      }
    }
    const faces = [];
    for (let i = 0; i < major; i++) {
      for (let j = 0; j < minor; j++) {
        const a = i * minor + j;
        const b = ((i + 1) % major) * minor + j;
        const c = ((i + 1) % major) * minor + ((j + 1) % minor);
        const d = i * minor + ((j + 1) % minor);
        faces.push([a, b, c, d]);
      }
    }
    await service.createSubdivision('ui-limit', {
      name: 'ui_limit_torus', scheme: 'catmull-clark', displayLevel: 1,
      vertices, faces, color: '#0F766E', metallic: 0.2, roughness: 0.3,
    });
    service.dispose();
  `;
  execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', code], {
    cwd: root,
    env: { ...process.env, TIM3D_SEED_STATE: studio.stateDir, TIM3D_SEED_EXPORT: studio.exportDir },
    stdio: 'pipe',
    encoding: 'utf8',
  });
}

async function getState(baseUrl) {
  const response = await fetch(`${baseUrl}/tim3d/state?sessionId=${encodeURIComponent(sessionId)}`, {
    headers: { 'x-tim3d-client': '1' },
  });
  if (!response.ok) throw new Error(`state request failed: ${response.status} ${await response.text()}`);
  return response.json();
}

async function waitForState(baseUrl, predicate, label, timeout = 10_000) {
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    last = await getState(baseUrl);
    if (predicate(last)) return last;
    await sleep(150);
  }
  throw new Error(`Timed out waiting for state: ${label}\n${JSON.stringify({ revision: last?.revision, last: last?.history?.at(-1) })}`);
}

async function externalAction(baseUrl, action) {
  const response = await fetch(`${baseUrl}/tim3d/action`, {
    method: 'POST',
    headers: { 'x-tim3d-client': '1', 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId, action }),
  });
  const payload = await response.json();
  if (!payload.ok) throw new Error(`external action failed: ${payload.error ?? response.status}`);
  return payload;
}

async function main() {
  console.log('building standalone UI…');
  await buildStandalone();
  const studio = await startStudio();
  let browser;
  const errors = [];
  try {
    console.log(`studio: ${studio.baseUrl}`);
    browser = await launchBrowser();
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`console: ${message.text()}`);
    });

    await page.goto(`${studio.baseUrl}/?session=${sessionId}&theme=light`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.tim3d-empty');
    assert.match(await page.locator('.tim3d-empty').innerText(), /Shape a thought/i);
    assert.equal(await page.locator('.tim3d-study-card').count(), 3);
    await page.screenshot({ path: path.join(artifactsDir, '01-empty-light.png') });

    await page.locator('.tim3d-study-card').first().click();
    await page.waitForSelector('.tim3d-brand');
    await page.waitForSelector('canvas.tim3d-webgl');
    await page.waitForSelector('.tim3d-inspector');
    await page.waitForSelector('.tim3d-live[data-state="live"]');
    assert.equal((await page.locator('.tim3d-brand h1').innerText()).trim(), 'Aurora Canopy');
    assert.equal(await page.locator('.tim3d-object-row').count(), 3);
    assert.equal(await page.locator('.tim3d-object-row button button').count(), 0, 'object rows must not nest buttons');
    assert.deepEqual(
      await page.locator('.tim3d-insp-tab').evaluateAll((elements) => elements.map((element) => element.getAttribute('tabindex'))),
      [null, null, null, null],
      'every inspector tab must be reachable by keyboard',
    );
    await page.getByRole('tab', { name: /Design/i }).click();
    assert.match(await page.locator('.tim3d-insp-content').innerText(), /No design intents yet/);
    await page.getByRole('tab', { name: /Objects/i }).click();
    assert.equal(await page.locator('.tim3d-viewport').getAttribute('role'), 'region');
    assert.match(await page.locator('.tim3d-viewport').getAttribute('aria-label'), /viewport/i);
    assert.equal(await page.locator('.tim3d-sr-only').count(), 1);
    assert.equal(await page.getByRole('button', { name: 'All control nets', exact: true }).getAttribute('aria-pressed'), 'false');
    assert.equal(await page.getByRole('button', { name: 'Isocurves', exact: true }).getAttribute('aria-pressed'), 'true');
    assert.equal(await page.getByRole('button', { name: 'Cycle curvature shading', exact: true }).getAttribute('aria-pressed'), 'false');
    const viewAll = page.getByRole('button', { name: 'View all', exact: true });
    assert.equal(await viewAll.count(), 1, 'the view-all control must be present');
    assert.equal(await viewAll.isEnabled(), true);
    assert.match(await viewAll.innerText(), /View all/i);
    const studioCanvas = page.locator('canvas.tim3d-webgl');
    const studioBox = await studioCanvas.boundingBox();
    if (!studioBox) throw new Error('the studio canvas must be visible');
    await page.mouse.move(studioBox.x + studioBox.width / 2, studioBox.y + studioBox.height / 2);
    for (let i = 0; i < 16; i += 1) await page.mouse.wheel(0, -300);
    await page.waitForTimeout(200);
    await viewAll.click();
    await page.waitForTimeout(200);
    await page.keyboard.press('Home');
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(artifactsDir, '02a-view-all-light.png') });

    const inspectorToggle = page.getByRole('button', { name: 'Inspector', exact: true });
    assert.equal(await inspectorToggle.count(), 1, 'the inspector toggle must be present');
    const inspectorCanvas = await page.locator('canvas.tim3d-webgl').boundingBox();
    if (!inspectorCanvas) throw new Error('the studio canvas must be visible for the inspector test');
    await page.mouse.move(
      inspectorCanvas.x + inspectorCanvas.width / 2,
      inspectorCanvas.y + inspectorCanvas.height / 2,
    );
    for (let i = 0; i < 14; i += 1) await page.mouse.wheel(0, -300);
    await page.waitForTimeout(200);
    await inspectorToggle.click();
    await page.waitForTimeout(700);
    const refitCamera = await readStudioCamera(page);
    assert.ok(refitCamera, 'the studio camera must be readable');
    assert.ok(
      Math.abs(refitCamera.distance - fitDistanceFor(refitCamera)) < refitCamera.distance * 0.03,
      'closing the inspector must restore the View all framing',
    );
    await inspectorToggle.click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(artifactsDir, '02b-inspector-refit-light.png') });

    await page.locator('.tim3d-row-select').first().click();
    await page.waitForSelector('.tim3d-surface-panel');
    assert.match(await page.locator('.tim3d-insp-tab[data-active="true"]').innerText(), /Surface|曲面/i);
    assert.equal(await page.getByRole('button', { name: 'Other control nets', exact: true }).getAttribute('aria-pressed'), 'false');

    await page.locator('.tim3d-index-field input').nth(0).fill('1');
    await page.locator('.tim3d-index-field input').nth(1).fill('1');
    await page.locator('.tim3d-index-controls button').click();
    await page.waitForSelector('.tim3d-point-chip');
    assert.equal((await page.locator('.tim3d-point-chip').innerText()).trim(), 'P[1,1]');
    const primaryColors = await page.locator('.tim3d-point-form button[type="submit"]').evaluate((element) => {
      const style = getComputedStyle(element);
      return [style.color, style.backgroundColor];
    });
    assert.notEqual(primaryColors[0], primaryColors[1], 'primary button text must contrast with its fill');

    const before = await waitForState(studio.baseUrl, (state) => Boolean(state.surfaces?.[0]?.surface?.controlPoints?.[1]?.[1]), 'loaded surface');
    const initialX = before.surfaces[0].surface.controlPoints[1][1][0];
    const inputs = page.locator('.tim3d-point-grid input');
    await inputs.nth(0).fill(String(initialX + 5));
    await page.locator('.tim3d-point-form button[type="submit"]').click();
    const moved = await waitForState(
      studio.baseUrl,
      (state) => Math.abs((state.surfaces?.[0]?.surface?.controlPoints?.[1]?.[1]?.[0] ?? NaN) - (initialX + 5)) < 1e-4,
      'point move in the live document',
    );
    assert.match(moved.history.at(-1).label, /Move control point P\[1,1\]/);

    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await waitForState(
      studio.baseUrl,
      (state) => Math.abs((state.surfaces?.[0]?.surface?.controlPoints?.[1]?.[1]?.[0] ?? NaN) - initialX) < 1e-4,
      'undo of point move',
    );
    await page.getByRole('button', { name: 'Redo', exact: true }).click();
    await waitForState(
      studio.baseUrl,
      (state) => Math.abs((state.surfaces?.[0]?.surface?.controlPoints?.[1]?.[1]?.[0] ?? NaN) - (initialX + 5)) < 1e-4,
      'redo of point move',
    );

    // An external revision must arrive over SSE and replace the visible title.
    await externalAction(studio.baseUrl, { action: 'setTitle', title: 'Aurora · live sync' });
    await page.waitForFunction(
      () => document.querySelector('.tim3d-brand h1')?.textContent?.trim() === 'Aurora · live sync',
      undefined,
      { timeout: 8000 },
    );

    const curvature = page.locator('button[aria-label="Cycle curvature shading"]');
    await curvature.click();
    await page.waitForSelector('.tim3d-curvature-legend');
    assert.match(await page.locator('.tim3d-curvature-legend').innerText(), /Gaussian K/i);
    await curvature.click();
    assert.match(await page.locator('.tim3d-curvature-legend').innerText(), /Mean H/i);
    await curvature.click();
    await page.waitForSelector('.tim3d-curvature-legend', { state: 'detached' });

    await page.locator('.tim3d-toast').waitFor({ state: 'detached', timeout: 7000 });
    await page.screenshot({ path: path.join(artifactsDir, '02-studio-selected-light.png') });

    await page.getByRole('button', { name: 'Export', exact: true }).click();
    await page.waitForSelector('.tim3d-menu-export');
    const glbItem = page.getByRole('menuitem', { name: /GLB/i });
    assert.equal(await glbItem.isEnabled(), true);
    for (const format of ['STEP', 'STL', 'OBJ', '3MF', 'SVG']) {
      assert.equal(await page.getByRole('menuitem', { name: new RegExp(format) }).isDisabled(), true, `${format} must be disabled with visible NURBS`);
    }
    const turnaroundItem = page.getByRole('menuitem', { name: /turnaround/i });
    assert.equal(await turnaroundItem.isEnabled(), true);
    assert.match(await turnaroundItem.innerText(), /view plan/i);
    const povItem = page.getByRole('menuitem', { name: /POV-Ray/i });
    assert.equal(await povItem.isEnabled(), true);
    const rhinoItem = page.getByRole('menuitem', { name: /3DM.*groups \+ layers/i });
    assert.equal(await rhinoItem.isEnabled(), true);
    assert.match(await page.locator('.tim3d-menu-note').innerText(), /no visible NURBS\/SubD/i);
    await page.waitForTimeout(220);
    await page.screenshot({ path: path.join(artifactsDir, '03-export-menu-light.png') });
    await page.keyboard.press('Escape');
    await page.waitForSelector('.tim3d-menu-export', { state: 'detached' });

    await page.getByRole('tab', { name: /History/i }).click();
    assert.match(await page.locator('.tim3d-inspector').innerText(), /Rename to "Aurora · live sync"/);
    await page.getByRole('tab', { name: /Objects/i }).click();
    assert.equal(await page.locator('.tim3d-row-select').first().getAttribute('aria-pressed'), 'true');
    await page.getByRole('tab', { name: /Surface/i }).click();

    await page.setViewportSize({ width: 900, height: 760 });
    await sleep(350);
    const overlay = await page.locator('.tim3d-inspector').evaluate((element) => {
      const style = getComputedStyle(element);
      return { position: style.position, top: parseFloat(style.top) };
    });
    assert.equal(overlay.position, 'absolute');
    assert.ok(overlay.top > 0, 'the inspector overlay must sit below the top toolbar');
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
      true,
    );
    // The toolbar must remain reachable and its export menu must paint above the overlay.
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    await page.waitForSelector('.tim3d-menu-export');
    await page.waitForTimeout(200);
    assert.equal(
      await page.evaluate(() => {
        const menu = document.querySelector('.tim3d-menu-export');
        if (!menu) return false;
        const box = menu.getBoundingClientRect();
        const element = document.elementFromPoint(box.left + box.width / 2, box.top + 40);
        return Boolean(element?.closest('.tim3d-menu-export'));
      }),
      true,
      'the export menu must be above the inspector overlay',
    );
    await page.keyboard.press('Escape');
    await page.waitForSelector('.tim3d-menu-export', { state: 'detached' });
    await page.screenshot({ path: path.join(artifactsDir, '04-narrow-light.png') });
    await page.getByRole('button', { name: 'Close inspector', exact: true }).click();
    await page.waitForSelector('.tim3d-inspector', { state: 'detached' });

    await page.setViewportSize({ width: 1440, height: 900 });
    await sleep(250);
    await page.getByRole('button', { name: 'Inspector', exact: true }).click();
    await page.waitForSelector('.tim3d-inspector');

    const darkPage = await context.newPage();
    darkPage.on('pageerror', (error) => errors.push(`dark pageerror: ${error.message}`));
    darkPage.on('console', (message) => {
      if (message.type() === 'error') errors.push(`dark console: ${message.text()}`);
    });
    await darkPage.goto(`${studio.baseUrl}/?session=${sessionId}&theme=dark`, { waitUntil: 'domcontentloaded' });
    await darkPage.waitForSelector('.tim3d-brand');
    await darkPage.waitForSelector('.tim3d-live[data-state="live"]');
    assert.equal((await darkPage.locator('.tim3d-brand h1').innerText()).trim(), 'Aurora · live sync');
    await darkPage.waitForTimeout(700);
    await darkPage.screenshot({ path: path.join(artifactsDir, '05-studio-dark.png') });

    // N2-b2: a self-contained SubD session checks the new object list, inspector
    // selection/visibility/display-level path, without relying on NURBS demos.
    seedSubdSession(studio);
    const subdPage = await context.newPage();
    subdPage.on('pageerror', (error) => errors.push(`subd pageerror: ${error.message}`));
    subdPage.on('console', (message) => {
      if (message.type() === 'error') errors.push(`subd console: ${message.text()}`);
    });
    await subdPage.goto(`${studio.baseUrl}/?session=ui-subd&theme=light`, { waitUntil: 'domcontentloaded' });
    await subdPage.waitForSelector('.tim3d-brand');
    await subdPage.waitForSelector('.tim3d-inspector');
    await subdPage.waitForSelector('canvas.tim3d-webgl');
    await subdPage.waitForSelector('.tim3d-live[data-state="live"]');
    assert.equal(await subdPage.locator('.tim3d-object-row').count(), 1);
    assert.match(await subdPage.locator('.tim3d-object-row').innerText(), /ui_soft_cube/);
    assert.match(await subdPage.locator('.tim3d-object-row').innerText(), /Catmull–Clark/);
    await subdPage.locator('.tim3d-row-select').click();
    await subdPage.waitForSelector('.tim3d-surface-panel');
    const subdPanel = subdPage.locator('.tim3d-surface-panel');
    assert.match(await subdPanel.innerText(), /Catmull–Clark/);
    assert.match(await subdPanel.innerText(), /Cage/);
    assert.match(await subdPanel.innerText(), /Face types/);
    assert.match(await subdPanel.innerText(), /Irregular interior vertices/);
    assert.match(await subdPanel.innerText(), /Topology notes/);
    assert.match(await subdPanel.innerText(), /Apply one cage subdivision/);
    assert.match(await subdPanel.innerText(), /Crease edges/);
    assert.match(await subdPanel.innerText(), /Semi-sharp edges/);
    assert.match(await subdPanel.innerText(), /Corners/);
    assert.match(await subdPanel.innerText(), /Derived display/);
    assert.match(await subdPanel.innerText(), /Limit preview/);
    assert.match(await subdPanel.innerText(), /fall back to ordinary display/);
    await subdPanel.getByRole('button', { name: 'Limit preview' }).click();
    await subdPage.waitForFunction(
      () => document.body.innerText.includes('Limit preview on'),
      undefined,
      { timeout: 10_000 },
    );
    await subdPanel.getByRole('button', { name: 'Limit preview' }).click();
    await subdPage.waitForFunction(
      () => document.body.innerText.includes('Limit preview') && !document.body.innerText.includes('Limit preview on'),
      undefined,
      { timeout: 10_000 },
    );
    await subdPage.screenshot({ path: path.join(artifactsDir, '06-subd-inspector-light.png') });

    await subdPage.locator('.tim3d-object-row .tim3d-row-action').click();
    await subdPage.waitForSelector('.tim3d-object-row[data-hidden="true"]');
    assert.match(await subdPage.locator('.tim3d-inline-note').innerText(), /hidden/i);
    await subdPage.locator('.tim3d-object-row .tim3d-row-action').click();
    await subdPage.waitForSelector('.tim3d-object-row[data-hidden="false"]');

    const levelSlider = subdPage.getByRole('slider', { name: 'Display level' });
    await levelSlider.focus();
    await subdPage.keyboard.press('ArrowRight');
    await subdPage.waitForFunction(
      () => [...document.querySelectorAll('.tim3d-object-row .tim3d-object-meta')].some((node) => /level 2/.test(node.textContent ?? '')),
      undefined,
      { timeout: 10_000 },
    );
    await subdPage.screenshot({ path: path.join(artifactsDir, '07-subd-level2-light.png') });

    await subdPanel.getByRole('button', { name: 'Apply one cage subdivision' }).click();
    await subdPage.waitForFunction(
      () => document.body.innerText.includes('26 vertices') && document.body.innerText.includes('24 faces'),
      undefined,
      { timeout: 10_000 },
    );

    seedAssemblySession(studio);
    const assemblyPage = await context.newPage();
    assemblyPage.on('pageerror', (error) => errors.push(`assembly pageerror: ${error.message}`));
    assemblyPage.on('console', (message) => {
      if (message.type() === 'error') errors.push(`assembly console: ${message.text()}`);
    });
    await assemblyPage.goto(`${studio.baseUrl}/?session=ui-assembly&theme=light`, { waitUntil: 'domcontentloaded' });
    await assemblyPage.waitForSelector('.tim3d-brand');
    await assemblyPage.waitForSelector('.tim3d-inspector');
    await assemblyPage.waitForSelector('canvas.tim3d-webgl');
    await assemblyPage.waitForSelector('.tim3d-live[data-state="live"]');
    const assemblyText = await assemblyPage.locator('.tim3d-inspector').innerText();
    assert.match(assemblyText, /ASSEMBLY/i);
    assert.match(assemblyText, /roof\/panels/);
    assert.match(assemblyText, /2 groups · 4 mesh nodes · 3 instance nodes/);
    assert.equal(await assemblyPage.locator('.tim3d-row-select').count(), 1);
    assert.equal(await assemblyPage.locator('.tim3d-object-row').count(), 3);
    await assemblyPage.screenshot({ path: path.join(artifactsDir, '06b-assembly-inspector-light.png') });

    // Structural editing: select the ungrouped base solid, move it with the
    // membership selector, create a new group, then rename that group inline.
    await assemblyPage.locator('.tim3d-row-select').click();
    await assemblyPage.waitForSelector('.tim3d-group-field select');
    await assemblyPage.locator('.tim3d-group-field select').selectOption('roof/panels');
    await assemblyPage.waitForFunction(
      () => document
        .querySelector('.tim3d-group-row[data-group="roof/panels"] .tim3d-object-meta')
        ?.textContent?.includes('4 mesh nodes'),
      undefined,
      { timeout: 10_000 },
    );
    await assemblyPage.locator('.tim3d-group-new').click();
    await assemblyPage.locator('.tim3d-group-inline-form input').fill('rig');
    await assemblyPage.locator('.tim3d-group-inline-form').getByRole('button', { name: 'Apply' }).click();
    await assemblyPage.waitForSelector('.tim3d-group-row[data-group="rig"]');
    await assemblyPage.waitForFunction(
      () => document.querySelector('.tim3d-inspector')?.innerText.includes('3 groups · 4 mesh nodes'),
      undefined,
      { timeout: 10_000 },
    );
    await assemblyPage.locator('.tim3d-group-row[data-group="rig"] .tim3d-row-action').click();
    await assemblyPage.locator('.tim3d-group-rename input').fill('frame');
    await assemblyPage.locator('.tim3d-group-rename button[type="submit"]').click();
    await assemblyPage.waitForSelector('.tim3d-group-row[data-group="frame"]');
    const editedAssemblyText = await assemblyPage.locator('.tim3d-inspector').innerText();
    assert.match(editedAssemblyText, /frame/);
    assert.match(editedAssemblyText, /3 groups · 4 mesh nodes/);
    await assemblyPage.screenshot({ path: path.join(artifactsDir, '06c-assembly-group-editing-light.png') });

    // Group pivot editing: the instance-bearing group is also editable because
    // a pivot-only Sculta group call leaves its inst() membership untouched.
    await assemblyPage.locator('.tim3d-group-row[data-group="roof/panels"] .tim3d-pivot-action').click();
    await assemblyPage.waitForSelector('.tim3d-group-pivot-form');
    await assemblyPage.locator('.tim3d-group-row[data-group="roof/panels"] .tim3d-group-pivot-form select').selectOption('base');
    await assemblyPage.getByRole('button', { name: 'Save pivot for group roof/panels' }).click();
    await assemblyPage.waitForSelector('.tim3d-group-pivot-form', { state: 'detached' });
    await assemblyPage.waitForFunction(
      () => document
        .querySelector('.tim3d-group-row[data-group="roof/panels"] .tim3d-object-meta')
        ?.textContent?.includes('pivot (10, 10, 0) mm'),
      undefined,
      { timeout: 10_000 },
    );
    await assemblyPage.screenshot({ path: path.join(artifactsDir, '06d-assembly-group-pivot-light.png') });

    // Instance membership editing: only the inst() group= source can move
    // these nodes. The group action rewrites that source in place.
    await assemblyPage
      .locator('.tim3d-group-row[data-group="roof/panels"] .tim3d-instances-action')
      .click();
    await assemblyPage.waitForSelector('.tim3d-group-instances-form');
    await assemblyPage.locator('.tim3d-group-instances-form input').fill('roof/tiles');
    await assemblyPage
      .locator('.tim3d-group-instances-form')
      .getByRole('button', { name: /Save instance group/i })
      .click();
    await assemblyPage.waitForSelector('.tim3d-group-row[data-group="roof/tiles"]');
    await assemblyPage.waitForSelector('.tim3d-group-row[data-group="roof/panels"]', { state: 'detached' });
    await assemblyPage.waitForFunction(
      () => document
        .querySelector('.tim3d-group-row[data-group="roof/tiles"] .tim3d-object-meta')
        ?.textContent?.includes('3 mesh nodes'),
      undefined,
      { timeout: 10_000 },
    );
    const movedAssemblyText = await assemblyPage.locator('.tim3d-inspector').innerText();
    assert.match(movedAssemblyText, /roof\/tiles/);
    assert.match(movedAssemblyText, /3 groups · 4 mesh nodes/);
    await assemblyPage.screenshot({ path: path.join(artifactsDir, '06e-assembly-instance-membership-light.png') });

    // Group translation: member geometry moves through source rewrites, and
    // the form stays in the same assembly-row editing pattern as pivots.
    await assemblyPage
      .locator('.tim3d-group-row[data-group="roof/tiles"] .tim3d-translate-action')
      .click();
    await assemblyPage.waitForSelector('.tim3d-group-translate-form');
    const translationInputs = assemblyPage.locator('.tim3d-group-translate-form input');
    const applyTranslation = assemblyPage.getByRole('button', { name: 'Apply translation to group roof/tiles' });
    assert.equal(await applyTranslation.isDisabled(), true);
    await translationInputs.nth(0).fill('25');
    assert.equal(await applyTranslation.isDisabled(), false);
    await assemblyPage.screenshot({ path: path.join(artifactsDir, '06f-assembly-group-translate-light.png') });
    await applyTranslation.click();
    await assemblyPage.waitForSelector('.tim3d-group-translate-form', { state: 'detached' });
    await assemblyPage.getByRole('tab', { name: 'History' }).click();
    await assemblyPage.waitForFunction(
      () => document.querySelector('.tim3d-inspector')?.innerText.includes('Translate group "roof/tiles" by (25, 0, 0)'),
      undefined,
      { timeout: 10_000 },
    );
    await assemblyPage.getByRole('tab', { name: 'Objects' }).click();
    await assemblyPage.waitForSelector('.tim3d-group-row[data-group="roof/tiles"]');
    assert.equal(
      await assemblyPage.locator('.tim3d-group-row[data-group="roof/tiles"] .tim3d-rotate-action').count(),
      0,
    );
    assert.equal(
      await assemblyPage.locator('.tim3d-group-row[data-group="roof/tiles"] .tim3d-scale-action').count(),
      0,
    );

    // Rotation stays available for base-part-only groups; the form uses the
    // group's current origin as its pivot and reveals no fields for instance groups.
    await assemblyPage
      .locator('.tim3d-group-row[data-group="frame"] .tim3d-rotate-action')
      .click();
    await assemblyPage.waitForSelector('.tim3d-group-rotate-form');
    const rotateInputs = assemblyPage.locator('.tim3d-group-rotate-form input');
    const applyRotation = assemblyPage.getByRole('button', { name: 'Apply rotation to group frame' });
    assert.equal(await applyRotation.isDisabled(), true);
    await rotateInputs.nth(2).fill('90');
    assert.equal(await applyRotation.isDisabled(), false);
    await assemblyPage.screenshot({ path: path.join(artifactsDir, '06g-assembly-group-rotate-light.png') });
    await applyRotation.click();
    await assemblyPage.waitForSelector('.tim3d-group-rotate-form', { state: 'detached' });
    await assemblyPage.getByRole('tab', { name: 'History' }).click();
    await assemblyPage.waitForFunction(
      () => document.querySelector('.tim3d-inspector')?.innerText.includes('Rotate group "frame" by (0, 0, 90) degrees'),
      undefined,
      { timeout: 10_000 },
    );
    await assemblyPage.getByRole('tab', { name: 'Objects' }).click();
    await assemblyPage.waitForSelector('.tim3d-group-row[data-group="frame"]');

    // Scale keeps the same base-part-only gate and uses the group's current
    // origin as its pivot; the three factors default to 1.
    await assemblyPage
      .locator('.tim3d-group-row[data-group="frame"] .tim3d-scale-action')
      .click();
    await assemblyPage.waitForSelector('.tim3d-group-scale-form');
    const scaleInputs = assemblyPage.locator('.tim3d-group-scale-form input');
    const applyScale = assemblyPage.getByRole('button', { name: 'Apply scale to group frame' });
    assert.equal(await applyScale.isDisabled(), true);
    await scaleInputs.nth(0).fill('2');
    assert.equal(await applyScale.isDisabled(), false);
    await assemblyPage.screenshot({ path: path.join(artifactsDir, '06h-assembly-group-scale-light.png') });
    await applyScale.click();
    await assemblyPage.waitForSelector('.tim3d-group-scale-form', { state: 'detached' });
    await assemblyPage.getByRole('tab', { name: 'History' }).click();
    await assemblyPage.waitForFunction(
      () => document.querySelector('.tim3d-inspector')?.innerText.includes('Scale group "frame" by (2, 1, 1)'),
      undefined,
      { timeout: 10_000 },
    );
    await assemblyPage.getByRole('tab', { name: 'Objects' }).click();
    await assemblyPage.waitForSelector('.tim3d-group-row[data-group="frame"]');

    // Instance-bearing groups can be renamed inline by rewriting both the
    // literal inst() group= arguments and any base-part group() assignments.
    await assemblyPage
      .locator('.tim3d-group-row[data-group="roof/tiles"] .tim3d-row-action')
      .click();
    await assemblyPage.waitForSelector('.tim3d-group-rename');
    await assemblyPage.locator('.tim3d-group-rename input').fill('roof/edges');
    await assemblyPage.locator('.tim3d-group-rename button[type="submit"]').click();
    await assemblyPage.waitForSelector('.tim3d-group-row[data-group="roof/edges"]');
    await assemblyPage.getByRole('tab', { name: 'History' }).click();
    await assemblyPage.waitForFunction(
      () => document.querySelector('.tim3d-inspector')?.innerText.includes('Rename group "roof/tiles" to "roof/edges"'),
      undefined,
      { timeout: 10_000 },
    );
    await assemblyPage.getByRole('tab', { name: 'Objects' }).click();
    await assemblyPage.waitForSelector('.tim3d-group-row[data-group="roof/edges"]');
    await assemblyPage.screenshot({ path: path.join(artifactsDir, '06i-assembly-instance-rename-light.png') });

    seedLimitSession(studio);
    const limitPage = await context.newPage();
    limitPage.on('pageerror', (error) => errors.push(`limit pageerror: ${error.message}`));
    limitPage.on('console', (message) => {
      if (message.type() === 'error') errors.push(`limit console: ${message.text()}`);
    });
    await limitPage.goto(`${studio.baseUrl}/?session=ui-limit&theme=light`, { waitUntil: 'domcontentloaded' });
    await limitPage.waitForSelector('.tim3d-brand');
    await limitPage.waitForSelector('.tim3d-inspector');
    await limitPage.waitForSelector('canvas.tim3d-webgl');
    await limitPage.waitForSelector('.tim3d-live[data-state="live"]');
    assert.equal(await limitPage.locator('.tim3d-object-row').count(), 1);
    await limitPage.locator('.tim3d-row-select').click();
    await limitPage.waitForSelector('.tim3d-surface-panel');
    const limitPanel = limitPage.locator('.tim3d-surface-panel');
    await limitPanel.getByRole('button', { name: 'Limit preview' }).click();
    await limitPage.waitForFunction(
      () => document.body.innerText.includes('Limit preview on'),
      undefined,
      { timeout: 10_000 },
    );
    await limitPage.waitForTimeout(500);
    await limitPage.screenshot({ path: path.join(artifactsDir, '08-subd-limit-preview-light.png') });

    assert.deepEqual(errors, [], `browser errors:\n${errors.join('\n')}`);
    console.log('UI smoke passed');
    console.log(`screenshots: ${artifactsDir}`);
  } finally {
    if (browser) await browser.close().catch(() => {});
    studio.child.kill('SIGTERM');
    await Promise.race([new Promise((resolve) => studio.child.once('exit', resolve)), sleep(2000)]);
    fs.rmSync(studio.tempDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : String(error));
  process.exit(1);
});
