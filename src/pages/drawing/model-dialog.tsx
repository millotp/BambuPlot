import {Button, Checkbox, Dialog, FileInput, formatNumber, KeyValues, messageOf, Segmented, toast} from '@millotp/bobine';
import {useEffect, useRef, useState, type KeyboardEvent} from 'react';
import {build3MFHatchItem, build3MFOutlineItem, load3MFFile, preview3MF, view3MF, type Mesh} from '../../shapes/model3mf.ts';
import {addLayers} from '../../plot/drawing.ts';
import {FillFields, FIRST_FILL} from './fill-fields.tsx';

const TOP = {spin:0, tilt:0}; // degrees: around the model's upright axis, then towards the viewer
const snap = (deg: number) => Math.abs(deg-Math.round(deg/90)*90)<4 ? Math.round(deg/90)*90 : deg; // straight views are easy to hit
const ARROWS: Partial<Record<string, [number, number]>> = {ArrowLeft:[-15,0], ArrowRight:[15,0], ArrowUp:[0,-15], ArrowDown:[0,15]};

export function ModelDialog({open, onClose}: {open: boolean; onClose: () => void}) {
  const [model, setModel] = useState<{name: string; mesh: Mesh} | null>(null);
  const [turn, setTurn] = useState(TOP), [flipY, setFlipY] = useState(true);
  const [style, setStyle] = useState<'edges' | 'filled'>('edges'), [fill, setFill] = useState(FIRST_FILL);
  const [busy, setBusy] = useState<'reading' | 'adding' | null>(null);
  const view = open && model ? view3MF(model.mesh, snap(turn.spin), snap(turn.tilt)) : null;
  const flat = view!==null && Math.min(view.modelW, view.modelH)<1e-6;

  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(()=>{ if(canvas.current && model && view) preview3MF(canvas.current, model.mesh, view, flipY); });

  const load = async ([file]: File[])=>{
    setBusy('reading');
    try{ setModel({name:file.name, mesh:await load3MFFile(file)}); setTurn(TOP); }
    catch(err){ toast.error(messageOf(err)); }
    setBusy(null);
  };
  const add = async ()=>{
    setBusy('adding');
    await new Promise<void>(done=>requestAnimationFrame(()=>setTimeout(done))); // show that work started before it blocks
    try{ addLayers([style==='edges' ? build3MFOutlineItem(view!, flipY) : build3MFHatchItem(view!, flipY, fill)]); onClose(); }
    catch(err){ toast.error(messageOf(err)); }
    setBusy(null);
  };
  const onKeyDown = (e: KeyboardEvent)=>{
    const by = ARROWS[e.key];
    if(!by) return;
    e.preventDefault();
    setTurn(({spin,tilt})=>({spin:snap(spin)+by[0], tilt:snap(tilt)+by[1]}));
  };
  return <Dialog open={open} onClose={onClose} title="Add a 3D model" placement="side"
    footer={<Button variant="primary" loading={busy==='adding'} disabled={!view || flat || busy!==null} onClick={add}>Add to the sheet</Button>}>
    <div className="flex flex-col gap-5">
      <FileInput label={busy==='reading' ? 'Reading the model…' : model?.name ?? 'Choose a 3MF file'} hint="Drop it here too. It stays on this computer." accept=".3mf"
        disabled={busy!==null} onFiles={load}/>
      {model && view && <>
        <div className="flex flex-col gap-2">
          <canvas ref={canvas} width={960} height={640} tabIndex={0} role="img" aria-label="The model. The arrow keys turn it."
            className="aspect-3/2 w-full cursor-grab touch-none rounded-sm border border-line bg-well active:cursor-grabbing"
            onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
            onPointerMove={e=>{
              const {movementX, movementY} = e;
              if(e.currentTarget.hasPointerCapture(e.pointerId)) setTurn(({spin,tilt})=>({spin:spin+movementX*0.6, tilt:tilt+movementY*0.6}));
            }}
            onKeyDown={onKeyDown}/>
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-muted">Drag to turn it. It is drawn as you see it.</p>
            <Button size="sm" onClick={()=>setTurn(TOP)}>View from the top</Button>
          </div>
        </div>
        <KeyValues dense rows={[
          ['Triangles', formatNumber(model.mesh.triangles.length)],
          ['Size in this view', flat ? 'Flat, seen from its edge: turn it' : `${view.modelW.toFixed(1)} × ${view.modelH.toFixed(1)} mm`, flat && 'warn'],
        ]}/>
        <Segmented label="Style" className="w-full" value={style} onChange={setStyle} options={[{value:'edges', label:'Edges'}, {value:'filled', label:'Filled outline'}]}/>
        {style==='filled' && <FillFields fill={fill} onChange={setFill}/>}
        <Checkbox label="Flip top to bottom" hint="On, it matches the top view of Bambu Studio." checked={flipY} onChange={setFlipY}/>
      </>}
    </div>
  </Dialog>;
}
