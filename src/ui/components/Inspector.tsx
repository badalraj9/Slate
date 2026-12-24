import {useState} from 'react';
import {scope} from '../api';
import { ObjectTools, EdgeTools } from './ObjectTools';
import { useBoardActions } from '../context';
import { Feedback } from './Feedback';
import type { BoardState, Status } from '../../shared/types';

interface InspectorProps {
  preview:(id:string)=>void;
  board: BoardState;
  nodeId: string | null;
  edgeId: string | null;
  onClose: () => void;
  openThread: (id: string) => void;
  unread: Set<string>;
}

export function Inspector({ preview,board, nodeId, edgeId, onClose, openThread, unread }: InspectorProps) {
  const { commit } = useBoardActions();
  const node = board.graph.nodes.find((n) => n.id === nodeId);
  const edge = board.graph.edges.find((e) => e.id === edgeId);
  const [messages,tab]=useState(true);
  const [filter,search]=useState('');
  const inbox=!node&&!edge;
  const pending = board.changes.filter((c) => c.status === 'pending');
  const recent = (n: typeof board.graph.nodes[number]) =>
    Math.max(n.messages?.at(-1)?.revision ?? -1, (n.agentNotes.at(-1)?.revision ?? -2) + 1);
  const threads = node || edge ? [] : board.graph.nodes.filter(n => recent(n) >= 0)
    .sort((a,b) => Number(unread.has(b.id)) - Number(unread.has(a.id)) || recent(b) - recent(a));

  return (
    <section role="dialog" className={inbox?'inspector inbox':'inspector'} aria-label={node || edge ? 'Details' : 'Review changes'}>
      <div className="inspector-head">
        <span>{node ? 'Details' : edge ? 'Connection' : messages?'Messages':'Review'}</span>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
          ×
        </button>
      </div>

      {inbox&&<nav><button aria-pressed={messages} onClick={()=>tab(true)}>Chats</button><button aria-pressed={!messages} onClick={()=>tab(false)}>Proposals {pending.length||''} & history</button></nav>}
      {inbox&&messages&&<input type="search" placeholder="Search conversations" aria-label="Search conversations" value={filter} onChange={e=>search(e.target.value)}/>}
      <div className="inspector-scroll" key={String(messages)}>
        {inbox&&messages&&!threads.length&&<p>Select an object and click its chat bubble to start a conversation.</p>}
        {messages&&!!threads.length && <section className="inspect-section thread-list">

          {threads.map(n => {
            const mine = n.messages?.at(-1);
            const last = mine && mine.revision === recent(n) ? mine : n.agentNotes.at(-1);
            if(!(n.title+' '+(last?.text??'')).toLowerCase().includes(filter.toLowerCase()))return null;
            const author=last&&'author' in last?String(last.author):'You';
            return <button key={n.id} className={unread.has(n.id) ? 'unread' : ''} onClick={()=>openThread(n.id)}>
              <i>{author.slice(0,1).toUpperCase()}</i><span><b>{n.title.split('\n')[0]}</b><small>{author} · {last?.text}</small></span>
            </button>;
          })}
        </section>}
        {node && <button className="btn" onClick={()=>openThread(node.id)}>Discuss this item</button>}
        {node && <ObjectTools node={node} graph={board.graph}/>}
        {edge && <EdgeTools edge={edge}/>}
        {!edge && (!inbox||!messages) && <Feedback key={node?.id ?? 'review'} board={board} node={node}/>}
        {node && (
          <>
            <section className="inspect-section">
              {['sticky', 'frame', 'rectangle', 'ellipse', 'text', 'ink'].includes(node.type) && (
                <div className="swatches">
                  {['#ffe399', '#ffacb5', '#bcabff', '#86dbff', '#87ebc4', '#fafafa'].map((color) => (
                    <button
                      key={color}
                      title={color}
                      aria-pressed={node.color === color}
                      style={{ background: color }}
                      onClick={() => void commit({ type: 'style', id: node.id, fields: { color } })}
                    />
                  ))}
                </div>
              )}
              <label className="field-label" htmlFor="inspect-title">
                Title
              </label>
              <input
                id="inspect-title"
                key={`${node.id}-title-${node.title}`}
                className="field"
                defaultValue={node.title}
                onBlur={(event) => {
                  const title = event.currentTarget.value.trim();
                  if (title && title !== node.title)
                    void commit({ type: 'renameNode', nodeId: node.id, title });
                }}
              />
            </section>

            <section className="inspect-section">
              <label className="field-label" htmlFor="inspect-status">
                Status
              </label>
              <select
                id="inspect-status"
                className="field"
                value={node.status}
                onChange={(event) =>
                  void commit({
                    type: 'setStatus',
                    nodeId: node.id,
                    status: event.currentTarget.value as Status,
                  })
                }
              >
                <option value="todo">Not started</option>
                <option value="in_progress">In progress</option>
                <option value="done">Done</option>
                <option value="blocked">Blocked</option>
              </select>
            </section>

            {!node.intent && <section className="inspect-section">
              <label className="field-label" htmlFor="inspect-notes">
                Notes
              </label>
              <textarea
                id="inspect-notes"
                key={`${node.id}-notes-${node.humanNotes}`}
                className="field field--area"
                defaultValue={node.humanNotes}
                rows={3}
                onBlur={(event) => {
                  const text = event.currentTarget.value;
                  if (text !== node.humanNotes)
                    void commit({ type: 'updateHumanNotes', nodeId: node.id, text });
                }}
              />
            </section>}

            <section className="inspect-section inspect-row">
              <span className="field-label">Lock for agents</span>
              <input
                type="checkbox"
                checked={node.locked}
                onChange={(event) =>
                  void commit({
                    type: 'setLocked',
                    target: 'node',
                    id: node.id,
                    locked: event.currentTarget.checked,
                  })
                }
              />
            </section>

            {node.fileAnchors.length > 0 && (
              <section className="inspect-section">
                <span className="field-label">File anchors</span>
                <ul className="anchor-list">
                  {node.fileAnchors.map((anchor) => (
                    <li key={anchor.path}>{anchor.path}</li>
                  ))}
                </ul>
              </section>
            )}

            <section className="inspect-section">
              <span className="field-label">Agent notes · {node.agentNotes.length}</span>
              {node.agentNotes.length === 0 ? (
                <p className="empty-line">No agent notes yet.</p>
              ) : (
                <ul className="note-list">
                  {node.agentNotes.map((note) => (
                    <li key={note.id}>
                      <span className={`note-kind note-kind--${note.kind}`}>{note.kind}</span>
                      <span className="note-text">{note.text}</span>
                      <small>
                        {note.author} · r{note.revision}
                      </small>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="inspect-section">
              <button
                type="button"
                className="btn btn--danger"
                onClick={() => void commit({ type: 'deleteNode', nodeId: node.id })}
              >
                Delete item
              </button>
            </section>
          </>
        )}

        {edge && (
          <>
            <section className="inspect-section">
              <span className="field-label">Connection</span>
              <p className="edge-route">
                {board.graph.nodes.find((n) => n.id === edge.source)?.title} <span aria-hidden="true">→</span>{' '}
                {board.graph.nodes.find((n) => n.id === edge.target)?.title}
              </p>
            </section>
            <section className="inspect-section">
              <label className="field-label" htmlFor="inspect-label">
                Label
              </label>
              <input
                id="inspect-label"
                key={`${edge.id}-label-${edge.label}`}
                className="field"
                defaultValue={edge.label}
                onBlur={(event) =>
                  void commit({
                    type: 'updateEdge',
                    edgeId: edge.id,
                    label: event.currentTarget.value,
                    protocol: edge.protocol,
                    note: edge.note,
                  })
                }
              />
            </section>
            <section className="inspect-section">
              <label className="field-label" htmlFor="inspect-protocol">
                Protocol
              </label>
              <input
                id="inspect-protocol"
                key={`${edge.id}-protocol-${edge.protocol}`}
                className="field"
                defaultValue={edge.protocol ?? ''}
                onBlur={(event) =>
                  void commit({
                    type: 'updateEdge',
                    edgeId: edge.id,
                    label: edge.label,
                    protocol: event.currentTarget.value || undefined,
                    note: edge.note,
                  })
                }
              />
            </section>
            <section className="inspect-section inspect-row">
              <span className="field-label">Lock for agents</span>
              <input
                type="checkbox"
                checked={edge.locked}
                onChange={(event) =>
                  void commit({
                    type: 'setLocked',
                    target: 'edge',
                    id: edge.id,
                    locked: event.currentTarget.checked,
                  })
                }
              />
            </section>
            <section className="inspect-section">
              <button
                type="button"
                className="btn btn--danger"
                onClick={() => void commit({ type: 'deleteEdge', edgeId: edge.id })}
              >
                Delete connection
              </button>
            </section>
          </>
        )}

        {inbox && !messages && (
          <>
            {pending.map((change) => (
              <section key={change.changeId} className="inspect-section change-card">
                <span className="field-label">Proposal from {change.author}</span>
                <p>{change.rationale}</p>
                {change.staged&&!change.affectedAssetSlots.length&&<button className="patch-link" onClick={()=>preview(change.changeId)}>
                  Preview · {change.affectedNodes.length} objects · {change.affectedEdges.length} links
                </button>}
                {change.affectedAssetSlots.map((slot) => (
                  <img
                    key={slot}
                    alt="Proposed reference"
                    src={
                      '/api/image?'+scope+'&slot=' +
                      encodeURIComponent(slot) +
                      '&change=' +
                      encodeURIComponent(change.changeId)
                    }
                  />
                ))}
                <div className="proposal-actions">
                  <button
                    type="button"
                    className="btn btn--accept"
                    onClick={() => void commit({ type: 'acceptChange', changeId: change.changeId })}
                  >
                    Accept ✓
                  </button>
                  <button
                    type="button"
                    className="btn btn--revert"
                    onClick={() =>
                      void commit({
                        type: 'revertChange',
                        changeId: change.changeId,
                        reason: 'Rejected from inspector',
                      })
                    }
                  >
                    Revert ✗
                  </button>
                </div>
              </section>
            ))}

            <section className="inspect-section">
              <span className="field-label">Recent changes</span>
              {board.changes.length === 0 ? (
                <p className="empty-line">No changes recorded.</p>
              ) : (
                <ul className="change-list">
                  {board.changes
                    .slice(-6)
                    .reverse()
                    .map((item) => (
                      <li key={item.changeId}>
                        <span className={`change-status change-status--${item.status}`}>{item.status}</span>
                        <span className="change-kind">{item.kind}</span>
                        <small>{item.rationale}</small>
                      </li>
                    ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </section>
  );
}

