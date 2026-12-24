import type {Point} from './types';
type Rect=Point & {width:number;height:number};

// Compare in world units, keeping the catch radius constant on screen.
export function magnet(box:Rect,others:Rect[],zoom:number){
 const position={x:box.x,y:box.y};
 const guides:{x?:number;y?:number;distance?:string}={};
 for(const axis of ['x','y'] as const){
  const cross=axis==='x'?'y':'x',span=axis==='x'?'width':'height',depth=axis==='x'?'height':'width';
  let best=6/zoom;
  const row:Rect[]=[];
  function offer(start:number,line:number,gap?:number){
   const d=Math.abs(start-box[axis]);
   if(d>=best)return;
   best=d;position[axis]=start;guides[axis]=line;
   if(gap!==undefined)guides.distance=Math.round(gap)+' px';
  }
  for(const r of others){
   if(Math.abs(r[cross]-box[cross])>Math.max(r[depth],box[depth])+380/zoom)continue;
   if(Math.min(r[cross]+r[depth],box[cross]+box[depth])>Math.max(r[cross],box[cross]))row.push(r);
   for(const f of [0,.5,1]){
    const line=r[axis]+r[span]*f;
    offer(line-box[span]*f,line);
   }
  }
  row.sort((a,b)=>a[axis]-b[axis]);
  for(let i=1;i<row.length;i++){
   const left=row[i-1],right=row[i],end=left[axis]+left[span],gap=right[axis]-end;
   if(gap<0)continue;
   const after=right[axis]+right[span]+gap,before=left[axis]-gap-box[span];
   offer(after,after,gap);offer(before,before,gap);
   if(gap>=box[span]){
    const space=(gap-box[span])/2;
    offer(end+space,end+space,space);
   }
  }
 }
 return {position,guides};
}
