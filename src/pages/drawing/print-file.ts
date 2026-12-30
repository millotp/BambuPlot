/* ================= SAVING THE FILE AND SENDING IT TO BAMBU STUDIO ================= */
import {context2d, newCanvas} from '../../lib/canvas.ts';
import {drawing} from '../../plot/drawing.ts';
import type {Plot} from '../../plot/gcode.ts';
import {buildGcode3mf} from '../../plot/gcode3mf.ts';
import {SHEET} from '../../lib/geometry.ts';
import {paintInk, paintSheet} from './paint.ts';
import {PENS, type PenName} from '../../plot/pens.ts';

export function fileName(): string {
  const labels = [...new Set(drawing.get().items.filter(i=>i.visible).map(i=>i.label.replace(/^[^:]+:\s*/,'')))];
  return 'bambuplot_'+(labels.join('-').slice(0,60).replace(/[\\/:*?"<>|\s]+/g,'_').replace(/^_+|_+$/g,'') || 'plot');
}
export async function studioFile(plot: Plot): Promise<Blob> {
  const picture = plot.plan.length>1 ? penListPicture(plot.plan.map(p=>p.pen)) : plotPicture(plot);
  const zip = await buildGcode3mf(plot, await toPng(picture), await toPng(shrunk(picture, 128)));
  return zip.generateAsync({type:'blob', compression:'DEFLATE'});
}
// Like MakerWorld: a bambustudio:// link tells Studio which address to download the file from.
export async function openInStudio(plot: Plot): Promise<void> {
  const url = `${location.origin}/studio/${fileName().replace(/[^\w.-]/g,'_')}.gcode.3mf`, body = await studioFile(plot);
  let res: Response;
  try{ res = await fetch(url, {method:'POST', body}); }
  catch(cause){ throw new Error('The local server does not answer: is it still running?', {cause}); }
  if(!res.ok) throw new Error((await res.text()).trim());
  location.href = 'bambustudio://open?file='+encodeURIComponent(url);
}

const toPng = (c: HTMLCanvasElement) => new Promise<Blob>((done,fail)=>
  c.toBlob(blob=>blob ? done(blob) : fail(new Error('The browser could not make the picture.')), 'image/png'));
function shrunk(picture: HTMLCanvasElement, size: number): HTMLCanvasElement {
  const c = newCanvas(size, size);
  context2d(c).drawImage(picture, 0, 0, size, size);
  return c;
}
function plotPicture(plot: Plot): HTMLCanvasElement {
  const c = newCanvas(512, 512), g = context2d(c), scale = 512/(SHEET.x1-SHEET.x0), h = (SHEET.y1-SHEET.y0)*scale;
  g.setTransform(scale, 0, 0, scale, -SHEET.x0*scale, (512-h)/2-SHEET.y0*scale);
  paintSheet(g, 1/scale);
  paintInk(g, plot.moves);
  return c;
}
// The printer's screen shows this picture while it waits for a pen change, next to the number of the pen as the layer.
function penListPicture(names: PenName[]): HTMLCanvasElement {
  const c = newCanvas(512, 512), g = context2d(c), rows = names.map((n,k)=>`${k+1} ${n}`), font = (s: number)=>{ g.font = `bold ${s}px sans-serif`; };
  g.fillStyle = '#fff'; g.fillRect(0,0,512,512);
  font(100);
  const size = Math.min(90, 512/names.length/1.3, 100*480/(130+Math.max(...rows.map(r=>g.measureText(r).width))));
  font(size); g.textBaseline = 'middle';
  rows.forEach((r,k)=>{
    const y = 256+(k-(rows.length-1)/2)*size*1.3;
    g.fillStyle = PENS[names[k]]; g.fillRect(16,y-size/2,size,size);
    g.strokeStyle = '#000'; g.lineWidth = 2; g.strokeRect(16,y-size/2,size,size);
    g.fillStyle = '#000'; g.fillText(r,16+size*1.3,y);
  });
  return c;
}
