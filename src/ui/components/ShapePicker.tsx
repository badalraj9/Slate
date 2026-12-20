import { FillChoice,defaultOutline } from './FillChoice';
import { useEffect, useRef, useState } from 'react';
import { useReactFlow } from '@xyflow/react';
import { families, names, shapes, type Shape } from '../../shared/shapes';
import { duplicate, makeShape, spawnShape, type Spawn } from '../../shared/creative';
import { size } from '../../shared/spatial';
import type { BoardState, Point } from '../../shared/types';
import { ShapeArt } from './ShapeArt';
import { useBoardActions } from '../context';

export type Picker = Spawn & {point:Point; wheel?:boolean; centered?:boolean};
const wheel:Shape[]=['box','diamond','database','server','circle','cloud','callout','phone'];
export function ShapePicker({board,menu,close}:{board:BoardState;menu:Picker;close:()=>void}){
  const flow=useReactFlow();
  const {commit,notice}=useBoardActions();
  const [outline,setOutline]=useState(defaultOutline);
  const [guide,setGuide]=useState(false);
  const [query,setQuery]=useState('');
  const [index,setIndex]=useState(0);
  const [hover,setHover]=useState(-1);
  const root=useRef<HTMLDivElement>(null);
  const center=flow.screenToFlowPosition(menu.point);
  const width=Math.min(356,innerWidth-24);
  const left=Math.max(12,Math.min(innerWidth-width-12,menu.point.x-width/2));
  const top=Math.max(12,Math.min(innerHeight-454,menu.point.y-221));
  const needle=query.trim().toLowerCase();
  const filtered=shapes.filter((s,i)=>{
    const group=families.find(([,a,b])=>i>=a&&i<b);
    return [s,names[s],group?.[0],s==='box'?'rectangle process':s==='circle'?'oval ellipse':''].join(' ').toLowerCase().includes(needle);
  });
  const saved=board.graph.nodes.filter(n=>!menu.from&&!menu.split&&n.type==='frame'&&n.assembly&&n.title.toLowerCase().includes(needle));
  function choose(i:number) {
    try{
      const shape=filtered[i];
      if(shape){
        const node=makeShape(shape,center);
        if(outline && shape!=='bracket')node.outline=true;
        if(menu.centered && !menu.from && !menu.split) {
          const start=flow.screenToFlowPosition({x:42,y:82}),end=flow.screenToFlowPosition({x:innerWidth-42,y:innerHeight-110});
          void commit({type:'insert',node,view:{start,end}});
        } else void commit(spawnShape(board.graph,node,menu));
      } else {
        const master=saved[i-filtered.length];
        if(!master)return;
        const d=size(master);
        const patch=duplicate(board.graph,new Set([master.id]),{x:center.x-master.position.x-d.width/2,y:center.y-master.position.y-d.height/2});
        void commit({type:'edit',patch});
      }
      close();
    } catch(e){notice((e as Error).message);close();}
  }
  useEffect(()=>{
    root.current?.querySelector('[data-active=true]')?.scrollIntoView({block:'nearest'});
  },[index,query]);
  useEffect(()=>{
    function key(e:KeyboardEvent){
      if(e.key==='Escape')close();
      if(menu.wheel && e.type==='keyup' && e.key.toLowerCase()==='q'){
        if(hover>=0)choose(filtered.indexOf(wheel[hover]));else close();
      }
    }
    window.addEventListener('keydown',key);window.addEventListener('keyup',key);
    return ()=>{window.removeEventListener('keydown',key);window.removeEventListener('keyup',key);};
  });
  if(menu.wheel){
    const x=Math.min(innerWidth-132,Math.max(132,menu.point.x)),y=Math.min(innerHeight-132,Math.max(132,menu.point.y));
    return <div className="shape-shade" onPointerMove={e=>{
      const a=e.clientX-x,b=e.clientY-y;
      setHover(Math.hypot(a,b)<31?-1:(Math.round(Math.atan2(b,a)*4/Math.PI)+10)%8);
    }}>
      <div className="shape-wheel" style={{left:x,top:y}}>
        <span>{hover<0?'Release Q':names[wheel[hover]]}</span>
        {wheel.map((s,i)=><button key={s} data-active={i===hover} aria-label={names[s]}
          style={{transform:'rotate('+i*45+'deg) translateY(-89px) rotate('+(-i*45)+'deg)'}}
          onClick={()=>choose(filtered.indexOf(s))}><ShapeArt shape={s} icon/></button>)}
      </div>
    </div>;
  }
  const total=filtered.length+saved.length;
  return <div className="shape-shade" onPointerDown={e=>{if(e.target===e.currentTarget)close()}}>
    <div ref={root} className="shape-picker" role="dialog" aria-label="Shape library" style={{left,top,width}}>
      <input autoFocus value={query} aria-label="Search shapes" placeholder={menu.from?'Connect to…':menu.split?'Insert a step…':'Search shapes and assemblies'}
        onChange={e=>{setGuide(false);setIndex(0);setQuery(e.target.value)}} onKeyDown={e=>{
          if(e.key==='Enter'&&!e.nativeEvent.isComposing&&!guide)choose(index);
          const delta:Record<string,number>={ArrowDown:4,ArrowUp:-4,ArrowRight:1,ArrowLeft:-1};
          if(total && delta[e.key]){e.preventDefault();setIndex((index+delta[e.key]+total*4)%total)}
        }}/>
      {!guide&&<FillChoice outline={outline} change={setOutline} remember/>}
      {guide?<div className="shape-scroll shape-guide">
        {[
          ['Hold Q','Point and release to create'],
          ['Drag a dot','Create a connected shape'],
          ['Double-click a line','Insert a step'],
          ['Ctrl D','Repeat the last copy spacing'],
          ['Alt + drag','Drag a copy'],
          ['Ctrl G','Frame your selection'],
          ['Space','Focus on direct connections'],
          ['X','Explore parts and links'],
          ['V','Compare the last two revisions'],
          ['Pen + hold','Straighten a circle, box or arrow'],
          ['Esc','Close or return to the canvas'],
        ].map(([key,desc])=><p key={key}><b>{key}</b>{desc}</p>)}
      </div>:<div className="shape-scroll">
        {families.map(([family,a,b])=>{
          const list=shapes.slice(a,b).filter(s=>filtered.includes(s));
          return !!list.length && <section key={family}><h4>{family}</h4><div>
            {list.map(s=><button key={s} data-active={filtered[index]===s} onClick={()=>choose(filtered.indexOf(s))}>
              <ShapeArt shape={s} icon/>{names[s]}</button>)}
          </div></section>;
        })}
        {!!saved.length&&<section><h4>Assemblies</h4>{saved.map((n,i)=><button key={n.id} data-active={index===i+filtered.length}
          onClick={()=>choose(i+filtered.length)}>{n.title}</button>)}</section>}
        {!total&&<p>No matches</p>}
      </div>}
      <footer>↵ Create · Esc Close <button onClick={()=>setGuide(g=>!g)}>{guide?'Show shapes':'Shortcuts  ↗'}</button></footer>
    </div>
  </div>;
}
