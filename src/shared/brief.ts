import type { BoardState } from './types';
import { markBounds } from './marks';

export function compileBrief(board: BoardState, options: {
  ids?: string[]; since?: number; includeDone?: boolean; offset?: number; limit?: number;
} = {}) {
  const { ids, since, includeDone, offset = 0, limit = 20 } = options;
  const { nodes } = board.graph;
  const scope = new Set(ids);
  const log = board.journal?.filter(entry => entry.revision > (since ?? -1)) ?? [];
  const refresh = since !== undefined && log.length !== board.revision - since;
  const changed = since === undefined || refresh ? null : new Set(log.flatMap(entry => entry.nodes));
  const matches = nodes.filter(n =>
    n.intent && (includeDone || n.status !== 'done') &&
    (!scope.size || scope.has(n.id) || !!n.markedImage && scope.has(n.markedImage)) &&
    (!changed || changed.has(n.id) || !!n.markedImage && changed.has(n.markedImage))
  );
  const items = matches.slice(offset, offset + limit).map(n => {
    const region = markBounds(n, board.graph);
    const image = region && nodes.find(v => v.id === region.imageId);
    const latest = n.agentNotes.at(-1);
    return {
      id: n.id, intent: n.intent, target: n.title, status: n.status,
      instruction: n.humanNotes.trim() || undefined,
      locked: n.locked || image?.locked || undefined,
      image: image?.title, region,
      reply: latest && { kind: latest.kind, text: latest.text, by: latest.author },
    };
  });
  return { revision: board.revision, fullRefresh: refresh || undefined, items,
    next: offset + limit < matches.length ? offset + limit : undefined };
}

export function formatBrief(board: BoardState, ids?: string[]) {
  const { items } = compileBrief(board, { ids, limit: board.graph.nodes.length });
  return items.map(item => {
    const r = item.region;
    const location = r ? ' on ' + item.image + (r.tipPercent
      ? ' (arrow tip x/y % ' + r.tipPercent.join(', ') + ')'
      : ' (left/top/right/bottom % ' + r.percentLTRB.join(', ') + ')') : '';
    return [
      item.intent!.toUpperCase() + ' · ' + item.target + location + (item.locked ? ' [locked]' : ''),
      item.instruction, item.reply && item.reply.by + ' · ' + item.reply.kind + ' — ' + item.reply.text,
    ].filter(Boolean).join('\n');
  }).join('\n\n');
}
