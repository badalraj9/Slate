import {useEffect,useRef,useState} from 'react';
import {useReactFlow,ViewportPortal} from '@xyflow/react';
import type {BoardState,Graph} from '../../shared/types';
import {size} from '../../shared/spatial';
import type {Picker} from './ShapePicker';

export function CanvasViews({board,previous,paths,selected,open,spotlight,focus,menu}:{
  board:BoardState; previous:BoardState|null;paths:Map<string,string[]>;selected:string|null;
  open:(p:Picker)=>void;spotlight:string|null;focus:(id:string|null)=>void;menu:boolean;
}) {
  const flow=useReactFlow();
  const pointer=useRef({x:innerWidth/2,y:innerHeight/2});
  const [exploded,explode]=useState(false);
  const [diff,setDiff]=useState(false);
  useEffect(()=>{
    const move=(e:PointerEvent)=>{pointer.current={x:e.clientX,y:e.clientY}};
    function key(e:KeyboardEvent) {
      if(e.repeat||e.metaKey||e.altKey||e.ctrlKey||(e.target as HTMLElement).closest('input,textarea,select,[contenteditable]'))return;
      if(e.key==='Escape'){setDiff(false);explode(false);focus(null);return}
      if(menu)return;
      if(e.key==='/'||e.key.toLowerCase()==='q'){
        e.preventDefault(); open({point:pointer.current,wheel:e.key!=='/'});
      }
      if(e.key.toLowerCase()==='x'&&selected)explode(v=>!v);
      if(e.key.toLowerCase()==='v'&&previous)setDiff(d=>!d);
      if(e.key===' '&&selected && !(e.target as HTMLElement).closest('button')){
        e.preventDefault();focus(spotlight?null:selected);
      }
    }
    window.addEventListener('pointermove',move);
    window.addEventListener('keydown',key);
    return ()=>{window.removeEventListener('pointermove',move);window.removeEventListener('keydown',key)};
  });
  const trail=selected?[...(paths.get(selected)??[]),selected]:[];
  const byId=new Map(board.graph.nodes.map(n=>[n.id,n]));
  const fit=(id:string)=>void flow.fitView({nodes:[{id}],maxZoom:1.25,padding:.22,duration:240});
  return <>
    {(trail.length>1||spotlight||diff)&&<nav className="canvas-crumbs">
      {diff&&previous&&<button onClick={()=>setDiff(false)}>Changes r{previous.revision} → r{board.revision} ×</button>}
      {spotlight&&<button onClick={()=>focus(null)}>Exit focus ×</button>}
      {trail.length>1&&trail.map(id=><button key={id} title={byId.get(id)?.title} onClick={()=>fit(id)}>{byId.get(id)?.title.split('\n')[0]}</button>)}
    </nav>}
    {exploded&&selected&&byId.has(selected)&&<Exploded graph={board.graph} id={selected} paths={paths}
      close={()=>explode(false)} jump={id=>{explode(false);fit(id)}}/>}
    {diff&&previous&&<Delta before={previous.graph} after={board.graph}/>}
  </>;
}
export function Delta({before,after}:{before:Graph;after:Graph}) {
  const old=new Map(before.nodes.map(n=>[n.id,n]));
  const current=new Map(after.nodes.map(n=>[n.id,n]));
  return <ViewportPortal>
    {before.nodes.map(n=>{
      const now=current.get(n.id);
      if(now&&now.position.x===n.position.x&&now.position.y===n.position.y)return null;
      return <div key={'old'+n.id} className={now?"delta old":"delta old deleted"} style={{left:n.position.x,top:n.position.y,...size(n)}}>
        {now?'Moved':'Removed'} · {n.title}</div>
    })}
    {after.nodes.map(n=>{
      const prev=old.get(n.id);
      if(JSON.stringify(prev)===JSON.stringify(n))return null;
      return <div key={'new'+n.id} className={prev?"delta modified":"delta"} style={{left:n.position.x,top:n.position.y,...size(n)}}>
        <span>{prev?'Updated':'Added'}</span></div>
    })}
  </ViewportPortal>;
}

function Exploded({graph,id,paths,close,jump}:{
  graph:Graph;id:string;paths:Map<string,string[]>;close:()=>void;jump:(id:string)=>void
}){
  const node=graph.nodes.find(n=>n.id===id)!;
  const neighbors=new Map<string,string>();
  for(const edge of graph.edges){
    if(edge.source===id)neighbors.set(edge.target,'→ '+edge.label);
    if(edge.target===id)neighbors.set(edge.source,'← '+edge.label);
  }
  const pieces=graph.nodes.filter(n=>n.id!==id&&(neighbors.has(n.id)||paths.get(n.id)?.at(-1)===id));
  return <div className="exploded-shade nodrag nopan nowheel" onClick={close}>
    <section className="exploded" role="dialog" aria-label="Exploded view" onClick={e=>e.stopPropagation()}>
      <header><strong>{node.title}</strong><button className="icon-btn" onClick={close} aria-label="Exit exploded view">×</button></header>
      <div>{pieces.map(n=><button key={n.id} onClick={()=>jump(paths.get(n.id)?.find(p=>graph.nodes.some(g=>g.id===p&&g.folded))??n.id)}>
        <small>{neighbors.get(n.id)??'Inside'}</small><b>{n.title}</b>{n.humanNotes&&<span>{n.humanNotes}</span>}
      </button>)}</div>
      {!pieces.length&&<p>Connect this idea or place items inside a frame to explore its parts.</p>}
    </section>
  </div>
}
