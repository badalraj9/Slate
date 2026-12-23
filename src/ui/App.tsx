import {Motion,AgentCursor} from './components/Motion';
import {magnet} from '../shared/magnet';
import {Commands} from './components/Commands';
import {Pulse} from './components/Pulse';
import {fitLabel} from '../shared/fit';
import {routeGraph} from '../shared/routes';
import { ShapePicker, type Picker } from './components/ShapePicker';
import { CanvasViews } from './components/CanvasViews';
import { ancestors,duplicate } from '../shared/creative';
import { Float } from './components/Float';
import { Thread } from './components/Thread';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useEdgesState,
  useNodesState,
  type Connection,
  type OnNodeDrag,
  type OnSelectionChangeFunc,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { ApiError, getBoard, onBoardUpdated, postOp } from './api';
import { BoardActionsContext } from './context';
import { IslandNode } from './components/IslandNode';
import { CapsuleEdge } from './components/CapsuleEdge';
import { capture, restore, type Step } from './history';
import { placeCreated, moveWithContents, arrange, type Arrangement } from '../shared/layout';
import { WorkspaceTools } from './components/WorkspaceTools';
import { size } from '../shared/spatial';
import { Zoom } from './components/Chrome';
import { Palette } from './components/Palette';
import { Toolbar } from './components/Toolbar';
import {Desk,type Preview} from './components/Desk';
import {Delta} from './components/CanvasViews';
import {workspace} from './api';
import { Inspector } from './components/Inspector';
import type { BoardFlowEdge, BoardFlowNode, BoardActions, IslandData } from './types';
import type { BoardState, UiOp } from '../shared/types';

const nodeTypes = { island: IslandNode };
const edgeTypes = { capsule: CapsuleEdge };

