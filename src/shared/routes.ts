import {labelSize} from './fit';
import {getBezierPath,getSmoothStepPath,Position} from '@xyflow/react';
import type {BoardNode,BoardEdge,Graph,Point} from './types';
import {size} from './spatial';

type Box = {id:string;x:number;y:number;r:number;b:number};
export function box(n:BoardNode):Box {
  const {x,y}=n.position;
  return {id:n.id,x,y,r:x+size(n).width,b:y+size(n).height};
}
type Segment = [Point,Point];
const length=(a:Point,b:Point)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
const side=(a:Point,b:Point,c:Point)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
export function crosses([a,b]:Segment,[c,d]:Segment) {
  return side(a,b,c)*side(a,b,d)<0 && side(c,d,a)*side(c,d,b)<0;
}
export function hits([a,b]:Segment,r:Box,pad=0) {
  if(Math.max(a.x,b.x)<=r.x-pad||Math.min(a.x,b.x)>=r.r+pad||
     Math.max(a.y,b.y)<=r.y-pad||Math.min(a.y,b.y)>=r.b+pad)return false;
  if(a.x===b.x||a.y===b.y)return true;
  const x=(r.x+r.r)/2,y=(r.y+r.b)/2;
  return Math.abs(side(a,b,{x,y}))<Math.abs(b.x-a.x)*((r.b-r.y)/2+pad)+Math.abs(b.y-a.y)*((r.r-r.x)/2+pad);
}
function overlap([a,b]:Segment,[c,d]:Segment) {
  const vertical=a.x===b.x && c.x===d.x && Math.abs(a.x-c.x)<7;
  const horizontal=a.y===b.y && c.y===d.y && Math.abs(a.y-c.y)<7;
  if(!vertical&&!horizontal)return 0;
  const k=vertical?'y':'x';
  return Math.max(0,Math.min(Math.max(a[k],b[k]),Math.max(c[k],d[k]))-
    Math.max(Math.min(a[k],b[k]),Math.min(c[k],d[k])));
}
function segments(points:Point[]):Segment[]{
  return points.slice(1).map((p,i):Segment=>[points[i],p]).filter(([a,b])=>length(a,b)>.001);
}
function ports(r:Box) {
  const x=(r.x+r.r)/2,y=(r.y+r.b)/2;
  return {
    right:[{x:r.r,y},{x:r.r+24,y}],
    left:[{x:r.x,y},{x:r.x-24,y}],
    bottom:[{x,y:r.b},{x,y:r.b+24}],
    top:[{x,y:r.y},{x,y:r.y-24}],
  };
}
export type Drawing = {segments:Segment[]; label:Point; svg?:string; fallback?:boolean};
const point=(a:Point,b:Point,t=.5)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
// Store offset from midpoint so the bend travels with both endpoints.
export function bent(start:Point,end:Point,offset:Point,a?:Box,b?:Box):Drawing{
  const mid=point(start,end),via={x:mid.x+offset.x,y:mid.y+offset.y};
  const facing=(r:Box,original:Point)=>{
    const sides=Object.values(ports(r)).map(p=>p[0]);
    return sides.filter(p=>!hits([p,via],r)).sort((u,v)=>length(u,via)-length(v,via))[0]??original;
  };
  if(a)start=facing(a,start);
  if(b)end=facing(b,end);
  return {segments:[[start,via],[via,end]],label:point(via,end,.38),
    svg:'M'+start.x+' '+start.y+' L'+via.x+' '+via.y+' L'+end.x+' '+end.y};
}
function fixed(e:BoardEdge,a:Box,b:Box):Drawing {
  const start=ports(a)[e.sourcePort??'right'][0],end=ports(b)[e.targetPort??'left'][0];
  if(e.bend)return bent(start,end,e.bend,a,b);
  if(e.route==='straight')return {segments:[[start,end]],label:point(start,end)};
  const fn=e.route==='elbow'?getSmoothStepPath:getBezierPath;
  const [path,x,y]=fn({sourceX:start.x,sourceY:start.y,targetX:end.x,targetY:end.y,
    sourcePosition:e.sourcePort==='bottom'?Position.Bottom:Position.Right,
    targetPosition:e.targetPort==='top'?Position.Top:Position.Left});
  const pts=[start];
  // Sample React Flow's absolute cubic and quadratic curves for diagnostics.
  for(const match of path.matchAll(/([LCQ])([^MLCQ]+)/g)){
    const values=match[2].trim().split(/[ ,]+/).map(Number);
    const ctrl=[pts.at(-1)!];
    for(let i=0;i+1<values.length;i+=2)ctrl.push({x:values[i],y:values[i+1]});
    const steps=match[1]==='L'?1:match[1]==='Q'?5:41;
    for(let i=1;i<=steps;i++){
      let row=ctrl;
      while(row.length>1)row=row.slice(1).map((v,j)=>point(row[j],v,i/steps));
      pts.push(row[0]);
    }
  }
  if(pts.length===1)pts.push(end);
  return {segments:segments(pts),label:{x,y}};
}
function clean(points:Point[]) {
  const out:Point[]=[];
  for(const p of points){
    const a=out.at(-2),b=out.at(-1);
    if(b && length(b,p)<.001)continue;
    if(a&&b&&side(a,b,p)===0){
      if(length(a,p)<length(a,b)+length(b,p)-.001)return [];
      out.pop();
    }
    out.push(p);
  }
  return out;
}
function choose(e:BoardEdge,a:Box,b:Box,boxes:Box[],used:Segment[],labels:Box[]):Drawing {
  const from=ports(a),to=ports(b);
  const starts=e.sourcePort?[from[e.sourcePort]]:Object.values(from);
  const ends=e.targetPort?[to[e.targetPort]]:[to.left,to.right,to.top,to.bottom];
  const direct=length(from.left[0],to.left[0]);
  const nearby=boxes.filter(r=>r.r>=Math.min(a.x,b.x)-350&&r.x<=Math.max(a.r,b.r)+350&&
    r.b>=Math.min(a.y,b.y)-350&&r.y<=Math.max(a.b,b.b)+350);
  let best=Infinity, winner:Drawing|undefined;
  const xs=new Set<number>(),ys=new Set<number>();
  for(const r of nearby){xs.add(r.x-22);xs.add(r.r+22);ys.add(r.y-22);ys.add(r.b+22);}
  const lanes=(set:Set<number>,mid:number)=>[...set].sort((u,v)=>Math.abs(u-mid)-Math.abs(v-mid)).slice(0,28);
  const xx=lanes(xs,(a.x+b.r)/2),yy=lanes(ys,(a.y+b.b)/2);
  const {half,h}=labelSize(e);
  function consider(raw:Point[]) {
    const pts=clean(raw);
    if(pts.length<2)return;
    const lines=segments(pts);
    let cost=(lines.length-1)*36;
    for(const [u,v] of lines)cost+=length(u,v);
    if(cost>=best)return;
    for(const line of lines){
      for(const r of nearby)if(hits(line,r,r===a||r===b?0:10)){
        cost+=1e6;
        if(cost>=best)return;
      }
      for(const old of used){
        cost+=crosses(line,old)?760:overlap(line,old)*4;
        if(cost>=best)return;
      }
      for(const r of labels)if(hits(line,r))cost+=150;
    }
    if(cost>=best)return;
    let penalty=Infinity,label=pts[0];
    for(const [u,v] of lines){
      const span=length(u,v);
      for(const t of [.5,.35,.65,.2,.8]){
        const p=point(u,v,t);
        const rect={id:e.id,x:p.x-half,r:p.x+half,y:p.y-h,b:p.y+h};
        let n=(span<(u.x===v.x?42:half*2+8)?75:0)+Math.abs(.5-t)*15-Math.min(span,500)*.01;
        for(const r of nearby)if(rect.x<r.r&&rect.r>r.x&&rect.y<r.b&&rect.b>r.y)n+=750;
        for(const r of labels)if(rect.x<r.r&&rect.r>r.x&&rect.y<r.b&&rect.b>r.y)n+=600;
        if(n<penalty){penalty=n;label=p;}
      }
    }
    if(cost+penalty<best){
      best=cost+penalty;
      winner={segments:lines,label,svg:pts.map((p,i)=>(i?'L':'M')+p.x+' '+p.y).join(' ')};
    }
  }
  for(const [s,p] of starts)for(const [t,q] of ends){
    if(length(s,t)>=best)continue;
    consider([s,p,{x:p.x,y:q.y},q,t]);
    consider([s,p,{x:q.x,y:p.y},q,t]);
    if(best<direct*.4)continue;
    for(const x of [(p.x+q.x)/2,...xx])consider([s,p,{x,y:p.y},{x,y:q.y},q,t]);
    for(const y of [(p.y+q.y)/2,...yy])consider([s,p,{x:p.x,y},{x:q.x,y},q,t]);
  }
  return winner??{...fixed(e,a,b),fallback:true};
}
export function routeGraph(graph:Graph,legacy=false) {
  const nodes=new Map(graph.nodes.map(n=>[n.id,box(n)]));
  const boxes=graph.nodes.filter(n=>n.type!=='frame'&&n.type!=='ink').map(n=>nodes.get(n.id)!);
  const result=new Map<string,Drawing>(),used:Segment[]=[],labels:Box[]=[];
  const auto=(e:BoardEdge)=>!legacy&&!e.bend&&(!e.route||e.route==='auto');
  const distances=new Map(graph.edges.map(e=>{
    const a=nodes.get(e.source),b=nodes.get(e.target);
    return [e.id,a&&b?length(a,b):0];
  }));
  const order=[...graph.edges].sort((a,b)=>Number(auto(a))-Number(auto(b))||distances.get(a.id)!-distances.get(b.id)!);
  for(const e of order){
    const a=nodes.get(e.source),b=nodes.get(e.target);
    if(!a||!b)continue;
    const d=auto(e)&&e.source!==e.target&&graph.edges.length<=250&&boxes.length<=400?
      choose(e,a,b,boxes,used,labels):fixed(e,a,b);
    result.set(e.id,d);
    used.push(...d.segments);
    const {half,h}=labelSize(e);
    const clear=(p:Point)=>![...boxes,...labels].some(r=>p.x-half<r.r+3&&p.x+half>r.x-3&&p.y-h<r.b+3&&p.y+h>r.y-3);
    if(!legacy&&d.segments.length&&!clear(d.label)){
      const candidates=d.segments.flatMap(([a,b])=>[.5,.25,.75,.12,.88].map(t=>point(a,b,t)))
        .sort((a,b)=>length(a,d.label)-length(b,d.label));
      const better=candidates.find(clear);
      if(better)d.label=better;
    }
    const {x,y}=d.label;
    labels.push({id:e.id,x:x-half,r:x+half,y:y-h,b:y+h});
  }
  // Revisit conflicted routes after later links have claimed their lanes.
  if(!legacy&&order.length<=90&&boxes.length<=180){
    let budget=10;
    for(const e of order){
      const current=result.get(e.id);
      if(!budget||!auto(e)||!current?.svg)continue;
      const rest=[...result].filter(([id])=>id!==e.id).map(([,d])=>d);
      const other=rest.flatMap(d=>d.segments);
      const count=(d:Drawing)=>d.segments.reduce((n,line)=>n+other.filter(l=>crosses(line,l)).length,0);
      const conflicts=count(current);
      if(!conflicts)continue;
      budget--;
      const obstacles=labels.filter(r=>r.id!==e.id);
      const replacement=choose(e,nodes.get(e.source)!,nodes.get(e.target)!,boxes,other,obstacles);
      if(!replacement.svg||count(replacement)>=conflicts||replacement.segments.some(l=>boxes.some(r=>hits(l,r))))continue;
      result.set(e.id,replacement);
      const {half,h}=labelSize(e),{x,y}=replacement.label;
      const label=labels.find(r=>r.id===e.id);
      if(label)Object.assign(label,{x:x-half,r:x+half,y:y-h,b:y+h});
    }
  }
  return result;
}
