import {randomUUID} from 'node:crypto';
import {readdir,readFile,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {z} from 'zod';
import {slug} from './projects';
import {boardsDir,boardFile} from '../shared/paths';
import {ancestors} from '../shared/creative';
import {size} from '../shared/spatial';
import {boardStateSchema} from '../shared/schema';
import {readBoard,mutateBoard,ValidationError,withLock,writeAtomic,assertPatchAllowed,applyPatch} from './store';
import type {BoardState} from '../shared/types';

export async function existing(root:string,id:string){
  slug.parse(id);
  if(!await stat(boardFile(root,id)).catch(()=>null))throw new ValidationError('Board not found');
  return readBoard(root,id);
}
export async function presence(root:string,id:string,saved=false){
  const dir=join(boardsDir(root),id);
  const entries=await readdir(dir).catch(()=>[] as string[]);
  const names=await Promise.all(entries.filter(n=>n.startsWith(saved?'.participant-':'.active-')).map(async file=>{
    try{const data=JSON.parse(await readFile(join(dir,file),'utf8'));
      return (saved||data.until>Date.now())&&typeof data.name==='string'?data.name:undefined;
    }catch{return undefined}
  }));
  return names.filter((n):n is string=>!!n);
}
export async function catalog(root:string,thumb=false){
  const dirs=await readdir(boardsDir(root),{withFileTypes:true}).catch(()=>[]);
  const result=[];
  for(const dir of dirs){
    if(!dir.isDirectory()||!slug.safeParse(dir.name).success)continue;
    const b=await existing(root,dir.name).catch(()=>null);
    if(!b)continue;
    const nodes=b.graph.nodes;
    const agents=await readdir(join(boardsDir(root),dir.name)).catch(()=>[] as string[]);
    result.push({id:dir.name,name:b.name,revision:b.revision,updated:b.updatedAt,count:nodes.length,
      pending:b.changes.filter(c=>c.status==='pending').length,archived:b.archived,favorite:b.favorite,
      active:await presence(root,dir.name),agents:agents.filter(n=>n.startsWith('.waiting-')&&Number(n.split('-')[1])>Date.now()).length,
      preview:thumb?nodes.slice(0,180).map(n=>({...n.position,...size(n),color:n.color,frame:n.type==='frame'})):undefined});
  }
  return result.sort((a,b)=>Number(!!b.favorite)-Number(!!a.favorite)||b.updated.localeCompare(a.updated));
}
export async function createBoard(root:string,id:string,from?:string){
  slug.parse(id);
  return withLock(root,async()=>{
    const file=boardFile(root,id);
    if(await stat(file).catch(()=>null))throw new ValidationError('Board ID already exists');
    if(!from)return readBoard(root,id);
    const b=await existing(root,from);
    if(b.changes.some(c=>c.status==='pending'))throw new ValidationError('Resolve pending proposals before duplicating');
    const copy=boardStateSchema.parse({schemaVersion:1,boardId:id,name:id,revision:1,mode:'review',graph:b.graph,changes:[],updatedAt:new Date().toISOString()});
    await writeAtomic(file,copy);return copy;
  });
}
export const manageSchema=z.discriminatedUnion('op',[
  z.object({op:z.literal('create'),id:slug,from:slug.optional()}),
  z.object({op:z.literal('update'),id:slug,revision:z.number(),fields:z.object({name:z.string().trim().min(1).max(64).optional(),archived:z.boolean().optional(),favorite:z.boolean().optional()})}),
  z.object({op:z.literal('transfer'),id:slug,target:slug,ids:z.array(z.string()).min(1),revision:z.number(),move:z.boolean()}),
  z.object({op:z.literal('brand'),color:z.string().regex(/^#[a-f0-9]{6}$/i),icon:z.enum(['◆','✳','●','▲','◐','✦'])})
]);
export async function brand(root:string){
  return JSON.parse(await readFile(join(root,'project.json'),'utf8').catch(()=>'{}'));
}
export async function manage(root:string,op:z.infer<typeof manageSchema>){
  if(op.op==='brand'){await writeAtomic(join(root,'project.json'),op);return op}
  if(op.op==='create'){await createBoard(root,op.id,op.from);return {id:op.id}}
  const source=await existing(root,op.id);
  if(op.op==='update'){
    await mutateBoard(root,op.id,op.revision,d=>{Object.assign(d,op.fields)},true);return {id:op.id};
  }
  if(source.revision!==op.revision||source.archived||op.id===op.target)throw new ValidationError('Refresh and select another board');
  const paths=ancestors(source.graph.nodes);
  const selected=new Set(op.ids);
  const nodes=source.graph.nodes.filter(n=>selected.has(n.id)||paths.get(n.id)?.some(id=>selected.has(id)));
  const ids=new Map(nodes.map(n=>[n.id,randomUUID()]));
  const edges=source.graph.edges.filter(e=>ids.has(e.source)&&ids.has(e.target));
  if(!nodes.length||nodes.some(n=>n.pendingChangeId)||edges.some(e=>e.pendingChangeId))throw new ValidationError('Select reviewed items');
  const remove={removeNodeIds:[...ids.keys()]};
  if(op.move){
    assertPatchAllowed(source.graph,remove);
    if(source.graph.edges.some(e=>ids.has(e.source)!==ids.has(e.target))||source.graph.nodes.some(n=>n.portal&&ids.has(n.portal)&&!ids.has(n.id)))
      throw new ValidationError('Include connected items or copy instead');
    if(source.changes.some(c=>c.status==='pending'))throw new ValidationError('Resolve proposals before moving');
  }
  await existing(root,op.target);
  await mutateBoard(root,op.target,undefined,d=>{
    const dx=d.graph.nodes.length?Math.max(...d.graph.nodes.map(n=>n.position.x+size(n).width))+100-Math.min(...nodes.map(n=>n.position.x)):0;
    for(const n of nodes){
      if(n.assetSlot){
        const asset=source.graph.assets[n.assetSlot];
        if(!asset||d.graph.assets[n.assetSlot]&&d.graph.assets[n.assetSlot].hash!==asset.hash)throw new ValidationError('Conflicting image slot');
        d.graph.assets[n.assetSlot]=asset;
      }
      d.graph.nodes.push({...n,id:ids.get(n.id)!,alias:undefined,position:{x:n.position.x+dx,y:n.position.y},
        portal:n.portal?ids.get(n.portal):undefined,markedImage:n.markedImage?ids.get(n.markedImage):undefined});
    }
    for(const e of edges)d.graph.edges.push({...e,id:randomUUID(),source:ids.get(e.source)!,target:ids.get(e.target)!});
  });
  // Persist the destination first. A racing edit must never cost the user their source.
  if(op.move)try{await mutateBoard(root,op.id,op.revision,d=>applyPatch(d.graph,remove))}
  catch{throw new ValidationError('Copied. Source changed or was busy, so check it before retrying.')}
  return {count:nodes.length};
}