/**
 * tim3d stdio MCP bridge.
 *
 * The bridge is deliberately thin: it captures the very same DSH tool
 * definitions registered by src/host/tools.ts and serves them over the
 * Model Context Protocol (newline-delimited JSON-RPC 2.0 on stdin/stdout).
 * An MCP client therefore gets the exact same transactional NURBS/Sculta
 * tool surface as DSH — no second implementation of the modeling semantics.
 *
 * Scope: initialize, notifications/initialized, tools/list and tools/call.
 * That is the subset used by ordinary MCP clients (protocol 2024-11-05). Resources, prompts, sampling, HTTP transport and
 * runtime tool-list notifications are intentionally not implemented.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { format as formatValue } from 'node:util';
import { registerTim3dTools } from '../host/tools.js';
import { StudioService } from '../service/studio-service.js';
import { publicErrorMessage } from '../core/errors.js';
import { defaultExportDir, defaultStateDir } from '../service/default-paths.js';

type JsonObject = Record<string, unknown>;

const SERVER_NAME = 'tim3d-mcp';
const SUPPORTED_PROTOCOLS = ['2024-11-05', '2025-03-26', '2025-06-18'] as const;
const DEFAULT_PROTOCOL = '2024-11-05';

const INSTRUCTIONS = [
  'Tim 3D Studio is an AI-native live modeling document with NURBS, SubD and Sculta solids.',
  'Use tim3d_solid for Sculta-Pipe watertight solids (mechanical parts, booleans, shells, threads, print/STEP).',
  'Use tim3d_nurbs for exact rational B-spline freeform surfaces (interpolated grids, lofted sections, swept profiles, revolved [r,z] profiles); edit ops include whole-surface transforms; action="analyze" is a read-only NURBS craft / analytic seam-continuity graph.',
  'Use tim3d_intent to record and inspect named design features and versioned design intents. Active intents are preflighted before surface edits: a violating geometry candidate is rejected until the geometry satisfies the contract or the intent is explicitly revised/retired with a user-approval note.',
  'Use tim3d_subd for semantic Catmull-Clark/Loop subdivision surfaces with a face-vertex cage; edit ops include whole-cage transforms.',
  'Use tim3d_ddg for read-only topology/curvature/seam/contact diagnostics on derived meshes.',
  'Use tim3d_fit to fit a live NURBS surface or SubD cage to orthographic silhouette targets (dry-run by default; apply=true commits one undoable revision).',
  'Use tim3d_studio to inspect, fetch syntax references (including intents, wish, assembly and finish), edit native group membership and pivots (setSolidGroup/renameGroup/setGroupPivot), move inst() instance nodes between groups (moveInstances), render (including a back/left F/R/B/L turnaround and other review sheets with an embedded view plan), export (including render-ready POV-Ray .pov scenes for external finishing), run read-only WishCheck acceptance (including optional render/multi-view/export file evidence, structural review-sheet checks and embedded view-plan verification when its PNG can be read), undo/redo, or reset.',
  'The POV-Ray scene export does not run POV-Ray; the Studio PNG remains an interaction preview. For final ray-traced evidence, use the .pov output with an external POV-Ray 3.8 process and record finishStage="external" in WishCheck.',
  'Use Sculta group(), inst(), array/pattern_linear/pattern_radial and deterministic rand scatter for assembly structure; load reference topic assembly for recipes and current limits.',
  'All tools share one document in this server process; every successful mutation is one undo step.',
  'Coordinates use the document unit (default mm) and Z-up. Verify WT=ok NM=0 in the returned facts before exporting.',
  'If your client prefixes MCP tool names, use the prefixed names from its tool list.',
].join(' ');

interface CapturedTool {
  name: string;
  description?: string;
  parameters?: JsonObject;
  execute: (args: JsonObject, exec: { agent: { id: string } }) => unknown;
}

interface BridgeOptions {
  sessionId: string;
  stateDir: string;
  exportDir: string;
  help: boolean;
  version: boolean;
  debug: boolean;
}

class RpcError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message);
    this.name = 'RpcError';
  }
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function packageRoot(): string {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 8; i += 1) {
    if (fs.existsSync(path.join(dir, 'package.json'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return process.cwd();
}

function packageVersion(): string {
  try {
    const raw = fs.readFileSync(path.join(packageRoot(), 'package.json'), 'utf8');
    const parsed: unknown = JSON.parse(raw);
    return isObject(parsed) && typeof parsed.version === 'string' ? parsed.version : '0.0.0';
  } catch {
    return '0.0.0';
  }
}

function takeValue(argv: string[], index: number, key: string): { value: string; next: number } {
  const value = argv[index + 1];
  if (value === undefined || value.startsWith('--')) throw new Error(`option ${key} needs a value`);
  return { value, next: index + 2 };
}

function parseOptions(argv: string[]): BridgeOptions {
  const options: BridgeOptions = {
    sessionId: process.env.TIM3D_MCP_SESSION || 'mcp',
    stateDir: process.env.TIM3D_STATE_DIR || defaultStateDir(),
    exportDir: process.env.TIM3D_EXPORT_DIR || defaultExportDir(),
    help: false,
    version: false,
    debug: process.env.TIM3D_MCP_DEBUG === '1' || process.env.TIM3D_MCP_DEBUG === 'true',
  };

  let i = 0;
  while (i < argv.length) {
    const arg = argv[i]!;
    if (arg === '--help' || arg === '-h') {
      options.help = true;
      i += 1;
      continue;
    }
    if (arg === '--version' || arg === '-v') {
      options.version = true;
      i += 1;
      continue;
    }
    const eq = arg.indexOf('=');
    const key = eq >= 0 ? arg.slice(0, eq) : arg;
    if (key === '--session' || key === '--state-dir' || key === '--export-dir') {
      let value: string;
      if (eq >= 0) {
        value = arg.slice(eq + 1);
        if (!value) throw new Error(`option ${key} needs a value`);
        i += 1;
      } else {
        const taken = takeValue(argv, i, key);
        value = taken.value;
        i = taken.next;
      }
      if (key === '--session') options.sessionId = value;
      if (key === '--state-dir') options.stateDir = value;
      if (key === '--export-dir') options.exportDir = value;
      continue;
    }
    throw new Error(`unknown option: ${arg}`);
  }

  return options;
}

function helpText(): string {
  return [
    `${SERVER_NAME} ${packageVersion()} — stdio MCP bridge for Tim 3D Studio`,
    '',
    'Speaking MCP (JSON-RPC 2.0, one message per line) over stdin/stdout.',
    'A client normally launches this process; stdout is reserved for protocol messages.',
    '',
    'Options:',
    '  --session <id>       document session id (default: $TIM3D_MCP_SESSION or "mcp")',
    '  --state-dir <dir>    persisted documents (default: $TIM3D_STATE_DIR or ~/.tim-3d-studio/sessions)',
    '  --export-dir <dir>   default export folder (default: $TIM3D_EXPORT_DIR or ~/.tim-3d-studio/exports)',
    '  --help, -h           show this help',
    '  --version, -v        show version',
    '',
    'Environment: TIM3D_MCP_SESSION, TIM3D_STATE_DIR, TIM3D_EXPORT_DIR, TIM3D_MCP_DEBUG=1.',
    'Tools: tim3d_solid, tim3d_nurbs, tim3d_intent, tim3d_subd, tim3d_studio, tim3d_ddg, tim3d_fit (same semantics as the DSH host tools).',
  ].join('\n');
}

function createService(options: BridgeOptions): StudioService {
  return new StudioService({
    stateDir: options.stateDir,
    exportDir: options.exportDir,
    title: 'Tim 3D MCP',
  });
}

function captureTools(service: StudioService): Map<string, CapturedTool> {
  const tools = new Map<string, CapturedTool>();
  const ctx = {
    tools: {
      register(tool: CapturedTool) {
        tools.set(tool.name, tool);
      },
    },
  };
  registerTim3dTools(ctx, service);
  return tools;
}

function redirectConsoleLogs(): void {
  const toStderr = (...args: unknown[]): void => {
    process.stderr.write(`${formatValue(...args)}\n`);
  };
  console.log = toStderr as typeof console.log;
  console.info = toStderr as typeof console.info;
  console.debug = toStderr as typeof console.debug;
}

class McpBridge {
  private readonly tools: Map<string, CapturedTool>;

  constructor(
    private readonly service: StudioService,
    tools: Map<string, CapturedTool>,
    private readonly sessionId: string,
    private readonly version: string,
  ) {
    this.tools = tools;
  }

  /**
   * Serve until stdin closes. Messages are processed in arrival order; tool
   * execution and all document mutations therefore stay serialized.
   */
  async start(): Promise<void> {
    const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
    let chain: Promise<void> = Promise.resolve();
    rl.on('line', (line) => {
      chain = chain.then(() => this.handleLine(line));
    });
    await new Promise<void>((resolve) => {
      rl.once('close', () => resolve());
    });
    await chain;
  }

  private async handleLine(line: string): Promise<void> {
    const trimmed = line.trim();
    if (!trimmed) return;
    let message: unknown;
    try {
      message = JSON.parse(trimmed);
    } catch {
      this.writeError(null, -32700, 'Parse error');
      return;
    }
    await this.handleMessage(message);
  }

  private async handleMessage(message: unknown): Promise<void> {
    if (Array.isArray(message)) {
      this.writeError(null, -32600, 'Batch requests are not supported');
      return;
    }
    if (!isObject(message)) {
      this.writeError(null, -32600, 'Invalid Request');
      return;
    }

    const hasId = Object.prototype.hasOwnProperty.call(message, 'id');
    const id = message.id;
    const method = message.method;
    if (typeof method !== 'string') {
      if (hasId && (typeof id === 'string' || typeof id === 'number' || id === null)) {
        this.writeError(id, -32600, 'Invalid Request');
      }
      return;
    }

    // Notifications never receive a JSON-RPC response.
    if (!hasId) return;
    if (typeof id !== 'string' && typeof id !== 'number' && id !== null) {
      this.writeError(null, -32600, 'Invalid Request');
      return;
    }

    try {
      const result = await this.dispatch(method, message.params);
      if (result !== undefined) this.writeResult(id, result);
    } catch (error) {
      if (error instanceof RpcError) {
        this.writeError(id, error.code, error.message);
      } else {
        process.stderr.write(`[${SERVER_NAME}] ${method}: ${publicErrorMessage(error)}\n`);
        this.writeError(id, -32603, 'Internal error');
      }
    }
  }

  private async dispatch(method: string, params: unknown): Promise<unknown> {
    switch (method) {
      case 'initialize':
        return {
          protocolVersion: this.negotiateProtocol(params),
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'tim3d', version: this.version },
          instructions: INSTRUCTIONS,
        };
      case 'ping':
        return {};
      case 'tools/list':
        return {
          tools: [...this.tools.values()].map((tool) => ({
            name: tool.name,
            description: tool.description ?? '',
            inputSchema: tool.parameters ?? { type: 'object', properties: {} },
          })),
        };
      case 'tools/call':
        return await this.callTool(params);
      default:
        if (method.startsWith('notifications/')) return undefined;
        throw new RpcError(-32601, `Method not found: ${method}`);
    }
  }

  private negotiateProtocol(params: unknown): string {
    const requested = isObject(params) && typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
    return (SUPPORTED_PROTOCOLS as readonly string[]).includes(requested) ? requested : DEFAULT_PROTOCOL;
  }

  private async callTool(params: unknown): Promise<unknown> {
    if (!isObject(params)) throw new RpcError(-32602, 'tools/call params must be an object');
    if (typeof params.name !== 'string' || !params.name) throw new RpcError(-32602, 'tools/call requires a tool name');
    const args = params.arguments === undefined ? {} : params.arguments;
    if (!isObject(args)) throw new RpcError(-32602, 'tools/call arguments must be an object');
    const tool = this.tools.get(params.name);
    if (!tool) throw new RpcError(-32602, `Unknown tool: ${params.name}`);

    try {
      const output = await Promise.resolve(
        tool.execute(args, { agent: { id: this.sessionId } }),
      );
      const text = typeof output === 'string' ? output : JSON.stringify(output ?? null);
      return {
        content: [{ type: 'text', text }],
        isError: typeof output === 'string' && output.startsWith('ERROR:'),
      };
    } catch (error) {
      return {
        content: [{ type: 'text', text: `ERROR: ${publicErrorMessage(error)}` }],
        isError: true,
      };
    }
  }

  private writeResult(id: string | number | null, result: unknown): void {
    this.write({ jsonrpc: '2.0', id, result });
  }

  private writeError(id: string | number | null, code: number, message: string): void {
    this.write({ jsonrpc: '2.0', id, error: { code, message } });
  }

  private write(message: unknown): void {
    process.stdout.write(`${JSON.stringify(message)}\n`);
  }
}

/**
 * Start the MCP bridge. It resolves after stdin closes, all queued requests
 * have been handled, and the document service has been disposed.
 */
export async function main(argv: string[] = process.argv.slice(2)): Promise<void> {
  const options = parseOptions(argv);
  if (options.help) {
    process.stdout.write(`${helpText()}\n`);
    return;
  }
  if (options.version) {
    process.stdout.write(`${SERVER_NAME} ${packageVersion()}\n`);
    return;
  }

  // stdout belongs to MCP framing. Any console output from libraries or the
  // WASM engines must go to stderr so it cannot corrupt the protocol stream.
  // stdout is reserved for MCP framing; library logs must not reach it.
  redirectConsoleLogs();

  process.stdout.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code === 'EPIPE') process.exit(0);
  });

  const service = createService(options);
  try {
    const tools = captureTools(service);
    if (options.debug) {
      process.stderr.write(
        `[${SERVER_NAME}] starting session=${options.sessionId} tools=${tools.size}\n`,
      );
    }
    const bridge = new McpBridge(service, tools, options.sessionId, packageVersion());
    await bridge.start();
  } finally {
    service.dispose();
  }
}
