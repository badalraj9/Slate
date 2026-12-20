import { describe, expect, it } from 'vitest';
import type { BoardNode, BoardState, Graph, UiOp } from '../src/shared/types';
import { markBounds } from '../src/shared/marks';
import { capture, restore } from '../src/ui/history';
import { arrange, membership, moveWithContents, place } from '../src/shared/layout';
import { applyUiOp } from '../src/server/store';
import { simplify, strokePath } from '../src/ui/stroke';
import { uiOpSchema } from '../src/shared/schema';

function card(id: string, x = 0, y = 0): BoardNode {
  return {
    id,
    title: id,
    position: { x, y },
    type: 'sticky',
    width: 140,
    height: 100,
    locked: false,
    humanNotes: '',
    agentNotes: [],
    status: 'todo',
    fileAnchors: [],
  };
}
function graph(): Graph {
  return {
    nodes: [card('a'), card('b', 190, 30), card('c', 390, 120)],
    assets: {},
    edges: [{ id: 'ab', source: 'a', target: 'b', label: 'opens', locked: false }],
  };
}
function initial(): BoardState {
  return {
    boardId: 'x',
    name: 'test',
    schemaVersion: 1,
    updatedAt: '',
    revision: 1,
    mode: 'review',
    changes: [],
    graph: graph(),
  };
}
function apply(s: BoardState, op: UiOp) {
  applyUiOp(s, uiOpSchema.parse(op));
}

describe('planning canvas', () => {
  it('keeps nested frames and their descendants together without double moves', () => {
    const nodes = [
      card('a', 70, 60),
      { ...card('inner', 40, 40), type: 'frame' as const, width: 300, height: 200 },
      { ...card('outer'), type: 'frame' as const, width: 660, height: 420 },
      card('outside', 800),
    ];
    expect(membership(nodes).get('a')).toBe('inner');
    const moved = moveWithContents(
      nodes,
      new Map([
        ['outer', { x: 21, y: 33 }],
        ['inner', { x: 61, y: 73 }],
      ]),
    );
    expect(moved.a).toEqual({ x: 91, y: 93 });
    expect(moved.outside).toBeUndefined();
  });
  it('creates a frame with margins and duplicates its internal arrows', () => {
    const s = initial();
    apply(s, arrange(s.graph, new Set(['a', 'b']), 'frame'));
    const frame = s.graph.nodes.at(-1)!;
    expect(membership(s.graph.nodes).get('b')).toBe(frame.id);
    apply(s, arrange(s.graph, new Set([frame.id]), 'duplicate'));
    expect(s.graph.nodes).toHaveLength(7);
    const link = s.graph.edges.at(-1)!;
    expect(s.graph.nodes.slice(4).map((n) => n.id)).toEqual(
      expect.arrayContaining([link.source, link.target]),
    );
  });
  it('lays items out with no overlap and preserves order', () => {
    const s = initial();
    apply(s, arrange(s.graph, new Set(['c', 'b', 'a']), 'row'));
    expect(s.graph.nodes.map((n) => n.position)).toEqual([
      { x: 0, y: 0 },
      { x: 176, y: 0 },
      { x: 352, y: 0 },
    ]);
  });
  it('avoids occupied slots even when tools use identical initial coordinates', () => {
    const nodes: BoardNode[] = [];
    for (let i = 0; i < 8; i++) {
      const n = card(String(i));
      n.position = place(nodes, n, { start: { x: 0, y: 0 }, end: { x: 840, y: 640 } });
      for (const p of nodes)
        expect(
          Math.abs(p.position.x - n.position.x) >= 140 || Math.abs(p.position.y - n.position.y) >= 100,
        ).toBe(true);
      nodes.push(n);
    }
  });
  it('undo and redo restore incident links while keeping unrelated remote edits', () => {
    const before = initial(),
      after = initial();
    apply(after, { type: 'edit', patch: { removeNodeIds: ['a'] } });
    after.journal = [{ revision: 2, nodes: ['a'], edges: ['ab'], assets: [], changes: [] }];
    const step = capture(before, after)!;
    after.graph.nodes[0].title = 'Updated by another user';
    apply(after, restore(after, step, 'undo'));
    expect(after.graph.edges).toEqual(before.graph.edges);
    expect(after.graph.nodes.find((n) => n.id === 'b')?.title).toContain('Updated');
    apply(after, restore(after, step, 'redo'));
    expect(after.graph.edges).toHaveLength(0);
  });
  it('blocks undo when a collaborator changes the same item or adds a link', () => {
    const before = initial(),
      after = initial();
    before.graph.nodes.pop();
    after.journal = [{ revision: 2, nodes: ['c'], edges: [], assets: [], changes: [] }];
    const step = capture(before, after)!;
    after.graph.edges.push({ id: 'cb', source: 'c', target: 'b', label: 'related', locked: false });
    expect(() => restore(after, step, 'undo')).toThrow(/connection/);
    after.graph.nodes[2].humanNotes = 'Do not delete';
    expect(() => restore(after, step, 'undo')).toThrow(/changed elsewhere/);
  });
  it('anchors marks to the painted image, including letterboxing and resize', () => {
    const s = initial();
    const image: BoardNode = {
      ...card('shot', 0, 0),
      type: 'asset',
      width: 202,
      height: 238,
      assetSlot: 'ref',
    };
    s.graph.nodes.push(image);
    s.graph.assets.ref = {
      slot: 'ref',
      path: '',
      hash: '',
      size: 40,
      mime: 'image/png',
      width: 400,
      height: 200,
    };
    const sketch: BoardNode = {
      ...card('stroke', 47, 72),
      width: 108,
      height: 58,
      type: 'ink',
      points: [
        { x: 4, y: 4 },
        { x: 104, y: 54 },
      ],
    };
    apply(s, { type: 'addNode', node: sketch });
    const ink = s.graph.nodes.at(-1)!;
    expect(ink.markedImage).toBe('shot');
    const box = markBounds(ink, s.graph);
    expect(box?.percentLTRB).toEqual([25, 25, 75, 75]);
    apply(s, {
      type: 'layout',
      positions: moveWithContents(s.graph.nodes, new Map([['shot', { x: 170, y: 230 }]])),
    });
    expect(markBounds(ink, s.graph)).toEqual(box);
    apply(s, { type: 'style', id: 'shot', fields: { width: 402, height: 238 } });
    expect(markBounds(ink, s.graph)).toEqual(box);
    apply(s, { type: 'layout', positions: { stroke: { x: 850, y: 0 } } });
    expect(ink.markedImage).toBeUndefined();
  });
  it('keeps pen corners and endpoints when thinning samples', () => {
    const samples = simplify([
      { x: 0, y: 1 },
      { x: 3, y: 1 },
      { x: 6, y: 1 },
      { x: 6, y: 8 },
    ]);
    expect(samples).toHaveLength(3);
    expect(strokePath(samples)).toBe('M0 1 Q6 1 6 4.5 L6 8');
  });
});

