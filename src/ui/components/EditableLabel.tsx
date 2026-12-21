import {displayLabel} from '../../shared/labels';
import { useEffect, useRef, useState } from 'react';

export function EditableLabel({
  value,
  onSave,
  kind = 'Title',
}: {
  value: string;
  onSave: (value: string) => void;
  kind?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const cancelled = useRef(false);
  const active = draft !== null;
  useEffect(() => {
    if (active) field.current?.select();
  }, [active]);
  if (draft === null)
    return (
      <span
        className="inline-label"
        title="Double-click to edit"
        onDoubleClick={(e) => {
          e.stopPropagation();
          cancelled.current = false;
          setDraft(value);
        }}
      >
        {value?displayLabel(value).split(/(\*\*[^*\n]+\*\*|__[^_\n]+__|~~[^~\n]+~~)/g).map((v,i)=>i%2===0?v:
          v.startsWith('**')?<b key={i}>{v.slice(2,-2)}</b>:v.startsWith('__')?<em key={i}>{v.slice(2,-2)}</em>:<s key={i}>{v.slice(2,-2)}</s>):'Label'}
      </span>
    );
  return (
    <textarea
      ref={field}
      aria-label={kind}
      className="inline-input nodrag nopan nowheel"
      rows={2}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if((e.ctrlKey||e.metaKey)&&['b','i'].includes(e.key.toLowerCase())){
          e.preventDefault();
          const el=e.currentTarget,a=el.selectionStart,b=el.selectionEnd;
          const token=e.key.toLowerCase()==='b'?'**':'__';
          setDraft(draft.slice(0,a)+token+draft.slice(a,b)+token+draft.slice(b));
          requestAnimationFrame(()=>el.setSelectionRange(a+2,b+2));
        }
        if (e.key === 'Escape') {
          cancelled.current = true;
          setDraft(null);
        }
        if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      onBlur={() => {
        const next = draft.trim();
        if (!cancelled.current && next && next !== value) onSave(next);
        setDraft(null);
      }}
    />
  );
}
