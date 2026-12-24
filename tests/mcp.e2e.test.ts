import {acceptChange,readBoard} from '../src/server/store';
import { mkdtemp, mkdir, writeFile, readFile, readdir, stat, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { boardFile } from '../src/shared/paths';
import { applyUiOp, mutateBoard, revertChange } from '../src/server/store';
import type { BoardEdge, BoardNode, BoardState } from '../src/shared/types';

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const tsxCli = join(repoRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const serverEntry = join(repoRoot, 'src', 'server', 'mcp.ts');
const BOARD = 'default';

const tempRoots: string[] = [];
const clients: Client[] = [];

function envFor(root: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (value !== undefined) env[key] = value;
  env.BOARD_ROOT = root;
  env.BOARD_NAME = BOARD;
  return env;
}

async function seedRoot(mode: 'review' | 'apply' = 'review'): Promise<string> {
  const root = await mkdtemp(join(process.env.TEMP ?? tmpdir(), 'agent-board-e2e-'));
  tempRoots.push(root);
  await mkdir(dirname(boardFile(root, BOARD)), { recursive: true });

  const locked: BoardNode = {
    id: 'locked',
    title: 'Locked',
    type: 'constraint',
    status: 'todo',
    position: { x: 0, y: 0 },
    humanNotes: 'do not touch',
    agentNotes: [],
    fileAnchors: [{ path: 'src/server/mcp.ts' }],
    locked: true,
  };
  const free: BoardNode = {
    ...locked,
    id: 'free',
    title: 'Free',
    type: 'service',
    locked: false,
    fileAnchors: [],
    humanNotes: '',
  };
  const edge: BoardEdge = {
    id: 'edge-1',
    source: 'locked',
    target: 'free',
    label: 'POST /upload',
    protocol: 'HTTPS',
    locked: false,
  };
  const initial: BoardState = {
    schemaVersion: 1,
    boardId: BOARD,
    name: 'E2E',
    revision: 1,
    mode,
    graph: { nodes: [locked, free], edges: [edge], assets: {} },
    changes: [],
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
  await writeFile(boardFile(root, BOARD), JSON.stringify(initial, null, 2));
  return root;
}

async function connect(root: string, lean = false): Promise<Client> {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [tsxCli, serverEntry, ...(lean ? ['--lean'] : [])],
    cwd: repoRoot,
    env: envFor(root),
    stderr: 'pipe',
  });
  const client = new Client({ name: 'agent-board-e2e', version: '0.0.0' });
  await client.connect(transport);
  clients.push(client);
  return client;
}

async function call(client: Client, name: string, args: Record<string, unknown> = {}) {
  const result = (await client.callTool({ name, arguments: args })) as {
    content: Array<{ type: string; text?: string }>;
    isError?: boolean;
  };
  const first = result.content[0];
  if (!first || first.type !== 'text' || typeof first.text !== 'string') {
    throw new Error(`Tool ${name} returned no text content`);
  }
  return { data: JSON.parse(first.text) as any, isError: !!result.isError };
}

afterEach(async () => {
  for (const client of clients.splice(0)) {
    try {
      await client.close();
    } catch {
      /* already closed */
    }
  }
  for (const root of tempRoots.splice(0)) await rm(root, { recursive: true, force: true });
});

describe('agent-board MCP stdio', () => {
  it('returns a focused neighborhood and incremental edits over stdio', async () => {
    const client = await connect(await seedRoot('review'));
    const region = await call(client, 'get_region', { id: 'free' });
    expect(region.data.nodes).toHaveLength(2);
    await call(client, 'add_agent_note', {
      nodeId: 'free',
      text: 'Compare layouts',
      kind: 'question',
      author: 'tester',
    });
    const { data } = await call(client, 'get_changes_since', { revision: 1 });
    expect(data.nodes).toMatchObject([{ id: 'free', agentNotes: 1 }]);
    expect(data.edges).toEqual([]);
    expect(data.nodes[0].annotations[0].text).toBe('Compare layouts');
    expect((await call(client, 'get_changes_since', { revision: 0 })).data.refresh).toBe('find_ideas');
  });

  it('sketches a labeled suggestion inside a frame without returning full snapshots', async () => {
    const client = await connect(await seedRoot('review'));
    const { data } = await call(client, 'sketch_plan', {
      rationale: 'Option A',
      items: [
        { id: 'f', type: 'frame', title: 'Options', x: 500, y: 500 },
        { id: 'idea', type: 'sticky', title: 'Alternate', x: 530, y: 555 },
      ],
      links: [{ source: 'free', target: 'idea', label: 'alternative' }],
    });
    expect(data.revision).toBe(2);
    expect(data.after).toBeUndefined();
    const index = await call(client, 'find_ideas', { query: 'Alternate' });
    expect(index.data.items).toMatchObject([{ id: 'idea', in: 'f' }]);
    const page = await call(client, 'get_changes_since', { revision: 1, limit: 1 });
    expect(page.data.next).toBe(1);
    expect(page.data.nodes).toHaveLength(1);
    const next = await call(client, 'get_changes_since', { revision: 1, offset: 1, limit: 1 });
    expect(next.data.nodes[0].id).not.toBe(page.data.nodes[0].id);
    const region = await call(client, 'get_region', { id: 'f' });
    expect(region.data.nodes).toContainEqual(
      expect.objectContaining({ id: 'idea', frame: 'f', proposal: data.changeId }),
    );
  });

  it('exposes marked reference coordinates and only loads image bytes on request', async () => {
    const root = await seedRoot();
    const client = await connect(root);
    const png =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
    await writeFile(join(root, 'sample.png'), Buffer.from(png, 'base64'));
    await call(client, 'import_asset', {
      sourcePath: 'sample.png',
      rationale: 'Reference for layout',
      position: { x: 0, y: 0 },
    });
    const { state } = await mutateBoard(root, BOARD, 2, (d) => {
      const ref = d.graph.nodes.find((n) => n.assetSlot)!;
      ref.width = 202;
      ref.height = 238;
      applyUiOp(d, {
        type: 'addNode',
        node: {
          id: 'pointer',
          type: 'ink',
          title: 'Arrow',
          status: 'todo',
          position: { x: 47, y: 47 },
          width: 108,
          height: 108,
          points: [
            { x: 4, y: 4 },
            { x: 104, y: 104 },
          ],
          markKind: 'arrow',
          humanNotes: '',
          agentNotes: [],
          fileAnchors: [],
          locked: false,
        },
      });
      applyUiOp(d, { type: 'focus', ids: ['pointer'] });
    });
    const nodeId = state.graph.nodes.find((n) => n.assetSlot)!.id;
    const index = await call(client, 'find_ideas');
    expect(index.data.focused[0]).toMatchObject({ id: 'pointer', markedImage: nodeId });
    const region = await call(client, 'get_region', { id: nodeId });
    const arrow = region.data.nodes.find((v: BoardNode) => v.id === 'pointer');
    expect(arrow.mark).toMatchObject({
      imageId: nodeId,
      tipPercent: [75, 75],
      percentLTRB: [25, 25, 75, 75],
    });
    expect(arrow.points).toBeUndefined();
    expect(JSON.stringify(region.data)).not.toContain(png);
    const bytes = await client.callTool({ name: 'inspect_reference', arguments: { nodeId } });
    expect(bytes.content).toMatchObject([{ type: 'image', mimeType: 'image/png', data: png }]);
  });

  it('returns compact topology with mode and revision', async () => {
    const root = await seedRoot('review');
    const client = await connect(root);
    const { data } = await call(client, 'get_board_overview');

    expect(data.mode).toBe('review');
    expect(data.revision).toBe(1);
    expect(data.nodes).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: 'locked', locked: true, status: 'todo' })]),
    );
    expect(data.edges[0]).toMatchObject({ source: 'locked', target: 'free', label: 'POST /upload' });
    expect(data.nodes[0]).not.toHaveProperty('humanNotes');
    expect(data.nodes[0]).not.toHaveProperty('agentNotes');
  });

  it('appends agent notes to a locked node but rejects its status change', async () => {
    const root = await seedRoot('review');
    const client = await connect(root);

    const added = await call(client, 'add_agent_note', {
      nodeId: 'locked',
      author: 'e2e',
      text: 'constraint conflict',
      kind: 'warning',
    });
    expect(added.isError).toBe(false);
    expect(added.data.agentNotes).toHaveLength(1);

    const detail = await call(client, 'get_node_details', { nodeId: 'locked' });
    expect(detail.data.node.agentNotes[0]).toMatchObject({ kind: 'warning', text: 'constraint conflict' });

    const rejected = await call(client, 'add_agent_note', {
      nodeId: 'locked',
      author: 'e2e',
      text: 'trying to flip status',
      status: 'done',
    });
    expect(rejected.isError).toBe(true);
    expect(rejected.data).toMatchObject({ error: 'locked_entity' });

    const after = await call(client, 'get_node_details', { nodeId: 'locked' });
    expect(after.data.node.agentNotes).toHaveLength(1);
    expect(after.data.node.status).toBe('todo');
  });

  it('creates a ghost proposal in review mode without touching live entities', async () => {
    const root = await seedRoot('review');
    const client = await connect(root);

    const proposed = await call(client, 'propose_change', {
      author: 'e2e',
      rationale: 'add the missing handoff step',
      patch: {
        upsertNodes: [
          {
            id: 'ghost-handoff',
            title: 'Handoff',
            type: 'note',
            status: 'todo',
            position: { x: 400, y: 200 },
            humanNotes: '',
            agentNotes: [],
            fileAnchors: [],
            locked: false,
          },
        ],
      },
    });
    expect(proposed.data).toMatchObject({ status: 'pending', kind: 'ghost', applied: false });

    const ghost = await call(client, 'get_node_details', { nodeId: 'ghost-handoff' });
    expect(ghost.data.node.ghost).toBe(true);
    expect(ghost.data.node.pendingChangeId).toBe(proposed.data.changeId);

    const persisted = JSON.parse(await readFile(boardFile(root, BOARD), 'utf8')) as BoardState;
    expect(persisted.graph.nodes.find((n) => n.id === 'locked')).toMatchObject({
      title: 'Locked',
      status: 'todo',
    });
    expect(persisted.graph.nodes.find((n) => n.id === 'free')).toMatchObject({ title: 'Free' });
    expect(persisted.revision).toBe(2);
  });

  it('applies a grouped change in apply mode and reverts it via scoped snapshot', async () => {
    const root = await seedRoot('apply');
    const client = await connect(root);

    const applied = await call(client, 'propose_change', {
      author: 'e2e',
      rationale: 'correct the verb',
      patch: {
        upsertEdges: [
          { id: 'edge-1', source: 'locked', target: 'free', label: 'PATCH /upload', locked: false },
        ],
      },
    });
    expect(applied.data).toMatchObject({ status: 'pending', applied: true });
    expect(applied.data.affectedEdges).toContain('edge-1');

    const overview = await call(client, 'get_board_overview');
    expect(overview.data.edges[0]).toMatchObject({
      label: 'PATCH /upload',
      pendingChangeId: applied.data.changeId,
    });

    const pending = await call(client, 'list_changes', { status: 'pending' });
    expect(pending.data.changes).toHaveLength(1);
    expect(pending.data.changes[0].changeId).toBe(applied.data.changeId);

    await revertChange(root, BOARD, applied.data.changeId, 'e2e revert');

    const reverted = await call(client, 'get_board_overview');
    expect(reverted.data.edges[0].label).toBe('POST /upload');
    const changes = await call(client, 'list_changes', { status: 'reverted' });
    expect(changes.data.changes[0].rejectionReason).toBe('e2e revert');
  });

  it('imports a real SVG into .agent-board/assets and exposes it on the board', async () => {
    const root = await seedRoot('apply');
    const client = await connect(root);
    const source = join(root, 'art.svg');
    await writeFile(
      source,
      '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64"/></svg>',
    );

    const imported = await call(client, 'import_asset', {
      sourcePath: 'art.svg',
      rationale: 'new artwork',
      author: 'e2e',
      title: 'Test art',
      width: 64,
      height: 64,
    });
    expect(imported.data.status).toBe('pending');

    const persisted = JSON.parse(await readFile(boardFile(root, BOARD), 'utf8')) as BoardState;
    const assetNode = persisted.graph.nodes.find((n) => n.type === 'asset');
    expect(assetNode).toMatchObject({ title: 'Test art' });
    expect(assetNode!.assetSlot).toMatch(/^asset-art-/);

    const meta = persisted.graph.assets[assetNode!.assetSlot!]!;
    await expect(stat(join(root, meta.path))).resolves.toBeDefined();
    expect(await readFile(join(root, meta.path), 'utf8')).toContain('<svg');

    const assetFiles = await readdir(join(root, 'assets'));
    expect(assetFiles).toContain(assetNode!.assetSlot);

    const overview = await call(client, 'get_board_overview');
    expect(overview.data.nodes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: assetNode!.id, assetSlot: assetNode!.assetSlot }),
      ]),
    );
  });

  it('keeps stdout to clean JSON-RPC frames', async () => {
    const root = await seedRoot('review');
    const stdout = await new Promise<string>((resolveOutput, rejectOutput) => {
      const child = spawn(process.execPath, [tsxCli, serverEntry], {
        cwd: repoRoot,
        env: envFor(root),
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      let output = '';
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk: string) => {
        output += chunk;
      });
      child.on('error', rejectOutput);
      const timer = setTimeout(() => {
        child.kill();
        resolveOutput(output);
      }, 1500);
      child.on('exit', () => {
        clearTimeout(timer);
        resolveOutput(output);
      });
      child.stdin.write(
        `${JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2024-11-05',
            capabilities: {},
            clientInfo: { name: 'framing-probe', version: '0' },
          },
        })}\n`,
      );
    });

    const frames = stdout.split('\n').filter((line) => line.trim().length > 0);
    expect(frames.length).toBeGreaterThan(0);
    for (const frame of frames) {
      expect(JSON.parse(frame)).toMatchObject({ jsonrpc: '2.0' });
    }
  });
});
it('delivers anchored instructions through the brief and filters completed items', async () => {
  const root = await seedRoot();
  const client = await connect(root);
  const {state} = await mutateBoard(root, BOARD, undefined, draft => {
    applyUiOp(draft,{type:'setIntent',nodeId:'free',intent:'explore'});
    applyUiOp(draft,{type:'updateHumanNotes',nodeId:'free',text:'Try two layouts'});
  });
  const {data} = await call(client,'get_brief',{ids:['free']});
  expect(data.items).toMatchObject([{id:'free',intent:'explore',instruction:'Try two layouts'}]);
  expect((await call(client,'get_brief',{since:state.revision})).data.items).toEqual([]);
  await mutateBoard(root, BOARD, state.revision, draft => {
    applyUiOp(draft,{type:'setStatus',nodeId:'free',status:'done'});
  });
  expect((await call(client,'get_brief')).data.items).toEqual([]);
  expect((await call(client,'get_brief',{includeDone:true})).data.items).toHaveLength(1);
});

