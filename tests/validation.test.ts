import {magnet} from '../src/shared/magnet';
import {fitLabel,symbolSize} from '../src/shared/fit';
import {boardNodeSchema} from '../src/shared/schema';
import {it,expect} from 'vitest';
import {validateBoard} from '../src/shared/validate';
import {routeGraph} from '../src/shared/routes';
import type {BoardState,BoardNode} from '../src/shared/types';

function graph():BoardState{
  const card=(id:string,x:number,y:number):BoardNode=>({
    id,title:id,type:'rectangle',position:{x,y},width:150,height:100,
    status:'todo',locked:false,fileAnchors:[],humanNotes:'',agentNotes:[]
  });
  return {boardId:'test',schemaVersion:1,name:'test',revision:3,mode:'review',updatedAt:'',changes:[],
    graph:{nodes:[card('a',0,0),card('b',600,0),card('c',300,0)],assets:{},
      edges:[{id:'e',source:'a',target:'b',label:'Next',locked:false}]}};
}
it('avoids a card in the shared renderer without mutating the graph',()=>{
  const b=graph(),before=structuredClone(b);
  expect(validateBoard(b,0,true)).toMatchObject({obstructed:1});
  expect(validateBoard(b,0)).toMatchObject({obstructed:0,isolated:1});
  expect(routeGraph(b.graph).get('e')?.svg).toBeTruthy();
  expect(b).toEqual(before);
  b.graph.edges[0].route='straight';
  expect(validateBoard(b,0)).toMatchObject({obstructed:1});
});
it('reports broken references, overlapping siblings and incomplete containment',()=>{
  const b=graph();
  b.graph.nodes.push({...b.graph.nodes[0],id:'f',type:'frame',width:125});
  b.graph.nodes.push({...b.graph.nodes[2],id:'d'});
  b.graph.edges.push({id:'bad',source:'d',target:'missing',locked:false,label:'Bad'});
  expect(validateBoard(b,0)).toMatchObject({broken:1,containment:1,overlaps:1,details:undefined});
});
it('reports intersecting straight lines',()=>{
  const b=graph();
  const [a,z,c]=b.graph.nodes;
  z.position.y=300;
  c.position={x:0,y:300};
  b.graph.nodes.push({...a,id:'d',position:{x:600,y:0}});
  b.graph.edges[0].route='straight';
  b.graph.edges.push({id:'f',source:'c',target:'d',label:'Other',route:'straight',locked:false});
  expect(validateBoard(b,0)).toMatchObject({crossings:1,isolated:0});
});

it('slides manual connector labels clear of intervening cards',()=>{
  const b=graph();
  b.graph.edges[0].route='straight';
  expect(validateBoard(b,0)).toMatchObject({estimatedLabelOverlaps:0,obstructed:1});
});

it('reserves space for card artwork and stabilizes after a single fit',()=>{
  const card=boardNodeSchema.parse({...graph().graph.nodes[0],symbol:'wallet',title:'Checkout\nConfirm items and pay'});
  expect(symbolSize(card)).toBeGreaterThan(0);
  expect(fitLabel(card)).toBe(true);
  expect(fitLabel(card)).toBe(false);
  expect(symbolSize({...card,shape:'diamond'})).toBe(0);
});

it('keeps font and annotation choices when sizing a card',()=>{
 const n=boardNodeSchema.parse({...graph().graph.nodes[0],face:'Editorial',annotation:'Review this step before proceeding to payment.'});
 expect(fitLabel(n)).toBe(true);
 expect(n.face).toBe('Editorial');
 expect(fitLabel(n)).toBe(false);
});

it('aligns centers and equal spacing within six screen pixels',()=>{
 const a={x:0,y:0,width:100,height:100};
 const b={...a,x:150};
 const snap=magnet({...a,x:304,y:23,height:50},[a,b],1);
 expect(snap.position).toEqual({x:300,y:25});
 expect(snap.guides.distance).toBe('50 px');
 expect(magnet({...a,x:304},[a,b],2).position.x).toBe(304);
 expect(magnet({...a,x:149},[a,{...a,x:300}],1).position.x).toBe(150);
});
it('keeps manual bends relative to both endpoints and returns to automatic routing',()=>{
 const board=graph(),edge=board.graph.edges[0];
 edge.bend={x:10,y:140};
 const first=routeGraph(board.graph).get(edge.id)!;
 expect(first.segments[0][1]).toEqual({x:385,y:190});
 for(const n of board.graph.nodes)n.position.x+=60;
 expect(routeGraph(board.graph).get(edge.id)!.segments[0][1].x).toBe(445);
 delete edge.bend;
 expect(validateBoard(board,0)).toMatchObject({obstructed:0});
});
