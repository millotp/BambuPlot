import {Button, CodeBlock, Disclosure, List, ListRow, toast} from '@millotp/bobine';
import {Copy} from 'lucide-react';
import {memo} from 'react';
import type {Plot} from '../../plot/gcode.ts';
import {PenDot} from '../../components/pen-dot.tsx';

const SHOWN_LINES = 4000; // more would slow the page down
export const minutes = (seconds: number) => Math.max(1, Math.round(seconds/60));
function minSec(seconds: number): string {
  const s = Math.round(seconds), min = Math.floor(s/60);
  return min ? `${min} min ${s%60} s` : `${s} s`;
}

// memo: the page is drawn again at each step of a drag, and this text is long
export const PrintDetails = memo(function PrintDetails({plot}: {plot: Plot}) {
  const several = plot.plan.length>1, hidden = plot.lineCount-SHOWN_LINES;
  const copy = ()=>navigator.clipboard.writeText(plot.text).then(()=>toast.success('Copied the G-code'), ()=>toast.error('The browser refused to copy'));
  return <>
    {several && <Disclosure framed title="Time per pen" className="shrink-0" aside={<span className="text-sm text-muted">{plot.plan.length} pens</span>}>
      <List label="Pens in order">
        {plot.plan.map(({pen,start,time},k)=><ListRow key={pen} dense picture={<PenDot pen={pen}/>} title={`${k+1}. ${pen}`}
          note={k ? `after ${minutes(start)} min` : 'at the start'} end={<span className="shrink-0">{minSec(time)}</span>}/>)}
      </List>
    </Disclosure>}
    <Disclosure framed title="How to print it" className="shrink-0">
      <ol className="list-decimal space-y-2 pl-5">
        <li>Open the .gcode.3mf file in Bambu Studio and choose <b>Send</b> in the menu next to <b>Print plate</b>. Or copy the file to the SD card.</li>
        <li>Hold the paper on the bed with a round 10 mm magnet on each corner, against both edges. Start the file on the printer’s screen, with <b>no pen in the holder</b>: homing pushes the nozzle onto the bed.</li>
        <li>Wait until the head stops low over the bed and plays three rising notes. The printer’s sound must be on.</li>
        <li>You have 30 seconds: put the block on the paper, rest the pen tip on it, tighten the nut, and <b>take the block away</b>.</li>
        <li>At the second sound, hands away: the head moves 5 seconds later.</li>
        {several && <li>At each change the printer pauses. Fit the next pen, already set to height, take your hands away, then press <b>Resume</b>: <b>it draws at once</b>. Leave the paper in place.</li>}
      </ol>
    </Disclosure>
    <Disclosure framed title="G-code" className="shrink-0">
      <Button size="sm" icon={Copy} className="mb-3" onClick={copy}>Copy</Button>
      <CodeBlock className="max-h-80">{hidden<=0 ? plot.text : plot.text.split('\n').slice(0, SHOWN_LINES).join('\n')+`\n\n; ${hidden.toLocaleString()} more lines are in the file`}</CodeBlock>
    </Disclosure>
  </>;
});
