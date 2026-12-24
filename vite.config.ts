import {manage,manageSchema,brand,catalog,presence as activeAgents} from './src/server/catalog';
import {projectRoot,slug} from './src/server/projects';
import {snapshot,version} from './src/server/versions';
import { watch, watchFile, unwatchFile } from 'node:fs';
import { mkdir, readFile, writeFile, readdir, stat } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { defineConfig, type Plugin } from 'vite';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { resolve, dirname, basename } from 'node:path';
import { z, ZodError } from 'zod';
import { boardFile } from './src/shared/paths';
import { uiOpSchema } from './src/shared/schema';
import {
  getRoot,
  getBoardName,
  readBoard,
  mutateBoard,
  applyUiOp,
  acceptChange,
  revertChange,
  RevisionMismatch,
  BoardError,
} from './src/server/store';

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolveBody, reject) => {
    let data = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      if (data.length + chunk.length > 12500000) reject(new BoardError('size', 'Image too large'));
      else data += chunk;
    });
    req.on('end', () => resolveBody(data));
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(payload));
}

function sendError(res: ServerResponse, error: unknown) {
  if (error instanceof RevisionMismatch) {
    sendJson(res, 409, { error: 'revision_mismatch', expected: error.expected, actual: error.actual });
    return;
  }
  if (error instanceof BoardError) {
    sendJson(res, 400, { error: error.code, message: error.message });
    return;
  }
  if (error instanceof ZodError) {
    sendJson(res, 400, {
      error: 'validation_error',
      message: 'The action payload was invalid',
      issues: error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    });
    return;
  }
  console.error('[agent-board] unexpected API error:', error);
  sendJson(res, 500, {
    error: 'internal_error',
    message: error instanceof Error ? error.message : String(error),
  });
}

const requestSchema = z.object({
  board: z.string().optional(),
  expectedRevision: z.number().int().nonnegative().optional(),
  op: uiOpSchema,
});

