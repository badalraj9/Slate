import type { BoardState, BoardNode, BoardEdge, UiOp } from '../shared/types';

type Slice = { nodes: BoardNode[]; edges: BoardEdge[] };
export type Step = { before: Slice; after: Slice };

export function capture(before: BoardState, after: BoardState): Step | undefined {
  const entry = after.journal?.at(-1);
  if (!entry || !(entry.nodes.length || entry.edges.length)) return;
  const nodes = new Set(entry.nodes),
    edges = new Set(entry.edges);
  const slice = (s: BoardState) => ({
    nodes: s.graph.nodes.filter((n) => nodes.has(n.id)),
    edges: s.graph.edges.filter((e) => edges.has(e.id)),
  });
  return structuredClone({ before: slice(before), after: slice(after) });
}

// Ignore JSON object key order. Keep array order significant for strokes and annotations.
function stable(value: unknown): string {
  return JSON.stringify(value, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]]),
        )
      : v,
  );
}

export function restore(state: BoardState, step: Step, direction: 'undo' | 'redo'): UiOp {
  const [from, to] = direction === 'undo' ? [step.after, step.before] : [step.before, step.after];
  function compare<T extends { id: string }>(current: T[], source: T[], target: T[]) {
    const present = new Map(current.map((v) => [v.id, v]));
    const expected = new Map(source.map((v) => [v.id, v]));
    const desired = new Set(target.map((v) => v.id));
    for (const id of new Set([...expected.keys(), ...desired])) {
      if (stable(present.get(id)) !== stable(expected.get(id)))
        throw Error('This item changed elsewhere. Its newer edits have been kept.');
    }
    return source.map((v) => v.id).filter((id) => !desired.has(id));
  }
  const removeNodeIds = compare(state.graph.nodes, from.nodes, to.nodes);
  const removeEdgeIds = compare(state.graph.edges, from.edges, to.edges);
  if (
    state.graph.edges.some(
      (e) =>
        !from.edges.some((f) => f.id === e.id) &&
        (removeNodeIds.includes(e.source) || removeNodeIds.includes(e.target)),
    )
  )
    throw Error('A new connection depends on this item. Remove the connection first.');
  for (const v of [...to.nodes, ...to.edges]) {
    if (
      v.pendingChangeId &&
      !state.changes.some((c) => c.changeId === v.pendingChangeId && c.status === 'pending')
    )
      throw Error('This proposal has already been resolved.');
  }
  return {
    type: 'edit',
    patch: { upsertNodes: to.nodes, upsertEdges: to.edges, removeNodeIds, removeEdgeIds },
  };
}
