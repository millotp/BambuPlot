import {Button, Card, confirm, download, Empty, Field, IconButton, List, ListRow, Menu, messageOf, Notice, PageHeader, PicturePicker, toast, useShortcuts} from '@millotp/bobine';
import {Box, Copy, Download, ExternalLink, Eye, EyeOff, Image, Layers, Pencil, Shapes, Trash2, Type} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {drawing, duplicateItem, placeItem, refillItem, removeItem, select, setItems, setPlot, updateItem} from '../../plot/drawing.ts';
import {findOutside, generateGCode} from '../../plot/gcode.ts';
import {clamp, dist, hitTest, itemCenter, simplifyPath, type Path, type Point} from '../../lib/geometry.ts';
import {makeItem, type Item} from '../../plot/items.ts';
import {zonesHit} from '../../plot/magnets.ts';
import {cornersOf, paintHandles, paintInk, paintItems, paintMagnets, paintPen, paintSketch, paintTravel, rotateHandle} from './paint.ts';
import {lightestFirst, PEN_NAMES, PENS, type PenName} from '../../plot/pens.ts';
import {positionAt} from '../../plot/playback.ts';
import {ModelDialog} from './model-dialog.tsx';
import {PenDot} from '../../components/pen-dot.tsx';
import {PictureDialog} from './picture-dialog.tsx';
import {Player, usePlayback} from './player.tsx';
import {minutes, PrintDetails} from './print-details.tsx';
import {fileName, openInStudio, STUDIO_LOGIN, studioFile} from './print-file.ts';
import {SignedOut} from '../../shapes/cutout.ts';
import {ShapeDialog} from './shape-dialog.tsx';
import {SheetCanvas} from './sheet-canvas.tsx';
import {TextDialog} from './text-dialog.tsx';
import {useStore} from '../../hooks/use-store.ts';

const WRITE_AFTER = 300; // ms without a change before the G-code is written
const HANDLE_REACH = 10; // px round a handle that still grab it
const PEN_PICTURES = [{label:'Stabilo point 88', pictures:PEN_NAMES.map(name=>
  ({value:name, label:name, picture:<span className="block size-full" style={{background:PENS[name]}}/>}))}];

