import {Button, Card, download, Field, FileButton, messageOf, Note, NumberInput, PageHeader, Table, Td, Th, toast, Tr} from '@millotp/bobine';
import {Download, Plus, Upload} from 'lucide-react';
import type {ReactNode} from 'react';
import {readHandwriting} from '../../shapes/font.ts';
import type {Item} from '../../plot/items.ts';
import {penSettings, penShift, type PenSettings, type Shift} from '../../plot/pens.ts';
import {buildAlignmentItems, buildPenTestItems, buildSpeedTestItems} from '../../shapes/test-patterns.ts';
import {addLayers} from '../../plot/drawing.ts';
import {handwriting, setHandwriting} from '../../shapes/handwriting.ts';
import {PenDot} from '../../components/pen-dot.tsx';
import {LOWEST, MAX_SHIFT, readPenSettings, setPenSettings, SHIFTED_PENS} from './pen-settings.ts';
import {useStore} from '../../hooks/use-store.ts';

export function PensPage() {
  const pen = useStore(penSettings);
  const number = (key: keyof typeof LOWEST, label: string, unit: string, step: number, hint?: ReactNode, max?: number)=>
    <Field label={label} hint={hint}>
      <NumberInput value={pen[key]} min={LOWEST[key]} max={max} step={step} unit={unit} onCommit={value=>setPenSettings({...pen, [key]:value})}/>
    </Field>;
  return <>
    <PageHeader title="Pens" description="How the printer holds and moves the pens. This browser remembers it."/>
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="grid min-w-0 gap-4">
        <Card title="Height"><div className="grid gap-4 sm:grid-cols-2">
          {number('zDraw', 'Drawing', 'mm', 0.1, 'Lines too faint: 0.1 lower. Too heavy: 0.1 higher.')}
          {number('zLift', 'Lifted', 'mm', 0.1, 'Higher if the pen touches the paper between lines.')}
          <div className="sm:col-span-2">{number('joinGap', 'Stay down across gaps up to', 'mm', 0.1,
            'Lines this close are linked without a lift. A little more than the pen’s width; 0 lifts between all strokes.')}</div>
        </div></Card>
        <Card title="Speed"><div className="grid gap-4 sm:grid-cols-2">
          {number('drawFeed', 'Drawing', 'mm/min', 100, 'Slower if lines skip or corners wobble.')}
          {number('travelFeed', 'Pen lifted', 'mm/min', 100)}
          {number('zFeed', 'Up and down', 'mm/min', 50)}
          {number('travelAccel', 'Acceleration, pen lifted', 'mm/s²', 100, 'Lower for softer starts and stops.', 6000)}
        </div></Card>
        <Card title="Profile" description="Your pen settings and your handwriting, in one file.">
          <div className="flex flex-wrap gap-2">
            <Button icon={Download} onClick={()=>saveProfile(pen)}>Save the profile</Button>
            <FileButton icon={Upload} accept="application/json,.json" onFiles={([file])=>loadProfile(file)}>Load a profile</FileButton>
          </div>
        </Card>
      </div>
      <div className="grid min-w-0 gap-4">
        <Card flush title="Alignment" description="How far each pen lands from Black 46, in its own holder. The printer makes up for it.">
          <Table label="Alignment of the pens">
            <thead><tr><Th>Pen</Th><Th>To the right, mm</Th><Th>To the back, mm</Th></tr></thead>
            <tbody>{SHIFTED_PENS.map(name=><Tr key={name}>
              <Td><span className="flex items-center gap-2.5 whitespace-nowrap"><PenDot pen={name}/>{name}</span></Td>
              {[0,1].map(axis=><Td key={axis}>
                <NumberInput size="sm" className="w-32" label={`${name}, ${axis ? 'to the back' : 'to the right'}`} min={-MAX_SHIFT} max={MAX_SHIFT} step={0.1} value={penShift(name)[axis]}
                  onCommit={value=>setPenSettings({...pen, shifts:{...pen.shifts, [name]:penShift(name).with(axis, value) as Shift}})}/>
              </Td>)}
            </Tr>)}</tbody>
          </Table>
        </Card>
        <Card title="Tests" description="Drawings that show what to correct. Do not resize or turn them.">
          <div className="flex flex-col items-start gap-3">
            <Button icon={Plus} onClick={()=>addTest(buildAlignmentItems())}>Add the alignment test</Button>
            <Note>Six pens, 188 × 110 mm. For each colour, find the tick that lines up best with a black one and count from the
              long middle tick towards + or −: 0.1 mm each. Add that to the values above. If none lines up, measure between the two long ticks.</Note>
            <Button icon={Plus} onClick={()=>addTest(buildPenTestItems())}>Add the precision test</Button>
            <Note>One pen, 236 × 120 mm. The left half shows play in the holder. The right half has text from 1.5 to 4 mm high in three
              fonts, from the top: EMS Readability (the drawing sheets’ font), EMS Tech and EMS Nixish.</Note>
            <Button icon={Plus} onClick={()=>addTest(buildSpeedTestItems())}>Add the speed test</Button>
            <Note>One pen, 232 × 187 mm. The same shapes and words in 16 blocks, with the speed and acceleration written above each:
              faster to the right, more acceleration towards the bottom. The settings above do not change them.</Note>
          </div>
        </Card>
      </div>
    </div>
    <Note className="mt-6">Based on <a className="underline" href="https://github.com/Joep648/BambuPlot">BambuPlot by Joep648</a>, a free, fan-made tool,
      not affiliated with Bambu Lab. The <a className="underline" href="https://github.com/millotp/BambuPlot">code of this version</a> is on GitHub.</Note>
  </>;
}
function addTest(layers: Item[]): void {
  addLayers(layers);
  location.hash = '#/';
}
function saveProfile(pen: PenSettings): void {
  const data = {bambuplotProfile:true, version:1, savedAt:new Date().toISOString(), pen, customGlyphs:handwriting.get()};
  download('bambuplot-profile.json', new Blob([JSON.stringify(data, null, 2)], {type:'application/json'}));
}
async function loadProfile(file: File): Promise<void> {
  try{
    const data = JSON.parse(await file.text()) as {pen?: Partial<PenSettings>; customGlyphs?: unknown} | null;
    if(!data?.pen && !data?.customGlyphs) throw new Error('There is no profile in this file.');
    const pen = readPenSettings(data.pen);
    if(pen) setPenSettings(pen);
    if(data.customGlyphs) setHandwriting(readHandwriting(data.customGlyphs));
    if(data.pen && !pen) toast.warning('The pen settings in this file are too old and were not used');
    else toast.success('Loaded the profile');
  } catch(err){ toast.error(err instanceof SyntaxError ? 'This file is not a profile.' : messageOf(err)); }
}
