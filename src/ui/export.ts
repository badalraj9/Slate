import {symbolsArt} from '../shared/symbols';
import {symbolSize} from '../shared/fit';
import {displayLabel} from '../shared/labels';
import {ancestors} from '../shared/creative';
import {size} from '../shared/spatial';
import {routeGraph} from '../shared/routes';
import {cardFont,fitLabel} from '../shared/fit';
import {faces} from '../shared/lettering';
import {rounded} from './components/CapsuleEdge';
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
function lines(s:string,width:number,font:number,family='system-ui'){
  const ctx=document.createElement('canvas').getContext('2d')!;
  ctx.font='650 '+font+'px '+family;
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
  const graph=structuredClone(board.graph),paths=ancestors(graph.nodes);
  const folded=new Set(graph.nodes.filter(n=>n.folded).map(n=>n.id));
  graph.nodes=graph.nodes.filter(n=>!paths.get(n.id)?.some(p=>folded.has(p)));
  for(const node of graph.nodes){
    if(node.folded){node.width=222;node.height=76}
    else fitLabel(node);
  }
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
  const theme=getComputedStyle(document.querySelector('.app-shell')!);
  const tone=(key:string)=>theme.getPropertyValue('--'+key).trim();
  const paper=tone('paper'),ink=tone('ink'),ground=tone('ground');
  const svg=['<svg xmlns="http://www.w3.org/2000/svg" width="'+W+'" height="'+H+'" viewBox="'+[x,y,w,h].join(' ')+'" font-family="Segoe UI,Arial,sans-serif" fill="'+ink+'"><defs><pattern id="grid" width="30" height="30" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="'+tone('grid')+'"/></pattern>'];
  for(const [tip,art] of Object.entries({solid:'<path d="M0 0L10 5L0 10Z"/>',open:'<path d="M1 1L9 5L1 9" stroke="'+ink+'" fill="none" stroke-width="1.5"/>',dot:'<circle cx="5" cy="5" r="5"/>',diamond:'<path d="M0 5L5 0L10 5L5 10Z"/>'})){
    svg.push('<marker id="'+tip+'" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">'+art+'</marker>');
  }
  svg.push('</defs>');
  for(const fill of [ground,'url(#grid)'])svg.push('<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+fill+'"/>');
  function text(s:string,a:number,b:number,width:number,font:number,attrs=''){
    const parts=lines(displayLabel(s),width,font);
    parts.forEach((v,i)=>svg.push('<text text-anchor="middle" x="'+a+'" y="'+(b+font*(.34+(i-(parts.length-1)/2)*1.25))+'" font-size="'+font+'" '+attrs+'>'+xml(v)+'</text>'));
  }
  for(const n of [...nodes].sort((a,b)=>Number(b.type==='frame')-Number(a.type==='frame'))){
    const {width:u,height:v}=size(n),sticky=n.type==='sticky',frame=n.type==='frame';
    const c=n.color??(sticky?'#ffe399':n.type==='rectangle'?'#b39ee9':'#93bbec');
    const family=n.face?faces[n.face]:frame?faces.Mono:sticky?faces.Hand:faces.Sans;
    svg.push('<g opacity="'+(n.opacity??1)+'" transform="translate('+n.position.x+' '+n.position.y+')'+(sticky?' rotate(-2.5 '+u/2+' '+v/2+')':'')+'">');
    if(n.type==='ink')svg.push('<path d="'+markPath(n.points??[],n.markKind)+'" fill="none" stroke="'+c+'" stroke-width="3"/>');
    else{
      if(n.type!=='text'&&!n.assetSlot){
        const simple=n.type!=='ellipse'&&(!n.shape||n.shape==='box');
        const draw=(fill:string,opacity:number,stroke:string)=>{
          const attrs=' fill="'+fill+'" fill-opacity="'+opacity+'" stroke="'+stroke+'" stroke-width="1.5"';
          if(simple)svg.push('<rect width="'+u+'" height="'+v+'" rx="'+(sticky?4:18)+'"'+attrs+'/>');
          else for(const [i,d] of contours[n.shape??'circle'].entries())if(d)svg.push('<path d="'+d+'" transform="scale('+u/100+' '+v/100+')" vector-effect="non-scaling-stroke"'+(i||n.shape==='bracket'?' fill="none" stroke="'+stroke+'"':attrs)+'/>' );
        };
        if(!n.outline)draw(sticky?'#fff':paper,frame?.57:1,'none');
        draw(c,n.outline||frame?0:sticky?.68:.19,sticky?'none':c);
        if(n.ghost)svg.push('<rect x="-2" y="-2" width="'+(u+4)+'" height="'+(v+4)+'" rx="19" fill="none" stroke="#7553e7" stroke-width="2" stroke-dasharray="6 5"/>');
        if(sticky)svg.push('<rect x="'+u*.34+'" y="-10" width="'+u*.32+'" height="22" fill="#c2b093" opacity=".55"/>');
      }
      if(n.assetSlot){
        const response=await fetch('/api/image?'+scope+'&slot='+encodeURIComponent(n.assetSlot));
        if(!response.ok)throw Error('Could not load an image');
        const blob=await response.blob();
        const data=await new Promise<string>((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result));r.onerror=reject;r.readAsDataURL(blob)});
        svg.push('<image width="'+u+'" height="'+v+'" href="'+data+'"/>');
      }
      const icon=symbolSize(n);
      if(icon&&n.symbol)svg.push('<path d="'+symbolsArt[n.symbol]+'" transform="translate('+((u-icon)/2)+' 15) scale('+icon/64+')" stroke="'+ink+'" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>');
      if(!n.assetSlot){
        const font=cardFont(n),wide=!n.typography&&n.type==='rectangle'&&(!n.shape||n.shape==='box')&&u>=300&&!n.matrix;
        const align=n.typography?.align??(frame||n.type==='text'?'left':'center');
        const width=(u-36)*(['diamond','triangle','star','queue'].includes(n.shape??'')?.48:n.shape&&n.shape!=='box'||n.type==='ellipse'?.66:1);
        const tx=align==='left'?(u-width)/2:align==='right'?(u+width)/2:u/2;
        const heading=displayLabel(n.title).replace(/(\*\*|__|~~)/g,'');
        const rows=lines(frame&&!n.face?heading.toUpperCase():heading,width,font,family);
        const comments=lines([sticky?n.humanNotes:'',n.annotation].filter(Boolean).join('\n'),width,14,faces.Editorial).filter(Boolean);
        let top=frame?15:n.matrix?8:(v+icon-rows.length*font*1.25-comments.length*19)/2;
        rows.forEach((line,i)=>{
          const weight=n.typography?n.typography.bold?700:400:wide&&i?400:700;
          svg.push('<text font-family="'+family.replaceAll('"',"'")+'" font-size="'+(i&&wide?font*.82:font)+'" font-weight="'+weight+'" font-style="'+(n.typography?.italic?'italic':'normal')+'" fill="'+(sticky?'#231b14':ink)+'" text-anchor="'+(align==='left'?'start':align==='right'?'end':'middle')+'" x="'+tx+'" y="'+(top+font)+'">'+xml(line)+'</text>');
          top+=font*1.25;
        });
        for(const line of comments){top+=19;text(line,u/2,top-6,width,14,'font-family="Georgia" font-style="italic"')}
      }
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
    const tip=e.tip??"solid";
    const path=d.svg?rounded(d):d.segments.map(([a,b])=>'M'+a.x+' '+a.y+'L'+b.x+' '+b.y).join('');
    svg.push('<path d="'+path+'" stroke="'+(e.ghost?'#6744e2':ink)+'" fill="none" stroke-width="2" '+(e.dashed||e.ghost?'stroke-dasharray="6 5" ':'')+(e.direction==='both'?'marker-start="url(#'+tip+')" ':'')+(e.direction!=='none'?'marker-end="url(#'+tip+')"':'')+'/>');
    if(e.protocol||e.locked||!/^(next|new link|link|)$/i.test(e.label)){
      const label=(e.locked?'◆ ':'')+[e.label,e.protocol].filter(Boolean).join(' · ');
      const fill=/^yes$/i.test(label)?'#dfe7cd':/^no$/i.test(label)?'#ffded1':paper;
      const half=Math.min(107,12+label.length*3.8),ht=lines(label,190,12).length*15+8;
      svg.push('<rect x="'+(d.label.x-half)+'" y="'+(d.label.y-ht/2)+'" width="'+half*2+'" height="'+ht+'" rx="8" fill="'+fill+'"/>');
      text(label,d.label.x,d.label.y,190,12,'font-weight="600" fill="'+(fill===paper?ink:'#272321')+'"');
    }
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