/* ================= FILLS =================
   Turns a picture into pen lines. Text, shapes, photos and SVG fills all go through here. */
import {contourRings} from './contour.ts';
import {context2d, newCanvas} from '../lib/canvas.ts';
import {clamp, dist, pathLen, simplifyPath, type Drawing, type Path, type Point} from '../lib/geometry.ts';
import {orderStrokes} from '../plot/route.ts';

export const PX_PER_MM = 14; // pictures are rendered at this resolution for their size on the sheet, so spacing in mm stays constant
export const MAX_PX = 2200;  // hard safety cap so huge items can't freeze the tab
export function rasterSize(aspect: number, heightMm: number): {w: number; h: number} {
  let h = clamp(heightMm*PX_PER_MM, 24, MAX_PX), w = h*aspect;
  if(w>MAX_PX){ w = MAX_PX; h = w/aspect; }
  return {w:Math.max(8,Math.round(w)), h:Math.max(8,Math.round(h))};
}

export interface Fill {
  density: number;        // px between lines
  angle: number | string; // of straight lines, in degrees, or the name of another fill
  cross: boolean;
}
// 1 = ink
export function buildMask(ctx: CanvasRenderingContext2D, w: number, h: number, threshold: number, invert: boolean): Uint8Array {
  const data = ctx.getImageData(0,0,w,h).data;
  const mask = new Uint8Array(w*h);
  for(let y=0;y<h;y++){
    for(let x=0;x<w;x++){
      const idx=(y*w+x)*4;
      if(data[idx+3]<128) continue; // transparent is never ink, inverted or not
      const lum = 0.299*data[idx]+0.587*data[idx+1]+0.114*data[idx+2];
      mask[y*w+x] = (lum<threshold)!==invert ? 1 : 0;
    }
  }
  return mask;
}

function hatchScan(mask: Uint8Array, w: number, h: number, spacing: number): Path[] {
  const lines: Path[]=[];
  let dir=1;
  const start = Math.max(1, Math.floor(spacing/2));
  for(let y=start; y<h; y+=spacing){
    const row=y*w;
    const runs: [number, number][]=[];
    let inRun=false, rs=0;
    for(let x=0;x<w;x++){
      const v=mask[row+x];
      if(v && !inRun){ inRun=true; rs=x; }
      else if(!v && inRun){ inRun=false; runs.push([rs,x-1]); }
    }
    if(inRun) runs.push([rs,w-1]);
    if(dir<0) runs.reverse();
    for(const [s,e] of runs){
      lines.push(dir>0 ? [{x:s,y},{x:e,y}] : [{x:e,y},{x:s,y}]);
    }
    dir*=-1;
  }
  return lines;
}

function rotatePointAround(p: Point, cx: number, cy: number, rad: number): Point {
  const dx=p.x-cx, dy=p.y-cy;
  return {x: cx+dx*Math.cos(rad)-dy*Math.sin(rad), y: cy+dx*Math.sin(rad)+dy*Math.cos(rad)};
}

