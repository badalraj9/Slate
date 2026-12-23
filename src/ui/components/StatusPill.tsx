import {Appearance,SlateMark} from './Appearance';
import {useState} from 'react';
import {library,scope} from '../api';
import {Menu} from './Chrome';
import {Glyph} from './Tools';
type Sheet={id:string;name:string;favorite?:boolean;archived?:boolean};
export function StatusPill({open,tag,name,project,current,revision,live,waiting,notice,manage}:{
 open:()=>void;manage:()=>void;tag:string;name:string;current?:string;project:string;revision:number;live:boolean;waiting:boolean;notice:string|null
}){
 const [boards,list]=useState<Sheet[]>([]);
 const [query,search]=useState('');
 const [status,report]=useState('');
 const sheet=current||new URLSearchParams(scope).get('sheet')||'default';
 function refresh(){
   search('');report('Loading…');list([]);
   library<{boards:Sheet[]}>(undefined,project,true).then(({boards})=>{
     list(boards.filter(b=>!b.archived||b.id===sheet));report('');
   }).catch(e=>report(e.message));
 }
 return <>
 <Menu kind="identity strip" label="Switch boards" onOpen={refresh} leading={<SlateMark/>} trigger={<>
   <strong>Slate</strong><i/>
   <svg className="folder" width="25" height="23" viewBox="0 0 26 22" aria-hidden="true"><path fill="#aa92ed" d="M1 5Q1 1 5 1H10L13 4H22Q25 4 25 7V17Q25 21 21 21H5Q1 21 1 17Z"/><rect x="3" y="6" width="20" height="9" rx="2" fill="white"/><rect x="1" y="7" width="24" height="14" rx="3" fill="#c4aff7"/></svg>
   <span><em>{project==='default'?'Studio':project} / </em>{name}</span><Glyph name="down"/></>}>
   <small>{project} · {live?'Live':'Paused'} · r{revision}{waiting?' · Listening':''}</small>
   <input autoFocus placeholder="Find a board…" aria-label="Filter boards" value={query} onChange={e=>search(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.parentElement?.querySelector('a')?.click()}}/>
   <section>{status}{boards.filter(b=>(b.name+' '+b.id).toLowerCase().includes(query.toLowerCase())).map(b=>
   <a key={b.id} aria-current={sheet===b.id?'page':undefined} href={'?'+new URLSearchParams({project,sheet:b.id})}>{b.favorite?'★ ':''}{b.name}<small>{sheet===b.id?'✓':b.name===b.id?'':b.id}</small></a>)}</section>
   <button onClick={manage}>＋ Create or manage boards <kbd>⇧ ⌃ P</kbd></button>
   <button onClick={()=>window.dispatchEvent(new Event('commands'))}>Commands <kbd>⌃ J</kbd></button>
 </Menu>
 <Appearance/>
 <button onClick={open} className="version strip" aria-label="Version history" title={tag}><Glyph name="history"/>{tag}<Glyph name="down"/></button>
 {notice&&<div role="status" className="toast">{notice}</div>}
 </>
}