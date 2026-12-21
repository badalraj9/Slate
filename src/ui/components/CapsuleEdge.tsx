import { routeAround } from '../routing';
import { EditableLabel } from './EditableLabel';
import { useBoardActions } from '../context';
import { BaseEdge, EdgeLabelRenderer, useStore, getStraightPath, getSmoothStepPath, getBezierPath, type EdgeProps } from '@xyflow/react';
import type { BoardFlowEdge } from '../types';

export function CapsuleEdge({
  id, source, target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  selected,
  markerEnd, markerStart,
}: EdgeProps<BoardFlowEdge>) {
  const { commit } = useBoardActions();
  const moving=useStore(s=>{const a=s.nodeLookup.get(source),b=s.nodeLookup.get(target);return a?.dragging||b?.dragging||a?.resizing||b?.resizing});
  const plan=moving?undefined:data?.drawing;
  const getPath=data?.route==='straight'?getStraightPath:data?.route==='elbow'?getSmoothStepPath:getBezierPath;
  const [path,labelX,labelY] = plan?.svg ? [plan.svg,plan.label.x,plan.label.y] : data?.route==='auto' ? routeAround(
    {x:sourceX,y:sourceY},{x:targetX,y:targetY},data.obstacles??[],sourcePosition==='bottom',targetPosition==='top') : getPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
  });

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd} markerStart={markerStart} style={data?.dashed?{strokeDasharray:"7 5"}:undefined}
        className={`edge-line${data?.ghost ? ' edge-line--ghost' : ''}${selected ? ' edge-line--selected' : ''}`}
      />
      <EdgeLabelRenderer>
        <div
          className={`capsule nodrag nopan${data?.ghost ? ' capsule--ghost' : ''}${data?.locked ? ' capsule--locked' : ''}`}
          style={{ transform: `translate(-50%, -50%) translate(${plan?.label.x??labelX}px, ${plan?.label.y??labelY}px)` }}
        >
          {data?.locked && (
            <span className="capsule-lock" title="Locked constraint">
              ◆
            </span>
          )}
          <span className="capsule-label">
            <EditableLabel
              value={data?.label ?? 'link'}
              kind="Connection label"
              onSave={(label) =>
                void commit({
                  type: 'updateEdge',
                  edgeId: id,
                  label,
                  protocol: data?.protocol,
                  note: data?.note,
                })
              }
            />
          </span>
          {data?.protocol && <span className="capsule-protocol">{data.protocol}</span>}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}