/* ---- tonal fills: how much ink depends on how dark the picture is ---- */
const TONE_RANGE = 220; // grey levels from no ink to full ink, centred on the threshold
const DOT_PX = 0.8;     // a dot is a stroke this short, which the callers' simplifying keeps
interface Tone {
  w: number; h: number;
  area(x: number, y: number, size: number): {mean: number; spread: number};
  at(x: number, y: number): number;
}
// Darkness 0..1 of the drawing, with fast averages over any rectangle.
function toneMap(ctx: CanvasRenderingContext2D, w: number, h: number, threshold: number, invert: boolean): Tone {
  const d=ctx.getImageData(0,0,w,h).data, W=w+1;
  const sum=new Float64Array(W*(h+1)), sq=new Float64Array(W*(h+1)), v=new Float32Array(w*h);
  for(let y=0;y<h;y++){
    let row=0, rowSq=0;
    for(let x=0;x<w;x++){
      const i=(y*w+x)*4;
      let t=clamp(0.5+(threshold-(0.299*d[i]+0.587*d[i+1]+0.114*d[i+2]))/TONE_RANGE,0,1);
      t=(invert?1-t:t)*d[i+3]/255;
      v[y*w+x]=t; row+=t; rowSq+=t*t;
      const k=(y+1)*W+x+1; sum[k]=sum[k-W]+row; sq[k]=sq[k-W]+rowSq;
    }
  }
  // Average and spread over a square; outside the drawing counts as blank.
  function area(x: number, y: number, size: number){
    const x0=clamp(Math.round(x),0,w), x1=clamp(Math.round(x+size),0,w), y0=clamp(Math.round(y),0,h), y1=clamp(Math.round(y+size),0,h);
    const get=(a: Float64Array)=>a[y1*W+x1]-a[y0*W+x1]-a[y1*W+x0]+a[y0*W+x0];
    const n=Math.max(1,size*size), mean=get(sum)/n;
    return {mean, spread:Math.sqrt(Math.max(0,get(sq)/n-mean*mean))};
  }
  const at=(x: number, y: number)=>x<0||y<0||x>=w||y>=h ? 0 : v[Math.floor(y)*w+Math.floor(x)];
  return {w,h,area,at};
}
// Hilbert curve that is subdivided more where the picture is darker.
function hilbertFill(tone: Tone, cell: number): Path[] {
  let size=cell; while(size<Math.max(tone.w,tone.h)) size*=2;
  const paths: Path[]=[]; let run: Path=[];
  const flush=()=>{ if(run.length>1) paths.push(run); run=[]; };
  (function walk(x: number, y: number, ax: number, ay: number, bx: number, by: number){
    const c=Math.abs(ax+ay), a=tone.area(Math.min(x,x+ax+bx), Math.min(y,y+ay+by), c);
    if(a.mean<0.02 && a.spread<0.05){ flush(); return; }
    // A spread above the average means a mostly blank cell with some ink: look closer.
    if(c>cell*1.01 && (c*a.mean>cell*1.42 || a.spread>Math.min(0.25,a.mean))){
      ax/=2; ay/=2; bx/=2; by/=2;
      walk(x,y,bx,by,ax,ay);
      walk(x+ax,y+ay,ax,ay,bx,by);
      walk(x+ax+bx,y+ay+by,ax,ay,bx,by);
      walk(x+ax+2*bx,y+ay+2*by,-bx,-by,-ax,-ay);
      return;
    }
    if(a.mean<(c>cell*1.01?0.06:0.4)) flush();
    else run.push({x:x+(ax+bx)/2, y:y+(ay+by)/2});
  })(0,0,size,0,0,size);
  flush();
  return paths;
}
// Floyd-Steinberg dithering on a grid of cells; one point per inked cell.
function ditherPoints(tone: Tone, cell: number, jitter: boolean): Path {
  const nx=Math.ceil(tone.w/cell), ny=Math.ceil(tone.h/cell), pts: Path=[];
  let err=new Float32Array(nx+2), next=new Float32Array(nx+2);
  for(let y=0;y<ny;y++){
    const dir=y%2?-1:1;
    for(let k=0;k<nx;k++){
      const x=dir>0?k:nx-1-k, mean=tone.area(x*cell,y*cell,cell).mean;
      const want=mean+err[x+1], ink=want>=0.5 && mean>0.01, e=want-(ink?1:0);
      if(mean<=0.01) continue; // blank stays blank, whatever its neighbours left over
      err[x+1+dir]+=e*7/16; next[x+1-dir]+=e*3/16; next[x+1]+=e*5/16; next[x+1+dir]+=e/16;
      if(!ink) continue;
      // The joined line looks like a maze on a strict grid, so nudge its points (repeatably).
      const r=(n: number)=>{ const f=Math.sin(x*127.1+y*311.7+n*74.7)*43758.5453; return jitter?(f-Math.floor(f)-0.5)*0.7:0; };
      pts.push({x:(x+0.5+r(1))*cell, y:(y+0.5+r(2))*cell});
    }
    err=next; next=new Float32Array(nx+2);
  }
  return pts;
}
// Threads one short line through all points: nearest neighbour, then 2-opt for at most 1.5 s.
function threadPoints(pts: Path, cell: number): Path[] {
  if(pts.length<2) return [];
  const o=orderStrokes(pts.map(p=>[p,p]), pts[0]).map(q=>q[0]), n=o.length, end=performance.now()+1500;
  let better=true;
  while(better && performance.now()<end){
    better=false;
    for(let i=0;i<n-2 && performance.now()<end;i++){
      let d=dist(o[i],o[i+1]);
      for(let j=i+2;j<n-1;j++){
        const e=dist(o[i],o[j]); if(e>=d+dist(o[j],o[j+1])) continue;
        if(e+dist(o[i+1],o[j+1]) < d+dist(o[j],o[j+1])-1e-6){
          for(let a=i+1,b=j;a<b;a++,b--){ const t=o[a]; o[a]=o[b]; o[b]=t; }
          d=dist(o[i],o[i+1]); better=true;
        }
      }
    }
  }
  // Lift over wide blank areas instead of ruling a line across them.
  const paths=[[o[0]]];
  for(let i=1;i<n;i++){ if(dist(o[i-1],o[i])>6*cell) paths.push([]); paths[paths.length-1].push(o[i]); }
  return paths.filter(q=>q.length>1);
}
// Follows a guide line and swings across it, wider where the picture is darker.
function swing(tone: Tone, gap: number, count: number, guide: (i: number) => {x: number; y: number; nx: number; ny: number}): Path[] {
  const paths: Path[]=[]; let run: Path=[];
  for(let i=0;i<count;i++){
    const g=guide(i), t=tone.at(g.x,g.y);
    if(t<0.04){ if(run.length>1) paths.push(run); run=[]; continue; }
    const a=Math.sin(i*Math.PI/4)*t*gap*0.45; // 8 points per swing
    run.push({x:g.x+g.nx*a, y:g.y+g.ny*a});
  }
  if(run.length>1) paths.push(run);
  return paths;
}
function waveFill(tone: Tone, gap: number): Path[] {
  const step=gap/16, paths: Path[]=[];
  for(let y=gap/2;y<tone.h;y+=gap) paths.push(...swing(tone, gap, Math.ceil(tone.w/step), i=>({x:i*step,y,nx:0,ny:1})));
  return paths;
}
function spiralFill(tone: Tone, gap: number): Path[] {
  const step=gap/16, cx=tone.w/2, cy=tone.h/2, k=gap/(2*Math.PI), R=Math.hypot(cx,cy);
  // Arc length of a spiral of this pitch is about r²/2k, which gives evenly spaced points.
  return swing(tone, gap, Math.ceil(R*R/(2*k*step)), i=>{
    const r=Math.sqrt(2*k*step*i), a=r/k, nx=Math.cos(a), ny=Math.sin(a);
    return {x:cx+r*nx, y:cy+r*ny, nx, ny};
  });
}

