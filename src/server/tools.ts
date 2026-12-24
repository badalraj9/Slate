import {refine} from '../shared/fit';
import {catalog,existing,createBoard} from './catalog';
import {slug} from './projects';
import {projectRoot} from './projects';
import {editPlan} from './editPlan';
import {computeScope,assertPatchAllowed} from './store';
import {validateBoard} from '../shared/validate';
import { shapes,routes } from '../shared/shapes';
import { duplicate } from '../shared/creative';
import { boardFile } from '../shared/paths';
import { writeFile,rename,mkdir,unlink } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve,dirname } from 'node:path';
import { markBounds } from '../shared/marks';
import { compileBrief } from '../shared/brief';
import { listen } from './inbox';
import { membership } from '../shared/layout';
import { delta, describe, size } from '../shared/spatial';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { parsePlan } from './plan';
import { layoutPlan } from './layoutPlan';
import { callouts } from './callouts';
import { z } from 'zod';
import { patchSchema, pointSchema, statusSchema, noteKindSchema, changeStatusSchema } from '../shared/schema';
import {
  getRoot,
  getBoardName,
  readBoard,
  addAgentNote,
  createChange,
  proposeAssetReplacement,
  importAsset,
  getPathContext,
  BoardError,
} from './store';

const lean = process.argv.includes('--lean');
const project=process.env.BOARD_PROJECT??'default';
const root=projectRoot(getRoot(),project);
let activeBoard = getBoardName();
const agentName=()=>process.env.BOARD_AGENT?.trim().slice(0,48)||server.server.getClientVersion()?.name.trim().slice(0,48)||'agent';
const presenceID=randomUUID();
let lastPresence='';
let lastSignal=0;
async function touchBoard(id:string){
  const dir=dirname(boardFile(root,id));
  const next=resolve(dir,'.active-'+presenceID);
  if(next===lastPresence&&Date.now()-lastSignal<5000)return;
  lastSignal=Date.now();
  if(lastPresence&&next!==lastPresence)await unlink(lastPresence).catch(()=>{});
  const firstVisit=lastPresence!==next;
  lastPresence=next;
  await mkdir(dir,{recursive:true});
  const name=agentName();
  await writeFile(next,JSON.stringify({name,until:Date.now()+45000}));
  if(firstVisit&&name!=='agent'){
    const key=createHash('sha256').update(name).digest('hex').slice(0,24);
    await writeFile(resolve(dir,'.participant-'+key),JSON.stringify({name}));
  }
}
export const server = new McpServer({ name: 'agent-board', version: '0.1.0' });

function text(data: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(data) }] };
}

async function handle(fn: (board:string) => Promise<unknown> | unknown) {
  try {
    const start=activeBoard;
    const data=await fn(start);
    await touchBoard(activeBoard).catch(()=>{});
    return text(data);
  } catch (error) {
    const payload =
      error instanceof BoardError
        ? { error: error.code, message: error.message }
        : { error: 'internal_error', message: error instanceof Error ? error.message : String(error) };
    return { content: [{ type: 'text' as const, text: JSON.stringify(payload) }], isError: true };
  }
}

server.registerTool('list_boards',{description:'List accessible boards in this project. Selection is local to this MCP connection.',inputSchema:{}},
  async()=>handle(async board=>({project,board,boards:(await catalog(root)).filter(b=>!b.archived).map(b=>[b.id,b.name,b.count,b.revision])})));
server.registerTool('open_board',{description:'Switch this connection only to a board ID in this project.',inputSchema:{id:slug}},
  async({id})=>handle(async()=>{
    const b=await existing(root,id);
    if(b.archived)throw Error('Archived board');
    activeBoard=id;
    return {project,board:id,revision:b.revision,mode:b.mode};
  }));
server.registerTool('create_board',{description:'Create a blank review board and switch this connection to it. Lowercase ID.',inputSchema:{id:slug}},
  async({id})=>handle(async()=>{
    await createBoard(root,id);activeBoard=id;return {project,board:id,revision:1,mode:'review'};
  }));
