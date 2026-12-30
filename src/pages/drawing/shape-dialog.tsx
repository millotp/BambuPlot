import {Button, Dialog, messageOf, PictureGrid, Switch, toast} from '@millotp/bobine';
import {useState} from 'react';
import {buildShapeItem, SHAPES, type ShapeName} from '../../shapes/shapes.ts';
import {addLayers} from '../../plot/drawing.ts';
import {FillFields, FIRST_FILL} from './fill-fields.tsx';
import {LinesPicture} from '../../components/lines-picture.tsx';

const PICTURES = Object.entries(SHAPES).map(([value,{label,path}])=>({value, label, picture:<LinesPicture paths={[path]} size={150}/>}));

export function ShapeDialog({open, onClose}: {open: boolean; onClose: () => void}) {
  const [shape, setShape] = useState<ShapeName>('rect');
  const [filled, setFilled] = useState(false), [fill, setFill] = useState(FIRST_FILL);
  const add = ()=>{
    try{ addLayers([buildShapeItem(shape, filled ? fill : null)]); onClose(); }
    catch(err){ toast.error(messageOf(err)); }
  };
  return <Dialog open={open} onClose={onClose} title="Add a shape" placement="side"
    footer={<Button variant="primary" onClick={add}>Add to the sheet</Button>}>
    <div className="flex flex-col gap-5">
      <PictureGrid label="Shape" pictures={PICTURES} value={shape} onPick={value=>setShape(value as ShapeName)}/>
      <Switch label="Filled" checked={filled} onChange={setFilled}/>
      {filled && <FillFields fill={fill} onChange={setFill}/>}
    </div>
  </Dialog>;
}