export function DrawingPage() {
  const {items, selected, plot, fresh} = useStore(drawing), playback = usePlayback(fresh ? plot : null);
  const [adding, setAdding] = useState<'text' | 'shape' | 'picture' | 'model' | null>(null);
  const [sketching, setSketching] = useState(false), [sketch, setSketch] = useState<Path>([]);
  const [busy, setBusy] = useState<'studio' | '3mf' | null>(null);
  const [problem, setProblem] = useState<{items: Item[]; text: string} | null>(null); // true only for the items it was found in
  const drag = useRef<{mode: 'move' | 'resize' | 'rotate'; start: Point; before: Item} | null>(null);
  const current = items.find(i=>i.id===selected);
  const hit = useMemo(()=>fresh && plot ? zonesHit(plot.moves) : [], [fresh, plot]);
  const magnetsHit = (part: 'pen' | 'nozzle')=>hit.filter(z=>z.part===part).map(z=>z.magnet).join(', ');
  const closeDialog = ()=>setAdding(null);

  useShortcuts('Drawing', [{keys:['Delete','Backspace'], label:'Delete the selected layer', when:()=>current!==undefined, run:()=>removeItem(current!.id)}]);

  const press = (at: Point, px: number)=>{
    playback.stop();
    if(sketching){ setSketch([at]); return; }
    const near = (p: Point)=>dist(at,p)<HANDLE_REACH*px;
    const grab = (before: Item, mode: 'move' | 'resize' | 'rotate')=>{ drag.current = {mode, start:at, before}; };
    if(current && near(rotateHandle(current, px))) return grab(current, 'rotate');
    if(current && cornersOf(current).some(near)) return grab(current, 'resize');
    const hit = items.findLast(i=>i.visible && hitTest(i, at));
    select(hit?.id ?? null);
    if(hit) grab(hit, 'move');
  };
  const move = (at: Point)=>{
    if(sketching){ setSketch(line=>line.length && dist(line.at(-1)!, at)>0.15 ? [...line, at] : line); return; }
    if(!drag.current) return;
    const {mode, start, before} = drag.current, c = itemCenter(before);
    if(at.x===start.x && at.y===start.y) return;
    if(mode==='move') placeItem({...before, x:before.x+at.x-start.x, y:before.y+at.y-start.y});
    else if(mode==='rotate') placeItem({...before, rotation:Math.atan2(at.y-c.y, at.x-c.x)*180/Math.PI+90});
    else {
      const scale = clamp(dist(at,c)/Math.max(1,dist(start,c)), 0.05, 40), width = before.width*scale, height = before.height*scale;
      placeItem({...before, width, height, x:c.x-width/2, y:c.y-height/2});
    }
  };
  const release = ()=>{
    if(sketching){ addSketch(sketch); setSketch([]); setSketching(false); return; }
    const {mode, before} = drag.current ?? {};
    drag.current = null;
    const now = items.find(i=>i.id===before?.id);
    if(mode!=='resize' || !now || now===before) return;
    try{ refillItem(now); }catch(err){ toast.error(messageOf(err)); }
  };

  // Writes the G-code again shortly after each change
  useEffect(()=>{
    if(fresh || !items.some(i=>i.visible)) return;
    const timer = setTimeout(()=>{
      const outside = findOutside(items);
      if(outside){
        setProblem({items, text:`${outside.count.toLocaleString()} points of “${outside.label}” are off the paper or out of the pen’s reach, by up to ${outside.worst.toFixed(1)} mm. Move it or make it smaller.`});
        return;
      }
      try{ setPlot(generateGCode(items, lightestFirst(items.filter(i=>i.visible).map(i=>i.pen)))); }
      catch(err){ setProblem({items, text:messageOf(err)}); }
    }, WRITE_AFTER);
    return ()=>clearTimeout(timer);
  }, [items, fresh]);

  const run = async (what: 'studio' | '3mf', action: () => Promise<void>)=>{
    setBusy(what);
    try{ await action(); }
    catch(err){
      // In its own tab, because leaving the page clears the sheet.
      toast.error(messageOf(err), {action:err instanceof SignedOut ? {label:'Sign in', onClick:()=>{ window.open(STUDIO_LOGIN); }} : undefined});
    }
    setBusy(null);
  };
  const clear = async ()=>{
    if(await confirm('Clear the drawing?', 'Clear', {danger:true, description:'All its layers are lost.'})) setItems([]);
  };
  return <div className="flex min-h-0 flex-1 flex-col px-4 pt-4 pb-4 desktop:px-6 phone:overflow-y-auto">
    <PageHeader title="Drawing"
      description={sketching ? 'Draw one line on the sheet.'
        : plot ? `${plot.strokeCount.toLocaleString()} ${plot.strokeCount===1 ? 'stroke' : 'strokes'}, ${(plot.totalLen/1000).toFixed(2)} m of ink, about ${minutes(plot.done)} min. Start it with no pen in the holder.`
        : 'A4 paper cut to 256 mm, its lower edge on the front of the bed.'}
      actions={<>
        <Button icon={Trash2} disabled={!items.length} onClick={clear}>Clear</Button>
        <Menu trigger={<Button icon={Download} loading={busy==='3mf'} disabled={!fresh}>Download</Button>} groups={[[
          {label:'.gcode.3mf', onSelect:()=>run('3mf', async ()=>download(fileName()+'.gcode.3mf', await studioFile(plot!)))},
          {label:'.gcode', onSelect:()=>download(fileName()+'.gcode', new Blob([plot!.text], {type:'text/plain'}))},
        ]]}/>
        <Button variant="primary" icon={ExternalLink} loading={busy==='studio'} disabled={!fresh} onClick={()=>run('studio', ()=>openInStudio(plot!))}>Open in Bambu Studio</Button>
      </>}/>
    <div className="flex min-h-0 flex-1 flex-col gap-4 desktop:flex-row desktop:gap-6 phone:flex-none">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-4 phone:flex-none">
        <SheetCanvas label="The sheet and its drawing" className="phone:h-[62vw] phone:max-h-[70dvh] phone:flex-none"
          onPress={press} onDrag={move} onRelease={release}
          paint={(ctx, px, accent)=>{
            paintMagnets(ctx, px, hit);
            if(fresh && plot && playback.time!==null){
              const now = positionAt(plot, playback.time), done = [...plot.moves.slice(0, now.index), {...now.move, to:now.at}];
              paintTravel(ctx, done, px);
              paintInk(ctx, done);
              paintPen(ctx, now.move, now.at, px);
              return;
            }
            if(fresh && plot) paintInk(ctx, plot.moves); else paintItems(ctx, items);
            if(current) paintHandles(ctx, current, px, accent);
            paintSketch(ctx, sketch, accent);
          }}/>
        <Player plot={plot} fresh={fresh} playback={playback}/>
      </div>
      <div className="flex min-h-0 flex-col gap-4 desktop:w-88 desktop:overflow-y-auto">
        <Card title="Add" className="shrink-0">
          <div className="grid grid-cols-2 gap-2">
            <Button icon={Type} onClick={()=>setAdding('text')}>Text</Button>
            <Button icon={Shapes} onClick={()=>setAdding('shape')}>Shape</Button>
            <Button icon={Image} onClick={()=>setAdding('picture')}>Picture</Button>
            <Button icon={Box} onClick={()=>setAdding('model')}>3D model</Button>
            <Button icon={Pencil} className="col-span-2" aria-pressed={sketching} onClick={()=>{ select(null); setSketching(!sketching); }}>Draw by hand</Button>
          </div>
        </Card>
        <Card title="Layers" flush fill className="shrink-0 desktop:min-h-72 desktop:flex-1">
          <div className="min-h-0 flex-1 overflow-y-auto border-t border-line">
            {items.length ? <List label="Layers, the top one first">
              {items.toReversed().map(item=><ListRow key={item.id} dense title={item.label} note={`${item.pen} · ${Math.round(item.width)} × ${Math.round(item.height)} mm`} picture={<PenDot pen={item.pen}/>}
                selected={item===current} onClick={()=>select(item.id)}
                actions={<>
                  <IconButton size="sm" icon={item.visible ? Eye : EyeOff} label={item.visible ? 'Hide' : 'Show'} onClick={()=>updateItem({...item, visible:!item.visible})}/>
                  <IconButton size="sm" icon={Copy} label="Duplicate" onClick={()=>duplicateItem(item)}/>
                  <IconButton size="sm" icon={Trash2} label="Delete" onClick={()=>removeItem(item.id)}/>
                </>}/>)}
            </List> : <Empty icon={Layers} title="Nothing on the sheet yet">Add text, a shape or a picture.</Empty>}
          </div>
          {current && <div className="border-t border-line p-4">
            <Field label="Pen of the selected layer">
              <PicturePicker groups={PEN_PICTURES} value={current.pen} onChange={pen=>updateItem({...current, pen:pen as PenName})}/>
            </Field>
          </div>}
        </Card>
        {problem?.items===items && <Notice tone="bad" title="No G-code for this drawing">{problem.text}</Notice>}
        {hit.length>0 && <Notice tone="warn" title="This drawing hits a magnet">
          {magnetsHit('pen') && <p>The pen goes over: {magnetsHit('pen')}.</p>}
          {magnetsHit('nozzle') && <p>The nozzle, 28.5 mm behind the pen, goes over: {magnetsHit('nozzle')}.</p>}
          <p>Keep the lines out of the red areas, and the pen’s way between them.</p>
        </Notice>}
        {fresh && plot && plot.droppedCount>0 && <Notice tone="warn">{plot.droppedCount} broken points were left out.</Notice>}
        {plot && <PrintDetails plot={plot}/>}
      </div>
    </div>
    <TextDialog open={adding==='text'} onClose={closeDialog}/>
    <ShapeDialog open={adding==='shape'} onClose={closeDialog}/>
    <PictureDialog open={adding==='picture'} onClose={closeDialog}/>
    <ModelDialog open={adding==='model'} onClose={closeDialog}/>
  </div>;
}

function addSketch(line: Path): void {
  if(line.length<3) return;
  const xs = line.map(p=>p.x), ys = line.map(p=>p.y), x = Math.min(...xs), y = Math.min(...ys);
  const w = Math.max(1,Math.max(...xs)-x), h = Math.max(1,Math.max(...ys)-y);
  const path = simplifyPath(line.map(p=>({x:p.x-x, y:p.y-y})), 0.4);
  const item = makeItem('Sketch', {paths:[path], unitW:w, unitH:h}, w, h, {x, y});
  setItems([...drawing.get().items, item], item.id);
}
