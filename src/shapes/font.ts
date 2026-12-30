/* ================= BUILT-IN SINGLE-STROKE PLOTTER FONT =================
   Cap height = 0(top) to 7(baseline). Each letter is one or more
   disconnected strokes (the pen lifts between them) so it reads as real
   single-line writing instead of a filled shape. Round letters use true
   parametric arcs (always smooth, at any size); compound-curve letters
   use a Catmull-Rom spline through hand-placed control points; perfectly
   straight strokes (corners, crossbars, spines) are left as exact lines
   so they stay crisp instead of getting rounded off. */
import {arcPts, catmullRomSmooth, type Drawing, type Path} from '../lib/geometry.ts';

interface Glyph { w: number; strokes: Path[] }
export type GlyphVersions = (Glyph | null)[];     // drawn versions of one letter
export type Handwriting = Record<string, GlyphVersions>;
const BUILTIN_FONT_RAW: Record<string, {w: number; strokes: {pts: [number, number][]; smooth: boolean}[]}> = {
  ' ': {w:3.5, strokes:[]},
  'A': {w:6,   strokes:[
    {pts:[[0,7],[3,0],[6,7]], smooth:false},
    {pts:[[1.2,4.4],[4.8,4.4]], smooth:false},
  ]},
  'B': {w:5,   strokes:[
    {pts:[[0,0],[0,7]], smooth:false},
    {pts:arcPts(0,1.75,3.0,1.75,-90,90,18), smooth:false},
    {pts:arcPts(0,5.25,3.0,1.75,-90,90,18), smooth:false},
  ]},
  'C': {w:6,   strokes:[
    {pts:arcPts(3,3.5,2.8,3.2,40,320,30), smooth:false},
  ]},
  'D': {w:5.5, strokes:[
    {pts:[[0,0],[0,7]], smooth:false},
    {pts:arcPts(0,3.5,4.2,3.5,-90,90,22), smooth:false},
  ]},
  'E': {w:5,   strokes:[
    {pts:[[5,0],[0,0],[0,7],[5,7]], smooth:false},
    {pts:[[0,3.5],[4,3.5]], smooth:false},
  ]},
  'F': {w:5,   strokes:[
    {pts:[[0,7],[0,0],[5,0]], smooth:false},
    {pts:[[0,3.5],[4,3.5]], smooth:false},
  ]},
  'G': {w:6,   strokes:[
    {pts:arcPts(3,3.5,2.8,3.2,40,320,30), smooth:false},
    {pts:[[5.15,5.56],[3.2,5.56],[3.2,3.9]], smooth:false},
  ]},
  'H': {w:6,   strokes:[
    {pts:[[0,0],[0,7]], smooth:false},
    {pts:[[6,0],[6,7]], smooth:false},
    {pts:[[0,3.5],[6,3.5]], smooth:false},
  ]},
  'I': {w:2,   strokes:[
    {pts:[[1,0],[1,7]], smooth:false},
  ]},
  'J': {w:4.5, strokes:[
    {pts:[[4,0],[4,5],...arcPts(2.3,5,1.7,1.7,0,140,16).slice(1)], smooth:false},
  ]},
  'K': {w:5.5, strokes:[
    {pts:[[0,0],[0,7]], smooth:false},
    {pts:[[5.5,0],[0,3.7],[5.5,7]], smooth:false},
  ]},
  'L': {w:4.5, strokes:[
    {pts:[[0,0],[0,7],[4.5,7]], smooth:false},
  ]},
  'M': {w:7,   strokes:[
    {pts:[[0,7],[0,0],[3.5,4.8],[7,0],[7,7]], smooth:false},
  ]},
  'N': {w:6,   strokes:[
    {pts:[[0,7],[0,0],[6,7],[6,0]], smooth:false},
  ]},
  'O': {w:6,   strokes:[
    {pts:arcPts(3,3.5,3,3.5,0,360,32), smooth:false},
  ]},
  'P': {w:5,   strokes:[
    {pts:[[0,7],[0,0]], smooth:false},
    {pts:arcPts(0,1.9,3.3,1.9,-90,90,18), smooth:false},
  ]},
  'Q': {w:6,   strokes:[
    {pts:arcPts(3,3.5,3,3.5,0,360,32), smooth:false},
    {pts:[[3.8,5.2],[6.5,8]], smooth:false},
  ]},
  'R': {w:5.5, strokes:[
    {pts:[[0,7],[0,0]], smooth:false},
    {pts:arcPts(0,1.9,3.3,1.9,-90,90,18), smooth:false},
    {pts:[[2.2,3.7],[5.5,7]], smooth:false},
  ]},
  'S': {w:5,   strokes:[
    {pts:[[4.8,1.4],[3,0.2],[1,0.6],[0.4,1.8],[1.2,2.8],[3.6,3.6],[4.6,4.6],[4.2,6],[2.4,6.9],[0.3,6.2]], smooth:true},
  ]},
  'T': {w:5.5, strokes:[
    {pts:[[0,0],[5.5,0]], smooth:false},
    {pts:[[2.75,0],[2.75,7]], smooth:false},
  ]},
  'U': {w:6,   strokes:[
    {pts:[[0,0],[0,4.8],[1.2,6.6],[3,7],[4.8,6.6],[6,4.8],[6,0]], smooth:true},
  ]},
  'V': {w:6,   strokes:[
    {pts:[[0,0],[3,7],[6,0]], smooth:false},
  ]},
  'W': {w:8,   strokes:[
    {pts:[[0,0],[1.8,7],[4,2],[6.2,7],[8,0]], smooth:false},
  ]},
  'X': {w:5.5, strokes:[
    {pts:[[0,0],[5.5,7]], smooth:false},
    {pts:[[5.5,0],[0,7]], smooth:false},
  ]},
  'Y': {w:5.5, strokes:[
    {pts:[[0,0],[2.75,3.6],[2.75,7]], smooth:false},
    {pts:[[5.5,0],[2.75,3.6]], smooth:false},
  ]},
  'Z': {w:5.5, strokes:[
    {pts:[[0,0],[5.5,0],[0,7],[5.5,7]], smooth:false},
  ]},
  '0': {w:5.5, strokes:[
    {pts:arcPts(2.75,3.5,2.75,3.5,0,360,32), smooth:false},
  ]},
  '1': {w:3,   strokes:[
    {pts:[[0.5,1.4],[1.8,0],[1.8,7]], smooth:false},
    {pts:[[0.6,7],[3,7]], smooth:false},
  ]},
  '2': {w:5,   strokes:[
    {pts:[[0.4,1.8],[1.4,0.3],[3.4,0],[4.6,1.2],[4.2,2.8],[0.4,6.6]], smooth:true},
    {pts:[[0.4,6.6],[0.2,7],[4.8,7]], smooth:false},
  ]},
  '3': {w:5,   strokes:[
    {pts:[[0.4,1],[2,0],[3.8,0.6],[4.2,2],[2.6,3.4],[4.4,4.6],[4.2,6.2],[2.2,7],[0.3,6]], smooth:true},
  ]},
  '4': {w:5.5, strokes:[
    {pts:[[3.6,0],[0,4.8],[5.2,4.8]], smooth:false},
    {pts:[[3.6,0],[3.6,7]], smooth:false},
  ]},
  '5': {w:5,   strokes:[
    {pts:[[4.6,0],[0.6,0],[0.2,3.2]], smooth:false},
    {pts:[[0.2,3.2],[2.6,2.8],[4.4,3.8],[4.4,6],[2.4,7],[0.3,6.2]], smooth:true},
  ]},
  '6': {w:5.5, strokes:[
    {pts:[[5,1],[3,0],[1,1.2],[0.2,3.6],[0.6,6],[2.6,7],[4.6,6.2],[5,4.4],[3.6,3.2],[1.2,3.6]], smooth:true},
  ]},
  '7': {w:5,   strokes:[
    {pts:[[0,0],[5,0],[1.6,7]], smooth:false},
  ]},
  '8': {w:5,   strokes:[
    {pts:[[2.5,3.4],[0.8,2.6],[0.6,1],[2.5,0],[4.4,1],[4.2,2.6],[2.5,3.4],[0.6,4.4],[0.5,6],[2.5,7],[4.5,6],[4.4,4.4],[2.5,3.4]], smooth:true},
  ]},
  '9': {w:5.5, strokes:[
    {pts:[[0.5,6],[2.5,7],[4.5,5.8],[4.9,3.4],[4.5,1],[2.5,0],[0.9,0.8],[0.5,2.6],[1.9,3.8],[4.3,3.4]], smooth:true},
  ]},
  '.': {w:2,   strokes:[
    {pts:[[1,6.6],[1.3,6.9],[1,7.2],[0.7,6.9],[1,6.6]], smooth:false},
  ]},
  ',': {w:2.5, strokes:[
    {pts:[[1.4,6],[0.7,7.6]], smooth:false},
  ]},
  '!': {w:2,   strokes:[
    {pts:[[1,0],[0.8,4.6]], smooth:false},
    {pts:[[1,6.6],[1.2,6.9],[1,7.2],[0.8,6.9],[1,6.6]], smooth:false},
  ]},
  '?': {w:4.5, strokes:[
    {pts:[[0.4,1.2],[1.4,0.1],[3.2,0],[4.1,1.3],[3.3,2.8],[2.2,3.6],[2.2,4.6]], smooth:true},
    {pts:[[2.1,6.6],[2.4,6.9],[2.1,7.2],[1.8,6.9],[2.1,6.6]], smooth:false},
  ]},
  '\'':{w:1.8, strokes:[
    {pts:[[0.9,0],[0.7,1.6]], smooth:false},
  ]},
  '-': {w:3.5, strokes:[
    {pts:[[0.3,3.8],[3.2,3.8]], smooth:false},
  ]},
  ':': {w:1.8, strokes:[
    {pts:[[0.9,2.2],[1.1,2.4],[0.9,2.6],[0.7,2.4],[0.9,2.2]], smooth:false},
    {pts:[[0.9,5.6],[1.1,5.8],[0.9,6],[0.7,5.8],[0.9,5.6]], smooth:false},
  ]},
};
const BUILTIN_FONT: Record<string, Glyph> = Object.fromEntries(Object.entries(BUILTIN_FONT_RAW).map(([ch,{w,strokes}])=>[ch, {w, strokes:strokes.map(s=>{
  const pts = s.pts.map(([x,y])=>({x,y}));
  return s.smooth ? catmullRomSmooth(pts, 6) : pts;
})}]));
export const HW_CHARSETS = {
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''),
  lower: 'abcdefghijklmnopqrstuvwxyz'.split(''),
  digits:'0123456789'.split(''),
};
export const HW_TOTAL_CHARS = HW_CHARSETS.upper.length + HW_CHARSETS.lower.length + HW_CHARSETS.digits.length;

