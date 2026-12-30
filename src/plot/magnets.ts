/* ================= THE MAGNETS THAT HOLD THE PAPER ================= */
import {clamp, dist, SHEET, type Point} from '../lib/geometry.ts';
import {toCanvas} from './gcode.ts';
import type {Move} from './gcode-parse.ts';
import {PEN_OFFSET_Y} from './pens.ts';

const MAGNET_R = 5, MARGIN = 1; // round, against the paper's edges; the pen's tip and the nozzle have a width too
const CLEAR_Z = 10;             // nozzle height, mm, that passes over the magnets; the lifted pen does not
export const ZONE_R = MAGNET_R+MARGIN;
export interface Zone extends Point { part: 'pen' | 'nozzle'; magnet: string } // a disc of ZONE_R

// Where the pen must not go. The nozzle is behind the pen and nearly as low as the magnets are high, so it hits the back ones
// while the pen is well in front of them.
export const MAGNET_ZONES: Zone[] = [true,false].flatMap((left): Zone[]=>{
  const side = left ? 'left' : 'right', x = left ? SHEET.x0+MAGNET_R : SHEET.x1-MAGNET_R, back = SHEET.y0+MAGNET_R;
  return [{x, y:back, part:'pen', magnet:`back ${side}`}, {x, y:SHEET.y1-MAGNET_R, part:'pen', magnet:`front ${side}`},
    {x, y:back-PEN_OFFSET_Y, part:'nozzle', magnet:`back ${side}`}];
});

function crosses(a: Point, b: Point, zone: Zone): boolean {
  const dx = b.x-a.x, dy = b.y-a.y, along = ((zone.x-a.x)*dx+(zone.y-a.y)*dy)/(dx*dx+dy*dy || 1), t = clamp(along, 0, 1);
  return dist(zone, {x:a.x+t*dx, y:a.y+t*dy})<=ZONE_R;
}
// The zones that the file's moves go through, with the pen down or lifted
export function zonesHit(moves: Move[]): Zone[] {
  const hit = new Set<Zone>();
  for(const {type, pen, from, to, z} of moves){
    if(!pen || type==='dwell' || z>=CLEAR_Z) continue;
    const a = toCanvas(from, pen), b = toCanvas(to, pen);
    for(const each of MAGNET_ZONES) if(!hit.has(each) && crosses(a, b, each)) hit.add(each);
  }
  return MAGNET_ZONES.filter(each=>hit.has(each));
}
