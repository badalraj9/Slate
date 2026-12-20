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
    {(node.type==='rectangle'||node.type==='ellipse') && !node.portal && <>
      <select aria-label="Change shape" className="field" value={node.shape??(node.type==='ellipse'?'circle':'box')}
        onChange={e=>edit(appearance(e.target.value as Shape))}>
        {shapes.map(s=><option value={s} key={s}>{names[s]}</option>)}
      </select>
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
    <select className="field" aria-label="Connector path" value={edge.route??'auto'}
      onChange={e=>edit({route:e.target.value as BoardEdge['route']})}>
      {routes.map(r=><option key={r} value={r}>{r==='auto'?'Avoid objects':r}</option>)}
    </select>
    <select className="field" aria-label="Arrow direction" value={edge.direction??'forward'}
      onChange={e=>edit({direction:e.target.value as BoardEdge['direction']})}>
      <option value="forward">Arrow</option><option value="both">Both ends</option><option value="none">No arrows</option>
    </select>
    <button aria-pressed={!!edge.dashed} onClick={()=>edit({dashed:!edge.dashed})}>Dashed</button>
    <button onClick={()=>edit({sourcePort:edge.sourcePort==='bottom'?'right':'bottom',targetPort:edge.targetPort==='top'?'left':'top'})}>Switch ports</button>
  </section>;
}
