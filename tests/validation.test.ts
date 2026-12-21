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
