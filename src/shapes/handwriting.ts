import {toast} from '@millotp/bobine';
import {readHandwriting, type Handwriting} from './font.ts';
import {store} from '../lib/store.ts';
import {readSaved, save} from '../lib/saved.ts';

const KEY = 'bambuplot-handwriting';
export const handwriting = store<Handwriting>(readHandwriting(readSaved(KEY)));
export function setHandwriting(glyphs: Handwriting): void {
  handwriting.set(glyphs);
  if(!save(KEY, glyphs)) toast.error('Your browser could not save the letters', {description:'Save your profile to a file in Pens.'});
}
