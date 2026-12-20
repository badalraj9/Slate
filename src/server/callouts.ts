import { randomUUID } from 'node:crypto';
import { imageArea } from '../shared/marks';
import { size } from '../shared/spatial';
import type { BoardNode, BoardState } from '../shared/types';

type Rect = { x:number; y:number; width:number; height:number };
const colors = ['#a9e4ce', '#ffdf99', '#c7bdff', '#ffb9a8'];
const overlaps = (a:Rect,b:Rect) => a.x < b.x+b.width+20 && a.x+a.width+20 > b.x &&
  a.y < b.y+b.height+20 && a.y+a.height+20 > b.y;

// Resolve the reference and position the whole proposal under the same board lock.
export function callouts(board: BoardState, target: string | undefined,
  marks: {x:number; y:number; text:string}[]) {
  const {nodes, assets} = board.graph;
  const images = nodes.filter(n => n.assetSlot);
  const focused = images.filter(n => board.focus?.includes(n.id));
  const candidates = target ? nodes.filter(n => n.id === target) :
    focused.length ? focused : images;
  if (candidates.length !== 1) throw Error('Specify one target ID or focus a single image');
  const ref = candidates[0];
  const area = ref.assetSlot ? imageArea(ref,assets[ref.assetSlot]) : {...ref.position,...size(ref)};
  const occupied = nodes.filter(n=>n.type !== 'frame').map(n=>({...n.position,...size(n)}));
  const result: BoardNode[] = [];
  for (const [i, mark] of marks.entries()) {
    const x = area.x + area.width * mark.x / 100;
    const y = area.y + area.height * mark.y / 100;
    const label = String(i+1);
    const common = {color:colors[i%colors.length],status:'todo' as const,locked:false,
      humanNotes:'',agentNotes:[],fileAnchors:[]};
    const width = 302, height = 104 + Math.ceil(mark.text.length / 21)*26;
    const side = mark.x < 50 ? ref.position.x-width-48 : ref.position.x+size(ref).width+48;
    const note = {x:side,y:y-height/2,width,height};
    // Search above and below the desired position, skipping existing notes.
    let step = 0;
    while (occupied.some(other => overlaps(note,other))) {
      if (++step > 120) throw Error('No free space beside target');
      note.y = y-height/2 + (step%2 ? 1 : -1)*Math.ceil(step/2)*48;
    }
    occupied.push(note);
    result.push(
      {...common,id:randomUUID(),title:label,type:'ellipse',width:50,height:50,position:{x:x-25,y:y-25}},
      {...common,id:randomUUID(),title:label+'  '+mark.text,type:'rectangle',width,height,position:{x:side,y:note.y}},
    );
  }
  return {upsertNodes:result};
}
