import { expect, it } from 'vitest';
import { layoutPlan } from '../src/server/layoutPlan';
import type { BoardNode,BoardState } from '../src/shared/types';

function board():BoardState {
  const card = (id:string,x:number,y:number):BoardNode=>({
    id,title:id,type:'rectangle',width:200,height:100,position:{x,y},status:'todo',locked:true,
    humanNotes:'',agentNotes:[],fileAnchors:[],
  });
  return {schemaVersion:1,boardId:'t',name:'t',mode:'review',revision:1,changes:[],updatedAt:'',
    focus:['anchor'],graph:{nodes:[card('anchor',0,0),card('east',350,0),card('south',0,300)],edges:[],assets:{}}};
}

it('clears occupied space in both directions and resolves focus at execution',()=>{
  const state = board();
  const right = layoutPlan('layout\nbox a:Start',state);
  expect(right.items[0].x).toBeGreaterThan(550);
  const below = layoutPlan('layout below\nbox a:Start',state);
  expect(below.items[0].y).toBeGreaterThan(400);
  expect(below.items[0].id).not.toBe(right.items[0].id);
});
it('supports explicit cyclic paths and nested mixed shapes',()=>{
  const {items,links}=layoutPlan('layout\nrow\ncol\ntext a:Start\nellipse b:Review\nend\nsticky c:Notes\nend\npath a b c a',board());
  expect(items[2].x).toBeGreaterThan(items[0].x+items[0].width);
  expect(items[1].y).toBeGreaterThan(items[0].y+items[0].height);
  expect(links.at(-1)?.target).toBe(items[0].id);
});
it.each(['graph a:A|b:B\npath a b a','box a:A|a:B','link missing a','row\nbox a:A',
  'end','box a:A\nlink @missing a','col\nend','box a:A\nlink @east @south',
  'box '+Array.from({length:201},(_,i)=>i+':A').join('|')])('rejects invalid layouts',detail=>{
  expect(()=>layoutPlan('layout\n'+detail,board())).toThrow();
});
