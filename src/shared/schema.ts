import {faceNames} from './lettering';
import {symbols} from './symbols';
import { shapes, routes } from './shapes';
import { z } from 'zod';

export const nodeTypeSchema = z.enum([
  'service',
  'component',
  'file',
  'asset',
  'constraint',
  'note',
  'sticky',
  'text',
  'rectangle',
  'ellipse',
  'frame',
  'ink',
]);
export const statusSchema = z.enum(['todo', 'in_progress', 'done', 'blocked']);
export const modeSchema = z.enum(['review', 'apply']);
export const intentSchema = z.enum(['keep', 'change', 'remove', 'replace', 'explore']);
export const noteKindSchema = z.enum(['finding', 'question', 'drift', 'warning']);

export const pointSchema = z.object({ x: z.number(), y: z.number() });

export const fileAnchorSchema = z.object({
  path: z.string(),
  hash: z.string().optional(),
  lastSeen: z.string().optional(),
});

export const assetMetaSchema = z.object({
  slot: z.string(),
  path: z.string(),
  mime: z.string(),
  size: z.number(),
  width: z.number().optional(),
  height: z.number().optional(),
  hash: z.string(),
  rationale: z.string().optional(),
});

export const agentNoteSchema = z.object({
  id: z.string(),
  author: z.string(),
  createdAt: z.string(),
  kind: noteKindSchema,
  text: z.string(),
  revision: z.number(),
});

