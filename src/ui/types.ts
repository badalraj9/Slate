import type { Edge, Node } from '@xyflow/react';
import type { BoardNode, ChangeRecord } from '../shared/types';

export type IslandData = BoardNode & Record<string, unknown>;

export interface CapsuleEdgeData extends Record<string, unknown> {
  edge?:import('../shared/types').BoardEdge;
  tip?:import('../shared/types').BoardEdge['tip'];
  route?: import('../shared/types').BoardEdge['route'];
  dashed?: boolean;
  drawing?:import('../shared/routes').Drawing;
  obstacles?:import('./routing').Obstacle[];
  label: string;
  protocol?: string;
  note?: string;
  locked: boolean;
  ghost: boolean;
  pendingChangeId?: string;
}

export type BoardFlowNode = Node<IslandData, 'island'>;
export type BoardFlowEdge = Edge<CapsuleEdgeData, 'capsule'>;

export interface BoardActions {
  commit: (op: import('../shared/types').UiOp) => Promise<void>;
  selectNode: (id: string) => void;
  selectEdge: (id: string) => void;
  notice: (message: string) => void;
  getChange: (changeId?: string) => ChangeRecord | undefined;
}
