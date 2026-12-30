/* ================= TEST DRAWINGS ================= */
import type {Path, Point} from '../lib/geometry.ts';
import {makeItem, type Item, type Speed} from '../plot/items.ts';
import type {PenName} from '../plot/pens.ts';
import {downStroke} from '../plot/route.ts';
import SHEET_FONT from '../../drawings/lib/font.json' with {type:'json'};
import TEST_FONTS from './test-fonts.json' with {type:'json'}; // EMS Tech and EMS Nixish: see drawings/lib/OFL.txt

const P = (x: number, y: number): Point => ({x,y});
// A page that shows pen play: shapes drawn twice with long moves in between, and lines
// drawn in every direction. Stroke order and direction are the test, so keepOrder
// stops generateGCode from reordering or joining them. 1 unit = 1 mm, y points down.
export function buildPenTestItems(): Item[] {
  const rev=<T>(list: T[])=>list.toReversed();
  const polar=(cx: number, cy: number, r: number, deg: number)=>P(cx+r*Math.cos(deg*Math.PI/180), cy+r*Math.sin(deg*Math.PI/180));
  const ring=(cx: number, cy: number, r: number, n: number, start=-90, r2=r)=>Array.from({length:n+1},(_,i)=>polar(cx,cy,i%2?r2:r,start+i*360/n));
  const shapes=(cy: number)=>[ring(18,cy,13,4,-135), ring(46,cy,10,90), ring(74,cy,11,3), ring(102,cy,11,10,-90,5)];
  const frame=[P(0,0),P(120,0),P(120,120),P(0,120),P(0,0)];
  const same=shapes(17), opposite=shapes(46);
  // Full lines through one point, every 15 degrees, alternating direction
  const star=Array.from({length:12},(_,i)=>{ const a=i*15+(i%2?180:0); return [polar(24,82,18,a),polar(24,82,18,a+180)]; });
  // Spokes that must start and stop exactly on two circles, alternately outward and inward
  const spokes=Array.from({length:24},(_,i)=>{ const l=[polar(66,82,8,i*15),polar(66,82,18,i*15)]; return i%2?rev(l):l; });
  // Lines made of two halves that arrive at the middle from opposite sides
  const halvesA: Path[]=[], halvesB: Path[]=[];
  for(let i=0;i<5;i++){
    const x=92+i*5, y=88+i*3;
    halvesA.push([P(x,64),P(x,74)],[P(92,y),P(102,y)]);
    halvesB.push([P(x,84),P(x,74)],[P(112,y),P(102,y)]);
  }
  // Line pairs from 2 mm down to 0.4 mm apart
  const gaps: Path[]=[]; let gx=8;
  for(const g of [2,1.5,1,0.8,0.6,0.4]){ gaps.push([P(gx,106),P(gx,115)],[P(gx+g,115),P(gx+g,106)]); gx+=g+6; }
  const wave=Array.from({length:97},(_,i)=>P(64+i*0.5, 110.5+4*Math.sin(i*Math.PI/8)));
  const paths=[
    frame, ...same, ...opposite,             // first pass
    ...star, ...gaps, ...halvesA, ring(66,82,8,72),
    ...rev(same),                            // second pass, same direction
    ...spokes, wave, ring(66,82,18,120), ...halvesB,
    ...opposite.map(line=>rev(line)),                    // second pass, opposite direction
    rev(wave), frame,
  ];
  const frameMm={unitW:236, unitH:120}, letters=new Set(testLetters(126));
  return [makeItem('Precision test: lettering', {paths:[...letters], letters, ...frameMm}, 236, 120),
    makeItem('Precision test: play', {paths, ...frameMm}, 236, 120, {keepOrder:true})];
}
// The same words in heights from 1.5 to 4 mm, to find the smallest readable size of each font. A letter is 7 units high.
type Glyphs = Record<string, {w: number; strokes: Path[]}>;
const FONTS: Glyphs[]=[SHEET_FONT, TEST_FONTS.Tech, TEST_FONTS.Nixish];
function testLetters(x0: number): Path[] {
  return FONTS.flatMap((glyphs,f)=>{
    let y=f*42;
    return [1.5,2,2.5,3,4].flatMap(size=>{
      y+=size;
      const line=writeLine(glyphs, `${size.toFixed(1)}  B8 PLAN 6.07 WHEEL 3S`, x0, y, size);
      y+=3;
      return line;
    });
  });
}
function writeLine(glyphs: Glyphs, text: string, x: number, base: number, size: number): Path[] {
  const k=size/7;
  return [...text].flatMap(ch=>{ // spaced as on the sheets of drawings/generate.py
    const {w, strokes}=glyphs[ch], at=x;
    x+=(w+0.5)*k;
    return strokes.filter(s=>s.length>1).map(s=>s.map(p=>P(at+p.x*k, base+(p.y-7)*k)));
  });
}

