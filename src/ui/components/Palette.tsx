import { defaultOutline } from './FillChoice';
import {Eraser} from './Eraser';
import {Menu} from './Chrome';
import { Glyph } from './Tools';
import { heldShape, simplify, markPath, type MarkKind } from '../stroke';
import { useEffect, useRef, useState } from 'react';
import { useReactFlow } from '@xyflow/react';
import type { BoardNode, Point } from '../../shared/types';
import { useBoardActions } from '../context';

const tools = [
  ['sticky', 'Sticky', 'S', 190, 170],
  ['text', 'Text', 'T', 240, 65],
  ['rectangle', 'Box', 'R', 210, 115],
  ['ellipse', 'Oval', 'O', 200, 130],
  ['frame', 'Frame', 'F', 620, 420],
  ['note', 'Island', 'N', 220, 120],
] as const;
type Tool = (typeof tools)[number];
const xy = (e: { clientX: number; clientY: number }) => ({ x: e.clientX, y: e.clientY });
export function Palette({ remove,library,tool,choose,map,toggleMap }: {tool:string;choose:(v:string)=>void;map:boolean;toggleMap:()=>void; remove: () => void; library:()=>void }) {
  const { commit, notice } = useBoardActions();
  const flow = useReactFlow();
  const [toolMode,setToolMode]=useState<'pen'|'eraser'|null>(null);
  useEffect(()=>{
    const reset=()=>select();
    window.addEventListener('slate-quiet',reset);
    return ()=>window.removeEventListener('slate-quiet',reset);
  },[]);
  const pen=toolMode==='pen';
  const pause=useRef<number>();
  const snap=useRef<ReturnType<typeof heldShape>>();
  const points = useRef<Point[]>([]);
  const path = useRef<SVGPathElement>(null);
  const [kind, setKind] = useState<MarkKind>('pen');
  const [color, setColor] = useState('#292732');
  const frame = useRef(0);
  function select(v='pointer'){clear();setToolMode(null);choose(v)}
  function clear() {
    clearTimeout(pause.current);
    snap.current=undefined;
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    points.current = [];
    path.current?.setAttribute('d', '');
  }
  function togglePen(){choose('pointer');
    clear();
    setToolMode(v=>v==='pen'?null:'pen');
  }
  function toggleEraser(){choose('pointer');
    clear();setToolMode(v=>v==='eraser'?null:'eraser');
  }
  useEffect(() => () => {cancelAnimationFrame(frame.current);clearTimeout(pause.current)}, []);
  const input = useRef<HTMLInputElement>(null);
  const center = () => ({ x: innerWidth * 0.45, y: innerHeight * 0.48 });
  function create(
    fields: Pick<
      BoardNode,
      'position' | 'title' | 'type' | 'width' | 'height' | 'points' | 'color' | 'markKind'
    >,
  ) {
    const id = crypto.randomUUID();
    void commit({
      type: 'addNode',
      node: { id, ...fields, humanNotes: '', agentNotes: [], fileAnchors: [], locked: false, status: 'todo' },
    });
  }
  function viewBounds() {
    const start = flow.screenToFlowPosition({ x: 48, y: 90 });
    const end = flow.screenToFlowPosition({ x: innerWidth - 48, y: innerHeight - 120 });
    return { start, end };
  }
  function add([type, label, , width, height]: Tool) {
    clear();
    select();
    const view = viewBounds();
    void commit({
      type: 'insert',
      view,
      node: {
        id: crypto.randomUUID(),
        type,
        outline: (type==='rectangle'||type==='ellipse') && defaultOutline() ? true : undefined,
        title: type === 'sticky' ? 'New idea' : label,
        width,
        height,
        position: view.start,
        humanNotes: '',
        agentNotes: [],
        fileAnchors: [],
        locked: false,
        status: 'todo',
      },
    });
  }
  async function images(files: File[], at?: Point) {
    if (!files.length) return;
    clear();
    select();
    const p = flow.screenToFlowPosition(at ?? center());
    for (const [i, file] of files.entries()) {
      try {
        if (!file.type.startsWith('image/')) throw Error();
        const img = new Image(),
          url = URL.createObjectURL(file);
        img.src = url;
        try {
          await img.decode();
        } finally {
          URL.revokeObjectURL(url);
        }
        const c = document.createElement('canvas');
        const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
        c.width = Math.max(1, Math.round(img.naturalWidth * scale));
        c.height = Math.max(1, Math.round(img.naturalHeight * scale));
        c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
        await commit({
          type: 'upload',
          view: viewBounds(),
          preferred: at ? {x:p.x-120,y:p.y-90} : undefined,
          title: file.name,
          ratio: c.width / c.height,
          png: c.toDataURL().split(',')[1],
          position: { x: p.x - 120 + i * 42, y: p.y - 90 + i * 42 },
        });
      } catch {
        notice('Could not read image. Try a PNG, JPEG or WebP.');
      }
    }
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        (e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable]') ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.repeat
      )
        return;
      const k = e.key.toUpperCase();
      const tool = tools.find((t) => t[2] === k);
      if (tool) add(tool);
      if(k==='H')select('hand');
      if (k === 'P') togglePen();
      if(k==='E')toggleEraser();
      if (k === 'ESCAPE') {
        clear();
        select();
      }
      if (k === 'DELETE' || k === 'BACKSPACE') remove();
      if (k === '0') void flow.fitView({ duration: 250, padding: 0.36 });
    }
    function drop(e: DragEvent) {
      e.preventDefault();
      void images(Array.from(e.dataTransfer?.files ?? []), xy(e));
    }
    function paste(e: ClipboardEvent) {
      if (e.clipboardData?.files.length) void images(Array.from(e.clipboardData.files));
    }
    function over(e: DragEvent) {
      e.preventDefault();
    }
    window.addEventListener('keydown', key);
    window.addEventListener('drop', drop);
    window.addEventListener('dragover', over);
    window.addEventListener('paste', paste);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('drop', drop);
      window.removeEventListener('dragover', over);
      window.removeEventListener('paste', paste);
    };
  });
  return (
    <>
      <div className="palette" role="toolbar" aria-label="Create">
        {['pointer','hand'].map(v=><button key={v} aria-label={v==='hand'?'Pan':'Select'} title={v==='hand'?'Pan anywhere, even over objects · H':'Select and move objects · Esc'} aria-pressed={!toolMode&&tool===v} onClick={()=>select(v)}><Glyph name={v}/></button>)}
        <hr/>
        {[0,1,3,2].map(i=>{
          const [type,label,key]=tools[i];
          return <button key={type} aria-label={label} title={label+' · '+key} onClick={()=>add(tools[i])}>
            {i===0?<i className="paper-icon"/>:i===1?<em>T</em>:<Glyph name={type}/>}
          </button>
        })}
        <button aria-label="Connect" title="Connect two objects" aria-pressed={tool==='arrow'||tool.startsWith('from:')} onClick={()=>{select('arrow');notice('Choose the start of your connection')}}><Glyph name="arrow"/></button>
        <button aria-label="Pen" title="Pen · P" aria-pressed={pen} onClick={togglePen}><Glyph name="pen"/></button>
        <button aria-label="Eraser" title="Erase ink · E" aria-pressed={toolMode==='eraser'} onClick={toggleEraser}><i className="rubber"/></button>
        <hr/>
        <Menu label="More tools" kind="more" trigger={<Glyph name="plus"/>} onOpen={()=>select()}>
          <button onClick={library}>Shape library <kbd>/</kbd></button>
          <button onClick={()=>add(tools[4])}>Frame <kbd>F</kbd></button>
          <button onClick={()=>add(tools[5])}>Island <kbd>N</kbd></button>
          <button onClick={()=>input.current?.click()}>Import image ↗</button>
          <button onClick={toggleMap}>{map?'Hide':'Show'} minimap</button>
          <button onClick={()=>window.dispatchEvent(new Event('find-board'))}>Find on board <kbd>⌃ K</kbd></button>
          <button onClick={()=>window.dispatchEvent(new Event('commands'))}>Commands & exports <kbd>⌃ J</kbd></button>
          <button onClick={()=>window.dispatchEvent(new CustomEvent('desk',{detail:'Keys'}))}>Keyboard shortcuts <kbd>?</kbd></button>
        </Menu>
        <input
          hidden
          ref={input}
          type="file"
          multiple
          accept="image/*"
          onChange={(e) => {
            void images(Array.from(e.target.files ?? []));
            e.target.value = '';
          }}
        />
      </div>
      {toolMode==='eraser'&&<Eraser done={toggleEraser}/>}
      {pen && (
        <>
          <div className="pen-options swatches">
            {(['pen', 'arrow', 'ring', 'box'] as const).map((tool) => (
              <button
                key={tool}
                className="pen-mode"
                aria-pressed={kind === tool}
                onClick={() => setKind(tool)}
              >
                {tool}
              </button>
            ))}
            {['#292732','#6845d7','#86dbff', '#ffe399', '#ffacb5', '#87ebc4', '#fafafa'].map((c) => (
              <button
                key={c}
                title={'Ink ' + c}
                aria-pressed={color === c}
                style={{ background: c }}
                onClick={() => setColor(c)}
              />
            ))}
            <button className="finish" onClick={togglePen}>
              Done
            </button>
          </div>
          <svg
            className="drawing"
            onPointerDown={(e) => {
              if (!e.isPrimary || e.button !== 0) return;
              clear();
              e.currentTarget.setPointerCapture(e.pointerId);
              points.current = [xy(e)];
            }}
            onPointerMove={(e) => {
              const samples = points.current;
              if (!samples.length || !e.isPrimary) return;
              const countBefore=samples.length;
              const events = e.nativeEvent.getCoalescedEvents?.();
              for (const event of events?.length ? events : [e]) {
                const prev = samples.at(-1)!;
                const next = xy(event);
                if (samples.length < 7999 && Math.hypot(prev.x - next.x, prev.y - next.y) >= 1.3)
                  samples.push(next);
              }
              if(kind==='pen'){
                if(countBefore===samples.length)return;
                clearTimeout(pause.current);
                snap.current=undefined;
                pause.current=window.setTimeout(()=>{
                  const shape=heldShape(samples);
                  if(shape){snap.current=shape;path.current?.setAttribute('d',markPath(shape.points,shape.kind));}
                },400);
              }
              if (!frame.current)
                frame.current = requestAnimationFrame(() => {
                  frame.current = 0;
                  path.current?.setAttribute('d', markPath(samples, kind));
                });
            }}
            onPointerCancel={clear}
            onPointerUp={(e) => {
              if (!e.isPrimary || !points.current.length) return;
              const finalKind=snap.current?.kind??kind;
              const samples=snap.current?.points??(kind === 'pen' ? simplify([...points.current, xy(e)]) : [points.current[0], xy(e)]);
              clear();
              const pts = samples.map((p) => flow.screenToFlowPosition(p));
              if (kind !== 'pen' && Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) < 3) return;
              const xs = pts.map((p) => p.x),
                ys = pts.map((p) => p.y);
              const x = Math.min(...xs) - 4,
                y = Math.min(...ys) - 4;
              create({
                position: { x, y },
                title: finalKind === 'pen' ? 'Sketch' : finalKind,
                type: 'ink',
                markKind: finalKind,
                color,
                width: Math.max(...xs) - x + 4,
                height: Math.max(...ys) - y + 4,
                points: pts.map((p) => ({
                  x: Math.round((p.x - x) * 10) / 10,
                  y: Math.round((p.y - y) * 10) / 10,
                })),
              });
            }}
          >
            <path
              ref={path}
              fill="none"
              stroke={color}
              strokeWidth={3 * flow.getZoom()}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </>
      )}
    </>
  );
}
