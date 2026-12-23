import type {Shape} from '../../shared/shapes';

// A common viewBox keeps the picker glyph and the canvas silhouette identical.
export const contours:Record<Shape,[string,string?]> = {
  box:['M13 3H87Q97 3 97 13V87Q97 97 87 97H13Q3 97 3 87V13Q3 3 13 3Z'],
  circle:['M50 3A47 47 0 1 0 50 97A47 47 0 1 0 50 3Z'],
  triangle:['M50 3L98 96H2Z'],
  diamond:['M46 6Q50 2 54 6L94 46Q98 50 94 54L54 94Q50 98 46 94L6 54Q2 50 6 46Z'],
  hexagon:['M23 4H77L98 50L77 96H23L2 50Z'],
  star:['M50 3L64 33L97 38L73 61L79 95L50 79L21 95L27 61L3 38L36 33Z'],
  capsule:['M25 4H75A23 46 0 0 1 75 96H25A23 46 0 0 1 25 4Z'],
  input:['M20 4H98L80 96H2Z'],
  document:['M4 3H96V85C64 62 36 114 4 89Z'],
  database:['M5 18A45 15 0 0 1 95 18V82A45 15 0 0 1 5 82Z','M5 18A45 15 0 0 0 95 18M5 75A45 15 0 0 0 95 75'],
  server:['M4 4H96V96H4Z','M4 26H96M4 74H96M12 15H19M12 85H19M80 15H88M80 85H88'],
  cloud:['M22 88C-4 88 -5 46 15 42C10 20 32 14 39 23C54 -7 85 11 83 39C105 41 104 88 80 88Z'],
  queue:['M5 15H95V85H5Z','M15 15V85M23 15V85M77 15V85M85 15V85'],
  storage:['M3 24L14 5H86L97 24V92H3Z','M3 24H97M41 35H59'],
  callout:['M3 4H97V78H35L16 97L19 78H3Z'],
  bracket:['M23 4H4V96H23M77 4H96V96H77'],
  browser:['M9 3H91Q98 3 98 10V97H2V10Q2 3 9 3Z','M2 20H98M9 12H10M15 12H16M21 12H22'],
  phone:['M16 2H84Q97 2 97 10V90Q97 98 84 98H16Q3 98 3 90V10Q3 2 16 2Z','M40 7H60M37 93H63'],
  button:['M12 5H88Q98 5 98 22V78Q98 95 88 95H12Q2 95 2 78V22Q2 5 12 5Z'],
  field:['M3 6H97V94H3Z','M11 27V73'],
  image:['M3 4H97V96H3Z','M3 88L26 68L44 82L67 59L97 86M70 23A6 6 0 1 0 82 23A6 6 0 1 0 70 23'],
};
export function ShapeArt({shape,icon=false}:{shape:Shape;icon?:boolean}) {
  const [path,details]=contours[shape];
  return <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio={icon?'xMidYMid meet':'none'}
    className={icon?'shape-icon':'shape-face'} strokeLinejoin="round" strokeLinecap="round"
    stroke="currentColor" strokeWidth={icon?5:1.6}>
    <path d={path} vectorEffect={icon?undefined:'non-scaling-stroke'} fill={icon||shape==='bracket'?'none':'var(--face)'}/>
    {details && <path d={details} fill="none" vectorEffect={icon?undefined:'non-scaling-stroke'} opacity=".72"/>}
  </svg>;
}
