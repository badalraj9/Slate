// Run from the repo root with node --import tsx scripts/audit-ui.mjs [backup-root].
// Uses a fresh data directory and a local-only, instrumented development build.
import {createServer,build} from 'vite';
import config from '../vite.config.ts';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtemp,cp,mkdir,writeFile} from 'node:fs/promises';
const root=await mkdtemp(join(tmpdir(),'slate-perf-'));
Object.assign(process.env,{BOARD_ROOT:root,BOARD_NAME:'sample',BOARD_PROJECT:'default'});
for(const n of [100,500,1000]){
  const id='sample'+n;
  const nodes=Array.from({length:n},(_,i)=>({id:'n'+i,title:'Process order '+i,type:'rectangle',position:{x:i%10*310,y:Math.floor(i/10)*190},
    width:210,height:115,status:'todo',humanNotes:'',agentNotes:[],locked:false,fileAnchors:[]}));
  const edges=nodes.flatMap((v,i)=>i%10?[{id:'e'+i,source:nodes[i-1].id,target:v.id,label:'Next',locked:false}]:[]);
  const folder=join(root,'boards',id);
  await mkdir(folder,{recursive:true});
  await writeFile(join(folder,'board.json'),JSON.stringify({schemaVersion:1,boardId:id,name:id,revision:1,mode:'review',updatedAt:new Date().toISOString(),graph:{nodes,edges,assets:{}},changes:[]}));
}
if(process.argv[2])for(const dir of ['boards/default','assets'])await cp(join(process.argv[2],dir),join(root,dir),{recursive:true});
const code=`
function AuditUI(){
 const flow=useReactFlow();
 const [status,report]=useState('Ready');
 const started=useRef(0);
 useEffect(()=>{
   let id=0;
   function first(){
     if(document.querySelector('.react-flow__node')&&!started.current){
       started.current=performance.now();report('First node '+Math.round(started.current)+' ms');
     }else if(!started.current)id=requestAnimationFrame(first);
   }
   id=requestAnimationFrame(first);return ()=>cancelAnimationFrame(id);
 },[]);
 async function run(){
   report('Running');
   const wait=()=>new Promise(r=>requestAnimationFrame(r));
   const round=x=>Math.round(x*10)/10;
   const count=()=>document.querySelectorAll('.react-flow__node').length;
   const view=flow.getViewport();
   const result={width:innerWidth,height:innerHeight,first:Math.round(started.current),fitCount:count()};
   for(const mode of ['overview','detail']){
     const start=mode==='detail'?{zoom:.9,x:10,y:60}:view;
     await flow.setViewport(start);await wait();await wait();
     const d=[],t0=performance.now();let prev=t0;
     for(let i=0;i<36;i++){
       await flow.setViewport({...start,x:start.x-i*4,y:start.y-i*6});
       await wait();const t=performance.now();d.push(t-prev);prev=t;
     }
     d.sort((a,b)=>a-b);
     result[mode]={count:count(),fps:round(36000/(prev-t0)),p50:round(d[17]),p95:round(d[34]),max:round(d[35])};
   }
   await flow.setViewport(view);await wait();await wait();
   const labels=Array.from(document.querySelectorAll('.visual:not(.frame)>strong'));
   result.labels=labels.length;
   result.outside=labels.filter(n=>{const a=n.getBoundingClientRect(),b=n.parentElement.getBoundingClientRect();return a.left<b.left-1||a.top<b.top-1||a.right>b.right+1||a.bottom>b.bottom+1}).length;
   result.reads=performance.getEntriesByType('resource').filter(e=>e.name.includes('/api/board')).length;
   result.tasks=window.slateDurations.filter(t=>t>50).length;
   report(JSON.stringify(result));
 }
 return <aside style={{position:'fixed',bottom:115,left:70,zIndex:2000,maxWidth:550,background:'white',color:'black',font:'13px monospace',overflowWrap:'anywhere'}}>
  <button onClick={run} style={{color:'black'}}>Measure pan</button><output>{status}</output></aside>
}
`;
const instrument={name:'audit-only',enforce:'pre',
 transformIndexHtml(html){return html.replace('<head>','<head><script>window.slateDurations=[];new PerformanceObserver(l=>window.slateDurations.push(...l.getEntries().map(e=>e.duration))).observe({type:"longtask",buffered:true})</script>')},
 transform(src,path){if(path.endsWith('/src/ui/App.tsx'))return src.replace('<BoardApp />','<BoardApp /><AuditUI/>')+code}
 };
const prod=process.env.AUDIT_BUILD==='production';
const outDir=join(root,'dist');
if(prod)await build({...config,configFile:false,plugins:[instrument],build:{...config.build,outDir},logLevel:'error'});
const server=await createServer({...config,root:prod?outDir:config.root,configFile:false,cacheDir:join(root,'cache'),server:{host:'127.0.0.1',port:5196,strictPort:true,hmr:false},
 plugins:prod?config.plugins:[...config.plugins,instrument]});
await server.listen();server.printUrls();console.log('Use ?sheet=sample100, ?sheet=sample500 or ?sheet=sample1000');
