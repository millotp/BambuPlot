/* ================= READING G-CODE BACK =================
   The views and the time estimates use the text of the file itself, so they show what the printer will run. */
import {dist, type Point} from '../lib/geometry.ts';
import {PENS, type PenName} from './pens.ts';

export interface Move {
  type: 'rapid' | 'line' | 'dwell'; // dwell: the pen stays where it is, for a wait or a height change
  pen: PenName | undefined;         // none while the first pen is fitted
  from: Point; to: Point;           // nozzle positions
  z: number;                        // nozzle height at the start
  dur: number;                      // seconds
  line: number;                     // in the text, from 1
}
export interface Toolpath { moves: Move[]; cum: number[]; total: number } // cum: seconds at the end of each move

// The printer slows down for corners and needs a distance to reach its speed, which decides the time of a drawing made
// of short lines. These are the A1's limits in Bambu Studio's profile: the jump in speed it takes without slowing down
// (mm/s, for X, Y and Z), and the acceleration of Z and of X and Y before the file sets one (mm/s2).
const JERK = [9,9,3], Z_ACCEL = 1500, FIRST_ACCEL = 6000;
interface Step { move: Move; length: number; speed: number; accel: number; dir: number[] }
// Sets the duration of moves that follow each other without a stop
function timeSteps(steps: Step[]): void {
  const speeds = new Array<number>(steps.length+1).fill(0); // where two steps meet
  for(let i=1;i<steps.length;i++){
    const a = steps[i-1], b = steps[i], speed = Math.min(a.speed, b.speed);
    speeds[i] = speed*Math.min(1, ...JERK.map((most,k)=>most/(Math.abs(a.dir[k]-b.dir[k])*speed)));
  }
  const reach = (speed: number, {accel, length}: Step)=>Math.sqrt(speed**2+2*accel*length);
  for(let i=steps.length-1;i>=0;i--) speeds[i] = Math.min(speeds[i], reach(speeds[i+1], steps[i]));
  steps.forEach((step,i)=>{
    const {length, speed, accel} = step, from = speeds[i], to = speeds[i+1] = Math.min(speeds[i+1], reach(from, step));
    const top = Math.min(speed, Math.sqrt((2*accel*length+from**2+to**2)/2));
    const level = Math.max(0, length-(2*top**2-from**2-to**2)/(2*accel));
    step.move.dur = (2*top-from-to)/accel+level/top;
  });
}

export function parseGcode(text: string): Toolpath {
  const moves: Move[] = [];
  let steps: Step[] = [], accel = FIRST_ACCEL;
  const stop = ()=>{ timeSteps(steps); steps = []; };
  let at: Point = {x:0,y:0}, z = 0, feed = 0, rapid = true, pen: PenName | undefined;
  text.split('\n').forEach((full,i)=>{
    const penLine = /^; --- pen \d+ of \d+: (.+) ---$/.exec(full);
    if(penLine && penLine[1] in PENS) pen = penLine[1] as PenName;
    else if(full==='; --- pen change ---') pen = undefined;
    const code = full.split(';')[0].trim(), wait = /^(G4|M400)\b/.test(code);
    if(code.startsWith('M204')) accel = Number(code.split('S')[1]);
    // Other machine commands use the same letters for other things: M18 X Y Z names motors, M1006 F a note's length.
    if(!code || (code.startsWith('M') && !wait)) return;
    const v: Partial<Record<string, number>> = {};
    for(const [,letter,value] of code.matchAll(/([A-Z])([-+]?[\d.]+)/g)) v[letter] = Number(value);
    const add = (type: Move['type'], dur: number, to = at)=>{ const move = {type, pen, from:at, to, z, dur, line:i+1}; moves.push(move); return move; };
    const travel = (type: Move['type'], length: number, most: number, dir: number[], to = at)=>{
      const move = add(type, 0, to);
      if(length>0 && feed>0) steps.push({move, length, speed:feed/60, accel:most, dir});
    };
    if(wait){
      stop();
      const ms = v.P ?? (v.S ?? 0)*1000;
      if(ms>0 && ms<5000) add('dwell', ms/1000); // longer waits are for a person: not part of the drawing
      return;
    }
    feed = v.F ?? feed;
    if(v.G===28){ stop(); at = {x:0,y:0}; z = 0; return; }
    if(v.G===0 || v.G===1) rapid = v.G===0;
    if(v.Z!==undefined){
      if(v.Z!==z) travel('dwell', Math.abs(v.Z-z), Math.min(accel, Z_ACCEL), [0,0,Math.sign(v.Z-z)]);
      z = v.Z;
    }
    if(v.X===undefined && v.Y===undefined) return;
    const to = {x:v.X ?? at.x, y:v.Y ?? at.y};
    const length = dist(at,to);
    travel(rapid ? 'rapid' : 'line', length, accel, [(to.x-at.x)/length, (to.y-at.y)/length, 0], to);
    at = to;
  });
  stop();
  let total = 0;
  const cum = moves.map(m=>total += m.dur);
  return {moves, cum, total};
}
