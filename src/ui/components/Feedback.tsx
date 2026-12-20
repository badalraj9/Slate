import { useRef, useState } from 'react';
import { formatBrief } from '../../shared/brief';
import { intentSchema } from '../../shared/schema';
import type { BoardNode, BoardState } from '../../shared/types';
import { useBoardActions } from '../context';

export function Feedback({ board, node }: { board: BoardState; node?: BoardNode }) {
  const { commit, notice } = useBoardActions();
  const instruction = useRef<HTMLTextAreaElement>(null);
  const [fallback, setFallback] = useState('');
  const brief = formatBrief(board, node ? [node.id] : undefined);
  if (!node && !brief) return null;
  return <section className="inspect-section feedback">
    {node && <>
      <span className="field-label">Intent</span>
      <div className="intent-list">
        {intentSchema.options.map(intent => <button key={intent} aria-pressed={node.intent === intent}
          onClick={() => void commit({ type: 'setIntent', nodeId: node.id, intent: node.intent === intent ? null : intent })}>
          {intent}
        </button>)}
      </div>
      {node.intent && <textarea ref={instruction} className="field field--area" aria-label="Instruction"
        placeholder="What should the agent know?" rows={3} key={node.id + node.humanNotes}
        defaultValue={node.humanNotes} onBlur={e => {
          const text = e.currentTarget.value;
          if (text !== node.humanNotes) void commit({type:'updateHumanNotes', nodeId:node.id, text});
        }}/>}
    </>}
    {brief && <button className="btn" onMouseDown={e => e.preventDefault()} onClick={async () => {
      const field = instruction.current;
      const value = field?.value;
      const output = value !== undefined && node ? formatBrief({...board, graph:{...board.graph,
        nodes:board.graph.nodes.map(n => n.id === node.id ? {...n,humanNotes:value} : n)}}, [node.id]) : brief;
      field?.blur();
      try { await navigator.clipboard.writeText(output); setFallback(''); notice('Brief copied'); }
      catch { setFallback(output); }
    }}>{node ? 'Copy brief' : 'Copy all open instructions'}</button>}
    {fallback && <textarea readOnly className="field" aria-label="Copy manually" value={fallback} onFocus={e=>e.target.select()}/>}
  </section>;
}

