import {useEffect,useRef,type PointerEvent} from 'react';
import {useReactFlow} from '@xyflow/react';
import {useBoardActions} from '../context';
import type {BoardFlowNode,BoardFlowEdge} from '../types';
import type {Point} from '../../shared/types';
import {markPath} from '../stroke';

const radius=11;
type Target={id:string; el:HTMLElement; path:Path2D; origin:Point; bounds:DOMRect};
export function Eraser({done}:{done:()=>void}){
  const flow=useReactFlow<BoardFlowNode,BoardFlowEdge>();
  const {commit}=useBoardActions();
  const gesture=useRef<{last:Point; targets:Target[];hits:Set<string>}>();
  const cursor=useRef<SVGCircleElement>(null);
  const context=useRef<CanvasRenderingContext2D|null>(null);
  function cancel(){
    gesture.current?.targets.forEach(t=>t.el.classList.remove('erase-hit'));
    gesture.current=undefined;
  }
  useEffect(()=>cancel,[]);
  function down(e:PointerEvent<SVGSVGElement>){
    if(!e.isPrimary||e.button!==0)return;
    cancel();
    const ctx=context.current??=document.createElement('canvas').getContext('2d');
    if(!ctx)return;
    ctx.lineWidth=3+2*radius/flow.getZoom();
    ctx.lineCap='round';
    ctx.lineJoin='round';
    const connected=new Set(flow.getEdges().flatMap(edge=>[edge.source,edge.target]));
    const targets:Target[]=[];
    for(const {id,data,position} of flow.getNodes()){
      if(data.type!=='ink'||data.locked||data.pendingChangeId||connected.has(id)||!data.points?.length)continue;
      const el=document.querySelector<HTMLElement>('.react-flow__node[data-id="'+CSS.escape(id)+'"]');
      const path=el?.querySelector('svg path');
      if(el&&path)targets.push({id,el,path:new Path2D(markPath(data.points,data.markKind)),origin:position,bounds:path.getBoundingClientRect()});
    }
    gesture.current={last:{x:e.clientX,y:e.clientY},targets,hits:new Set()};
    e.currentTarget.setPointerCapture(e.pointerId);
    sweep(e);
  }
  function sweep(e:PointerEvent<SVGSVGElement>){
    if(!e.isPrimary)return;
    const x=e.clientX,y=e.clientY;
    cursor.current?.setAttribute('cx',String(x));
    cursor.current?.setAttribute('cy',String(y));
    const g=gesture.current;
    if(!g)return;
    const a=g.last,dx=x-a.x,dy=y-a.y;
    const steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)/5));
    const margin=radius+4;
    for(let i=1;i<=steps;i++){
      const p={x:a.x+dx*i/steps,y:a.y+dy*i/steps};
      const local=flow.screenToFlowPosition(p);
      for(const t of g.targets){
        const b=t.bounds;
        if(g.hits.has(t.id)||p.x<b.left-margin||p.x>b.right+margin||p.y<b.top-margin||p.y>b.bottom+margin)continue;
        if(context.current!.isPointInStroke(t.path,local.x-t.origin.x,local.y-t.origin.y)){
          g.hits.add(t.id);
          t.el.classList.add('erase-hit');
        }
      }
    }
    g.last={x,y};
  }
  function up(e:PointerEvent<SVGSVGElement>){
    if(!gesture.current||!e.isPrimary)return;
    sweep(e);
    const ids=[...gesture.current.hits];
    const hits=gesture.current.targets.filter(t=>gesture.current!.hits.has(t.id));
    gesture.current=undefined;
    if(!ids.length)return;
    void commit({type:'edit',patch:{removeNodeIds:ids}}).finally(()=>{
      hits.forEach(t=>t.el.classList.remove('erase-hit'));
    });
  }
  return <>
    <div className="pen-options swatches erase-tools">
      <span title="Locked, linked and pending marks are protected">Erase ink</span>
      <button className="finish" onClick={done}>Done</button>
    </div>
    <svg className="drawing erase-surface" aria-label="Erase ink strokes" onPointerDown={down} onPointerMove={sweep}
      onPointerUp={up} onPointerCancel={cancel} onLostPointerCapture={cancel}>
      <circle ref={cursor} cx="-30" cy="-30" r={radius} fill="#ffcfbe38" stroke="#ffede4" strokeWidth="1.5"/>
    </svg>
  </>;
}
