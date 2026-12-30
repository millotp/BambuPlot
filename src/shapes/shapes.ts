/* ================= SHAPES ================= */
import {fillPicture, rasterSize, type Fill} from './fills.ts';
import type {Drawing, Path} from '../lib/geometry.ts';
import {makeItem, type Item} from '../plot/items.ts';
import {tracePath} from './svg.ts';

const SHAPE_UNITS = 150, SHAPE_MM = 50; // the shapes are drawn on a 150 x 150 grid; new ones are this large
function regularPolyPoints(cx: number, cy: number, r: number, n: number): Path {
  const pts: Path=[];
  for(let i=0;i<=n;i++){
    const a = i*(2*Math.PI/n);
    pts.push({x:cx+r*Math.cos(a), y:cy+r*Math.sin(a)});
  }
  return pts;
}
function starPoints(cx: number, cy: number, rOuter: number, rInner: number, n: number): Path {
  const pts: Path=[];
  for(let i=0;i<=n*2;i++){
    const r = i%2===0? rOuter: rInner;
    const a = -Math.PI/2 + i*(Math.PI/n);
    pts.push({x:cx+r*Math.cos(a), y:cy+r*Math.sin(a)});
  }
  return pts;
}
export const SHAPES = {
  rect:    {label:'Square',   path:[{x:5,y:5},{x:145,y:5},{x:145,y:145},{x:5,y:145},{x:5,y:5}], icon:'<rect x="4" y="4" width="18" height="18"/>'},
  circle:  {label:'Circle',   path:regularPolyPoints(75,75,68,64), icon:'<circle cx="13" cy="13" r="9"/>'},
  triangle:{label:'Triangle', path:[{x:75,y:6},{x:144,y:144},{x:6,y:144},{x:75,y:6}], icon:'<polygon points="13,4 22,22 4,22"/>'},
  star:    {label:'Star',     path:starPoints(75,75,68,28,5), icon:'<polygon points="13,3 16,10 23,10 17,15 19,22 13,18 7,22 9,15 3,10 10,10"/>'},
  line:    {label:'Line',     path:[{x:5,y:75},{x:145,y:75}], icon:'<line x1="3" y1="13" x2="23" y2="13"/>'},
};
export type ShapeName = keyof typeof SHAPES;

export function buildShapeItem(name: ShapeName, fill: Fill | null): Item {
  const {label, path} = SHAPES[name];
  const redraw = fill && ((width: number, height: number)=>fillShape(path, fill, Math.max(width, height)));
  const drawing = redraw ? redraw(SHAPE_MM, SHAPE_MM) : {paths:[path], unitW:SHAPE_UNITS, unitH:SHAPE_UNITS};
  return makeItem('Shape: '+label, drawing, SHAPE_MM, SHAPE_MM, {redraw});
}
function fillShape(path: Path, fill: Fill, sizeMm: number): Drawing {
  const {w} = rasterSize(1, sizeMm);
  return fillPicture(ctx=>{
    ctx.fillStyle = '#000';
    ctx.beginPath(); tracePath(ctx, path, w/SHAPE_UNITS); ctx.closePath(); ctx.fill();
  }, w, w, fill);
}
