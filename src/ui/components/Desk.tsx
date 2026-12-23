import {lazy,Suspense} from 'react';
const Library=lazy(()=>import('./Library').then(m=>({default:m.Library})));
import {useEffect,useRef,useState,useMemo} from 'react';
import type {BoardState} from '../../shared/types';
import {workspace} from '../api';
import {StatusPill} from './StatusPill';

type Catalog={project:string;board:string;projects:{id:string;boards:string[]}[]};
function Mini({items}:{items:number[][]}){
  if(!items.length)return null;
  const x=Math.min(...items.map(a=>a[0])),y=Math.min(...items.map(a=>a[1]));
  return <svg width="54" height="34" viewBox={[x,y,Math.max(...items.map(a=>a[0]+a[2]))-x,Math.max(...items.map(a=>a[1]+a[3]))-y].join(' ')}>
    {items.map(([x,y,w,h,f],i)=><rect key={i} x={x} y={y} width={w} height={h} rx={5} fill="#d8c5aa" opacity={f?.15:.7}/>)}
  </svg>;
}
export type Preview={state:BoardState;label:string;id?:string;play?:boolean};
export function Desk({selection,draft,preview,show,compare,toggle,save,notice,live,waiting}:{
  selection:Set<string>;draft:BoardState;preview:Preview|null;show:(p:Preview|null)=>void;compare:boolean;toggle:()=>void;
  save:(action:object)=>Promise<void>;notice:string|null;live:boolean;waiting:boolean;
}){
  const [tab,set]=useState<'Versions'|'Projects'|'Keys'>('Versions');
  const dialog=useRef<HTMLDialogElement>(null);
  const [catalog,list]=useState<Catalog>();
  const [error,warn]=useState('');
  const [busy,lock]=useState(false);
  const [confirm,ask]=useState(false);
  const versions=draft.versions??[];
  const [cursor,scrub]=useState<number>();
  const request=useRef(0);
  const cache=useRef(new Map<string,BoardState>());
  useEffect(()=>{
    if(cursor===undefined||!preview?.id)return;
    const ticket=++request.current;
    const v=versions[cursor];
    if(!v||v.id===preview.id){scrub(undefined);return}
    const timer=setTimeout(async()=>{
      try{
        const state=cache.current.get(v.id)??await workspace<BoardState>(undefined,v.id);
        if(ticket!==request.current)return;
        cache.current.set(v.id,state);
        if(cache.current.size>4)cache.current.delete(cache.current.keys().next().value!);
        ask(false);warn('');show({id:v.id,label:v.message,state});scrub(undefined);
      }catch(e){if(ticket===request.current){warn((e as Error).message);scrub(undefined)}}
    },90);
    return ()=>{request.current++;clearTimeout(timer)};
  },[cursor,preview?.id]);
  useEffect(()=>{if(!preview?.id){scrub(undefined);ask(false)}},[preview?.id]);
  const base=versions.findIndex(v=>v.id===draft.baseVersion);
  async function run(task:()=>Promise<void>){
    if(busy)return;
    warn('');lock(true);
    try{await task();dialog.current?.close();ask(false)}
    catch(e){warn((e as Error).message)}
    finally{lock(false)}
  }
  function open(t:typeof tab){
    warn('');set(t);dialog.current?.showModal();
    if(t==='Projects')return;
    requestAnimationFrame(()=>dialog.current?.querySelector('input')?.focus());
  }
  useEffect(()=>{void workspace<Catalog>().then(list).catch(e=>warn(e.message))},[]);
  useEffect(()=>{
    function key(e:KeyboardEvent){
      const k=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey;
      if(dialog.current?.open){if(mod&&k==='s')e.preventDefault();e.stopPropagation();return}
      if(document.querySelector('dialog[open]')||document.body.classList.contains('presenting'))return;
      if((e.target as HTMLElement).closest('input,textarea,select,[contenteditable]'))return;
      if(preview&&k==='escape'){show(null);ask(false)}
      else if(preview&&k==='v'&&!mod)toggle();
      else if(!mod&&k==='?')open('Keys');
      else if(mod&&k==='s')open('Versions');
      else if(mod&&e.shiftKey&&k==='p')open('Projects');
      else return;
      e.preventDefault();e.stopPropagation();
    }
    window.addEventListener('keydown',key,true);
    return ()=>window.removeEventListener('keydown',key,true);
  });
  const project=catalog?.project??'default';
  const title=(project==='default'?'':project+' / ')+(draft.name==='default'?'Slate':draft.name);
  useEffect(()=>{document.title=title==='Slate'?title:title+' · Slate'},[title]);
  const links=useMemo(()=>{
    if(!preview||!compare)return '';
    const before=new Map(draft.graph.edges.map(e=>[e.id,e]));
    let added=0,changed=0;
    for(const edge of preview.state.graph.edges){
      const old=before.get(edge.id);
      if(!old)added++;
      else if(JSON.stringify(old)!==JSON.stringify(edge))changed++;
      before.delete(edge.id);
    }
    return added||changed||before.size?'Links · '+added+' added · '+changed+' changed · '+before.size+' removed':'';
  },[draft,preview,compare]);
  useEffect(()=>{
    const handler=(e:Event)=>open((e as CustomEvent<typeof tab>).detail);
    window.addEventListener('desk',handler);
    return ()=>window.removeEventListener('desk',handler);
  });
  return <>
    <StatusPill name={draft.name} current={catalog?.board} project={project} manage={()=>open('Projects')} revision={draft.revision} live={live} waiting={waiting} notice={notice}
      open={()=>open('Versions')} tag={preview?'Preview':base<0?'Draft':'v'+(base+1)+' · Draft'}/>
    {preview&&<div className="proof">
      {preview.id&&versions.length>1&&<label className="timeline">v{(cursor??versions.findIndex(v=>v.id===preview.id))+1}
        <input type="range" aria-label="Browse versions" min={0} max={versions.length-1} value={cursor??versions.findIndex(v=>v.id===preview.id)} onChange={e=>{ask(false);scrub(e.target.valueAsNumber)}}/>
      </label>}
      <small>Read only</small><strong>{cursor===undefined?preview.label:'Loading…'}</strong>
      <button aria-pressed={compare} onClick={toggle}>Compare · V</button>
      {preview.id&&preview.id!==draft.baseVersion&&<button disabled={busy||cursor!==undefined} onClick={()=>confirm?
        void run(async()=>{await save({restore:preview.id});show(null)}):ask(true)}>{confirm?'Confirm restore':'Restore'}</button>}
      <button onClick={()=>{show(null);ask(false);warn('')}}>Back to draft ↩</button>
      {links&&<small className="link-diff">{links}</small>}
      {error&&<em>{error}</em>}
    </div>}
    <dialog onClose={()=>set('Versions')} ref={dialog} className={tab==="Projects"?"desk collection":"desk"} aria-label="Slate workspace" onClick={e=>{if(e.target===dialog.current)dialog.current?.close()}}>
      <div>
        {tab==='Projects'?<Suspense fallback={<p>Opening library…</p>}><Library draft={draft} selection={preview?new Set():selection} close={()=>dialog.current?.close()}/></Suspense>:<>
        <header><small>SLATE &nbsp; / &nbsp; {project}</small><button aria-label="Close" onClick={()=>dialog.current?.close()}>Esc</button></header>
        <nav>{(['Versions','Projects','Keys'] as const).map(t=><button key={t} aria-pressed={tab===t} onClick={()=>open(t)}>{t}</button>)}</nav>
        {tab==='Versions'?<>
          {preview?<button onClick={()=>{show(null);dialog.current?.close()}}>Return to working draft</button>:
          <form onSubmit={e=>{e.preventDefault();const f=e.currentTarget;const message=new FormData(f).get('message');
            void run(async()=>{await save({message});f.reset()})}}>
            <input name="message" required maxLength={100} placeholder="Name this version" aria-label="Version name"/>
            <button disabled={busy}>Commit</button>
          </form>}
          <p>Draft autosaves · Only commits appear here</p>
          {[...versions].reverse().map((v,i)=><button className="entry" key={v.id} disabled={busy} onClick={()=>void run(async()=>{
            show({id:v.id,label:v.message,state:await workspace<BoardState>(undefined,v.id)})})}>
            {v.thumb&&<Mini items={v.thumb}/>}<b>v{versions.length-i}</b><strong>{v.message}</strong>
            <small>{v.id===draft.baseVersion?'Base · ':''}{new Date(v.date).toLocaleDateString()}</small>
          </button>)}
        </>: [['Hide / restore controls','\\'],['Pan / select','H · Esc'],['Draw / erase','P · E'],['Commands','Ctrl J'],['Present frames','Shift Enter'],['Toggle grid snap','Shift G'],['Temporarily bypass snap','Hold Ctrl'],['Bold / italic while editing','Ctrl B · Ctrl I'],['Commit / history','Ctrl S'],['Projects','Ctrl Shift P'],['Search','Ctrl K'],['Shape library','/'],['Quick menu','Q'],['Frame / note / text','F · S · T'],['Box / oval / island','R · O · N'],['Duplicate / frame selection','Ctrl D · Ctrl G'],['Spotlight selection','Space'],['Compare','V'],['Undo / redo','Ctrl Z · Ctrl Shift Z'],['Shortcuts','?']].map(([name,key])=><div className="entry" key={name}><strong>{name}</strong><kbd>{key.replaceAll('Ctrl',navigator.platform.includes('Mac')?'⌘':'Ctrl')}</kbd></div>)}
        </>}
        {error&&<p role="alert">{error}</p>}
      </div>
    </dialog>
  </>
}