server.registerTool('board_context',{description:'Read compact board or linked board summary without switching. Optional frame ID limits results to its direct children.',inputSchema:{id:slug.optional(),frame:z.string().optional(),offset:z.number().int().nonnegative().optional()}},
  async({id,frame,offset=0})=>handle(async board=>{
    const b=id?await existing(root,id):await readBoard(root,board);
    if(b.archived)throw Error('Archived board');
    const parents=membership(b.graph.nodes);
    const list=b.graph.nodes.filter(n=>parents.get(n.id)===frame);
    return {project,active:board,board:b.boardId,revision:b.revision,mode:b.mode,version:b.versions?.length??0,
      pending:b.changes.filter(c=>c.status==='pending').length,focus:b.focus,total:b.graph.nodes.length,
      items:list.slice(offset,offset+16).map(n=>[n.id,n.title.slice(0,68),n.linkedBoard??n.type]),next:list.length>offset+16?offset+16:undefined};
  }));
server.registerTool('edit_plan',{
  description:'Stage one review-only edit, even in Apply mode. Get revision via validate_board. One command per line, node ID or @namespace.name. move ID dx dy (includes contents), resize ID w h, rename ID text, paint ID #rrggbb, fill ID on|off, board ID board-slug, remove ID [cascade], connect from to [label], unlink edgeID, rewire edgeID from to, label edgeID text, route edgeID auto|curve|straight|elbow. dryRun for validation only.',
  inputSchema:{revision:z.number().int(),plan:z.string().trim().min(1).max(16000),rationale:z.string().trim().min(1),dryRun:z.boolean().optional()}
},async({revision,plan,rationale,dryRun})=>handle(async(board)=>{
  const state=await readBoard(root,board);
  if(revision!==state.revision)throw Error('Stale revision. Refresh first.');
  const patch=editPlan(state.graph,plan);
  for(const id of new Set(patch.upsertNodes?.map(n=>n.linkedBoard)))if(id&&(await existing(root,id)).archived)throw Error('Archived board');
  assertPatchAllowed(state.graph,patch);
  const {after,nodeIds,edgeIds}=computeScope(state.graph,patch);
  if(!nodeIds.length&&!edgeIds.length)throw Error('No changes');
  if(state.changes.some(c=>c.status==='pending'&&(c.affectedNodes.some(id=>nodeIds.includes(id))||c.affectedEdges.some(id=>edgeIds.includes(id)))))throw Error('Resolve overlapping proposals first');
  const report=validateBoard({...state,graph:after},0);
  const result=dryRun?undefined:await createChange(root,board,{author:agentName(),rationale,kind:'apply',mode:'review',explicitKind:'ghost',stageEdit:true,expectedRevision:revision,patch});
  return {project,board,revision:result?.state.revision??revision,proposal:result?.result.changeId,affected:[nodeIds.length,edgeIds.length],preview:report};
}));
server.registerTool(
  'validate_board',
  {
    description:'Check graph integrity, sibling overlaps, frame bounds, isolated cards and estimated routing issues in one call. No pixels. Limit examples per issue.',
    inputSchema:{limit:z.number().int().min(0).max(10).optional()},
  },
  async ({limit})=>handle(async(board)=>{
    const start=performance.now();
    const state=await readBoard(root,board);
    const report={project,board,mode:state.mode,versions:state.versions?.length??0,...validateBoard(state,limit??2)};
    return {...report,serverMs:Math.round(performance.now()-start)};
  }),
);

