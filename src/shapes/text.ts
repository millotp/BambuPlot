/* ================= TEXT ================= */
import {context2d, newCanvas} from '../lib/canvas.ts';
import {fillPicture, MAX_PX, PX_PER_MM, type Fill} from './fills.ts';
import {layoutText, type Handwriting} from './font.ts';
import {clamp, type Drawing} from '../lib/geometry.ts';
import {makeItem, type Item} from '../plot/items.ts';

const TEXT_MM = 25; // height of new text

export interface TextFont { family: string; bold: boolean; italic: boolean }
const cssFont = ({family, bold, italic}: TextFont, px: number) => `${italic?'italic':'normal'} ${bold?'700':'400'} ${px}px ${family}`;

// Renders text at a resolution proportional to its height on the sheet, then fills it
function fillText(lines: string[], font: TextFont, fill: Fill, heightMm: number): Drawing {
  const measure = context2d(newCanvas(1, 1));
  const layout = (px: number)=>{
    measure.font = cssFont(font, px);
    const width = Math.max(...lines.map(l=>measure.measureText(l||' ').width)), lineHeight = px*1.3, padding = px*0.22;
    return {px, lineHeight, padding, w:Math.max(10,Math.ceil(width+padding*2)), h:Math.max(10,Math.ceil(lineHeight*lines.length+padding*1.4))};
  };
  let block = layout(Math.max(8, Math.round(200*clamp(heightMm*PX_PER_MM, 24, MAX_PX)/layout(200).h)));
  if(block.w>MAX_PX) block = layout(Math.max(8, Math.floor(block.px*MAX_PX/block.w)));
  const {px, lineHeight, padding, w, h} = block;
  return fillPicture(ctx=>{
    ctx.fillStyle = '#000';
    ctx.font = cssFont(font, px);
    lines.forEach((line,i)=>ctx.fillText(line, padding, padding+(i+1)*lineHeight*0.78));
  }, w, h, fill);
}
function makeTextItem(kind: string, text: string, drawing: Drawing, redraw: Item['redraw'] = null): Item {
  return makeItem(`${kind}: ${text.split('\n')[0].slice(0,18)}`, drawing, TEXT_MM*drawing.unitW/drawing.unitH, TEXT_MM, {redraw});
}
export async function buildFilledText(text: string, font: TextFont, fill: Fill): Promise<Item> {
  try{ await document.fonts.load(cssFont(font, 200), text); }catch{ /* drawn with a fallback font */ }
  const redraw = (_: number, h: number)=>fillText(text.split('\n'), font, fill, h);
  const drawing = redraw(0, TEXT_MM);
  if(!drawing.paths.length) throw new Error('Nothing to draw: try another text.');
  return makeTextItem('Text', text, drawing, redraw);
}
export function buildStrokeText(text: string, spacing: number, lineHeight: number): Item {
  const drawing = layoutText(text, spacing, lineHeight);
  if(!drawing.paths.length) throw new Error('The single-line font has none of these characters.');
  return makeTextItem('Text', text, {...drawing, letters:new Set(drawing.paths)});
}
export function buildHandwrittenText(text: string, spacing: number, lineHeight: number, glyphs: Handwriting, randomness: number): Item {
  const drawing = layoutText(text, spacing, lineHeight, {glyphs, randomness});
  if(!drawing.paths.length) throw new Error('None of these letters are drawn yet: draw them in Handwriting.');
  return makeTextItem('Handwriting', text, drawing);
}
