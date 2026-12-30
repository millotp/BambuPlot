import type {Path} from '../lib/geometry.ts';

const toPath = (paths: Path[]) => paths.map(path=>'M'+path.map(p=>`${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join('L')).join('');

// A few lines as an icon that fills its square. Without a size, they are fitted into it.
export function LinesPicture({paths, size}: {paths: Path[]; size?: number}) {
  const xs = paths.flat().map(p=>p.x), ys = paths.flat().map(p=>p.y);
  const x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs)-x, h = Math.max(...ys)-y, side = Math.max(w, h, 0.5)*1.3;
  const box = size ? [0, 0, size, size] : [x+w/2-side/2, y+h/2-side/2, side, side];
  return <svg viewBox={box.join(' ')} className="size-full" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    <path d={toPath(paths)} vectorEffect="non-scaling-stroke"/>
  </svg>;
}
