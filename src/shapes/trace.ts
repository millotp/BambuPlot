/* ================= TRACING PHOTOS ================= */
import {inkDistance} from './contour.ts';
import {context2d, newCanvas} from '../lib/canvas.ts';
import {clamp, dist, pathLen, simplifyPath, type Path, type Point} from '../lib/geometry.ts';
import {parseSVGText, svgPathToShapes, type Svg} from './svg-parse.ts';

export type Picture = HTMLImageElement | HTMLCanvasElement;
export interface TraceSettings { threshold: number; invert: boolean; simplify: number; contrast: number }
export interface PotraceOptions { turdsize: number; alphamax: number; opttolerance: number; optcurve: boolean }
const TRACE_MAX_DIM = 1200; // px — longest side fed to Potrace; bigger is slow for little gain on a pen

// Potrace is a singleton, so traces run one at a time. The last one is cached so
// the preview and "Convert" share it.
let queue: Promise<unknown> = Promise.resolve(), lastTrace: {img: Picture; key: string; promise: Promise<Svg>} | undefined;
export function traceImageToSvg(img: Picture, settings: TraceSettings): Promise<Svg> {
  const key = JSON.stringify(settings);
  if(lastTrace?.img===img && lastTrace.key===key) return lastTrace.promise;
  const promise = inTurn(()=>traceImage(img, settings));
  lastTrace = {img, key, promise};
  return promise;
}
export function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const done = queue.then(work);
  queue = done.catch(()=>{});
  return done;
}
// The picture at tracing size. Settings are in pixels of a 1200 px picture: unit scales them down for smaller ones.
export function readPicture(img: Picture){
  const scale = Math.min(1, TRACE_MAX_DIM/Math.max(img.width, img.height));
  const w = Math.max(8, Math.round(img.width*scale)), h = Math.max(8, Math.round(img.height*scale));
  const ctx = context2d(newCanvas(w, h), {willReadFrequently:true});
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);
  return {w, h, ctx, px:ctx.getImageData(0,0,w,h).data, unit:Math.max(w,h)/TRACE_MAX_DIM};
}
export const potraceOptions = (simplify: number, unit: number): PotraceOptions =>
  ({turdsize:2+30*simplify*simplify*unit*unit, alphamax:1+0.03*simplify, opttolerance:0.2+0.08*simplify, optcurve:true});
