// The same names drive rendering, search, conversion and the agent command vocabulary.
export const shapes = [
  'box','circle','triangle','diamond','hexagon','star','capsule','input','document',
  'database','server','cloud','queue','storage','callout','bracket','browser','phone','button','field','image',
] as const;
export type Shape = typeof shapes[number];
export const families = [
  ['Basic',0,6],['Flow',6,9],['Architecture',9,14],['Planning',14,16],['Wireframe',16,21],
] as const;
export const names:Record<Shape,string> = {
  box:'Box',circle:'Circle',triangle:'Triangle',diamond:'Decision',hexagon:'Hexagon',star:'Star',
  capsule:'Start / End',input:'Input / Output',document:'Document',database:'Database',server:'Server',
  cloud:'Cloud',queue:'Queue',storage:'Storage',callout:'Callout',bracket:'Bracket',browser:'Browser',
  phone:'Phone',button:'Button',field:'Text field',image:'Image placeholder',
};
export function dimensions(shape:Shape) {
  const [width,height] = shape==='phone' ? [155,285] : shape==='browser' ? [330,212] :
    ['circle','star'].includes(shape) ? [156,156] : ['button','field','capsule'].includes(shape) ? [204,70] :
    ['triangle','diamond','hexagon'].includes(shape) ? [200,162] : [210,124];
  return {width,height};
}
export const appearance = (shape:Shape) => ({
  type:shape==='circle'?'ellipse' as const:'rectangle' as const, shape,
});
export const routes = ['curve','straight','elbow','auto'] as const;
