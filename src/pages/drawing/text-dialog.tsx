import {Button, Checkbox, Chips, Dialog, Field, LinkButton, messageOf, Note, Segmented, Slider, Textarea, toast} from '@millotp/bobine';
import {useState} from 'react';
import {HW_TOTAL_CHARS} from '../../shapes/font.ts';
import {buildFilledText, buildHandwrittenText, buildStrokeText} from '../../shapes/text.ts';
import {addLayers} from '../../plot/drawing.ts';
import {FillFields, FIRST_FILL} from './fill-fields.tsx';
import {handwriting} from '../../shapes/handwriting.ts';
import {useStore} from '../../hooks/use-store.ts';

const FONTS = [
  "'Inter',sans-serif", 'Arial,sans-serif', 'Georgia,serif', "'Times New Roman',serif", "'Courier New',monospace", 'Impact,sans-serif',
  'Verdana,sans-serif', "'Bebas Neue',sans-serif", "'Cinzel',serif", "'Permanent Marker',cursive", "'Caveat',cursive",
  "'Architects Daughter',cursive", "'Comic Sans MS',cursive",
].map(css=>({value:css, label:<span style={{fontFamily:css}}>{css.split(',')[0].replaceAll("'", '')}</span>}));

export function TextDialog({open, onClose}: {open: boolean; onClose: () => void}) {
  const [text, setText] = useState('');
  const [style, setStyle] = useState<'line' | 'handwriting' | 'filled'>('line');
  const [spacing, setSpacing] = useState({line:1.2, handwriting:1.4}), [lineHeight, setLineHeight] = useState(9), [randomness, setRandomness] = useState(1);
  const [family, setFamily] = useState(FONTS[0].value), [bold, setBold] = useState(false), [italic, setItalic] = useState(false);
  const [fill, setFill] = useState(FIRST_FILL);
  const [busy, setBusy] = useState(false);
  const glyphs = useStore(handwriting), drawn = Object.keys(glyphs).length;

  const add = async ()=>{
    setBusy(true);
    try{
      addLayers([style==='line' ? buildStrokeText(text, spacing.line, lineHeight)
        : style==='handwriting' ? buildHandwrittenText(text, spacing.handwriting, lineHeight, glyphs, randomness)
        : await buildFilledText(text, {family, bold, italic}, fill)]);
      onClose();
    } catch(err){ toast.error(messageOf(err)); }
    setBusy(false);
  };
  return <Dialog open={open} onClose={onClose} title="Add text" placement="side"
    footer={<Button variant="primary" loading={busy} disabled={!text.trim()} onClick={add}>Add to the sheet</Button>}>
    <div className="flex flex-col gap-5">
      <Field label="Text"><Textarea value={text} onChange={e=>setText(e.target.value)}/></Field>
      <Segmented label="Style" className="w-full" value={style} onChange={setStyle}
        options={[{value:'line', label:'Single line'}, {value:'handwriting', label:'Handwriting'}, {value:'filled', label:'Filled'}]}/>
      {style==='filled' ? <>
        <Chips label="Font" options={FONTS} value={family} onChange={setFamily}/>
        <div className="flex gap-6">
          <Checkbox label="Bold" checked={bold} onChange={setBold}/>
          <Checkbox label="Italic" checked={italic} onChange={setItalic}/>
        </div>
        <FillFields fill={fill} onChange={setFill}/>
      </> : <>
        <Slider label="Letter spacing" min={-2} max={4} step={0.2} value={spacing[style]} onChange={mm=>setSpacing({...spacing, [style]:mm})}/>
        <Slider label="Line spacing" min={5} max={16} step={0.5} value={lineHeight} onChange={setLineHeight}/>
        {style==='line' ? <Note>One pen stroke per line of a letter, like real writing. It has A–Z, 0–9 and basic punctuation; small letters become capitals.</Note> : <>
          <Slider label="Randomness" min={0} max={2} step={0.1} value={randomness} onChange={setRandomness} hint="Moves each letter and line start a little."/>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Note>{drawn} of {HW_TOTAL_CHARS} letters drawn. The single-line font replaces the others.</Note>
            <LinkButton size="sm" href="#/handwriting">Draw letters</LinkButton>
          </div>
        </>}
      </>}
    </div>
  </Dialog>;
}
