import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { registerTim3dTools } from '../src/host/tools.js';
import { StudioService } from '../src/service/studio-service.js';

const GRID = [
  [[0, -30, 12], [0, -10, 8], [0, 10, 8], [0, 30, 12]],
  [[10, -30, 12], [10, -10, 8], [10, 10, 8], [10, 30, 12]],
  [[20, -30, 12], [20, -10, 8], [20, 10, 8], [20, 30, 12]],
  [[30, -30, 12], [30, -10, 8], [30, 10, 8], [30, 30, 12]],
];

test('tim3d_intent tool can define a feature, add an intent, revise it and inspect the ledger', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tim3d-intent-tool-'));
  const service = new StudioService({
    stateDir: path.join(dir, 'state'),
    exportDir: path.join(dir, 'exports'),
  });
  try {
    await service.createFreeform('tool', { name: 'tool_patch', kind: 'grid', grid: GRID });
    const tools = new Map<string, any>();
    registerTim3dTools({ tools: { register: (tool: any) => tools.set(tool.name, tool) } }, service);
    const intentTool = tools.get('tim3d_intent');
    assert.ok(intentTool);
    const exec = { agent: { id: 'tool' } };

    const featureText = await intentTool.execute({
      action: 'defineFeature',
      name: 'tool_center',
      surface: 'tool_patch',
      axis: 'u',
      at: 0.5,
      from: 0.2,
      to: 0.8,
    }, exec);
    assert.match(featureText, /Defined design feature "tool_center"/);
    assert.match(featureText, /Design intent ledger/);
    assert.match(featureText, /feature "tool_center"/);

    const addText = await intentTool.execute({
      action: 'add',
      title: 'Tool centerline gate',
      kind: 'soft',
      probe: { kind: 'feature-profile', feature: 'tool_center', coordinate: 'z' },
      requirement: { metric: 'max', atLeast: 0 },
      statement: 'The patch stays above its datum.',
    }, exec);
    assert.match(addText, /Added design intent "Tool centerline gate"/);
    const id = /\[(\w+)\] "Tool centerline gate"/.exec(addText)?.[1];
    assert.ok(id, 'the ledger should expose the new intent id');

    const reviseText = await intentTool.execute({
      action: 'revise',
      id,
      requirement: { metric: 'max', atLeast: 5 },
      note: 'User accepted a higher datum.',
    }, exec);
    assert.match(reviseText, /Revised design intent/);
    assert.match(reviseText, /approval: agent at .*User accepted a higher datum/);

    const missingNote = await intentTool.execute({ action: 'revise', id, requirement: { metric: 'max', atLeast: 6 } }, exec);
    assert.match(missingNote, /ERROR: note is required for revise/);
    const guide = await service.referenceText('intents');
    assert.match(guide, /Tim 3D design-intent guide/);
    assert.match(guide, /Tim3d_intent|tim3d_intent/);
  } finally {
    service.dispose();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
