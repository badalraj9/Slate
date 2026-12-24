import {fitLabel} from '../shared/fit';
import { growFrames } from '../shared/creative';
import { attachMark, scaleMarks } from '../shared/marks';
import { place } from '../shared/layout';
import { readFile, writeFile, rename, mkdir, open, unlink, stat } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { boardFile, boardLockFile, changeSnapshotFile, assetHistoryDir, slotDir } from '../shared/paths';
import { boardStateSchema } from '../shared/schema';
import type {
  BoardState,
  BoardPatch,
  BoardNode,
  BoardEdge,
  Graph,
  ScopedEntities,
  ChangeRecord,
  ChangeKind,
  Status,
  NoteKind,
  AssetMeta,
  UiOp,
  Mode,
} from '../shared/types';

export class BoardError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export class RevisionMismatch extends BoardError {
  constructor(
    public expected: number,
    public actual: number,
  ) {
    super('revision_mismatch', `Revision mismatch: expected ${expected}, found ${actual}`);
  }
}
export class LockedEntityError extends BoardError {
  constructor(message: string) {
    super('locked_entity', message);
  }
}
export class ValidationError extends BoardError {
  constructor(message: string) {
    super('validation_error', message);
  }
}
export class ChangeConflictError extends BoardError {
  constructor(message: string) {
    super('change_conflict', message);
  }
}

export const getRoot = () => resolve(process.env.BOARD_ROOT ?? join(process.cwd(), '.agent-board'));
export const getBoardName = () => process.env.BOARD_NAME ?? 'default';

const clone = <T>(value: T): T => structuredClone(value);
const mapById = <T extends { id: string }>(items: T[]) => new Map(items.map((item) => [item.id, item]));

export async function withLock<T>(root: string, fn: () => Promise<T>): Promise<T> {
  const lockPath = boardLockFile(root);
  await mkdir(dirname(lockPath), { recursive: true });
  const token = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const deadline = Date.now() + 5000;
  let acquired = false;

  while (!acquired) {
    try {
      const handle = await open(lockPath, 'wx');
      try {
        await handle.writeFile(JSON.stringify({ token, ts: Date.now() }));
      } finally {
        await handle.close();
      }
      acquired = true;
    } catch (error) {
      const code=(error as NodeJS.ErrnoException).code;
      // Windows can report a sharing violation while the previous owner unlinks the file.
      if(process.platform==='win32' && (code==='EPERM'||code==='EBUSY') && Date.now()<deadline){
        await new Promise(done=>setTimeout(done,20));
        continue;
      }
      if(code!=='EEXIST') throw error;
      let stale = false;
      try {
        const data = JSON.parse(await readFile(lockPath, 'utf8'));
        stale = Date.now() - data.ts > 5000;
      } catch {
        // Another writer can be between exclusive creation and writing its token.
        const info = await stat(lockPath).catch(() => undefined);
        stale = !!info && Date.now() - info.mtimeMs > 5000;
      }
      if (stale) {
        try {
          await unlink(lockPath);
          continue;
        } catch {
          /* another writer won the stale sweep */
        }
      }
      if (Date.now() > deadline) throw new BoardError('lock_timeout', 'Timed out acquiring board lock');
      await new Promise((done) => setTimeout(done, 20));
    }
  }

  try {
    return await fn();
  } finally {
    try {
      const owner = JSON.parse(await readFile(lockPath, 'utf8'));
      if (owner.token === token) await unlink(lockPath);
    } catch {
      /* best effort */
    }
  }
}

export async function writeAtomic(path: string, data: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  await writeFile(tmp, JSON.stringify(data, null, 2));
  for (let attempt = 0; ; attempt++) {
    try {
      await rename(tmp, path);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (attempt >= 5 || (code !== 'EPERM' && code !== 'EBUSY')) {
        await unlink(tmp).catch(() => {});
        throw error;
      }
      await new Promise(resolve => setTimeout(resolve, 15 * (attempt + 1)));
    }
  }
}

export async function ensureBoard(root: string, board: string): Promise<void> {
  const path = boardFile(root, board);
  try {
    await stat(path);
    return;
  } catch {
    /* create minimal board */
  }
  await writeAtomic(path, {
    schemaVersion: 1,
    boardId: board,
    name: board,
    revision: 1,
    mode: 'review',
    graph: { nodes: [], edges: [], assets: {} },
    changes: [],
    updatedAt: new Date().toISOString(),
  } satisfies BoardState);
}

export async function readBoard(root: string, board: string): Promise<BoardState> {
  await ensureBoard(root, board);
  return boardStateSchema.parse(JSON.parse(await readFile(boardFile(root, board), 'utf8')));
}