it('waits for a human reply without echoing the agent or unrelated movement', async () => {
  const root = await seedRoot();
  const client = await connect(root, true);
  const tools = (await client.listTools()).tools.map(t=>t.name);
  expect(tools).toContain('slate_sync');
  expect(tools).not.toContain('propose_change');
  expect((await call(client,'slate_sync')).data.items).toEqual([]);
  const reply = await call(client,'add_agent_note',{
    nodeId:'free',kind:'question',text:'Keep the logo?',compact:true,
  });
  expect(reply.data).toEqual({revision:2});
  await mutateBoard(root,BOARD,2,d=>applyUiOp(d,{type:'layout',positions:{free:{x:5,y:4}}}));
  expect((await call(client,'slate_sync',{since:1})).data).toEqual({revision:3});
  const waiting = call(client,'slate_sync',{since:3,wait:4});
  await new Promise(resolve=>setTimeout(resolve,200));
  const op = {type:'message' as const,nodeId:'free',text:'Yes, same size.',id:'4ea6548c-a928-46ca-8aa9-08c37ad31134'};
  await mutateBoard(root,BOARD,3,d=>applyUiOp(d,op));
  const result = (await waiting).data;
  expect(result).toMatchObject({revision:4,items:[{id:'free',messages:[op.text],question:'Keep the logo?'}]});
  expect(JSON.stringify(result).length).toBeLessThan(220);
  await mutateBoard(root,BOARD,4,d=>applyUiOp(d,op));
  expect((await call(client,'slate_sync',{since:4})).data).toEqual({revision:5});
  expect((await call(client,'slate_sync',{since:5,wait:1})).data).toEqual({revision:5});
  await mutateBoard(root,BOARD,5,d=>applyUiOp(d,{type:'focus',ids:['locked']}));
  expect((await call(client,'slate_sync',{since:5})).data.focus).toEqual(['locked']);
},15000);
it('places a set of relative callouts atomically using lean MCP', async () => {
  const root = await seedRoot();
  const client = await connect(root,true);
  const args = {rationale:'Review',marks:[{x:10,y:50,text:'Keep logo'},{x:10,y:70,text:'Shorten menu'}]};
  expect((await call(client,'sketch_plan',args)).isError).toBe(true);
  const result = await call(client,'sketch_plan',{...args,target:'free'});
  expect(result.data.revision).toBe(2);
  const saved:BoardState = JSON.parse(await readFile(boardFile(root,BOARD),'utf8'));
  const added = saved.graph.nodes.filter(n=>n.pendingChangeId===result.data.changeId);
  expect(added.map(n=>n.title)).toEqual(['1','1  Keep logo','2','2  Shorten menu']);
  expect(added[0].position).toEqual({x:-4,y:35});
  expect(Math.abs(added[1].position.y-added[3].position.y)).toBeGreaterThan(added[1].height!);
  await revertChange(root,BOARD,result.data.changeId);
  expect(JSON.parse(await readFile(boardFile(root,BOARD),'utf8')).graph.nodes).toHaveLength(2);
},12000);