export const boardNodeSchema = z.object({
  id: z.string(),
  title: z.string(),
  type: nodeTypeSchema,
  alias: z.string().regex(/^[a-zA-Z0-9_-]{1,32}\.[a-zA-Z0-9_-]{1,64}$/).optional(),
  shape: z.enum(shapes).optional(),
  symbol:z.enum(symbols).optional(),
  opacity: z.number().min(0.15).max(1).optional(),
  outline: z.boolean().optional(),
  portal: z.string().optional(),
  linkedBoard:z.string().regex(/^[a-z0-9][a-z0-9_-]{0,39}$/).optional(),
  face:z.enum(faceNames).optional(),
  annotation:z.string().max(180).optional(),
  typography:z.object({bold:z.boolean(),italic:z.boolean(),align:z.enum(['left','center','right']),size:z.number().min(12).max(60)}).optional(),
  matrix:z.array(z.array(z.string()).max(16)).max(40).optional(),
  assembly: z.boolean().optional(),
  autoGrow: z.boolean().optional(),
  folded: z.boolean().optional(),
  status: statusSchema,
  position: pointSchema,
  humanNotes: z.string(),
  intent: intentSchema.optional(),
  agentNotes: z.array(agentNoteSchema),
  messages: z.array(z.object({
    id: z.string().uuid(), text: z.string().trim().min(1).max(2000), revision: z.number().int(),
  })).optional(),
  fileAnchors: z.array(fileAnchorSchema),
  assetSlot: z.string().optional(),
  locked: z.boolean(),
  tags: z.array(z.string()).optional(),
  group: z.string().optional(),
  width: z.number().min(1).max(20000).optional(),
  height: z.number().min(1).max(20000).optional(),
  color: z
    .string()
    .regex(/^#[a-f0-9]{6}$/i)
    .optional(),
  markKind: z.enum(['pen', 'arrow', 'box', 'ring']).optional(),
  markedImage: z.string().optional(),
  points: z.array(pointSchema).max(8000).optional(),
  pendingChangeId: z.string().optional(),
  ghost: z.boolean().optional(),
});

export const boardEdgeSchema = z.object({
  id: z.string(),
  source: z.string(),
  sourcePort: z.enum(['bottom','right']).optional(),
  targetPort: z.enum(['top','left']).optional(),
  route: z.enum(routes).optional(),
  dashed: z.boolean().optional(),
  tip:z.enum(['solid','open','dot','diamond']).optional(),
  bend:pointSchema.optional(),
  direction: z.enum(['forward','both','none']).optional(),
  target: z.string(),
  label: z.string(),
  locked: z.boolean(),
  protocol: z.string().optional(),
  note: z.string().optional(),
  pendingChangeId: z.string().optional(),
  ghost: z.boolean().optional(),
});

export const graphSnapshotSchema = z.object({
  nodes: z.array(boardNodeSchema),
  edges: z.array(boardEdgeSchema),
  assets: z.record(assetMetaSchema),
});

// Only the entities touched by one changeId. Used for non-clobbering undo/revert.
export const scopedEntitiesSchema = z.object({
  nodes: z.array(boardNodeSchema),
  edges: z.array(boardEdgeSchema),
  assets: z.record(assetMetaSchema),
});

export const patchSchema = z.object({
  upsertNodes: z.array(boardNodeSchema).optional(),
  upsertEdges: z.array(boardEdgeSchema).optional(),
  removeNodeIds: z.array(z.string()).optional(),
  removeEdgeIds: z.array(z.string()).optional(),
  setPositions: z.record(pointSchema).optional(),
  assets: z.record(assetMetaSchema).optional(),
});

export const changeKindSchema = z.enum(['ghost', 'apply', 'undo', 'redo', 'asset_replacement']);
export const changeStatusSchema = z.enum(['pending', 'accepted', 'reverted']);

export const changeRecordSchema = z.object({
  changeId: z.string(),
  kind: changeKindSchema,
  author: z.string(),
  createdAt: z.string(),
  revision: z.number(),
  status: changeStatusSchema,
  applied: z.boolean(),
  staged: z.boolean().optional(),
  rationale: z.string(),
  before: scopedEntitiesSchema,
  after: scopedEntitiesSchema,
  affectedNodes: z.array(z.string()),
  affectedEdges: z.array(z.string()),
  affectedAssetSlots: z.array(z.string()),
  rejectionReason: z.string().optional(),
});

export const boardStateSchema = z.object({
  schemaVersion: z.literal(1),
  boardId: z.string(),
  archived:z.boolean().optional(),
  favorite:z.boolean().optional(),
  versions:z.array(z.object({id:z.string().uuid(),message:z.string(),thumb:z.array(z.array(z.number())).optional(),date:z.string(),hash:z.string(),revision:z.number()})).optional(),
  baseVersion:z.string().optional(),
  name: z.string(),
  revision: z.number(),
  mode: modeSchema,
  graph: graphSnapshotSchema,
  changes: z.array(changeRecordSchema),
  focus: z.array(z.string()).max(12).optional(),
  journal: z
    .array(
      z.object({
        revision: z.number(),
        nodes: z.array(z.string()),
        signals: z.array(z.string()).optional(),
        focusChanged: z.boolean().optional(),
        edges: z.array(z.string()),
        assets: z.array(z.string()),
        changes: z.array(z.string()),
      }),
    )
    .optional(),
  updatedAt: z.string(),
});

export const uiOpSchema = z.discriminatedUnion('type', [
  z.object({ type:z.literal('fill'), ids:z.array(z.string()).min(1), outline:z.boolean() }),
  z.object({ type: z.literal('focus'), ids: z.array(z.string()).max(12) }),
  z.object({ type: z.literal('message'), nodeId: z.string(), id: z.string().uuid(),
    text: z.string().trim().min(1).max(2000) }),
  z.object({
    type: z.literal('insert'),
    preferred: pointSchema.optional(),
    node: boardNodeSchema,
    view: z.object({ start: pointSchema, end: pointSchema }),
  }),
  z.object({ type: z.literal('edit'), patch: patchSchema.omit({ assets: true }) }),
  z.object({ type: z.literal('layout'), positions: z.record(pointSchema) }),
  z.object({
    type: z.literal('style'),
    id: z.string(),
    fields: boardNodeSchema.pick({ width: true, height: true, color: true, position: true, opacity:true, outline:true, assembly:true, folded:true, autoGrow:true,linkedBoard:true,typography:true,matrix:true }).partial(),
  }),
  z.object({
    type: z.literal('upload'),
    preferred: pointSchema.optional(),
    view: z.object({ start: pointSchema, end: pointSchema }).optional(),
    position: pointSchema,
    title: z.string().max(256),
    png: z.string().max(12000000),
    ratio: z.number().positive(),
  }),
  z.object({ type: z.literal('addNode'), node: boardNodeSchema }),
  z.object({ type: z.literal('addEdge'), edge: boardEdgeSchema }),
  z.object({ type: z.literal('moveNode'), nodeId: z.string(), position: pointSchema }),
  z.object({ type: z.literal('renameNode'), nodeId: z.string(), title: z.string() }),
  z.object({ type: z.literal('updateHumanNotes'), nodeId: z.string(), text: z.string() }),
  z.object({ type: z.literal('setIntent'), nodeId: z.string(), intent: intentSchema.nullable() }),
  z.object({
    type: z.literal('setLocked'),
    target: z.enum(['node', 'edge']),
    id: z.string(),
    locked: z.boolean(),
  }),
  z.object({ type: z.literal('setStatus'), nodeId: z.string(), status: statusSchema }),
  z.object({ type: z.literal('deleteNode'), nodeId: z.string() }),
  z.object({ type: z.literal('deleteEdge'), edgeId: z.string() }),
  z.object({
    type: z.literal('updateEdge'),
    edgeId: z.string(),
    label: z.string(),
    protocol: z.string().optional(),
    note: z.string().optional(),
  }),
  z.object({ type: z.literal('setMode'), mode: modeSchema }),
  z.object({ type: z.literal('acceptChange'), changeId: z.string() }),
  z.object({ type: z.literal('revertChange'), changeId: z.string(), reason: z.string().optional() }),
]);

