import { watchFile, unwatchFile } from 'node:fs';
import { writeFile, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { boardFile } from '../shared/paths';
import { markBounds } from '../shared/marks';
import type { BoardState } from '../shared/types';
import { readBoard } from './store';

export function inbox(state: BoardState, since?: number, offset = 0) {
  const { revision, graph } = state;
  const log = (state.journal ?? []).filter(e => e.revision > (since ?? revision));
  const reset = since !== undefined &&
    (log.length !== revision - since || log.some(e => !e.signals));
  const initial = since === undefined || reset;
  const focus = initial || log.some(e => e.focusChanged) ? state.focus ?? [] : undefined;
  const nodes = new Map(graph.nodes.map(n => [n.id, n]));
  const ids = new Set(focus);
  if (initial) {
    for (const n of graph.nodes) {
      const last = n.messages?.at(-1);
      // Agent notes store the revision before the append.
      if ((last && last.revision > (n.agentNotes.at(-1)?.revision ?? -1)) ||
          (n.intent && n.status !== 'done')) ids.add(n.id);
    }
  } else {
    for (const e of log) for (const id of e.signals!) ids.add(id);
  }
  if (!ids.size && !initial && !focus) return { revision };
  const items = [...ids].slice(offset, offset + 8).map(id => {
    const n = nodes.get(id);
    if (!n) return { id, removed: true };
    const region = markBounds(n, graph);
    const image = region && nodes.get(region.imageId);
    const messages = n.messages?.filter(m => m.revision > (initial ?
      n.agentNotes.at(-1)?.revision ?? -1 : since!));
    const last = n.agentNotes.at(-1);
    return {
      id, title: n.title.slice(0, 120), intent: n.intent, status: n.status,
      locked: n.locked || image?.locked || undefined,
      instruction: n.humanNotes.slice(0, 400) || undefined,
      image: image?.title.slice(0, 80), region,
      question: last?.kind === 'question' && messages?.length ? last.text.slice(0, 240) : undefined,
      messages: messages?.length ? messages.slice(-4).map(m => m.text.slice(0, 500)) : undefined,
      more: n.title.length > 120 || n.humanNotes.length > 400 ||
        (messages && (messages.length > 4 || messages.some(m => m.text.length > 500))) ||
        (last?.kind === 'question' && last.text.length > 240) || undefined,
    };
  });
  return { revision, ...(initial?{mode:state.mode,versions:state.versions?.length??0,
    base:state.baseVersion?(state.versions?.findIndex(v=>v.id===state.baseVersion)??-1)+1:undefined,
    pending:state.changes.filter(c=>c.status==='pending').length}:{}),reset: reset || undefined, focus: focus?.length || !initial ? focus : undefined,
    items, next: offset + 8 < ids.size ? offset + 8 : undefined };
}

// Subscribe before the first read to close the read/watch race. No model calls on idle ticks.
export async function listen(root: string, board: string, since: number | undefined,
  wait: number, offset: number, signal: AbortSignal) {
  const read = async () => inbox(await readBoard(root, board), since, offset);
  if (!wait || since === undefined || offset) return read();
  const path = boardFile(root, board);
  const deadline = Date.now() + wait * 1000;
  const lease = join(dirname(path), '.waiting-' + deadline + '-' + randomUUID());
  let dirty = true;
  let wake: (() => void) | undefined;
  const changed = () => { dirty = true; wake?.(); };
  watchFile(path, { interval: 250, persistent: false }, changed);
  signal.addEventListener('abort', changed);
  try {
    // Each waiting process owns one short-lived marker. Read-only boards still work.
    await writeFile(lease, '', {flag:'wx'}).catch(()=>{});
    while (!signal.aborted) {
      dirty = false;
      const result = await read();
      if ('items' in result || Date.now() >= deadline) return result;
      if (!dirty) await new Promise<void>(resolve => {
        const timer = setTimeout(resolve, deadline - Date.now());
        wake = () => { clearTimeout(timer); resolve(); };
      });
    }
    throw Error('Cancelled');
  } finally {
    signal.removeEventListener('abort', changed);
    unwatchFile(path, changed);
    await unlink(lease).catch(()=>{});
  }
}
