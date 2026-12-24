// node --import tsx scripts/audit.mjs [optional read-only board.json]
// All writes go to a fresh temporary directory. Requires cached Python tiktoken.
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {readBoard,mutateBoard,acceptChange} from '../src/server/store.ts';
import {version} from '../src/server/versions.ts';
import {routeGraph} from '../src/shared/routes.ts';
import {validateBoard} from '../src/shared/validate.ts';
import {refine} from '../src/shared/fit.ts';
import {catalog} from '../src/server/catalog.ts';
import {boardFile} from '../src/shared/paths.ts';

const root=await mkdtemp(join(tmpdir(),'grade-audit-'));
const board='sample',file=boardFile(root,board);
await mkdir(join(root,'boards',board),{recursive:true});
const seed=await readBoard(root,board);
const client=new Client({name:'audit',version:'1'});
const results={node:process.version,boards:{}},samples=[];
const round=n=>Math.round(n*10)/10;
async function bench(fn,count=7){
  await fn();
  const times=[];
  for(let i=0;i<count;i++){const start=performance.now();await fn(i);times.push(round(performance.now()-start))}
  times.sort((a,b)=>a-b);
  return [times[Math.floor(times.length/2)],times.at(-1)];
}
async function call(name,args={},key){
  const req={name,arguments:args};
  const result=await client.callTool(req);
  const raw=result.content[0].text;
  if(result.isError)throw Error(raw);
  if(key)samples.push([key,JSON.stringify(req),raw]);
  return JSON.parse(raw);
}
function make(n){
 const nodes=Array.from({length:n},(_,i)=>({id:'n'+i,title:'Process order '+i,type:'rectangle',position:{x:i%10*310,y:Math.floor(i/10)*190},
   width:210,height:115,status:'todo',humanNotes:'',agentNotes:[],locked:false,fileAnchors:[]}));
 const edges=nodes.flatMap((v,i)=>i%10?[{id:'e'+i,source:nodes[i-1].id,target:v.id,label:'Next',locked:false}]:[]);
 return {...seed,graph:{nodes,edges,assets:{}}};
}
const put=b=>writeFile(file,JSON.stringify(b,null,2));
try{
 const start=performance.now();
 await client.connect(new StdioClientTransport({command:process.execPath,args:['--import','tsx','src/server/mcp.ts','--lean'],env:{BOARD_ROOT:root,BOARD_NAME:board,BOARD_PROJECT:'default'}}));
 const schema=await client.listTools();
 results.connectAndListMs=round(performance.now()-start);
 samples.push(['lean schema','',JSON.stringify(schema.tools)]);
 const boards=[100,250,280,500,1000].map(make);
 if(process.argv[2])boards.push({...JSON.parse(await readFile(process.argv[2],'utf8')),boardId:board});
 for(const b of boards){
   await put(b);
   const n=b.graph.nodes.length;
   const s=results.boards[n]={edges:b.graph.edges.length,wireBytes:Buffer.byteLength(JSON.stringify(b)),revision:b.revision};
   const check=validateBoard(b,0);
   s.quality=check;
   s.read=await bench(()=>readBoard(root,board));
   s.renderPlan=await bench(()=>routeGraph(b.graph),3);
   s.validate=await bench(()=>call('validate_board',{limit:0}),5);
   s.sync=await bench(()=>call('slate_sync',{since:b.revision}));
   s.context=await bench(()=>call('board_context'));
   const node=b.graph.nodes.find(v=>!v.locked&&!v.pendingChangeId);
   s.editDry=await bench(()=>call('edit_plan',{revision:b.revision,rationale:'Audit',dryRun:true,plan:'rename '+node.id+' Preview'}),3);
   const copy=structuredClone(b);
   s.fixed=refine(copy.graph.nodes,new Set(copy.graph.nodes.map(n=>n.id))).size;
   s.after=validateBoard(copy,0);
   if(n===246||n===1000){
     for(const [tool,args] of [['slate_sync',{since:b.revision}],['board_context',{}],['find_ideas',{}],['validate_board',{limit:0}],['get_region',{id:node.id}]]){
       await call(tool,args,n+' '+tool);
     }
   }
   s.edit=await bench(()=>mutateBoard(root,board,undefined,d=>{d.graph.nodes[0].position.x+=1}));
 }
 await put(seed);
 const plan=['layout','row Order lifecycle',...Array.from({length:6},(_,i)=>['col Section '+i,...Array.from({length:9},(_,j)=>'box n'+(i*9+j)+':Task '+(i*9+j)),'end']).flat(),'end','path '+Array.from({length:54},(_,i)=>'n'+i).join(' ')].join('\n');
 const t=performance.now();
 const made=await call('sketch_plan',{plan,namespace:'order',rationale:'Order flow'},'create');
 results.creation={...made,ms:round(performance.now()-t)};
 await call('validate_board',{limit:0},'verify');
 await acceptChange(root,board,made.changeId);
 const patch=await call('edit_plan',{revision:3,plan:'rename @order.n0 Payment\npaint @order.n1 #ef9b77',rationale:'Adjust checkout'},'edit');
 await acceptChange(root,board,patch.proposal);
 const ready=await readBoard(root,board);
 const v=(await version(root,board,ready.revision,{message:'Baseline'})).state;
 await mutateBoard(root,board,v.revision,d=>{d.graph.nodes[0].title='New'});
 await version(root,board,v.revision+1,{message:'Revised'});
 const reset=await version(root,board,v.revision+2,{restore:v.baseVersion});
 results.restored=JSON.stringify(ready.graph)===JSON.stringify(reset.state.graph);
 await put(make(100));
 results.history=[];
 for(let i=0;i<=50;i++){
   if([0,10,50].includes(i)){
     const b=await readBoard(root,board);
     results.history.push({accepted:i,bytes:Buffer.byteLength(JSON.stringify(b)),sync:await bench(()=>call('slate_sync',{since:b.revision}),5)});
   }
   if(i===50)break;
   const p=await call('edit_plan',{revision:1+i*2,plan:'rename n0 Step '+i,rationale:'Iteration'});
   await acceptChange(root,board,p.proposal);
 }
 for(let i=0;i<20;i++){
   const id='b'+i;
   await mkdir(join(root,'boards',id));await writeFile(boardFile(root,id),JSON.stringify({...make(500),boardId:id}));
 }
 results.library21=await bench(()=>catalog(root,true),3);
 const count=spawnSync('python',['-c','import json,sys,tiktoken\ne=tiktoken.get_encoding("o200k_base")\nprint(json.dumps({k:[len(e.encode_ordinary(a)),len(e.encode_ordinary(b))] for k,a,b in json.load(sys.stdin)}))'],
 {encoding:'utf8',input:JSON.stringify(samples),env:{...process.env,PYTHONUTF8:'1',TIKTOKEN_CACHE_DIR:resolve('node_modules/.cache/tiktoken')}});
 results.tokens=count.status===0?JSON.parse(count.stdout):null;
 console.log(JSON.stringify(results,null,2));
}finally{await client.close();await rm(root,{recursive:true,force:true})}