// The dev server is the only filesystem authority for the browser.
// No API logic is bundled into the production UI; this is dev middleware only.
function boardStorePlugin(): Plugin {
  return {
    name: 'agent-board-store',
    async configureServer(server) {
      const base=getRoot();
      const project=process.env.BOARD_PROJECT??'default';
      const root=projectRoot(base,project);
      function scope(req:IncomingMessage){
        const query=new URL(req.url??'/', 'http://localhost').searchParams;
        return {root:projectRoot(base,query.get('project')??project),board:query.has('sheet')?slug.parse(query.get('sheet')):getBoardName(),query};
      }
      server.middlewares.use('/api/workspace',async(req,res)=>{
        try{
          const {root,board,query}=scope(req);
          if(req.method==='POST'&&query.has('manage')){
            return sendJson(res,200,await manage(root,manageSchema.parse(JSON.parse(await readBody(req)))));
          }
          if(query.has('presence'))return sendJson(res,200,await activeAgents(root,board,query.get('presence')==='saved'));
          if(query.has('library'))return sendJson(res,200,{boards:await catalog(root,query.get('library')!=='compact'),brand:await brand(root)});
          if(req.method==='POST'){
            const {revision,action}=z.object({revision:z.number().int(),action:z.union([
              z.object({message:z.string()}),z.object({restore:z.string().uuid()})
            ])}).parse(JSON.parse(await readBody(req)));
            return sendJson(res,200,(await version(root,board,revision,action)).state);
          }
          if(query.has('version'))return sendJson(res,200,await snapshot(root,await readBoard(root,board),query.get('version')!));
          const dirs=async(path:string)=>(await readdir(path,{withFileTypes:true}).catch(()=>[]))
            .filter(d=>d.isDirectory()&&slug.safeParse(d.name).success).map(d=>d.name);
          const projects=['default',...await dirs(resolve(base,'projects'))];
          sendJson(res,200,{project:query.get('project')??project,board,projects:await Promise.all(projects.map(async id=>({
            id,boards:await dirs(resolve(projectRoot(base,id),'boards'))
          })))});
        }catch(e){sendError(res,e)}
      });
      const board = getBoardName();

      server.middlewares.use('/api/image', async (req, res) => {
        try {
          const {root,board,query}=scope(req);
          const live=await readBoard(root,board);
          const state=query.has('version')?await snapshot(root,live,query.get('version')!):live;
          const slot = query.get('slot') ?? '';
          const change = state.changes.find((c) => c.changeId === query.get('change'));
          const meta = (change ? change.after : state.graph).assets[slot];
          if (
            !meta ||
            !/^image\/(png|jpeg|webp|svg\+xml)$/.test(meta.mime) ||
            !/^assets\/[a-zA-Z0-9_-]+\/[0-9a-f]{64}\.[a-zA-Z0-9]+$/.test(meta.path)
          )
            throw Error();
          const bytes = await readFile(resolve(root, meta.path));
          res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
          res.setHeader('Content-Type', meta.mime);
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.end(bytes);
        } catch {
          res.statusCode = 404;
          res.end();
        }
      });
      server.middlewares.use('/api/board', async (req, res, next) => {
        try {
          const {root,board:target}=scope(req);
          if (req.method === 'GET') {
            sendJson(res, 200, await readBoard(root, target));
            return;
          }
          if (req.method === 'POST') {
            const parsed = requestSchema.parse(JSON.parse((await readBody(req)) || '{}'));
            const name = target;
            const op = parsed.op;

            if (op.type === 'acceptChange') {
              const change = await acceptChange(root, name, op.changeId);
              sendJson(res, 200, { state: await readBoard(root, name), result: change });
              return;
            }
            if (op.type === 'revertChange') {
              const change = await revertChange(root, name, op.changeId, op.reason);
              sendJson(res, 200, { state: await readBoard(root, name), result: change });
              return;
            }

            const { state, result } = await mutateBoard(
              root,
              name,
              parsed.expectedRevision,
              async (draft) => {
                if (op.type !== 'upload') return applyUiOp(draft, op);
                const bytes = Buffer.from(op.png, 'base64');
                if (bytes.length < 24 || bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a')
                  throw new BoardError('image', 'Expected PNG');
                const slot = randomUUID(),
                  hash = createHash('sha256').update(bytes).digest('hex');
                const path = 'assets/' + slot + '/' + hash + '.png';
                await mkdir(resolve(root, 'assets', slot), { recursive: true });
                await writeFile(resolve(root, path), bytes);
                draft.graph.assets[slot] = {
                  slot,
                  path,
                  hash,
                  mime: 'image/png',
                  size: bytes.length,
                  width: bytes.readUInt32BE(16),
                  height: bytes.readUInt32BE(20),
                };
                const width = Math.min(320, Math.max(100, 400 * op.ratio));
                return applyUiOp(draft, {
                  ...(op.view ? { type: 'insert' as const, view: op.view, preferred:op.preferred } : { type: 'addNode' as const }),
                  node: {
                    id: slot,
                    assetSlot: slot,
                    title: op.title,
                    type: 'asset',
                    width,
                    height: Math.min(500, width / op.ratio) + 36,
                    position: op.position,
                    locked: false,
                    status: 'todo',
                    humanNotes: '',
                    agentNotes: [],
                    fileAnchors: [],
                  },
                });
              },
            );
            sendJson(res, 200, { state, result });
            return;
          }
          next();
        } catch (error) {
          sendError(res, error);
        }
      });

      const watched = boardFile(root, board);
      // Atomic file replacement can bypass the Vite watcher on Windows.
      const clients = new Set<ServerResponse>();
      let waiting = false;
      let lastPointer='';
      const pointer = async () => {
        const raw=await readFile(watched+'.pointer','utf8').catch(()=>'');
        if(!raw||lastPointer===raw)return;
        lastPointer=raw;
        try{
          const {id,expires}=JSON.parse(raw);
          if(typeof id==='string'&&expires>Date.now()&&expires<=Date.now()+6000)
            for(const client of clients)client.write('event: pointer\ndata: '+JSON.stringify({id,expires})+'\n\n');
        }catch { /* Ignore incomplete transient pointers. */ }
      };
      const presence = setInterval(async () => {
        if (!clients.size) { waiting = false; return; }
        const entries:string[] = await readdir(dirname(watched)).catch(()=>[]);
        if(entries.includes(basename(watched)+'.pointer')&& !lastPointer)void pointer();
        const next = entries.some(name => name.startsWith('.waiting-') && Number(name.split('-')[1]) > Date.now());
        if (waiting === next) return;
        waiting = next;
        for (const client of clients) client.write('event: presence\ndata: ' + waiting + '\n\n');
      }, 500);
      presence.unref();
      server.httpServer?.once('close', () => clearInterval(presence));
      server.middlewares.use('/api/events', (req, res) => {
        let file:string;
        try{const target=scope(req);file=boardFile(target.root,target.board)}catch(e){return sendError(res,e)}
        if(file!==watched){
          res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache'});
          const update=()=>res.write('data: updated\n\n');
          watchFile(file,{interval:250,persistent:false},update);
          let last='',present=false;
          const poll=setInterval(async()=>{
            const entries:string[]=await readdir(dirname(file)).catch(()=>[]);
            const next=entries.some(n=>n.startsWith('.waiting-')&&Number(n.split('-')[1])>Date.now());
            if(present!==next){present=next;res.write('event: presence\ndata: '+next+'\n\n')}
            const raw=await readFile(file+'.pointer','utf8').catch(()=>'');
            if(raw&&raw!==last){last=raw;try{const {id,expires}=JSON.parse(raw);if(expires>Date.now())res.write('event: pointer\ndata: '+JSON.stringify({id,expires})+'\n\n')}catch{}}
          },400);
          res.once('close',()=>{clearInterval(poll);unwatchFile(file,update)});
          update();return;
        }
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
        clients.add(res);
        res.write('data: connected\n\n');
        if (waiting) res.write('event: presence\ndata: true\n\n');
        res.once('close', () => clients.delete(res));
      });
      let lastVersion = '';
      const notify = async () => {
        if (!clients.size) return;
        const info = await stat(watched,{bigint:true}).catch(()=>undefined);
        if (!info) return;
        const version = [info.ino,info.mtimeNs,info.size].join('/');
        if (lastVersion === version) return;
        lastVersion = version;
        for (const client of clients) client.write('data: updated\n\n');
      };
      // Watch the directory, since each save replaces the board file atomically.
      // Keep polling as a fallback for filesystems that drop native events.
      try {
        await mkdir(dirname(watched), {recursive:true});
        const watcher = watch(dirname(watched), {persistent:false}, (_, file) => {
          if (!file || file === basename(watched)) void notify();
          if (!file || file===basename(watched)+'.pointer')void pointer();
        });
        watcher.on('error', () => watcher.close());
        server.httpServer?.once('close', () => watcher.close());
      } catch { /* The board directory may not exist until the first read. */ }
      watchFile(watched, { interval: 300, persistent: false }, notify);
      server.httpServer?.once('close', () => unwatchFile(watched, notify));
      server.watcher.add(watched);
      const broadcast = (changed: string) => {
        if (resolve(changed) !== resolve(watched)) return;
        server.ws.send({ type: 'custom', event: 'board:updated', data: { board, at: Date.now() } });
      };
      server.watcher.on('change', broadcast);
      server.watcher.on('add', broadcast);
    },
  };
}

export default defineConfig({
  root: '.',
  plugins: [boardStorePlugin()],
  server: { port: 5173 },
  build: { outDir: 'dist-ui',rollupOptions:{output:{manualChunks(id){
    if(id.includes('/node_modules/'))return 'canvas-vendor';
  }}} },
});

