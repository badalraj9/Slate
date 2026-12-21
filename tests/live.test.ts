import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { boardFile } from '../src/shared/paths';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { createServer } from 'vite';
import config from '../vite.config';
import { addAgentNote } from '../src/server/store';
import { listen } from '../src/server/inbox';
import type { BoardState, UiOp } from '../src/shared/types';

it('persists image references, streams external edits and rejects stale browser saves', async () => {
  const root = await mkdtemp(join(tmpdir(), 'planning-live-'));
  vi.stubEnv('BOARD_ROOT', root);
  vi.stubEnv('BOARD_NAME', 'test');
  const server = await createServer({
    ...config,
    configFile: false,
    logLevel: 'silent',
    root,
    publicDir: false,
    optimizeDeps: { noDiscovery: true },
    server: { host: '127.0.0.1', port: 0, hmr: false },
  });
  const controller = new AbortController();
  try {
    await server.listen();
    const address = server.httpServer!.address();
    if (!address || typeof address === 'string') throw Error('No loopback server');
    const url = 'http://127.0.0.1:' + address.port + '/api/';
    const post = (op: UiOp, expectedRevision: number) =>
      fetch(url + 'board', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ op, expectedRevision }),
      });
    const scope='?project=studio&sheet=flow';
    expect((await (await fetch(url+'board'+scope)).json()).boardId).toBe('flow');
    const saved=await (await fetch(url+'workspace'+scope,{method:'POST',body:JSON.stringify({revision:1,action:{message:'Initial'}})})).json();
    expect(saved.versions).toHaveLength(1);
    const snap=await fetch(url+'workspace'+scope+'&version='+saved.baseVersion);
    expect((await snap.json()).boardId).toBe('flow');
    expect((await fetch(url+'workspace?version='+saved.baseVersion)).ok).toBe(false);
    const library=await (await fetch(url+'workspace'+scope+'&library=1')).json();
    expect(library.boards.map((b:{id:string})=>b.id)).toEqual(['flow']);
    expect(await (await fetch(url+'workspace'+scope+'&presence=1')).json()).toEqual([]);
    const png =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
    const upload = await post(
      {
        type: 'upload',
        title: 'Reference',
        position: { x: 0, y: 0 },
        view: { start: { x: 100, y: 100 }, end: { x: 700, y: 700 } },
        ratio: 1,
        png,
      },
      1,
    );
    expect(upload.status).toBe(200);
    const { state } = (await upload.json()) as { state: BoardState };
    const image = state.graph.nodes[0];
    expect(image.position.x).toBeGreaterThan(100);
    const file = await fetch(url + 'image?slot=' + image.assetSlot);
    expect(Buffer.from(await file.arrayBuffer()).toString('base64')).toBe(png);
    expect((await post({ type: 'focus', ids: [image.id] }, 2)).status).toBe(200);
    const stream = await fetch(url + 'events', { signal: controller.signal });
    const reader = stream.body!.getReader();
    const decode = async () => new TextDecoder().decode((await reader.read()).value);
    expect(await decode()).toContain('connected');
    await addAgentNote(root, 'test', { nodeId: image.id, author: 'Agent', text: 'Consider a wider crop' });
    expect(await decode()).toContain('updated');
    const stale = await post({ type: 'renameNode', nodeId: image.id, title: 'Too late' }, 3);
    expect(stale.status).toBe(409);
    const latest = (await (await fetch(url + 'board')).json()) as BoardState;
    expect(latest.graph.nodes[0].title).toBe('Reference');
    expect(latest.graph.nodes[0].agentNotes).toHaveLength(1);
    expect(latest.focus).toEqual([image.id]);
    const waiting = listen(root,'test',latest.revision,3,0,controller.signal);
    const event = async (needle: string) => {
      let received = '';
      while (!received.includes(needle)) received += await decode();
    };
    await event('event: presence\ndata: true');
    const message = await post({
      type:'message', id:'ce88b058-524b-420a-9ff4-b55ea3192fb7', nodeId:image.id, text:'Keep the crop',
    },latest.revision);
    expect(message.status).toBe(200);
    expect(await waiting).toMatchObject({items:[{id:image.id,messages:['Keep the crop']}]});
    await event('event: presence\ndata: false');
    await writeFile(boardFile(root,'test')+'.pointer',JSON.stringify({id:image.id,expires:Date.now()+6000}));
    await event('event: pointer\ndata: {"id":"'+image.id+'"');
  } finally {
    controller.abort();
    if (server.httpServer && 'closeAllConnections' in server.httpServer)
      server.httpServer.closeAllConnections();
    await server.close();
    vi.unstubAllEnvs();
    await rm(root, { recursive: true, force: true });
  }
}, 12000);
