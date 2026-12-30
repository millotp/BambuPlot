/* ================= THE DRAWING: ITEMS, SELECTION, GENERATED FILE ================= */
import type {Plot} from './gcode.ts';
import {clamp, SHEET} from '../lib/geometry.ts';
import {uid, type Item} from './items.ts';
import {store} from '../lib/store.ts';

interface State {
  items: Item[]; // the last one is on top
  selected: string | null;
  plot: Plot | null; // the last generated file; null when there is nothing to draw
  fresh: boolean;    // it matches the items and the pen settings
}
export const drawing = store<State>({items:[], selected:null, plot:null, fresh:false});
const change = (part: Partial<State>) => drawing.set({...drawing.get(), ...part});

export const select = (selected: string | null) => change({selected});
export const setPlot = (plot: Plot) => change({plot, fresh:true});
export const outdatePlot = () => change({fresh:false});
export function setItems(items: Item[], selected = drawing.get().selected): void {
  const plot = items.some(i=>i.visible) ? drawing.get().plot : null;
  change({items, selected:items.some(i=>i.id===selected) ? selected : null, plot, fresh:false});
}
export const updateItem = (item: Item) => setItems(drawing.get().items.map(i=>i.id===item.id ? item : i));
export const removeItem = (id: string) => setItems(drawing.get().items.filter(i=>i.id!==id));

// Adds the layers of one picture, all on the same spot: near the centre, a bit further each time so that they don't stack exactly
export function addLayers(layers: Item[]): void {
  const {items} = drawing.get(), shift = (items.length%5)*8, {width, height} = layers[0], r = SHEET;
  const x = clamp((r.x0+r.x1-width)/2+shift, r.x0, Math.max(r.x0,r.x1-width));
  const y = clamp((r.y0+r.y1-height)/2+shift, r.y0, Math.max(r.y0,r.y1-height));
  const group = layers.length>1 ? uid() : null, added = layers.map(layer=>({...layer, id:uid(), x, y, group}));
  setItems([...items, ...added], added.at(-1)!.id);
}
export function duplicateItem(item: Item): void {
  const copy = {...item, id:uid(), x:item.x+10, y:item.y+10, group:null}; // a copy moves on its own
  setItems([...drawing.get().items, copy], copy.id);
}
const together = (a: Item, b: Item) => a.id===b.id || (a.group!==null && a.group===b.group);
// Layers split from one picture move, turn and scale as one.
export function placeItem(item: Item): void {
  const {x, y, width, height, rotation} = item;
  setItems(drawing.get().items.map(i=>together(i, item) ? {...i, x, y, width, height, rotation} : i));
}
// Makes the fills again after a resize
export function refillItem(item: Item): void {
  setItems(drawing.get().items.map(i=>{
    if(!i.redraw || !together(i, item)) return i;
    const lines = i.redraw(i.width, i.height);
    return lines.paths.length ? {...i, ...lines} : i; // nothing left at this size: keep the lines it has
  }));
}
