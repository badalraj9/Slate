import { expect, it } from 'vitest';
import { duplicate, fitFrame,makeShape,spawnShape,ancestors } from '../src/shared/creative';
import { shapes } from '../src/shared/shapes';
import { uiOpSchema } from '../src/shared/schema';
import { applyUiOp } from '../src/server/store';
import { routeAround } from '../src/ui/routing';
import { heldShape } from '../src/ui/stroke';
import { layoutPlan } from '../src/server/layoutPlan';
import type { BoardState } from '../src/shared/types';
function fixture():BoardState{
  const a=makeShape('database',{x:160,y:140});
  const b=makeShape('server',{x:460,y:140});
  const frame={...makeShape('box',{x:0,y:0}),type:'frame' as const,position:{x:0,y:0},width:620,height:310,assembly:true};
  return {schemaVersion:1,revision:1,mode:'review',boardId:'t',name:'Test',updatedAt:'',changes:[],
    graph:{nodes:[frame,a,b],edges:[{id:'e',label:'Query',source:a.id,target:b.id,locked:false}],assets:{}}};
}
it('supports the same shapes in picker, persisted data, and the agent layout engine',()=>{
  const b=fixture();
  for(const key of shapes){
    const node=makeShape(key,{x:0,y:0});
    expect(uiOpSchema.parse({type:'addNode',node})).toMatchObject({node:{shape:key}});
    const item=layoutPlan('layout\n'+key+' a:Test',b).items[0];
    expect(item.type).toBe(node.type);
    if(key!=='box')expect(item.shape).toBe(key);
  }
});
it('inserts a step atomically while retaining the first label and endpoint',()=>{
  const b=fixture(),old=b.graph.edges[0], n=makeShape('diamond',{x:320,y:180});
  applyUiOp(b,uiOpSchema.parse(spawnShape(b.graph,n,{split:'e'})));
  expect(b.graph.edges).toMatchObject([{source:old.source,target:n.id,label:'Query'},{source:n.id,target:old.target}]);
  b.graph.edges[0].locked=true;
  expect(()=>spawnShape(b.graph,n,{split:'e'})).toThrow();
});
it('creates vertical links from either end',()=>{
  const b=fixture(), n=makeShape('queue',{x:200,y:-130});
  applyUiOp(b,uiOpSchema.parse(spawnShape(b.graph,n,{vertical:true,from:b.graph.nodes[1].id,reverse:true})));
  expect(b.graph.edges.at(-1)).toMatchObject({source:n.id,target:b.graph.nodes[1].id,sourcePort:'bottom',targetPort:'top'});
});
it('fits frames, clones contents with internal links, and keeps the master unique',()=>{
  const b=fixture(),frame=b.graph.nodes[0];
  applyUiOp(b,uiOpSchema.parse(fitFrame(b.graph,frame,true)));
  const copy=duplicate(b.graph,new Set([frame.id]),{x:1000,y:0});
  applyUiOp(b,uiOpSchema.parse({type:'edit',patch:copy}));
  const [cloned,a,c]=b.graph.nodes.slice(3);
  expect(cloned.assembly).toBeUndefined();
  expect(ancestors(b.graph.nodes).get(a.id)).toEqual([cloned.id]);
  expect(b.graph.edges[1]).toMatchObject({source:a.id,target:c.id});
});
it('routes past a central obstacle',()=>{
  const [path,x,y]=routeAround({x:0,y:50},{x:500,y:50},[{x:190,y:0,width:120,height:100}]);
  expect(path).toContain('M0 50');
  expect(x).toBe(250);
  expect(y<0||y>100).toBe(true);
});
it('recognizes closed shapes without snapping a partial stroke',()=>{
  const ring=Array.from({length:65},(_,i)=>({x:Math.sin(i*Math.PI/32)*60,y:Math.cos(i*Math.PI/32)*48}));
  expect(heldShape(ring)?.kind).toBe('ring');
  expect(heldShape(ring.slice(0,32))).toBeUndefined();
  const box=ring.map(({x,y})=>{const m=Math.max(Math.abs(x),Math.abs(y));return {x:x*60/m,y:y*60/m}});
  expect(heldShape(box)?.kind).toBe('box');
});
it('grows a frame around an overlapping child but lets it leave',()=>{
  const b=fixture(), [frame,a]=b.graph.nodes;
  frame.autoGrow=true;
  applyUiOp(b,{type:'layout',positions:{[a.id]:{x:480,y:100}}});
  expect(frame.width).toBeGreaterThan(690);
  const width=frame.width;
  applyUiOp(b,{type:'layout',positions:{[a.id]:{x:900,y:100}}});
  expect(frame.width).toBe(width);
});
it('only straightens arrows when the head crosses both sides of the shaft',()=>{
  const points=[{x:0,y:0},{x:50,y:0},{x:100,y:0},{x:80,y:-12},{x:98,y:0},{x:81,y:13}];
  expect(heldShape(points)).toEqual({kind:'arrow',points:[points[0],points[2]]});
  expect(heldShape(points.slice(0,5))).toBeUndefined();
});
it('switches selected diagram shapes without altering frames or connections',()=>{
  const b=fixture();
  const [frame,a,c]=b.graph.nodes;
  const before=structuredClone(b.graph.edges);
  for(const outline of [true,false]){
    applyUiOp(b,uiOpSchema.parse({type:'fill',ids:[a.id,c.id,frame.id],outline}));
    expect([a.outline,c.outline]).toEqual([outline,outline]);
    expect(frame.outline).toBeUndefined();
    expect(b.graph.edges).toEqual(before);
  }
});
