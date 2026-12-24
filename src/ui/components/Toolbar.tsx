import {Menu} from './Chrome';
import {useBoardActions} from '../context';
import type { Mode } from '../../shared/types';
import { Glyph } from './Tools';
export function Toolbar({
  exportFile,selection,mode,
  pendingCount,
  unread,
  onToggleMode,
  onToggleInspector,
  open,
}: {
  exportFile:(format:string)=>void;
  selection:boolean;
  mode: Mode;
  pendingCount: number;
  unread: number;
  onToggleMode: () => void;
  onToggleInspector: () => void;
  open: boolean;
}) {
  const {notice}=useBoardActions();
  return (
    <div className="board-tools" role="toolbar" aria-label="Board options">
      <button className="review-log" onClick={onToggleInspector} aria-expanded={open} title="Proposals and history" aria-label="Proposals and history">
        <Glyph name="chat"/>{(pendingCount||unread)>0&&<sup>{pendingCount||unread}</sup>}
      </button><hr/>
      <Menu kind="share" label="Share and permissions" trigger={<>Share <Glyph name="out"/></>}>
        <small>Board access</small>
        <button onClick={()=>navigator.clipboard.writeText(location.href).then(()=>notice('Board link copied')).catch(()=>notice('Copy the address from your browser'))}>Copy board link ↗</button>
        <p>Requires access to this Slate server.</p>
        <small>Export {selection?'selection':'board'}</small>
        <div className="export-formats">{['svg','png','pdf'].map(f=><button key={f} onClick={()=>exportFile(f)}>{f.toUpperCase()}</button>)}</div>
        <small>Agent edits</small>
        <button onClick={onToggleMode}>{mode==='review'?'Review first · Switch to Apply':'Auto-apply · Switch to Review'}</button>
      </Menu>
    </div>
  );
}
