import { arrange, membership } from './layout';
import { size } from './spatial';
import { appearance, dimensions, names, type Shape } from './shapes';
import type { BoardEdge, BoardNode, Graph, Point, UiOp } from './types';

export function makeShape(shape:Shape, center:Point):BoardNode {
  const {width,height}=dimensions(shape);
  return {id:crypto.randomUUID(),...appearance(shape),width,height,title:names[shape],
    position:{x:center.x-width/2,y:center.y-height/2},locked:false,status:'todo',
    agentNotes:[],humanNotes:'',fileAnchors:[]};
}
export type Spawn = {from?:string; reverse?:boolean; vertical?:boolean; split?:string};
export function spawnShape(graph:Graph,node:BoardNode,at:Spawn={}):UiOp {
  const makeEdge = (source:string,target:string):BoardEdge=>({
    id:crypto.randomUUID(),source,target,locked:false,label:'Next',
  });
  if(at.split){
    const edge=graph.edges.find(e=>e.id===at.split);
    if(!edge || edge.locked || edge.pendingChangeId) throw Error('Choose an unlocked, reviewed connection');
    const next = {...makeEdge(node.id,edge.target),route:edge.route,dashed:edge.dashed,targetPort:edge.targetPort};
    return {type:'edit',patch:{upsertNodes:[node],upsertEdges:[
      {...edge,target:node.id,targetPort:undefined},next
    ]}};
  }
  if(!at.from)return {type:'addNode',node};
  const edge=at.reverse?makeEdge(node.id,at.from):makeEdge(at.from,node.id);
  if(at.vertical){edge.sourcePort='bottom';edge.targetPort='top';}
  return {type:'edit',patch:{upsertNodes:[node],upsertEdges:[edge]}};
}

export function duplicate(graph:Graph,selected:Set<string>,offset:Point) {
  const op = arrange(graph,selected,'duplicate');
  if(op.type!=='edit') throw Error('Cannot duplicate');
  for(const n of op.patch.upsertNodes??[]) {
    n.position.x+=offset.x-44;
    n.position.y+=offset.y-44;
  }
  return op.patch;
}
export function ancestors(nodes:BoardNode[]) {
  const parents=membership(nodes);
  for(const n of nodes) if(n.markedImage && n.type==='ink' && nodes.some(v=>v.id===n.markedImage && v.type==='asset')) parents.set(n.id,n.markedImage);
  const paths=new Map<string,string[]>();
  for(const n of nodes){
    const path:string[]=[];
    let p=parents.get(n.id);
    while(p && !path.includes(p)){path.unshift(p);p=parents.get(p);}
    paths.set(n.id,path);
  }
  return paths;
}

export function fitFrame(graph:Graph,frame:BoardNode,grid=false):UiOp {
  const parents=membership(graph.nodes);
  const children=graph.nodes.filter(n=>parents.get(n.id)===frame.id && !n.markedImage);
  if(!children.length)throw Error('Place items inside the frame first');
  const ops=grid?arrange(graph,new Set(children.map(n=>n.id)),'grid'):undefined;
  const positions=ops?.type==='layout'?ops.positions:{};
  const updated = graph.nodes.map(n=>({...n,position:positions[n.id]??n.position}));
  const members=updated.filter(n=>parents.get(n.id)===frame.id);
  const x=Math.min(...members.map(n=>n.position.x))-34,y=Math.min(...members.map(n=>n.position.y))-58;
  const width=Math.max(...members.map(n=>n.position.x+size(n).width))-x+34;
  const height=Math.max(...members.map(n=>n.position.y+size(n).height))-y+34;
  return {type:'edit',patch:{upsertNodes:[
    ...updated.filter(n=>Object.hasOwn(positions,n.id)),
    {...frame,position:{x,y},width,height},
  ]}};
}

// Expand eligible frames around direct children that are still centered inside.
// Once the center crosses the boundary a card can be dragged out normally.
export function growFrames(nodes:BoardNode[], changed:Set<string>) {
  if(!nodes.some(n=>n.type==='frame' && n.autoGrow))return;
  const tree=ancestors(nodes);
  const frames=nodes.filter(n=>n.type==='frame' && n.autoGrow && !n.folded)
    .sort((a,b)=>tree.get(b.id)!.length-tree.get(a.id)!.length);
  for(const frame of frames){
    const children=nodes.filter(n=>changed.has(n.id)&&tree.get(n.id)?.at(-1)===frame.id);
    if(!children.length)continue;
    const x=Math.min(frame.position.x,...children.map(c=>c.position.x-34));
    const y=Math.min(frame.position.y,...children.map(c=>c.position.y-58));
    const right=Math.max(frame.position.x+size(frame).width,...children.map(c=>c.position.x+size(c).width+34));
    const bottom=Math.max(frame.position.y+size(frame).height,...children.map(c=>c.position.y+size(c).height+34));
    frame.position={x,y};frame.width=right-x;frame.height=bottom-y;
    changed.add(frame.id);
  }
}
