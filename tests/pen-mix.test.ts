// Checks which pens a photo's colours are mixed from
import assert from 'node:assert';
import {test} from 'node:test';
import {BLACK, rgbLab} from '../src/plot/pens.ts';
import {mixPens} from '../src/shapes/pen-mix.ts';

const pensOf = (n: number, ...colors: [number, number, number][])=>mixPens(colors.map(c=>({lab:rgbLab(...c), area:1})), n).map(coats=>coats.map(c=>c.pen));

test('a soft pink is not drawn in black', ()=>{
  for(const n of [2,4,6]) assert(!pensOf(n, [215,140,130], [240,190,30], [20,60,140])[0].includes(BLACK));
});
test('grey uses only black, and light grey stays paper', ()=>{
  const [grey, light] = pensOf(4, [120,120,120], [225,225,225], [230,60,40]);
  assert.deepEqual(grey, [BLACK]);
  assert.deepEqual(light, []);
});
test('no more pens than asked for', ()=>{
  const colors: [number, number, number][] = [[230,60,40],[240,190,30],[20,140,70],[20,60,140],[150,60,140],[240,140,30],[30,170,220]];
  for(const n of [2,3,6]) assert(new Set([BLACK, ...pensOf(n, ...colors).flat()]).size<=n);
});
