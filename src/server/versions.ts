import {size} from '../shared/spatial';
import {randomUUID,createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {boardFile} from '../shared/paths';
import {boardStateSchema} from '../shared/schema';
import type {BoardState} from '../shared/types';
import {mutateBoard,ValidationError,writeAtomic} from './store';

const file=(root:string,board:string,id:string)=>join(dirname(boardFile(root,board)),'versions',id+'.json');
const digest=(s:BoardState)=>createHash('sha256').update(JSON.stringify(s.graph)).digest('hex');
export async function snapshot(root:string,state:BoardState,id:string){
  const entry=state.versions?.find(v=>v.id===id);
  if(!entry) throw new ValidationError('Unknown version');
  const saved=boardStateSchema.parse(JSON.parse(await readFile(file(root,state.boardId,entry.id),'utf8')));
  if(saved.boardId!==state.boardId||digest(saved)!==entry.hash)throw new ValidationError('Invalid snapshot');
  return saved;
}
export function version(root:string,board:string,revision:number,action:{message:string}|{restore:string}){
  return mutateBoard(root,board,revision,async draft=>{
    if(draft.changes.some(c=>c.status==='pending'))throw new ValidationError('Resolve pending proposals first');
    const versions=draft.versions??=[];
    const base=versions.find(v=>v.id===draft.baseVersion);
    const hash=digest(draft);
    if('restore' in action){
      if(base?.hash!==hash)throw new ValidationError('Commit your draft before restoring');
      const saved=await snapshot(root,draft,action.restore);
      draft.graph=saved.graph;
      draft.baseVersion=action.restore;
      draft.focus=[];
    }else{
      const message=action.message.trim();
      if(!message||message.length>100)throw new ValidationError('Enter a title up to 100 characters');
      if(base?.hash===hash)throw new ValidationError('No changes since this version');
      const id=randomUUID();
      await writeAtomic(file(root,board,id),{...draft,changes:[],versions:undefined,journal:undefined,baseVersion:undefined});
      const thumb=draft.graph.nodes.slice(0,80).map(n=>[n.position.x,n.position.y,size(n).width,size(n).height,n.type==='frame'?1:0].map(Math.round));
      versions.push({id,message,thumb,date:new Date().toISOString(),hash,revision:draft.revision});
      draft.baseVersion=id;
    }
  });
}
