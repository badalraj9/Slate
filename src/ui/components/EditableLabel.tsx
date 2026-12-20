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
        {value || 'Label'}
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
