import {useEffect,useRef,useState} from 'react';
import {useReactFlow} from '@xyflow/react';
import type {BoardState,ChangeRecord} from '../../shared/types';
import {size} from '../../shared/spatial';
import {scope} from '../api';
import type {Preview} from './Desk';

export function Pulse({draft,waiting,pointer,show,preview}:{draft:BoardState;waiting:boolean;pointer?:string;show:(p:Preview|null)=>void;preview:Preview|null}){
  const flow=useReactFlow();
  const panel=useRef<HTMLDialogElement>(null);
  const key='slate.seen.'+(new URLSearchParams(scope).get('project')??'default')+'.'+draft.boardId;
  const [seen,mark]=useState(()=>Number(localStorage.getItem(key)??draft.revision));
  const [agents,online]=useState<string[]>([]);
  useEffect(()=>{
    const sync=()=>{if(!document.hidden)void fetch('/api/workspace?'+scope+'&presence=1').then(r=>r.ok?r.json():[]).then(online).catch(()=>online([]))};
    sync();const timer=setInterval(sync,6000);return ()=>clearInterval(timer);
  },[]);
  const [follow,set]=useState(false);
  const [replay,step]=useState<number|null>(null);
  const changes=draft.changes;
  const latest=changes.at(-1);
  const unread=changes.filter(c=>c.revision>=seen);
  const ids=(c:ChangeRecord)=>[...new Set([...c.affectedNodes,...c.after.edges.flatMap(e=>[e.source,e.target]),...c.before.edges.flatMap(e=>[e.source,e.target])])];
  function read(){mark(draft.revision);localStorage.setItem(key,String(draft.revision))}
  function jump(items:string[]){
    const nodes=flow.getNodes().filter(n=>items.includes(n.id)&&!n.hidden);
    if(nodes.length)void flow.fitView({nodes,duration:380,maxZoom:1.25,padding:.26});
    panel.current?.close();read();
  }
  useEffect(()=>{if(!localStorage.getItem(key))localStorage.setItem(key,String(draft.revision))},[]);
  useEffect(()=>{
    if(!follow||preview||document.body.classList.contains('presenting'))return;
    const frame=requestAnimationFrame(()=>{if(pointer)jump([pointer]);else if(latest)jump(ids(latest))});
    return ()=>cancelAnimationFrame(frame);
  },[follow,pointer,latest?.changeId]);
  useEffect(()=>{
    if(replay===null)return;
    const c=changes[replay];
    if(!c){step(null);show(null);return}
    const selected=changes.slice(0,replay+1);
    const nodes=new Map<string,BoardState['graph']['nodes'][number]>(),edges=new Map<string,BoardState['graph']['edges'][number]>();
    for(const event of selected){
      if(event.status==='reverted')continue;
      for(const n of event.before.nodes)nodes.delete(n.id);
      for(const e of event.before.edges)edges.delete(e.id);
      for(const n of event.after.nodes)nodes.set(n.id,n);
      for(const e of event.after.edges)edges.set(e.id,e);
    }
    show({label:'Agent replay · '+(replay+1)+' / '+changes.length+' · '+c.rationale,state:{...draft,graph:{...draft.graph,nodes:[...nodes.values()],edges:[...edges.values()].filter(e=>nodes.has(e.source)&&nodes.has(e.target))}},play:true});
    const fit=setTimeout(()=>{void flow.fitView({padding:.18,duration:320,maxZoom:1.2})},110);
    const timer=setTimeout(()=>step(replay+1),2100);
    return ()=>{clearTimeout(fit);clearTimeout(timer)};
  },[replay]);
  useEffect(()=>{if(!preview?.play&&replay!==null)step(null)},[preview]);
  if(preview)return null;
  const offscreen=unread.length>0&&draft.graph.nodes.some(n=>{
    if(!unread.some(c=>c.affectedNodes.includes(n.id)))return false;
    const p=flow.flowToScreenPosition({x:n.position.x+size(n).width/2,y:n.position.y+size(n).height/2});
    return p.x<0||p.y<0||p.x>innerWidth||p.y>innerHeight;
  });
  return <>
    <div className="pulse">
      <button onClick={()=>{panel.current?.showModal();read()}}><i className={waiting||pointer||agents.length?'awake':''}/>Activity {unread.length?'· '+unread.length:waiting?'· Listening':agents.length?'· '+agents.length+' active':''}</button>
      {!!unread.length&&latest&&<button onClick={()=>jump(unread.flatMap(ids))}>{offscreen?'Off screen · ':''}Jump ↗</button>}
      <button aria-pressed={follow} onClick={()=>set(!follow)}>{follow?'Following':'Follow'}</button>
    </div>
    <dialog ref={panel} className="desk stream" onClick={e=>{if(e.target===panel.current)panel.current.close()}}>
      <div><header><small>AGENT ACTIVITY</small><button onClick={()=>panel.current?.close()}>Close ×</button></header>
      <p>{agents.length?agents.join(', ')+' · ':''}{waiting?'Agent listening for instructions':pointer?'Agent pointing on canvas':'No active listener'} · {changes.length} proposals</p>
      {changes.length>0&&<button className="primary" onClick={()=>{panel.current?.close();step(0)}}>▷ Replay agent proposals</button>}
      {[...changes].reverse().map(c=><button key={c.changeId} onClick={()=>jump(ids(c))} className="event">
        <small>{c.author} · {new Date(c.createdAt).toLocaleString()} · {c.status}</small>
        <strong>{c.rationale}</strong><small>{c.affectedNodes.length} objects · {c.affectedEdges.length} links ↗</small>
      </button>)}</div>
    </dialog>
  </>
}