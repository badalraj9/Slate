import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { spawnSync } from 'node:child_process';

const root = await mkdtemp(join(tmpdir(), 'planning-bench-'));
const client = new Client({ name: 'planning-bench', version: '1' });
try {
  const count = Number(process.argv[2] ?? 1000);
  if (!Number.isInteger(count) || count < 5 || count > 10000) throw Error('Use 5 to 10000 cards');
  const folder = join(root, 'boards', 'default');
  await mkdir(folder, { recursive: true });
  const nodes = [],
    edges = [];
  const defaults = { humanNotes: '', agentNotes: [], fileAnchors: [], locked: false, status: 'todo' };
  for (let i = 0; i < count; i++) {
    const frame = Math.floor(i / 20),
      x = (frame % 6) * 1500,
      y = Math.floor(frame / 6) * 1100;
    if (i % 20 === 0)
      nodes.push({
        ...defaults,
        id: 'f' + frame,
        title: 'Flow ' + frame,
        type: 'frame',
        width: 1400,
        height: 990,
        position: { x, y },
      });
    nodes.push({
      ...defaults,
      id: 'n' + i,
      type: 'sticky',
      title: 'Customer journey ' + i,
      position: { x: x + 60 + (i % 5) * 260, y: y + 50 + Math.floor((i % 20) / 5) * 220 },
      width: 200,
      height: 160,
      humanNotes: 'Compare the onboarding experience across devices.',
    });
    if (i % 20)
      edges.push({ id: 'e' + i, source: 'n' + (i - 1), target: 'n' + i, label: 'next', locked: false });
  }
  await writeFile(
    join(folder, 'board.json'),
    JSON.stringify({
      schemaVersion: 1,
      revision: 1,
      mode: 'review',
      boardId: 'default',
      name: 'Synthetic',
      focus: ['n3'],
      updatedAt: new Date().toISOString(),
      changes: [],
      graph: { nodes, edges, assets: {} },
    }),
  );
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ['--import', 'tsx', 'src/server/mcp.ts'],
      env: { BOARD_ROOT: root, BOARD_NAME: 'default' },
      cwd: process.cwd(),
    }),
  );
  const samples = [];
  async function measure(name, args = {}) {
    const start = performance.now();
    const result = await client.callTool({ name, arguments: args });
    const ms = Math.round(performance.now() - start);
    if (result.isError) throw Error(result.content[0].text);
    samples.push({ name, text: result.content[0].text, ms });
  }
  await measure('get_board_overview');
  await measure('find_ideas');
  await measure('slate_sync');
  await measure('get_region', { id: 'n3', nearby: 2 });
  await measure('add_agent_note', { author: 'bench', nodeId: 'n3', kind: 'question', text: 'Which option?' });
  await measure('get_changes_since', { revision: 1 });
  await measure('slate_sync', { since: 1 });
  await measure('add_agent_note', { author: 'bench', nodeId: 'n3', kind: 'question', text: 'Which option?', compact:true });
  const encoded = spawnSync(
    'python',
    [
      '-c',
      `import json,sys,tiktoken
enc=tiktoken.get_encoding('o200k_base')
print(json.dumps([len(enc.encode_ordinary(s)) for s in json.load(sys.stdin)]))`,
    ],
    {
      input: JSON.stringify(samples.map((s) => s.text)),
      encoding: 'utf8',
      env: { ...process.env, TIKTOKEN_CACHE_DIR: resolve('node_modules/.cache/tiktoken') },
    },
  );
  const tokens = encoded.status === 0 ? JSON.parse(encoded.stdout) : [];
  console.log(nodes.length, 'nodes', edges.length, 'edges. Response text only, o200k_base.');
  console.table(
    samples.map(({ name, text, ms }, i) => ({
      name,
      bytes: Buffer.byteLength(text),
      ms,
      tokens: tokens[i] ?? 'unavailable',
    })),
  );
} finally {
  await client.close();
  await rm(root, { recursive: true, force: true });
}