export async function mutateBoard<T>(
  root: string,
  board: string,
  expectedRevision: number | undefined,
  mutator: (draft: BoardState) => T | Promise<T>,
  allowArchived=false,
): Promise<{ state: BoardState; result: T }> {
  return withLock(root, async () => {
    const current = await readBoard(root, board);
    if (expectedRevision !== undefined && current.revision !== expectedRevision) {
      throw new RevisionMismatch(expectedRevision, current.revision);
    }
    if(current.archived && !allowArchived)throw new ValidationError('Unarchive the board before editing');
    const draft = clone(current);
    const result = await mutator(draft);
    draft.revision = current.revision + 1;
    const changed = <T>(a: T[], b: T[], key: (v: T) => string) => {
      const old = new Map(a.map((v) => [key(v), JSON.stringify(v)]));
      const next = new Map(b.map((v) => [key(v), JSON.stringify(v)]));
      return [...new Set([...old.keys(), ...next.keys()])].filter((id) => old.get(id) !== next.get(id));
    };
    const { nodes, edges, assets } = draft.graph;
    const ids = new Set(nodes.map((n) => n.id));
    const aliases = nodes.flatMap(n=>n.alias?[n.alias]:[]);
    if(new Set(aliases).size!==aliases.length || aliases.some(key=>ids.has(key)))
      throw new ValidationError('Duplicate alias or ID conflict. Choose a new namespace.');
    for (const n of nodes) {
      if (n.markedImage && !ids.has(n.markedImage)) delete n.markedImage;
      if ((n.width ?? 0) > 20000 || (n.height ?? 0) > 20000)
        throw new ValidationError('Item exceeds the canvas size limit');
    }
    if (draft.focus) draft.focus = draft.focus.filter((id) => ids.has(id));
    if (
      ids.size !== nodes.length ||
      new Set(edges.map((e) => e.id)).size !== edges.length ||
      edges.some((e) => !ids.has(e.source) || !ids.has(e.target))
    )
      throw new ValidationError('Invalid graph links or duplicate IDs');
    // Only changes affecting instructions should wake a waiting agent.
    const previous = new Map(current.graph.nodes.map(n => [n.id, n]));
    const signals = nodes.filter(n => {
      const old = previous.get(n.id);
      if (n.messages?.at(-1)?.id !== old?.messages?.at(-1)?.id) return true;
      if (n.intent !== old?.intent) return true;
      if (!n.intent && !n.messages?.length) return false;
      return old?.humanNotes !== n.humanNotes || old?.title !== n.title ||
        old?.markedImage !== n.markedImage || old?.locked !== n.locked ||
        (old?.status !== n.status && old?.agentNotes.length === n.agentNotes.length);
    }).map(n => n.id);
    for (const n of previous.values())
      if (!ids.has(n.id) && (n.intent || n.messages?.length)) signals.push(n.id);
    draft.journal = [
      ...(current.journal ?? []).slice(-99),
      {
        revision: draft.revision,
        signals,
        focusChanged: JSON.stringify(current.focus ?? []) !== JSON.stringify(draft.focus ?? []),
        nodes: changed(current.graph.nodes, nodes, (n) => n.id),
        edges: changed(current.graph.edges, edges, (e) => e.id),
        assets: changed(Object.entries(current.graph.assets), Object.entries(assets), (v) => v[0]),
        changes: changed(current.changes, draft.changes, (c) => c.changeId),
      },
    ];
    draft.updatedAt = new Date().toISOString();
    await writeAtomic(boardFile(root, board), draft);
    return { state: draft, result };
  });
}

function edgeStructuralChanged(a: BoardEdge, b: BoardEdge): boolean {
  return (
    a.source !== b.source ||
    a.target !== b.target ||
    a.sourcePort !== b.sourcePort || a.targetPort !== b.targetPort ||
    a.route !== b.route || a.dashed !== b.dashed || a.direction !== b.direction ||
    a.label !== b.label ||
    a.protocol !== b.protocol ||
    a.note !== b.note ||
    a.locked !== b.locked
  );
}

