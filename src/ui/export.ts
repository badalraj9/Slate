import {displayLabel} from '../shared/labels';
import {ancestors} from '../shared/creative';
import {size} from '../shared/spatial';
import {routeGraph} from '../shared/routes';
import {metrics} from '../shared/fit';
import {contours} from './components/ShapeArt';
import {scope} from './api';
import {markPath} from './stroke';
import type {BoardState} from '../shared/types';

function pdf(canvas:HTMLCanvasElement){
  const jpeg=Uint8Array.from(atob(canvas.toDataURL('image/jpeg',.96).split(',')[1]),c=>c.charCodeAt(0));
  const {width:w,height:h}=canvas;
  const chunks:BlobPart[]=[];let length=0;
  const add=(s:string)=>{chunks.push(s);length+=s.length};
  const offsets:number[]=[];
  function obj(s:string){offsets.push(length);add(offsets.length+' 0 obj\n'+s)}
  add('%PDF-1.4\n');
  obj('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  obj('<< /Type /Pages /Count 1 /Kids [3 0 R] >>\nendobj\n');
  obj('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+w+' '+h+'] /Resources << /XObject << /Im 4 0 R >> >> /Contents 5 0 R >>\nendobj\n');
  obj('<< /Type /XObject /Subtype /Image /Width '+w+' /Height '+h+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpeg.length+' >>\nstream\n');
  chunks.push(jpeg);length+=jpeg.length;add('\nendstream\nendobj\n');
  const draw='q '+w+' 0 0 '+h+' 0 0 cm /Im Do Q\n';
  obj('<< /Length '+draw.length+' >>\nstream\n'+draw+'endstream\nendobj\n');
  const start=length;
  add('xref\n0 6\n0000000000 65535 f \n'+offsets.map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF');
  return new Blob(chunks,{type:'application/pdf'});
}
const xml=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
function lines(s:string,width:number,font:number){
  const ctx=document.createElement('canvas').getContext('2d')!;
  ctx.font='650 '+font+'px system-ui';
  const out:string[]=[];
  for(const line of s.split('\n')){
    let t='';
    for(const word of line.split(/(\s+)/)){
      if(t&&ctx.measureText(t+word).width>width){out.push(t);t=''}
      for(const ch of word){
        if(t&&ctx.measureText(t+ch).width>width){out.push(t);t=''}
        if(t||ch.trim())t+=ch;
      }
    }
    out.push(t);
  }
  return out;
}
export async function download(board:BoardState,selection:Set<string>,format:string){
  const graph=board.graph,paths=ancestors(graph.nodes);
  const nodes=graph.nodes.filter(n=>!selection.size||selection.has(n.id)||paths.get(n.id)?.some(p=>selection.has(p)));
  if(!nodes.length)throw Error('Select a frame or create a card first');
  const ids=new Set(nodes.map(n=>n.id));
  const edges=graph.edges.filter(e=>ids.has(e.source)&&ids.has(e.target));
  const routes=routeGraph({nodes,edges,assets:graph.assets});
  const points=[...routes.values()].flatMap(d=>d.segments.flat());
  const x=Math.min(...nodes.map(n=>n.position.x),...points.map(p=>p.x))-130;
  const y=Math.min(...nodes.map(n=>n.position.y),...points.map(p=>p.y))-80;
  const w=Math.ceil(Math.max(...nodes.map(n=>n.position.x+size(n).width),...points.map(p=>p.x))-x+130);
  const h=Math.ceil(Math.max(...nodes.map(n=>n.position.y+size(n).height),...points.map(p=>p.y))-y+80);
  const scale=Math.min(2,8192/Math.max(w,h),Math.sqrt(24000000/(w*h)));
  const W=Math.max(1,Math.round(w*scale)),H=Math.max(1,Math.round(h*scale));
  const svg=['<svg xmlns="http://www.w3.org/2000/svg" width="'+W+'" height="'+H+'" viewBox="'+[x,y,w,h].join(' ')+'" font-family="system-ui,sans-serif" fill="#f5f1e8"><rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="#161a20"/><defs><marker id="tip" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="#b9cfe4"/></marker></defs>'];
  function text(s:string,a:number,b:number,width:number,font:number,attrs=''){
    const parts=lines(displayLabel(s),width,font);
    parts.forEach((v,i)=>svg.push('<text text-anchor="middle" x="'+a+'" y="'+(b+font*(.34+(i-(parts.length-1)/2)*1.25))+'" font-size="'+font+'" '+attrs+'>'+xml(v)+'</text>'));
  }
  for(const n of [...nodes].sort((a,b)=>Number(b.type==='frame')-Number(a.type==='frame'))){
    const {width:u,height:v}=size(n),c=n.color??'#acc8db';
    svg.push('<g transform="translate('+n.position.x+' '+n.position.y+')">');
    if(n.type==='ink')svg.push('<path d="'+markPath(n.points??[],n.markKind)+'" fill="none" stroke="'+c+'" stroke-width="3"/>');
    else{
      if(n.type!=='text')for(const [i,d] of contours[n.shape??(n.type==='ellipse'?'circle':'box')].entries()){
        if(d)svg.push('<path d="'+d+'" transform="scale('+u/100+' '+v/100+')" vector-effect="non-scaling-stroke" stroke="'+c+'" fill="'+(i||n.outline||n.type==='frame'?'none':'#29343f')+'"/>');
      }
      if(n.assetSlot){
        const response=await fetch('/api/image?'+scope+'&slot='+encodeURIComponent(n.assetSlot));
        if(!response.ok)throw Error('Could not load an image');
        const blob=await response.blob();
        const data=await new Promise<string>((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result));r.onerror=reject;r.readAsDataURL(blob)});
        svg.push('<image width="'+u+'" height="'+Math.max(1,v-36)+'" href="'+data+'"/>');
      }
      text(n.title+(n.type==='sticky'&&n.humanNotes?'\n'+n.humanNotes:''),u/2,n.assetSlot?v-17:n.type==='frame'?-16:n.matrix?24:v/2,u*(n.shape&&n.shape!=='box'?.5:.88),metrics(n).font,n.typography?.italic?'font-style="italic"':'');
      if(n.matrix)n.matrix.forEach((row,i)=>row.forEach((s,j)=>{
        const a=(u-32)/row.length,b=(v-58)/n.matrix!.length;
        svg.push('<rect x="'+(16+j*a)+'" y="'+(42+i*b)+'" width="'+a+'" height="'+b+'" fill="none" stroke="#748391"/>');
        text(s,16+(j+.5)*a,42+(i+.5)*b,a-12,14);
      }));
    }
    svg.push('</g>');
  }
  for(const e of edges){
    const d=routes.get(e.id);if(!d)continue;
    const path=d.svg??d.segments.map(([a,b])=>'M'+a.x+' '+a.y+'L'+b.x+' '+b.y).join('');
    svg.push('<path d="'+path+'" stroke="#b9cfe4" fill="none" stroke-width="2" '+(e.dashed?'stroke-dasharray="6 5" ':'')+(e.direction==='both'?'marker-start="url(#tip)" ':'')+(e.direction!=='none'?'marker-end="url(#tip)"':'')+'/>');
    text(e.label,d.label.x,d.label.y,190,12,'stroke="#161a20" stroke-width="5" paint-order="stroke"');
  }
  const vector=new Blob([...svg,'</svg>'],{type:'image/svg+xml'});
  let file=vector;
  if(format!=='svg'){
    const image=new Image(),url=URL.createObjectURL(vector);
    try{image.src=url;await image.decode();const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;
      canvas.getContext('2d')!.drawImage(image,0,0);
      file=format==='pdf'?pdf(canvas):await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('PNG failed'))));
    }finally{URL.revokeObjectURL(url)}
  }
  const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=board.boardId+'.'+format;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}