import { Client } from 'file:///D:/PROJECTS/board/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js';
import { StdioClientTransport } from 'file:///D:/PROJECTS/board/node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

// Usage: node slate-run.mjs <agentName> <boardSlug> <commandsJsonPath> [--lean]
const [agentName, boardSlug, cmdPath, modeFlag] = process.argv.slice(2);
if (!agentName || !boardSlug || !cmdPath) {
  console.error('Usage: node slate-run.mjs <agentName> <boardSlug> <commands.json> [--lean]');
  process.exit(1);
}
const lean = modeFlag === '--lean';
const REPO = 'D:\\PROJECTS\\board';
const TSX = join(REPO, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const ENTRY = join(REPO, 'src', 'server', 'mcp.ts');
const SCRATCH = 'D:\\PROJECTS\\board\\.strata-bench';

const commands = JSON.parse(readFileSync(cmdPath, 'utf8'));
const byteLen = (s) => Buffer.byteLength(s, 'utf8');
const estTok = (s) => Math.ceil(byteLen(s) / 4);

const t0 = performance.now();
const transport = new StdioClientTransport({
  command: process.execPath,
  args: lean ? [TSX, ENTRY, '--lean'] : [TSX, ENTRY],
  cwd: REPO,
  env: {
    ...process.env,
    BOARD_ROOT: join(REPO, '.agent-board'),
    BOARD_AGENT: agentName,
  },
});
const client = new Client({ name: agentName, version: '1.0.0' });
await client.connect(transport);
const handshakeMs = Number((performance.now() - t0).toFixed(1));

const tList = performance.now();
const toolsRes = await client.listTools();
const listToolsMs = Number((performance.now() - tList).toFixed(1));
const schemaStr = JSON.stringify(toolsRes.tools);

const tPostStart = performance.now();
const calls = [];

// Always switch to the worker's dedicated board first unless first cmd is open_board/create_board
const firstTool = commands[0]?.[0];
const queue = firstTool === 'open_board' || firstTool === 'create_board'
  ? commands
  : [['open_board', { id: boardSlug }], ...commands];

for (const [tool, args = {}] of queue) {
  const reqStr = JSON.stringify({ name: tool, arguments: args });
  const ts = performance.now();
  const reply = await client.callTool({ name: tool, arguments: args });
  const wallMs = Number((performance.now() - ts).toFixed(1));
  const resText = (reply.content ?? [])
    .map((p) => (p.type === 'text' ? p.text : `[${p.type}:${p.data?.length ?? 0}]`))
    .join('\n');
  let parsed;
  try { parsed = JSON.parse(resText); } catch { parsed = undefined; }
  calls.push({
    tool,
    wallMs,
    serverMs: parsed?.serverMs ?? null,
    isError: !!reply.isError,
    autoFixed: parsed?.autoFixed ?? 0,
    reqBytes: byteLen(reqStr),
    resBytes: byteLen(resText),
    reqEstTok: estTok(reqStr),
    resEstTok: estTok(resText),
    outputPreview: resText.slice(0, 260),
  });
  console.log(`[${tool}] ${wallMs}ms${reply.isError ? ' ERROR' : ''}${parsed?.autoFixed ? ` autoFixed=${parsed.autoFixed}` : ''}: ${resText.slice(0, 240)}`);
}

const totalPostMs = Number((performance.now() - tPostStart).toFixed(1));
await client.close();

// Append run record to telemetry file for this agent
const outFile = join(SCRATCH, `telemetry-${agentName}.json`);
const prev = existsSync(outFile) ? JSON.parse(readFileSync(outFile, 'utf8')) : { agent: agentName, board: boardSlug, runs: [] };
prev.runs.push({
  at: new Date().toISOString(),
  mode: lean ? 'lean' : 'full',
  toolCount: toolsRes.tools.length,
  handshakeMs,
  listToolsMs,
  schemaBytes: byteLen(schemaStr),
  schemaEstTok: estTok(schemaStr),
  callCount: calls.length,
  totalWallMs: totalPostMs,
  reqBytes: calls.reduce((s, c) => s + c.reqBytes, 0),
  resBytes: calls.reduce((s, c) => s + c.resBytes, 0),
  reqEstTok: calls.reduce((s, c) => s + c.reqEstTok, 0),
  resEstTok: calls.reduce((s, c) => s + c.resEstTok, 0),
  autoFixed: calls.reduce((s, c) => s + c.autoFixed, 0),
  errorCount: calls.filter((c) => c.isError).length,
  calls,
});
writeFileSync(outFile, JSON.stringify(prev, null, 2), 'utf8');
console.log(`TELEMETRY_SAVED ${outFile} (handshake=${handshakeMs}ms, calls=${calls.length}, postMs=${totalPostMs}ms)`);
