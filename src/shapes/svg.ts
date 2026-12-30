/* ================= DRAWING STYLES FOR SVG AND TRACED PICTURES ================= */
import {contourRings} from './contour.ts';
import {context2d, newCanvas} from '../lib/canvas.ts';
import {buildMask, fillPicture, PX_PER_MM, rasterSize, type Fill} from './fills.ts';
import {pathLen, SHEET, type Drawing, type Path} from '../lib/geometry.ts';
import {makeItem, type Item} from '../plot/items.ts';
import {isPaper, nearestPen, type PenName} from '../plot/pens.ts';
import type {Svg, SvgGroup} from './svg-parse.ts';

export interface SvgStyle {
  mode: 'outline' | 'contour' | 'shaded' | 'hatch';
  fill: Fill;
  shadeMm: number; // between the lines of the shaded and contour modes
}
const MIN_SHADE_MM = 0.3; // shaded mode drops only tiny boundary specks

// Draws the dark fills in black on white. A group is one compound path, so holes follow the SVG winding rule.
function fillCanvas(svg: Svg): HTMLCanvasElement {
  const c = newCanvas(Math.max(1,Math.ceil(svg.unitW)), Math.max(1,Math.ceil(svg.unitH))), ctx = context2d(c);
  ctx.fillStyle = '#fff'; ctx.fillRect(0,0,c.width,c.height);
  ctx.fillStyle = '#000';
  for(const g of svg.groups){
    if(!g.dark) continue;
    ctx.beginPath();
    for(const sub of g.polys) if(sub.closed){ tracePath(ctx, sub.poly); ctx.closePath(); }
    ctx.fill(g.evenOdd ? 'evenodd' : 'nonzero');
  }
  return c;
}
// The same with all outlines on top
function filledCanvas(svg: Svg): HTMLCanvasElement {
  const c = fillCanvas(svg), ctx = context2d(c);
  ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for(const line of svg.strokes){ ctx.beginPath(); tracePath(ctx, line); ctx.stroke(); }
  return c;
}
export function tracePath(ctx: CanvasRenderingContext2D, path: Path, scale = 1, dx = 0, dy = 0): void {
  path.forEach((p,i)=>i ? ctx.lineTo(dx+p.x*scale, dy+p.y*scale) : ctx.moveTo(dx+p.x*scale, dy+p.y*scale));
}
const scaled = (paths: Path[], sx: number, sy: number)=>paths.map(path=>path.map(p=>({x:p.x*sx, y:p.y*sy})));

export function fillImage(img: CanvasImageSource & {width: number; height: number}, fill: Fill, heightMm: number, threshold?: number, invert?: boolean): Drawing {
  const {w, h} = rasterSize(img.width/img.height, heightMm);
  return fillPicture(ctx=>ctx.drawImage(img,0,0,w,h), w, h, fill, threshold, invert);
}
// Light pencil shading of the dark areas, with the clean vector outlines on top
function shadedDrawing(svg: Svg, fill: Fill, shadeMm: number, heightMm: number): Drawing {
  const {paths, unitW, unitH} = fillImage(fillCanvas(svg), {...fill, density:Math.max(2, Math.round(PX_PER_MM*shadeMm))}, heightMm);
  const shading = paths.filter(p=>typeof fill.angle!=='number' || pathLen(p)>=MIN_SHADE_MM*PX_PER_MM);
  const outlines = scaled(svg.strokes, unitW/svg.unitW, unitH/svg.unitH), letters = new Set(outlines.filter((_,i)=>svg.letters.has(svg.strokes[i])));
  return {paths:[...shading, ...outlines], letters, unitW, unitH};
}
// Fills the dark areas with rings that follow their edge, like engraving
function contourDrawing(svg: Svg, shadeMm: number, heightMm: number): Drawing {
  const {w, h} = rasterSize(svg.unitW/svg.unitH, heightMm);
  const ctx = context2d(newCanvas(w, h));
  ctx.drawImage(fillCanvas(svg),0,0,w,h);
  const spacing = Math.max(1, Math.round(PX_PER_MM*shadeMm));
  const rings = contourRings(buildMask(ctx,w,h,128,false), w, h, spacing, spacing);
  return {paths:[...scaled(rings, svg.unitW/w, svg.unitH/h), ...svg.strokes], letters:svg.letters, unitW:svg.unitW, unitH:svg.unitH};
}
// Height in mm at which an SVG is added: its real size when the file states one, shrunk only if it does not fit on the sheet
function svgDefaultHeight(svg: Svg): number {
  return svg.mmH>0 ? Math.min(svg.mmH, SHEET.y1-SHEET.y0, (SHEET.x1-SHEET.x0)*svg.unitH/svg.unitW) : 60;
}
// null when the style leaves nothing to draw
function svgLayer(svg: Svg, {mode, fill, shadeMm}: SvgStyle, extra?: Partial<Item>): Item | null {
  const height = svgDefaultHeight(svg), width = height*svg.unitW/svg.unitH;
  const redraw = mode==='contour' ? (_: number, h: number)=>contourDrawing(svg, shadeMm, h)
    : mode==='shaded' ? (_: number, h: number)=>shadedDrawing(svg, fill, shadeMm, h)
    : mode==='hatch' ? (_: number, h: number)=>fillImage(filledCanvas(svg), fill, h)
    : null;
  const drawing = redraw ? redraw(width, height) : {paths:svg.strokes, letters:svg.letters, unitW:svg.unitW, unitH:svg.unitH};
  return drawing.paths.length ? makeItem('SVG: '+svg.name, drawing, width, height, {redraw, ...extra}) : null;
}
// The layers that draw an SVG: a single one, or one per pen
export function buildSvgLayers(svg: Svg, style: SvgStyle, byPen: boolean): Item[] {
  const layers = byPen ? splitSvgByPen(svg).map(part=>svgLayer(part.svg, style, {pen:part.pen, label:`${part.pen}: ${svg.name}`})) : [svgLayer(svg, style)];
  const drawn = layers.filter(layer=>layer!==null);
  if(!drawn.length) throw new Error('Nothing to draw in this style: try outlines.');
  return drawn;
}

// Splits an SVG into one per pen. All keep the full picture's frame, so they line up.
export function splitSvgByPen(svg: Svg): {pen: PenName; svg: Svg}[] {
  const byPen = new Map<PenName, SvgGroup[]>();
  for(const g of svg.groups){
    if(!g.lab || isPaper(g.lab)) continue;
    const pen = nearestPen(g.lab), own = {...g, dark:g.filled}; // the styles fill "dark" shapes: here, every filled one
    const list = byPen.get(pen); if(list) list.push(own); else byPen.set(pen, [own]);
  }
  return [...byPen].map(([pen,groups])=>{
    const own = new Set(groups.flatMap(g=>g.polys.map(sub=>sub.poly)));
    return {pen, svg:{...svg, groups, strokes:svg.strokes.filter(line=>own.has(line))}};
  }).filter(part=>part.svg.strokes.length);
}