export function assertPatchAllowed(graph: Graph, patch: BoardPatch): void {
  for (const node of patch.upsertNodes ?? []) {
    const existing = graph.nodes.find((n) => n.id === node.id);
    if (
      existing &&
      (existing.alias !== node.alias || existing.intent !== node.intent || JSON.stringify(existing.messages) !== JSON.stringify(node.messages) ||
        existing.humanNotes !== node.humanNotes ||
        JSON.stringify(existing.agentNotes) !== JSON.stringify(node.agentNotes))
    )
      throw new ValidationError('Preserve existing notes and use add_agent_note');
    if (existing?.locked && JSON.stringify(existing) !== JSON.stringify(node)) {
      throw new LockedEntityError(
        `Locked node ${node.id} cannot be renamed, deleted, rewired, relabelled, or status-changed`,
      );
    }
  }
  for (const id of patch.removeNodeIds ?? []) {
    if (graph.edges.some((e) => e.locked && (e.source === id || e.target === id)))
      throw new LockedEntityError('Cannot remove a locked connection');
    if (graph.nodes.find((n) => n.id === id)?.locked)
      throw new LockedEntityError(`Locked node ${id} cannot be deleted`);
  }
  for (const edge of patch.upsertEdges ?? []) {
    const existing = graph.edges.find((e) => e.id === edge.id);
    if (existing?.locked && edgeStructuralChanged(existing, edge)) {
      throw new LockedEntityError(`Locked edge ${edge.id} cannot be relabelled or rewired`);
    }
  }
  for (const id of patch.removeEdgeIds ?? []) {
    if (graph.edges.find((e) => e.id === id)?.locked)
      throw new LockedEntityError(`Locked edge ${id} cannot be deleted`);
  }
}

export function applyPatch(graph: Graph, patch: BoardPatch): void {
  for (const node of patch.upsertNodes ?? []) {
    const index = graph.nodes.findIndex((n) => n.id === node.id);
    if (index >= 0) graph.nodes[index] = clone(node);
    else graph.nodes.push(clone(node));
  }
  for (const edge of patch.upsertEdges ?? []) {
    const index = graph.edges.findIndex((e) => e.id === edge.id);
    if (index >= 0) graph.edges[index] = clone(edge);
    else graph.edges.push(clone(edge));
  }
  const removedNodes = new Set(patch.removeNodeIds ?? []);
  if (removedNodes.size) {
    graph.nodes = graph.nodes.filter((n) => !removedNodes.has(n.id));
    graph.edges = graph.edges.filter((e) => !removedNodes.has(e.source) && !removedNodes.has(e.target));
  }
  const removedEdges = new Set(patch.removeEdgeIds ?? []);
  if (removedEdges.size) graph.edges = graph.edges.filter((e) => !removedEdges.has(e.id));
  for (const [id, position] of Object.entries(patch.setPositions ?? {})) {
    const node = graph.nodes.find((n) => n.id === id);
    if (node) node.position = clone(position);
  }
  if (patch.assets) Object.assign(graph.assets, clone(patch.assets));
}

function scopeFromGraph(graph: Graph, nodeIds: string[], edgeIds: string[], slots: string[]): ScopedEntities {
  return {
    nodes: nodeIds.map((id) => graph.nodes.find((n) => n.id === id)).filter(Boolean) as BoardNode[],
    edges: edgeIds.map((id) => graph.edges.find((e) => e.id === id)).filter(Boolean) as BoardEdge[],
    assets: Object.fromEntries(
      slots.filter((slot) => graph.assets[slot]).map((slot) => [slot, graph.assets[slot]]),
    ),
  };
}

export function computeScope(before: Graph, patch: BoardPatch) {
  const after = clone(before);
  applyPatch(after, patch);

  const beforeNodes = mapById(before.nodes);
  const afterNodes = mapById(after.nodes);
  const nodeIds = [...new Set([...beforeNodes.keys(), ...afterNodes.keys()])].filter(
    (id) => JSON.stringify(beforeNodes.get(id)) !== JSON.stringify(afterNodes.get(id)),
  );

  const beforeEdges = mapById(before.edges);
  const afterEdges = mapById(after.edges);
  const edgeIds = [...new Set([...beforeEdges.keys(), ...afterEdges.keys()])].filter(
    (id) => JSON.stringify(beforeEdges.get(id)) !== JSON.stringify(afterEdges.get(id)),
  );

  const assetSlots = [...new Set([...Object.keys(before.assets), ...Object.keys(after.assets)])].filter(
    (slot) => JSON.stringify(before.assets[slot]) !== JSON.stringify(after.assets[slot]),
  );

  return {
    after,
    nodeIds,
    edgeIds,
    assetSlots,
    scope: scopeFromGraph(before, nodeIds, edgeIds, assetSlots),
    afterScope: scopeFromGraph(after, nodeIds, edgeIds, assetSlots),
  };
}