it('builds a nested checkout diagram beside an existing item in one reversible proposal', async () => {
  const root = await seedRoot();
  const client = await connect(root,true);
  const load = async ():Promise<BoardState> => JSON.parse(await readFile(boardFile(root,BOARD),'utf8'));
  const before = await load();
  const plan = [
    'layout right free',
    'col Checkout',
    'row Payment',
    'graph a:Start|b:Card|c:Cash|d:Receipt',
    'path a b d',
    'link a c Pay later',
    'link c d Confirm',
    'end',
    'sticky e:Verify tax|f:Check address',
    'end',
    'link @free a Entry',
  ].join('\n');
  const propose = (plan:string) => call(client,'sketch_plan',{rationale:'Review checkout',plan});
  expect((await propose(plan+'\nlink missing a Bad')).isError).toBe(true);
  expect(await load()).toEqual(before);
  const {data,isError} = await propose(plan);
  expect(isError).toBe(false);
  const after = await load();
  expect(after.revision).toEqual(before.revision+1);
  expect(after.graph.nodes.slice(0,2)).toEqual(before.graph.nodes);
  const added = after.graph.nodes.slice(2);
  expect(added).toHaveLength(8);
  expect(added.every(n=>n.ghost && n.pendingChangeId===data.changeId)).toBe(true);
  const byTitle = (title:string)=>added.find(n=>n.title===title)!;
  const { membership,moveWithContents } = await import('../src/shared/layout');
  const parents = membership(after.graph.nodes);
  const outer = byTitle('Checkout'), inner = byTitle('Payment');
  expect(parents.get(inner.id)).toBe(outer.id);
  expect(parents.get(byTitle('Card').id)).toBe(inner.id);
  expect(parents.get(byTitle('Verify tax').id)).toBe(outer.id);
  const moved = moveWithContents(after.graph.nodes,new Map([[outer.id,{x:100,y:200}]]));
  expect(Object.keys(moved)).toHaveLength(8);
  expect(byTitle('Card').position.x).toBe(byTitle('Cash').position.x);
  expect(byTitle('Card').position.y).not.toBe(byTitle('Cash').position.y);
  expect(byTitle('Receipt').position.x).toBeGreaterThan(byTitle('Cash').position.x);
  expect(after.graph.edges.filter(e=>e.target===byTitle('Receipt').id)).toHaveLength(2);
  expect(after.graph.edges.some(e=>e.source==='free' && e.target===byTitle('Start').id)).toBe(true);
  await revertChange(root,BOARD,data.changeId);
  expect((await load()).graph).toEqual(before.graph);
},12000);
it('highlights without a revision, reuses an assembly, and accepts symbol commands', async()=>{
  const root=await seedRoot();
  const client=await connect(root,true);
  const file=boardFile(root,BOARD);
  const get=async():Promise<BoardState>=>JSON.parse(await readFile(file,'utf8'));
  const result=await call(client,'slate_sync',{point:'free'});
  expect(result.data).toEqual({point:'free'});
  expect(JSON.parse(await readFile(file+'.pointer','utf8')).id).toBe('free');
  expect((await get()).revision).toBe(1);
  await mutateBoard(root,BOARD,1,draft=>{
    const card=draft.graph.nodes[1];
    draft.graph.nodes.push({...card,type:'frame',id:'master',assembly:true,position:{x:500,y:0},width:600,height:400});
    draft.graph.nodes.push({...card,type:'rectangle',shape:'database',id:'db',position:{x:570,y:90}});
  });
  const copy=await call(client,'sketch_plan',{reuse:'master',rationale:'Second option'});
  expect(copy.data.revision).toBe(3);
  const nodes=(await get()).graph.nodes.filter(n=>n.pendingChangeId===copy.data.changeId);
  expect(nodes).toHaveLength(2);
  expect(nodes[1].shape).toBe('database');
  const design=await call(client,'sketch_plan',{plan:'layout\nrow\nserver a:API\nqueue b:Jobs\nend\nlink a b Push',rationale:'Queue',outline:true});
  expect(design.data.revision).toBe(4);
  expect((await get()).graph.nodes.slice(-2).every(n=>n.outline)).toBe(true);
  expect((await get()).graph.nodes.slice(-2).map(n=>n.shape)).toEqual(['server','queue']);
},12000);

