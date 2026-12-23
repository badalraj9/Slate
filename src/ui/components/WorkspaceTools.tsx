import {cardFont} from '../../shared/fit';
import {canFill} from './FillChoice';
import {useBoardActions} from '../context';
import { Glyph } from './Tools';
import { Float } from './Float';
import { useEffect, useRef, useState } from 'react';
import { useReactFlow } from '@xyflow/react';
import type { BoardNode, BoardState } from '../../shared/types';
import type { Arrangement } from '../../shared/layout';
import type { BoardFlowNode, BoardFlowEdge } from '../types';
import { size } from '../../shared/spatial';

interface Props {
  board: BoardState;
  count: number;
  selection:Set<string>;
  edgeSelected: boolean;
  remove: () => void;
  hidden: boolean;
  canUndo: boolean;
  canRedo: boolean;
  history: (direction: 'undo' | 'redo') => void;
  organize: (action: Arrangement) => void;
  inspect: () => void;
  chat: () => void;
  focus: (clear: boolean) => void;
}

const layouts: [Arrangement, string][] = [
  ['left', 'Align left'],
  ['top', 'Align top'],
  ['row', 'Row'],
  ['column', 'Column'],
  ['grid', 'Grid'],
];

export function WorkspaceTools({
  board,
  count,selection,
  edgeSelected,
  remove,
  hidden,
  history,
  canUndo,
  canRedo,
  organize,
  inspect,
  chat,
  focus,
}: Props) {
  const flow = useReactFlow<BoardFlowNode, BoardFlowEdge>();
  const {commit}=useBoardActions();
  const single=count===1?board.graph.nodes.find(n=>selection.has(n.id)):undefined;
  const editable=single&&!single.pendingChangeId&&!single.locked&&single.type!=='ink'&&!single.assetSlot?single:undefined;
  const pending=count===1&&!hidden?board.graph.nodes.find(n=>selection.has(n.id))?.pendingChangeId:undefined;
  const change=pending?board.changes.find(c=>c.changeId===pending&&c.status==='pending'):undefined;
  const fillable=count?board.graph.nodes.filter(n=>selection.has(n.id)&&canFill(n)):[];
  const toOutline=fillable.some(n=>!n.outline);
  const fillLabel=toOutline?'Make outline only':'Fill shapes';
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const search = useRef<HTMLInputElement>(null);
  const matches = open
    ? board.graph.nodes
        .filter((n) =>
          [n.title, n.type, n.humanNotes, n.tags?.join(' '), ...n.agentNotes.map((a) => a.text)]
            .join(' ')
            .toLowerCase()
            .includes(query.trim().toLowerCase()),
        )
        .slice(0, 30)
    : [];

  function jump(n: BoardNode) {
    flow.setNodes((ns) => ns.map((v) => ({ ...v, selected: v.id === n.id })));
    flow.setEdges((es) => es.map((e) => ({ ...e, selected: false })));
    const { width, height } = size(n);
    void flow.setCenter(n.position.x + width / 2, n.position.y + height / 2, {
      zoom: Math.min(1.15, (innerWidth - 120) / (width + 110), innerHeight / (height + 170)),
      duration: 240,
    });
    setOpen(false);
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false);
        return;
      }
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'k') {
        e.preventDefault();
        setOpen(true);
        search.current?.select();
        return;
      }
      if ((e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable]')) return;
      if (!['z', 'y', 'd', 'g', 'a'].includes(k)) return;
      e.preventDefault();
      if (k === 'a') flow.setNodes((ns) => ns.map((n) => ({ ...n, selected: true })));
      else if (k === 'd' || k === 'g') {
        if (count) organize(k === 'd' ? 'duplicate' : 'frame');
      } else history(k === 'y' || e.shiftKey ? 'redo' : 'undo');
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  useEffect(()=>{const show=()=>setOpen(true);window.addEventListener('find-board',show);return ()=>window.removeEventListener('find-board',show)},[]);
  return (
    <>
      <div className="quick" role="toolbar" aria-label="History and search">
        <button title="Undo (Ctrl Z)" aria-label="Undo" disabled={!canUndo} onClick={() => history('undo')}>
          <Glyph name="undo" />
        </button>
        <button
          title="Redo (Ctrl Shift Z)"
          aria-label="Redo"
          disabled={!canRedo}
          onClick={() => history('redo')}
        >
          <Glyph name="redo" />
        </button>
        <hr/><button aria-label="History" title="History · Ctrl S" onClick={()=>window.dispatchEvent(new CustomEvent('desk',{detail:'Versions'}))}><Glyph name="history"/></button>
      </div>
      {!!board.focus?.length && (
        <button
          className="focus-clear"
          title="Clear the saved selection for Codex"
          onClick={() => focus(true)}
        >
          {board.focus.length} in focus ×
        </button>
      )}
      {!hidden && (count > 0 || edgeSelected) && (
        <Float>
          <div className="arrange" role="toolbar" aria-label="Selection">
            {editable&&<>
              <button title="Bold" aria-label="Bold" aria-pressed={editable.typography?.bold??true}
                onClick={()=>void commit({type:'style',id:editable.id,fields:{typography:{italic:false,align:'center',size:cardFont(editable),...editable.typography,bold:!(editable.typography?.bold??true)}}})}><b>B</b></button>
              <button title="Italic" aria-label="Italic" aria-pressed={!!editable.typography?.italic}
                onClick={()=>void commit({type:'style',id:editable.id,fields:{typography:{bold:true,align:'center',size:cardFont(editable),...editable.typography,italic:!editable.typography?.italic}}})}><em>I</em></button>
              {canFill(editable)&&['#b39ee9','#83b69d','#e7a077'].map(color=><button key={color} title={'Tint '+color} aria-label={'Tint '+color} className="tint" style={{backgroundColor:color}} onClick={()=>void commit({type:'style',id:editable.id,fields:{color}})}/>)}
              <hr/>
            </>}
            {count > 1 &&
              layouts.map(([value, name]) => (
                <button key={value} aria-label={name} title={name} onClick={() => organize(value)}>
                  <Glyph name={value} />
                </button>
              ))}
            {count > 0 && (
              <>
                <button
                  aria-label="Frame selection"
                  title="Wrap in frame (Ctrl G)"
                  onClick={() => organize('frame')}
                >
                  <Glyph name="frame" />
                </button>
                <button
                  aria-label="Duplicate"
                  title="Duplicate (Ctrl D)"
                  onClick={() => organize('duplicate')}
                >
                  <Glyph name="duplicate" />
                </button>
                <button
                  className="focus-set" aria-label="Focus for Codex"
                  disabled={count > 12}
                  title="Mark up to 12 items for your next message"
                  onClick={() => focus(false)}
                >
                  <Glyph name="focus" />
                </button>
              </>
            )}
            {!!fillable.length&&<button aria-label={fillLabel} title={fillLabel}
              onClick={()=>void commit({type:'fill',ids:fillable.map(n=>n.id),outline:toOutline})}>
              <svg width="17" height="17" viewBox="0 0 18 18" aria-hidden="true">
                <rect x="2.5" y="2.5" width="13" height="13" rx="3.5" fill={toOutline?'none':'currentColor'} stroke="currentColor" strokeWidth="1.6"/>
              </svg>
            </button>}
            {count === 1 && <button title="Discuss this item" aria-label="Discuss this item" onClick={chat}>
              <Glyph name="chat" />
            </button>}
            {count <= 1 && (
              <button aria-label="Details" title="Details" onClick={inspect}>
                <Glyph name="details" />
              </button>
            )}
            <button title="Delete selection" aria-label="Delete selection" onClick={remove}>
              <Glyph name="trash" />
            </button>
          </div>
        </Float>
      )}
      {change&&<Float details><aside className="decision">
        <b>✦ {change.author}</b><p>{change.rationale}</p>
        <small>Entire proposal · {change.affectedNodes.length} objects</small>
        <div><button className="primary" onClick={()=>void commit({type:'acceptChange',changeId:change.changeId})}>Accept</button>
        <button onClick={()=>void commit({type:'revertChange',changeId:change.changeId,reason:'Dismissed on board'})}>Dismiss</button></div>
      </aside></Float>}
      {open && (
        <div
          className="search-shade"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div role="dialog" aria-label="Find on board" className="finder">
            <input
              ref={search}
              autoFocus
              value={query}
              placeholder="Find a title, note or type…"
              aria-label="Find on board"
              onChange={(e) => {
                setQuery(e.target.value);
                setIndex(0);
              }}
              onKeyDown={(e) => {
                if (!matches.length) return;
                if (e.key === 'Enter') jump(matches[index] ?? matches[0]);
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  const next = (index + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length;
                  setIndex(next);
                  e.currentTarget.parentElement
                    ?.querySelectorAll('button')
                    [next]?.scrollIntoView({ block: 'nearest' });
                }
              }}
            />
            {!matches.length && <p>No matching ideas</p>}
            {matches.map((n, i) => (
              <button key={n.id} className={i === index ? 'active' : ''} onClick={() => jump(n)}>
                <span>{n.title}</span>
                <small>{n.type}</small>
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
