import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = await mkdtemp(join(tmpdir(),'slate-commands-'));
const client = new Client({name:'command-bench',version:'1'});
const path = join(root,'boards','default','board.json');
const seed = JSON.stringify({schemaVersion:1,boardId:'default',name:'Test',revision:1,mode:'review',
  updatedAt:new Date().toISOString(),changes:[],graph:{nodes:[{id:'ref',type:'asset',assetSlot:'view',
    title:'Dashboard',width:1200,height:780,position:{x:0,y:0},humanNotes:'',agentNotes:[],
    fileAnchors:[],status:'todo',locked:false}],edges:[],assets:{}}});
const marks = [
  {x:8,y:25,text:'Collapse navigation into the logo'},
  {x:55,y:10,text:'Simplify the heading'},
  {x:80,y:35,text:'Emphasize revenue'},
  {x:85,y:60,text:'Show projects at risk'},
];
const tasks = [];
for(const n of [1,4]) {
  const list=marks.slice(0,n);
  tasks.push([n+' marks',{marks:list},{plan:list.map(m=>['mark',m.x,m.y,m.text].join(' ')).join('\n')}]);
}
for(const n of [3,30]) {
  const items=Array.from({length:n},(_,i)=>({id:'n'+i,type:'rectangle',x:i%6*280,y:900+Math.floor(i/6)*180,
    title:['Login','Verify email','Dashboard'][i] ?? 'Step '+(i+1)}));
  const links=items.slice(1).map((node,i)=>({source:items[i].id,target:node.id,label:'Next'}));
  const plan=[...items.map(i=>['box',i.id,i.x,i.y,i.title].join(' ')),
    ...links.map(e=>['link',e.source,e.target,e.label].join(' '))].join('\n');
  tasks.push([n+' boxes',{items,links},{plan}]);
  tasks.push([n+' flow',{items,links},{plan:'flow 0 900 '+items.map(i=>i.title).join('|')}]);
  tasks.push([n+' grid',{items},{plan:'grid 0 900 6 '+items.map(i=>i.title).join('|')}]);
}
tasks.push(['branch',{
  items:['Paid?','Ship','Retry'].map((title,i)=>({id:'n'+i,type:'rectangle',title,
    x:i ? 410 : 0,y:[900,810,990][i]})),
  links:[{source:'n0',target:'n1',label:'Yes'},{source:'n0',target:'n2',label:'No'}],
},{plan:'branch 0 900 Paid?|Yes>Ship|No>Retry'}]);
tasks.push(['rejoin',{
  items:['Checkout','Card','Cash','Receipt'].map((title,i)=>({
    id:'n'+i,type:'rectangle',title,width:230,height:120,
    x:[1340,1750,1750,2160][i],y:[102,0,204,102][i],
  })),
  links:[[0,1],[1,3],[0,2],[2,3]].map(([a,b])=>({source:'n'+a,target:'n'+b,label:'Next'})),
},{plan:'layout\ngraph a:Checkout|b:Card|c:Cash|d:Receipt\npath a b d\npath a c d'}]);
const samples=[];
const count = values => {
  const r=spawnSync('python',['-c',`import json,sys,tiktoken
enc=tiktoken.get_encoding("o200k_base")
print(json.dumps([len(enc.encode_ordinary(x)) for x in json.load(sys.stdin)]))`],
    {encoding:'utf8',input:JSON.stringify(values),env:{...process.env,TIKTOKEN_CACHE_DIR:resolve('node_modules/.cache/tiktoken')}});
  if(r.status!==0) throw Error(r.stderr);
  return JSON.parse(r.stdout);
};
try {
  await mkdir(join(root,'boards','default'),{recursive:true});
  await client.connect(new StdioClientTransport({command:process.execPath,args:['--import','tsx','src/server/mcp.ts','--lean'],
    env:{BOARD_ROOT:root,BOARD_NAME:'default'}}));
  const schema=(await client.listTools()).tools.find(t=>t.name==='sketch_plan');
  const old=structuredClone(schema);
  delete old.inputSchema.properties.plan;
  const [before,after]=count([old,schema].map(v=>JSON.stringify(v)));
  console.log('Additional schema tokens',after-before);
  for(const [name,arrays,compact] of tasks) {
    const requests=[arrays,compact].map(data=>({name:'sketch_plan',arguments:{rationale:'Review',...data}}));
    const times=[[],[]];
    let expected;
    for(let i=0;i<12;i++) for(const k of i%2?[1,0]:[0,1]) {
      await writeFile(path,seed);
      const start=performance.now();
      const response=await client.callTool(requests[k]);
      if(i) times[k].push(performance.now()-start);
      assert(!response.isError,response.content[0].text);
      const {graph,revision,changes}=JSON.parse(await readFile(path,'utf8'));
      assert.equal(revision,2);
      assert.equal(changes.length,1);
      const ids=new Map(graph.nodes.map((node,i)=>[node.id,i]));
      assert.equal(ids.size,graph.nodes.length);
      for(const node of graph.nodes.slice(1)){
        assert(node.ghost);
        delete node.pendingChangeId;
        node.id=ids.get(node.id);
      }
      for(const edge of graph.edges){delete edge.pendingChangeId;delete edge.id;edge.source=ids.get(edge.source);edge.target=ids.get(edge.target);}
      expected ??= graph;
      assert.deepEqual(graph,expected);
    }
    const [json,plan]=count(requests.map(v=>JSON.stringify(v)));
    const [jsonMs,planMs]=times.map(t=>+t.sort((a,b)=>a-b)[5].toFixed(1));
    samples.push({name,json,plan,saved:Math.round(100*(1-plan/json))+'%',jsonMs,planMs});
  }
  console.table(samples);
} finally {
  await client.close();
  await rm(root,{recursive:true,force:true});
}
