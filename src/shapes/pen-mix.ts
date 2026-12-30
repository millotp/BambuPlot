/* ================= MIXING PENS =================
   Spaced lines let the paper or a second pen show through, so a few pens give many colours: pink is red lines
   with paper in between, orange is red over yellow. */
import {BLACK, hexRgb, PEN_NAMES, PEN_TIP_MM, PENS, rgbLab, type Lab, type PenName} from '../plot/pens.ts';
import {PX_PER_MM} from './fills.ts';

export const SPACINGS = [5, 9, 20]; // px between the lines: solid, half, light. Half is close enough for the pen to stay down
export interface Coat { pen: PenName; spacing: number }
interface Mix { coats: Coat[]; pens: number; lab: Lab; hue: number; mud: boolean } // pens: one bit each

const toLight = (v: number)=>{ v/=255; return v<=0.04045 ? v/12.92 : ((v+0.055)/1.055)**2.4; };
const toByte = (v: number)=>255*(v<=0.0031308 ? v*12.92 : 1.055*v**(1/2.4)-0.055);
const chroma = (c: Lab)=>Math.hypot(c[1], c[2]), hueOf = (c: Lab)=>Math.atan2(c[2], c[1]);

function mix(coats: Coat[]): Mix {
  const light = [1,1,1];
  for(const {pen, spacing} of coats){
    const covered = Math.min(1, PEN_TIP_MM*PX_PER_MM/spacing);
    hexRgb(PENS[pen]).forEach((v,i)=>{ light[i] *= 1-covered+covered*toLight(v); });
  }
  const lab = rgbLab(toByte(light[0]), toByte(light[1]), toByte(light[2]));
  const inks = coats.filter(c=>c.pen!==BLACK).map(c=>hueOf(rgbLab(...hexRgb(PENS[c.pen]))));
  return {coats, lab, hue:hueOf(lab), pens:coats.reduce((bits,c)=>bits|1<<PEN_NAMES.indexOf(c.pen), 0), mud:inks.length===2 && Math.cos(inks[0]-inks[1])<0};
}
const single = PEN_NAMES.flatMap(pen=>SPACINGS.map(spacing=>({pen, spacing})));
const MIXES = [mix([]), ...single.map(c=>mix([c])), ...single.flatMap((a,i)=>single.slice(i+1)
  .filter(b=>b.pen!==a.pen && (a.spacing>SPACINGS[0] || b.spacing>SPACINGS[0])).map(b=>mix([a,b])))];
const GREY = 9; // colours with less chroma count as grey

// How badly a mix suits a colour; Infinity when it must not be used
function misfit(c: Lab, m: Mix): number {
  const black = m.coats.some(k=>k.pen===BLACK), tints = m.coats.length-Number(black), tint = chroma(c);
  if(tint<GREY){
    if(tints || (c[0]>80 && black)) return Infinity; // a tint shows in grey, and light grey looks cleaner as paper
    return Math.abs(c[0]-m.lab[0]);
  }
  const brown = tint<30 && c[0]<60 && c[1]>-6 && c[2]>0;
  if(black && c[0]>32 && !brown) return Infinity; // black dirties a colour
  const vivid = 1.3, turn = m.coats.length ? 1-Math.cos(m.hue-hueOf(c)) : 0;
  return Math.hypot(0.8*(c[0]-m.lab[0]), 1.2*(vivid*c[1]-m.lab[1]), 1.2*(vivid*c[2]-m.lab[2])) + 12*turn + 1.5*m.coats.length + (tints===2 ? 4 : 0) + (m.mud ? 8 : 0);
}
// The coats for each colour, from black and the n-1 other pens that together suit all the colours best
export function mixPens(colors: {lab: Lab; area: number}[], n: number): Coat[][] {
  const black = 1<<PEN_NAMES.indexOf(BLACK), others = PEN_NAMES.flatMap((name,i)=>name===BLACK ? [] : [1<<i]);
  // The best mix of each colour for every set of one or two pens; a larger set is as good as its best pair
  const best = colors.map(({lab})=>{
    const by = new Map<number, {mix: Mix; cost: number}>();
    for(const m of MIXES){ const cost = misfit(lab, m), known = by.get(m.pens); if(!known || cost<known.cost) by.set(m.pens, {mix:m, cost}); }
    return [...by].filter(([,b])=>b.cost<Infinity);
  });
  const suited = (i: number, set: number)=>best[i].reduce((a,b)=>(b[0]&~set)===0 && b[1].cost<a.cost ? b[1] : a, {mix:MIXES[0], cost:1000});
  let chosen = black, least = Infinity;
  const pick = (from: number, left: number, set: number): void => {
    if(!left){
      const total = colors.reduce((t,c,i)=>t+c.area*suited(i,set).cost, 0);
      if(total<least){ least = total; chosen = set; }
      return;
    }
    for(let k=from;k<=others.length-left;k++) pick(k+1, left-1, set|others[k]);
  };
  pick(0, n-1, black);
  return colors.map((_,i)=>suited(i, chosen).mix.coats);
}
