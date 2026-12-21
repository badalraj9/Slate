import {fitLabel} from '../shared/fit';
import {randomUUID} from 'node:crypto';
import {ancestors} from '../shared/creative';
import {patchSchema} from '../shared/schema';
import type {Graph} from '../shared/types';
import {ValidationError} from './store';

export function editPlan(graph:Graph,plan:string){
  const paths=ancestors(graph.nodes);
  const nodes=structuredClone(graph.nodes),edges=structuredClone(graph.edges);
  const touched=new Set<string>(),links=new Set<string>(),removed=new Set<string>(),cut=new Set<string>();
  function fail(reason:string):never{throw new ValidationError(reason)}
  function node(key:string){
    const found=nodes.filter(n=>n.id===key||n.alias===key.replace(/^@/,''));
    if(found.length!==1||removed.has(found[0].id))return fail('Unknown or removed node '+key);
    return found[0];
  }
  for(const line of plan.trim().split(/\r?\n/)){
    const [op,key,...args]=line.trim().split(/\s+/);
    if(!op)continue;
    if(!key)fail('Missing target');
    const [a,b]=args;
    if(op==='connect'){
      if(!a)fail('Missing destination');
      const id=randomUUID();
      edges.push({id,source:node(key).id,target:node(a).id,label:args.slice(1).join(' '),locked:false});
      links.add(id);continue;
    }
    if(['unlink','route','label','rewire'].includes(op)){
      const e=edges.find(e=>e.id===key&&!cut.has(key))??fail('Unknown edge '+key);
      if(op==='unlink'&&!args.length)cut.add(key);
      else if(op==='route'&&args.length===1)e.route=a as typeof e.route;
      else if(op==='label')e.label=args.join(' ');
      else if(op==='rewire'&&args.length===2){e.source=node(a).id;e.target=node(b).id}
      else fail('Invalid edge command');
      links.add(key);continue;
    }
    const n=node(key);
    const group=nodes.filter(v=>v===n||paths.get(v.id)?.includes(n.id));
    if(op==='remove'&&(args.length===0||(a==='cascade'&&args.length===1))){
      if(group.length>1&&!a)fail('Use cascade for a container');
      for(const v of group)removed.add(v.id);
    }else if(op==='move'&&args.length===2&&args.every(x=>Number.isFinite(Number(x)))){
      for(const v of group){
        v.position={x:v.position.x+Number(a),y:v.position.y+Number(b)};
        touched.add(v.id);
      }
    }else if(op==='resize'&&args.length===2){n.width=Number(a);n.height=Number(b)}
    else if(op==='rename'&&a)n.title=args.join(' ');
    else if(op==='board'&&args.length===1)n.linkedBoard=a;
    else if(op==='paint'&&args.length===1)n.color=a;
    else if(op==='fill'&&args.length===1&&['on','off'].includes(a))n.outline=a==='off';
    else fail('Invalid edit '+line);
    touched.add(n.id);
  }
  for(const e of edges)if(links.has(e.id)&&!cut.has(e.id)&&(removed.has(e.source)||removed.has(e.target)))fail('Edited link would be deleted');
  for(const n of nodes)if(touched.has(n.id)&&!removed.has(n.id))fitLabel(n);
  return patchSchema.parse({upsertNodes:nodes.filter(n=>touched.has(n.id)&&!removed.has(n.id)),
    upsertEdges:edges.filter(e=>links.has(e.id)&&!cut.has(e.id)),removeNodeIds:[...removed],removeEdgeIds:[...cut]});
}
