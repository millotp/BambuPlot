import {Checkbox, Field, Select, Slider} from '@millotp/bobine';
import type {Fill} from '../../shapes/fills.ts';

const STYLES = [
  {value:'contour', label:'Follow the shape'},
  {value:'hilbert', label:'Hilbert curve'},
  {value:'dots', label:'Dots (slow: one pen lift each)'},
  {value:'line', label:'One line through dots'},
  {value:'waves', label:'Waves'},
  {value:'spiral', label:'Spiral'},
  {value:'tonal', label:'Tonal cross-hatch'},
  {value:'0', label:'Horizontal lines'},
  {value:'45', label:'Diagonal lines, 45°'},
  {value:'90', label:'Vertical lines'},
  {value:'135', label:'Diagonal lines, 135°'},
];
export const FIRST_FILL: Fill = {density:4, angle:'contour', cross:false};

export function FillFields({fill, onChange, fixedDensity}: {
  fill: Fill;
  onChange: (fill: Fill) => void;
  fixedDensity?: boolean; // something else sets the space between the lines
}) {
  return <>
    <Field label="Fill">
      <Select options={STYLES} value={String(fill.angle)} onChange={e=>{
        const angle = e.target.value;
        onChange({...fill, angle:/^\d+$/.test(angle) ? Number(angle) : angle});
      }}/>
    </Field>
    {typeof fill.angle==='number' && <Checkbox label="Cross-hatch" checked={fill.cross} onChange={cross=>onChange({...fill, cross})}/>}
    {!fixedDensity && <Slider label="Space between lines" min={2} max={40} value={fill.density} onChange={density=>onChange({...fill, density})}/>}
  </>;
}
