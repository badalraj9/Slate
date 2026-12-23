import {useEffect,useRef,useState,type ReactNode} from 'react';
import {useReactFlow,useStore} from '@xyflow/react';
import {Glyph} from './Tools';

export function Menu({label,trigger,children,onOpen,kind,leading}:{leading?:ReactNode;label:string;trigger:ReactNode;children:ReactNode;onOpen?:()=>void;kind:string}){
 const [open,set]=useState(false);
 const box=useRef<HTMLDivElement>(null);
 useEffect(()=>{
   if(!open)return;
   function outside(e:Event){if(!box.current?.contains(e.target as Node))set(false)}
   function key(e:KeyboardEvent){if(e.key==='Escape'){set(false);box.current?.querySelector<HTMLButtonElement>('button[aria-expanded]')?.focus()}}
   window.addEventListener('pointerdown',outside);
   window.addEventListener('focusin',outside);
   window.addEventListener('keydown',key);
   return ()=>{window.removeEventListener('pointerdown',outside);window.removeEventListener('focusin',outside);window.removeEventListener('keydown',key)};
 },[open]);
 return <div ref={box} className={'menu '+kind}>
   {leading}
   <button aria-label={label} title={label} aria-expanded={open} onClick={()=>{if(!open)onOpen?.();set(!open)}}>{trigger}</button>
   {open&&<div className="popover" onClick={e=>{if((e.target as Element).closest('a,button'))set(false)}}>{children}</div>}
 </div>
}
export function Zoom(){
 const flow=useReactFlow();
 const level=useStore(s=>Math.round(s.transform[2]*100));
 return <div className="zoom strip">
 <button aria-label="Zoom out" onClick={()=>void flow.zoomOut({duration:165})}><Glyph name="minus"/></button>
 <button title="Actual size" onClick={()=>void flow.zoomTo(1,{duration:210})}>{level}%</button>
 <button aria-label="Zoom in" onClick={()=>void flow.zoomIn({duration:165})}><Glyph name="plus"/></button><hr/>
 <button aria-label="Fit board" title="Fit board · 0" onClick={()=>void flow.fitView({padding:.36,duration:260})}><Glyph name="fit"/></button></div>
}