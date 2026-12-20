import type { z } from 'zod';
import {
  nodeTypeSchema,
  statusSchema,
  modeSchema,
  noteKindSchema,
  pointSchema,
  fileAnchorSchema,
  assetMetaSchema,
  agentNoteSchema,
  boardNodeSchema,
  boardEdgeSchema,
  graphSnapshotSchema,
  scopedEntitiesSchema,
  patchSchema,
  changeKindSchema,
  changeStatusSchema,
  changeRecordSchema,
  boardStateSchema,
  uiOpSchema,
} from './schema';

export type NodeType = z.infer<typeof nodeTypeSchema>;
export type Status = z.infer<typeof statusSchema>;
export type Mode = z.infer<typeof modeSchema>;
export type NoteKind = z.infer<typeof noteKindSchema>;
export type Point = z.infer<typeof pointSchema>;
export type FileAnchor = z.infer<typeof fileAnchorSchema>;
export type AssetMeta = z.infer<typeof assetMetaSchema>;
export type AgentNote = z.infer<typeof agentNoteSchema>;
export type BoardNode = z.infer<typeof boardNodeSchema>;
export type BoardEdge = z.infer<typeof boardEdgeSchema>;
export type Graph = z.infer<typeof graphSnapshotSchema>;
export type ScopedEntities = z.infer<typeof scopedEntitiesSchema>;
export type BoardPatch = z.infer<typeof patchSchema>;
export type ChangeKind = z.infer<typeof changeKindSchema>;
export type ChangeStatus = z.infer<typeof changeStatusSchema>;
export type ChangeRecord = z.infer<typeof changeRecordSchema>;
export type BoardState = z.infer<typeof boardStateSchema>;
export type UiOp = z.infer<typeof uiOpSchema>;
