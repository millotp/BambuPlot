import {PENS, type PenName} from '../plot/pens.ts';

export const PenDot = ({pen}: {pen: PenName}) =>
  <span aria-hidden className="size-4 shrink-0 rounded-full border border-edge" style={{background:PENS[pen]}}/>;
