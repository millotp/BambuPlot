/* ================= CARTOON =================
   Turns a photo into flat areas of mixed pen colours, with black outlines between them and the dark details on top. */
import {PEN_NAMES, rgbLab, BLACK, type Lab, type PenName} from '../plot/pens.ts';
import {makeItem, type Item} from '../plot/items.ts';
import type {Drawing} from '../lib/geometry.ts';
import {fillPicture, rasterSize} from './fills.ts';
import {mixPens, SPACINGS} from './pen-mix.ts';
import {blurPlane, inTurn, potraceOptions, readPicture, runPotrace, type Picture} from './trace.ts';

const COLORS = 14;       // flat colours the photo is reduced to
const OUTLINE_FROM = 20; // difference in colour that gets a black line
const ANGLES = [45, 135, 0, 90, 20, 110]; // of the lines, one per pen, so that two pens cross
interface Area { path: Path2D; spacing: number }

export const cartoonLayers = (img: Picture, settings: {name: string; pens: number; simplify: number; heightMm: number}) => inTurn(()=>draw(img, settings));

async function draw(img: Picture, {name, pens, simplify, heightMm}: {name: string; pens: number; simplify: number; heightMm: number}): Promise<Item[]> {
  const {w, h, px, unit} = readPicture(img), n = w*h;
  const L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n), paper = new Uint8Array(n);
  for(let i=0;i<n;i++){
    if(px[i*4+3]<128){ paper[i] = 1; L[i] = 100; continue; }
    [L[i],A[i],B[i]] = rgbLab(px[i*4],px[i*4+1],px[i*4+2]);
  }
  stretch(L, paper);

  // Flat colours. The areas are smoothed, not the colours: blurring red into blue would add a purple rim.
  const palette = mainColors(L, A, B, paper);
  if(!palette.length) throw new Error('Nothing to draw: the picture is empty.');
  const own = new Int8Array(n).fill(-1), label = new Int8Array(n).fill(-1), best = new Float32Array(n);
  for(let i=0;i<n;i++) if(!paper[i]) own[i] = nearest(palette, L[i], A[i], B[i]);
  const smooth = Math.max(1.5, 0.08*simplify*simplify)*unit, votes = new Float32Array(n);
  for(let k=-1;k<palette.length;k++){
    for(let i=0;i<n;i++) votes[i] = own[i]===k ? 1 : 0;
    blurPlane(votes, w, h, smooth);
    for(let i=0;i<n;i++) if(votes[i]>best[i]){ best[i] = votes[i]; label[i] = k; }
  }
  mergeSpecks(label, w, h, (2+40*simplify*simplify)*unit*unit);

  const area = palette.map(()=>0);
  for(const k of label) if(k>=0) area[k]++;
  const coats = mixPens(palette.map((lab,i)=>({lab, area:area[i]})), pens);

  // What the black pen draws solid: outlines, dark details and black areas. The fill goes along both sides of an
  // outline, so it is kept thin enough for the two lines to touch on a full sheet.
  const ink = darkDetails(L, A, B, paper, w, h, unit, simplify), differ = (a: number, b: number)=>
    a!==b && (a<0 || b<0 || Math.hypot(...palette[a].map((v,i)=>v-palette[b][i]))>OUTLINE_FROM);
  const r = Math.max(1, unit), reach = Math.ceil(r);
  const dot = (x: number, y: number)=>{
    for(let dy=-reach;dy<=reach;dy++) for(let dx=-reach;dx<=reach;dx++)
      if(dx*dx+dy*dy<=r*r && x+dx>=0 && x+dx<w && y+dy>=0 && y+dy<h) ink[(y+dy)*w+x+dx] = 1;
  };
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){
    const i = y*w+x;
    if((x+1<w && differ(label[i], label[i+1])) || (y+1<h && differ(label[i], label[i+w]))) dot(x, y);
  }
  const opts = potraceOptions(simplify, unit), fine = {...opts, turdsize:20*unit*unit, alphamax:1};
  const layers = new Map<PenName, Area[]>();
  for(const pen of PEN_NAMES) for(const spacing of SPACINGS){
    const used = coats.map(list=>list.some(c=>c.pen===pen && c.spacing===spacing)), solid = pen===BLACK && spacing===SPACINGS[0];
    if(!solid && !used.includes(true)) continue;
    const d = await runPotrace(Uint8Array.from(label, (k,i)=>(k>=0 && used[k]) || (solid && ink[i]) ? 1 : 0), w, h, solid ? fine : opts);
    if(!d) continue;
    const areas = layers.get(pen) ?? [];
    areas.push({path:new Path2D(d), spacing});
    layers.set(pen, areas);
  }
  const width = heightMm*w/h;
  const items = [...layers].map(([pen,areas], k)=>{
    const redraw = (_: number, height: number)=>fillAreas(areas, w, h, height, ANGLES[k%ANGLES.length]);
    return makeItem(`${pen}: ${name}`, redraw(width, heightMm), width, heightMm, {pen, redraw});
  }).filter(item=>item.paths.length);
  if(!items.length) throw new Error('Nothing to draw: the picture is all white.');
  return items;
}
function fillAreas(areas: Area[], w: number, h: number, heightMm: number, angle: number): Drawing {
  const size = rasterSize(w/h, heightMm);
  const paths = areas.flatMap(({path,spacing})=>fillPicture(ctx=>{
    ctx.scale(size.w/w, size.h/h);
    ctx.fill(path, 'evenodd'); // Potrace relies on even-odd for holes
  }, size.w, size.h, {density:spacing, angle:spacing===SPACINGS[0] ? 'contour' : angle, cross:false}).paths);
  return {paths, unitW:size.w, unitH:size.h};
}