server.registerTool(
  'slate_sync',
  {
    description: 'Start here for board conversation. Returns focus, open intents and unanswered messages. Pass since=last sync revision for human updates only, wait=seconds for one live turn. Page with same since and offset=next. For more:true read get_node_details. Reply via add_agent_note compact:true.',
    inputSchema: {
      point:z.string().min(1).optional().describe('Highlight a node for 6 seconds without editing'),
      since: z.number().int().nonnegative().optional(),
      wait: z.number().int().min(0).max(45).optional(),
      offset: z.number().int().nonnegative().optional(),
    },
  },
  async ({since, wait, offset, point}, extra) =>
    handle(async (board)=> {
      if(point){
        const state=await readBoard(root,board);
        if(!state.graph.nodes.some(n=>n.id===point))throw Error('Unknown item');
        const path=boardFile(root,board)+'.pointer';
        const tmp=path+'.'+randomUUID();
        await writeFile(tmp,JSON.stringify({id:point,expires:Date.now()+6000}));
        await rename(tmp,path);
        return {point};
      }
      const update=await listen(root, board, since, wait ?? 0, offset ?? 0, extra.signal);
      return since===undefined?{project,board,...update}:update;
    }),
);

if (!lean) server.registerTool(
  'get_brief',
  {
    description: 'Read open visual instructions with image-relative regions and latest replies. Pass image or mark ids to narrow scope. Since filters current items, use get_changes_since for removals. Reply with add_agent_note.',
    inputSchema: {
      ids: z.array(z.string()).max(100).optional(),
      since: z.number().int().nonnegative().optional(),
      includeDone: z.boolean().optional(),
      offset: z.number().int().nonnegative().optional(),
      limit: z.number().int().min(1).max(50).optional(),
    },
  },
  async options => handle(async (board)=> compileBrief(await readBoard(root, board), options)),
);

if (!lean) server.registerTool(
  'get_board_overview',
  {
    description:
      'Full topology including file anchors and labeled edges. Use find_ideas first on large boards.',
    inputSchema: {},
  },
  async () =>
    handle(async (board)=> {
      const state = await readBoard(root, board);
      const parents = membership(state.graph.nodes);
      return {
        boardId: state.boardId,
        revision: state.revision,
        mode: state.mode,
        nodes: state.graph.nodes.map((node) => ({
          id: node.id,
          title: node.title,
          type: node.type,
          status: node.status,
          position: node.position,
          fileAnchors: node.fileAnchors,
          locked: node.locked,
          assetSlot: node.assetSlot,
          frame: parents.get(node.id),
          color: node.color,
          width: node.width,
          height: node.height,
          ghost: !!node.ghost,
          pendingChangeId: node.pendingChangeId,
        })),
        edges: state.graph.edges.map((edge) => ({
          id: edge.id,
          source: edge.source,
          target: edge.target,
          label: edge.label,
          protocol: edge.protocol,
          locked: edge.locked,
          ghost: !!edge.ghost,
          pendingChangeId: edge.pendingChangeId,
        })),
        pendingChanges: state.changes
          .filter((change) => change.status === 'pending')
          .map((change) => ({
            changeId: change.changeId,
            kind: change.kind,
            author: change.author,
            rationale: change.rationale,
          })),
      };
    }),
);

server.registerTool(
  'get_node_details',
  {
    description:
      'Full details for one node: human notes, agent notes, file anchors, asset metadata, connected edges, pending change.',
    inputSchema: { nodeId: z.string().describe('Node id from get_board_overview') },
  },
  async ({ nodeId }) =>
    handle(async (board)=> {
      const state = await readBoard(root, board);
      const node = state.graph.nodes.find((n) => n.id === nodeId);
      if (!node) return { error: `Unknown node ${nodeId}` };
      const pending = state.changes.find((c) => c.changeId === node.pendingChangeId);
      return {
        node,
        connectedEdges: state.graph.edges.filter((e) => e.source === nodeId || e.target === nodeId),
        asset: node.assetSlot ? state.graph.assets[node.assetSlot] : undefined,
        pendingChange: pending
          ? {
              changeId: pending.changeId,
              kind: pending.kind,
              status: pending.status,
              rationale: pending.rationale,
              rejectionReason: pending.rejectionReason,
            }
          : undefined,
        revision: state.revision,
      };
    }),
);

if (!lean) server.registerTool(
  'get_path_context',
  {
    description: 'Directed shortest path between two node ids, including the labelled edges along the way.',
    inputSchema: { from: z.string(), to: z.string() },
  },
  async ({ from, to }) => handle((board)=> getPathContext(root, board, from, to)),
);

