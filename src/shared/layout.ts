import type { BoardNode, Graph, Point, UiOp } from './types';
import { parentOf, size } from './spatial';

export function membership(nodes: BoardNode[]) {
  const frames = nodes.filter((n) => n.type === 'frame');
  return new Map(nodes.map((n) => [n.id, parentOf(n, frames)]));
}

function movementParents(nodes: BoardNode[]) {
  const parents = membership(nodes);
  const images = new Set(nodes.filter((n) => n.type === 'asset').map((n) => n.id));
  for (const n of nodes)
    if (n.type === 'ink' && n.markedImage && images.has(n.markedImage)) parents.set(n.id, n.markedImage);
  return parents;
}

export function moveWithContents(nodes: BoardNode[], moved: Map<string, Point>) {
  if (!nodes.some((n) => (n.type === 'frame' || n.type === 'asset') && moved.has(n.id)))
    return Object.fromEntries(moved);
  const parents = movementParents(nodes);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const positions = new Map(moved);
  for (const n of nodes) {
    if (moved.has(n.id)) continue;
    let parent = parents.get(n.id);
    while (parent !== undefined && !moved.has(parent)) parent = parents.get(parent);
    if (parent === undefined) continue;
    const from = byId.get(parent)!.position,
      to = moved.get(parent)!;
    positions.set(n.id, { x: n.position.x + to.x - from.x, y: n.position.y + to.y - from.y });
  }
  return Object.fromEntries(positions);
}

export type Arrangement = 'left' | 'top' | 'row' | 'column' | 'grid' | 'frame' | 'duplicate';
export function arrange(graph: Graph, selection: Set<string>, action: Arrangement): UiOp {
  const { nodes, edges } = graph;
  const parents = movementParents(nodes);
  const hasSelectedParent = (n: BoardNode) => {
    let id = parents.get(n.id);
    while (id !== undefined) {
      if (selection.has(id)) return true;
      id = parents.get(id);
    }
    return false;
  };
  const picked = nodes.filter((n) => selection.has(n.id) && !hasSelectedParent(n));
  if (!picked.length) throw Error('Select items first');
  const left = Math.min(...picked.map((n) => n.position.x));
  const top = Math.min(...picked.map((n) => n.position.y));
  if (action === 'frame') {
    const right = Math.max(...picked.map((n) => n.position.x + size(n).width));
    const bottom = Math.max(...picked.map((n) => n.position.y + size(n).height));
    return {
      type: 'addNode',
      node: {
        id: crypto.randomUUID(),
        title: 'Group',
        type: 'frame',
        status: 'todo',
        position: { x: left - 32, y: top - 42 },
        width: right - left + 64,
        height: bottom - top + 74,
        locked: false,
        humanNotes: '',
        agentNotes: [],
        fileAnchors: [],
      },
    };
  }
  if (action === 'duplicate') {
    const group = nodes.filter((n) => selection.has(n.id) || hasSelectedParent(n));
    const ids = new Map(group.map((n) => [n.id, crypto.randomUUID()]));
    return {
      type: 'edit',
      patch: {
        upsertNodes: group.map((n) => ({
          ...n,
          id: ids.get(n.id)!,
          position: { x: n.position.x + 44, y: n.position.y + 44 },
          alias: undefined,
          assembly: undefined,
          portal: n.portal ? ids.get(n.portal) ?? n.portal : undefined,
          markedImage: n.markedImage ? ids.get(n.markedImage) : undefined,
          pendingChangeId: undefined,
          ghost: undefined,
          agentNotes: [],
          messages: undefined,
        })),
        upsertEdges: edges
          .filter((e) => ids.has(e.source) && ids.has(e.target))
          .map((e) => ({
            ...e,
            id: crypto.randomUUID(),
            source: ids.get(e.source)!,
            target: ids.get(e.target)!,
            pendingChangeId: undefined,
            ghost: undefined,
          })),
      },
    };
  }
  const moved = new Map<string, Point>();
  const cols = Math.ceil(Math.sqrt(picked.length));
  const dx = Math.max(...picked.map((n) => size(n).width)) + 36;
  const dy = Math.max(...picked.map((n) => size(n).height)) + 48;
  const axis = action === 'row' ? 'x' : 'y';
  picked.sort((a, b) => a.position[axis] - b.position[axis] || a.position.x - b.position.x);
  let x = left,
    y = top;
  picked.forEach((n, i) => {
    const at = { ...n.position };
    switch (action) {
      case 'left':
        at.x = left;
        break;
      case 'top':
        at.y = top;
        break;
      case 'row':
        at.x = x;
        at.y = top;
        x += size(n).width + 36;
        break;
      case 'column':
        at.x = left;
        at.y = y;
        y += size(n).height + 48;
        break;
      case 'grid':
        at.x = left + (i % cols) * dx;
        at.y = top + Math.floor(i / cols) * dy;
        break;
    }
    moved.set(n.id, at);
  });
  return { type: 'layout', positions: moveWithContents(nodes, moved) };
}

