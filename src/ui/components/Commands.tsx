import {reduced} from './Motion';
import {displayLabel} from '../../shared/labels';
import {useEffect,useMemo,useRef,useState} from 'react';
import {useReactFlow,ViewportPortal} from '@xyflow/react';
import {makeShape,ancestors} from '../../shared/creative';
import {refine} from '../../shared/fit';
import {validateBoard} from '../../shared/validate';
import {size} from '../../shared/spatial';

import {useBoardActions} from '../context';
import type {BoardState,BoardNode} from '../../shared/types';

export const desk=(detail:string)=>window.dispatchEvent(new CustomEvent('desk',{detail}));
export function Commands({setSlideId,board,selection,snap,toggle,present,setPresent,theme,setTheme}:{
 setSlideId:(id:string|undefined)=>void;board:BoardState;selection:Set<string>;snap:boolean;toggle:()=>void;present:boolean;setPresent:(v:boolean)=>void;theme:string;setTheme:(v:string)=>void
}){
 const flow=useReactFlow();
 const {commit,notice}=useBoardActions();
 const ref=useRef<HTMLDialogElement>(null);
 const [query,search]=useState('');
 const [index,select]=useState(0);
 const [transition,chooseTransition]=useState('Glide');
 const [slide,go]=useState(0);
 const [proposal,propose]=useState<{revision:number;nodes:BoardNode[];edges:BoardState['graph']['edges']}>();
 const [report,reportOn]=useState('');
 const viewport=useRef(flow.getViewport());
 const nodes=board.graph.nodes;
 const frames=useMemo(()=>{
   const folded=new Set(nodes.filter(n=>n.folded).map(n=>n.id));
   const parents=folded.size?ancestors(nodes):undefined;
   return nodes.filter(n=>n.type==='frame'&&!n.folded&&!parents?.get(n.id)?.some(id=>folded.has(id)))
     .sort((a,b)=>a.position.y-b.position.y||a.position.x-b.position.x);
 },[nodes]);
 const active=frames[slide];
 const picked=nodes.filter(n=>selection.has(n.id));
 const target=picked.length===1?picked[0]:undefined;
 useEffect(()=>{window.addEventListener('commands',open);return ()=>window.removeEventListener('commands',open)},[]);
 function open(){propose(undefined);search('');select(0);reportOn('');ref.current?.showModal();ref.current?.querySelector('input')?.focus()}
 function presentNow(){
   if(!frames.length){notice('Add a frame to present');return}
   viewport.current=flow.getViewport();go(Math.max(0,frames.findIndex(n=>selection.has(n.id))));setPresent(true)
 }
 function exit(){setPresent(false);void flow.setViewport(viewport.current,{duration:reduced()?0:240})}
 useEffect(()=>{
   setSlideId(present?active?.id:undefined);
   if(!present)return;
   document.body.classList.add('presenting');
   const frame=active;
   if(frame){
     const {width,height}=size(frame);
     const zoom=Math.min(2,(innerWidth-90)/width,(innerHeight-146)/height);
     const duration=reduced()||transition==='Cut'?0:transition==='Glide'?640:1000;
     void flow.setViewport({x:innerWidth/2-(frame.position.x+width/2)*zoom,y:(innerHeight-62)/2-(frame.position.y+height/2)*zoom,zoom},
       {duration,ease:t=>t*t*(3-2*t),interpolate:transition==='Glide'?'linear':'smooth'});
   }else if(frames.length)go(frames.length-1);
   else exit();
   return ()=>document.body.classList.remove('presenting');
 },[present,slide,active?.id]);
 useEffect(()=>{
   function key(e:KeyboardEvent){
     if(ref.current?.open){e.stopPropagation();
       if(e.key==='Escape')ref.current.close();
       if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();select(i=>Math.max(0,Math.min(filtered.length-1,i+(e.key==='ArrowDown'?1:-1))))}
       if(e.key==='Enter'&&e.target instanceof HTMLInputElement){e.preventDefault();if(filtered[index])run(filtered[index][1])}
       return;
     }
     if(document.querySelector('dialog[open]')||(e.target as HTMLElement).closest('textarea,input,select,[contenteditable]'))return;
     if(present){
       if(e.target instanceof HTMLSelectElement&&e.key!=='Escape')return;
       if(e.key==='Escape')exit();
       if(e.key==='ArrowRight'||e.key===' ')go(i=>Math.min(frames.length-1,i+1));
       if(e.key==='ArrowLeft')go(i=>Math.max(0,i-1));
     }else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='j')open();
     else if(e.key==='Enter'&&e.shiftKey)presentNow();
     else if(e.shiftKey&&e.key.toLowerCase()==='g'&&!e.ctrlKey&&!e.metaKey)toggle();
     else return;
     e.preventDefault();e.stopImmediatePropagation();
   }
   window.addEventListener('keydown',key,true);
   return ()=>window.removeEventListener('keydown',key,true);
 });
 useEffect(()=>{ref.current?.querySelector('.cmd-active')?.scrollIntoView({block:'nearest'})},[index]);
 function audit(){
   const v=validateBoard(board,1);
   if('geometry' in v){reportOn(v.geometry);return}
   const clipped=[...document.querySelectorAll('.visual:not(.frame) strong,.capsule-label,.island-title')].filter(n=>{
     const a=n.getBoundingClientRect(),b=n.parentElement!.getBoundingClientRect();
     return n.scrollWidth>n.clientWidth+2||n.scrollHeight>n.clientHeight+2||a.top<b.top-1||a.bottom>b.bottom+1||a.left<b.left-1||a.right>b.right+1;
   }).length;
   reportOn('Visible labels overflowing '+clipped+' · Stored text risks '+v.textFitRisks+' · Overlaps '+(v.overlaps??'—')+' · Outside frames '+(v.containment??'—')+' · Crossings '+(v.crossings??'—')+' · Obstructed '+(v.obstructed??'—'));
 }
 function repair(routes=false){
   const next=structuredClone(nodes);
   const fixed=routes?new Set<string>():refine(next,new Set(next.map(n=>n.id)));
   const upsertEdges=board.graph.edges.filter(e=>routes&&!e.locked&&!e.pendingChangeId&&(e.bend||e.route&&e.route!=='auto')).map(e=>({...e,bend:undefined,route:'auto' as const}));
   if(!fixed.size&&!upsertEdges.length){propose(undefined);reportOn('No automatic corrections available');return}
   const graph={...board.graph,nodes:next,edges:board.graph.edges.map(e=>upsertEdges.find(a=>a.id===e.id)??e)};
   const before=validateBoard(board,0),after=validateBoard({...board,graph},0);
   const comparison='geometry' in before||'geometry' in after?'Large board · geometry check skipped':
     'Overlaps '+before.overlaps+' → '+after.overlaps+' · Crossings '+before.crossings+' → '+after.crossings+' · Obstructions '+before.obstructed+' → '+after.obstructed;
   reportOn(fixed.size+' objects · '+upsertEdges.length+' links · '+comparison);
   propose({revision:board.revision,nodes:next.filter(n=>fixed.has(n.id)),edges:upsertEdges});
 }
 function table(){
   const n=makeShape('box',flow.screenToFlowPosition({x:innerWidth/2,y:innerHeight/2}));
   n.width=480;n.height=220;n.title='Decision log';n.matrix=[['Decision','Owner','Status'],['Scope','Team','Open'],['Review','Design','Planned']];
   void commit({type:'insert',node:n,view:{start:flow.screenToFlowPosition({x:80,y:100}),end:flow.screenToFlowPosition({x:innerWidth-70,y:innerHeight-90})}});
 }
 function lanes(){
   const p=flow.screenToFlowPosition({x:innerWidth/2,y:innerHeight/2});
   const x=nodes.length?Math.max(...nodes.map(n=>n.position.x+size(n).width))+90:p.x-460;
   const upsertNodes:BoardNode[]=['Customer','Platform','Operations'].map((title,i)=>({...makeShape('box',p),type:'frame',shape:undefined,title,position:{x,y:p.y-315+i*230},width:920,height:190,color:['#bfa2ec','#86bfc9','#d0a373'][i],autoGrow:true}));
   void commit({type:'edit',patch:{upsertNodes}}).then(()=>requestAnimationFrame(()=>void flow.fitView({nodes:upsertNodes.map(n=>({id:n.id})),duration:320,padding:.09})));
 }
 function format(change:Partial<NonNullable<BoardNode['typography']>>){
   void commit({type:'edit',patch:{upsertNodes:picked.filter(n=>!n.locked&&!n.pendingChangeId).map(n=>({...n,typography:{bold:false,italic:false,align:'center',size:17,...n.typography,...change}}))}});
 }
 const reroute=()=>repair(true);
 const commands:[string,()=>unknown][]=[
   ['Library · Projects and boards',()=>desk('Projects')],['Versions · Commit draft',()=>desk('Versions')],['Keyboard shortcuts',()=>desk('Keys')],
   ['Present frames',presentNow],['Check layout and text',audit],['Repair spacing and fit text',repair],['Reroute manual links automatically',reroute],
   ['Grid snap · '+(snap?'On':'Off'),toggle],['Add editable table',table],['Add three swimlanes',lanes],
   ['Canvas · Midnight',()=>setTheme('midnight')],['Canvas · Porcelain',()=>setTheme('light')],['Canvas · Paper',()=>setTheme('paper')],
   ...['svg','png','pdf'].map((f):[string,()=>unknown]=>['Export '+(selection.size?'selection':'board')+' · '+f.toUpperCase(),()=>import('../export').then(({download})=>download(board,selection,f))]),
   ['Fit entire board',()=>flow.fitView({duration:280,padding:.15})]
 ];
 if(picked.length){
   commands.unshift(['Copy, move or link to another board',()=>desk('Projects')],['Text · Bold',()=>format({bold:!picked[0].typography?.bold})],
    ['Text · Italic',()=>format({italic:!picked[0].typography?.italic})],
    ...(['left','center','right'] as const).map((align):[string,()=>unknown]=>['Text · Align '+align,()=>format({align})]),
    ...[13,17,22,30].map((size):[string,()=>unknown]=>['Text · '+size+' px',()=>format({size})]));
 }
 if(target?.matrix){
   const matrix=target.matrix;
   commands.unshift(['Table · Add row',()=>commit({type:'style',id:target.id,fields:{matrix:[...matrix,matrix[0].map(()=>'Cell')]}})],
    ['Table · Add column',()=>commit({type:'style',id:target.id,fields:{width:size(target).width+120,matrix:matrix.map(r=>[...r,'Cell'])}})]);
 }
 if(target?.type==='frame')commands.unshift([target.assembly?'Remove from templates':'Save frame as template',()=>commit({type:'style',id:target.id,fields:{assembly:!target.assembly}})]);
 const filtered=commands.filter(([s])=>s.toLowerCase().includes(query.trim().toLowerCase()));
 function run(fn:()=>unknown){
   propose(undefined);if(fn!==audit&&fn!==repair&&fn!==reroute)ref.current?.close();
   void Promise.resolve().then(fn).catch(e=>notice(e.message))
 }
 return <>

   {present&&active&&<ViewportPortal><div key={active.id} className="slide-matte" style={{left:active.position.x-5,top:active.position.y-5,width:size(active).width+10,height:size(active).height+10}}/></ViewportPortal>}
   {present&&<div className="slides"><select aria-label="Transition" value={transition} onChange={e=>chooseTransition(e.target.value)}><option>Glide</option><option>Fly</option><option>Cut</option></select>
     <button disabled={!slide} onClick={()=>go(i=>Math.max(0,i-1))}>←</button>
     <span>{slide+1} / {frames.length} &nbsp; {displayLabel(frames[slide]?.title??'')}</span>
     <button disabled={slide===frames.length-1} onClick={()=>go(i=>Math.min(frames.length-1,i+1))}>→</button><button onClick={exit}>Exit ×</button></div>}
   <dialog ref={ref} className="desk commands" onClick={e=>{if(e.target===ref.current)ref.current.close()}}>
     <div><header><small>COMMANDS &nbsp; / &nbsp; {theme}</small><button onClick={()=>ref.current?.close()}>Esc</button></header>
       <input placeholder="Search actions, tools and exports…" aria-label="Search commands" value={query} onChange={e=>{search(e.target.value);select(0);propose(undefined);reportOn('')}}/>
       {report&&<p>{report}</p>}
       {proposal&&<button className="primary" disabled={proposal.revision!==board.revision} onClick={()=>{
         ref.current?.close();void commit({type:'edit',patch:{upsertNodes:proposal.nodes,upsertEdges:proposal.edges}})
       }}>{proposal.revision===board.revision?'Apply changes':'Board changed · check again'}</button>}
       <section>{filtered.map(([s,fn],i)=><button key={s} className={index===i?'cmd-active':''} onClick={()=>run(fn)}>{s}<span>↵</span></button>)}
       {!filtered.length&&<p>No matching command</p>}</section>
     </div>
   </dialog>
 </>
}