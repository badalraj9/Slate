import type { BoardNode } from '../../shared/types';

export function canFill(n: BoardNode) {
  return (n.type === 'rectangle' || n.type === 'ellipse') && !n.portal && n.shape !== 'bracket';
}

const key = 'slate.shape.outline';
export function defaultOutline() {
  try { return localStorage.getItem(key) === 'true'; }
  catch { return false; }
}

export function FillChoice({outline,change,remember=false}:{
  outline:boolean; change:(outline:boolean)=>void; remember?:boolean;
}) {
  return <div className="fill-choice" role="group" aria-label={remember?'New shape fill':'Shape fill'}>
    {[false,true].map(value=><button type="button" key={String(value)} aria-pressed={outline===value}
      onClick={()=>{
        if(remember) {
          try { localStorage.setItem(key,String(value)); } catch { /* Storage may be disabled. */ }
        }
        change(value);
      }}>
      <svg width="16" height="16" aria-hidden="true" viewBox="0 0 16 16">
        <rect x="2" y="2" width="12" height="12" rx="3" stroke="currentColor" strokeWidth="1.5"
          fill={value?'none':'currentColor'}/>
      </svg>
      {value?'Outline':'Filled'}
    </button>)}
  </div>;
}
