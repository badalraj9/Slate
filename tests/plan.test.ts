import { expect, it } from 'vitest';
import { parsePlan } from '../src/server/plan';

it('preserves free text and references in a compact plan', () => {
  const result = parsePlan('box a 10 20 Sign  in\r\nbox b 300 20 Home\nlink a b Logged in');
  expect(result.items?.[0]).toMatchObject({title:'Sign  in',type:'rectangle',x:10,y:20});
  expect(result.links).toEqual([{source:'a',target:'b',label:'Logged in'}]);
});
it('creates linked rows with unique IDs', () => {
  const result = parsePlan('flow 20 10 A|B|C|D|E|F|G');
  expect(result.items?.[6]).toMatchObject({x:20,y:190,title:'G'});
  expect(result.links?.[5]).toEqual({source:result.items?.[5].id,target:result.items?.[6].id,label:'Next'});
});
it.each(['mark 101 10 bad','box a 1 2 A\nbox a 2 3 B','flow 1 2 A||B','mark 0 0 A\nflow 0 0 A|B',
  'link a b','flow 0 0 A','box a NaN 10 X','unexpected 0 0 X'])('rejects invalid command %s', input=>{
  expect(()=>parsePlan(input)).toThrow();
});

it('wraps grid rows without adding links', () => {
  const result = parsePlan('grid 10 20 2 One|Two|Three');
  expect(result.items?.map(n=>[n.x,n.y])).toEqual([[10,20],[290,20],[10,200]]);
  expect(result.links).toEqual([]);
});
it('centers paths around a decision and preserves labels', () => {
  const {items,links} = parsePlan('branch 0 900 Paid?|Yes>Ship|No>Retry');
  expect(items?.map(n=>n.y)).toEqual([900,810,990]);
  expect(links?.map(e=>[e.source,e.target,e.label])).toEqual([
    [items?.[0].id,items?.[1].id,'Yes'],[items?.[0].id,items?.[2].id,'No']]);
});
it.each(['grid 0 0 0 A|B','grid 0 0 1.5 A|B','branch 0 0 Paid?|Yes>Ship',
  'branch 0 0 Paid?|Yes>Ship|No>','branch 0 0 Paid?|Yes>Ship|Retry'])('rejects %s',input=>{
  expect(()=>parsePlan(input)).toThrow();
});