it('links persisted names across transactions and rejects duplicate names atomically',async()=>{
  const root=await seedRoot(),client=await connect(root,true);
  const plan={namespace:'pay',rationale:'Order',plan:'layout\nbox a:Order|b:Pay\npaint #ffaacc b\nlink a b Total',color:'#abcdef'};
  const first=await call(client,'sketch_plan',plan);
  expect(first.data).toMatchObject({nodes:2,edges:1,namespace:'pay'});
  expect((await call(client,'sketch_plan',plan)).isError).toBe(true);
  const next=await call(client,'sketch_plan',{namespace:'send',rationale:'Handoff',plan:'layout below @pay.b\nbox c:Ship\nlink @pay.b c Paid'});
  expect(next.data.revision).toBe(3);
  const board=JSON.parse(await readFile(boardFile(root,BOARD),'utf8')) as BoardState;
  const [a,b,c]=board.graph.nodes.slice(-3);
  expect([a.alias,b.alias,c.alias]).toEqual(['pay.a','pay.b','send.c']);
  expect([a.color,b.color]).toEqual(['#abcdef','#ffaacc']);
  expect(board.graph.edges.at(-1)).toMatchObject({source:b.id,target:c.id});
  const report=await call(client,'validate_board',{limit:0});
  expect(report.data).toMatchObject({revision:3,nodes:5,edges:3,broken:0});
  expect(report.data.serverMs).toBeGreaterThanOrEqual(0);
},15000);

