import {displayLabel} from '../../shared/labels';
import {metrics} from '../../shared/fit';
import {scope} from '../api';
import {ShapeArt} from './ShapeArt';
import {useReactFlow} from '@xyflow/react';
import { useState } from 'react';
import { markPath } from '../stroke';
import { EditableLabel } from './EditableLabel';
import { size } from '../../shared/spatial';
import { NodeResizer, Handle, Position, type NodeProps } from '@xyflow/react';
import type { MouseEvent } from 'react';
import { useBoardActions } from '../context';
import type { BoardFlowNode } from '../types';

const STATUS_LABEL: Record<string, string> = {
  todo: 'Not started',
  in_progress: 'In progress',
  done: 'Done',
  blocked: 'Blocked',
};

export function IslandNode({ data, selected }: NodeProps<BoardFlowNode>) {
  const flow=useReactFlow();
  const { commit, getChange } = useBoardActions();
  const linked=data.linkedBoard;
  const title = (<>
    {linked&&<a className="board-link nodrag" href={'?'+new URLSearchParams({...Object.fromEntries(new URLSearchParams(scope)),sheet:linked})}>↗ {linked}</a>}
    <EditableLabel
      value={data.title}
      onSave={(value) => void commit({ type: 'renameNode', nodeId: data.id, title: value })}
    /></>
  );
  const [showNote, setShowNote] = useState(false);
  const latest = data.agentNotes.at(-1);
  const badge = data.intent && <div className="intent-badge" data-state={data.status}
    title={data.humanNotes}>{data.status === 'done' ? '✓ ' : ''}{data.intent}</div>;
  const change = getChange(data.pendingChangeId);
  const stop = (event: MouseEvent) => event.stopPropagation();

  if (['sticky', 'frame', 'ellipse', 'rectangle', 'text', 'ink'].includes(data.type) || data.assetSlot) {
    const { width, height } = data.folded ? {width:222,height:76} : size(data);
    const art=data.shape && data.shape!=='box' ? data.shape : undefined;
    const target=data.portalTarget as import('../../shared/types').BoardNode|undefined;
    const color = data.color ?? (data.type === 'sticky' ? '#ffe399' : data.type==='rectangle'?'#a1c5d3':'#86dbff');
    const ink = data.type === 'ink';
    return (
      <div
        data-shape={art} data-folded={data.folded||undefined} data-outline={data.outline||undefined}
        className={'visual ' + data.type + (selected ? ' chosen' : '') + (data.ghost ? ' proposed' : '')}
        style={{ width, height, opacity:data.opacity, '--accent': color } as React.CSSProperties}
      >
        {badge}
        {data.type==='sticky'&&<><i className="sheet" aria-hidden="true"/><i className="tape" aria-hidden="true"/></>}
        {art&&<ShapeArt shape={art}/>}
        {!art&&data.type==='rectangle'&&<i className="block-face" aria-hidden="true"/>}
        <NodeResizer
          isVisible={!!selected && !ink && !data.folded}
          minWidth={90}
          minHeight={48}
          color="#86dbff"
          onResizeEnd={(_, p) =>
            void commit({
              type: 'style',
              id: data.id,
              fields: { width: p.width, height: p.height, position: { x: p.x, y: p.y } },
            })
          }
        />
        <Handle type="target" id="top" position={Position.Top} className="island-handle" />
        <Handle type="target" id="left" position={Position.Left} className="island-handle" />
        {ink ? (
          <svg width={width} height={height}>
            <path
              d={markPath(data.points ?? [], data.markKind)}
              stroke={color}
              strokeWidth="3"
              strokeLinejoin="round"
              strokeLinecap="round"
              fill="none"
            />
          </svg>
        ) : (
          <>
            {data.assetSlot && (
              <img
                draggable={false}
                alt={data.title}
                src={'/api/image?'+scope+(data.version?'&version='+data.version:'')+'&slot=' + encodeURIComponent(data.assetSlot) + '&v=' + data.imageHash}
              />
            )}
            {data.portal?<button className="portal-link nodrag" disabled={!target} onClick={()=>{
              if(target)void flow.fitView({nodes:[{id:target.id}],duration:300,maxZoom:1.2,padding:.35});
            }}><small>↗ Portal · {target?.type}</small>{target?.title??'Target removed'}<em>{target?.humanNotes||String(data.portalSummary||target?.status||'')}</em></button>:
            <strong style={{fontSize:metrics(data).font,textAlign:data.typography?.align,fontWeight:data.typography?(data.typography.bold?700:400):undefined,fontStyle:data.typography?.italic?'italic':undefined}}>{title}</strong>}
            {data.matrix&&<table className="matrix"><tbody>{data.matrix.map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j}>
              <EditableLabel value={cell} onSave={value=>{const matrix=structuredClone(data.matrix!);matrix[i][j]=value;void commit({type:'style',id:data.id,fields:{matrix}})}}/>
            </td>)}</tr>)}</tbody></table>}
            {data.type==='frame'&&<button className="fold-toggle nodrag" aria-label={data.folded?'Expand frame':'Collapse frame'}
              onClick={e=>{e.stopPropagation();void commit({type:'style',id:data.id,fields:{folded:!data.folded}})}}>
              {data.folded?'＋':'−'} {Number(data.childCount??0)} items</button>}
            {data.type === 'sticky' && <span>{displayLabel(data.humanNotes)}</span>}
          </>
        )}
        {(data.pendingChangeId || data.locked || latest) && (
          <small>
            {data.locked ? 'Locked ' : ''}
            {data.pendingChangeId ? 'Proposal ' : ''}
            {latest && (
              <button
                className="note-toggle nodrag nopan"
                aria-expanded={showNote}
                onClick={(e) => {
                  e.stopPropagation();
                  setShowNote(!showNote);
                }}
              >
                {latest.kind} · {data.agentNotes.length}
              </button>
            )}
          </small>
        )}
        {showNote && latest && (
          <div className="pinned-note nodrag nopan nowheel">
            <b>
              {latest.author} · {latest.kind}
            </b>
            <button aria-label="Close annotation" onClick={() => setShowNote(false)}>
              ×
            </button>
            <p>{latest.text}</p>
          </div>
        )}
        <Handle type="source" id="bottom" position={Position.Bottom} className="island-handle" />
        <Handle type="source" id="right" position={Position.Right} className="island-handle" />
      </div>
    );
  }
  return (
    <div
      className={`island${data.ghost ? ' island--ghost' : ''}${selected ? ' island--selected' : ''}`}
      data-type={data.type}
    >
      <Handle type="target" id="top" position={Position.Top} className="island-handle" />
        <Handle type="target" id="left" position={Position.Left} className="island-handle" />

      <span className="island-spine" aria-hidden="true" />
      {badge}
      <div className="island-body">
        <div className="island-head">
          <span className="island-title" style={data.typography?{fontWeight:data.typography.bold?700:400,fontStyle:data.typography.italic?'italic':undefined,fontSize:data.typography.size,textAlign:data.typography.align}:undefined}>{title}</span>
          {data.locked && (
            <span
              className="lock-mark"
              title="Locked constraint — agents may only add notes"
              aria-label="Locked"
            >
              ◆
            </span>
          )}
          <span className={`status-dot status-dot--${data.status}`} title={STATUS_LABEL[data.status]} />
        </div>

        <div className="island-sub">
          <span className="kind-tag">{data.type}</span>
          {data.agentNotes.length > 0 && (
            <span>
              {data.agentNotes.length} {data.agentNotes.length === 1 ? 'annotation' : 'annotations'}
            </span>
          )}
          {data.pendingChangeId && <span className="pending-tag">Pending</span>}
        </div>
        {data.humanNotes && <p className="idea-preview">{data.humanNotes}</p>}
        {change && (
          <div className="island-proposal nodrag">
            <p className="proposal-rationale">{change.rationale}</p>
            <div className="proposal-actions">
              <button
                type="button"
                className="btn btn--accept"
                onClick={(event) => {
                  stop(event);
                  void commit({ type: 'acceptChange', changeId: change.changeId });
                }}
              >
                Accept ✓
              </button>
              <button
                type="button"
                className="btn btn--revert"
                onClick={(event) => {
                  stop(event);
                  void commit({
                    type: 'revertChange',
                    changeId: change.changeId,
                    reason: 'Rejected on the board',
                  });
                }}
              >
                Revert ✗
              </button>
            </div>
          </div>
        )}
      </div>

      <Handle type="source" id="bottom" position={Position.Bottom} className="island-handle" />
        <Handle type="source" id="right" position={Position.Right} className="island-handle" />
    </div>
  );
}

