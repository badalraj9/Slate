import type { Point } from '../shared/types';

export type Obstacle = Point & {width:number;height:number};
export function routeAround(a:Point,b:Point,rects:Obstacle[],down=false,top=false):[string,number,number] {
  const from={x:a.x+(down?0:25),y:a.y+(down?25:0)};
  const to={x:b.x-(top?0:25),y:b.y-(top?25:0)};
  const obs=rects.filter(r=>r.x<Math.max(a.x,b.x)+500&&r.x+r.width>Math.min(a.x,b.x)-500&&
    r.y<Math.max(a.y,b.y)+500&&r.y+r.height>Math.min(a.y,b.y)-500);
  const xs=new Set([(from.x+to.x)/2]),ys=new Set([(from.y+to.y)/2]);
  for(const r of obs.slice(0,60)){
    xs.add(r.x-20); xs.add(r.x+r.width+20);ys.add(r.y-20);ys.add(r.y+r.height+20);
  }
  let best:Point[] = [],score=Infinity;
  function consider(p:Point,q:Point){
    const path=[a,from,p,q,to,b];
    let cost=0;
    for(let i=1;i<path.length;i++){
      const s=path[i-1],t=path[i];
      cost+=Math.abs(s.x-t.x)+Math.abs(s.y-t.y);
      if(i>1 && i<5) for(const r of obs){
        if(Math.max(s.x,t.x)>r.x-6 && Math.min(s.x,t.x)<r.x+r.width+6 &&
          Math.max(s.y,t.y)>r.y-6 && Math.min(s.y,t.y)<r.y+r.height+6) cost+=100000;
      }
      if(cost>=score)return;
    }
    score=cost;best=path;
  }
  for(const x of xs)consider({x,y:from.y},{x,y:to.y});
  for(const y of ys)consider({x:from.x,y},{x:to.x,y});
  const p=best[2],q=best[3];
  return [best.map((v,i)=>(i?'L':'M')+v.x+' '+v.y).join(' '),(p.x+q.x)/2,(p.y+q.y)/2];
}
