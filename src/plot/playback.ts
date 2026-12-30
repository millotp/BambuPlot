/* ================= WHERE THE PEN IS AT A TIME ================= */
import type {Move, Toolpath} from './gcode-parse.ts';
import type {Point} from '../lib/geometry.ts';

// The first move that ends at or after a time, in seconds, and the nozzle's place in it
export function positionAt({moves, cum}: Toolpath, time: number): {index: number; move: Move; at: Point} {
  let lo = 0, hi = cum.length-1;
  while(lo<hi){
    const mid = (lo+hi)>>1;
    if(cum[mid]>=time) hi = mid; else lo = mid+1;
  }
  const move = moves[lo], {from, to, dur} = move, part = dur ? Math.min(1, Math.max(0, 1-(cum[lo]-time)/dur)) : 1;
  return {index:lo, move, at:{x:from.x+(to.x-from.x)*part, y:from.y+(to.y-from.y)*part}};
}
// Where the line at a time ends, and where the one before it ended
export const nextStop = ({cum, total}: Toolpath, time: number): number => cum.find(end=>end>time+1e-9) ?? total;
export const previousStop = ({cum}: Toolpath, time: number): number => cum.findLast(end=>end<time-1e-9) ?? 0;
