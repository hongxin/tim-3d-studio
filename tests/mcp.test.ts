import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

type JsonObject = Record<string, unknown>;

interface RpcResponse {
  jsonrpc?: string;
  id?: string | number | null;
  result?: any;
  error?: { code: number; message: string };
}

/**
 * Minimal newline-delimited JSON-RPC client. It deliberately knows nothing
 * about MCP; the test is what enforces that the child speaks the protocol
 * expected by ordinary MCP clients (initialize/initialized/tools.list/call).
 */
class StdioClient {
  private readonly pending = new Map<number, { resolve: (value: RpcResponse) => void; reject: (error: Error) => void; timer: NodeJS.Timeout }>();
  private nextId = 1;
  private chain = Promise.resolve();
  readonly protocolErrors: string[] = [];
  readonly unexpected: unknown[] = [];
  readonly notifications: unknown[] = [];
  readonly closed: Promise<void>;

  constructor(
    readonly child: ChildProcessWithoutNullStreams,
    readonly stderr: () => string,
  ) {
    const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
    this.closed = new Promise<void>((resolve) => {
      rl.once('close', () => resolve());
    });
    rl.on('line', (line) => {
      this.chain = this.chain.then(() => {
        let parsed: unknown;
        try {
          parsed = JSON.parse(line);
        } catch {
          this.protocolErrors.push(line.slice(0, 240));
          return;
        }
        const isResponse = typeof parsed === 'object' && parsed !== null && Object.prototype.hasOwnProperty.call(parsed, 'id');
        if (!isResponse) {
          this.notifications.push(parsed);
          return;
        }
        const id = (parsed as RpcResponse).id;
        if (typeof id === 'number' && this.pending.has(id)) {
          const pending = this.pending.get(id)!;
          this.pending.delete(id);
          clearTimeout(pending.timer);
          pending.resolve(parsed as RpcResponse);
        } else {
          this.unexpected.push(parsed);
        }
      });
    });
    const failPending = (reason: string): void => {
      for (const [id, pending] of this.pending) {
        clearTimeout(pending.timer);
        this.pending.delete(id);
        pending.reject(new Error(`${reason}; stderr:\n${this.stderr()}`));
      }
    };
    child.once('exit', (code, signal) => failPending(`bridge exited before responding (code=${code}, signal=${signal})`));
    child.once('error', (error) => failPending(`bridge process error: ${error.message}`));
  }

  request(method: string, params: JsonObject, timeoutMs = 25_000): Promise<RpcResponse> {
    const id = this.nextId++;
    return new Promise<RpcResponse>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`MCP timeout after ${timeoutMs} ms waiting for ${method}; stderr:\n${this.stderr()}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });
  }

  notify(method: string, params?: JsonObject): void {
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, ...(params ? { params } : {}) })}\n`);
  }

  async flush(): Promise<void> {
    await this.chain;
  }
}

function startBridge(tempDir: string): { child: ChildProcessWithoutNullStreams; client: StdioClient; getStderr: () => string } {
  const child = spawn(
    process.execPath,
    [
      '--import',
      'tsx',
      '--input-type=module',
      '-e',
      "import('./src/mcp/index.ts').then((module) => module.main([]))",
    ],
    {
      cwd: root,
      env: {
        ...process.env,
        TIM3D_STATE_DIR: path.join(tempDir, 'state'),
        TIM3D_EXPORT_DIR: path.join(tempDir, 'exports'),
        TIM3D_MCP_SESSION: 'mcp-test',
        TIM3D_MCP_DEBUG: '',
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    },
  );
  child.stdin.on('error', () => undefined);
  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk: string) => {
    stderr += chunk;
  });
  return { child, client: new StdioClient(child, () => stderr), getStderr: () => stderr };
}

async function raceWithTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T | null> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), timeoutMs);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function stopProcess(child: ChildProcessWithoutNullStreams, exited: Promise<{ code: number | null; signal: NodeJS.Signals | null }>): Promise<void> {
  child.stdin.end();
  const result = await raceWithTimeout(exited, 10_000);
  if (result === null) {
    child.kill('SIGTERM');
    await raceWithTimeout(exited, 3_000);
    child.kill('SIGKILL');
    throw new Error('MCP bridge did not exit after stdin closed');
  }
}

