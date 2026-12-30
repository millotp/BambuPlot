import {Button, Checkbox, Dialog, Field, FileInput, messageOf, Notice, Segmented, Select, Slider, Spinner, Switch, toast} from '@millotp/bobine';
import {useEffect, useRef, useState} from 'react';
import {context2d} from '../../lib/canvas.ts';
import {cartoonLayers} from '../../shapes/cartoon.ts';
import {cutOut, SignedOut} from '../../shapes/cutout.ts';
import {makeItem, type Item} from '../../plot/items.ts';
import {PEN_TIP_MM, PENS} from '../../plot/pens.ts';
import {parseSVGText, type Svg} from '../../shapes/svg-parse.ts';
import {buildSvgLayers, fillImage, splitSvgByPen, tracePath, type SvgStyle} from '../../shapes/svg.ts';
import {traceImageToSvg, type Picture} from '../../shapes/trace.ts';
import {addLayers} from '../../plot/drawing.ts';
import {FillFields, FIRST_FILL} from './fill-fields.tsx';

const PHOTO_MM = 60; // height of a new photo
type Source = {name: string; photo: Picture; svg?: undefined} | {name: string; svg: Svg; photo?: undefined};

async function readPhoto(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = url;
  try{ await img.decode(); }catch(cause){ throw new Error('This picture can’t be read.', {cause}); }
  return img;
}
async function readFile(file: File): Promise<Source> {
  if(!/\.svg$/i.test(file.name) && file.type!=='image/svg+xml'){
    if(!file.type.startsWith('image/')) throw new Error('Choose a picture or an SVG file.');
    return {name:file.name, photo:await readPhoto(URL.createObjectURL(file))};
  }
  const text = await file.text();
  try{ return {name:file.name, svg:parseSVGText(text, file.name.replace(/\.svg$/i,''))}; }
  catch(err){
    // An SVG without vector paths, such as a scanned page, is drawn whole and treated like a photo.
    try{ return {name:file.name, photo:await readPhoto('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(text))}; }
    catch{ throw err; }
  }
}

const STYLES: {value: SvgStyle['mode']; label: string}[] = [
  {value:'outline', label:'Outlines'}, {value:'shaded', label:'Outlines, dark areas shaded'},
  {value:'contour', label:'Lines that follow the edges'}, {value:'hatch', label:'Filled'},
];
const PEN_COUNTS = ['2','3','4','5','6'].map(value=>({value, label:value}));

export function PictureDialog({open, onClose}: {open: boolean; onClose: () => void}) {
  const [source, setSource] = useState<Source | null>(null);
  const [cutout, setCutout] = useState<Picture | null>(null), [cut, setCut] = useState(false), [working, setWorking] = useState<string | null>(null);
  const [photoStyle, setPhotoStyle] = useState<'trace' | 'tones' | 'cartoon'>('trace'), [style, setStyle] = useState<SvgStyle['mode']>('shaded');
  const [fill, setFill] = useState(FIRST_FILL), [shadeMm, setShadeMm] = useState(0.2);
  const [pens, setPens] = useState('4'), [byPen, setByPen] = useState(true);
  const [simplify, setSimplify] = useState(5), [contrast, setContrast] = useState(2), [threshold, setThreshold] = useState(140), [invert, setInvert] = useState(false);
  const [result, setResult] = useState<{layers: Item[]; error?: string} | null>(null); // null while it is drawn

  const photo = (cut && cutout) || source?.photo, svg = source?.svg;
  const cartoon = photo!==undefined && photoStyle==='cartoon', traced = photo!==undefined && photoStyle==='trace';
  const lines = svg!==undefined || traced; // drawn in one of the STYLES
  const severalPens = svg!==undefined && splitSvgByPen(svg).length>1;

  useEffect(()=>{
    if(!open || (!photo && !svg)) return;
    setResult(null);
    let stale = false;
    const build = async (): Promise<Item[]> => {
      if(cartoon) return cartoonLayers(photo!, {name:source!.name.replace(/\.\w+$/,''), pens:Number(pens), simplify, heightMm:PHOTO_MM});
      if(photo && !traced){
        const redraw = (_: number, h: number)=>fillImage(photo, fill, h, threshold, invert), drawn = redraw(0, PHOTO_MM);
        if(!drawn.paths.length) throw new Error('Nothing dark enough to draw: change the threshold, or invert.');
        return [makeItem('Image', drawn, PHOTO_MM*drawn.unitW/drawn.unitH, PHOTO_MM, {redraw})];
      }
      const shapes = photo ? await traceImageToSvg(photo, {threshold, invert, simplify, contrast}) : svg!;
      return buildSvgLayers(shapes, {mode:style, fill, shadeMm}, !photo && byPen && severalPens);
    };
    const timer = setTimeout(async ()=>{
      let next: typeof result;
      try{ next = {layers:await build()}; }catch(err){ next = {layers:[], error:messageOf(err)}; }
      if(!stale) setResult(next);
    }, 150);
    return ()=>{ stale = true; clearTimeout(timer); };
  }, [open, source, photo, svg, cartoon, traced, style, fill, shadeMm, pens, byPen, severalPens, simplify, contrast, threshold, invert]);

  const load = async (files: File[])=>{
    setWorking('Reading the picture…');
    try{ setSource(await readFile(files[0])); setResult(null); setCutout(null); setCut(false); }
    catch(err){ toast.error(messageOf(err)); }
    setWorking(null);
  };
  const cutBackground = async (on: boolean)=>{
    setCut(on);
    if(!on || cutout || !source?.photo) return;
    setWorking('Removing the background…');
    try{ setCutout(await cutOut(source.photo)); }
    catch(err){
      // In its own tab, because leaving the page clears the sheet.
      const action = err instanceof SignedOut ? {label:'Sign in', onClick:()=>{ window.open('/_gate/login'); }} : undefined;
      toast.error(messageOf(err), {action}); setCut(false);
    }
    setWorking(null);
  };
  return <Dialog open={open} onClose={onClose} title="Add a picture" placement="side"
    footer={<Button variant="primary" disabled={!result?.layers.length || working!==null}
      onClick={()=>{ addLayers(result!.layers); onClose(); }}>Add to the sheet</Button>}>
    <div className="flex flex-col gap-5">
      <FileInput label={working ?? source?.name ?? 'Choose a photo, a logo or an SVG'} hint="Drop it here too. Only background removal sends it, to cutoff.millot.app." accept="image/*,.svg"
        disabled={working!==null} onFiles={load}/>
      {source && <>
        {result?.error ? <Notice tone="warn">{result.error}</Notice> : <Preview layers={result?.layers}/>}
        {source.photo && <>
          <Switch label="Remove the background" checked={cut} disabled={working!==null} onChange={cutBackground}/>
          <Segmented label="Photo style" className="w-full" value={photoStyle} onChange={setPhotoStyle}
            options={[{value:'trace', label:'Trace shapes'}, {value:'tones', label:'Fill tones'}, {value:'cartoon', label:'Cartoon'}]}/>
        </>}
        {lines && <Field label="Style"><Select options={STYLES} value={style} onChange={e=>setStyle(e.target.value as SvgStyle['mode'])}/></Field>}
        {lines && (style==='shaded' || style==='contour') &&
          <Slider label="Space between lines" unit="mm" min={0.1} max={1} step={0.1} value={shadeMm} onChange={setShadeMm}/>}
        {!cartoon && (!lines || style==='shaded' || style==='hatch') && <FillFields fill={fill} onChange={setFill} fixedDensity={lines && style==='shaded'}/>}
        {severalPens && <Checkbox label="One pen per colour" hint="White stays blank." checked={byPen} onChange={setByPen}/>}
        {(traced || cartoon) && <>
          {cartoon && <Field label="Pens" hint="Black for the outlines, and the pens that mix this photo’s colours best.">
            <Select options={PEN_COUNTS} value={pens} onChange={e=>setPens(e.target.value)}/>
          </Field>}
          <Slider label="Simplify" hint="Removes small details and smooths the lines." min={0} max={10} step={0.5} value={simplify} onChange={setSimplify}/>
          {traced && <Slider label="Local contrast" hint="Brings out features such as eyes and stripes." min={0} max={5} step={0.5} value={contrast} onChange={setContrast}/>}
        </>}
        {photo && !cartoon && <>
          <Slider label="Threshold" hint="Higher draws lighter areas too." min={10} max={245} value={threshold} onChange={setThreshold}/>
          <Checkbox label="Invert" checked={invert} onChange={setInvert}/>
        </>}
      </>}
    </div>
  </Dialog>;
}

// The strokes that will be added, as wide as the pen draws them. Without layers, the last ones stay, faded.
function Preview({layers}: {layers: Item[] | undefined}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    if(!layers || !canvas.current) return;
    const ctx = context2d(canvas.current), {width, height} = ctx.canvas, pad = 8;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height);
    ctx.lineCap = ctx.lineJoin = 'round';
    for(const layer of layers){
      const scale = Math.min((width-2*pad)/layer.unitW, (height-2*pad)/layer.unitH);
      ctx.lineWidth = PEN_TIP_MM*scale*layer.unitH/layer.height;
      ctx.strokeStyle = PENS[layer.pen];
      ctx.beginPath();
      for(const path of layer.paths) tracePath(ctx, path, scale, (width-layer.unitW*scale)/2, (height-layer.unitH*scale)/2);
      ctx.stroke();
    }
  }, [layers]);
  return <div className="relative">
    <canvas ref={canvas} width={960} height={640} role="img" aria-label="What will be drawn"
      className={`aspect-3/2 w-full rounded-sm border border-line bg-surface ${layers ? '' : 'opacity-40'}`}/>
    {!layers && <div className="absolute inset-0 grid place-items-center"><Spinner label="Drawing…"/></div>}
  </div>;
}