// Uses the full range from black to white, so that a dull photo gets clear colours and its light parts stay paper
function stretch(L: Float32Array, paper: Uint8Array): void {
  const sorted = L.filter((_,i)=>!paper[i] && i%7===0).sort();
  if(!sorted.length) return;
  const low = Math.min(30, sorted[Math.floor(sorted.length*0.01)]), high = Math.max(60, sorted[Math.floor(sorted.length*0.97)]);
  for(let i=0;i<L.length;i++) L[i] = 12+88*Math.min(1, Math.max(0, (L[i]-low)/(high-low)));
}
const apart = (c: Lab, l: number, a: number, b: number)=>(c[0]-l)**2+1.7*((c[1]-a)**2+(c[2]-b)**2);
function nearest(colors: Lab[], l: number, a: number, b: number): number {
  let best = 0, least = Infinity;
  for(let k=0;k<colors.length;k++){ const d = apart(colors[k], l, a, b); if(d<least){ least = d; best = k; } }
  return best;
}
// k-means on a sample. It starts from the colours furthest from each other, so the same photo always gives the same result.
function mainColors(L: Float32Array, A: Float32Array, B: Float32Array, paper: Uint8Array): Lab[] {
  const sample: Lab[] = [], step = Math.max(1, Math.floor(L.length/6000));
  for(let i=0;i<L.length;i+=step) if(!paper[i]) sample.push([L[i],A[i],B[i]]);
  if(!sample.length) return [];
  let colors: Lab[] = [sample[0]];
  const far = sample.map(()=>Infinity);
  while(colors.length<Math.min(COLORS, sample.length)){
    const last = colors.at(-1)!;
    let next = 0;
    sample.forEach((c,i)=>{ far[i] = Math.min(far[i], apart(last, ...c)); if(far[i]>far[next]) next = i; });
    colors.push(sample[next]);
  }
  for(let round=0;round<25;round++){
    const sums = colors.map(()=>[0,0,0,0]);
    for(const c of sample){ const s = sums[nearest(colors, ...c)]; s[0] += c[0]; s[1] += c[1]; s[2] += c[2]; s[3]++; }
    colors = colors.map((c,k)=>sums[k][3] ? [sums[k][0]/sums[k][3], sums[k][1]/sums[k][3], sums[k][2]/sums[k][3]] : c);
  }
  return colors;
}
// The connected pixels of each value: calls back with their indexes
function eachBlob(map: ArrayLike<number>, w: number, h: number, found: (blob: number[]) => void): void {
  const seen = new Uint8Array(w*h);
  for(let start=0;start<seen.length;start++){
    if(seen[start]) continue;
    const blob = [start];
    seen[start] = 1;
    for(let k=0;k<blob.length;k++) around(blob[k], w, h, j=>{ if(!seen[j] && map[j]===map[start]){ seen[j] = 1; blob.push(j); } });
    found(blob);
  }
}
function around(i: number, w: number, h: number, visit: (j: number) => void): void {
  const x = i%w;
  if(x) visit(i-1);
  if(x<w-1) visit(i+1);
  if(i>=w) visit(i-w);
  if(i<w*(h-1)) visit(i+w);
}
// Gives small areas to the ones around them, from their edge inwards
function mergeSpecks(label: Int8Array, w: number, h: number, least: number): void {
  const HOLE = -2, holes: number[] = [];
  eachBlob(label.slice(), w, h, blob=>{ if(blob.length<least) for(const i of blob){ label[i] = HOLE; holes.push(i); } });
  const beside = (i: number)=>{ let v = HOLE; around(i, w, h, j=>{ if(label[j]!==HOLE) v = label[j]; }); return v; };
  let ring = holes.filter(i=>beside(i)!==HOLE);
  while(ring.length){
    const values = ring.map(beside), next = new Set<number>();
    ring.forEach((i,k)=>{ label[i] = values[k]; });
    for(const i of ring) around(i, w, h, j=>{ if(label[j]===HOLE) next.add(j); });
    ring = [...next];
  }
}
// Parts that are dark next to their surroundings: eyes, stripes, lattices. Deep colours are not: they have their own pen.
function darkDetails(L: Float32Array, A: Float32Array, B: Float32Array, paper: Uint8Array, w: number, h: number, unit: number, simplify: number): Uint8Array {
  const near = L.slice(), wide = L.slice();
  blurPlane(near, w, h, (0.8+0.1*simplify)*unit); blurPlane(wide, w, h, 30*unit);
  const ink = Uint8Array.from(near, (v,i)=>!paper[i] && v+2*(v-wide[i])+0.9*Math.hypot(A[i],B[i])<28 ? 1 : 0);
  eachBlob(ink.slice(), w, h, blob=>{ if(ink[blob[0]] && blob.length<(10+10*simplify)*unit*unit) for(const i of blob) ink[i] = 0; });
  return ink;
}