export function applyScope(
  graph: Graph,
  before: ScopedEntities,
  after: ScopedEntities,
  direction: 'forward' | 'backward',
) {
  const target = direction === 'forward' ? after : before;
  const other = direction === 'forward' ? before : after;

  for (const id of new Set([...target.nodes.map((n) => n.id), ...other.nodes.map((n) => n.id)])) {
    const node = target.nodes.find((n) => n.id === id);
    const index = graph.nodes.findIndex((n) => n.id === id);
    if (node) {
      if (index >= 0) graph.nodes[index] = clone(node);
      else graph.nodes.push(clone(node));
    } else if (index >= 0) {
      graph.nodes.splice(index, 1);
    }
  }

  for (const id of new Set([...target.edges.map((e) => e.id), ...other.edges.map((e) => e.id)])) {
    const edge = target.edges.find((e) => e.id === id);
    const index = graph.edges.findIndex((e) => e.id === id);
    if (edge) {
      if (index >= 0) graph.edges[index] = clone(edge);
      else graph.edges.push(clone(edge));
    } else if (index >= 0) {
      graph.edges.splice(index, 1);
    }
  }

  for (const slot of new Set([...Object.keys(target.assets), ...Object.keys(other.assets)])) {
    if (target.assets[slot]) graph.assets[slot] = clone(target.assets[slot]);
    else delete graph.assets[slot];
  }

  const liveNodes = new Set(graph.nodes.map((n) => n.id));
  graph.edges = graph.edges.filter((e) => liveNodes.has(e.source) && liveNodes.has(e.target));
}

export function assertScopeUnchanged(graph: Graph, expected: ScopedEntities): void {
  for (const node of expected.nodes) {
    const current = graph.nodes.find((n) => n.id === node.id);
    if (!current || JSON.stringify(current) !== JSON.stringify(node)) {
      throw new ChangeConflictError(
        `Node ${node.id} changed since this change; resolve manually before reverting`,
      );
    }
  }
  for (const edge of expected.edges) {
    const current = graph.edges.find((e) => e.id === edge.id);
    if (!current || JSON.stringify(current) !== JSON.stringify(edge)) {
      throw new ChangeConflictError(
        `Edge ${edge.id} changed since this change; resolve manually before reverting`,
      );
    }
  }
  for (const [slot, meta] of Object.entries(expected.assets)) {
    const current = graph.assets[slot];
    if (!current || JSON.stringify(current) !== JSON.stringify(meta)) {
      throw new ChangeConflictError(
        `Asset slot ${slot} changed since this change; resolve manually before reverting`,
      );
    }
  }
}

function clearMarkers(graph: Graph, change: ChangeRecord): void {
  for (const id of change.affectedNodes) {
    const node = graph.nodes.find((n) => n.id === id);
    if (node) {
      delete node.pendingChangeId;
      if (node.ghost) delete node.ghost;
    }
  }
  for (const id of change.affectedEdges) {
    const edge = graph.edges.find((e) => e.id === id);
    if (edge) {
      delete edge.pendingChangeId;
      if (edge.ghost) delete edge.ghost;
    }
  }
}

async function writeHistory(root: string, change: ChangeRecord): Promise<void> {
  await writeAtomic(changeSnapshotFile(root, change.changeId), change);
}

