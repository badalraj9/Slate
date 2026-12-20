import type { Mode } from '../../shared/types';
import { Glyph } from './Tools';
export function Toolbar({
  mode,
  pendingCount,
  unread,
  onToggleMode,
  onToggleInspector,
  open,
}: {
  mode: Mode;
  pendingCount: number;
  unread: number;
  onToggleMode: () => void;
  onToggleInspector: () => void;
  open: boolean;
}) {
  return (
    <div className="board-tools" role="toolbar" aria-label="Board options">
      <button
        className={'mode-switch ' + mode}
        onClick={onToggleMode}
        title="Switch between review and automatic apply"
      >
        <i />
        {mode === 'review' ? 'Review' : 'Apply'}
      </button>
      {unread > 0 && <button className="unread" onClick={onToggleInspector}>
        {unread} new
      </button>}
      <button
        onClick={onToggleInspector}
        className="review-log"
        aria-expanded={open}
        title="Proposals and history"
        aria-label="Proposals and history"
      >
        <Glyph name="history" />
        {pendingCount > 0 && <span>{pendingCount} pending</span>}
      </button>
    </div>
  );
}