test('MCP stdio bridge serves the shared tim3d tools and speaks standard MCP', { timeout: 60_000 }, async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tim3d-mcp-'));
  const { child, client, getStderr } = startBridge(tempDir);
  const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) => {
    child.once('exit', (code, signal) => resolve({ code, signal }));
  });

  try {
    const init = await client.request('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'tim3d-mcp-test', version: '0.0.1' },
    });
    assert.equal(init.error, undefined);
    assert.equal(init.result.protocolVersion, '2024-11-05');
    assert.equal(init.result.serverInfo.name, 'tim3d');
    assert.ok(init.result.capabilities && typeof init.result.capabilities === 'object');
    assert.ok(init.result.capabilities.tools && typeof init.result.capabilities.tools === 'object');

    // The notification must not produce a response. Any response with id null
    // is collected in unexpected and fails at the end.
    client.notify('notifications/initialized', {});
    const ping = await client.request('ping', {});
    assert.deepEqual(ping.result, {});

    const list = await client.request('tools/list', {});
    assert.equal(list.error, undefined);
    const tools = list.result.tools as Array<{ name: string; description: string; inputSchema: JsonObject }>;
    assert.deepEqual(tools.map((tool) => tool.name), ['tim3d_solid', 'tim3d_nurbs', 'tim3d_intent', 'tim3d_subd', 'tim3d_studio', 'tim3d_ddg', 'tim3d_fit']);
    for (const tool of tools) {
      assert.equal(tool.inputSchema.type, 'object');
      assert.equal(typeof tool.description, 'string');
      assert.ok(tool.description.length > 20);
    }
    const nurbs = tools.find((tool) => tool.name === 'tim3d_nurbs')!;
    assert.ok(Array.isArray(nurbs.inputSchema.required));
    assert.ok((nurbs.inputSchema.required as string[]).includes('action'));
    const studioTool = tools.find((tool) => tool.name === 'tim3d_studio')!;
    const studioView = ((studioTool.inputSchema.properties ?? {}) as Record<string, { enum?: string[] }>).view;
    assert.ok(studioView?.enum?.includes('turnaround'));
    const studioProps = (studioTool.inputSchema.properties ?? {}) as Record<string, any>;
    assert.ok(studioProps.format?.enum?.includes('pov'));
    assert.equal(studioProps.pov?.type, 'object');
    assert.ok(studioProps.pov?.properties?.extraLights);
    assert.equal(studioProps.tessellation?.type, 'object');

    const created = await client.request('tools/call', {
      name: 'tim3d_nurbs',
      arguments: {
        action: 'create',
        name: 'mcp_probe',
        kind: 'grid',
        grid: [
          [[-30, -20, 0], [0, -20, 8], [30, -20, 0]],
          [[-30, 0, 8], [0, 0, 22], [30, 0, 8]],
          [[-30, 20, 0], [0, 20, 8], [30, 20, 0]],
        ],
        color: '#8CE0D0',
      },
    });
    assert.equal(created.error, undefined);
    assert.equal(created.result.isError, false);
    assert.match(created.result.content[0].text, /Created NURBS surface "mcp_probe"/);

    const titled = await client.request('tools/call', {
      name: 'tim3d_studio',
      arguments: { action: 'setTitle', title: 'Asteria MCP Probe' },
    });
    assert.equal(titled.error, undefined);
    assert.equal(titled.result.isError, false);
    assert.match(titled.result.content[0].text, /Document title set to "Asteria MCP Probe"/);

    const craft = await client.request('tools/call', {
      name: 'tim3d_nurbs',
      arguments: { action: 'analyze', seamTolerance: 1, samples: 9 },
    });
    assert.equal(craft.error, undefined);
    assert.equal(craft.result.isError, false);
    assert.match(craft.result.content[0].text, /NURBS craft graph/);
    assert.match(craft.result.content[0].text, /surfaces 1/);
    assert.match(craft.result.content[0].text, /mcp_probe/);
    assert.match(craft.result.content[0].text, /boundary samples 9/);

    const solid = await client.request('tools/call', {
      name: 'tim3d_solid',
      arguments: {
        code: 'b = box(20, 20, 4, z0=0) | mat("clay", color=(0.6, 0.6, 0.6))',
        strict: true,
        label: 'MCP bridge probe box',
      },
    });
    assert.equal(solid.error, undefined);
    assert.equal(solid.result.isError, false);
    assert.match(solid.result.content[0].text, /WT=ok/);

    const grouped = await client.request('tools/call', {
      name: 'tim3d_studio',
      arguments: { action: 'setSolidGroup', part: 'b', group: 'rig/frame' },
    });
    assert.equal(grouped.error, undefined);
    assert.equal(grouped.result.isError, false);
    assert.match(grouped.result.content[0].text, /rig\/frame/);

    const renamedGroup = await client.request('tools/call', {
      name: 'tim3d_studio',
      arguments: { action: 'renameGroup', from: 'rig/frame', to: 'rig/chassis' },
    });
    assert.equal(renamedGroup.error, undefined);
    assert.equal(renamedGroup.result.isError, false);
    assert.match(renamedGroup.result.content[0].text, /rig\/chassis/);

    const pivotedGroup = await client.request('tools/call', {
      name: 'tim3d_studio',
      arguments: { action: 'setGroupPivot', group: 'rig/chassis', pivot: 'center' },
    });
    assert.equal(pivotedGroup.error, undefined);
    assert.equal(pivotedGroup.result.isError, false);
    assert.match(pivotedGroup.result.content[0].text, /Group origin: \(0, 0, 0\) → \(0, 0, 2\) mm/);

    const instanced = await client.request('tools/call', {
      name: 'tim3d_solid',
      arguments: {
        code: 'mcp_tile = box(8, 8, 2, z0=0)\ninst(mcp_tile, at=[(0,0,0),(12,0,0)], name="mcp_copy", group="mcp/instances")',
        strict: true,
        label: 'MCP instance probe',
      },
    });
    assert.equal(instanced.error, undefined);
    assert.equal(instanced.result.isError, false);
    const movedInstances = await client.request('tools/call', {
      name: 'tim3d_studio',
      arguments: { action: 'moveInstances', from: 'mcp/instances', to: 'mcp/moved' },
    });
    assert.equal(movedInstances.error, undefined);
    assert.equal(movedInstances.result.isError, false);
    assert.match(movedInstances.result.content[0].text, /moved 2 instance node\(s\)/);
    assert.match(movedInstances.result.content[0].text, /mcp\/moved/);
    const translatedGroup = await client.request('tools/call', {
      name: 'tim3d_studio',
      arguments: { action: 'translateGroup', group: 'mcp/moved', by: '5,0,0' },
    });
    assert.equal(translatedGroup.error, undefined);
    assert.equal(translatedGroup.result.isError, false);
    assert.match(translatedGroup.result.content[0].text, /Translate group "mcp\/moved"/);
    assert.match(translatedGroup.result.content[0].text, /Moved 0 base part\(s\) and 2 instance node\(s\)/);
    const rotatedGroup = await client.request('tools/call', {
      name: 'tim3d_studio',
      arguments: { action: 'rotateGroup', group: 'rig/chassis', rotateDeg: '0,0,30' },
    });
    assert.equal(rotatedGroup.error, undefined);
    assert.equal(rotatedGroup.result.isError, false);
    assert.match(rotatedGroup.result.content[0].text, /Rotate group "rig\/chassis" by \(0, 0, 30\) degrees/);
    const scaledGroup = await client.request('tools/call', {
      name: 'tim3d_studio',
      arguments: { action: 'scaleGroup', group: 'rig/chassis', scale: '1.1' },
    });
    assert.equal(scaledGroup.error, undefined);
    assert.equal(scaledGroup.result.isError, false);
    assert.match(scaledGroup.result.content[0].text, /Scale group "rig\/chassis" by \(1\.1, 1\.1, 1\.1\)/);

    const subd = await client.request('tools/call', {
      name: 'tim3d_subd',
      arguments: {
        action: 'create',
        name: 'mcp_subd',
        scheme: 'catmull-clark',
        displayLevel: 1,
        vertices: [
          [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
          [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
        ],
        faces: [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]],
        creaseEdges: [[0, 1], [0, 3], [0, 4], [1, 2], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 7], [5, 6], [6, 7]],
        corners: [0, 1, 2, 3, 4, 5, 6, 7],
      },
    });
    assert.equal(subd.error, undefined);
    assert.equal(subd.result.isError, false);
    assert.match(subd.result.content[0].text, /Created SubD "mcp_subd"/);
    assert.match(subd.result.content[0].text, /12 crease edge\(s\), 8 corner\(s\)/);

    const semisharp = await client.request('tools/call', {
      name: 'tim3d_subd',
      arguments: {
        action: 'create',
        name: 'mcp_semisharp',
        scheme: 'catmull-clark',
        displayLevel: 1,
        vertices: [
          [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
          [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
        ],
        faces: [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]],
        semiSharpEdges: [{ edge: [4, 5], sharpness: 2 }, { edge: [5, 6], sharpness: 2 }, { edge: [6, 7], sharpness: 2 }, { edge: [7, 4], sharpness: 2 }],
      },
    });
    assert.equal(semisharp.error, undefined);
    assert.equal(semisharp.result.isError, false);
    assert.match(semisharp.result.content[0].text, /Created SubD "mcp_semisharp"/);
    assert.match(semisharp.result.content[0].text, /4 semi-sharp edge\(s\)/);

    const inspect = await client.request('tools/call', { name: 'tim3d_studio', arguments: { action: 'inspect' } });
    assert.equal(inspect.error, undefined);
    assert.equal(inspect.result.isError, false);
    assert.match(inspect.result.content[0].text, /mcp_probe/);
    assert.match(inspect.result.content[0].text, /mcp_subd/);
    assert.match(inspect.result.content[0].text, /b: WT=ok/);
    assert.match(inspect.result.content[0].text, /group "rig": 1 mesh node/);
    assert.match(inspect.result.content[0].text, /group "rig\/chassis": 1 mesh node\(s\), origin \(0, 0, 2\) mm/);

    const wishCheck = await client.request('tools/call', {
      name: 'tim3d_studio',
      arguments: { action: 'check', category: 'general', prompt: 'MCP wish probe' },
    });
    assert.equal(wishCheck.error, undefined);
    assert.equal(wishCheck.result.isError, false);
    assert.match(wishCheck.result.content[0].text, /WishCheck \[general\]/);
    assert.match(wishCheck.result.content[0].text, /Checks \(/);

    const povPath = path.join(tempDir, 'mcp-pov.pov');
    const povExport = await client.request('tools/call', {
      name: 'tim3d_studio',
      arguments: {
        action: 'export',
        format: 'pov',
        path: povPath,
        pov: { floor: false, background: '#112233', extraLights: [{ x: 0.2, y: 1, z: 0.4, r: 1, g: 0.7, b: 0.4 }] },
        tessellation: { uPerSpan: 9, vPerSpan: 9, maxSamples: 64 },
      },
    });
    assert.equal(povExport.error, undefined);
    assert.equal(povExport.result.isError, false);
    assert.match(povExport.result.content[0].text, /Exported pov:/);
    assert.match(povExport.result.content[0].text, /POV-Ray was not invoked/);
    const povText = fs.readFileSync(povPath, 'utf8');
    assert.match(povText, /#version 3\.8;/);
    assert.match(povText, /mesh2 \{/);
    assert.equal(povText.includes('// polished ground'), false);

    const ddg = await client.request('tools/call', {
      name: 'tim3d_ddg',
      arguments: { action: 'inspect', name: 'b' },
    });
    assert.equal(ddg.error, undefined);
    assert.equal(ddg.result.isError, false);
    assert.match(ddg.result.content[0].text, /Mesh \/ DDG analysis \(read-only\)/);
    assert.match(ddg.result.content[0].text, /Sculta solids \(1\)/);

    const ddgSubd = await client.request('tools/call', {
      name: 'tim3d_ddg',
      arguments: { action: 'inspect', name: 'mcp_semisharp', source: 'subdivision' },
    });
    assert.equal(ddgSubd.error, undefined);
    assert.equal(ddgSubd.result.isError, false);
    assert.match(ddgSubd.result.content[0].text, /Subdivision derived meshes \(1\)/);
    assert.match(ddgSubd.result.content[0].text, /mcp_semisharp/);

    const smooth = await client.request('tools/call', {
      name: 'tim3d_subd',
      arguments: {
        action: 'create',
        name: 'mcp_smooth',
        scheme: 'catmull-clark',
        displayLevel: 1,
        vertices: [
          [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
          [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
        ],
        faces: [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]],
      },
    });
    assert.equal(smooth.error, undefined);
    assert.equal(smooth.result.isError, false);
    const limit = await client.request('tools/call', {
      name: 'tim3d_subd',
      arguments: { action: 'limit', name: 'mcp_smooth', vertex: 0 },
    });
    assert.equal(limit.error, undefined);
    assert.equal(limit.result.isError, false);
    assert.match(limit.result.content[0].text, /Limit probe for SubD/);
    assert.match(limit.result.content[0].text, /boundary=false/);

    const limitPreview = await client.request('tools/call', {
      name: 'tim3d_subd',
      arguments: { action: 'edit', name: 'mcp_smooth', ops: [{ op: 'set_limit_preview', limitPreview: true }] },
    });
    assert.equal(limitPreview.error, undefined);
    assert.equal(limitPreview.result.isError, false);
    assert.match(limitPreview.result.content[0].text, /limit preview/);

    const fit = await client.request('tools/call', {
      name: 'tim3d_fit',
      arguments: {
        action: 'silhouette',
        name: 'mcp_smooth',
        apply: false,
        samplesPerEdge: 1,
        maxIterations: 2,
        initialStep: 0.01,
        maxBacktracks: 20,
        views: [{ right: [1, 0, 0], up: [0, 1, 0], targets: [[-1, -1], [1, -1], [1, 1], [-1, 1]] }],
      },
    });
    assert.equal(fit.error, undefined);
    assert.equal(fit.result.isError, false);
    assert.match(fit.result.content[0].text, /Silhouette fit "mcp_smooth" \(SubD/);

    const nested = await client.request('tools/call', {
      name: 'tim3d_solid',
      arguments: {
        code: 'nested = box(4, 4, 2, z0=1) | mat("inner", color=(0.4, 0.2, 0.6))',
        strict: true,
        label: 'nested containment probe',
      },
    });
    assert.equal(nested.error, undefined);
    assert.equal(nested.result.isError, false);
    const ddgContainment = await client.request('tools/call', {
      name: 'tim3d_ddg',
      arguments: { action: 'inspect', containment: true },
    });
    assert.equal(ddgContainment.error, undefined);
    assert.equal(ddgContainment.result.isError, false);
    assert.match(ddgContainment.result.content[0].text, /Solid containment sampling/);
    assert.match(ddgContainment.result.content[0].text, /nested/);

    const bakeSubd = await client.request('tools/call', {
      name: 'tim3d_subd',
      arguments: { action: 'bake', name: 'mcp_subd' },
    });
    assert.equal(bakeSubd.error, undefined);
    assert.equal(bakeSubd.result.isError, false);
    assert.match(bakeSubd.result.content[0].text, /Baked SubD "mcp_subd"/);

    const nurbsTransform = await client.request('tools/call', {
      name: 'tim3d_nurbs',
      arguments: {
        action: 'edit',
        name: 'mcp_probe',
        ops: [{ op: 'transform', translate: [1, 2, 3], scale: [2, 2, 2], rotateDeg: [0, 0, 90] }],
      },
    });
    assert.equal(nurbsTransform.error, undefined);
    assert.equal(nurbsTransform.result.isError, false);
    assert.match(nurbsTransform.result.content[0].text, /Updated "mcp_probe" \(1 op\)/);
    const subdTransform = await client.request('tools/call', {
      name: 'tim3d_subd',
      arguments: {
        action: 'edit',
        name: 'mcp_smooth',
        ops: [{ op: 'transform', translate: [0, 0, 5], pivot: [0, 0, 0] }],
      },
    });
    assert.equal(subdTransform.error, undefined);
    assert.equal(subdTransform.result.isError, false);
    assert.match(subdTransform.result.content[0].text, /Updated SubD "mcp_smooth" \(1 op\)/);

    const badArgs = await client.request('tools/call', {
      name: 'tim3d_nurbs',
      arguments: { action: 'create', name: 'mcp_bad', kind: 'grid', grid: [] },
    });
    assert.equal(badArgs.error, undefined);
    assert.equal(badArgs.result.isError, true);
    assert.match(badArgs.result.content[0].text, /^ERROR:/);

    const unknownMethod = await client.request('resources/list', {});
    assert.equal(unknownMethod.result, undefined);
    assert.equal(unknownMethod.error?.code, -32601);

    const unknownTool = await client.request('tools/call', { name: 'tim3d_missing', arguments: {} });
    assert.equal(unknownTool.result, undefined);
    assert.equal(unknownTool.error?.code, -32602);

    await stopProcess(child, exited);
    const exit = await exited;
    assert.equal(exit.code, 0, `bridge exited unexpectedly; stderr:\n${getStderr()}`);
    await client.closed;
    await client.flush();
    assert.deepEqual(client.protocolErrors, [], 'stdout must contain only JSON-RPC frames');
    assert.deepEqual(client.unexpected, [], 'no unsolicited JSON-RPC responses');
    assert.deepEqual(client.notifications, [], 'the bridge must stay silent outside responses');
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await client.flush();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