const newChangeId = () => `chg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export interface CreateChangeOptions {
  author: string;
  rationale: string;
  kind: ChangeKind;
  mode: Mode;
  patch?: BoardPatch;
  prepare?: (draft: BoardState) => BoardPatch | Promise<BoardPatch>;
  stageEdit?: boolean;
  expectedRevision?:number;
  explicitKind?: 'ghost' | 'apply';
}

export async function createChange(root: string, board: string, options: CreateChangeOptions) {
  return mutateBoard(root, board, options.expectedRevision, async (draft) => {
    const patch = options.prepare ? await options.prepare(draft) : (options.patch ?? {});
    const beforeGraph = clone(draft.graph);
    assertPatchAllowed(beforeGraph, patch);

    if (
      options.patch?.upsertNodes?.some((n) => n.ghost || n.pendingChangeId) ||
      options.patch?.upsertEdges?.some((e) => e.ghost || e.pendingChangeId)
    )
      throw new ValidationError('Proposal markers are managed by the board');
    if (options.patch?.assets) throw new ValidationError('Use an asset tool');
    for (const id of Object.keys(patch.setPositions ?? {})) {
      if (beforeGraph.nodes.some((n) => n.id === id && n.locked))
        throw new LockedEntityError('Locked position');
    }
    const ghost = draft.mode === 'review' || options.explicitKind === 'ghost';
    if (ghost && !options.stageEdit) {
      if (Object.keys(patch.setPositions ?? {}).length)
        throw new ValidationError('Review cannot move existing items');
      if (patch.removeNodeIds?.length || patch.removeEdgeIds?.length) {
        throw new ValidationError('Ghost proposals only add nodes and edges; switch to apply mode to remove');
      }
      for (const node of patch.upsertNodes ?? []) {
        if (beforeGraph.nodes.some((n) => n.id === node.id)) {
          throw new ValidationError(`Ghost proposal cannot modify existing node ${node.id}`);
        }
      }
      for (const edge of patch.upsertEdges ?? []) {
        if (beforeGraph.edges.some((e) => e.id === edge.id)) {
          throw new ValidationError(`Ghost proposal cannot modify existing edge ${edge.id}`);
        }
      }
    }

    const { after, nodeIds, edgeIds, assetSlots, scope } = computeScope(beforeGraph, patch);
    if (
      draft.changes.some(
        (c) =>
          c.status === 'pending' &&
          (c.affectedNodes.some((id) => nodeIds.includes(id)) ||
            c.affectedEdges.some((id) => edgeIds.includes(id)) ||
            c.affectedAssetSlots.some((id) => assetSlots.includes(id))),
      )
    )
      throw new ChangeConflictError('Review the overlapping change first');
    const changeId = newChangeId();

    after.nodes = after.nodes.map((node) =>
      nodeIds.includes(node.id) ? { ...node, ghost: ghost || undefined, pendingChangeId: changeId } : node,
    );
    after.edges = after.edges.map((edge) =>
      edgeIds.includes(edge.id) ? { ...edge, ghost: ghost || undefined, pendingChangeId: changeId } : edge,
    );

    const afterScope = scopeFromGraph(after, nodeIds, edgeIds, assetSlots);
    const change: ChangeRecord = {
      changeId,
      kind: ghost ? 'ghost' : options.kind,
      author: options.author,
      createdAt: new Date().toISOString(),
      revision: draft.revision,
      status: 'pending',
      applied: !ghost,
      staged: ghost && (!!options.stageEdit || options.kind === 'asset_replacement'),
      rationale: options.rationale,
      before: scope,
      after: afterScope,
      affectedNodes: nodeIds,
      affectedEdges: edgeIds,
      affectedAssetSlots: assetSlots,
    };

    draft.changes.push(change);
    draft.graph = after;
    if (change.staged) draft.graph = beforeGraph;
    await writeHistory(root, change);
    return change;
  });
}

export async function acceptChange(root: string, board: string, changeId: string) {
  return mutateBoard(root, board, undefined, async (draft) => {
    const change = draft.changes.find((c) => c.changeId === changeId);
    if (!change) throw new ValidationError(`Unknown changeId ${changeId}`);
    if (change.status !== 'pending') throw new ValidationError(`Change ${changeId} is not pending`);

    // Visible proposals already exist on the canvas. Approval keeps any subsequent human edits.
    if (change.staged) {
      assertScopeUnchanged(draft.graph, change.before);
      if(change.before.nodes.length || change.before.edges.length){
        const deleted = new Set(change.before.nodes.filter(n=>!change.after.nodes.some(a=>a.id===n.id)).map(n=>n.id));
        const fresh = change.after.nodes.filter(n=>!change.before.nodes.some(a=>a.id===n.id));
        if(draft.graph.edges.some(e=>!change.affectedEdges.includes(e.id)&&(deleted.has(e.source)||deleted.has(e.target))) ||
          fresh.some(n=>draft.graph.nodes.some(a=>a.id===n.id)))
          throw new ChangeConflictError('Dependencies changed. Reject and propose again.');
      }
      const available=new Set([...draft.graph.nodes,...change.after.nodes].map(n=>n.id));
      if (change.after.edges.some(e=>!available.has(e.source)||!available.has(e.target)||
          (!change.before.edges.some(a=>a.id===e.id)&&draft.graph.edges.some(a=>a.id===e.id))))
        throw new ChangeConflictError('Connection changed. Reject and propose again.');
      applyScope(draft.graph, change.before, change.after, 'forward');
    }
    clearMarkers(draft.graph, change);
    change.applied = true;
    change.status = 'accepted';
    await writeHistory(root, change);
    return change;
  });
}

export async function revertChange(root: string, board: string, changeId: string, reason?: string) {
  return mutateBoard(root, board, undefined, async (draft) => {
    const change = draft.changes.find((c) => c.changeId === changeId);
    if (!change) throw new ValidationError(`Unknown changeId ${changeId}`);
    if (change.status !== 'pending') throw new ValidationError(`Change ${changeId} is not pending`);

    if(!change.staged) assertScopeUnchanged(draft.graph, change.after);
    const removed = new Set(
      change.after.nodes.filter((n) => !change.before.nodes.some((old) => old.id === n.id)).map((n) => n.id),
    );
    if (
      draft.graph.edges.some(
        (e) => !change.affectedEdges.includes(e.id) && (removed.has(e.source) || removed.has(e.target)),
      )
    )
      throw new ChangeConflictError('Remove new dependent connections before reverting');
    if (!change.staged) {
      applyScope(draft.graph, change.before, change.after, 'backward');
      clearMarkers(draft.graph, change);
    }
    change.status = 'reverted';
    change.applied = false;
    change.rejectionReason = reason;
    await writeHistory(root, change);
    return change;
  });
}

const MIME_EXT: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/svg+xml': '.svg',
  'application/pdf': '.pdf',
};
const EXT_MIME: Record<string, string> = Object.fromEntries(
  Object.entries(MIME_EXT).map(([mime, ext]) => [ext, mime]),
);

export async function proposeAssetReplacement(
  root: string,
  board: string,
  options: {
    slot: string;
    sourcePath: string;
    rationale: string;
    author: string;
    mime?: string;
    width?: number;
    height?: number;
    explicitKind?: 'ghost' | 'apply';
  },
) {
  return createChange(root, board, {
    author: options.author,
    rationale: options.rationale,
    kind: 'asset_replacement',
    mode: (await readBoard(root, board)).mode,
    explicitKind: options.explicitKind,
    prepare: async () => {
      const rootAbs = resolve(root);
      const source = resolve(
        isAbsolute(options.sourcePath) ? options.sourcePath : join(rootAbs, options.sourcePath),
      );
      if (source !== rootAbs && !source.startsWith(rootAbs + sep)) {
        throw new ValidationError('sourcePath must be inside the project root');
      }
      let bytes: Buffer;
      try {
        bytes = await readFile(source);
      } catch {
        throw new ValidationError(`Cannot read sourcePath: ${options.sourcePath}`);
      }
      const current = await readBoard(root, board);
      const referencing = current.graph.nodes.filter((n) => n.assetSlot === options.slot);
      if (referencing.some((n) => n.locked)) {
        throw new LockedEntityError(
          `A locked node references slot ${options.slot}; attach a warning note instead`,
        );
      }

      const hash = createHash('sha256').update(bytes).digest('hex');
      const ext = extname(source) || MIME_EXT[options.mime ?? ''] || '';
      const dir = slotDir(rootAbs, options.slot);
      const relativePath = relative(rootAbs, join(dir, `${hash}${ext}`))
        .split('\\')
        .join('/');
      await mkdir(dir, { recursive: true });
      await writeFile(join(rootAbs, relativePath), bytes);

      const previous = current.graph.assets[options.slot];
      if (previous) {
        try {
          const previousBytes = await readFile(resolve(rootAbs, previous.path));
          const previousHash = createHash('sha256').update(previousBytes).digest('hex');
          await mkdir(assetHistoryDir(rootAbs), { recursive: true });
          await writeFile(join(assetHistoryDir(rootAbs), previousHash), previousBytes);
        } catch {
          /* old bytes may already be snapshotted */
        }
      }

      const meta: AssetMeta = {
        slot: options.slot,
        path: relativePath,
        mime: options.mime ?? EXT_MIME[ext] ?? 'application/octet-stream',
        size: bytes.length,
        hash,
        rationale: options.rationale,
        width: options.width,
        height: options.height,
      };
      return { assets: { [options.slot]: meta } };
    },
  });
}

export async function importAsset(
  root: string,
  board: string,
  options: {
    sourcePath: string;
    rationale: string;
    author: string;
    title?: string;
    humanNotes?: string;
    position?: { x: number; y: number };
    mime?: string;
    width?: number;
    height?: number;
    explicitKind?: 'ghost' | 'apply';
  },
) {
  return createChange(root, board, {
    author: options.author,
    rationale: options.rationale,
    kind: 'apply',
    mode: (await readBoard(root, board)).mode,
    explicitKind: options.explicitKind,
    prepare: async () => {
      const rootAbs = resolve(root);
      const source = resolve(
        isAbsolute(options.sourcePath) ? options.sourcePath : join(rootAbs, options.sourcePath),
      );
      if (source !== rootAbs && !source.startsWith(rootAbs + sep)) {
        throw new ValidationError('sourcePath must be inside the project root');
      }
      let bytes: Buffer;
      try {
        bytes = await readFile(source);
      } catch {
        throw new ValidationError(`Cannot read sourcePath: ${options.sourcePath}`);
      }
      const hash = createHash('sha256').update(bytes).digest('hex');
      const ext = extname(source) || MIME_EXT[options.mime ?? ''] || '';
      const current = await readBoard(root, board);

      const baseSlug =
        basename(source, ext)
          .replace(/[^a-z0-9-_]+/gi, '-')
          .toLowerCase()
          .replace(/^-+|-+$/g, '') || 'asset';
      let slot = `asset-${baseSlug}-${hash.slice(0, 8)}`;
      while (current.graph.assets[slot]) slot += `-${Math.random().toString(36).slice(2, 6)}`;

      const dir = slotDir(rootAbs, slot);
      const relativePath = relative(rootAbs, join(dir, `${hash}${ext}`))
        .split('\\')
        .join('/');
      await mkdir(dir, { recursive: true });
      await writeFile(join(rootAbs, relativePath), bytes);

      const meta: AssetMeta = {
        slot,
        path: relativePath,
        mime: options.mime ?? EXT_MIME[ext] ?? 'application/octet-stream',
        size: bytes.length,
        hash,
        rationale: options.rationale,
        width: options.width,
        height: options.height,
      };
      const count = current.graph.nodes.length;
      const node: BoardNode = {
        id: `asset-node-${hash.slice(0, 8)}-${Math.random().toString(36).slice(2, 6)}`,
        title: options.title ?? basename(source),
        type: 'asset',
        status: 'todo',
        position: options.position ?? { x: 80 + (count % 4) * 320, y: 80 + Math.floor(count / 4) * 220 },
        humanNotes: options.humanNotes ?? options.rationale,
        agentNotes: [],
        fileAnchors: [],
        assetSlot: slot,
        locked: false,
      };
      return { upsertNodes: [node], assets: { [slot]: meta } };
    },
  });
}

export async function addAgentNote(
  root: string,
  board: string,
  options: { nodeId: string; author: string; text: string; kind?: NoteKind; status?: Status },
) {
  return mutateBoard(root, board, undefined, (draft) => {
    const node = draft.graph.nodes.find((n) => n.id === options.nodeId);
    if (!node) throw new ValidationError(`Unknown node ${options.nodeId}`);
    node.agentNotes.push({
      id: `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      author: options.author,
      createdAt: new Date().toISOString(),
      kind: options.kind ?? 'finding',
      text: options.text,
      revision: draft.revision,
    });
    if (options.status) {
      if (node.locked)
        throw new LockedEntityError('Cannot change status of a locked node; append a warning note instead');
      node.status = options.status;
    }
    return node;
  });
}

