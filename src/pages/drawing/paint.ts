/* ================= PAINTING THE SHEET =================
   These draw on a canvas whose units are mm on the bed. px is the size of one screen pixel in mm. */
import {toCanvas} from '../../plot/gcode.ts';
import type {Move} from '../../plot/gcode-parse.ts';
import {makeItemTransformer, SHEET, transformPoint, type Path, type Placement, type Point} from '../../lib/geometry.ts';
import type {Item} from '../../plot/items.ts';
import {MAGNET_ZONES, ZONE_R, type Zone} from '../../plot/magnets.ts';
import {PEN_TIP_MM, PENS} from '../../plot/pens.ts';
import {tracePath} from '../../shapes/svg.ts';

type Context = CanvasRenderingContext2D;
const {x0, y0, x1, y1} = SHEET;

export function paintSheet(ctx: Context, px: number): void {
  ctx.fillStyle = '#f3eee0';
  ctx.fillRect(x0, y0, x1-x0, y1-y0);
  ctx.lineWidth = px;
  const line = (mm: number, ...[ax,ay,bx,by]: [number, number, number, number])=>{
    ctx.strokeStyle = mm%50===0 ? 'rgba(0,0,0,0.18)' : 'rgba(0,0,0,0.07)';
    ctx.beginPath(); ctx.moveTo(ax,ay); ctx.lineTo(bx,by); ctx.stroke();
  };
  for(let mm=0;mm<=x1-x0;mm+=10) line(mm, x0+mm, y0, x0+mm, y1);
  for(let mm=0;mm<=y1-y0;mm+=10) line(mm, x0, y0+mm, x1, y0+mm);
}
// Where the pen must not go, stronger where it does. A cross marks the magnets themselves.
export function paintMagnets(ctx: Context, px: number, hit: Zone[]): void {
  ctx.save();
  ctx.beginPath(); ctx.rect(x0, y0, x1-x0, y1-y0); ctx.clip();
  ctx.strokeStyle = '#c4262e'; ctx.lineWidth = px;
  for(const zone of MAGNET_ZONES){
    const {x, y, part} = zone, d = ZONE_R*Math.SQRT1_2;
    ctx.fillStyle = hit.includes(zone) ? 'rgba(196,38,46,0.55)' : 'rgba(196,38,46,0.15)';
    ctx.beginPath(); ctx.arc(x, y, ZONE_R, 0, Math.PI*2); ctx.fill();
    if(part==='pen'){ ctx.moveTo(x-d,y-d); ctx.lineTo(x+d,y+d); ctx.moveTo(x+d,y-d); ctx.lineTo(x-d,y+d); }
    ctx.stroke();
  }
  ctx.restore();
}
// Distances from the paper's back left corner, outside its edges
export function paintRulers(ctx: Context, px: number, color: string): void {
  ctx.fillStyle = color;
  ctx.font = `${10*px}px sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
  for(let mm=0;mm<=x1-x0;mm+=20) ctx.fillText(String(mm), x0+mm, y0-5*px);
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for(let mm=0;mm<=y1-y0;mm+=20) ctx.fillText(String(mm), x0-5*px, y0+mm);
}

function usePen(ctx: Context, color: string): void {
  ctx.strokeStyle = color; ctx.lineWidth = PEN_TIP_MM; ctx.lineJoin = ctx.lineCap = 'round';
}
export function paintItems(ctx: Context, items: Item[]): void {
  for(const item of items){
    if(!item.visible) continue;
    usePen(ctx, PENS[item.pen]);
    const toSheet = makeItemTransformer(item);
    for(const path of item.paths){ ctx.beginPath(); tracePath(ctx, path.map(toSheet)); ctx.stroke(); }
  }
}
export function paintSketch(ctx: Context, line: Path, color: string): void {
  usePen(ctx, color);
  ctx.beginPath(); tracePath(ctx, line); ctx.stroke();
}
// The lines of the file itself, with the gaps the pen crosses without lifting
export function paintInk(ctx: Context, moves: Move[]): void {
  let pen: Move['pen'], down = false; // down: the line goes on
  ctx.beginPath();
  for(const move of moves){
    if(move.type!=='line' || !move.pen){ down = false; continue; }
    if(move.pen!==pen){ ctx.stroke(); ctx.beginPath(); usePen(ctx, PENS[move.pen]); pen = move.pen; down = false; }
    if(!down){ const from = toCanvas(move.from, pen); ctx.moveTo(from.x, from.y); }
    const to = toCanvas(move.to, pen);
    ctx.lineTo(to.x, to.y);
    down = true;
  }
  ctx.stroke();
}
export function paintTravel(ctx: Context, moves: Move[], px: number): void {
  ctx.strokeStyle = 'rgba(140,130,110,0.55)'; ctx.lineWidth = px;
  ctx.setLineDash([4*px,3*px]);
  ctx.beginPath();
  for(const {type, pen='Black 46', from, to} of moves) if(type==='rapid') tracePath(ctx, [toCanvas(from, pen), toCanvas(to, pen)]);
  ctx.stroke();
  ctx.setLineDash([]);
}
// The pen, hollow while it is up
export function paintPen(ctx: Context, {type, pen='Black 46'}: Move, at: Point, px: number): void {
  const down = type==='line', {x, y} = toCanvas(at, pen);
  ctx.beginPath(); ctx.arc(x, y, (down?4:5.5)*px, 0, Math.PI*2);
  ctx.fillStyle = down ? '#1d2530' : '#fff'; ctx.fill();
  if(!down){ ctx.strokeStyle = '#1d2530'; ctx.lineWidth = 1.5*px; ctx.stroke(); }
}

/* ---- the frame round the selected item ---- */
export const cornersOf = (item: Placement): Path => {
  const {width:w, height:h} = item;
  return [{x:0,y:0},{x:w,y:0},{x:w,y:h},{x:0,y:h}].map(p=>transformPoint(item, p));
};
const ROTATE_HANDLE = 18; // px above an item: fits in the rulers' band, so it can be grabbed on an item at the paper's edge
export const rotateHandle = (item: Placement, px: number): Point => transformPoint(item, {x:item.width/2, y:-ROTATE_HANDLE*px});
export function paintHandles(ctx: Context, item: Item, px: number, color: string): void {
  const corners = cornersOf(item), handle = rotateHandle(item, px), side = 8*px;
  ctx.strokeStyle = ctx.fillStyle = color; ctx.lineWidth = px;
  ctx.setLineDash([4*px,3*px]);
  ctx.beginPath(); tracePath(ctx, corners); ctx.closePath(); ctx.stroke();
  ctx.setLineDash([]);
  for(const c of corners) ctx.fillRect(c.x-side/2, c.y-side/2, side, side);
  const top = transformPoint(item, {x:item.width/2, y:0});
  ctx.beginPath(); tracePath(ctx, [top, handle]); ctx.stroke();
  ctx.beginPath(); ctx.arc(handle.x, handle.y, 6*px, 0, Math.PI*2);
  ctx.fillStyle = '#fff'; ctx.fill(); ctx.stroke();
}
