import { useEffect, useRef, useState } from 'react';
import type { BoardNode } from '../../shared/types';

export function Thread({ node, back, close, send, draft, edit, waiting }: {
  back:()=>void;
  waiting: boolean;
  node: BoardNode;
  close: () => void;
  send: (text: string) => Promise<boolean>;
  draft: string;
  edit: (text: string) => void;
}) {
  const [posting, setPosting] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const entries = [
    ...node.agentNotes.map(n => ({...n, revision:n.revision + 1, mine:false})),
    ...(node.messages ?? []).map(m => ({...m, author:'You', kind:'', mine:true})),
  ].sort((a,b) => a.revision - b.revision);
  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [entries.length]);
  async function post() {
    if (posting || !draft.trim()) return;
    setPosting(true);
    try {
      if (await send(draft.trim())) edit('');
    } finally {
      setPosting(false);
      input.current?.focus();
    }
  }
  return <section className="inspector thread" role="dialog" aria-label="Board conversation">
    <div className="inspector-head">
      <button className="icon-btn" aria-label="Back to messages" onClick={back}>‹</button><strong title={node.title}>{node.title.split('\n')[0]}</strong>
      <button className="icon-btn" aria-label="Close conversation" onClick={close}>×</button>
    </div>
    <div className="thread-log" role="log" ref={list}>
      {(node.intent || node.humanNotes) && <p className="thread-context">{node.intent && <b>{node.intent} · </b>}{node.humanNotes}</p>}
      {entries.map(entry => <article key={entry.id} className={entry.mine ? 'mine' : ''}>
        <small>{entry.author}{entry.kind && ' · ' + entry.kind}</small>
        <p>{entry.text}</p>
      </article>)}
    </div>
    <div className="thread-write">
      <textarea ref={input} value={draft} rows={1} maxLength={2000} autoFocus readOnly={posting}
        aria-label="Message about selection" placeholder="Ask about this…"
        onChange={e=>edit(e.target.value)}
        onKeyDown={e=>{
          if(e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void post();
          }
        }}/>
      <button aria-label="Post to board" title="Post to board (Enter)" disabled={posting || !draft.trim()} onClick={()=>void post()}>↑</button>
    </div>
    <small className="thread-hint" role="status">{waiting ? 'Agent listening · Enter to send' : 'Posts stay on this board · Ping your agent to check'}</small>
  </section>;
}
