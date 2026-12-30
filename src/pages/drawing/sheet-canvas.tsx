import {cx, useShownTheme, useSize, withShownColors} from '@millotp/bobine';
import {useLayoutEffect, useMemo, useRef, type PointerEvent} from 'react';
import {context2d} from '../../lib/canvas.ts';
import {SHEET, type Point} from '../../lib/geometry.ts';
import {paintRulers, paintSheet} from './paint.ts';

const RULER = 28; // px left of and above the paper, for the numbers
const EDGE = 8;   // px right of and below it, for the handles

// The paper as large as its place allows, with what paint draws on it. Points and px (one screen pixel) are in mm.
export function SheetCanvas({label, paint, onPress, onDrag, onRelease, className}: {
  label: string;
  paint: (ctx: CanvasRenderingContext2D, px: number, accent: string) => void;
  onPress?: (at: Point, px: number) => void;
  onDrag?: (at: Point) => void;
  onRelease?: () => void;
  className?: string;
}) {
  const [box, [w, h]] = useSize<HTMLDivElement>();
  const canvas = useRef<HTMLCanvasElement>(null), pressed = useRef(false);
  const theme = useShownTheme();
  // oxlint-disable-next-line react/exhaustive-deps -- the variables' values follow the theme
  const colors = useMemo(()=>withShownColors({ruler:'var(--muted)', accent:'var(--accent)'}), [theme]);
  const sheetW = SHEET.x1-SHEET.x0, sheetH = SHEET.y1-SHEET.y0;
  const scale = Math.max(0.3, Math.min((w-RULER-EDGE)/sheetW, (h-RULER-EDGE)/sheetH)), px = 1/scale;
  const width = sheetW*scale+RULER+EDGE, height = sheetH*scale+RULER+EDGE;

  useLayoutEffect(()=>{
    if(!canvas.current || !w || !h) return;
    const dpr = devicePixelRatio, ctx = context2d(canvas.current);
    const cw = Math.round(width*dpr), ch = Math.round(height*dpr);
    if(ctx.canvas.width!==cw || ctx.canvas.height!==ch){ ctx.canvas.width = cw; ctx.canvas.height = ch; }
    ctx.resetTransform();
    ctx.clearRect(0, 0, cw, ch);
    ctx.setTransform(scale*dpr, 0, 0, scale*dpr, (RULER-SHEET.x0*scale)*dpr, (RULER-SHEET.y0*scale)*dpr);
    paintSheet(ctx, px);
    paintRulers(ctx, px, colors.ruler);
    paint(ctx, px, colors.accent);
  });

  const pointAt = (e: PointerEvent<HTMLCanvasElement>): Point => {
    const place = e.currentTarget.getBoundingClientRect();
    return {x:(e.clientX-place.left-RULER)*px+SHEET.x0, y:(e.clientY-place.top-RULER)*px+SHEET.y0};
  };
  const release = ()=>{ if(pressed.current){ pressed.current = false; onRelease?.(); } };
  return <div ref={box} className={cx('relative grid min-h-0 min-w-0 flex-1 place-items-center overflow-hidden', className)}>
    <canvas ref={canvas} role="img" aria-label={label} style={{width, height}} className={cx('absolute', onPress && 'touch-none')}
      onPointerDown={e=>{
        if(!onPress || !e.isPrimary || e.button) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        pressed.current = true;
        onPress(pointAt(e), px);
      }}
      onPointerMove={e=>{ if(pressed.current && e.isPrimary) onDrag?.(pointAt(e)); }}
      onPointerUp={release} onPointerCancel={release}/>
  </div>;
}
