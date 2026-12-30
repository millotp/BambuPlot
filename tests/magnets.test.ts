// Checks that the file's moves are compared with the magnets on the paper's corners
import assert from 'node:assert';
import {test} from 'node:test';
import type {Path} from '../src/lib/geometry.ts';
import {generateGCode} from '../src/plot/gcode.ts';
import {makeItem} from '../src/plot/items.ts';
import {zonesHit} from '../src/plot/magnets.ts';

// Lines in mm from the paper's back left corner, which is 46 mm from the back of the bed
const hit = (...lines: [x: number, y: number][][])=>{
  const paths: Path[] = lines.map(line=>line.map(([x,y])=>({x,y})));
  return zonesHit(generateGCode([makeItem('', {paths, unitW:256, unitH:210}, 256, 210, {y:46})], ['Black 46']).moves).map(z=>`${z.part} ${z.magnet}`);
};
test('a line in the middle touches nothing, nor does the way there and back', ()=>assert.deepEqual(hit([[12,12],[244,198]]), []));
test('the pen on a magnet', ()=>assert.deepEqual(hit([[100,5],[5,5]]), ['pen back left']));
test('a line that cuts a corner, with both ends outside', ()=>assert.deepEqual(hit([[240,208],[255,193]]), ['pen front right']));
test('the nozzle on a back magnet, 28.5 mm behind the pen', ()=>assert.deepEqual(hit([[5,33],[60,33]]), ['nozzle back left']));
test('the edge between the zones is free', ()=>assert.deepEqual(hit([[5,60],[5,190]]), []));
test('the corner outside the round magnet is free', ()=>assert.deepEqual(hit([[10.5,10.5],[60,60]]), []));
test('the lifted pen counts too', ()=>assert.deepEqual(hit([[13,2],[13,4]], [[2,13],[2,15]]), ['pen back left']));
