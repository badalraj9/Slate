import {labelSize,fitLabel} from './fit';
import type {BoardState} from './types';
import {membership} from './layout';
import {box,routeGraph,crosses,hits} from './routes';

export function validateBoard(board:BoardState,limit=3,legacy=false) {
  const {graph,revision}=board;
  const {nodes,edges}=graph;
  const ids=new Map(nodes.map(n=>[n.id,n]));
  const frames=nodes.filter(n=>n.type==='frame').length;
  const degree=new Set<string>();
  const details:Record<string,string[]>={};
  function issue(kind:string,value:string){
    if(limit && (details[kind]??=[]).length<limit)details[kind].push(value);
  }
  let broken=0;
  for(const e of edges){
    if(!ids.has(e.source)||!ids.has(e.target)){broken++;issue('broken',e.label.slice(0,40));continue;}
    degree.add(e.source);degree.add(e.target);
  }
  const cards=nodes.filter(n=>n.type!=='frame'&&n.type!=='ink');
  const isolated=cards.filter(n=>!degree.has(n.id));
  for(const n of isolated.slice(0,limit))issue('isolated',n.title.slice(0,40));
  const risk=cards.filter(n=>fitLabel({...n}));
  for(const n of risk.slice(0,limit))issue('text',n.title.slice(0,40));
  const stats={textFitRisks:risk.length,revision,nodes:nodes.length,edges:edges.length,frames,broken,isolated:isolated.length};
  if(nodes.length>1500||edges.length>250||cards.length>400)
    return {...stats,geometry:'skipped: limit 1500 nodes, 400 cards or 250 edges',details};
  const parents=membership(nodes);
  const boxes=nodes.filter(n=>n.type!=='ink').map(box);
  const name=(id:string)=>ids.get(id)?.title.slice(0,32)??id.slice(0,32);
  let overlaps=0,containment=0,obstructed=0,crossings=0,labelOverlaps=0;
  const intersects=(a:ReturnType<typeof box>,b:ReturnType<typeof box>)=>a.x<b.r&&a.r>b.x&&a.y<b.b&&a.b>b.y;
  for(const [i,a] of boxes.entries()){
    const parent=parents.get(a.id);
    if(parent){
      const f=box(ids.get(parent)!);
      if(a.x<f.x||a.y<f.y||a.r>f.r||a.b>f.b){containment++;issue('containment',name(a.id));}
    }
    for(let j=0;j<i;j++){
      const b=boxes[j];
      if(parents.get(b.id)===parent&&intersects(a,b)){
        overlaps++;issue('overlap',name(a.id)+' / '+name(b.id));
      }
    }
  }
  const routes=routeGraph(graph,legacy);
  const labels:ReturnType<typeof box>[]=[];
  const obstacles=cards.map(box);
  for(const [i,e] of edges.entries()){
    const d=routes.get(e.id);
    if(!d)continue;
    const hit=obstacles.find(r=>r.id!==e.source&&r.id!==e.target&&d.segments.some(l=>hits(l,r)));
    const key='#'+(i+1)+' '+e.label.slice(0,28);
    if(hit){obstructed++;issue('obstructed',key+' / '+name(hit.id));}
    const {x,y}=d.label,{half:h,h:height}=labelSize(e);
    const label={id:e.id,x:x-h,r:x+h,y:y-height,b:y+height};
    if(labels.some(r=>intersects(label,r))||obstacles.some(r=>intersects(label,r))){
      labelOverlaps++;issue('labels',key);
    }
    labels.push(label);
    for(let j=0;j<i;j++){
      const other=routes.get(edges[j].id);
      if(other&&d.segments.some(l=>other.segments.some(o=>crosses(l,o)))){
        crossings++;issue('crossings',key+' / #'+(j+1));
      }
    }
  }
  return {...stats,overlaps,containment,obstructed,crossings,estimatedLabelOverlaps:labelOverlaps,
    details:Object.keys(details).length?details:undefined};
}