server.registerTool(
  'add_agent_note',
  {
    description:
      'Append a finding/question/warning to a node. Allowed on locked nodes. Status changes are rejected on locked nodes.',
    inputSchema: {
      nodeId: z.string(),
      text: z.string(),
      kind: noteKindSchema.optional(),
      status: statusSchema.optional(),
      compact: z.boolean().optional(),
      author: z.string().optional(),
    },
  },
  async ({ compact, author, ...note }) =>
    handle(async (board)=> {
      const {state, result} = await addAgentNote(root, board, {...note, author: author ?? agentName()});
      return compact ? {revision: state.revision} : result;
    }),
);

if (!lean) server.registerTool(
  'propose_change',
  {
    description:
      'In review mode this always creates a dashed ghost proposal (new nodes/edges only). In apply mode it applies a grouped changeId with snapshot rollback and a pending badge. Locked entities cannot be changed.',
    inputSchema: {
      rationale: z.string().describe('Why this change is needed'),
      patch: patchSchema,
      kind: z.enum(['ghost', 'apply']).optional(),
      author: z.string().optional(),
    },
  },
  async ({ rationale, patch, kind, author }) =>
    handle(async (board)=> {
      const mode = (await readBoard(root, board)).mode;
      return (
        await createChange(root, board, {
          author: author ?? agentName(),
          rationale,
          patch,
          kind: kind ?? 'apply',
          mode,
          explicitKind: kind,
        })
      ).result;
    }),
);

if (!lean) server.registerTool(
  'propose_asset_replacement',
  {
    description:
      'Replace an asset by slot id. Pass a local sourcePath inside the project root; Node validates, hashes with sha256, and copies bytes into assets/ with a snapshot in .history/.',
    inputSchema: {
      slot: z.string(),
      sourcePath: z
        .string()
        .describe('Local path to the replacement file, relative to project root or absolute inside it'),
      rationale: z.string(),
      mime: z.string().optional(),
      width: z.number().optional(),
      height: z.number().optional(),
      kind: z.enum(['ghost', 'apply']).optional(),
      author: z.string().optional(),
    },
  },
  async ({ slot, sourcePath, rationale, mime, width, height, kind, author }) =>
    handle(
      async (board)=>
        (
          await proposeAssetReplacement(root, board, {
            slot,
            sourcePath,
            rationale,
            mime,
            width,
            height,
            author: author ?? agentName(),
            explicitKind: kind,
          })
        ).result,
    ),
);

if (!lean) server.registerTool(
  'import_asset',
  {
    description:
      'Import a brand-new asset onto the board as a new asset node. Uses the same local sourcePath -> sha256 -> assets/ pipeline. In review mode it appears as a ghost node; in apply mode as a pending node.',
    inputSchema: {
      sourcePath: z
        .string()
        .describe('Local path to a new image/SVG, relative to project root or absolute inside it'),
      rationale: z.string(),
      title: z.string().optional(),
      humanNotes: z.string().optional(),
      position: pointSchema.optional(),
      mime: z.string().optional(),
      width: z.number().optional(),
      height: z.number().optional(),
      kind: z.enum(['ghost', 'apply']).optional(),
      author: z.string().optional(),
    },
  },
  async ({ sourcePath, rationale, title, humanNotes, position, mime, width, height, kind, author }) =>
    handle(
      async (board)=>
        (
          await importAsset(root, board, {
            sourcePath,
            rationale,
            title,
            humanNotes,
            position,
            mime,
            width,
            height,
            author: author ?? agentName(),
            explicitKind: kind,
          })
        ).result,
    ),
);

