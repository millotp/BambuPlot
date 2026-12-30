/* ================= .GCODE.3MF =================
   Wraps the G-code in a sliced-plate 3MF so Bambu Studio can send it over the network. */
import JSZip from 'jszip';
import {TEMPLATE_3MF} from './a1-template.ts';
import {assertNoHeat, BEFORE_FIRST_PEN, PEN_CHANGE, TEMP_SETTING, type Plot} from './gcode.ts';
import type {PenName} from './pens.ts';

// Bambu checks an MD5 of the plate G-code; WebCrypto has no MD5.
function md5Hex(bytes: Uint8Array): string {
  const S=[7,12,17,22,5,9,14,20,4,11,16,23,6,10,15,21];
  const K=Array.from({length:64},(_,i)=>Math.floor(Math.abs(Math.sin(i+1))*4294967296)|0);
  const buf=new Uint8Array(((bytes.length+8>>>6)+1)*64);
  buf.set(bytes); buf[bytes.length]=0x80;
  const dv=new DataView(buf.buffer);
  dv.setUint32(buf.length-8, (bytes.length*8)>>>0, true);
  dv.setUint32(buf.length-4, Math.floor(bytes.length/536870912), true);
  const h=[0x67452301,0xefcdab89|0,0x98badcfe|0,0x10325476];
  for(let o=0;o<buf.length;o+=64){
    let [a,b,c,d]=h;
    for(let i=0;i<64;i++){
      const r=i>>4;
      const f=r===0?(b&c)|(~b&d) : r===1?(d&b)|(~d&c) : r===2?b^c^d : c^(b|~d);
      const g=r===0?i : r===1?(5*i+1)%16 : r===2?(3*i+5)%16 : (7*i)%16;
      const t=(a+f+K[i]+dv.getInt32(o+g*4,true))|0, s=S[r*4+i%4];
      a=d; d=c; c=b; b=(b+(t<<s|t>>>(32-s)))|0;
    }
    h[0]=(h[0]+a)|0; h[1]=(h[1]+b)|0; h[2]=(h[2]+c)|0; h[3]=(h[3]+d)|0;
  }
  const out=new DataView(new ArrayBuffer(16));
  h.forEach((v,i)=>out.setInt32(i*4,v,true));
  return Array.from(new Uint8Array(out.buffer),v=>v.toString(16).padStart(2,'0')).join('').toUpperCase();
}
export async function buildGcode3mf(plot: Plot, picture: Blob | Uint8Array, smallPicture: Blob | Uint8Array): Promise<JSZip> {
  const zip = await JSZip.loadAsync(TEMPLATE_3MF, {base64:true});
  const read = (name: string)=>zip.file(name)!.async('string');
  const total = Math.max(1, Math.round(plot.done)), left = (seconds: number)=>Math.ceil((total-seconds)/60);
  // M73 progress lines, so the printer screen shows percentage and time left.
  const lines = plot.text.split('\n');
  let lastPct = 0, before = 0, pen: PenName | undefined;
  plot.moves.forEach(m=>{
    if(!m.pen) return; // homing and fitting the first pen
    if(m.pen!==pen){ before += pen ? PEN_CHANGE : BEFORE_FIRST_PEN; pen = m.pen; }
    const pct = Math.min(99, Math.floor(100*before/total));
    if(pct>lastPct){ lastPct = pct; lines[m.line-1] = `M73 P${pct} R${left(before)}\n${lines[m.line-1]}`; }
    before += m.dur;
  });
  const dur = `${Math.floor(total/60)}m ${total%60}s`, plate = 'Metadata/plate_1.gcode';
  const head = (await read(plate))
    .replace(/^; model printing time:.*$/m, `; model printing time: ${dur}; total estimated time: ${dur}`)
    .replace(/^; total layer number:.*$/m, `; total layer number: ${plot.plan.length}`)
    .replace(/^; (\w+) = .*$/gm, (line,key)=>TEMP_SETTING.test(key) ? `; ${key} = 0` : line); // the printer may preheat from these
  const file = `${head}; EXECUTABLE_BLOCK_START\nM73 P0 R${left(0)}\n; CHANGE_LAYER\n; Z_HEIGHT: 0.2\n; LAYER_HEIGHT: 0.2\n`+
    `${lines.join('\n')}\nM73 P100 R0\n; EXECUTABLE_BLOCK_END\n`;
  assertNoHeat(file);
  const bytes = new TextEncoder().encode(file);
  zip.file(plate, bytes);
  zip.file(plate+'.md5', md5Hex(bytes));
  // The template comes from a normal print: its project settings ask for a 65 degree bed and a 220 degree nozzle.
  const project = 'Metadata/project_settings.config', settings = JSON.parse(await read(project));
  for(const k in settings) if(TEMP_SETTING.test(k)) settings[k] = settings[k].map(()=>'0');
  zip.file(project, JSON.stringify(settings, null, 4));
  const info = 'Metadata/slice_info.config';
  zip.file(info, (await read(info)).replace(/(key="prediction" value=")[^"]*/, '$1'+total));
  zip.file('Metadata/plate_1.png', picture);
  zip.file('Metadata/plate_1_small.png', smallPicture);
  return zip;
}
