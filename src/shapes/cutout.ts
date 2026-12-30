/* ================= BACKGROUND REMOVAL: cutoff.millot.app answers the subject's matte ================= */
import {context2d, newCanvas} from '../lib/canvas.ts';
import type {Picture} from './trace.ts';

const MAX_PIXELS = 2_000_000; // the model sees 320 px, so a bigger upload gains nothing

// The service only answers the pages of millot.app, so on this computer vite.config.ts relays to it
const CUTOFF = import.meta.env.DEV ? '/cutoff/' : 'https://cutoff.millot.app/';
export const LOGIN = import.meta.env.DEV ? '/_gate/login' : `${CUTOFF}_gate/login?to=${encodeURIComponent(location.origin+'/')}`;
export class SignedOut extends Error {}

export async function cutOut(img: Picture): Promise<HTMLCanvasElement> {
  const s = Math.min(1, Math.sqrt(MAX_PIXELS/(img.width*img.height)));
  const w = Math.max(1,Math.round(img.width*s)), h = Math.max(1,Math.round(img.height*s));
  const read = (source: CanvasImageSource)=>{
    const ctx = context2d(newCanvas(w, h), {willReadFrequently:true});
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source,0,0,w,h);
    return ctx;
  };
  const ctx = read(img), body = await new Promise<Blob | null>(done=>ctx.canvas.toBlob(done,'image/jpeg',0.92));
  let res: Response;
  try{ res = await fetch(CUTOFF, {method:'POST', body, credentials:'include'}); }
  catch{ throw new Error('The background service does not answer.'); }
  if(res.status===401) throw new SignedOut('Sign in to remove the background');
  if(!res.ok) throw new Error(res.status===503 ? 'The background service is busy: try again in a moment.' : `The background service answered HTTP ${res.status}.`);
  const matte = read(await createImageBitmap(await res.blob())).getImageData(0,0,w,h).data, picture = ctx.getImageData(0,0,w,h);
  let kept = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
  for(let i=0;i<w*h;i++){
    const m = matte[i*4];
    picture.data[i*4+3] = picture.data[i*4+3]*m/255;
    if(m<128) continue;
    kept++;
    const x = i%w, y = Math.floor(i/w);
    x0 = Math.min(x0,x); x1 = Math.max(x1,x); y0 = Math.min(y0,y); y1 = Math.max(y1,y);
  }
  if(kept<0.01*w*h) throw new Error('No subject found in this picture.');
  // Crop to the subject, so detail settings mean the same however small it was in the photo.
  // A clear margin marks a real edge; none is left where the photo itself cuts the subject.
  const pad = Math.ceil(0.03*Math.max(x1-x0,y1-y0))+2;
  if(x0>2) x0 -= pad;
  if(y0>2) y0 -= pad;
  if(x1<w-3) x1 += pad;
  if(y1<h-3) y1 += pad;
  const out = newCanvas(x1-x0+1, y1-y0+1);
  context2d(out).putImageData(picture,-x0,-y0);
  return out;
}
