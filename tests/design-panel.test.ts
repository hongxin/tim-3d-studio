import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Inspector } from '../src/client/Inspector.js';
import { en } from '../src/client/locales.js';
import { StudioService } from '../src/service/studio-service.js';

const GRID = [
  [[0, -30, 12], [0, -10, 8], [0, 10, 8], [0, 30, 12]],
  [[10, -30, 12], [10, -10, 8], [10, 10, 8], [10, 30, 12]],
  [[20, -30, 12], [20, -10, 8], [20, 10, 8], [20, 30, 12]],
  [[30, -30, 12], [30, -10, 8], [30, 10, 8], [30, 30, 12]],
];

test('the read-only Design inspector tab renders features, intents, values and approvals', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tim3d-design-panel-'));
  const service = new StudioService({ stateDir: path.join(dir, 'state'), exportDir: path.join(dir, 'exports') });
  try {
    await service.createFreeform('panel', { name: 'panel_patch', kind: 'grid', grid: GRID });
    service.defineDesignFeature('panel', { name: 'panel_center', surface: 'panel_patch', axis: 'u', at: 0.5, from: 0.2, to: 0.8 }, 'agent');
    const added = service.addDesignIntent('panel', {
      title: 'Panel centerline stays near its datum',
      statement: 'The sampled centreline must stay below the test ceiling.',
      kind: 'soft',
      probe: { kind: 'feature-profile', feature: 'panel_center', coordinate: 'z' },
      requirement: { metric: 'max', atLeast: 0 },
      rationale: 'Visible design commitment.',
    }, 'agent').intent;
    service.reviseDesignIntent('panel', {
      id: added.id,
      requirement: { metric: 'max', atLeast: 5 },
      note: 'User approved a higher datum.',
    }, 'agent');
    const retired = service.addDesignIntent('panel', {
      title: 'Retired panel preference',
      kind: 'soft',
      probe: { kind: 'feature-profile', feature: 'panel_center', coordinate: 'z' },
      requirement: { metric: 'min', atLeast: 1 },
    }, 'agent').intent;
    service.retireDesignIntent('panel', retired.id, 'User retired this preference.', 'agent');
    const snapshot = await service.getSnapshot('panel');
    const t = (key: string, params?: Record<string, string | number>): string => {
      let text = en[key] ?? key;
      if (params) for (const [name, value] of Object.entries(params)) text = text.replaceAll(`{${name}}`, String(value));
      return text;
    };
    const html = renderToStaticMarkup(
      React.createElement(Inspector as any, {
        snapshot,
        selectedPartId: null,
        selectedPoint: null,
        tab: 'design',
        t,
        onTabChange: () => {},
        onClose: () => {},
      } as any),
    );
    assert.match(html, /Design contract/);
    assert.match(html, /1 active \/ 2 total/);
    assert.match(html, /1 pass · 0 violation\(s\) · 0 probe error\(s\)/);
    assert.match(html, /This slice evaluates NURBS surfaces only/);
    assert.match(html, /panel_center/);
    assert.match(html, /U-line at V=0\.5 · U 0\.2→0\.8/);
    assert.match(html, /Panel centerline stays near its datum/);
    assert.match(html, /max ≥ 5 mm/);
    assert.match(html, /User approved a higher datum\./);
    assert.match(html, /DeepSeek · /);
    assert.match(html, /Retired panel preference/);
    assert.match(html, /Design<\/span><span class="tim3d-count">2<\/span>/);
    assert.match(html, /Soft/);
    assert.match(html, /Pass/);
  } finally {
    service.dispose();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
