/* ================= SVG IMPORT =================
   SVG files are imported as real vector paths (single pen strokes per shape
   boundary) instead of being rasterised into horizontal hatch lines, so logos
   and line art come out looking like drawn outlines rather than a dot-matrix
   print. The path data is parsed locally — nothing is uploaded. */
import {context2d, newCanvas} from '../lib/canvas.ts';
import {arcPts, pathLen, type Path, type Point} from '../lib/geometry.ts';
import {hexRgb, rgbLab, type Lab} from '../plot/pens.ts';

export interface SubPath { poly: Path; closed: boolean }
// One shape element with all its subpaths: kept together, so that holes inside it stay white when it is filled
export interface SvgGroup {
  polys: SubPath[];
  dark: boolean;       // its fill is black, or dark enough to shade
  filled: boolean;
  lab: Lab | null;     // the colour it is drawn in
  lettering: boolean;  // inside a group of class "lettering", as the sheets of drawings/generate.py have
  evenOdd?: boolean;   // the rule that decides what is a hole; nonzero otherwise
}
export interface Svg {
  name: string;
  groups: SvgGroup[];
  strokes: Path[];     // every outline once
  letters: Set<Path>;  // those that are lettering
  unitW: number; unitH: number;
  mmH: number;         // real height when the file states one, else 0
}
type Matrix = [number, number, number, number, number, number];
const SVG_MATRIX_ID: Matrix = [1,0,0,1,0,0];
function svgMtxMul([a,b,c,d,e,f]: Matrix, [g,h,i,j,k,l]: Matrix): Matrix {
  return [a*g+c*h, b*g+d*h, a*i+c*j, b*i+d*j, a*k+c*l+e, b*k+d*l+f];
}
function svgMtxPoint(m: Matrix, p: Point): Point {
  return {x:m[0]*p.x+m[2]*p.y+m[4], y:m[1]*p.x+m[3]*p.y+m[5]};
}
function svgParseTransform(str: string | null): Matrix {
  if(!str) return SVG_MATRIX_ID;
  let m=SVG_MATRIX_ID;
  const re=/([a-zA-Z]+)\(([^)]*)\)/g;
  let match;
  while((match=re.exec(str))){
    const fn=match[1].toLowerCase();
    const args=match[2].trim().split(/[\s,]+/).map(Number).filter(v=>isFinite(v));
    if(fn==='matrix' && args.length>=6){
      m=svgMtxMul(m,[args[0],args[1],args[2],args[3],args[4],args[5]]);
    } else if(fn==='translate'){
      const tx=args[0]||0, ty=args.length>1?args[1]:0;
      m=svgMtxMul(m,[1,0,0,1,tx,ty]);
    } else if(fn==='scale'){
      const sx=args[0]||1, sy=args.length>1?args[1]:sx;
      m=svgMtxMul(m,[sx,0,0,sy,0,0]);
    } else if(fn==='rotate'){
      const rad=(args[0]||0)*Math.PI/180, cos=Math.cos(rad), sin=Math.sin(rad);
      if(args.length>=3){
        const cx=args[1], cy=args[2];
        m=svgMtxMul(m,[1,0,0,1,cx,cy]);
        m=svgMtxMul(m,[cos,sin,-sin,cos,0,0]);
        m=svgMtxMul(m,[1,0,0,1,-cx,-cy]);
      } else {
        m=svgMtxMul(m,[cos,sin,-sin,cos,0,0]);
      }
    } else if(fn==='skewx'){
      m=svgMtxMul(m,[1,0,Math.tan((args[0]||0)*Math.PI/180),1,0,0]);
    } else if(fn==='skewy'){
      m=svgMtxMul(m,[1,Math.tan((args[0]||0)*Math.PI/180),0,1,0,0]);
    }
  }
  return m;
}
function svgNum(el: Element, attr: string): number { const v=parseFloat(el.getAttribute(attr) ?? ''); return isFinite(v)?v:0; }
function svgArcPtsObj(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, steps: number): Path {
  return arcPts(cx,cy,rx,ry,a0,a1,steps).map(p=>({x:p[0],y:p[1]}));
}
function svgBezierPts(p0: Point, p1: Point, p2: Point, p3: Point, steps: number): Path {
  const pts: Path=[];
  for(let i=1;i<=steps;i++){
    const t=i/steps, u=1-t;
    pts.push({x:u*u*u*p0.x+3*u*u*t*p1.x+3*u*t*t*p2.x+t*t*t*p3.x,
              y:u*u*u*p0.y+3*u*u*t*p1.y+3*u*t*t*p2.y+t*t*t*p3.y});
  }
  return pts;
}
function svgQuadPts(p0: Point, p1: Point, p2: Point, steps: number): Path {
  const pts: Path=[];
  for(let i=1;i<=steps;i++){
    const t=i/steps, u=1-t;
    pts.push({x:u*u*p0.x+2*u*t*p1.x+t*t*p2.x, y:u*u*p0.y+2*u*t*p1.y+t*t*p2.y});
  }
  return pts;
}
// SVG arc (endpoint parameterisation) sampled into a polyline of {x,y} points.
function svgArcSample(x1: number, y1: number, rx: number, ry: number, phiDeg: number, largeArc: number, sweep: number, x2: number, y2: number): Path | null {
  if(Math.abs(x1-x2)<1e-6 && Math.abs(y1-y2)<1e-6) return null;
  const phi=phiDeg*Math.PI/180, cosP=Math.cos(phi), sinP=Math.sin(phi);
  const dx=(x1-x2)/2, dy=(y1-y2)/2;
  const x1p=cosP*dx+sinP*dy, y1p=-sinP*dx+cosP*dy;
  rx=Math.abs(rx); ry=Math.abs(ry);
  if(rx<1e-9||ry<1e-9) return null;
  const lambda=x1p*x1p/(rx*rx)+y1p*y1p/(ry*ry);
  if(lambda>1){ const s=Math.sqrt(lambda); rx*=s; ry*=s; }
  const sign=(largeArc===sweep)?-1:1;
  const num=rx*rx*ry*ry-rx*rx*y1p*y1p-ry*ry*x1p*x1p;
  const den=rx*rx*y1p*y1p+ry*ry*x1p*x1p;
  const coef=Math.sqrt(Math.max(0,num/den));
  const cxp=sign*coef*(rx*y1p/ry), cyp=sign*coef*(-ry*x1p/rx);
  const cx=cosP*cxp-sinP*cyp+(x1+x2)/2, cy=sinP*cxp+cosP*cyp+(y1+y2)/2;
  const ux=(x1p-cxp)/rx, uy=(y1p-cyp)/ry;
  const vx=(-x1p-cxp)/rx, vy=(-y1p-cyp)/ry;
  const a1=Math.atan2(uy,ux);
  let da=Math.atan2(uy*vx-ux*vy, ux*vx+uy*vy);
  if(sweep===0 && da>0) da-=2*Math.PI;
  if(sweep===1 && da<0) da+=2*Math.PI;
  const steps=Math.max(2,Math.ceil(Math.abs(da)/(Math.PI/48)));
  const pts: Path=[];
  for(let k=1;k<=steps;k++){
    const t=a1+da*k/steps;
    pts.push({x:cosP*rx*Math.cos(t)-sinP*ry*Math.sin(t)+cx,
              y:sinP*rx*Math.cos(t)+cosP*ry*Math.sin(t)+cy});
  }
  return pts;
}
// Parses a path "d" attribute into an array of subpaths, each a polyline
// plus a closed flag. Handles M/L/H/V/C/S/Q/T/A/Z and implicit repeats.
export function svgPathToShapes(d: string): SubPath[] {
  // Minified files write arc flags without spaces ("a1 1 0 011 1"): separate them first.
  const n='([+-]?(?:\\d*\\.\\d+|\\d+\\.?)(?:[eE][+-]?\\d+)?)[\\s,]*', arc=new RegExp(n+n+n+'([01])[\\s,]*([01])[\\s,]*'+n+n,'g');
  d=d.replace(/([Aa])([^MmLlHhVvCcSsQqTtAaZz]*)/g,(_,c,args)=>c+args.replace(arc,'$1 $2 $3 $4 $5 $6 $7 '));
  const tokens: {cmd?: string; num?: number}[]=[];
  const re=/([MmLlHhVvCcSsQqTtAaZz])|([+-]?(?:\d*\.\d+|\d+\.?)(?:[eE][+-]?\d+)?)/g;
  let mm: RegExpExecArray | null;
  while((mm=re.exec(d))) tokens.push(mm[1]?{cmd:mm[1]}:{num:parseFloat(mm[2])});
  const shapes: SubPath[]=[];
  let i=0;
  let cur: Point={x:0,y:0}, poly: Path | null=null, lastCmd='', lastCtrl: Point | null=null;
  const readNum=()=>tokens[i++].num!;
  const hasNum=()=>i<tokens.length && tokens[i].num!==undefined;

  function openPoly(): Path {
    if(!poly){ poly=[{x:cur.x,y:cur.y}]; shapes.push({poly, closed:false}); }
    return poly;
  }
  function P(x: number, y: number){ openPoly().push({x,y}); cur={x,y}; }
  function M(x: number, y: number){ cur={x,y}; poly=null; }
  function C(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number){
    openPoly().push(...svgBezierPts(cur,{x:c1x,y:c1y},{x:c2x,y:c2y},{x,y},32));
    cur={x,y}; lastCtrl={x:c2x,y:c2y};
  }
  function Q(qx: number, qy: number, x: number, y: number){
    openPoly().push(...svgQuadPts(cur,{x:qx,y:qy},{x,y},12));
    cur={x,y}; lastCtrl={x:qx,y:qy};
  }
  function A(rx: number, ry: number, rot: number, la: number, sf: number, x: number, y: number){
    openPoly().push(...svgArcSample(cur.x,cur.y,rx,ry,rot,la,sf,x,y) ?? []);
    cur={x,y};
  }
  function Z(){
    if(poly && poly.length>=2){
      const f=poly[0];
      if(Math.abs(cur.x-f.x)>1e-6||Math.abs(cur.y-f.y)>1e-6) poly.push({x:f.x,y:f.y});
      cur={x:f.x,y:f.y};
      shapes[shapes.length-1].closed=true;
    }
    poly=null;
  }

  while(i<tokens.length){
    const t=tokens[i];
    if(t.cmd===undefined){ i++; continue; }
    const raw=t.cmd; i++;
    const upper=raw.toUpperCase();
    const rel=(raw!==upper) && upper!=='Z';
    // S and T mirror the last control point only after a curve of their own kind.
    if(!(upper==='S' ? /[CS]/ : /[QT]/).test(lastCmd)) lastCtrl=null;
    switch(upper){
      case 'M':{
        let x=readNum(), y=readNum();
        if(rel){ x+=cur.x; y+=cur.y; }
        M(x,y);
        while(hasNum()){ let px=readNum(), py=readNum(); if(rel){ px+=cur.x; py+=cur.y; } P(px,py); }
        break;
      }
      case 'L':
        while(hasNum()){ let x=readNum(), y=readNum(); if(rel){ x+=cur.x; y+=cur.y; } P(x,y); }
        break;
      case 'H':
        while(hasNum()){ let x=readNum(); if(rel) x+=cur.x; P(x,cur.y); }
        break;
      case 'V':
        while(hasNum()){ let y=readNum(); if(rel) y+=cur.y; P(cur.x,y); }
        break;
      case 'C':
        while(hasNum()){
          let a=readNum(),b=readNum(),c=readNum(),dd=readNum(),e=readNum(),f=readNum();
          if(rel){ a+=cur.x;b+=cur.y;c+=cur.x;dd+=cur.y;e+=cur.x;f+=cur.y; }
          C(a,b,c,dd,e,f);
        }
        break;
      case 'S':
        while(hasNum()){
          let c=readNum(),dd=readNum(),e=readNum(),f=readNum();
          if(rel){ c+=cur.x;dd+=cur.y;e+=cur.x;f+=cur.y; }
          const ref=lastCtrl?{x:2*cur.x-lastCtrl.x,y:2*cur.y-lastCtrl.y}:{x:cur.x,y:cur.y};
          C(ref.x,ref.y,c,dd,e,f);
          lastCtrl={x:c,y:dd};
        }
        break;
      case 'Q':
        while(hasNum()){
          let qx=readNum(),qy=readNum(),e=readNum(),f=readNum();
          if(rel){ qx+=cur.x;qy+=cur.y;e+=cur.x;f+=cur.y; }
          Q(qx,qy,e,f);
        }
        break;
      case 'T':
        while(hasNum()){
          let e=readNum(),f=readNum();
          if(rel){ e+=cur.x;f+=cur.y; }
          const q: Point=lastCtrl?{x:2*cur.x-lastCtrl.x,y:2*cur.y-lastCtrl.y}:{x:cur.x,y:cur.y};
          Q(q.x,q.y,e,f);
          lastCtrl={x:q.x,y:q.y};
        }
        break;
      case 'A':
        while(hasNum()){
          const rx=readNum(),ry=readNum(),rot=readNum(),la=readNum(),sf=readNum();
          let e=readNum(),f=readNum();
          if(rel){ e+=cur.x;f+=cur.y; }
          A(rx,ry,rot,la,sf,e,f);
        }
        break;
      case 'Z': Z(); break;
    }
    lastCmd=upper;
  }
  return shapes;
}
// Converts a single SVG shape element into subpath polylines.
function svgShapeToShapes(el: Element): SubPath[] | null {
  const tag=el.tagName.toLowerCase();
  if(tag==='path'){
    const d=el.getAttribute('d');
    return d? svgPathToShapes(d) : null;
  }
  if(tag==='line'){
    return [{poly:[{x:svgNum(el,'x1'),y:svgNum(el,'y1')},{x:svgNum(el,'x2'),y:svgNum(el,'y2')}], closed:false}];
  }
  if(tag==='polyline'||tag==='polygon'){
    const pts=(el.getAttribute('points')||'').trim().split(/[\s,]+/).map(Number);
    const poly: Path=[];
    for(let k=0;k+1<pts.length;k+=2) poly.push({x:pts[k],y:pts[k+1]});
    if(poly.length<2) return null;
    if(tag==='polygon') poly.push({x:poly[0].x,y:poly[0].y});
    return [{poly, closed:tag==='polygon'}];
  }
  if(tag==='rect'){
    const x=svgNum(el,'x'), y=svgNum(el,'y'), w=svgNum(el,'width'), h=svgNum(el,'height');
    if(w<=0||h<=0) return null;
    const rxA=parseFloat(el.getAttribute('rx') ?? ''), ryA=parseFloat(el.getAttribute('ry') ?? '');
    const rrx=isFinite(rxA)?Math.min(Math.max(0,rxA),w/2):(isFinite(ryA)?Math.min(Math.max(0,ryA),w/2):0);
    const rry=isFinite(ryA)?Math.min(Math.max(0,ryA),h/2):(isFinite(rxA)?Math.min(Math.max(0,rxA),h/2):0);
    const poly: Path=[];
    if(rrx<=0||rry<=0){
      poly.push({x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h},{x,y});
    } else {
      poly.push(...svgArcPtsObj(x+rrx,y+rry,rrx,rry,180,270,8));
      poly.push(...svgArcPtsObj(x+w-rrx,y+rry,rrx,rry,270,360,8).slice(1));
      poly.push(...svgArcPtsObj(x+w-rrx,y+h-rry,rrx,rry,0,90,8).slice(1));
      poly.push(...svgArcPtsObj(x+rrx,y+h-rry,rrx,rry,90,180,8).slice(1), {x,y:y+rry});
    }
    return [{poly, closed:true}];
  }
  if(tag==='circle'){
    const cx=svgNum(el,'cx'), cy=svgNum(el,'cy'), r=svgNum(el,'r');
    if(r<=0) return null;
    return [{poly:svgArcPtsObj(cx,cy,r,r,0,360,48), closed:true}];
  }
  if(tag==='ellipse'){
    const cx=svgNum(el,'cx'), cy=svgNum(el,'cy'), rx=svgNum(el,'rx'), ry=svgNum(el,'ry');
    if(rx<=0||ry<=0) return null;
    return [{poly:svgArcPtsObj(cx,cy,rx,ry,0,360,48), closed:true}];
  }
  return null;
}
function svgIsHidden(el: Element): boolean {
  const style=el.getAttribute('style')||'';
  return el.getAttribute('display')==='none' || el.getAttribute('visibility')==='hidden' ||
         /display\s*:\s*none/i.test(style) || /visibility\s*:\s*hidden/i.test(style);
}
// Walks the SVG DOM, accumulating every shape as a transformed polyline.
// Shapes are collected into *groups*: each group is one SVG shape element
// (e.g. one <path>) carrying all of its inner polylines. Keeping the subpaths
// of a single element together (instead of flattening them) lets the fill step
// apply the SVG winding rule, so genuine holes/whites inside a path stay white
// instead of being filled. Each group is tagged `dark` when its fill is black.
function svgCollectShapes(root: Element): SvgGroup[] {
  const shapes: SvgGroup[]=[];
  function cssIsDark(css: string): boolean {
    css=css.trim().toLowerCase();
    if(css==='none'||css==='transparent'||css==='currentcolor') return false;
    if(css==='black') return true;
    if(css==='white') return false;
    let r: number, g: number, b: number;
    if(css[0]==='#'){
      let h=css.slice(1);
      if(h.length===3) h=h.split('').map(c=>c+c).join('');
      const n=parseInt(h,16); if(!isFinite(n)) return false;
      r=(n>>16)&255; g=(n>>8)&255; b=n&255;
    } else {
      const m=/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(css);
      if(!m) return true; // unknown named colour -> treat as dark
      r=+m[1]; g=+m[2]; b=+m[3];
    }
    return (r+g+b)/3 < 128;
  }
  function fillOf(el: Element, fallback: string): string {
    let v=el.getAttribute('fill');
    const st=el.getAttribute('style')||'';
    const sm=/fill\s*:\s*([^;]+)/i.exec(st);
    if(sm) v=sm[1].trim();
    if(!v||v==='inherit'||v==='all') return fallback;
    return v;
  }
  const probe=context2d(newCanvas(1, 1));
  function labOf(css: string | null): Lab | null { // null when the paint draws nothing
    if(!css || /^(none|transparent)$/i.test(css.trim())) return null;
    probe.fillStyle='#000000'; probe.fillStyle=css.trim();
    const m=/^rgba\((\d+), (\d+), (\d+)/.exec(probe.fillStyle);
    return rgbLab(...(m ? m.slice(1).map(Number) as Lab : hexRgb(probe.fillStyle)));
  }
  function strokeOf(el: Element, fallback: string | null): string | null {
    const sm=/(?:^|;)\s*stroke\s*:\s*([^;]+)/i.exec(el.getAttribute('style')||'');
    const v=sm ? sm[1].trim() : el.getAttribute('stroke');
    return !v||v==='inherit' ? fallback : v;
  }
  function walk(el: Element, mtx: Matrix, parentFill: string, parentStroke: string | null){
    for(const child of el.children){
      if(svgIsHidden(child)) continue;
      const tag=child.tagName.toLowerCase();
      const childMtx=svgMtxMul(mtx, svgParseTransform(child.getAttribute('transform')));
      const fill=fillOf(child,parentFill), stroke=strokeOf(child,parentStroke);
      if(tag==='g'||tag==='a'||tag==='switch'||tag==='symbol'||tag==='svg'){ walk(child, childMtx, fill, stroke); continue; }
      if(tag==='defs') continue;
      const subs=svgShapeToShapes(child);
      if(subs){
        const polys: SubPath[]=[];
        for(const s of subs){
          const poly=s.poly.map(p=>svgMtxPoint(childMtx,p));
          if(poly.length>=2) polys.push({poly, closed:s.closed});
        }
        if(polys.length) { const fillLab=labOf(fill); shapes.push({dark: cssIsDark(fill), filled: !!fillLab, lab: fillLab||labOf(stroke), lettering: !!child.closest('.lettering'), polys}); }
      }
    }
  }
  walk(root, svgParseTransform(root.getAttribute('transform')), root.getAttribute('fill')||'#000000', root.getAttribute('stroke'));
  return shapes;
}
// Parses raw SVG text into normalized strokes (bbox moved to 0,0) with
// deduplicated points, ready to be turned into an on-bed item.
export function parseSVGText(text: string, name: string): Svg {
  const doc=new DOMParser().parseFromString(text,'image/svg+xml');
  if(doc.querySelector('parsererror')) throw new Error('Invalid SVG file.');
  const root=doc.documentElement;
  if(!root || root.tagName.toLowerCase()!=='svg') throw new Error('Not an SVG file.');
  const raw=svgCollectShapes(root);
  if(!raw.length) throw new Error('No drawable paths found in this SVG.');
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for(const s of raw) for(const sp of s.polys) for(const p of sp.poly){
    if(p.x<minX)minX=p.x; if(p.y<minY)minY=p.y;
    if(p.x>maxX)maxX=p.x; if(p.y>maxY)maxY=p.y;
  }
  if(!isFinite(minX)){ minX=0;minY=0;maxX=1;maxY=1; }
  const unitW=Math.max(1,maxX-minX), unitH=Math.max(1,maxY-minY);
  // Normalise the collected groups (bbox to 0,0). `groups` keeps each shape's
  // inner subpaths together so holes / winding survive the fill step.
  const groups: SvgGroup[]=[];
  for(const s of raw){
    const polys: SubPath[]=[];
    for(const s2 of s.polys){
      const out: Path=[];
      for(const p of s2.poly){
        const q={x:p.x-minX, y:p.y-minY};
        const last=out[out.length-1];
        if(!last||Math.abs(last.x-q.x)>1e-6||Math.abs(last.y-q.y)>1e-6) out.push(q);
      }
      if(out.length>=2) polys.push({poly:out, closed:s2.closed});
    }
    if(polys.length) groups.push({dark:s.dark, filled:s.filled, lab:s.lab, lettering:s.lettering, polys});
  }
  if(!groups.length) throw new Error('No drawable paths found in this SVG.');
  // Drop duplicate contours. SVGs often carry the same outline twice (e.g. a
  // filled shape plus a stroked copy on top, or a path echoed in a <use>),
  // which would otherwise plot as a double line. Match by start point, end
  // point and total length, ignoring tiny coordinate noise.
  const kept: {line: Path; len: number}[]=[], near=(p: Point, q: Point)=>Math.abs(p.x-q.x)<=0.05 && Math.abs(p.y-q.y)<=0.05;
  for(const {poly:line} of groups.flatMap(g=>g.polys)){
    const len=pathLen(line);
    if(!kept.some(k=>Math.abs(len-k.len)<=0.15 && near(line[0],k.line[0]) && near(line.at(-1)!,k.line.at(-1)!))) kept.push({line, len});
  }
  const letters = new Set(groups.flatMap(g=>g.lettering ? g.polys.map(s=>s.poly) : []));
  return {name, strokes:kept.map(k=>k.line), letters, groups, unitW, unitH, mmH:unitH*svgMmPerUnit(root)};
}
// Real size of one drawing unit, for files that give their width in mm, cm or in. 0 when unknown.
function svgMmPerUnit(root: Element): number {
  const m=/^\s*([\d.]+)\s*(mm|cm|in)\s*$/i.exec(root.getAttribute('width')||'');
  const vbW=parseFloat((root.getAttribute('viewBox')||'').trim().split(/[\s,]+/)[2]);
  return m && vbW>0 ? Number(m[1])*{mm:1,cm:10,in:25.4}[m[2].toLowerCase() as 'mm' | 'cm' | 'in']/vbW : 0;
}