export async function getPathContext(root: string, board: string, from: string, to: string) {
  const state = await readBoard(root, board);
  const ids = new Set(state.graph.nodes.map((n) => n.id));
  if (!ids.has(from) || !ids.has(to)) throw new ValidationError('Unknown node id in path request');

  const adjacency = new Map<string, BoardEdge[]>();
  for (const edge of state.graph.edges) {
    const list = adjacency.get(edge.source) ?? [];
    list.push(edge);
    adjacency.set(edge.source, list);
  }

  const queue = [from];
  const seen = new Set([from]);
  const previous = new Map<string, { node: string; edge: BoardEdge }>();
  while (queue.length) {
    const current = queue.shift()!;
    if (current === to) break;
    for (const edge of adjacency.get(current) ?? []) {
      if (seen.has(edge.target)) continue;
      seen.add(edge.target);
      previous.set(edge.target, { node: current, edge });
      queue.push(edge.target);
    }
  }
  if (!seen.has(to)) return { found: false, nodes: [], edges: [] };

  const nodes: string[] = [to];
  const edges: BoardEdge[] = [];
  let current = to;
  while (current !== from) {
    const step = previous.get(current);
    if (!step) break;
    edges.unshift(step.edge);
    nodes.unshift(step.node);
    current = step.node;
  }
  return {
    found: true,
    nodes: nodes.map((id) => state.graph.nodes.find((n) => n.id === id)).filter(Boolean),
    edges,
  };
}

