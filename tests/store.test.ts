import {displayLabel} from '../src/shared/labels';
import {manage,catalog,createBoard} from '../src/server/catalog';
import {refine,fitLabel} from '../src/shared/fit';
import {version,snapshot} from '../src/server/versions';
import {editPlan} from '../src/server/editPlan';
import {projectRoot} from '../src/server/projects';
import { mkdtemp, mkdir, writeFile, readFile, readdir, stat, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  acceptChange,
  addAgentNote,
  assertPatchAllowed,
  ChangeConflictError,
  createChange,
  importAsset,
  LockedEntityError,
  mutateBoard,
  proposeAssetReplacement,
  readBoard,
  RevisionMismatch,
  revertChange,
} from '../src/server/store';
import { assetsDir, boardFile, boardLockFile } from '../src/shared/paths';
import type { BoardEdge, BoardNode, BoardState } from '../src/shared/types';

const BOARD = 'default';
const tempRoots: string[] = [];

async function tempRoot(): Promise<string> {
  const root = await mkdtemp(join(process.env.TEMP ?? tmpdir(), 'agent-board-test-'));
  tempRoots.push(root);
  await mkdir(dirname(boardFile(root, BOARD)), { recursive: true });
  return root;
}

afterEach(async () => {
  for (const root of tempRoots.splice(0)) await rm(root, { recursive: true, force: true });
});

function node(id: string, title: string, locked = false): BoardNode {
  return {
    id,
    title,
    type: 'component',
    status: 'todo',
    position: { x: 0, y: 0 },
    humanNotes: '',
    agentNotes: [],
    fileAnchors: [],
    locked,
  };
}

function edge(id: string, source: string, target: string, label: string, locked = false): BoardEdge {
  return { id, source, target, label, locked };
}

