import { createContext, useContext } from 'react';
import type { BoardActions } from './types';

const emptyActions: BoardActions = {
  commit: async () => {},
  selectNode: () => {},
  selectEdge: () => {},
  notice: () => {},
  getChange: () => undefined,
};

export const BoardActionsContext = createContext<BoardActions>(emptyActions);
export const useBoardActions = () => useContext(BoardActionsContext);
