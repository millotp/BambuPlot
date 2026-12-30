import {Button, confirm, Dialog, PageHeader, PictureGrid, Segmented} from '@millotp/bobine';
import {ChevronLeft, ChevronRight, Trash2, Undo2} from 'lucide-react';
import {useLayoutEffect, useRef, useState, type PointerEvent} from 'react';
import {context2d} from '../../lib/canvas.ts';
import {HW_CHARSETS, HW_TOTAL_CHARS, type GlyphVersions, type Handwriting} from '../../shapes/font.ts';
import {catmullRomSmooth, dist, simplifyPath, type Path} from '../../lib/geometry.ts';
import {tracePath} from '../../shapes/svg.ts';
import {handwriting, setHandwriting} from '../../shapes/handwriting.ts';
import {LinesPicture} from '../../components/lines-picture.tsx';
import {useStore} from '../../hooks/use-store.ts';

const VERSIONS = 5, VERSION_OPTIONS = Array.from({length:VERSIONS}, (_,i)=>({value:String(i), label:String(i+1)}));
const GLYPH_PX = 60; // canvas px per glyph unit: capitals are 7 units high

export function HandwritingPage() {
  const glyphs = useStore(handwriting), drawn = Object.keys(glyphs).length;
  const [charset, setCharset] = useState<keyof typeof HW_CHARSETS>('upper');
  const [letter, setLetter] = useState<string | null>(null);
  const clear = async ()=>{
    if(await confirm('Clear your handwriting?', 'Clear', {danger:true, description:'All your letters are lost, unless a profile file has them.'})) setHandwriting({});
  };
  return <>
    <PageHeader title="Handwriting" description={`Draw your own letters, to use them in a text. ${drawn} of ${HW_TOTAL_CHARS} drawn.`}
      actions={<Button icon={Trash2} disabled={!drawn} onClick={clear}>Clear</Button>}/>
    <Segmented label="Letters" value={charset} onChange={setCharset} className="mb-5"
      options={[{value:'upper', label:'A–Z'}, {value:'lower', label:'a–z'}, {value:'digits', label:'0–9'}]}/>
    <PictureGrid label="Letters to draw" onPick={setLetter} pictures={HW_CHARSETS[charset].map(ch=>{
      const versions = (glyphs[ch] ?? []).filter(v=>v!==null);
      return {value:ch, label:ch, note:versions.length ? `${versions.length} of ${VERSIONS}` : 'Empty',
        picture:versions.length ? <LinesPicture paths={versions[0].strokes}/> : <span className="block size-full rounded-xs bg-well"/>};
    })}/>
    <Editor letter={letter} letters={HW_CHARSETS[charset]} onLetter={setLetter}/>
  </>;
}

function Editor({letter, letters, onLetter}: {letter: string | null; letters: string[]; onLetter: (letter: string | null) => void}) {
  const glyphs = useStore(handwriting);
  const [version, setVersion] = useState(0);
  const [changed, setChanged] = useState<Path[] | null>(null); // the strokes, once they differ from what is saved
  const pressed = useRef(false), canvas = useRef<HTMLCanvasElement>(null);
  const strokes = changed ?? (letter ? glyphs[letter]?.[version]?.strokes : null) ?? [];

  const go = (next: string | null, nextVersion = 0)=>{
    if(letter && changed) setHandwriting(withLetter(glyphs, letter, version, changed));
    setChanged(null); setVersion(nextVersion); onLetter(next);
  };
  const step = (by: number)=>go(letters[(letters.indexOf(letter!)+by+letters.length)%letters.length]);

  useLayoutEffect(()=>{
    if(!canvas.current) return;
    const ctx = context2d(canvas.current), {width, height} = ctx.canvas;
    ctx.fillStyle = '#f3eee0'; ctx.fillRect(0, 0, width, height);
    ctx.lineWidth = 2;
    for(const [y,color] of [[7,'rgba(0,0,0,0.25)'],[3.5,'rgba(0,0,0,0.1)']] as const){ // baseline, and half the height of capitals
      ctx.strokeStyle = color;
      ctx.beginPath(); ctx.moveTo(0,y*GLYPH_PX); ctx.lineTo(width,y*GLYPH_PX); ctx.stroke();
    }
    ctx.strokeStyle = '#1d2530'; ctx.lineWidth = 6; ctx.lineCap = ctx.lineJoin = 'round';
    for(const s of strokes){ ctx.beginPath(); tracePath(ctx, s.length===1 ? [s[0],s[0]] : s, GLYPH_PX); ctx.stroke(); } // a point shows as a dot
  });
  const pointAt = (e: PointerEvent<HTMLCanvasElement>)=>{
    const place = e.currentTarget.getBoundingClientRect(), {width, height} = e.currentTarget;
    return {x:(e.clientX-place.left)*width/place.width/GLYPH_PX, y:(e.clientY-place.top)*height/place.height/GLYPH_PX};
  };
  const lift = ()=>{ pressed.current = false; };
  return <Dialog open={letter!==null} onClose={()=>go(null)} title={`Letter ${letter ?? ''}`} size="sm"
    description="Lift the pen for a new stroke. With several versions, the text takes one at random each time."
    footer={<>
      <Button icon={ChevronLeft} onClick={()=>step(-1)}>Previous</Button>
      <Button variant="primary" icon={ChevronRight} onClick={()=>step(1)}>Next letter</Button>
    </>}>
    <div className="flex flex-col items-center gap-4">
      <Segmented label="Version" options={VERSION_OPTIONS} value={String(version)} onChange={value=>go(letter, Number(value))}/>
      <canvas ref={canvas} width={480} height={540} role="img" aria-label={`Letter ${letter ?? ''}, version ${version+1}`}
        className="w-60 cursor-crosshair touch-none rounded-sm border border-line"
        onPointerDown={e=>{
          if(!e.isPrimary) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          pressed.current = true;
          setChanged([...strokes, [pointAt(e)]]);
        }}
        onPointerMove={e=>{
          if(!pressed.current) return;
          const p = pointAt(e);
          setChanged(now=>{
            const stroke = now?.at(-1);
            return now && stroke && dist(stroke.at(-1)!, p)>0.03 ? [...now.slice(0,-1), [...stroke, p]] : now;
          });
        }}
        onPointerUp={lift} onPointerCancel={lift}/>
      <div className="flex gap-2">
        <Button size="sm" icon={Undo2} disabled={!strokes.length} onClick={()=>setChanged(strokes.slice(0,-1))}>Undo a stroke</Button>
        <Button size="sm" icon={Trash2} disabled={!strokes.length} onClick={()=>setChanged([])}>Clear</Button>
      </div>
    </div>
  </Dialog>;
}

function withLetter(glyphs: Handwriting, letter: string, version: number, strokes: Path[]): Handwriting {
  const smooth = strokes.map(s=>{
    if(s.length===1){ // a dot becomes a small diamond
      const {x,y} = s[0], r = 0.18;
      return [{x,y:y-r},{x:x+r,y},{x,y:y+r},{x:x-r,y},{x,y:y-r}];
    }
    const simple = simplifyPath(s, 0.1);
    return simple.length>=3 ? catmullRomSmooth(simple, 8) : simple;
  });
  const versions: GlyphVersions = Array.from({length:VERSIONS}, (_,i)=>glyphs[letter]?.[i] ?? null);
  versions[version] = smooth.length ? {w:Math.max(1.5, Math.max(...smooth.flat().map(p=>p.x))+0.8), strokes:smooth} : null;
  const {[letter]:_, ...others} = glyphs;
  return versions.some(v=>v) ? {...others, [letter]:versions} : others;
}
