import { shapes, appearance, dimensions, type Shape as SymbolKind } from '../shared/shapes';
import { randomUUID } from 'node:crypto';
import { size } from '../shared/spatial';
import type { BoardState } from '../shared/types';

type Shape = 'rectangle' | 'sticky' | 'ellipse' | 'text' | 'frame';
type Item = { color?:string; alias?:string; shape?:SymbolKind; id:string; title:string; type:Shape; width:number; height:number; x:number; y:number };
type Group = { mode:'row'|'col'|'graph'; title:string; children:(Item|Group)[] };
type Link = { source:string; target:string; label:string };
type Block = { width:number; height:number; items:Item[] };

function shift(block:Block, x:number, y:number) {
  for (const item of block.items) { item.x += x; item.y += y; }
}

// Treat each sub-layout as a measured block so siblings never share a footprint.
function stack(blocks:Block[], horizontal:boolean): Block {
  const main = horizontal ? 'width' : 'height';
  const cross = horizontal ? 'height' : 'width';
  const gap = horizontal ? 180 : 84;
  const breadth = Math.max(...blocks.map(b=>b[cross]));
  let cursor = 0;
  for (const b of blocks) {
    const offset = (breadth - b[cross])/2;
    shift(b,horizontal ? cursor : offset,horizontal ? offset : cursor);
    cursor += b[main] + gap;
  }
  const length = cursor-gap;
  return {width:horizontal ? length : breadth,height:horizontal ? breadth : length,
    items:blocks.flatMap(b=>b.items)};
}

// Longest-path ranks put joins after every predecessor. Keep input order within a rank.
function layered(cards:Block[], links:Link[]) {
  const index = new Map(cards.map((c,i)=>[c.items[0].id,i]));
  const incoming = cards.map(()=>0), ranks = cards.map(()=>0);
  const next = cards.map(()=>[] as number[]);
  for (const edge of links) {
    const a = index.get(edge.source), b = index.get(edge.target);
    if (a === undefined || b === undefined) continue;
    incoming[b]++;
    next[a].push(b);
  }
  const ready = cards.map((_,i)=>i).filter(i=>!incoming[i]);
  for (const a of ready) for (const b of next[a]) {
    ranks[b] = Math.max(ranks[b],ranks[a]+1);
    if (--incoming[b] === 0) ready.push(b);
  }
  if (ready.length !== cards.length) throw Error('Cycle inside graph. Use explicit row and col groups for loops.');
  const layers:Block[][] = [];
  cards.forEach((card,i)=>(layers[ranks[i]] ??= []).push(card));
  return stack(layers.map(layer=>stack(layer,false)),true);
}

function measure(group:Group, links:Link[]): Block {
  if (!group.children.length) throw Error('Empty layout group: '+group.title);
  const blocks = group.children.map(child=>'mode' in child ? measure(child,links) :
    {width:child.width,height:child.height,items:[child]});
  const block = group.mode==='graph' ? layered(blocks,links) : stack(blocks,group.mode==='row');
  if (group.title) {
    shift(block,40,64);
    block.width += 80;
    block.height += 104;
    if (Math.max(block.width,block.height)>20000) throw Error('Frame too large. Split the layout.');
    block.items.unshift({id:randomUUID(),type:'frame',title:group.title,x:0,y:0,width:block.width,height:block.height});
  }
  return block;
}

