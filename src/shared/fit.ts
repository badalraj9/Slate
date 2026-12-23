import {faces,type Face} from './lettering';
import {size} from './spatial';
import {ancestors} from './creative';
import type {BoardNode,BoardEdge} from './types';

let ctx:CanvasRenderingContext2D|null|undefined;
const cache=new Map<string,number>();
function measure(text:string,px:number,face?:Face){
  const key=face+' '+px+' '+text;
  const prior=cache.get(key);if(prior!==undefined)return prior;
  if(typeof document!=='undefined'&&ctx===undefined)ctx=document.createElement('canvas').getContext('2d');
  let width=0;
  if(ctx){ctx.font='650 '+px+'px '+(face?faces[face]:'system-ui');width=ctx.measureText(text).width}
  else for(const c of text)width+=px*(/[\u2E80-\uFFFF]/.test(c)?1.02:/[MW@%]/.test(c)?.94:/[ilI.,' ]/.test(c)?.34:/[A-Z]/.test(c)?.75:.62);
  if(cache.size>12000)cache.clear();
  cache.set(key,width);return width;
}
function rows(text:string,width:number,px:number,face?:Face){
  let count=0;
  for(const line of text.split('\n')){
    let used=0;count++;
    for(const word of line.split(/(\s+)/)){
      const w=measure(word,px,face);
      if(used&&used+w>width){count++;used=0;if(!word.trim())continue}
      if(w<=width)used+=w;
      else for(const ch of word){const advance=measure(ch,px,face);if(used+advance>width){count++;used=0}used+=advance}
    }
  }
  return count;
}
export function labelSize(e:BoardEdge){
  const text=e.label+(e.protocol?' '+e.protocol:'');
  const width=Math.min(214,Math.ceil(measure(text,12))+28);
  return {half:width/2,h:Math.max(14,Math.ceil(rows(text,Math.max(25,width-26),12)*8+7))};
}
export const symbolSize=(n:BoardNode)=>n.symbol&&n.type==='rectangle'&&(!n.shape||n.shape==='box')&&!n.matrix&&!n.portal&&!n.assetSlot?
 Math.min(92,Math.floor(size(n).width*.32)):0;
export function metrics(n:BoardNode){
  const special=n.shape&&n.shape!=='box';
  const narrow=['triangle','star','diamond','queue'].includes(n.shape??'');
  const fraction=narrow?.48:special||n.type==='ellipse'?.66:1;
  const width=Math.max(size(n).width,n.type==='frame'?160:90);
  const inner=Math.max(32,(width-36)*fraction);
  let font=n.typography?.size??(n.type==='text'?24:n.type==='frame'?14:n.type==='sticky'?18:17);
  const required=()=>{
    const lines=rows(n.title,inner,font,n.face);
    let height=lines*Math.ceil(font*1.26);
    if(symbolSize(n))height+=symbolSize(n)+9;
    if(n.annotation)height+=rows(n.annotation,inner,14)*19+12;
    if(n.linkedBoard)height+=24;
    if(n.type==='sticky'&&n.humanNotes)height+=rows(n.humanNotes,inner,14)*19+10;
    if(n.matrix)height+=n.matrix.reduce((sum,r)=>sum+Math.max(1,...r.map(c=>rows(c,Math.max(20,inner/r.length-20),14)))*19+18,0)+14;
    return Math.ceil(height/(special?.53:n.type==='ellipse'?.68:1))+36;
  };
  if(!n.typography&&n.type!=='frame')while(font>13&&required()>size(n).height)font--;
  return {width,height:Math.min(20000,required()),font};
}
export function cardFont(n:BoardNode){
  const fit=metrics(n),{width,height}=size(n);
  if(n.typography||n.matrix||n.type!=='rectangle'||(n.shape&&n.shape!=='box')||width<300)return fit.font;
  return [32,28,24,21,19].find(size=>metrics({...n,typography:{size,bold:true,italic:false,align:'center'}}).height<=height)??fit.font;
}
export function fitLabel(n:BoardNode){
  if(!['rectangle','ellipse','text','sticky'].includes(n.type)||n.portal||n.folded)return false;
  const fit=metrics(n),old=size(n);
  if(old.width>=fit.width&&old.height>=fit.height)return false;
  n.height=Math.max(old.height,fit.height);n.width=fit.width;return true;
}
export function refine(nodes:BoardNode[],editable:Set<string>){
  const paths=ancestors(nodes),changed=new Set<string>();
  const free=(n:BoardNode)=>editable.has(n.id)&&!n.locked&&!n.pendingChangeId&&!n.markedImage&&n.type!=='ink';
  const byId=new Map(nodes.map(n=>[n.id,n]));
  for(const n of nodes)if(free(n)&&fitLabel(n))changed.add(n.id);
  const groups=new Map<string|undefined,BoardNode[]>();
  for(const n of nodes){
    if(n.type==='ink')continue;
    const p=paths.get(n.id)?.at(-1);
    if(!groups.has(p))groups.set(p,[]);
    groups.get(p)!.push(n);
  }
  const depth=(id?:string)=>id?(paths.get(id)?.length??0)+1:0;
  for(const [id,list] of [...groups].sort(([a],[b])=>depth(b)-depth(a))){
    const done:BoardNode[]=[];
    for(const n of list.sort((a,b)=>Number(free(a))-Number(free(b))||a.position.y-b.position.y)){
      if(free(n)){
        const contents=nodes.filter(v=>paths.get(v.id)?.includes(n.id));
        if(contents.every(v=>editable.has(v.id)&&!v.locked&&!v.pendingChangeId)){
          let y=n.position.y;
          for(let k=0;k<done.length;k++){
            const hits=done.filter(b=>n.position.x<b.position.x+size(b).width+8&&n.position.x+size(n).width+8>b.position.x&&y<b.position.y+size(b).height+8&&y+size(n).height+8>b.position.y);
            if(!hits.length)break;
            y=Math.max(...hits.map(b=>b.position.y+size(b).height+24));
          }
          const dy=y-n.position.y;
          if(dy)for(const item of [n,...contents]){item.position={...item.position,y:item.position.y+dy};changed.add(item.id)}
        }
      }
      done.push(n);
    }
    const f=id&&byId.get(id);
    if(f&&free(f)&&!f.folded){
      const x=Math.min(f.position.x,...list.map(n=>n.position.x-12));
      const y=Math.min(f.position.y,...list.map(n=>n.position.y-32));
      const w=Math.max(f.position.x+size(f).width,...list.map(n=>n.position.x+size(n).width+12))-x;
      const h=Math.max(f.position.y+size(f).height,...list.map(n=>n.position.y+size(n).height+12))-y;
      if(w!==size(f).width||h!==size(f).height){f.position={x,y};f.width=w;f.height=h;changed.add(f.id)}
    }
  }
  return changed;
}