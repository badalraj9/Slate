import {useEffect,useState} from 'react';
import {library,workspace} from '../api';
import type {BoardState} from '../../shared/types';
import {useBoardActions} from '../context';
type Tile={id:string;name:string;revision:number;updated:string;count:number;pending:number;archived?:boolean;favorite?:boolean;agents:number;active:string[];
  preview:{x:number;y:number;width:number;height:number;color?:string;frame:boolean}[]};
type Shelf={boards:Tile[];brand:{color?:string;icon?:string}};
export function Thumbnail({items}:{items:Tile['preview']}){
  const x=Math.min(...items.map(n=>n.x)),y=Math.min(...items.map(n=>n.y));
  const w=Math.max(...items.map(n=>n.x+n.width))-x,h=Math.max(...items.map(n=>n.y+n.height))-y;
  const pad=Math.max(w,h)*.07;
  return items.length?<svg aria-hidden="true" viewBox={[x-pad,y-pad,w+2*pad,h+2*pad].join(' ')}>
    {items.map((n,i)=><rect key={i} {...{x:n.x,y:n.y,width:n.width,height:n.height}} rx={10} fill={n.color||'currentColor'} fillOpacity={n.frame?.08:.64} stroke={n.color||'currentColor'} strokeWidth={Math.max(w,h)/480}/>)}
  </svg>:<span>Blank canvas</span>
}
export function Library({draft,selection,close}:{draft:BoardState;selection:Set<string>;close:()=>void}){
  const [origin,setOrigin]=useState('');
  const [project,setProject]=useState('');
  const [projects,list]=useState<string[]>([]);
  const [shelf,load]=useState<Shelf>();
  const [filter,show]=useState('Recent');
  const [error,warn]=useState('');
  const [busy,lock]=useState(false);
  const [query,search]=useState('');
  const [edit,setEdit]=useState<{type:string;tile?:Tile}>();
  const {commit,notice}=useBoardActions();
  useEffect(()=>{void workspace<{project:string;projects:{id:string}[]}>().then(data=>{
    setOrigin(data.project);setProject(data.project);list(data.projects.map(p=>p.id));
  }).catch(e=>warn(e.message))},[]);
  useEffect(()=>{
    if(!project)return;
    let active=true;load(undefined);
    void library<Shelf>(undefined,project).then(s=>{if(active)load(s)}).catch(e=>warn(e.message));
    return ()=>{active=false}
  },[project]);
  async function act(op:object,done?:()=>void){
    if(busy)return;
    lock(true);warn('');
    try{await library(op,project);setEdit(undefined);load(await library<Shelf>(undefined,project));done?.()}
    catch(e){warn((e as Error).message)}
    finally{lock(false)}
  }
  useEffect(()=>{
    if(!project)return;
    const timer=window.setInterval(()=>{if(!document.hidden&&!busy)void library<Shelf>(undefined,project).then(load).catch(()=>{})},10000);
    return ()=>clearInterval(timer);
  },[project,busy]);
  const boards=shelf?.boards.filter(b=>(filter==='Archive'?b.archived:!b.archived&&(filter!=='Starred'||b.favorite))
    &&(b.id+' '+b.name).toLowerCase().includes(query.toLowerCase()))??[];
  if(filter==='Recent')boards.sort((a,b)=>b.updated.localeCompare(a.updated));
  const href=(id:string,p=project)=>'?'+new URLSearchParams({project:p,sheet:id});
  const brand={icon:shelf?.brand.icon??'◆',color:shelf?.brand.color??'#d9ae83'};
  const config='env = { BOARD_PROJECT = '+JSON.stringify(project)+', BOARD_NAME = '+JSON.stringify(project===origin?draft.boardId:shelf?.boards.find(b=>!b.archived)?.id??'default')+' }';
  function submit(value:string){
    const tile=edit?.tile;
    if(edit?.type==='Rename'&&tile)return act({op:'update',id:tile.id,revision:tile.revision,fields:{name:value}});
    if(edit?.type==='Project'){
      if(projects.includes(value)){warn('Project ID already exists');return}
      void library({op:'create',id:'default'},value).then(()=>location.assign(href('default',value))).catch(e=>warn(e.message));return;
    }
    return act({op:'create',id:value,from:tile?.id},()=>location.assign(href(value)));
  }
  return <section className="library" style={{'--brand':brand.color} as React.CSSProperties}>
    <header><span className="eyebrow">SLATE &nbsp; / &nbsp; LIBRARY</span><button onClick={close}>Close &nbsp; ×</button></header>
    <div className="lib-title">
      <select value={project} aria-label="Choose project" onChange={e=>{setProject(e.target.value);setEdit(undefined);warn('');search('');show('Recent')}}>
        {projects.map(p=><option key={p} value={p}>{brand.icon} {p}</option>)}
      </select>
      <button onClick={()=>setEdit({type:'Project'})}>+ Project</button>
      <button className="primary" onClick={()=>setEdit({type:'Board'})}>+ New board</button>
    </div>
    <nav>{['Recent','Starred','Archive'].map(t=><button key={t} aria-pressed={filter===t} onClick={()=>show(t)}>{t}</button>)}
      <input placeholder="Find a board" aria-label="Find a board" value={query} onChange={e=>search(e.target.value)}/></nav>
    {edit&&<form key={edit.type+edit.tile?.id} onSubmit={e=>{e.preventDefault();void submit(String(new FormData(e.currentTarget).get('value')).trim())}}>
      <label>{edit.type}</label><input autoFocus name="value" required maxLength={edit.type==='Rename'?64:40} defaultValue={edit.type==='Rename'?edit.tile?.name:''}
        pattern={edit.type==='Rename'?undefined:'[a-z0-9][a-z0-9_\\-]{0,39}'} placeholder={edit.type==='Rename'?'Display name':'lowercase-id'}/>
      <button className="primary" disabled={busy}>Save</button><button type="button" onClick={()=>setEdit(undefined)}>Cancel</button>
    </form>}
    {error&&<p role="alert">{error}</p>}
    <div className="shelves">{boards.map(b=>{
      const current=origin===project&&draft.boardId===b.id;
      const update=(fields:object)=>void act({op:'update',id:b.id,revision:b.revision,fields});
      const transfer=(move:boolean)=>void act({op:'transfer',id:draft.boardId,target:b.id,revision:draft.revision,ids:[...selection],move},()=>{close();notice((move?'Moved to ':'Copied to ')+b.name)});
      return <article key={b.id} className={current?'here':''}>
        <a href={b.archived?undefined:href(b.id)} className="cover"><Thumbnail items={b.preview}/></a>
        <div className="tile-title"><a href={b.archived?undefined:href(b.id)}>{b.name}</a>
          <button aria-label={'Star '+b.name} aria-pressed={!!b.favorite} onClick={()=>update({favorite:!b.favorite})}>{b.favorite?'★':'☆'}</button></div>
        <small>{current?'Open · ':''}{b.count} {b.count===1?'item':'items'} · {new Date(b.updated).toLocaleDateString()}{b.active.length?' · '+b.active.join(', '):b.agents?' · Listening':''}{b.pending?' · '+b.pending+' pending':''}</small>
        <footer>{b.archived?<button onClick={()=>update({archived:false})}>Restore</button>:<>
          <a href={href(b.id)} target="_blank" rel="noreferrer" title="Open in new tab">New tab ↗</a>
          <details><summary>Manage</summary>
            <button onClick={()=>setEdit({type:'Rename',tile:b})}>Rename</button>
            <button onClick={()=>setEdit({type:'Duplicate',tile:b})}>Duplicate</button>
            {!current&&<button onClick={()=>update({archived:true})}>Archive</button>}
          </details>
        </>}</footer>
        {origin===project&&!current&&!b.archived&&selection.size>0&&<div className="transfer">
          <button onClick={()=>transfer(false)}>Copy here</button>
          <button onClick={()=>transfer(true)}>Move here</button>
          {selection.size===1&&<button onClick={()=>{void commit({type:'style',id:[...selection][0],fields:{linkedBoard:b.id}});close()}}>Link ↗</button>}
        </div>}
      </article>
    })}</div>
    {!boards.length&&<p>{shelf?'No boards in this view.':'Opening collection…'}</p>}
    <details><summary>Project style & agent access</summary>
      <div className="branding">{['◆','✳','●','▲','◐','✦'].map(icon=><button key={icon} onClick={()=>void act({op:'brand',...brand,icon})}>{icon}</button>)}
        <input type="color" aria-label="Project color" defaultValue={brand.color} onBlur={e=>void act({op:'brand',...brand,color:e.target.value})}/></div>
      <p>Use list_boards and open_board in this project. To change projects, merge this into the MCP server configuration and reconnect.</p>
      <code>{config}</code><button onClick={()=>void navigator.clipboard.writeText(config).then(()=>notice('Target copied')).catch(()=>warn('Select the configuration to copy it'))}>Copy</button>
    </details>
  </section>
}