export function applyUiOp(draft: BoardState, op: UiOp) {
  const graph = draft.graph;
  switch (op.type) {
    case 'message': {
      const node = graph.nodes.find(n => n.id === op.nodeId);
      if (!node) throw new ValidationError('Item missing');
      node.messages ??= [];
      if (!node.messages.some(m => m.id === op.id))
        node.messages.push({id: op.id, text: op.text, revision: draft.revision + 1});
      return;
    }
    case 'fill': {
      const selected=new Set(op.ids);
      for (const n of graph.nodes) if(selected.has(n.id) && !n.portal && n.shape!=='bracket' &&
        (n.type==='rectangle'||n.type==='ellipse')) n.outline=op.outline;
      return;
    }
    case 'focus':
      draft.focus = [...new Set(op.ids)];
      return;
    case 'insert': {
      const node = clone(op.node);
      node.position = place(graph.nodes, node, op.view,op.preferred);
      graph.nodes.push(node);
      return { nodeId: node.id };
    }
    case 'edit':
      applyPatch(graph, op.patch);
      return;
    case 'layout':
      for (const n of graph.nodes) if (Object.hasOwn(op.positions, n.id)) n.position = op.positions[n.id];
      for (const n of graph.nodes)
        if (
          n.type === 'ink' &&
          Object.hasOwn(op.positions, n.id) &&
          (!n.markedImage || !Object.hasOwn(op.positions, n.markedImage))
        )
          attachMark(n, graph);
      growFrames(graph.nodes,new Set(Object.keys(op.positions)));
      return;
    case 'style': {
      const node = graph.nodes.find((n) => n.id === op.id);
      if (!node) throw new ValidationError('Item missing');
      const previous = { ...node };
      Object.assign(node, op.fields);
      fitLabel(node);
      if (node.type === 'asset') scaleMarks(previous, node, graph);
      if(op.fields.width||op.fields.height||op.fields.position)growFrames(graph.nodes,new Set([node.id]));
      return;
    }
    case 'addNode': {
      if (graph.nodes.some((n) => n.id === op.node.id))
        throw new ValidationError(`Duplicate node id ${op.node.id}`);
      const added = clone(op.node);
      attachMark(added, graph);
      graph.nodes.push(added);
      growFrames(graph.nodes,new Set([added.id]));
      return { nodeId: op.node.id };
    }
    case 'addEdge': {
      if (graph.edges.some((e) => e.id === op.edge.id))
        throw new ValidationError(`Duplicate edge id ${op.edge.id}`);
      if (
        !graph.nodes.some((n) => n.id === op.edge.source) ||
        !graph.nodes.some((n) => n.id === op.edge.target)
      ) {
        throw new ValidationError('Edge endpoints must exist');
      }
      graph.edges.push(clone(op.edge));
      return { edgeId: op.edge.id };
    }
    case 'moveNode': {
      const node = graph.nodes.find((n) => n.id === op.nodeId);
      if (!node) throw new ValidationError(`Unknown node ${op.nodeId}`);
      node.position = clone(op.position);
      return { nodeId: node.id };
    }
    case 'renameNode': {
      const node = graph.nodes.find((n) => n.id === op.nodeId);
      if (!node) throw new ValidationError(`Unknown node ${op.nodeId}`);
      node.title = op.title;
      if(fitLabel(node))growFrames(graph.nodes,new Set([node.id]));
      return { nodeId: node.id };
    }
    case 'setIntent': {
      const node = graph.nodes.find(n => n.id === op.nodeId);
      if (!node) throw new ValidationError('Item missing');
      if (op.intent) node.intent = op.intent;
      else delete node.intent;
      return;
    }
    case 'updateHumanNotes': {
      const node = graph.nodes.find((n) => n.id === op.nodeId);
      if (!node) throw new ValidationError(`Unknown node ${op.nodeId}`);
      node.humanNotes = op.text;
      return { nodeId: node.id };
    }
    case 'setLocked': {
      const entity =
        op.target === 'node'
          ? graph.nodes.find((n) => n.id === op.id)
          : graph.edges.find((e) => e.id === op.id);
      if (!entity) throw new ValidationError(`Unknown ${op.target} ${op.id}`);
      entity.locked = op.locked;
      return { id: op.id };
    }
    case 'setStatus': {
      const node = graph.nodes.find((n) => n.id === op.nodeId);
      if (!node) throw new ValidationError(`Unknown node ${op.nodeId}`);
      node.status = op.status;
      return { nodeId: node.id };
    }
    case 'deleteNode': {
      graph.nodes = graph.nodes.filter((n) => n.id !== op.nodeId);
      graph.edges = graph.edges.filter((e) => e.source !== op.nodeId && e.target !== op.nodeId);
      return { nodeId: op.nodeId };
    }
    case 'deleteEdge': {
      graph.edges = graph.edges.filter((e) => e.id !== op.edgeId);
      return { edgeId: op.edgeId };
    }
    case 'updateEdge': {
      const edge = graph.edges.find((e) => e.id === op.edgeId);
      if (!edge) throw new ValidationError(`Unknown edge ${op.edgeId}`);
      edge.label = op.label;
      edge.protocol = op.protocol;
      edge.note = op.note;
      return { edgeId: edge.id };
    }
    case 'setMode': {
      draft.mode = op.mode;
      return { mode: draft.mode };
    }
    default:
      throw new ValidationError('This operation must go through the change pipeline');
  }
}

