// Reproductions, not product tests. These only write under a fresh temporary root.
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as pause} from 'node:timers/promises';
import {readBoard,mutateBoard,createChange,acceptChange,revertChange,applyUiOp} from '../src/server/store.ts';
import {capture,restore} from '../src/ui/history.ts';
import {inbox} from '../src/server/inbox.ts';
import {version} from '../src/server/versions.ts';
import {editPlan} from '../src/server/editPlan.ts';

const root=await mkdtemp(join(tmpdir(),'grade-recovery-'));
const board='audit';
const read=()=>readBoard(root,board);
const mutate=(fn,revision)=>mutateBoard(root,board,revision,fn);
const action=op=>mutate(b=>applyUiOp(b,op));
const result={};
const node=id=>({id,type:'rectangle',title:id,position:{x:0,y:0},status:'todo',locked:false,agentNotes:[],fileAnchors:[],humanNotes:''});
try{
 const b=await read();
 const tasks=await Promise.allSettled(Array.from({length:10},(_,i)=>mutate(d=>d.graph.nodes.push(node('n'+i)),b.revision)));
 result.sameRevision=tasks.map(t=>t.status==='rejected'?t.reason.code:'ok');
 const start=await read();
 const id=start.graph.nodes[0].id;
 const moved=await action({type:'layout',positions:{[id]:{x:100,y:100}}});
 result.moveSync=inbox(moved.state,start.revision);
 const step=capture(start,moved.state);
 const undone=await action(restore(moved.state,step,'undo'));
 const redone=await action(restore(undone.state,step,'redo'));
 result.undoRedo=JSON.stringify(redone.state.graph)===JSON.stringify(moved.state.graph);
 await action({type:'renameNode',nodeId:id,title:'External edit'});
 try{restore(await read(),step,'undo');result.undoConflict='missed'}catch{result.undoConflict='blocked'}
 const proposed=await createChange(root,board,{kind:'apply',mode:'review',author:'test',rationale:'review',patch:{upsertNodes:[node('new')]}});
 await action({type:'renameNode',nodeId:'new',title:'Human change'});
 try{await revertChange(root,board,proposed.result.changeId);result.rejectConflict='missed'}catch{result.rejectConflict='blocked'}
 await acceptChange(root,board,proposed.result.changeId);
 result.keptHuman=(await read()).graph.nodes.find(n=>n.id==='new')?.title;
 const base=(await version(root,board,(await read()).revision,{message:'Before'})).state;
 await action({type:'renameNode',nodeId:'new',title:'Unsaved'});
 try{await version(root,board,(await read()).revision,{restore:base.baseVersion});result.dirtyRestore='missed'}catch{result.dirtyRestore='blocked'}
 const frame={...node('f'),type:'frame',position:{x:500,y:500},width:500,height:500};
 await mutate(b=>b.graph.nodes.push(frame));
 const plan=await createChange(root,board,{author:'agent',kind:'apply',mode:'review',rationale:'remove frame',stageEdit:true,explicitKind:'ghost',prepare:b=>editPlan(b.graph,'remove f cascade')});
 await mutate(b=>b.graph.nodes.push({...node('later'),position:{x:550,y:550}}));
 try{
   const approved=await acceptChange(root,board,plan.result.changeId);
   result.cascadeAfterNewChild=approved.state.graph.nodes.map(n=>n.id);
 }catch{result.cascadeAfterNewChild='blocked'}
 // Keep writer A alive beyond the store's fixed stale-lock threshold.
 let entered;
 const locked=new Promise(r=>entered=r);
 const before=await read();
 const a=mutate(async d=>{entered();await pause(6500);d.graph.nodes.push(node('slow'))},before.revision);
 await locked;
 await pause(5250);
 const second=mutate(d=>d.graph.nodes.push(node('fast')),before.revision);
 const writes=await Promise.allSettled([a,second]);
 const final=await read();
 result.lease={start:before.revision,results:writes.map(t=>t.status==='fulfilled'?t.value.state.revision:t.reason.code),
 final:final.revision,persisted:final.graph.nodes.filter(n=>['slow','fast'].includes(n.id)).map(n=>n.id)};
 console.log(JSON.stringify(result,null,2));
}finally{await rm(root,{recursive:true,force:true})}