if (!lean) server.registerTool(
  'list_changes',
  {
    description: 'List recorded changes with status, affected entities, rationale, and any rejection reason.',
    inputSchema: { status: changeStatusSchema.optional() },
  },
  async ({ status }) =>
    handle(async (board)=> {
      const state = await readBoard(root, board);
      return {
        revision: state.revision,
        changes: state.changes
          .filter((change) => !status || change.status === status)
          .map((change) => ({
            changeId: change.changeId,
            kind: change.kind,
            status: change.status,
            applied: change.applied,
            author: change.author,
            createdAt: change.createdAt,
            rationale: change.rationale,
            rejectionReason: change.rejectionReason,
            affectedNodes: change.affectedNodes,
            affectedEdges: change.affectedEdges,
            affectedAssetSlots: change.affectedAssetSlots,
          })),
      };
    }),
);

server.registerTool(
  'inspect_reference',
  {
    description: 'Load one raster reference only when visual detail is necessary. Costs image tokens.',
    inputSchema: { nodeId: z.string() },
  },
  async ({ nodeId }) => {
    const { graph } = await readBoard(root, activeBoard);
    const slot = graph.nodes.find((n) => n.id === nodeId)?.assetSlot;
    const meta = slot && graph.assets[slot];
    if (
      !meta ||
      !['image/png', 'image/jpeg', 'image/webp'].includes(meta.mime) ||
      !/^assets\/[a-zA-Z0-9_-]+\/[0-9a-f]{64}\.[a-zA-Z0-9]+$/.test(meta.path)
    )
      return { ...text({ error: 'No raster reference' }), isError: true };
    const bytes = await readFile(resolve(root, meta.path));
    return { content: [{ type: 'image' as const, mimeType: meta.mime, data: bytes.toString('base64') }] };
  },
);

