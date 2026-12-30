/* ================= SHEET AND GEOMETRY ================= */
export interface Point { x: number; y: number }
export type Path = Point[];
export interface Drawing {
  paths: Path[]; unitW: number; unitH: number; // lines in units of their own
  letters?: ReadonlySet<Path>;                 // the paths that are lettering: their stems are drawn downwards
}
export interface Placement { x: number; y: number; width: number; height: number; rotation: number; unitW: number; unitH: number }

export const bedW = 256, bedH = 256; // the A1's bed, mm
// The drawing area, in canvas coords: A4 on its side, cut to the width of the bed, against the front of the bed
export const SHEET = {x0:0, y0:bedH-210, x1:bedW, y1:bedH};
export function dist(a: Point, b: Point): number{ return Math.hypot(a.x-b.x,a.y-b.y); }
export function pathLen(poly: Path): number{
  let l=0;
  for(let i=1;i<poly.length;i++) l+=Math.hypot(poly[i].x-poly[i-1].x, poly[i].y-poly[i-1].y);
  return l;
}
export function clamp(v: number, a: number, b: number): number{ return Math.max(a,Math.min(b,v)); }
export function arcPts(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, steps: number): [number, number][] {
  const pts: [number, number][] = [];
  for(let i=0;i<=steps;i++){
    const t = a0+(a1-a0)*i/steps;
    const r = t*Math.PI/180;
    pts.push([cx+rx*Math.cos(r), cy+ry*Math.sin(r)]);
  }
  return pts;
}
// Catmull-Rom spline through {x,y} points — passes exactly through every
// input point while replacing the straight chords between them with a
// smooth curve, sampled densely. Used for compound letter curves and for
// hand-drawn handwriting strokes.
export function catmullRomSmooth(pts: Path, segsPerSpan: number): Path{
  if(pts.length<3) return pts.slice();
  const n=pts.length;
  const out=[pts[0]];
  for(let i=0;i<n-1;i++){
    const p0=pts[i-1]||pts[i];
    const p1=pts[i];
    const p2=pts[i+1];
    const p3=pts[i+2]||p2;
    for(let t=1;t<=segsPerSpan;t++){
      const s=t/segsPerSpan, s2=s*s, s3=s2*s;
      const x=0.5*((2*p1.x)+(-p0.x+p2.x)*s+(2*p0.x-5*p1.x+4*p2.x-p3.x)*s2+(-p0.x+3*p1.x-3*p2.x+p3.x)*s3);
      const y=0.5*((2*p1.y)+(-p0.y+p2.y)*s+(2*p0.y-5*p1.y+4*p2.y-p3.y)*s2+(-p0.y+3*p1.y-3*p2.y+p3.y)*s3);
      out.push({x,y});
    }
  }
  return out;
}
export function simplifyPath(points: Path, epsilon: number): Path{
  if(points.length<3) return points.slice();
  function perpDist(p: Point, a: Point, b: Point){
    const dx=b.x-a.x, dy=b.y-a.y;
    const len=Math.hypot(dx,dy);
    if(len===0) return Math.hypot(p.x-a.x,p.y-a.y);
    const t=clamp(((p.x-a.x)*dx+(p.y-a.y)*dy)/(len*len),0,1); // to the segment: a path may turn back on itself
    const px=a.x+t*dx, py=a.y+t*dy;
    return Math.hypot(p.x-px,p.y-py);
  }
  // Iterative Douglas-Peucker over index ranges into the original array —
  // a recursive version here would re-slice/concat arrays at every step and
  // could blow the call stack on a long, mostly-straight freehand or
  // handwriting stroke (thousands of pointer-move samples), which is a
  // plausible cause of a hung tab.
  const keep = new Uint8Array(points.length);
  keep[0]=1; keep[points.length-1]=1;
  const stack: [number, number][] = [[0, points.length-1]];
  while(stack.length){
    const [start,end] = stack.pop()!;
    if(end-start<2) continue;
    const a=points[start], b=points[end];
    let maxD=0, idx=-1;
    for(let i=start+1;i<end;i++){
      const d=perpDist(points[i],a,b);
      if(d>maxD){maxD=d; idx=i;}
    }
    if(maxD>epsilon && idx!==-1){
      keep[idx]=1;
      stack.push([start,idx]);
      stack.push([idx,end]);
    }
  }
  return points.filter((_,i)=>keep[i]);
}

/* ---- an item on the sheet ---- */
export function itemCenter(item: Placement): Point{ return {x:item.x+item.width/2, y:item.y+item.height/2}; }
// p in mm from the item's top-left corner, before rotation
export function transformPoint(item: Placement, p: Point): Point{
  const c = itemCenter(item);
  const dx = p.x-item.width/2, dy = p.y-item.height/2;
  const rad = item.rotation*Math.PI/180;
  const rx = dx*Math.cos(rad)-dy*Math.sin(rad);
  const ry = dx*Math.sin(rad)+dy*Math.cos(rad);
  return {x:c.x+rx, y:c.y+ry};
}
// Same math as transformPoint but from the item's own units, and the rotation sin/cos and center are
// computed ONCE per item instead of once per POINT. For a dense hatch-fill
// item this can be tens of thousands of points, so re-deriving cos/sin for
// every single one (as transformPoint does) is the main reason large designs
// could feel sluggish or lock up the tab — this returns a small function
// that reuses the precomputed values.
export function makeItemTransformer(item: Placement): (p: Point) => Point{
  const sx = item.width/(item.unitW||1e-6), sy = item.height/(item.unitH||1e-6);
  const cx = item.x+item.width/2, cy = item.y+item.height/2;
  const hw = item.width/2, hh = item.height/2;
  const rad = item.rotation*Math.PI/180;
  const cosR = Math.cos(rad), sinR = Math.sin(rad);
  return p=>{
    const dx = p.x*sx - hw, dy = p.y*sy - hh;
    const x = cx + dx*cosR - dy*sinR;
    const y = cy + dx*sinR + dy*cosR;
    return {x, y};
  };
}
function worldToLocal(item: Placement, wp: Point): Point{
  const c = itemCenter(item);
  const rad = -item.rotation*Math.PI/180;
  const dx = wp.x-c.x, dy=wp.y-c.y;
  const rx = dx*Math.cos(rad)-dy*Math.sin(rad);
  const ry = dx*Math.sin(rad)+dy*Math.cos(rad);
  return {x: rx+item.width/2, y: ry+item.height/2};
}
export function hitTest(item: Placement, wp: Point): boolean{
  const lp = worldToLocal(item, wp);
  return lp.x>=0 && lp.x<=item.width && lp.y>=0 && lp.y<=item.height;
}
