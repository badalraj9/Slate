import type { Point } from '../shared/types';

export function strokePath(points: Point[]) {
  if (!points.length) return '';
  let path = 'M' + points[0].x + ' ' + points[0].y;
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i],
      b = points[i + 1];
    path += ' Q' + a.x + ' ' + a.y + ' ' + (a.x + b.x) / 2 + ' ' + (a.y + b.y) / 2;
  }
  const end = points[points.length - 1];
  return path + ' L' + end.x + ' ' + end.y;
}

// Keep turns and endpoints while thinning near-collinear samples in screen space.
export function simplify(points: Point[]) {
  const result: Point[] = [];
  for (const p of points) {
    const b = result.at(-1),
      a = result.at(-2);
    if (b && a) {
      const dx = p.x - a.x,
        dy = p.y - a.y;
      const cross = Math.abs((b.x - a.x) * dy - (b.y - a.y) * dx);
      const distance = Math.hypot(dx, dy);
      if (
        distance > 0 &&
        distance < 18 &&
        cross < 0.65 * distance &&
        (b.x - a.x) * (p.x - b.x) + (b.y - a.y) * (p.y - b.y) >= 0
      )
        result.pop();
    }
    result.push(p);
  }
  return result;
}

export type MarkKind = 'pen' | 'arrow' | 'ring' | 'box';

// Shapes are stored as endpoints so resizing keeps the geometry editable.
export function markPath(points: Point[], kind: MarkKind = 'pen') {
  if (kind === 'pen' || points.length < 2) return strokePath(points);
  const a = points[0],
    b = points.at(-1)!;
  const dx = b.x - a.x,
    dy = b.y - a.y;
  if (kind === 'box') return 'M' + a.x + ' ' + a.y + ' H' + b.x + ' V' + b.y + ' H' + a.x + ' Z';
  if (kind === 'ring') {
    const rx = Math.abs(dx) / 2,
      ry = Math.abs(dy) / 2;
    const arc = ' a' + rx + ' ' + ry + ' 0 1 0 ';
    return 'M' + a.x + ' ' + (a.y + dy / 2) + arc + dx + ' 0' + arc + -dx + ' 0';
  }
  const len = Math.hypot(dx, dy);
  const k = Math.min(0.35, Math.max(9, Math.min(22, len * 0.17)) / Math.max(1, len));
  const x = b.x - k * dx,
    y = b.y - k * dy;
  return (
    'M' +
    a.x +
    ' ' +
    a.y +
    ' L' +
    b.x +
    ' ' +
    b.y +
    ' M' +
    (x - dy * k * 0.5) +
    ' ' +
    (y + dx * k * 0.5) +
    ' L' +
    b.x +
    ' ' +
    b.y +
    ' L' +
    (x + dy * k * 0.5) +
    ' ' +
    (y - dx * k * 0.5)
  );
}

// Only snap deliberate strokes after a pause. Coordinates are screen pixels.
export function heldShape(points:Point[]): {kind:'box'|'ring'|'arrow';points:Point[]}|undefined {
  if(points.length<5)return;
  const origin=points[0];
  const dist=(p:Point)=>Math.hypot(p.x-origin.x,p.y-origin.y);
  const tip=points.reduce((a,b)=>dist(b)>dist(a)?b:a);
  const length=dist(tip);
  const pivot=points.indexOf(tip);
  if(length>42 && pivot>=2 && pivot<points.length-2 && dist(points.at(-1)!)>length*.5){
    const dx=(tip.x-origin.x)/length,dy=(tip.y-origin.y)/length;
    const cross=(p:Point)=>(p.y-origin.y)*dx-(p.x-origin.x)*dy;
    const tail=points.slice(pivot+1);
    const deviations=tail.map(cross);
    if(points.slice(0,pivot).every(p=>Math.abs(cross(p))<Math.max(4,length*.07))
      && tail.every(p=>Math.hypot(p.x-tip.x,p.y-tip.y)<length*.48)
      && Math.min(...deviations)<-4 && Math.max(...deviations)>4)
      return {kind:'arrow',points:[origin,tip]};
  }
  if(points.length<12)return;
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
  const x=Math.min(...xs),y=Math.min(...ys),right=Math.max(...xs),bottom=Math.max(...ys);
  const w=right-x,h=bottom-y;
  const last=points[points.length-1];
  if(Math.min(w,h)<22 || Math.hypot(points[0].x-last.x,points[0].y-last.y)>Math.min(w,h)*.28)return;
  let square=0,ring=0;
  const sectors=new Set<number>();
  for(const p of points){
    const dx=(p.x-x)*2/w-1,dy=(p.y-y)*2/h-1;
    square+=1-Math.max(Math.abs(dx),Math.abs(dy));
    ring+=Math.abs(1-Math.hypot(dx,dy));
    sectors.add(Math.round(Math.atan2(dy,dx)*4/Math.PI));
  }
  if(sectors.size<7 || Math.min(square,ring)>points.length*.14)return;
  return {kind:square<ring?'box':'ring',points:[{x,y},{x:right,y:bottom}]};
}
