import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { mkdtemp,readFile,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join,resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';

// Replay the recorded food-delivery example. Source is read only; all MCP writes are isolated.
const source=JSON.parse(await readFile(process.argv[2]??'.agent-board/boards/default/board.json','utf8'));
const {nodes,edges}=source.graph;
assert(nodes.length===60&&edges.length===59&&nodes[56].title==='Reading key','Expected the 60-object delivery demo');
const root=await mkdtemp(join(tmpdir(),'slate-replay-'));
const client=new Client({name:'replay',version:'1'});
const log=[];
async function call(name,args={}){
  const t=performance.now();
  const request={name,arguments:args};
  const response=await client.callTool(request);
  const raw=response.content[0].text;
  assert(!response.isError,raw);
  const result=JSON.parse(raw);
  log.push({request:JSON.stringify(request),raw,ms:Math.round(performance.now()-t)});
  return result;
}
const index=id=>nodes.findIndex(n=>n.id===id);
const batch=i=>i<18?0:i<37?1:2;
const sections=[
  [0,[1,[2,3,4,5],[6,7,8,9]],[10,[11,12,13,14],[15,16,17]]],
  [18,[19,[20,21,22,23],[24,25]],[26,[27,28,29,30],[31,32,33],[34,35,36]]],
  [37,[38,[39,40,41,42],[43,44,45],[46,47,48]],[49,[50,51],[52,53],[54,55]],[56,[57,58,59]]]
];
function group([i,...rows]){
  return [(i===37?'row ':'col ')+nodes[i].title,...rows.flatMap(row=>
    Array.isArray(row[1])?group(row):['row',...row.map(k=>{
      const n=nodes[k];return (n.shape??(n.type==='rectangle'?'box':n.type))+' n'+k+':'+n.title;
    }),'end']),'end'];
}
try{
  await client.connect(new StdioClientTransport({command:process.execPath,args:['--import','tsx','src/server/mcp.ts','--lean'],
    env:{BOARD_ROOT:root,BOARD_NAME:'default'}}));
  await call('slate_sync');
  for(const [i,section] of sections.entries()){
    const ref=k=>batch(k)===i?'n'+k:'@s'+batch(k)+'.n'+k;
    const lines=[i===2?'layout below':'layout',...group(section)];
    for(const e of edges){
      const a=index(e.source),b=index(e.target);
      if(Math.max(batch(a),batch(b))===i)lines.push('link '+ref(a)+' '+ref(b)+' '+e.label);
    }
    const decisions=nodes.flatMap((n,k)=>n.shape==='diamond'&&batch(k)===i?['n'+k]:[]);
    if(decisions.length)lines.push('paint #f9ce83 '+decisions.join(' '));
    await call('sketch_plan',{plan:lines.join('\n'),namespace:'s'+i,outline:true,
      color:['#b0d3fb','#b6dccd','#d3b4fa'][i],rationale:nodes[section[0]].title});
  }
  const report=await call('validate_board',{limit:1});
  assert.equal(report.nodes,60);assert.equal(report.edges,59);assert.equal(report.frames,10);
  const replay=JSON.parse(await readFile(join(root,'boards/default/board.json'),'utf8'));
  const names=g=>g.edges.map(e=>[e.source,e.target].map(id=>g.nodes.find(n=>n.id===id).title).concat(e.label).join(' / ')).sort();
  assert.deepEqual(names(replay.graph),names(source.graph));
  const count=spawnSync('python',['-c',`import tiktoken,sys,json
enc=tiktoken.get_encoding("o200k_base")
print(sum(len(enc.encode_ordinary(t)) for t in json.load(sys.stdin)))`],
    {encoding:'utf8',input:JSON.stringify(log.flatMap(x=>[x.request,x.raw])),env:{...process.env,TIKTOKEN_CACHE_DIR:resolve('node_modules/.cache/tiktoken')}});
  console.log({calls:log.length,ms:log.map(x=>x.ms),tokens:count.status===0?Number(count.stdout):null,report});
}finally{
  await client.close();
  await rm(root,{recursive:true,force:true});
}