export function layoutPlan(source:string, board:BoardState, namespace?:string) {
  const lines = source.trim().split(/\r?\n/).map(s=>s.trim());
  if (lines.length>200) throw Error('Maximum 200 lines');
  const [verb,side='right',anchor,...extra] = lines.shift()!.split(/\s+/);
  if (verb!=='layout' || !['right','below'].includes(side) || extra.length)
    throw Error('layout [right|below] [existing ID]');
  const root:Group = {mode:'col',title:'',children:[]};
  const groups = [root];
  const colors = new Map<string,string>();
  const aliases = new Map<string,string>();
  const pending: (Link & {line:number})[] = [];
  let count = 0;
  for (const [i,line] of lines.entries()) {
    if (!line) continue;
    const current = groups.at(-1)!;
    const [cmd] = line.split(/\s+/);
    const rest = line.slice(cmd.length).trim();
    const fail = (why:string)=>Error('Line '+(i+2)+': '+why);
    if (cmd==='row' || cmd==='col') {
      if (groups.length>8) throw fail('Maximum nesting depth is 8');
      const group:Group = {mode:cmd,title:rest,children:[]};
      groups.push(group);
      current.children.push(group);
      if (rest) count++;
    } else if (cmd==='end') {
      if (groups.length===1 || rest) throw fail('Unexpected end');
      groups.pop();
    } else if (cmd==='paint') {
      const [color,...keys]=rest.split(/\s+/);
      if(!/^#[0-9a-f]{6}$/i.test(color)||!keys.length)throw fail('paint #rrggbb a b');
      for(const key of keys){
        const id=aliases.get(key);
        if(!id)throw fail('Unknown local card '+key);
        colors.set(id,color);
      }
    } else if (cmd==='link' || cmd==='path') {
      const names = rest.split(/\s+/);
      if (names.length<2) throw fail('Expected two or more references');
      const label = cmd==='link' ? names.splice(2).join(' ') : 'Next';
      for (let k=1;k<names.length;k++) {
        if (++count>200) throw fail('Maximum 200 objects');
        pending.push({source:names[k-1],target:names[k],label,line:i+2});
      }
    } else {
      if (!['graph','sticky','ellipse','text',...shapes].includes(cmd))
        throw fail('Expected row, col, end, graph, box, sticky, ellipse, text, link or path');
      const group:Group = {mode:cmd==='graph'?'graph':'row',title:'',children:[]};
      current.children.push(group);
      for (const pair of rest.split('|')) {
        const split = pair.indexOf(':');
        const name = pair.slice(0,split).trim(), title = pair.slice(split+1).trim();
        if (split<1 || !/^[\w-]{1,64}$/.test(name) || !title) throw fail('Expected name:Title|name:Title');
        if (aliases.has(name)) throw fail('Duplicate name '+name);
        if (++count>200) throw fail('Maximum 200 objects');
        const id = randomUUID();
        aliases.set(name,id);
        if (cmd!=='box' && shapes.some(s=>s===cmd)){
          const shape=cmd as SymbolKind;
          group.children.push({id,title,...appearance(shape),...dimensions(shape),x:0,y:0});
          continue;
        }
        const type = cmd==='graph'||cmd==='box'?'rectangle':cmd as Shape;
        group.children.push({id,title,type,x:0,y:0,width:230,height:type==='sticky'?180:120});
      }
    }
    if (count>200) throw fail('Maximum 200 objects');
  }
  if (groups.length!==1) throw Error('Missing end for row or col');
  const nodes = board.graph.nodes;
  const existing = new Map(nodes.map(n=>[n.id,n]));
  for(const n of nodes)if(n.alias)existing.set(n.alias,n);
  const links = pending.map(({source,target,label,line})=>{
    const resolve = (name:string)=>{
      const id = name.startsWith('@') ? existing.get(name.slice(1))?.id : aliases.get(name);
      if (!id) throw Error('Line '+line+': Unknown reference '+name);
      return id;
    };
    if (source.startsWith('@') && target.startsWith('@')) throw Error('Link at least one new card');
    return {source:resolve(source),target:resolve(target),label};
  });
  const block = measure(root,links);
  for(const item of block.items)if(colors.has(item.id))item.color=colors.get(item.id);
  if(namespace){
    const names=new Map([...aliases].map(([key,id])=>[id,namespace+'.'+key]));
    for(const item of block.items){
      const name=names.get(item.id);
      if(!name)continue;
      if(existing.has(name))throw Error('Alias already in use: '+name);
      item.alias=name;
    }
  }
  const selected = anchor ? nodes.filter(n=>n===existing.get(anchor.replace(/^@/,''))) : nodes.filter(n=>board.focus?.includes(n.id));
  if (anchor && !selected.length) throw Error('Unknown layout anchor '+anchor);
  const refs = selected.length ? selected : nodes;
  let x = 0, y = 0;
  if (refs.length) {
    x = Math.min(...refs.map(n=>n.position.x));
    y = Math.min(...refs.map(n=>n.position.y));
    if (side==='right') x = Math.max(...refs.map(n=>n.position.x+size(n).width))+140;
    else y = Math.max(...refs.map(n=>n.position.y+size(n).height))+140;
    // Move past each obstruction once, leaving space for frame captions.
    const axis = side==='right'?'x':'y';
    for (const n of [...nodes].sort((a,b)=>a.position[axis]-b.position[axis])) {
      const right = n.position.x+size(n).width, bottom = n.position.y+size(n).height;
      if (x+block.width+60<=n.position.x || x>=right+60 ||
          y+block.height+60<=n.position.y || y>=bottom+60) continue;
      if (side==='right') x=right+140;
      else y=bottom+140;
    }
  }
  shift(block,x,y);
  return {items:block.items,links};
}