it('uses the arrow tip for a brief even when the shaft starts outside the image', async () => {
  const { compileBrief } = await import('../src/shared/brief');
  const board = { graph:graph(), revision:2 } as BoardState;
  board.graph.nodes.push({...card('image',500),type:'asset',assetSlot:'ref',width:202,height:138});
  applyUiOp(board,{type:'addNode',node:{...card('arrow'),type:'ink',markKind:'arrow',
    width:601,height:51,points:[{x:0,y:0},{x:601,y:51}],intent:'keep',humanNotes:'Logo size'}});
  const brief = compileBrief(board,{ids:['image']});
  expect(brief.items).toMatchObject([{instruction:'Logo size',region:{imageId:'image',tipPercent:[50,50]}}]);
  expect(compileBrief(board,{ids:['a']}).items).toHaveLength(0);
});

it('uses a visible gap and finds nearby space when the whole viewport is occupied',()=>{
  const view={start:{x:0,y:0},end:{x:700,y:400}};
  const a={...card('a'),width:210,height:400};
  const b={...card('b',432),width:268,height:400};
  const placed=place([a,b],card('new'),view,{x:20,y:12});
  expect(placed).toEqual({x:242,y:12});
  const full={...a,width:700};
  const far=card('distant',20000);
  const result=place([full,far],card('n'),view);
  expect(result.y===432||result.y===-132).toBe(true);
  expect(result.x).toBe(280);
});

it('keeps copies together and leaves hand-drawn annotations at the pointer',async()=>{
  const {placeCreated}=await import('../src/shared/layout');
  const view={start:{x:0,y:0},end:{x:1250,y:850}};
  const g=graph();
  const a=card('new',0,0),b=card('second',185,20);
  placeCreated(g,{type:'edit',patch:{upsertNodes:[a,b]}},view);
  expect(b.position.x-a.position.x).toBe(185);
  expect(b.position.y-a.position.y).toBe(20);
  for(const n of [a,b])for(const other of g.nodes)
    expect(Math.abs(n.position.x-other.position.x)>=172||Math.abs(n.position.y-other.position.y)>=132).toBe(true);
  const ink:BoardNode={...card('ink'),type:'ink'};
  expect(placeCreated(g,{type:'addNode',node:ink},view)).toBeUndefined();
  expect(ink.position).toEqual({x:0,y:0});
});

it('respects empty cursor positions and avoids occupied ones inside frames',()=>{
  const f:BoardNode={...card('frame'),type:'frame',width:900,height:650};
  const view={start:{x:0,y:0},end:{x:900,y:650}};
  const preferred={x:350,y:250};
  expect(place([f],card('child'),view,preferred)).toEqual(preferred);
  expect(place([f,card('other',350,250)],card('child'),view,preferred)).not.toEqual(preferred);
  expect(place([card('other')],f,view)).not.toEqual({x:0,y:0});
});
