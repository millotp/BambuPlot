// Checks which way letters are drawn
import assert from 'node:assert';
import {test} from 'node:test';
import {downStroke, orderWords} from '../src/plot/route.ts';

type Line = [x: number, y: number][];
const draw = (line: Line)=>downStroke(line.map(([x,y])=>({x,y}))).map(p=>[p.x,p.y]);
const drawn = (name: string, line: Line)=>test(name, ()=>{ // the same whichever way the file has it
  assert.deepEqual(draw(line), line);
  assert.deepEqual(draw(line.toReversed()), line);
});
drawn('a P starts at its bowl and ends down its stem', [[0,4],[3,4],[4,2],[3,0],[0,0],[0,7]]);
drawn('an L goes down, then right', [[0,0],[0,7],[4,7]]);
drawn('an S stays whole and starts at the top', [[4,1],[2,0],[0,1.5],[2,3.5],[4,5.5],[2,7],[0,6]]);
drawn('a dash goes to the right', [[0,3],[4,3.1]]);
test('words keep their strokes in order, and none is turned around', ()=>{
  const near = [{x:0,y:0},{x:0,y:2}], next = [{x:1,y:0},{x:1,y:2}], far = [{x:50,y:0},{x:50,y:2}];
  assert.deepEqual(orderWords([far, near, next], {x:0,y:5}), [near, next, far]);
});
