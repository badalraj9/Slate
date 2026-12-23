import {useEffect,useRef,useState} from 'react';
import {useReactFlow,useStore,ViewportPortal,type Viewport} from '@xyflow/react';
import type {BoardState} from '../../shared/types';
import {size} from '../../shared/spatial';

export const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
export function Motion(){
 const flow=useReactFlow();
 const level=useStore(s=>s.transform[2]<.31?'map':s.transform[2]<.56?'summary':'detail');
 const root=useRef<HTMLSpanElement>(null);
 useEffect(()=>{
  const pane=root.current!.closest<HTMLElement>('.react-flow')!;
  pane.dataset.detail=level;
 },[level]);
 useEffect(()=>{
  const pane=root.current!.closest<HTMLElement>('.react-flow')!;
  let frame=0,target:Viewport|undefined,last=0;
  let pan:{x:number;y:number;t:number;vx:number;vy:number}|undefined;
  function stop(){cancelAnimationFrame(frame);frame=0;target=undefined;pan=undefined}
  function tick(now:number){
   frame=0;
   if(!target)return;
   const v=flow.getViewport(),k=1-Math.exp(-Math.max(5,now-last)/48);
   last=now;
   if(Math.abs(target.zoom-v.zoom)<.0002&&Math.hypot(target.x-v.x,target.y-v.y)<.25){
    void flow.setViewport(target);target=undefined;return;
   }
   void flow.setViewport({x:v.x+(target.x-v.x)*k,y:v.y+(target.y-v.y)*k,zoom:v.zoom+(target.zoom-v.zoom)*k});
   frame=requestAnimationFrame(tick);
  }
  function animate(v:Viewport){
   if(reduced()){void flow.setViewport(v);return}
   target=v;
   if(!frame){last=performance.now();frame=requestAnimationFrame(tick)}
  }
  function wheel(e:WheelEvent){
   if((e.target as Element).closest('.nowheel,textarea,input,.exploded,.react-flow__minimap')||!e.deltaY||e.buttons)return;
   e.preventDefault();e.stopPropagation();
   const v=target??flow.getViewport(),rect=pane.getBoundingClientRect();
   const x=e.clientX-rect.left,y=e.clientY-rect.top;
   const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?rect.height:1);
   const zoom=Math.min(2,Math.max(.04,v.zoom*Math.exp(-Math.max(-.42,Math.min(.42,delta*(e.ctrlKey?.009:.0017))))));
   animate({x:x+(v.x-x)*zoom/v.zoom,y:y+(v.y-y)*zoom/v.zoom,zoom});
  }
  function down(e:PointerEvent){
   stop();
   if(!pane.contains(e.target as Node)||e.button!==0||e.shiftKey||!(e.target as Element).matches('.react-flow__pane')||reduced())return;
   pan={x:e.clientX,y:e.clientY,t:e.timeStamp,vx:0,vy:0};
  }
  function move(e:PointerEvent){
   if(!pan)return;
   const dt=Math.max(5,e.timeStamp-pan.t);
   pan={x:e.clientX,y:e.clientY,t:e.timeStamp,vx:pan.vx*.5+(e.clientX-pan.x)*.5/dt,vy:pan.vy*.5+(e.clientY-pan.y)*.5/dt};
  }
  function up(e:PointerEvent){
   const p=pan;pan=undefined;
   if(!p||e.timeStamp-p.t>55||Math.hypot(p.vx,p.vy)<.38)return;
   const v=flow.getViewport(),k=Math.min(60,135/Math.hypot(p.vx,p.vy));
   animate({...v,x:v.x+p.vx*k,y:v.y+p.vy*k});
  }
  pane.addEventListener('wheel',wheel,{passive:false,capture:true});
  window.addEventListener('pointerdown',down,true);
  window.addEventListener('pointermove',move,true);
  window.addEventListener('pointerup',up);
  window.addEventListener('keydown',stop,true);
  window.addEventListener('pointercancel',stop);
  return ()=>{stop();pane.removeEventListener('wheel',wheel,true);window.removeEventListener('pointerdown',down,true);
   window.removeEventListener('pointermove',move,true);window.removeEventListener('pointerup',up);
   window.removeEventListener('keydown',stop,true);window.removeEventListener('pointercancel',stop)};
 },[flow]);
 return <span hidden ref={root}/>;
}

export function AgentCursor({board,pointer}:{board:BoardState;pointer?:string}){
 const [cursor,set]=useState<{x:number;y:number;name:string}|null>(null);
 const seen=useRef(board.changes.at(-1)?.changeId);
 useEffect(()=>{
  const change=board.changes.at(-1);
  const fresh=change&&change.changeId!==seen.current;
  seen.current=change?.changeId;
  if(!pointer&&!fresh){set(null);return;}
  const ids=pointer?[pointer]:[...new Set([...change!.affectedNodes,...change!.after.edges.flatMap(e=>[e.source,e.target])])];
  const current=new Map(board.graph.nodes.map(n=>[n.id,n]));
  const nodes=ids.map(id=>current.get(id)).filter(n=>!!n).slice(0,reduced()?1:4);
  const timers=nodes.map((n,i)=>window.setTimeout(()=>{
   const box=size(n);
   set({x:n.position.x+box.width*.65,y:n.position.y+box.height,name:pointer?'Agent':change!.author});
  },i*390));
  timers.push(window.setTimeout(()=>set(null),nodes.length*390+1600));
  return ()=>timers.forEach(clearTimeout);
 },[pointer,board.changes.at(-1)?.changeId]);
 const zoom=useStore(s=>cursor?s.transform[2]:1);
 return <ViewportPortal>{cursor&&<div className="agent-cursor" style={{transform:'translate('+cursor.x+'px,'+cursor.y+'px) scale('+1/zoom+')'}}>
 <svg viewBox="0 0 24 24" width="24" height="24"><path d="M2 2L21 15L13 16L8 23Z" fill="#6945e4" stroke="white" strokeWidth="1.5"/></svg><b>{cursor.name}</b></div>}</ViewportPortal>
}