function state(nodes: BoardNode[], edges: BoardEdge[]): BoardState {
  return {
    schemaVersion: 1,
    boardId: BOARD,
    name: 'Test',
    revision: 1,
    mode: 'apply',
    graph: { nodes, edges, assets: {} },
    changes: [],
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

async function seed(root: string, nodes: BoardNode[], edges: BoardEdge[] = []): Promise<void> {
  await writeFile(boardFile(root, BOARD), JSON.stringify(state(nodes, edges), null, 2));
}

const current = (root: string) => readBoard(root, BOARD);

describe('board store', () => {
  it('stages a replacement until approval', async () => {
    const root = await tempRoot();
    const hero = { ...node('hero', 'Reference'), assetSlot: 'hero' };
    await seed(root, [hero]);
    await mutateBoard(root, BOARD, 1, (d) => {
      d.mode = 'review';
    });
    await writeFile(join(root, 'a.png'), 'sample');
    const proposed = await proposeAssetReplacement(root, BOARD, {
      slot: 'hero',
      sourcePath: 'a.png',
      author: 'a',
      rationale: 'new',
    });
    expect(proposed.state.graph.assets.hero).toBeUndefined();
    const approved = await acceptChange(root, BOARD, proposed.result.changeId);
    expect(approved.state.graph.assets.hero.hash).toBe(proposed.result.after.assets.hero.hash);
  });
  it('guards human prose, incident locked links and review positions', async () => {
    const root = await tempRoot();
    const a = { ...node('a', 'Idea'), humanNotes: 'Keep this' };
    await seed(root, [a, node('b', 'B')], [edge('e', 'a', 'b', 'related', true)]);
    const graph = (await current(root)).graph;
    expect(() => assertPatchAllowed(graph, { upsertNodes: [{ ...a, humanNotes: '' }] })).toThrow();
    expect(() => assertPatchAllowed(graph, { removeNodeIds: ['a'] })).toThrow(LockedEntityError);
    await mutateBoard(root, BOARD, 1, (d) => {
      d.mode = 'review';
    });
    await expect(
      createChange(root, BOARD, {
        author: 'a',
        mode: 'apply',
        kind: 'apply',
        rationale: 'move',
        patch: { setPositions: { a: { x: 100, y: 100 } } },
      }),
    ).rejects.toThrow(/Review/);
  });
  it('rejects stale writes through revision CAS', async () => {
    const root = await tempRoot();
    await seed(root, [node('a', 'A')]);

    const first = await mutateBoard(root, BOARD, 1, (draft) => {
      draft.name = 'first';
    });
    expect(first.state.revision).toBe(2);

    await expect(
      mutateBoard(root, BOARD, 1, (draft) => {
        draft.name = 'stale';
      }),
    ).rejects.toMatchObject({ code: 'revision_mismatch', expected: 1, actual: 2 });
    expect(RevisionMismatch).toBeDefined();
    expect((await current(root)).name).toBe('first');
  });

  it('serializes concurrent writes under the Node-only lock', async () => {
    const root = await tempRoot();
    await seed(root, [node('a', 'A')]);

    const writes = Array.from({ length: 10 }, (_, i) =>
      mutateBoard(root, BOARD, undefined, (draft) => {
        draft.graph.nodes[0]!.humanNotes += `${i};`;
        return i;
      }),
    );
    const results = await Promise.all(writes);
    expect(results).toHaveLength(10);

    const board = await current(root);
    expect(board.revision).toBe(11);
    for (let i = 0; i < 10; i++) expect(board.graph.nodes[0]!.humanNotes).toContain(`${i};`);
    await expect(stat(boardLockFile(root))).rejects.toThrow();
  });

  it('does not steal a newly created lock before its token is written', async () => {
    const root = await tempRoot();
    await seed(root, [node('a', 'A')]);
    const path = boardLockFile(root);
    await mkdir(dirname(path), {recursive:true});
    await writeFile(path, '');
    let released = false;
    const writing = mutateBoard(root, BOARD, undefined, () => released);
    await new Promise(resolve => setTimeout(resolve, 100));
    released = true;
    await rm(path, {force:true});
    expect((await writing).result).toBe(true);
  });

  it('cleans the lock after an error and expires stale locks', async () => {
    const root = await tempRoot();
    await seed(root, [node('a', 'A')]);

    await expect(
      mutateBoard(root, BOARD, undefined, () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    await expect(stat(boardLockFile(root))).rejects.toThrow();

    const recovered = await mutateBoard(root, BOARD, undefined, (draft) => {
      draft.name = 'recovered';
    });
    expect(recovered.state.name).toBe('recovered');

    await mkdir(dirname(boardLockFile(root)), { recursive: true });
    await writeFile(boardLockFile(root), JSON.stringify({ token: 'dead', ts: Date.now() - 10_000 }));
    const afterStale = await mutateBoard(root, BOARD, undefined, (draft) => {
      draft.name = 'after-stale';
    });
    expect(afterStale.state.name).toBe('after-stale');
    await expect(stat(boardLockFile(root))).rejects.toThrow();
  });

  it('reverting change A preserves change B on a different node', async () => {
    const root = await tempRoot();
    const a = node('a', 'A');
    const b = node('b', 'B');
    await seed(root, [a, b]);

    const changeA = await createChange(root, BOARD, {
      author: 'A',
      rationale: 'fix A',
      mode: 'apply',
      kind: 'apply',
      patch: { upsertNodes: [{ ...a, title: 'A-changed' }] },
    });
    const changeB = await createChange(root, BOARD, {
      author: 'B',
      rationale: 'fix B',
      mode: 'apply',
      kind: 'apply',
      patch: { upsertNodes: [{ ...b, title: 'B-changed' }] },
    });

    await revertChange(root, BOARD, changeA.result.changeId, 'wrong style');

    const board = await current(root);
    expect(board.graph.nodes.find((n) => n.id === 'a')!.title).toBe('A');
    expect(board.graph.nodes.find((n) => n.id === 'b')!.title).toBe('B-changed');
    expect(board.changes.find((c) => c.changeId === changeB.result.changeId)!.status).toBe('pending');
  });

  it('fires conflict detection when a reverted scope overlaps a later edit', async () => {
    const root = await tempRoot();
    const a = node('a', 'A');
    await seed(root, [a]);

    const change = await createChange(root, BOARD, {
      author: 'A',
      rationale: 'fix A',
      mode: 'apply',
      kind: 'apply',
      patch: { upsertNodes: [{ ...a, title: 'A-changed' }] },
    });

    await mutateBoard(root, BOARD, undefined, (draft) => {
      draft.graph.nodes.find((n) => n.id === 'a')!.title = 'Human edit';
    });

    await expect(revertChange(root, BOARD, change.result.changeId)).rejects.toBeInstanceOf(
      ChangeConflictError,
    );
  });

  it('enforces locked entities while still allowing agent notes', async () => {
    const root = await tempRoot();
    const locked = node('locked', 'Locked', true);
    const free = node('free', 'Free');
    const lockedEdge = edge('le', 'locked', 'free', 'HTTPS', true);
    await seed(root, [locked, free], [lockedEdge]);

    const graph = (await current(root)).graph;
    const rejected = (fn: () => void) => expect(fn).toThrow(LockedEntityError);

    rejected(() => assertPatchAllowed(graph, { upsertNodes: [{ ...locked, title: 'renamed' }] }));
    rejected(() => assertPatchAllowed(graph, { upsertNodes: [{ ...locked, status: 'done' }] }));
    rejected(() => assertPatchAllowed(graph, { removeNodeIds: ['locked'] }));
    rejected(() => assertPatchAllowed(graph, { upsertEdges: [{ ...lockedEdge, target: 'free2' }] }));
    rejected(() => assertPatchAllowed(graph, { upsertEdges: [{ ...lockedEdge, label: 'new label' }] }));
    rejected(() => assertPatchAllowed(graph, { removeEdgeIds: ['le'] }));
    expect(() => assertPatchAllowed(graph, { setPositions: { locked: { x: 10, y: 20 } } })).not.toThrow();

    const noted = await addAgentNote(root, BOARD, {
      nodeId: 'locked',
      author: 'agent',
      text: 'constraint conflict',
      kind: 'warning',
    });
    expect(noted.result.agentNotes).toHaveLength(1);

    await expect(
      addAgentNote(root, BOARD, { nodeId: 'locked', author: 'agent', text: 'x', status: 'done' }),
    ).rejects.toBeInstanceOf(LockedEntityError);
    expect((await current(root)).graph.nodes.find((n) => n.id === 'locked')!.agentNotes).toHaveLength(1);
  });

  it('leaves zero orphan files when an asset replacement is rejected', async () => {
    const root = await tempRoot();
    const locked = node('asset-node', 'Hero', true);
    locked.assetSlot = 'hero';
    await seed(root, [locked]);

    const source = join(root, 'source.png');
    await writeFile(source, Buffer.from('not-really-png'));

    await expect(
      proposeAssetReplacement(root, BOARD, {
        slot: 'hero',
        sourcePath: 'source.png',
        rationale: 'swap',
        author: 'agent',
      }),
    ).rejects.toBeInstanceOf(LockedEntityError);

    let entries: string[] = [];
    try {
      entries = await readdir(assetsDir(root));
    } catch {
      entries = [];
    }
    expect(entries).toHaveLength(0);
    expect(await readFile(source, 'utf8')).toBe('not-really-png');
    expect((await current(root)).revision).toBe(1);
  });

  it('imports a brand-new asset as a ghost node in review mode', async () => {
    const root = await tempRoot();
    await seed(root, [node('a', 'A')]);
    const initial = await current(root);
    initial.mode = 'review';
    await writeFile(boardFile(root, BOARD), JSON.stringify(initial));

    const source = join(root, 'art.svg');
    await writeFile(source, '<svg xmlns="http://www.w3.org/2000/svg"/>');

    const result = await importAsset(root, BOARD, {
      sourcePath: 'art.svg',
      rationale: 'new artwork',
      author: 'agent',
      width: 64,
      height: 64,
    });

    const board = await current(root);
    const imported = board.graph.nodes.find((n) => n.type === 'asset')!;
    expect(imported.ghost).toBe(true);
    expect(imported.assetSlot).toMatch(/^asset-art-/);
    const meta = result.result.after.assets[imported.assetSlot!]!;
    expect(meta).toMatchObject({ slot: imported.assetSlot, width: 64, height: 64 });
    await expect(stat(join(root, meta.path))).resolves.toBeDefined();
  });
});

it('isolates projects and restores immutable versions without losing uncommitted work',async()=>{
  const root=await tempRoot();
  await seed(root,[node('a','First')]);
  expect(()=>projectRoot(root,'../escape')).toThrow();
  expect((await current(projectRoot(root,'other'))).graph.nodes).toHaveLength(0);
  const first=(await version(root,BOARD,1,{message:'Start'})).state;
  const restore=first.baseVersion!;
  await mutateBoard(root,BOARD,2,d=>{d.graph.nodes[0].title='Second'});
  await expect(version(root,BOARD,3,{restore})).rejects.toThrow(/Commit/);
  await expect(version(root,BOARD,2,{message:'Late'})).rejects.toThrow(RevisionMismatch);
  const second=(await version(root,BOARD,3,{message:'Next'})).state;
  expect((await snapshot(root,second,restore)).graph.nodes[0].title).toBe('First');
  const restored=(await version(root,BOARD,4,{restore})).state;
  expect(restored.revision).toBe(5);
  expect(restored.graph.nodes[0].title).toBe('First');
  expect(restored.versions).toHaveLength(2);
  await expect(version(root,BOARD,5,{message:'Duplicate'})).rejects.toThrow(/No changes/);
});
it('stages a frame deletion, detects dependencies and allows safe rejection',async()=>{
  const root=await tempRoot();
  await seed(root,[{...node('a','Frame'),type:'frame',width:600,height:500},
    {...node('b','Inside'),position:{x:100,y:90}},{...node('c','Outside'),position:{x:900,y:0}}]);
  const propose=()=>createChange(root,BOARD,{kind:'apply',mode:'review',author:'agent',rationale:'Clean',
    explicitKind:'ghost',stageEdit:true,prepare:d=>editPlan(d.graph,'remove a cascade')});
  const {result,state}=await propose();
  expect(state.graph.nodes).toHaveLength(3);
  expect(result.affectedNodes).toEqual(['a','b']);
  await mutateBoard(root,BOARD,2,d=>{d.graph.edges.push(edge('e','b','c','new'))});
  await expect(acceptChange(root,BOARD,result.changeId)).rejects.toThrow(ChangeConflictError);
  await revertChange(root,BOARD,result.changeId);
  const next=await propose();
  const final=await acceptChange(root,BOARD,next.result.changeId);
  expect(final.state.graph.nodes.map(n=>n.id)).toEqual(['c']);
  expect(final.state.graph.edges).toHaveLength(0);
});

it('creates independent boards, archives and transfers reviewed selections',async()=>{
  const root=await tempRoot();
  await seed(root,[node('a','Payment'),node('b','Confirm')],[edge('ab','a','b','ready')]);
  await createBoard(root,'copy',BOARD);
  await createBoard(root,'next');
  await expect(createBoard(root,'copy')).rejects.toThrow();
  const op={op:'transfer' as const,id:BOARD,revision:1,ids:['a'],target:'next',move:true};
  await expect(manage(root,op)).rejects.toThrow(/connected/);
  await manage(root,{...op,ids:['a','b']});
  expect((await current(root)).graph.nodes).toHaveLength(0);
  const next=await readBoard(root,'next');
  expect(next.graph.nodes.map(n=>n.id)).toContain(next.graph.edges[0].source);
  expect(next.graph.nodes[0].id).not.toBe('a');
  await manage(root,{op:'update',id:'next',revision:2,fields:{archived:true,favorite:true,name:'Collection'}});
  await expect(mutateBoard(root,'next',3,()=>{})).rejects.toThrow(/Unarchive/);
  expect((await catalog(root,true)).find(b=>b.id==='next')).toMatchObject({name:'Collection',favorite:true,archived:true,count:2});
  expect((await readBoard(root,'copy')).graph.nodes).toHaveLength(2);
});
it('fits long text, separates cards and protects locked items',()=>{
  const a:BoardNode={...node('a','A long title '.repeat(15)),type:'rectangle',width:150,height:55};
  const b:BoardNode={...node('b','Anchor',true),type:'rectangle',height:80};
  const before=structuredClone(b);
  const fixed=refine([a,b],new Set(['a','b']));
  expect(fixed.size).toBe(1);
  expect(a.position.y).toBeGreaterThan(80);
  expect(a.height).toBeGreaterThan(55);
  expect(fitLabel(a)).toBe(false);
  expect(b).toEqual(before);
});

it('repairs legacy punctuation only during display',()=>{
  expect(displayLabel('Atelier Â· History â€” Plan')).toBe('Atelier · History — Plan');
  expect(displayLabel('Édition · 東京 — â')).toBe('Édition · 東京 — â');
});
