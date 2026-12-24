import {Menu} from './Chrome';
import {useEffect,useState} from 'react';

const settings=[['size','Button size',75,115],['opacity','Panel opacity',0,100]] as const;
function preference(key:string,min:number,max:number){
 const value=Number(localStorage.getItem('slate.ui.'+key)??100);
 return value>=min&&value<=max?value:100;
}
function apply(key:string,value:number){
 document.documentElement.style.setProperty('--ui-'+key,String(value/100));
}
function Slider({setting:[key,label,min,max]}:{setting:typeof settings[number]}){
 const [value,set]=useState(()=>preference(key,min,max));
 return <label>{label}
   <input aria-label={label} type="range" min={min} max={max} step="5" value={value}
     style={{'--progress':(value-min)*100/(max-min)+'%'} as React.CSSProperties}
     onChange={e=>{
       const next=e.currentTarget.valueAsNumber;
       set(next);
       apply(key,next);
       localStorage.setItem('slate.ui.'+key,String(next));
     }}/>
   <output>{value}%</output>
 </label>
}
export function Appearance(){
 return <Menu kind="settings strip" label="Canvas settings" trigger={
   <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
    <path d="M3 7h3m5 0h10M3 17h10m5 0h3"/>
    <circle cx="8.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/>
   </svg>}>
 <div className="appearance"><strong>Canvas controls</strong>
 {settings.map(setting=><Slider key={setting[0]} setting={setting}/>)}
 </div></Menu>
}
export function SlateMark(){
 const [quiet,set]=useState(false);
 useEffect(()=>{
  for(const [key,,min,max] of settings)apply(key,preference(key,min,max));
  return ()=>document.body.classList.remove('quiet');
 },[]);
 function toggle(){
  const logo=document.querySelector('.slate-mark')!.getBoundingClientRect();
  const items=document.querySelectorAll<HTMLElement>('.quick,.board-tools,.palette,.version,.zoom,.pulse,.settings');
  document.body.classList.toggle('quiet',!quiet);
  if(!quiet)window.dispatchEvent(new Event('slate-quiet'));
  set(!quiet);
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  for(const el of items){
    el.getAnimations().forEach(a=>a.cancel());
    const r=el.getBoundingClientRect();
    const shift='translate('+(logo.x+logo.width/2-r.x-r.width/2)+'px,'+(logo.y+logo.height/2-r.y-r.height/2)+'px) scale(.08)';
    el.animate([{transform:'none',opacity:1,visibility:'visible'},{transform:shift,opacity:0,visibility:'visible'}],
      {duration:330,easing:'cubic-bezier(.4,0,.18,1)',direction:quiet?'reverse':'normal'});
  }
 }
 useEffect(()=>{
  function key(e:KeyboardEvent){
   if(e.key==='\\'&&!(e.target as Element).closest('input,textarea,select,[contenteditable]')&&!document.querySelector('dialog[open]')&&!document.body.classList.contains('presenting'))toggle();
  }
  window.addEventListener('keydown',key);
  return ()=>window.removeEventListener('keydown',key);
 });
 return <button className="slate-mark" title={(quiet?'Restore controls':'Hide controls')+' · \\'} aria-label={quiet?'Restore controls':'Hide controls'} onClick={toggle}>
 <svg viewBox="0 0 32 32" aria-hidden="true" fill="currentColor"><path d="M23 2H11a9 9 0 0 0 0 18h9a2 2 0 0 1 0 4H5l-4 6h19a9 9 0 0 0 0-18h-9a2 2 0 0 1 0-4h8Z"/><circle cx="27" cy="5" r="3.5" fill="#8961ed"/></svg></button>
}