// Checks that no file asks the printer to heat anything
import assert from 'node:assert';
import {test} from 'node:test';
import {assertNoHeat, generateGCode} from '../src/plot/gcode.ts';
import {buildGcode3mf} from '../src/plot/gcode3mf.ts';
import type {PenName} from '../src/plot/pens.ts';
import {buildAlignmentItems} from '../src/shapes/test-patterns.ts';

const HEATERS = /^\s*M(104|109|140|141|190|191)\b/, TEMPERATURE = /(_plate_temp|nozzle_temperature)(_initial_layer)?$/;
function checkCommands(gcode: string): void {
  const lines = gcode.split('\n');
  for(const l of lines) if(HEATERS.test(l)) assert.match(l, /^\s*M\d+ S0\b/);
  const off = (i: number)=>/^M140 S0/.test(lines[i]) && /^M104 S0/.test(lines[i+1]);
  lines.forEach((l,i)=>{ // both heaters go off right after every pause, and after homing before anything else happens
    if(/^M400 U1/.test(l)) assert(off(i+1), 'after the pause');
    if(/^G28( Z|$| ;)/.test(l)) assert(off(i+(/^G29\.2/.test(lines[i+1])?2:1)), 'after homing');
  });
  assert(off(lines.findIndex(l=>/^[GM]\d/.test(l) && !/^M73/.test(l))), 'at the start');
}
const items = buildAlignmentItems().map(i=>({...i, x:30, y:60}));
const PENS: PenName[] = ['Orange 54','Green 36','Black 46'];
const pauses = (gcode: string) => gcode.match(/^M400 U1/gm)?.length ?? 0;

test('one pen', ()=>{
  const {text} = generateGCode(items, ['Black 46']);
  checkCommands(text);
  assert.equal(pauses(text), 0);
});
test('three pens', ()=>{
  const {text} = generateGCode(items, PENS);
  checkCommands(text);
  assert.equal(pauses(text), 2);
});
test('.gcode.3mf: the commands, and the 14 temperatures in the header and in the project settings', async ()=>{
  const zip = await buildGcode3mf(generateGCode(items, PENS), new Uint8Array(1), new Uint8Array(1));
  const read = (name: string)=>zip.file(name)!.async('string'), plate = await read('Metadata/plate_1.gcode');
  checkCommands(plate);
  const header = [...plate.matchAll(/^; (\w+) = (.*)$/gm)].map(m=>[m[1],m[2]] as const);
  const project = Object.entries<string | string[]>(JSON.parse(await read('Metadata/project_settings.config')));
  for(const settings of [header, project]){
    const temperatures = settings.filter(([key])=>TEMPERATURE.test(key));
    assert.equal(temperatures.length, 14);
    for(const [key,value] of temperatures) assert([value].flat().every(v=>v==='0'), `${key} = ${value}`);
  }
});
test('the page refuses to make a file that heats', ()=>{
  for(const bad of ['M140 S65','M190 S60 ; wait','M104 S220','M109 S0 H140','M140','; textured_plate_temp = 65','; nozzle_temperature = 220'])
    assert.throws(()=>assertNoHeat('G90\n'+bad), /heat/, bad);
  assertNoHeat('M140 S0 ; bed heater off\nM104 S0\n; hot_plate_temp = 0\n; machine_start_gcode = M140 S65');
});