type View = { start: Point; end: Point };
type Footprint = Pick<BoardNode,'type'|'width'|'height'>;

// Each occupied rectangle excludes a range of top-left positions. At each
// candidate x, sweep the blocked y intervals once to find the closest gap.
export function place(nodes:BoardNode[], item:Footprint, view:View, preferred?:Point) {
  const {width,height}=size(item);
  const origin=preferred??{
    x:(view.start.x+view.end.x-width)/2,
    y:(view.start.y+view.end.y-height)/2,
  };
  const gap=32;
  const blocked=nodes.flatMap(n=>{
    const {x,y}=n.position;
    const d=size(n);
    // An explicit creation inside a frame can use its empty interior.
    if(n.type==='frame' && !n.folded && preferred && item.type!=='frame' &&
      origin.x>=x && origin.y>=y && origin.x+width<=x+d.width && origin.y+height<=y+d.height)return [];
    return [{left:x-width-gap,right:x+d.width+gap,top:y-height-gap,bottom:y+d.height+gap}];
  }).sort((a,b)=>a.top-b.top);
  function nearest(minX:number,minY:number,maxX:number,maxY:number) {
    if(maxX<minX||maxY<minY)return;
    const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(v,hi));
    const xs=new Set([clamp(origin.x,minX,maxX)]);
    for(const b of blocked) {
      if(b.bottom<=minY||b.top>=maxY)continue;
      if(b.right>=minX&&b.right<=maxX)xs.add(b.right);
      if(b.left>=minX&&b.left<=maxX)xs.add(b.left);
    }
    let best:Point|undefined;
    let distance=Infinity;
    for(const x of [...xs].sort((a,b)=>Math.abs(a-origin.x)-Math.abs(b-origin.x))){
      const dx=(x-origin.x)**2;
      if(dx>=distance)break;
      let start=minY;
      function gapUntil(end:number) {
        if(start>end)return;
        const y=clamp(origin.y,start,end);
        const score=dx+(y-origin.y)**2;
        if(score<distance){distance=score;best={x,y};}
      }
      for(const b of blocked){
        if(x<=b.left||x>=b.right||b.bottom<=start)continue;
        if(b.top>=maxY)break;
        gapUntil(b.top);
        start=Math.max(start,b.bottom);
        if(start>maxY)break;
      }
      gapUntil(maxY);
    }
    return best;
  }
  return nearest(view.start.x,view.start.y,view.end.x-width,view.end.y-height)
    ?? nearest(-Infinity,-Infinity,Infinity,Infinity)!;
}

// Only new items move. An assembly or a duplicate keeps its internal geometry.
export function placeCreated(graph:Graph,op:UiOp,view:View) {
  const batch=op.type==='edit';
  const items=batch?op.patch.upsertNodes:op.type==='addNode'?[op.node]:undefined;
  if(!items?.length || (!batch && (items[0].type==='ink'||items[0].type==='frame')))return;
  const existing=new Set(graph.nodes.map(n=>n.id));
  const added=items.filter(n=>!existing.has(n.id));
  if(!added.length)return;
  const x=Math.min(...added.map(n=>n.position.x));
  const y=Math.min(...added.map(n=>n.position.y));
  const width=Math.max(...added.map(n=>n.position.x+size(n).width))-x;
  const height=Math.max(...added.map(n=>n.position.y+size(n).height))-y;
  const type=added.some(n=>n.type==='frame')?'frame':added[0].type;
  const point=place(graph.nodes,{width,height,type},view,{x,y});
  for(const node of added){
    node.position={x:point.x+(node.position.x-x),y:point.y+(node.position.y-y)};
  }
  return {...point,width,height};
}

