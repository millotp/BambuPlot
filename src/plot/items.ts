/* ================= ITEMS ON THE SHEET ================= */
import type {Drawing, Path, Placement} from '../lib/geometry.ts';
import type {PenName} from './pens.ts';

export interface Speed { feed: number; accel: number } // mm/min and mm/s2, pen down
export interface Item extends Placement {
  id: string;
  label: string;
  paths: Path[]; // in the item's own units, 0..unitW and 0..unitH
  letters?: Drawing['letters'];
  visible: boolean;
  pen: PenName;
  group: string | null;  // layers split from one picture share a group
  keepOrder: boolean;    // the order and direction of the lines matter
  speeds?: ReadonlyMap<Path, Speed>; // for a keepOrder item: the speed of each path, instead of the usual one
  redraw: ((widthMm: number, heightMm: number) => Drawing) | null; // makes fills again for a new size, so that their spacing in mm stays
}
let nextId = 1;
export const uid = () => 'it'+(nextId++);
export function makeItem(label: string, drawing: Drawing, width: number, height: number, extra: Partial<Item> = {}): Item {
  return {id:uid(), label, ...drawing, x:0, y:0, width, height, rotation:0, visible:true, pen:'Black 46', group:null, keepOrder:false, redraw:null, ...extra};
}
