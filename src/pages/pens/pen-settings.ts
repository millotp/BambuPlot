import {readStored, writeStored} from '@millotp/bobine';
import {outdatePlot} from '../../plot/drawing.ts';
import {PEN_NAMES, penSettings, type PenSettings, type Shift} from '../../plot/pens.ts';

const KEY = 'bambuplot.prefs.v1';
export const MAX_SHIFT = 5; // mm: more is a typing error
export const SHIFTED_PENS = PEN_NAMES.filter(name=>name!=='Black 46');
// The settings that are one number, and their lowest value
export const LOWEST = {zDraw:-Infinity, zLift:-Infinity, drawFeed:1, travelFeed:1, travelAccel:1, zFeed:1, joinGap:0};
const NUMBERS = Object.keys(LOWEST) as (keyof typeof LOWEST)[];

export function setPenSettings(next: PenSettings): void {
  penSettings.set(next);
  writeStored(KEY, {pen:next});
  outdatePlot();
}
// The settings with those that this browser or a profile file kept. Those from before version 15 can hold heights that
// push the pen into the bed: null, they must not be used.
export function readPenSettings(saved: Partial<PenSettings> | null | undefined): PenSettings | null {
  if(!saved?.v || saved.v<15) return null;
  const now = penSettings.get(), next = {...now, shifts:{...now.shifts}};
  for(const key of NUMBERS){
    const v = saved[key];
    if(typeof v==='number' && isFinite(v) && v>=LOWEST[key]) next[key] = v;
  }
  for(const name of SHIFTED_PENS){
    const s = saved.shifts?.[name];
    if(Array.isArray(s) && s.length===2 && s.every(v=>Math.abs(v)<=MAX_SHIFT)) next.shifts[name] = s.map(Number) as Shift;
  }
  if(saved.v<19) Object.assign(next.shifts, MEASURED); // those were for the earlier holders
  if(saved.v<20 && saved.joinGap===0.7) next.joinGap = JOIN_GAP; // the default until then: it joined small letters
  return next;
}
const {shifts:MEASURED, joinGap:JOIN_GAP} = penSettings.get();
const kept = readPenSettings(readStored<{pen?: Partial<PenSettings>} | null>(KEY, null)?.pen);
if(kept) penSettings.set(kept);
