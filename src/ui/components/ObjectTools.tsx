import {faceNames,faces,type Face} from '../../shared/lettering';
import {symbols,symbolsArt} from '../../shared/symbols';
import { FillChoice, canFill } from './FillChoice';
import { appearance, names, routes, shapes, type Shape } from '../../shared/shapes';
import { fitFrame, makeShape } from '../../shared/creative';
import type { BoardNode, BoardEdge, Graph } from '../../shared/types';
import { useBoardActions } from '../context';

export function ObjectTools({node,graph}:{node:BoardNode;graph:Graph}) {
  const {commit,notice}=useBoardActions();
  const edit=(changes:Partial<BoardNode>)=>void commit({type:'edit',patch:{upsertNodes:[{...node,...changes}]}});
  const fit=(grid:boolean)=>{
    try{void commit(fitFrame(graph,node,grid));}catch(e){notice((e as Error).message)}
  };
  return <section className="inspect-section object-tools">
    {node.type!=='ink'&&!node.assetSlot&&<>
      <select className="field" aria-label="Typeface" value={node.face??''} onChange={e=>edit({face:(e.target.value||undefined) as Face|undefined})}>
        <option value="">Default typeface</option>{faceNames.map(f=><option key={f} style={{fontFamily:faces[f]}}>{f}</option>)}
      </select>
      {!node.portal&&!node.matrix&&['text','sticky','rectangle','ellipse','frame'].includes(node.type)&&<input key={node.id+node.annotation} aria-label="Canvas annotation" placeholder="Add a visible annotation…" maxLength={180} defaultValue={node.annotation} onBlur={e=>{const annotation=e.target.value.trim()||undefined;if(annotation!==node.annotation)edit({annotation})}}/>}
    </>}
    {(node.type==='rectangle'||node.type==='ellipse') && !node.portal && <>
      <select aria-label="Change shape" className="field" value={node.shape??(node.type==='ellipse'?'circle':'box')}
        onChange={e=>edit(appearance(e.target.value as Shape))}>
        {shapes.map(s=><option value={s} key={s}>{names[s]}</option>)}
      </select>
      {node.type==='rectangle'&&(!node.shape||node.shape==='box')&&!node.matrix&&!node.assetSlot&&<div className="symbols">
        {symbols.map(s=><button key={s} aria-label={s} title={s} aria-pressed={node.symbol===s} onClick={()=>edit({symbol:node.symbol===s?undefined:s})}>
          <svg width="22" height="22" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="4"><path d={symbolsArt[s]}/></svg>
        </button>)}
      </div>}
      <label>Opacity <input type="range" min=".15" max="1" step=".05" value={node.opacity??1}
        onChange={e=>void commit({type:'style',id:node.id,fields:{opacity:Number(e.target.value)}})}/></label>
      {canFill(node)&&<FillChoice outline={!!node.outline} change={outline=>void commit({type:'style',id:node.id,fields:{outline}})}/>}
    </>}
    {node.type==='frame' && <>
      <button onClick={()=>edit({folded:!node.folded})}>{node.folded?'Expand':'Collapse'}</button>
      {!node.folded&&<><button onClick={()=>fit(false)}>Fit contents</button><button onClick={()=>fit(true)}>Arrange grid</button></>}
      <button aria-pressed={!!node.autoGrow} onClick={()=>edit({autoGrow:!node.autoGrow})}>Auto expand</button>
      <button aria-pressed={!!node.assembly} onClick={()=>edit({assembly:!node.assembly})}>{node.assembly?'Remove from library':'Save as assembly'}</button>
    </>}
    {!node.portal&&<button onClick={()=>{
      const portal=makeShape('box',{x:node.position.x+(node.width??210)+166,y:node.position.y+64});
      void commit({type:'addNode',node:{...portal,portal:node.id,title:node.title,width:230,height:130}});
    }}>Create portal</button>}
  </section>;
}
export function EdgeTools({edge}:{edge:BoardEdge}) {
  const {commit}=useBoardActions();
  const edit=(changes:Partial<BoardEdge>)=>void commit({type:'edit',patch:{upsertEdges:[{...edge,...changes}]}});
  return <section className="inspect-section object-tools">
    {edge.bend&&<button onClick={()=>edit({bend:undefined,route:'auto'})}>Reset bend</button>}
    <select className="field" aria-label="Connector path" value={edge.route??'auto'}
      onChange={e=>edit({bend:undefined,route:e.target.value as BoardEdge['route']})}>
      {routes.map(r=><option key={r} value={r}>{r==='auto'?'Avoid objects':r}</option>)}
    </select>
    <select className="field" aria-label="Arrow direction" value={edge.direction??'forward'}
      onChange={e=>edit({direction:e.target.value as BoardEdge['direction']})}>
      <option value="forward">Arrow</option><option value="both">Both ends</option><option value="none">No arrows</option>
    </select>
    <select aria-label="Arrowhead" className="field" value={edge.tip??'solid'} onChange={e=>edit({tip:e.target.value as BoardEdge['tip']})}>
      <option value="solid">Solid arrow</option><option value="open">Open arrow</option><option value="dot">Dot</option><option value="diamond">Diamond</option>
    </select>
    <button aria-pressed={!!edge.dashed} onClick={()=>edit({dashed:!edge.dashed})}>Dashed</button>
    <button onClick={()=>edit({sourcePort:edge.sourcePort==='bottom'?'right':'bottom',targetPort:edge.targetPort==='top'?'left':'top'})}>Switch ports</button>
  </section>;
}