type Render = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
// Fills what render draws in a w x h picture. Ink is what is darker than the threshold, or lighter when inverted.
export function fillPicture(render: Render, w: number, h: number, fill: Fill, threshold = 128, invert = false): Drawing {
  const paths = fillLines(render, w, h, fill, threshold, invert).map(line=>simplifyPath(line,0.5)).filter(p=>p.length>=2);
  return {paths, unitW:w, unitH:h};
}
function fillLines(render: Render, w: number, h: number, {density:spacing, angle, cross}: Fill, threshold: number, invert: boolean): Path[] {
  function straight(degrees: number, level = threshold, gap = spacing): Path[] {
    const rad = degrees*Math.PI/180, cos = Math.abs(Math.cos(rad)), sin = Math.abs(Math.sin(rad));
    const rw = Math.max(2,Math.ceil(w*cos+h*sin)), rh = Math.max(2,Math.ceil(w*sin+h*cos));
    const ctx = context2d(newCanvas(rw, rh));
    ctx.translate(rw/2, rh/2);
    ctx.rotate(rad);
    ctx.translate(-w/2, -h/2);
    render(ctx, w, h);
    return hatchScan(buildMask(ctx, rw, rh, level, invert), rw, rh, gap).map(line=>line.map(p=>{
      const u = rotatePointAround(p, rw/2, rh/2, -rad);
      return {x: u.x - rw/2 + w/2, y: u.y - rh/2 + h/2};
    }));
  }
  if(typeof angle==='number') return cross ? [...straight(angle), ...straight(angle+90)] : straight(angle);
  if(angle==='tonal'){
    // One more hatch direction for each darker tone; specks shorter than the gap are noise.
    const gap = spacing*3;
    return [[45,0.2],[135,0.45],[0,0.65],[90,0.85]].flatMap(([degrees,tone])=>
      straight(degrees, threshold+(invert?1:-1)*(tone-0.5)*TONE_RANGE, gap)).filter(l=>pathLen(l)>=gap);
  }
  const cw = Math.ceil(w), ch = Math.ceil(h), ctx = context2d(newCanvas(cw, ch));
  render(ctx, w, h);
  if(angle==='contour') return contourRings(buildMask(ctx, cw, ch, threshold, invert), cw, ch, spacing, 0.5);
  const tone = toneMap(ctx, cw, ch, threshold, invert);
  if(angle==='hilbert') return hilbertFill(tone, spacing*2);
  if(angle==='waves') return waveFill(tone, spacing*4);
  if(angle==='spiral') return spiralFill(tone, spacing*4);
  const dots = ditherPoints(tone, spacing*3, angle==='line');
  return angle==='line' ? threadPoints(dots, spacing*3) : dots.map(p=>[p,{x:p.x+DOT_PX,y:p.y}]);
}