// The same shapes and words in 16 blocks: faster to the right, with more acceleration downwards. The values above each block
// are drawn at that speed too. 1 unit = 1 mm, y points down.
export function buildSpeedTestItems(): Item[] {
  const W=232, H=187, speeds=new Map<Path, Speed>();
  const FEEDS=[3000,6000,9000,12000];
  [2000,4000,6000,8000].forEach((accel,row)=>(row%2 ? FEEDS.toReversed() : FEEDS).forEach(feed=>{ // to the right, then back
    const x=FEEDS.indexOf(feed)*60, y=row*49, speed={feed, accel}, at=(points: number[][])=>points.map(([px,py])=>P(x+px,y+py));
    const round=(cx: number, r: number, n: number, r2=r)=>at(Array.from({length:n+1},(_,i)=>{ const a=2*Math.PI*i/n-Math.PI/2, d=i%2?r2:r; return [cx+d*Math.cos(a),13+d*Math.sin(a)]; }));
    for(const s of [
      ...writeLine(SHEET_FONT, `${feed} mm/min  ${accel} mm/s²`, x, y+2.5, 2.5).map(downStroke),
      at([[0,6],[14,6],[14,20],[0,20],[0,6]]), round(26,7,72), round(44,7.5,10,3.2),
      ...writeLine(SHEET_FONT, 'B8 PLAN 6.07 WHEEL 3S', x, y+25.5, 2.5).map(downStroke),
      at(Array.from({length:14},(_,i)=>[i*4,i%2?36:29])), // sharp corners
      at([[0,38],[52,38]]), at([[52,39],[0,39]]),         // long enough to reach full speed
    ]) speeds.set(s, speed);
  }));
  return [makeItem('Speed test', {paths:[...speeds.keys()], unitW:W, unitH:H}, W, H, {keepOrder:true, speeds})];
}

// Measures how far each pen lands from the black one, like a vernier caliper. Black draws ticks every 5 mm, the
// other pen ticks every 4.9 mm against them, so the black tick that a coloured tick meets, counted from the long
// middle one, is that pen's shift in 0.1 mm steps. Past 1 mm nothing lines up, and only from 4 mm on can a
// wrong tick match: closer ticks (2.5 mm) once gave a believable but wrong value. One scale per pen for X, one for Y. 1 unit = 1 mm, y points down.
const ALIGN_PENS: PenName[] = ['Orange 54','Green 36','Carmine 48','Ultramarine 32','Lilac 58'];
export function buildAlignmentItems(): Item[] {
  const W=188, H=110;
  const rowY=(k: number)=>7+k*14, colX=(k: number)=>124+k*14, midX=57, midY=55; // where the two sets of ticks meet, and the long ticks
  const ticks=(k: number, pitch: number, side: 1 | -1)=>{ // side -1: above and left of the meeting line, 1: below and right of it
    const forX: Path[]=[], forY: Path[]=[];
    for(let i=-10;i<=10;i++){
      const near=side*0.4, far=near+side*(i===0 ? 6 : i%5===0 ? 5 : 3.5);
      forX.push([P(midX+i*pitch,rowY(k)+far),P(midX+i*pitch,rowY(k)+near)]);
      forY.push([P(colX(k)+far,midY+i*pitch),P(colX(k)+near,midY+i*pitch)]);
    }
    return {forX, forY};
  };
  const minus=(x: number, y: number): Path[]=>[[P(x-1.2,y),P(x+1.2,y)]], plus=(x: number, y: number): Path[]=>[...minus(x,y),[P(x,y-1.2),P(x,y+1.2)]];
  // Every pen draws the ticks in the same order, so that play in the holder moves them the same way; each sign is drawn on the way.
  const black=[
    ...ALIGN_PENS.flatMap((_,k)=>[...minus(3,rowY(k)),...ticks(k,5,1).forX,...plus(111,rowY(k))]),
    ...ALIGN_PENS.flatMap((_,k)=>[...plus(colX(k),1.5),...ticks(k,5,1).forY,...minus(colX(k),108.5)]),
  ];
  const layer=(pen: PenName, paths: Path[])=>makeItem('Alignment: '+pen, {paths, unitW:W, unitH:H}, W, H, {pen, keepOrder:true});
  return [...ALIGN_PENS.map((name,k)=>{ const {forX, forY}=ticks(k,4.9,-1); return layer(name, [...forX,...forY]); }), layer('Black 46', black)];
}
