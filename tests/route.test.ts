// Checks the pen route planner
import assert from 'node:assert';
import {test} from 'node:test';
import type {Path, Point} from '../src/lib/geometry.ts';
import {routeStrokes} from '../src/plot/route.ts';

type Line = [x: number, y: number][];
const route = (strokes: Line[], gap = 0.5) => routeStrokes(strokes.map(s=>s.map(([x,y])=>({x,y}))), {x:0,y:0}, gap);
const toSegment = (p: Point, a: Point, b: Point)=>{
  const dx=b.x-a.x, dy=b.y-a.y, t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));
  return Math.hypot(p.x-a.x-t*dx, p.y-a.y-t*dy);
};
function assertDrawn(strokes: Line[], paths: Path[]): void { // every point of every stroke is on some path
  for(const s of strokes) for(let k=1;k<s.length;k++) for(let t=0;t<=1;t+=0.05){
    const p={x:s[k-1][0]+(s[k][0]-s[k-1][0])*t, y:s[k-1][1]+(s[k][1]-s[k-1][1])*t};
    assert(paths.some(q=>q.some((b,i)=>i && toSegment(p,q[i-1],b)<0.05)), `not drawn: ${p.x}, ${p.y}`);
  }
}
const check = (name: string, strokes: Line[], lifts: number, gap?: number)=>test(name, ()=>{
  const paths=route(strokes, gap);
  assertDrawn(strokes, paths);
  assert.equal(paths.length, lifts);
});
test('a single line is drawn once', ()=>assert.deepEqual(route([[[0,0],[5,0]]]).map(p=>p.length), [2]));
check('an end near the middle of a line', [[[0,0],[50,0]],[[20,0.3],[20,5]]], 1);
check('a comb: goes back over its short teeth', [[[0,0],[50,0]],...[10,20,30,40].map((x): Line=>[[x,0.2],[x,4]])], 1);
check('long branches are not drawn twice', [[[0,0],[100,0]],[[50,0],[50,60]]], 2);
check('a loop touching a line', [[[0,0],[50,0]],[[20,0],[25,5],[30,3],[20,0]]], 1);
check('gaps wider than the setting stay open', [[[0,0],[5,0]],[[5.6,0],[9,0]]], 2);
check('a gap of 0 joins nothing', [[[0,0],[5,0]],[[5,0],[9,0]]], 2, 0);
check('dots stay dots', [[[0,0],[0.05,0]],[[0.3,0],[0.35,0]]], 2);
test('shuffled parallel lines are drawn in order, 1 mm of travel between neighbours', ()=>{
  const rows = Array.from({length:40},(_,i)=>(i*17)%40).map((y): Line=>[[0,y],[30,y]]), order = route(rows);
  assertDrawn(rows, order);
  assert.equal(order.length, 40);
  const travel = order.slice(1).reduce((t,s,i)=>{ const e = order[i].at(-1)!; return t+Math.hypot(s[0].x-e.x,s[0].y-e.y); },0);
  assert(travel<39.01, `travel ${travel}`);
});
test('random lines, many of them crossing or touching, are all drawn', ()=>{
  let seed = 1; const rnd = ()=>(seed=seed*16807%2147483647)/2147483647;
  for(let round=0;round<30;round++){
    const strokes = Array.from({length:60},()=>{ let x=rnd()*40, y=rnd()*40; return Array.from({length:2+Math.floor(rnd()*4)},(): Line[number]=>[x+=rnd()*8-4,y+=rnd()*8-4]); });
    assertDrawn(strokes, route(strokes));
  }
});
check('going back stops at 5 mm', [[[0,0],[50,0]],[[25,0],[25,6]]], 2);
