/* ================= PENS AND THEIR SETTINGS ================= */
import {store} from '../lib/store.ts';

// The pen is clamped with its tip on a 2.5 mm block while the nozzle is at GAUGE_Z,
// so it touches the paper at GAUGE_Z - 2.5; zDraw goes 0.3 mm lower for pressure. Paper thickness cancels out.
export const GAUGE_Z = 5;
export const PEN_OFFSET_Y = -28.5; // mm from the nozzle to the pen tip: straight in front of it
export const PEN_TIP_MM = 0.4;     // line width of these pens: the views draw lines this wide, at their own scale

export type Shift = [right: number, back: number];
export interface PenSettings {
  v: number; // settings version, see readPenSettings
  zDraw: number; zLift: number; drawFeed: number; travelFeed: number; travelAccel: number; zFeed: number; joinGap: number;
  shifts: Partial<Record<PenName, Shift>>;
}
export const penSettings = store<PenSettings>({
  v:20,
  zDraw:2.2, zLift:4, drawFeed:6000, travelFeed:9000, travelAccel:1000, zFeed:1800, joinGap:0.3, // less than between small letters
  // How far each pen lands from Black 46 in its own holder, in mm. Measured with the alignment test.
  shifts:{'Orange 54':[-0.2,0.5], 'Green 36':[0.6,-0.8], 'Carmine 48':[0.2,-0.2], 'Ultramarine 32':[0.5,-0.4], 'Lilac 58':[0.2,0.3]},
});
export const penShift = (name: PenName): Shift => penSettings.get().shifts[name] ?? [0,0];

// Pens a layer can use: the Stabilo point 88 set, by name and Art. No. 88/... Colours are measured from the caps
// in Stabilo's product photos.
export const PENS = {'Black 46':'#2d2f2e', 'Red 40':'#e44021', 'Carmine 48':'#d72b2b', 'Orange 54':'#ed8b1b', 'Yellow 44':'#f0bb21',
  'Leaf green 43':'#31b356', 'Green 36':'#068543', 'Turquoise blue 51':'#106f83', 'Neon blue 031':'#17a5de', 'Blue 41':'#0c4792',
  'Ultramarine 32':'#1064a8', 'Lilac 58':'#923d8a', 'Pink 56':'#c92f7d'};
export type PenName = keyof typeof PENS;
export const BLACK: PenName = 'Black 46';
export const PEN_NAMES = Object.keys(PENS) as PenName[];

/* ---- which pen suits a colour ---- */
export type Lab = [l: number, a: number, b: number];
export function hexRgb(hex: string): Lab { const n = parseInt(hex.slice(1),16); return [n>>16, n>>8&255, n&255]; }
// sRGB (0-255) to CIELAB, where distances match how different two colours look
export function rgbLab(r: number, g: number, b: number): Lab {
  const l = (v: number)=>{ v/=255; return v<=0.04045 ? v/12.92 : ((v+0.055)/1.055)**2.4; }, f = (t: number)=>t>0.008856 ? Math.cbrt(t) : 7.787*t+16/116;
  r=l(r); g=l(g); b=l(b);
  const x=f((0.4124*r+0.3576*g+0.1805*b)/0.9505), y=f(0.2126*r+0.7152*g+0.0722*b), z=f((0.0193*r+0.1192*g+0.9505*b)/1.089);
  return [116*y-16, 500*(x-y), 200*(y-z)];
}
// How badly a pen suits a colour. A wrong tint counts double: grey drawn in black looks right, grey drawn in teal does not.
const penDist = (a: Lab, b: Lab) => Math.hypot(a[0]-b[0], 2*(a[1]-b[1]), 2*(a[2]-b[2]));
const PEN_LAB = Object.fromEntries(PEN_NAMES.map(name=>[name, rgbLab(...hexRgb(PENS[name]))])) as Record<PenName, Lab>;
export const isPaper = (lab: Lab) => lab[0]>88 && Math.hypot(lab[1],lab[2])<12; // white stays unplotted
export const nearestPen = (lab: Lab): PenName =>
  PEN_NAMES.reduce((best,name)=>penDist(lab,PEN_LAB[name])<penDist(lab,PEN_LAB[best]) ? name : best);
// Pens are used lightest first, so a dark pen never drags wet ink into a light one.
export const lightestFirst = (names: Iterable<PenName>): PenName[] => [...new Set(names)].sort((a,b)=>PEN_LAB[b][0]-PEN_LAB[a][0]);
