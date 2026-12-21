import type { BoardNode, BoardState } from './types';

export function size(n: Pick<BoardNode,'type'|'width'|'height'>) {
  const frame = n.type === 'frame';
  return { width: n.width ?? (frame ? 600 : 210), height: n.height ?? (frame ? 400 : 120) };
}

export function parentOf(n: BoardNode, nodes: BoardNode[]) {
  const { width, height } = size(n);
  const x = n.position.x + width / 2,
    y = n.position.y + height / 2;
  const area = (v: BoardNode) => size(v).width * size(v).height;
  return nodes
    .filter(
      (f) =>
        f.type === 'frame' &&
        f.id !== n.id &&
        (n.type !== 'frame' || area(f) > area(n)) &&
        x >= f.position.x &&
        x <= f.position.x + size(f).width &&
        y >= f.position.y &&
        y <= f.position.y + size(f).height,
    )
    .sort((a, b) => area(a) - area(b))[0]?.id;
}

export function describe(n: BoardNode, nodes: BoardNode[]) {
  return {
    id: n.id,
    type: n.type,
    linkedBoard:n.linkedBoard,alias:n.alias, outline:n.outline||undefined, shape: n.shape, portal:n.portal, folded:n.folded, assembly:n.assembly,
    title: n.title,
    at: [Math.round(n.position.x), Math.round(n.position.y)],
    ...size(n),
    frame: parentOf(n, nodes),
    color: n.color,
    asset: n.assetSlot,
    markedImage: n.markedImage,
    markKind: n.markKind,
    intent: n.intent,
    locked: n.locked || undefined,
    notes: n.humanNotes.slice(0, 120) || undefined,
    agentNotes: n.agentNotes.length || undefined,
    status: n.status,
    proposal: n.pendingChangeId,
  };
}

export function delta(s: BoardState, revision: number, offset = 0, limit = 40) {
  const log = (s.journal ?? []).filter((j) => j.revision > revision);
  if (log.length !== s.revision - revision) return { revision: s.revision, refresh: 'find_ideas' };
  const keys = ['nodes', 'edges', 'assets', 'changes'] as const;
  const all = keys.flatMap((key) => [...new Set(log.flatMap((j) => j[key]))].map((id) => ({ key, id })));
  const page = all.slice(offset, offset + limit);
  const ids = (key: (typeof keys)[number]) => page.filter((v) => v.key === key).map((v) => v.id);
  const { nodes, edges, assets } = s.graph;
  const frames = nodes.filter((n) => n.type === 'frame');
  return {
    revision: s.revision,
    mode: s.mode,
    focus: s.focus,
    next: offset + limit < all.length ? offset + limit : undefined,
    nodes: ids('nodes').map((id) => {
      const n = nodes.find((v) => v.id === id);
      if (!n) return { removed: id };
      const notes = n.agentNotes.filter((a) => a.revision >= revision);
      return {
        ...describe(n, frames),
        title: n.title.slice(0, 160),
        annotations: notes.slice(-3).map((a) => ({ by: a.author, kind: a.kind, text: a.text.slice(0, 220) })),
      };
    }),
    edges: ids('edges').map((id) => edges.find((e) => e.id === id) ?? { removed: id }),
    assets: ids('assets').map((slot) =>
      assets[slot] ? { slot, hash: assets[slot].hash } : { removed: slot },
    ),
    changes: ids('changes').map((id) => ({ id, status: s.changes.find((c) => c.changeId === id)?.status })),
  };
}


