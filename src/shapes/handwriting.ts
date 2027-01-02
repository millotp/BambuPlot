import {readStored, toast, writeStored} from '@millotp/bobine';
import {readHandwriting, type Handwriting} from './font.ts';
import {store} from '../lib/store.ts';

const KEY = 'bambuplot-handwriting';
export const handwriting = store<Handwriting>(readHandwriting(readStored<unknown>(KEY, null)));
export function setHandwriting(glyphs: Handwriting): void {
  handwriting.set(glyphs);
  if(!writeStored(KEY, glyphs)) toast.error('Your browser could not save the letters', {description:'Save your profile to a file in Pens.'});
}