it('previews, stages and approves one lean edit in Apply mode',async()=>{
  const root=await seedRoot('apply'), client=await connect(root,true);
  const args={revision:1,rationale:'Revise',plan:'rename free Revised\nmove free 100 30\nroute edge-1 auto'};
  expect((await call(client,'edit_plan',{...args,dryRun:true})).isError).toBe(false);
  expect((await call(client,'edit_plan',{...args,plan:'remove locked'})).isError).toBe(true);
  const result=await call(client,'edit_plan',args);
  expect(result.data.proposal).toBeTruthy();
  expect((await readBoard(root,BOARD)).graph.nodes.find(n=>n.id==='free')?.title).toBe('Free');
  const approved=await acceptChange(root,BOARD,result.data.proposal);
  expect(approved.state.graph.nodes.find(n=>n.id==='free')).toMatchObject({title:'Revised',position:{x:100,y:30}});
  expect(approved.state.graph.edges[0].route).toBe('auto');
},15000);

it('keeps lean board targets independent across agents',async()=>{
  const root=await seedRoot(), a=await connect(root,true), b=await connect(root,true);
  expect((await call(a,'create_board',{id:'flow'})).data.board).toBe('flow');
  expect((await call(a,'create_board',{id:'flow'})).isError).toBe(true);
  expect((await call(a,'board_context')).data.total).toBe(0);
  expect((await call(b,'board_context')).data.total).toBe(2);
  expect((await call(a,'board_context',{id:'default'})).data.active).toBe('flow');
  expect((await a.callTool({name:'open_board',arguments:{id:'../escape'}})).isError).toBe(true);
  expect((await call(a,'open_board',{id:'missing'})).isError).toBe(true);
  expect((await call(b,'list_boards')).data.boards).toHaveLength(2);
  expect((await call(a,'open_board',{id:'default'})).data.board).toBe('default');
},30000);
