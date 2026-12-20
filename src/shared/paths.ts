import { join } from 'node:path';

// Node-only path helpers. Both the Vite middleware and the MCP server import these.
export const boardsDir = (root: string) => join(root, 'boards');
export const boardFile = (root: string, board: string) => join(boardsDir(root), board, 'board.json');
export const historyDir = (root: string) => join(root, '.history');
export const changeSnapshotFile = (root: string, changeId: string) => join(historyDir(root), `${changeId}.json`);
export const assetHistoryDir = (root: string) => join(historyDir(root), 'assets');
export const boardLockFile = (root: string) => join(historyDir(root), '.board.lock');
export const assetsDir = (root: string) => join(root, 'assets');
export const slotDir = (root: string, slot: string) => join(assetsDir(root), slot);