function BoardApp() {
  const flow = useReactFlow<BoardFlowNode, BoardFlowEdge>();
  useEffect(() => {
    let width = innerWidth,
      height = innerHeight;
    function retainCenter() {
      const view = flow.getViewport();
      if (flow.viewportInitialized)
        void flow.setViewport({
          ...view,
          x: view.x + (innerWidth - width) / 2,
          y: view.y + (innerHeight - height) / 2,
        });
      width = innerWidth;
      height = innerHeight;
    }
    window.addEventListener('resize', retainCenter);
    return () => window.removeEventListener('resize', retainCenter);
  }, [flow]);
  const [slideId,setSlideId]=useState<string>();
  const [present,setPresent]=useState(false);
  const [tool,setTool]=useState('pointer');
  const [map,toggleMap]=useState(false);
  const [theme,themeState]=useState(()=>localStorage.getItem('slate.canvas.theme')||'paper');
  const [bypass,bypassSnap]=useState(false);
  useEffect(()=>{
    const down=(e:KeyboardEvent)=>{if(e.key==='Control'||e.key==='Meta')bypassSnap(true)};
    const reset=()=>bypassSnap(false);
    window.addEventListener('keydown',down);window.addEventListener('keyup',reset);window.addEventListener('blur',reset);
    return ()=>{window.removeEventListener('keydown',down);window.removeEventListener('keyup',reset);window.removeEventListener('blur',reset)};
  },[]);
  const [snap,setSnap]=useState(()=>localStorage.getItem('slate.snap')==='yes');
  const [guides,guide]=useState<{x?:number;y?:number;distance?:string}>({});
  const [menu,setMenu]=useState<Picker|null>(null);
  const [spotlight,focus]=useState<string|null>(null);
  const previous=useRef<BoardState|null>(null);
  const cloneDrag=useRef(false);
  const selectCopy=useRef<string>();
  const repeat=useRef<{id:string;origin:{x:number;y:number};offset:{x:number;y:number}}>();
  const [draft, setBoard] = useState<BoardState | null>(null);
  const [preview,view]=useState<Preview|null>(null);
  const [compare,diff]=useState(false);
  const viewport=useRef<ReturnType<typeof flow.getViewport>>();
  const source=preview?.state??draft;
  const board=useMemo(()=>source&&({...source,graph:{...source.graph,nodes:source.graph.nodes.map(n=>{
    const copy={...n};return fitLabel(copy)?copy:n;
  })}}),[source]);
  function show(p:Preview|null){
    if(p&&!preview)viewport.current=flow.getViewport();
    focus(null);setPanel(null);setMenu(null);view(p);diff(old=>preview?.id&&p?.id?old:!!p&&!p.play);
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(p?.id&&!preview)void flow.fitView({padding:.16,maxZoom:1.2});
      else if(!p&&viewport.current)void flow.setViewport(viewport.current);
    }));
  }
  const drawings=useMemo(()=>{
    if(!board)return new Map();
    if(board.graph.edges.length>250||board.graph.nodes.length>1500){
      const edges=board.graph.edges.filter(e=>e.bend);
      return edges.length?routeGraph({...board.graph,edges}):new Map();
    }
    return routeGraph(board.graph);
  },[board]);
  const paths=useMemo(()=>ancestors(board?.graph.nodes??[]),[board]);
  const boardRef = useRef<BoardState | null>(null);
  const [nodes, setNodes, onNodesChange] = useNodesState<BoardFlowNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<BoardFlowEdge>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [panel, setPanel] = useState<'details' | 'review' | 'thread' | null>(null);
  const [drafts, setDrafts] = useState<Record<string,string>>({});
  const [seen, setSeen] = useState<Record<string,string>>({});
  const thread = panel === 'thread' ? board?.graph.nodes.find(n => n.id === selectedNodeId) : undefined;
  const lastNote = thread?.agentNotes.at(-1)?.id;
  useEffect(() => {
    if (thread && lastNote) setSeen(old => old[thread.id] === lastNote ? old : {...old,[thread.id]:lastNote});
  }, [thread, lastNote]);
  const inspectorOpen = !!panel;
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPanel(null);
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, []);
  useEffect(() => {
    if (!selectedNodeId) setPanel(p => p === 'thread' || (p === 'details' && !selectedEdgeId) ? null : p);
  }, [selectedNodeId, selectedEdgeId]);
  const [notice, setNotice] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [pointer,setPointer]=useState<string>();
  const pointerTimer=useRef<number>();
  useEffect(()=>()=>clearTimeout(pointerTimer.current),[]);
  const [waiting, setWaiting] = useState(false);

  const initialRevision = useRef<number>();
  const baseline = useRef(new Set<string>());
  const applyBoard = useCallback((next: BoardState) => {
    if (boardRef.current && next.revision < boardRef.current.revision) return;
    if (initialRevision.current === undefined) {
      initialRevision.current = next.revision;
      baseline.current = new Set(next.graph.nodes.flatMap(n => n.agentNotes.map(a => a.id)));
    }
    if(boardRef.current && next.revision>boardRef.current.revision)previous.current=boardRef.current;
    boardRef.current = next;
    setBoard(next);
  }, []);

  const refresh = useCallback(async () => {
    try {
      applyBoard(await getBoard());
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not load the board');
    }
  }, [applyBoard]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(
    () =>
      onBoardUpdated(
        () => {
          setLive(true);
          void getBoard()
            .then((next) => {
              if (next.revision !== boardRef.current?.revision) applyBoard(next);
            })
            .catch(() => setLive(false));
        },
        () => { setLive(false); setWaiting(false); },
        setWaiting,
        (id,expires)=>{
          setPointer(id);clearTimeout(pointerTimer.current);
          pointerTimer.current=window.setTimeout(()=>setPointer(undefined),Math.max(0,expires-Date.now()));
        },
      ),
    [applyBoard],
  );

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  const stacks = useRef<{ undo: Step[]; redo: Step[] }>({ undo: [], redo: [] });
  const queue = useRef(Promise.resolve());
  const commit = useCallback(
    (action: UiOp | 'undo' | 'redo') =>
      (queue.current = queue.current.then(async () => {
        const current = boardRef.current;
        if (!current||preview||present) return;
        try {
          const history = stacks.current;
          const direction = typeof action === 'string' ? action : null;
          const step = direction ? history[direction].at(-1) : null;
          if (direction && !step) return;
          const op = typeof action === 'string' ? restore(current, step!, action) : action;
          const view = {
            start:flow.screenToFlowPosition({x:42,y:82}),
            end:flow.screenToFlowPosition({x:innerWidth-42,y:innerHeight-110}),
          };
          const placed=direction?undefined:placeCreated(current.graph,op,view);
          const { state, result } = await postOp(op, current.revision).catch(async error => {
            if (op.type !== 'message' || !(error instanceof ApiError) || error.code !== 'revision_mismatch')
              throw error;
            // Append-only messages can safely follow a concurrent agent reply.
            return postOp(op, (await getBoard()).revision);
          });
          if (direction) {
            history[direction === 'undo' ? 'redo' : 'undo'].push(history[direction].pop()!);
          } else if (op.type !== 'acceptChange' && op.type !== 'revertChange' && op.type !== 'message') {
            const entry = capture(current, state);
            if (entry) {
              history.undo.push(entry);
              if (history.undo.length > 80) history.undo.shift();
              history.redo = [];
            }
          }
          if (op.type === 'focus')
            setNotice(op.ids.length ? 'Focus saved' : 'Focus cleared');
          applyBoard(state);
          if(placed && (placed.x<view.start.x || placed.y<view.start.y ||
            placed.x+placed.width>view.end.x || placed.y+placed.height>view.end.y)){
            void flow.setCenter(placed.x+placed.width/2,placed.y+placed.height/2,{duration:180,zoom:flow.getZoom()});
          }
          if ((op.type === 'insert' || op.type === 'upload') && op.view) {
            const item = state.graph.nodes.find((n) => n.id === (result as { nodeId: string }).nodeId)!;
            const { width, height } = size(item);
            const x = item.position.x + width / 2,
              y = item.position.y + height / 2;
            if (
              x - width / 2 < op.view.start.x ||
              x + width / 2 > op.view.end.x ||
              y - height / 2 < op.view.start.y ||
              y + height / 2 > op.view.end.y
            ) {
              void flow.setCenter(x, y, { duration: 180, zoom: flow.getZoom() });
            }
          }
        } catch (error) {
          if (error instanceof ApiError && error.code === 'revision_mismatch') {
            setNotice('Board changed elsewhere — reloaded with the latest revision');
            await refresh();
          } else {
            setNotice(error instanceof Error ? error.message : 'Action failed');
            await refresh();
          }
        }
      })),
    [applyBoard, refresh, flow,preview,present],
  );

  useEffect(() => {
    if (!board) return;
    const all=board.graph.nodes;
    const byNode=new Map(all.map(n=>[n.id,n]));
    const hidden=new Set<string>();
    const children=new Map<string,string[]>();
    for(const [id,chain] of paths)for(const p of chain){
      if(byNode.get(p)?.folded)hidden.add(id);
      if(!children.has(p))children.set(p,[]);
      children.get(p)!.push(id);
    }
    const lit=new Set<string>();
    if(spotlight&&byNode.has(spotlight)){
      lit.add(spotlight);
      for(const id of children.get(spotlight)??[])lit.add(id);
      for(const e of board.graph.edges){
        if(e.source===spotlight)lit.add(e.target);
        if(e.target===spotlight)lit.add(e.source);
      }
    }
    const obstacles=all.filter(n=>!hidden.has(n.id)&&n.type!=='frame'&&n.type!=='ink')
      .map(n=>({id:n.id,...n.position,...size(n)}));
    const clone=selectCopy.current && byNode.has(selectCopy.current)?selectCopy.current:undefined;
    if(clone)selectCopy.current=undefined;
    setNodes((previous) => {
      const byId = new Map(previous.map((item) => [item.id, item]));
      return board.graph.nodes.map((item) => ({
        id: item.id,
        type: 'island' as const,
        position: item.position,
        hidden:hidden.has(item.id),
        style:{opacity:lit.size && !lit.has(item.id) ? .16 : 1},
        zIndex:
          item.type === 'frame' && !item.folded
            ? -Math.ceil((size(item).width * size(item).height) / 1000)
            : item.type === 'ink'
              ? 2
              : 0,
        data: {
          ...item,
          depth:paths.get(item.id)?.length??0,version:preview?.id,
          childCount:children.get(item.id)?.length,
          portalTarget:item.portal?byNode.get(item.portal):undefined,
          portalSummary:item.portal?(children.get(item.portal)??[]).slice(0,4).map(id=>byNode.get(id)?.title).join(' · '):undefined,
          imageHash: item.assetSlot ? board.graph.assets[item.assetSlot]?.hash : undefined,
        } as IslandData,
        selected: clone ? clone===item.id : !hidden.has(item.id) && (byId.get(item.id)?.selected ?? false),
        className: [

          item.ghost ? 'ghost-node' : '',
          board.focus?.includes(item.id) ? 'focused-idea' : '',
        ].join(' '),
      }));
    });
    const outside=(id:string)=>present&&!!slideId&&id!==slideId&&!paths.get(id)?.includes(slideId);
    setEdges((previous) => {
      const byId = new Map(previous.map((item) => [item.id, item]));
      return board.graph.edges.map((item) => ({
        id: item.id,
        source: item.source,
        target: item.target,
        type: 'capsule' as const,
        hidden:hidden.has(item.source)||hidden.has(item.target)||outside(item.source)||outside(item.target),
        sourceHandle:item.sourcePort??'right',targetHandle:item.targetPort??'left',
        style:{opacity:lit.size && (!lit.has(item.source)||!lit.has(item.target)) ? .12 : 1},
        markerStart:item.direction==='both'?{type:item.tip==='open'?MarkerType.Arrow:MarkerType.ArrowClosed,width: 12, height: 12, color:'#393741'}:undefined,
        markerEnd: item.direction==='none'?undefined:{ type:item.tip==='open'?MarkerType.Arrow:MarkerType.ArrowClosed, width: 12, height: 12, color: '#393741' },
        data: {
          edge:item,tip:item.tip,label: item.label,route:item.route,dashed:item.dashed,
          drawing:drawings.get(item.id),
          obstacles:item.route==='auto'&&!drawings.has(item.id)?obstacles.filter(n=>n.id!==item.source&&n.id!==item.target):undefined,
          protocol: item.protocol,
          note: item.note,
          locked: item.locked,
          ghost: !!item.ghost,
          pendingChangeId: item.pendingChangeId,
        },
        selected: !clone && !hidden.has(item.source) && !hidden.has(item.target) && (byId.get(item.id)?.selected ?? false),
        className: item.ghost ? 'ghost-edge' : undefined,
      }));
    });
  }, [board, setNodes, setEdges,paths,spotlight,drawings,preview,present,slideId]);

  const onSelectionChange = useCallback<OnSelectionChangeFunc<BoardFlowNode, BoardFlowEdge>>(
    ({ nodes: selectedNodes, edges: selectedEdges }) => {
      setSelectedNodeId(selectedNodes[0]?.id ?? null);
      setSelectedEdgeId(selectedEdges[0]?.id ?? null);
    },
    [],
  );

  const align=(n:BoardFlowNode,position:BoardFlowNode['position'])=>{
    if(bypass||cloneDrag.current||n.data.type==='ink'||n.data.type==='frame')return {position,guides:{} as typeof guides};
    const parent=paths.get(n.id)?.at(-1);
    const peers=nodes.filter(t=>!t.hidden&&!t.selected&&t.id!==n.id&&t.data.type!=='ink'&&t.data.type!=='frame'&&paths.get(t.id)?.at(-1)===parent);
    return magnet({...position,...size(n.data)},peers.map(t=>({...t.position,...size(t.data)})),flow.getZoom());
  };
  const dragMembers=useRef<Map<string,{id:string;x:number;y:number}>>();
  const dragPreview = useCallback(
    (dragged: BoardFlowNode[]) => {
      if (!dragged.some((n) => n.data.type === 'frame' || n.data.type === 'asset')) return;
      const moved=new Map(dragged.map(n=>[n.id,n.position]));
      // Resolve membership once. Drag frames by translating their original child offsets.
      if(!dragMembers.current){
        const all=boardRef.current!.graph.nodes;
        const byId=new Map(all.map(n=>[n.id,n]));
        const members=new Map<string,{id:string;x:number;y:number}>();
        for(const n of all){
          if(moved.has(n.id))continue;
          const parent=paths.get(n.id)?.slice().reverse().find(id=>moved.has(id));
          const from=parent&&byId.get(parent);
          if(from)members.set(n.id,{id:from.id,x:n.position.x-from.position.x,y:n.position.y-from.position.y});
        }
        dragMembers.current=members;
      }
      const members=dragMembers.current;
      if(members.size)setNodes(ns=>ns.map(n=>{
        const offset=members.get(n.id);
        const p=offset&&moved.get(offset.id);
        return p&&offset?{...n,position:{x:p.x+offset.x,y:p.y+offset.y}}:n;
      }));
    },
    [setNodes,paths],
  );

  const onNodeDragStop = useCallback<OnNodeDrag<BoardFlowNode>>(
    (_event, node, dragged) => {
      const all = boardRef.current!.graph.nodes;
      const moved = new Map(dragged.map((n) => [n.id, n.position]));
      moved.set(node.id, node.position);
      if(cloneDrag.current){
        cloneDrag.current=false;
        const from=all.find(n=>n.id===node.id)!;
        const patch=duplicate(boardRef.current!.graph,new Set(moved.keys()),{x:node.position.x-from.position.x,y:node.position.y-from.position.y});
        void commit({type:'edit',patch});
        return;
      }
      const positions = moveWithContents(all, moved);
      void commit({ type: 'layout', positions });
    },
    [commit],
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target) return;
      const id = `edge-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      void commit({
        type: 'addEdge',
        edge: { id, sourcePort:connection.sourceHandle==='bottom'?'bottom':'right',targetPort:connection.targetHandle==='top'?'top':'left',source: connection.source, target: connection.target, label: 'new link', locked: false },
      });
    },
    [commit],
  );

  const toggleMode = useCallback(() => {
    const mode = boardRef.current?.mode;
    if (mode) void commit({ type: 'setMode', mode: mode === 'review' ? 'apply' : 'review' });
  }, [commit]);

  const deleteSelected = useCallback(async () => {
    const removeNodeIds = nodes.filter((n) => n.selected).map((n) => n.id);
    const removeEdgeIds = edges.filter((e) => e.selected).map((e) => e.id);
    if (removeNodeIds.length || removeEdgeIds.length)
      await commit({ type: 'edit', patch: { removeNodeIds, removeEdgeIds } });
  }, [nodes, edges, commit]);

  const actions = useMemo<BoardActions>(
    () => ({
      commit,
      selectNode: setSelectedNodeId,
      selectEdge: setSelectedEdgeId,
      notice: setNotice,
      getChange: (changeId) => boardRef.current?.changes.find((item) => item.changeId === changeId),
    }),
    [commit],
  );

  if (!board||!draft) {
    return (
      <div className="boot">
        {notice ?? 'Opening the board…'} {notice && <button onClick={() => void refresh()}>Retry</button>}
      </div>
    );
  }

  const selection = new Set(nodes.filter((n) => n.selected).map((n) => n.id));
  const unread = new Set(board.graph.nodes.filter(n => {
    const id = n.agentNotes.at(-1)?.id;
    return id && !baseline.current.has(id) && seen[n.id] !== id;
  }).map(n=>n.id));
  function openThread(id: string) {
    const node = boardRef.current?.graph.nodes.find(n => n.id === id);
    if (!node) return;
    if (panel === 'review') {
      const {width,height} = size(node);
      void flow.setCenter(node.position.x + width/2, node.position.y + height/2,
        {zoom: Math.min(1.1,innerWidth/(width+380),innerHeight/(height+180)),duration:220});
    }
    setNodes(ns => ns.map(n=>({...n,selected:n.id === id})));
    setEdges(es => es.map(e=>({...e,selected:false})));
    setSelectedNodeId(id);
    setSelectedEdgeId(null);
    setPanel('thread');
  }
  function organize(action: Arrangement) {
    try {
      if(action==='duplicate' && selection.size===1){
        const source=boardRef.current!.graph.nodes.find(n=>selection.has(n.id))!;
        const last=repeat.current;
        let offset={x:44,y:44};
        if(last?.id===source.id){
          offset={x:source.position.x-last.origin.x,y:source.position.y-last.origin.y};
          if(!offset.x&&!offset.y)offset=last.offset;
        }
        const patch=duplicate(boardRef.current!.graph,selection,offset);
        const copy=patch.upsertNodes!.find(n=>n.type===source.type&&Math.abs(n.position.x-source.position.x-offset.x)<.001&&Math.abs(n.position.y-source.position.y-offset.y)<.001)!;
        repeat.current={id:copy.id,origin:source.position,offset};
        selectCopy.current=copy.id;
        void commit({type:'edit',patch});
        return;
      }
      void commit(arrange(boardRef.current!.graph, selection, action));
    } catch (error) {
      setNotice((error as Error).message);
    }
  }
  const pendingCount = board.changes.filter((change) => change.status === 'pending').length;

  return (
    <BoardActionsContext.Provider value={actions}>
      <div data-tool={tool} data-theme={theme} className={preview||present?"app-shell proofing":"app-shell"}>
        <ReactFlow
          snapToGrid={snap&&!bypass} snapGrid={[12,12]}
          nodesDraggable={!preview&&!present&&tool==='pointer'} nodesConnectable={!preview&&tool==='pointer'} elementsSelectable={!preview&&tool!=='hand'}
          onNodeClick={(_,node)=>{
            if(preview||present)return;
            if(tool==='arrow'){setTool('from:'+node.id);setNotice('Choose the destination');}
            else if(tool.startsWith('from:')){
              const source=tool.slice(5);
              if(source!==node.id)onConnect({source,target:node.id,sourceHandle:null,targetHandle:null});
              setTool('pointer');
            }
          }}
          nodesFocusable={!preview} edgesFocusable={!preview}
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={changes=>{
            const positions=changes.filter(c=>c.type==='position');
            const move=positions[0];
            if(positions.length===1&&move?.position&&move.dragging!==undefined){
              const n=nodes.find(n=>n.id===move.id);
              if(n&&!n.resizing){
                const aligned=align(n,move.position);
                if(move.dragging)guide(aligned.guides);
                onNodesChange(changes.map(c=>c===move?{...move,position:aligned.position}:c));
                return;
              }
            }
            onNodesChange(changes);
          }}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onConnectEnd={(e,state)=>{
            if(state.isValid || !state.fromNode || state.toNode || !(e.target as Element)?.closest?.('.react-flow__pane'))return;
            const p='changedTouches' in e ? e.changedTouches[0] : e;
            if(!p)return;
            setMenu({point:{x:p.clientX,y:p.clientY},from:state.fromNode.id,reverse:state.fromHandle?.type==='target',
              vertical:['top','bottom'].includes(state.fromHandle?.id??'')});
          }}
          onNodeDragStart={(e)=>{dragMembers.current=undefined;cloneDrag.current=e.altKey}}
          panOnDrag={!present} zoomOnPinch={!present} zoomOnScroll={false}
          panActivationKeyCode={null}
          onNodeDrag={(_,n,dragged)=>dragPreview(dragged.length?dragged:[n])}
          onNodeDragStop={(e,n,d)=>{
            guide({});
            onNodeDragStop(e,d.length>1?n:{...n,position:align(n,n.position).position},d);
          }}
          onSelectionDragStart={()=>{dragMembers.current=undefined}}
          onSelectionDrag={(_, dragged) => dragPreview(dragged)}
          onSelectionDragStop={(_, dragged) => {
            if (dragged.length)
              void commit({
                type: 'layout',
                positions: moveWithContents(
                  board.graph.nodes,
                  new Map(dragged.map((n) => [n.id, n.position])),
                ),
              });
          }}
          onSelectionChange={onSelectionChange}
          fitView={!!board.graph.nodes.length && board.revision === initialRevision.current}
          fitViewOptions={{ padding: 0.36, maxZoom: 1.1 }}
          onlyRenderVisibleElements={nodes.length > 200}
          minZoom={0.04}
          maxZoom={2}
          elevateNodesOnSelect={false}
          zoomOnDoubleClick={false}
          onPaneClick={() => setPanel(null)}
          onEdgeDoubleClick={(e,edge)=>{if(edge.data?.locked||edge.data?.pendingChangeId){setPanel('details');return;}
            setMenu({point:{x:e.clientX,y:e.clientY},split:edge.id})}}
          onNodeDoubleClick={(_,node) => {
            if(node.data.type==='frame'&&!node.data.folded){
              void flow.fitView({nodes:[{id:node.id}],duration:260,padding:.16,maxZoom:1.35});
              return;
            }
            setPanel('details');
            setTimeout(() => document.querySelector<HTMLInputElement>('#inspect-title')?.select(), 50);
          }}
          deleteKeyCode={null}
          proOptions={{ hideAttribution: false }}
        >
          {!present&&(preview?(compare&&<Delta before={draft.graph} after={board.graph}/>):<CanvasViews board={board} previous={previous.current} paths={paths} selected={selectedNodeId}
            open={setMenu} spotlight={spotlight} focus={focus} menu={!!menu}/>)}
          {!present&&<Motion/>}
          {!preview&&!present&&<AgentCursor board={board} pointer={pointer}/>}
          <Zoom/>
          {map && !present && !inspectorOpen && (
            <MiniMap
              position="bottom-right"
              bgColor="#171e27"
              maskColor="#0c1019aa"
              style={{ width: 150, height: 100, borderRadius: 12, border: '1px solid #354050' }}
              pannable
              zoomable
              nodeColor={(node) =>
                (node as BoardFlowNode).data.type === 'frame'
                  ? '#2d4253'
                  : (node as BoardFlowNode).data.ghost
                    ? '#c3a0ff'
                    : (node as BoardFlowNode).data.locked
                      ? '#e8b96a'
                      : '#7cc4ff'
              }
            />
          )}
        </ReactFlow>

        {guides.x!==undefined&&<i className="guide-x" style={{left:flow.flowToScreenPosition({x:guides.x,y:0}).x}}/>}
        {guides.y!==undefined&&<i className="guide-y" style={{top:flow.flowToScreenPosition({x:0,y:guides.y}).y}}/>}
        {guides.distance&&<b className="gap-readout">Equal gap · {guides.distance}</b>}
        <Pulse draft={draft} preview={preview} waiting={waiting} pointer={pointer} show={show}/>
        {!preview&&<Commands setSlideId={setSlideId} board={draft} selection={selection} snap={snap} present={present} setPresent={setPresent} theme={theme}
          setTheme={t=>{themeState(t);localStorage.setItem('slate.canvas.theme',t)}}
          toggle={()=>{localStorage.setItem('slate.snap',snap?'no':'yes');setSnap(!snap);setNotice(snap?'Free movement':'Snap · 12 px')}}/>}
        <Desk selection={selection} draft={draft} preview={preview} compare={compare} toggle={()=>diff(!compare)} show={show}
          live={live} waiting={live&&waiting} notice={notice} save={async action=>{
            await queue.current;
            const next=await workspace<BoardState>({action,revision:boardRef.current!.revision});
            if('restore' in action)stacks.current={undo:[],redo:[]};
            applyBoard(next);setNotice('restore' in action?'Draft restored':'Version committed');
          }}/>
        {!preview&&!present&&<>
        <WorkspaceTools
          board={board}
          selection={selection} count={selection.size}
          edgeSelected={!!selectedEdgeId}
          remove={() => void deleteSelected()}
          hidden={tool!=='pointer' || inspectorOpen || nodes.some((n) => n.dragging)}
          organize={organize}
          canUndo={!!stacks.current.undo.length}
          canRedo={!!stacks.current.redo.length}
          focus={(clear) => void commit({ type: 'focus', ids: clear ? [] : [...selection] })}
          history={commit}
          inspect={() => setPanel('details')}
          chat={() => selectedNodeId && openThread(selectedNodeId)}
        />
        {menu&&<ShapePicker board={board} menu={menu} close={()=>setMenu(null)}/>}
        <Palette tool={tool} choose={setTool} map={map} toggleMap={()=>toggleMap(!map)} library={()=>setMenu({point:{x:innerWidth/2,y:innerHeight/2},centered:true})} remove={() => void deleteSelected()} />
        {!board.graph.nodes.length && (
          <div className="welcome">
            <span className="eyebrow">SLATE &nbsp; / &nbsp; OPEN CANVAS</span>
            <strong>Room to <em>think.</em></strong>Drop a reference, or press S to start a note.
            <br />
            Press / for shapes or Ctrl J for commands.
          </div>
        )}
        <Toolbar
          selection={selection.size>0}
          exportFile={format=>void import('./export').then(({download})=>download(board,selection,format)).catch(e=>setNotice(e.message))}
          mode={board.mode}
          pendingCount={pendingCount}
          unread={unread.size}
          open={panel === 'review'||panel==='thread'}
          onToggleMode={toggleMode}
          onToggleInspector={() => setPanel((p) => (p === 'review'||p==='thread' ? null : 'review'))}
        />
        {thread && <Float details review>
          <Thread back={()=>setPanel('review')} key={thread.id} node={thread} waiting={live && waiting} close={()=>setPanel(null)}
            draft={drafts[thread.id] ?? ''}
            edit={text=>setDrafts(d=>({...d,[thread.id]:text}))}
            send={async text=>{
              const id = crypto.randomUUID();
              await commit({type:'message',nodeId:thread.id,text,id});
              return !!boardRef.current?.graph.nodes.find(n=>n.id === thread.id)?.messages?.some(m=>m.id === id);
            }}/>
        </Float>}
        {panel && panel !== 'thread' && (
          <Float details review={panel === 'review'}>
            <Inspector preview={id=>{
              const c=board.changes.find(c=>c.changeId===id)!;
              const graph={...board.graph,
                nodes:[...board.graph.nodes.filter(n=>!c.affectedNodes.includes(n.id)),...c.after.nodes.map(({ghost,pendingChangeId,...n})=>n)],
                edges:[...board.graph.edges.filter(e=>!c.affectedEdges.includes(e.id)),...c.after.edges.map(({ghost,pendingChangeId,...e})=>e)]};
              show({label:c.rationale,state:{...board,graph}});
            }}
              key={panel}
              openThread={openThread}
              unread={unread}
              board={board}
              nodeId={panel === 'review' ? null : selectedNodeId}
              edgeId={panel === 'review' || selectedNodeId ? null : selectedEdgeId}
              onClose={() => setPanel(null)}
            />
          </Float>
        )}
        </>}
      </div>
    </BoardActionsContext.Provider>
  );
}

export function App() {
  return (
    <ReactFlowProvider>
      <BoardApp />
    </ReactFlowProvider>
  );
}