// Three box blurs, close to a Gaussian of the given sigma (px). In place.
export function blurPlane(a: Float32Array, w: number, h: number, sigma: number): void {
  const r = Math.round((Math.sqrt(4*sigma*sigma+1)-1)/2);
  if(r<1) return;
  const line = new Float32Array(Math.max(w,h));
  const pass=(off: number, stride: number, n: number)=>{
    let sum=0;
    const at=(i: number)=>line[i<0?0:i>=n?n-1:i];
    for(let i=0;i<n;i++) line[i]=a[off+i*stride];
    for(let i=-r;i<=r;i++) sum+=at(i);
    for(let i=0;i<n;i++){ a[off+i*stride]=sum/(2*r+1); sum+=at(i+r+1)-at(i-r); }
  };
  for(let k=0;k<3;k++){
    for(let y=0;y<h;y++) pass(y*w,1,w);
    for(let x=0;x<w;x++) pass(x,w,h);
  }
}
// Traces a photo or drawing: the ink areas as filled shapes, plus the edge of a
// cut-out subject as an open outline, so light fur or skin does not vanish.
async function traceImage(img: Picture, {threshold, invert, simplify, contrast}: TraceSettings): Promise<Svg> {
  const {w, h, ctx, px, unit} = readPicture(img);
  const sigma = 0.08*simplify*simplify*unit;
  const alpha = new Float32Array(w*h), lum = new Float32Array(w*h);
  let clear = 0;
  for(let i=0;i<alpha.length;i++){
    const a = px[i*4+3]/255;
    alpha[i]=a; if(a<0.5) clear++;
    lum[i]=a*(0.299*px[i*4]+0.587*px[i*4+1]+0.114*px[i*4+2]);
  }
  if(clear>0){
    // The backdrop bleeds into the first pixels of a cut-out's edge and would trace
    // as a second line: give them the tone of the subject just inside instead.
    const {D,W} = inkDistance(alpha.map(a=>a<0.5?0:1), w, h);
    const inner = (i: number)=>D[(Math.floor(i/w)+1)*W+i%w+1] > 7*unit;
    const inLum = lum.map((v,i)=>inner(i)?v:0), inAlpha = alpha.map((v,i)=>inner(i)?v:0);
    blurPlane(inLum,w,h,5*unit); blurPlane(inAlpha,w,h,5*unit);
    for(let i=0;i<lum.length;i++) if(!inner(i) && inAlpha[i]>0.01) lum[i]=alpha[i]*inLum[i]/inAlpha[i];
  }
  // Each pixel is pushed away from the average of its surroundings, which keeps
  // eyes and stripes apart from the fur around them. Pure black and white stay put.
  const areaLum = lum.slice(), areaAlpha = alpha.slice();
  blurPlane(areaLum,w,h,30*unit); blurPlane(areaAlpha,w,h,30*unit);
  blurPlane(alpha,w,h,sigma); blurPlane(lum,w,h,sigma);
  const ink = new Uint8Array(w*h), subject = new Uint8Array(w*h);
  for(let i=0;i<ink.length;i++){
    if(alpha[i]<0.5) continue;
    subject[i]=1;
    const v = lum[i]/alpha[i], around = areaLum[i]/areaAlpha[i]; // by alpha: no halo from the backdrop
    ink[i] = (v+contrast*(v-around)<threshold)!==invert ? 1 : 0;
  }
  const opts = potraceOptions(simplify, unit);
  const inkPath = await runPotrace(ink, w, h, opts);
  let edgePath = '';
  if(clear>0){
    // Skip the parts of the edge that ink (or the picture's border) already draws.
    ctx.fillStyle='#fff'; ctx.fillRect(0,0,w,h);
    ctx.fillStyle='#000'; ctx.fill(new Path2D(inkPath),'evenodd');
    const drawn = ctx.getImageData(0,0,w,h).data;
    const {D,W} = inkDistance(ink.map((_,i)=>drawn[i*4]<128?0:1), w, h);
    const near = 2+2*sigma+4*unit;
    const covered = (p: Point)=>D[(clamp(Math.floor(p.y),0,h-1)+1)*W+clamp(Math.floor(p.x),0,w-1)+1] < near;
    const minLen = 8*unit*(1+simplify), bridge = 40*unit; // covered bits shorter than bridge are drawn anyway
    for(const {poly} of svgPathToShapes(await runPotrace(subject, w, h, opts))){
      const dense=[poly[0]]; // straight runs have few points: sample them so a cut lands close
      for(let i=1;i<poly.length;i++){
        const a=poly[i-1], b=poly[i], n=Math.max(1,Math.ceil(dist(a,b)/3));
        for(let k=1;k<=n;k++) dense.push({x:a.x+(b.x-a.x)*k/n, y:a.y+(b.y-a.y)*k/n});
      }
      let run: Path=[];
      const flush=()=>{
        if(run.length>1 && pathLen(run)>=minLen) edgePath += 'M'+simplifyPath(run,0.3).map(p=>`${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join('L');
        run=[];
      };
      let skipped: Path=[];
      for(const p of dense){
        if(covered(p)){ skipped.push(p); continue; }
        if(skipped.length){
          if(run.length && pathLen(skipped)<bridge) run.push(...skipped); else flush();
          skipped=[];
        }
        run.push(p);
      }
      flush();
    }
  }
  if(!inkPath && !edgePath) throw new Error('Nothing to trace — adjust the threshold, invert or simplify.');
  const svg = parseSVGText(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${inkPath}" fill="black"/><path d="${edgePath}" fill="none"/></svg>`, 'traced image');
  svg.groups.forEach(g=>{ g.evenOdd = true; }); // Potrace relies on even-odd for holes
  return svg;
}
// Runs Potrace on a 0/1 mask and returns SVG path data with closed loops.
export function runPotrace(mask: Uint8Array, w: number, h: number, opts: PotraceOptions): Promise<string> {
  return new Promise((resolve, reject)=>{
    const tracer = typeof Potrace==='undefined' ? undefined : Potrace;
    if(!tracer){ reject(new Error('Potrace failed to load — check your internet connection.')); return; }
    const c = newCanvas(w, h), ctx = context2d(c);
    const id = ctx.createImageData(w,h);
    for(let i=0;i<mask.length;i++){
      id.data[i*4]=id.data[i*4+1]=id.data[i*4+2]=mask[i]?0:255; id.data[i*4+3]=255;
    }
    ctx.putImageData(id,0,0);
    tracer.setParameter(opts);
    tracer.loadImageFromUrl(c.toDataURL('image/png'));
    tracer.process(()=>{
      const d = / d="([^"]*)"/.exec(tracer.getSVG(1));
      resolve(d ? d[1].replace(/M[^M]*/g, '$&Z ') : '');
    });
  });
}
