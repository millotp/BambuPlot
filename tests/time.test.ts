// Checks the time estimate against moves worked out by hand
import assert from 'node:assert';
import {test} from 'node:test';
import {parseGcode} from '../src/plot/gcode-parse.ts';
import {generateGCode} from '../src/plot/gcode.ts';
import {buildAlignmentItems, buildSpeedTestItems} from '../src/shapes/test-patterns.ts';

const seconds = (...lines: string[])=>parseGcode(['M204 S1000', ...lines].join('\n')).total;
const near = (a: number, b: number)=>assert(Math.abs(a-b)<1e-6, `${a} is not ${b}`);

test('a long move speeds up, runs and slows down', ()=>near(seconds('G1 X100 F6000'), 0.1+0.9+0.1));
test('a short move never reaches its speed', ()=>near(seconds('G1 X1.6 F6000'), 2*Math.sqrt(1.6/1000)));
test('splitting a straight line costs nothing', ()=>near(seconds('G1 X30 F6000', 'G1 X100 F6000'), 1.1));
test('turning back costs a slowdown, and a wait a full stop', ()=>{
  const back = seconds('G1 X50 F6000', 'G1 X0 F6000'), stopped = seconds('G1 X50 F6000', 'M400', 'G1 X0 F6000');
  near(stopped, 1.2);
  assert(back>1.1 && back<stopped);
});
test('the times of the pens add up to the moves of the file', ()=>{
  const {plan, moves} = generateGCode(buildAlignmentItems().map(i=>({...i, x:30, y:60})), ['Orange 54','Black 46']);
  near(plan.reduce((t,p)=>t+p.time, 0), moves.reduce((t,m)=>m.pen ? t+m.dur : t, 0));
  assert(plan.every(p=>p.time>0));
});
test('each block of the speed test is drawn at the values written above it', ()=>{
  const {text} = generateGCode(buildSpeedTestItems().map(i=>({...i, x:12, y:60})), ['Black 46']);
  const blocks = text.split(/^(?=; --- )/m).filter(b=>/^; --- \d+ mm\/min/.test(b));
  assert.equal(blocks.length, 16);
  assert.equal(blocks.join('').match(/^G1 X/gm)!.length, text.split('; --- pen 1 of 1')[1].match(/^G1 X/gm)!.length); // nothing is drawn outside them
  for(const block of blocks){
    const [,feed,accel] = /^; --- (\d+) mm\/min, (\d+) mm\/s2/.exec(block)!, drawn = block.match(/^G1 X.*$/gm)!;
    assert(drawn.length>100 && drawn.every(l=>l.endsWith(' F'+feed)));
    assert(block.includes(`M204 S${accel}\nG1 X`));
  }
});
