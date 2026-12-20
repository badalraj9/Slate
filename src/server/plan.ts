import { z } from 'zod';
import { randomUUID } from 'node:crypto';

const number = z.string().regex(/^-?\d+(?:\.\d+)?$/).transform(Number).pipe(z.number().finite());
const percent = number.pipe(z.number().min(0).max(100));
const shape = z.enum(['box','sticky','text','frame','ellipse']);
const id = z.string().min(1).max(128);

// Text consumes the rest of its line. No quoting, evaluation or variable expansion.
export function parsePlan(source: string) {
  const items = [], links = [], marks = [];
  const ids = new Set<string>();
  const lines = source.trim().split(/\r?\n/);
  if (lines.length > 200) throw Error('Maximum 200 commands');
  for (const [i, line] of lines.entries()) {
    const [verb, ...args] = line.trim().split(/[ \t]+/);
    const fail = (hint: string) => Error('Line ' + (i+1) + ': ' + hint);
    const tail = (count:number) => line.trim().split(/[ \t]+/,count).reduce(
      (rest,word)=>rest.slice(word.length).trimStart(),line.trim());
    if (verb === 'branch') {
      const origin = z.tuple([number,number]).safeParse(args.slice(0,2));
      const [title,...paths] = tail(3).split('|').map(t=>t.trim());
      if (!origin.success || !title || paths.length < 2 || paths.length > 12)
        throw fail('branch x y Question|Yes>First outcome|No>Second outcome (2–12 paths)');
      const [x,y] = origin.data;
      const source = randomUUID();
      items.push({id:source,type:'rectangle' as const,title,x,y});
      for (const [index,path] of paths.entries()) {
        const split = path.indexOf('>');
        const label = path.slice(0,split).trim();
        const outcome = path.slice(split+1).trim();
        if (split < 1 || !label || !outcome) throw fail('Each path needs label>outcome');
        const target = randomUUID();
        items.push({id:target,type:'rectangle' as const,title:outcome,
          x:x+410,y:y+180*(index-(paths.length-1)/2)});
        links.push({source,target,label});
      }
    } else if (verb === 'flow' || verb === 'grid') {
      const origin = z.tuple([number,number]).safeParse(args.slice(0,2));
      const grid = verb === 'grid';
      const columns = grid ? Number(args[2]) : 6;
      const titles = tail(grid ? 4 : 3).split('|').map(t=>t.trim());
      if (!origin.success || !Number.isInteger(columns) || columns < 1 || columns > 20 ||
          titles.length < 2 || titles.length > 60 || titles.some(t=>!t))
        throw fail(grid ? 'grid x y columns A|B (1–20 columns, 2–60 titles)' : 'flow x y First step | Second step (2–60 titles)');
      const [x,y] = origin.data;
      let previous = '';
      for (const [index,title] of titles.entries()) {
        const key = randomUUID();
        items.push({id:key,type:'rectangle' as const,title,x:x+280*(index%columns),y:y+180*Math.floor(index/columns)});
        if (!grid && previous) links.push({source:previous,target:key,label:'Next'});
        previous = key;
      }
    } else if (verb === 'mark') {
      const p = z.tuple([percent,percent,z.string().min(1).max(180)]).safeParse([args[0],args[1],tail(3)]);
      if (!p.success) throw fail('mark x% y% text (numbers 0–100, 1–180 characters)');
      const [x,y,text] = p.data;
      marks.push({x,y,text});
    } else if (verb === 'link') {
      const p = z.tuple([id,id]).safeParse(args.slice(0,2));
      if (!p.success) throw fail('link source target label');
      links.push({source:p.data[0],target:p.data[1],label:tail(3)});
    } else {
      const p = z.tuple([shape,id,number,number,z.string().min(1)]).safeParse([verb,...args.slice(0,3),tail(4)]);
      if (!p.success) throw fail('box|sticky|text|frame|ellipse id x y title');
      const [kind,key,x,y,title] = p.data;
      if (ids.has(key)) throw fail('duplicate ID ' + key);
      ids.add(key);
      items.push({id:key,type:kind === 'box' ? 'rectangle' as const : kind,x,y,title});
    }
  }
  if (items.length + links.length > 200) throw Error('Maximum 200 generated objects');
  if (marks.length && (items.length || links.length)) throw Error('Use marks separately from shapes and links');
  if (marks.length > 12) throw Error('Maximum 12 marks');
  if (!marks.length && !items.length) throw Error('Include a shape or mark');
  return marks.length ? {marks} : {items,links};
}