server.registerTool(
  'sketch_plan',
  {
    description:
      'Propose items in board coordinates OR numbered marks using x,y percentages from top left. Target defaults to focused or sole image. Marks auto-place matching notes.',
    inputSchema: {
      rationale: z.string(),
      namespace:z.string().regex(/^[\w-]{1,32}$/).optional().describe('Persist layout names as @namespace.name for later links and anchors'),
      color:z.string().regex(/^#[a-f0-9]{6}$/i).optional(),
      outline:z.boolean().optional().describe('Transparent shapes with visible borders'),
      reuse:z.string().optional().describe('Copy saved frame ID to the right of the original instead of plan'),
      plan: z.string().trim().min(1).max(24000).optional().describe(
        'One command per line. mark x y text (0-100, marks only); flow x y Login|Verify|Home; grid x y columns A|B; branch x y Paid?|Yes>Ship|No>Retry; box|sticky|text|frame|ellipse id x y title; link source target label. Or start with layout [right|below] [anchorID] for automatic placement. Then graph a:Start|b:End (auto ranks) or box|sticky|ellipse|text a:Title|b:Title (row); paint #rrggbb a b; path a b c; link a b label (@ID for existing); nest row/col [frame title] ... end. In layout any shape enum name works as a command.'),
      target: z.string().min(1).optional(),
      marks: z.array(z.object({
        x:z.number().min(0).max(100), y:z.number().min(0).max(100),
        text:z.string().trim().min(1).max(180),
      })).min(1).max(12).optional(),
      items: z
        .array(
          z.object({
            id: z.string().min(1),
            title: z.string(),
            type: z.enum(['sticky', 'frame', 'text', 'rectangle', 'ellipse']),
            shape: z.enum(shapes).optional(),
            outline:z.boolean().optional(),
            x: z.number(),
            y: z.number(),
            width: z.number().min(50).max(20000).optional(),
            height: z.number().min(40).max(20000).optional(),
            color: z
              .string()
              .regex(/^#[a-f0-9]{6}$/i)
              .optional(),
          }),
        )
        .min(1).optional(),
      links: z.array(z.object({ source: z.string(), target: z.string(), label: z.string(),
        route:z.enum(routes).optional(),dashed:z.boolean().optional(),direction:z.enum(['forward','both','none']).optional() })).optional(),
    },
  },
  async ({ rationale, plan, target, reuse, outline, namespace, color, ...arrays }) =>
    handle(async (board)=> {
      const started=performance.now();
      if(namespace && !plan?.startsWith('layout'))throw Error('Namespace requires layout');
      if(color && (reuse || arrays.marks))throw Error('Color applies to shapes');
      if(reuse){
        if(plan || target || outline!==undefined || arrays.items || arrays.links || arrays.marks)throw Error('Use reuse alone');
        const {state,result}=await createChange(root,board,{author:agentName(),rationale,kind:'apply',mode:'review',
          prepare:draft=>{
            const master=draft.graph.nodes.find(n=>n.id===reuse && n.type==='frame' && n.assembly);
            if(!master)throw Error('Unknown assembly');
            const right=Math.max(...draft.graph.nodes.map(n=>n.position.x+size(n).width));
            return duplicate(draft.graph,new Set([reuse]),{x:right+100-master.position.x,y:0});
          }});
        return {revision:state.revision,changeId:result.changeId,nodes:result.affectedNodes.length,edges:result.affectedEdges.length,serverMs:Math.round(performance.now()-started)};
      }
      if (plan && (arrays.items || arrays.links || arrays.marks)) throw Error('Use plan or arrays, not both');
      const layout = plan && /^layout(?:\s|$)/.test(plan) ? plan : undefined;
      const parsed = plan && !layout ? parsePlan(plan) : arrays;
      const {marks} = parsed;
      if (marks && color)throw Error("Color applies to shapes");
      if (marks && outline!==undefined) throw Error('Outline applies to shapes, not marks');
      if (marks ? parsed.items || parsed.links : (!parsed.items && !layout) || target)
        throw Error('Choose marks with optional target, or items with optional links');
      let autoFixed=0;
      let checks:Record<string,number|string>|undefined;
      const { state, result } = await createChange(root, board, {
        author:agentName(),
        rationale,
        kind: 'apply',
        mode: 'review',
        prepare: (draft) => {
          if (marks) return callouts(draft,target,marks);
          const {items, links} = layout ? layoutPlan(layout,draft,namespace) : parsed;
          if (!items) throw Error('Missing items');
          if (items.some((i) => draft.graph.nodes.some((n) => n.id === i.id)))
            throw new Error('Choose new item IDs');
          const patch={
            upsertNodes: items.map(({ x, y, ...item }) => ({
              ...(color?{color}:{}),
              ...item,
              ...(outline!==undefined && (item.type==='rectangle'||item.type==='ellipse') && !('outline' in item && item.outline!==undefined) ? {outline} : {}),
              position: { x, y },
              status: 'todo' as const,
              humanNotes: '',
              fileAnchors: [],
              agentNotes: [],
              locked: false,
            })),
            upsertEdges: links?.map((link, i) => ({
              ...link,
              id: 'link-' + draft.revision + '-' + i + '-' + randomUUID(),
              locked: false,
            })),
          };
          autoFixed=refine([...draft.graph.nodes,...patch.upsertNodes],new Set(patch.upsertNodes.map(n=>n.id))).size;
          const projected=computeScope(draft.graph,patch).after;
          const audit=validateBoard({...draft,graph:projected},0);
          checks='geometry' in audit?{geometry:audit.geometry}:{overlaps:audit.overlaps,containment:audit.containment,textRisks:audit.textFitRisks,obstructed:audit.obstructed,crossings:audit.crossings,labels:audit.estimatedLabelOverlaps};
          return patch;
        },
      });
      return {autoFixed,checks,revision:state.revision,changeId:result.changeId,nodes:result.affectedNodes.length,
        edges:result.affectedEdges.length,namespace,serverMs:Math.round(performance.now()-started)};
    }),
);

if (!lean) server.registerTool(
  'get_changes_since',
  {
    description:
      'Net edits and removals since a revision. For next, use the same starting revision and offset=next. Restart paging if the result revision changes. Use find_ideas if expired.',
    inputSchema: {
      revision: z.number().int().nonnegative(),
      offset: z.number().int().nonnegative().default(0),
      limit: z.number().int().min(1).max(100).default(40),
    },
  },
  async ({ revision, offset, limit }) =>
    handle(async (board)=> delta(await readBoard(root, board), revision, offset, limit)),
);

server.registerTool(
  'find_ideas',
  {
    description:
      'Start here. Read explicit focus items, browse top-level ideas, list children of a frame, or search all titles and notes. Returns small pages with IDs and child counts.',
    inputSchema: {
      query: z.string().optional(),
      frame: z.string().optional(),
      offset: z.number().int().nonnegative().default(0),
      limit: z.number().int().min(1).max(50).default(15),
    },
  },
  async ({ query, frame, offset, limit }) =>
    handle(async (board)=> {
      const {
        graph: { nodes, edges },
        revision,
        mode,
        changes,
        focus,
      } = await readBoard(root, board);
      const parents = membership(nodes);
      const counts = new Map<string, number>();
      for (const id of parents.values()) if (id !== undefined) counts.set(id, (counts.get(id) ?? 0) + 1);
      const term = query?.trim().toLowerCase();
      const filtered = nodes.filter((n) => {
        if ((frame !== undefined || !term) && parents.get(n.id) !== frame) return false;
        return (
          !term ||
          [n.title, n.alias??'', n.type, n.humanNotes, ...(n.tags ?? []), ...n.agentNotes.map((v) => v.text)].some((v) =>
            v.toLowerCase().includes(term),
          )
        );
      });
      const focused = focus?.length
        ? nodes.filter((n) => focus.includes(n.id)).map((n) => describe(n, nodes))
        : undefined;
      return {
        revision,
        mode,
        focused,
        totalItems: nodes.length,
        totalLinks: edges.length,
        pending: changes.filter((c) => c.status === 'pending').length,
        matches: filtered.length,
        next: offset + limit < filtered.length ? offset + limit : undefined,
        items: filtered
          .slice(offset, offset + limit)
          .map((n) => ({
            id: n.id,
            alias:n.alias, title: n.title.slice(0, 96),
            type: n.type,
            in: parents.get(n.id),
            children: counts.get(n.id),
            proposal: n.pendingChangeId,
            locked: n.locked || undefined,
          })),
      };
    }),
);

server.registerTool(
  'get_region',
  {
    description:
      'Context around an item. Includes direct frame contents, linked neighbors and connections within the page. Ink marks use percentLTRB relative to their image. Optional nearest items by center distance.',
    inputSchema: {
      id: z.string(),
      nearby: z.number().int().min(0).max(12).default(0),
      offset: z.number().int().nonnegative().default(0),
      limit: z.number().int().min(1).max(100).default(30),
    },
  },
  async ({ id, nearby, offset, limit }) =>
    handle(async (board)=> {
      const { graph, revision } = await readBoard(root, board);
      const { nodes, edges } = graph;
      const focus = nodes.find((n) => n.id === id);
      if (!focus) throw new Error('Unknown item');
      const parents = membership(nodes);
      const ids = new Set(
        edges.filter((e) => e.source === id || e.target === id).flatMap((e) => [e.source, e.target]),
      );
      const related = nodes.filter(
        (n) =>
          n.id !== id &&
          (ids.has(n.id) || parents.get(n.id) === id || n.markedImage === id || n.id === focus.markedImage),
      );
      const page = [focus, ...related.slice(offset, offset + limit)];
      const visible = new Set(page.map((n) => n.id));
      const links = edges.filter((e) => visible.has(e.source) && visible.has(e.target));
      const center = (n: typeof focus) => [
        n.position.x + size(n).width / 2,
        n.position.y + size(n).height / 2,
      ];
      const [x, y] = center(focus);
      const nearest = nearby
        ? nodes
            .filter((n) => !visible.has(n.id) && n.type !== 'frame')
            .map((n) => {
              const [nx, ny] = center(n);
              return {
                id: n.id,
                title: n.title.slice(0, 80),
                dx: Math.round(nx - x),
                dy: Math.round(ny - y),
              };
            })
            .sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy))
            .slice(0, nearby)
        : undefined;
      return {
        revision,
        nodes: page.map((n) => ({ ...describe(n, nodes), mark: markBounds(n, graph) })),
        links,
        nearest,
        next: offset + limit < related.length ? offset + limit : undefined,
      };
    }),
);


