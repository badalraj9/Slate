import {useState} from 'react';
import {useReactFlow} from '@xyflow/react';
import {bent} from '../../shared/routes';
import type {Point} from '../../shared/types';
import { routeAround } from '../routing';
import { EditableLabel } from './EditableLabel';
import { useBoardActions } from '../context';
import { BaseEdge, EdgeLabelRenderer, useStore, getStraightPath, getSmoothStepPath, getBezierPath, type EdgeProps } from '@xyflow/react';
import type { BoardFlowEdge } from '../types';

import type {Drawing} from '../../shared/routes';
export function rounded({segments,svg}:Drawing){
 if(segments.length<2)return svg!;
 const start=segments[0][0];
 let path='M'+start.x+' '+start.y;
 for(const [i,[a,b]] of segments.entries()){
   const end=segments[i+1]?.[1];
   if(!end)return path+' L'+b.x+' '+b.y;
   const dx=b.x-a.x,dy=b.y-a.y,x=end.x-b.x,y=end.y-b.y;
   const u=Math.hypot(dx,dy),v=Math.hypot(x,y),r=Math.min(14,u/2,v/2);
   if(!r)continue;
   path+=' L'+(b.x-r*dx/u)+' '+(b.y-r*dy/u)+' Q'+b.x+' '+b.y+' '+(b.x+r*x/v)+' '+(b.y+r*y/v);
 }
 return path;
}
export function CapsuleEdge({
  id, source, target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  selected,
  markerEnd, markerStart,
}: EdgeProps<BoardFlowEdge>) {
  const { commit } = useBoardActions();
  const moving=useStore(s=>{const a=s.nodeLookup.get(source),b=s.nodeLookup.get(target);return a?.dragging||b?.dragging||a?.resizing||b?.resizing});
  const flow=useReactFlow();
  const [drag,setDrag]=useState<Point>();
  const edge=data?.edge;
  const bend=drag??edge?.bend;
  const start={x:sourceX,y:sourceY},end={x:targetX,y:targetY};
  const offset=(e:{clientX:number;clientY:number})=>{
    const p=flow.screenToFlowPosition({x:e.clientX,y:e.clientY},{snapToGrid:false});
    return {x:p.x-(sourceX+targetX)/2,y:p.y-(sourceY+targetY)/2};
  };
  const scale=useStore(s=>selected?1/s.transform[2]:1);
  const bounds=(id:string)=>{
    const {x,y,width,height}=flow.getNodesBounds([id]);
    return {id,x,y,r:x+width,b:y+height};
  };
  const plan=drag?bent(start,end,drag,bounds(source),bounds(target)):moving?undefined:data?.drawing;
  const getPath=data?.route==='straight'?getStraightPath:data?.route==='elbow'?getSmoothStepPath:getBezierPath;
  const [path,labelX,labelY] = plan?.svg ? [rounded(plan),plan.label.x,plan.label.y] : data?.route==='auto' ? routeAround(
    {x:sourceX,y:sourceY},{x:targetX,y:targetY},data.obstacles??[],sourcePosition==='bottom',targetPosition==='top') : getPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
  });

  const tip=data?.tip;
  const custom=tip==='dot'||tip==='diamond';
  const name='tip-'+encodeURIComponent(id).replaceAll('%','_');
  return (
    <>
      {custom&&<defs><marker id={name} viewBox="0 0 12 12" refX="11" refY="6" markerWidth="6" markerHeight="6" orient="auto-start-reverse" fill="var(--ink)">
        {tip==='dot'?<circle cx="6" cy="6" r="5"/>:<path d="M0 6L6 0L12 6L6 12Z"/>}
      </marker></defs>}
      <BaseEdge
        id={id}
        path={path}
        markerEnd={custom&&markerEnd?'url(#'+name+')':markerEnd} markerStart={custom&&markerStart?'url(#'+name+')':markerStart} style={data?.dashed?{strokeDasharray:"7 5"}:undefined}
        className={`edge-line${data?.ghost ? ' edge-line--ghost' : ''}${selected ? ' edge-line--selected' : ''}`}
      />
      <EdgeLabelRenderer>
        {selected&&edge&&!edge.locked&&!edge.pendingChangeId&&source!==target&&(()=>{
          const longest=plan?.segments.reduce((best,s)=>Math.hypot(s[0].x-s[1].x,s[0].y-s[1].y)>Math.hypot(best[0].x-best[1].x,best[0].y-best[1].y)?s:best,plan.segments[0]);
          const x=bend?(plan?.segments[0]?.[1].x??(sourceX+targetX)/2+bend.x):longest?longest[0].x*.72+longest[1].x*.28:labelX;
          const y=bend?(plan?.segments[0]?.[1].y??(sourceY+targetY)/2+bend.y):longest?longest[0].y*.72+longest[1].y*.28:labelY;
          const save=(value?:Point)=>void commit({type:'edit',patch:{upsertEdges:[{...edge,bend:value,route:'auto'}]}});
          return <button className="bend nodrag nopan" aria-label="Connector bend" title="Drag to bend · Double-click to reset"
            style={{left:x,top:y,transform:"scale("+scale+")"}} onPointerDown={e=>{e.stopPropagation();e.currentTarget.setPointerCapture(e.pointerId)}}
            onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId)&&e.buttons)setDrag(offset(e))}}
            onPointerCancel={()=>setDrag(undefined)} onPointerUp={e=>{if(drag){save(offset(e));setDrag(undefined)}}}
            onDoubleClick={e=>{e.stopPropagation();save()}} onKeyDown={e=>{
              if(e.key==='Enter'){save();return}
              if(!e.key.startsWith('Arrow'))return;
              e.preventDefault();e.stopPropagation();
              save({x:(bend?.x??0)+(e.key==='ArrowRight'?10:e.key==='ArrowLeft'?-10:0),y:(bend?.y??0)+(e.key==='ArrowDown'?10:e.key==='ArrowUp'?-10:0)});
            }}/>;
        })()}
        <div
          data-label={data?.label.toLowerCase()} hidden={!selected&&!data?.locked&&!data?.protocol&&/^(next|new link|link|)$/i.test(data?.label??'')}
          className={`capsule nodrag nopan${data?.ghost ? ' capsule--ghost' : ''}${data?.locked ? ' capsule--locked' : ''}`}
          style={{ transform: `translate(-50%, -50%) translate(${plan?.label.x??labelX}px, ${plan?.label.y??labelY}px)` }}
        >
          {data?.locked && (
            <span className="capsule-lock" title="Locked constraint">
              ◆
            </span>
          )}
          <span className="capsule-label">
            <EditableLabel
              value={data?.label ?? 'link'}
              kind="Connection label"
              onSave={(label) =>
                void commit({
                  type: 'updateEdge',
                  edgeId: id,
                  label,
                  protocol: data?.protocol,
                  note: data?.note,
                })
              }
            />
          </span>
          {data?.protocol && <span className="capsule-protocol">{data.protocol}</span>}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}