// Reads saved handwriting. Files from before letters had several versions hold a single glyph per letter.
export function readHandwriting(raw: unknown): Handwriting {
  const out: Handwriting = {};
  if(!raw || typeof raw!=='object') return out;
  for(const [ch,entry] of Object.entries(raw)){
    const versions = [entry].flat().filter(v=>Array.isArray(v?.strokes)) as Glyph[];
    if(versions.length) out[ch] = versions;
  }
  return out;
}

const pick = (versions: GlyphVersions | undefined): Glyph | undefined => {
  const drawn = versions?.filter(v=>v!==null) ?? [];
  return drawn[Math.floor(Math.random()*drawn.length)]; // a random version, so repeated letters don't look identical
};
// Lays out text in glyph units (cap height is 7). With handwriting, letters that were never drawn use the built-in
// font, and each letter and line start is off by a random bit: randomness 0 = none, 1 = normal, 2 = a lot.
export function layoutText(text: string, spacing: number, lineHeight: number, handwriting?: {glyphs: Handwriting; randomness: number}): Drawing {
  const wobble = (max: number)=>handwriting ? (Math.random()*2-1)*max*handwriting.randomness : 0;
  const lines = (handwriting ? text : text.toUpperCase()).split('\n');
  const paths: Path[] = [];
  let unitW = 1;
  lines.forEach((line, li)=>{
    let cx = handwriting ? Math.random()*handwriting.randomness : 0;
    for(const ch of line){
      if(ch===' '){ cx += 3.5; continue; }
      const glyph = (handwriting && pick(handwriting.glyphs[ch])) ?? BUILTIN_FONT[ch.toUpperCase()];
      if(!glyph){ cx += 4; continue; }
      const dy = li*lineHeight+wobble(0.45), dx = cx+wobble(0.3);
      for(const stroke of glyph.strokes) if(stroke.length>1) paths.push(stroke.map(p=>({x:p.x+dx, y:p.y+dy})));
      cx += Math.max(0.5, glyph.w+spacing); // never let letters fully collapse or reverse order
    }
    unitW = Math.max(unitW, cx);
  });
  return {paths, unitW, unitH:Math.max(1, lines.length*lineHeight)};
}
