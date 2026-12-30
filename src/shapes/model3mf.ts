/* ================= 3MF IMPORT =================
   A .3mf file is a ZIP archive containing an XML mesh description.
   We extract all triangle meshes, apply the per-item transform from the
   <build> section, turn them to the view chosen in the preview, then
   produce either:
     (a) a clean vector outline — the contour and sharp edges visible in
         that view, chained into polylines; or
     (b) a raster silhouette that feeds the existing hatch pipeline.
   Everything runs in the browser; nothing is sent to a server. */
import JSZip from 'jszip';
import {context2d} from '../lib/canvas.ts';
import {fillPicture, rasterSize, type Fill} from './fills.ts';
import {bedH, clamp, pathLen, type Drawing, type Path} from '../lib/geometry.ts';
import {makeItem, type Item} from '../plot/items.ts';

interface Vertex { x: number; y: number; z: number }
type Triangle = [number, number, number];
type Vec3 = [number, number, number];
export interface Mesh { vertices: Vertex[]; triangles: Triangle[]; modelName: string } // in mm
const MM_PER_UNIT: Partial<Record<string, number>> = {micron:0.001, centimeter:10, inch:25.4, foot:304.8, meter:1000}; // a file without a unit is in mm
export interface MeshView extends Mesh { // turned: x right, y up, z towards the viewer
  allTriangles: Triangle[]; // triangles leaves out those seen edge-on
  minX: number; minY: number; modelW: number; modelH: number;
}
interface Segment { ax: number; ay: number; bx: number; by: number }
export async function load3MFFile(file: File): Promise<Mesh> {
  let zip: JSZip;
  try{ zip = await JSZip.loadAsync(file); }
  catch(cause){ throw new Error('This is not a 3MF file.', {cause}); }

  // Locate the root model file (standard path, or via _rels)
  let modelPath = '3D/3dmodel.model';
  try{
    const relsText = await zip.file('_rels/.rels')!.async('text');
    const relsDoc = new DOMParser().parseFromString(relsText,'text/xml');
    const rel = relsDoc.querySelector('Relationship[Type$="3dmodel"],Relationship[Type$="/3dmodel"]');
    if(rel){ const t = rel.getAttribute('Target')!.replace(/^\//,''); if(t) modelPath=t; }
  } catch{ /* keep the standard path */ }

  const modelText = await zip.file(modelPath)?.async('text');
  if(!modelText) throw new Error('Could not find 3D model data in this file (tried '+modelPath+').');

  const doc = new DOMParser().parseFromString(modelText,'text/xml');

  // Bambu Studio keeps each mesh in its own model file, named by p:path. Ids are only unique within a file.
  const refKey = (el: Element, path: string)=>{
    const p = el.getAttributeNS('http://schemas.microsoft.com/3dmanufacturing/production/2015/06','path') || el.getAttribute('p:path');
    return (p ? p.replace(/^\//,'') : path)+'#'+el.getAttribute('objectid');
  };

  // Collect all object meshes and component lists by file and id
  const objectMeshes = new Map<string, {verts: Vec3[]; tris: Triangle[]}>();
  const objectComps = new Map<string, {key: string; transform: string | null}[]>();
  const readObjects = (doc: Document, path: string)=>doc.querySelectorAll('object').forEach(obj=>{
    const id = path+'#'+obj.getAttribute('id');
    const meshEl = obj.querySelector('mesh');
    if(meshEl){
      const verts: Vec3[]=[], tris: Triangle[]=[], num=(el: Element, name: string)=>Number(el.getAttribute(name) ?? NaN);
      meshEl.querySelectorAll('vertex').forEach(v=>
        verts.push([num(v,'x'),num(v,'y'),num(v,'z')]));
      meshEl.querySelectorAll('triangle').forEach(t=>
        tris.push([num(t,'v1'),num(t,'v2'),num(t,'v3')]));
      objectMeshes.set(id,{verts,tris});
    }
    const comps: {key: string; transform: string | null}[]=[];
    obj.querySelectorAll('component').forEach(c=>
      comps.push({key:refKey(c,path), transform:c.getAttribute('transform')}));
    if(comps.length) objectComps.set(id,comps);
  });
  const items = [...doc.querySelectorAll('build item')].map(i=>({key:refKey(i,modelPath), transform:i.getAttribute('transform')}));
  readObjects(doc, modelPath);
  const read = new Set([modelPath]);
  for(;;){
    const path = [...items, ...[...objectComps.values()].flat()].map(r=>r.key.slice(0,r.key.lastIndexOf('#'))).find(p=>!read.has(p));
    if(!path) break;
    read.add(path);
    const text = await zip.file(path)?.async('text');
    if(!text) throw new Error('This file is incomplete: '+path+' is missing.');
    readObjects(new DOMParser().parseFromString(text,'text/xml'), path);
  }

  // 3MF transform: "m00 m01 m02 m10 m11 m12 m20 m21 m22 m30 m31 m32" (column-major 4×3)
  function parseTransform(str: string | null): number[] | null {
    if(!str) return null;
    const m=str.trim().split(/\s+/).map(Number);
    return m.length>=12 ? m : null;
  }
  function applyTransform(v: Vec3, m: number[] | null): Vec3 {
    if(!m) return v;
    return [m[0]*v[0]+m[3]*v[1]+m[6]*v[2]+m[9],
            m[1]*v[0]+m[4]*v[1]+m[7]*v[2]+m[10],
            m[2]*v[0]+m[5]*v[1]+m[8]*v[2]+m[11]];
  }

  // The transform that applies inner first, then outer
  function combine(outer: number[] | null, inner: number[] | null): number[] | null {
    if(!outer||!inner) return outer||inner;
    const o=applyTransform([0,0,0],outer), col=(i: number)=>applyTransform(inner.slice(i,i+3) as Vec3,outer);
    return [0,3,6].flatMap(i=>col(i).map((x,k)=>x-o[k])).concat(col(9));
  }

  // Recursively expand components into flat vertex/triangle lists
  const seen = new Set<string>();
  function resolveObj(objId: string, xform: number[] | null, outV: Vertex[], outT: Triangle[]){
    if(seen.has(objId)) return; // avoid infinite loops from circular refs
    seen.add(objId);
    const mesh = objectMeshes.get(objId);
    if(mesh){
      const base=outV.length;
      mesh.verts.forEach(v=>{ const tv=applyTransform(v,xform); outV.push({x:tv[0],y:tv[1],z:tv[2]}); });
      mesh.tris.forEach(t=>outT.push([base+t[0],base+t[1],base+t[2]]));
    }
    (objectComps.get(objId)||[]).forEach(c=>{
      resolveObj(c.key, combine(xform,parseTransform(c.transform)), outV, outT);
    });
    seen.delete(objId);
  }

  const allV: Vertex[]=[], allT: Triangle[]=[];
  // Use build items with their per-instance transforms
  items.forEach(i=>resolveObj(i.key, parseTransform(i.transform), allV, allT));
  // Fallback: just dump every mesh object directly
  if(allV.length===0){
    objectMeshes.forEach((_,id)=>resolveObj(id,null,allV,allT));
  }

  if(allV.length===0) throw new Error(Object.keys(zip.files).some(n=>n.endsWith('.gcode'))
    ? 'This is a sliced print file with no 3D model in it. Use the project .3mf instead.' : 'No 3D geometry found in this file.');

  const triangles = allT.filter(t=>t.every(i=>i>=0 && i<allV.length));
  if(triangles.length===0) throw new Error('No usable triangles found in this file.');
  const mm = MM_PER_UNIT[doc.documentElement.getAttribute('unit') ?? ''] ?? 1;
  return {vertices:allV.map(v=>({x:v.x*mm, y:v.y*mm, z:v.z*mm})), triangles, modelName:file.name.replace(/\.3mf$/i,'')};
}

export function view3MF(mesh: Mesh, spin: number, tilt: number): MeshView {
  const trig = (f: (rad: number) => number, deg: number)=>Math.round(f(deg*Math.PI/180)*1e12)/1e12; // exact 0 and 1 at right angles
  const cs=trig(Math.cos,spin), sn=trig(Math.sin,spin), ct=trig(Math.cos,tilt), st=trig(Math.sin,tilt);
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  const V = mesh.vertices.map(v=>{
    const x=cs*v.x-sn*v.y, r=sn*v.x+cs*v.y, y=ct*r-st*v.z;
    if(x<minX) minX=x; if(x>maxX) maxX=x; if(y<minY) minY=y; if(y>maxY) maxY=y;
    return {x, y, z:st*r+ct*v.z};
  });
  const triangles = mesh.triangles.filter(([a,b,c])=>
    Math.abs((V[b].x-V[a].x)*(V[c].y-V[a].y)-(V[b].y-V[a].y)*(V[c].x-V[a].x)) > 1e-8);
  return {vertices:V, triangles, allTriangles:mesh.triangles, modelName:mesh.modelName,
    minX, minY, modelW:maxX-minX, modelH:maxY-minY};
}

// Depth (and optionally brightness) of the nearest surface at each pixel; pixel = (x*scale+ox, oy-y*scale).
function depthMap3MF({vertices:V,triangles}: Mesh, w: number, h: number, scale: number, ox: number, oy: number, shade?: Float32Array): Float32Array {
  const depth=new Float32Array(w*h).fill(-Infinity);
  for(const [a,b,c] of triangles){
    const A=V[a],B=V[b],C=V[c];
    const ax=A.x*scale+ox, ay=oy-A.y*scale, bx=B.x*scale+ox, by=oy-B.y*scale, cx=C.x*scale+ox, cy=oy-C.y*scale;
    const area=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
    if(!area) continue;
    let light=0;
    if(shade){
      const ux=B.x-A.x,uy=B.y-A.y,uz=B.z-A.z, vx=C.x-A.x,vy=C.y-A.y,vz=C.z-A.z;
      const nx=uy*vz-uz*vy, ny=uz*vx-ux*vz, nz=ux*vy-uy*vx, k=(nz<0?-1:1)/(Math.hypot(nx,ny,nz)||1);
      light=0.3+0.7*Math.max(0,(-0.35*nx+0.5*ny+0.79*nz)*k);
    }
    const x0=Math.max(0,Math.ceil(Math.min(ax,bx,cx)-0.5)), x1=Math.min(w-1,Math.floor(Math.max(ax,bx,cx)-0.5));
    const y0=Math.max(0,Math.ceil(Math.min(ay,by,cy)-0.5)), y1=Math.min(h-1,Math.floor(Math.max(ay,by,cy)-0.5));
    for(let y=y0;y<=y1;y++) for(let x=x0;x<=x1;x++){
      const px=x+0.5, py=y+0.5;
      const wb=((px-ax)*(cy-ay)-(py-ay)*(cx-ax))/area, wc=((bx-ax)*(py-ay)-(by-ay)*(px-ax))/area;
      if(wb<0||wc<0||wb+wc>1) continue;
      const z=A.z+wb*(B.z-A.z)+wc*(C.z-A.z), i=y*w+x;
      if(z>depth[i]){ depth[i]=z; if(shade) shade[i]=light; }
    }
  }
  return depth;
}

export function preview3MF(cv: HTMLCanvasElement, mesh: Mesh, view: MeshView, flipY: boolean): void {
  const ctx=context2d(cv), W=cv.width, H=cv.height;
  // The scale fits the model's longest diagonal, so it keeps its size while it turns.
  const lo=[Infinity,Infinity,Infinity], hi=[-Infinity,-Infinity,-Infinity];
  for(const v of mesh.vertices) [v.x,v.y,v.z].forEach((c,i)=>{ if(c<lo[i]) lo[i]=c; if(c>hi[i]) hi[i]=c; });
  const scale=(Math.min(W,H)-16)/Math.hypot(hi[0]-lo[0],hi[1]-lo[1],hi[2]-lo[2]);
  const shade=new Float32Array(W*H);
  const depth=depthMap3MF(view, W, H, scale, W/2-(view.minX+view.modelW/2)*scale, H/2+(view.minY+view.modelH/2)*scale, shade);
  const img=ctx.createImageData(W,H);
  for(let i=0;i<depth.length;i++){
    if(depth[i]===-Infinity) continue;
    const row=Math.floor(i/W), o=4*((flipY?row:H-1-row)*W+i%W), l=shade[i];
    img.data[o]=243*l; img.data[o+1]=238*l; img.data[o+2]=224*l; img.data[o+3]=255;
  }
  ctx.putImageData(img,0,0);
}

// The lines a drawing of this view needs: the contour, open edges and creases sharper than 30°,
// without the parts hidden behind the model.
function visibleEdges3MF(view: MeshView): Segment[] {
  const {vertices:V,allTriangles,minX,minY,modelW,modelH}=view;
  const edges=new Map<number, Vec3[]>(), N=V.length;
  for(const tri of allTriangles){
    const [A,B,C]=tri.map(i=>V[i]);
    const ux=B.x-A.x,uy=B.y-A.y,uz=B.z-A.z, vx=C.x-A.x,vy=C.y-A.y,vz=C.z-A.z;
    const n: Vec3=[uy*vz-uz*vy, uz*vx-ux*vz, ux*vy-uy*vx], len=Math.hypot(...n);
    if(!len) continue;
    for(let i=0;i<3;i++) n[i]/=len;
    for(let i=0;i<3;i++){
      const a=tri[i], b=tri[(i+1)%3], k=Math.min(a,b)*N+Math.max(a,b), e=edges.get(k);
      if(e) e.push(n); else edges.set(k,[n]);
    }
  }
  const size=Math.max(modelW,modelH), scale=1400/size, w=Math.ceil(modelW*scale)+6, h=Math.ceil(modelH*scale)+6;
  const ox=3-minX*scale, oy=3+(minY+modelH)*scale;
  const depth=depthMap3MF(view, w, h, scale, ox, oy);
  const visible=([x,y,z]: Vec3)=>{ // against the farthest nearby pixel, as a line on a contour shares its pixel with what is behind
    const px=Math.floor(x*scale+ox), py=Math.floor(oy-y*scale);
    let far=Infinity;
    for(let j=py-1;j<=py+1;j++) for(let i=px-1;i<=px+1;i++) far=Math.min(far, i<0||j<0||i>=w||j>=h ? -Infinity : depth[j*w+i]);
    return z>=far-0.5/scale;
  };
  const segs: Segment[]=[], done=new Set<string>(), q=(v: number)=>Math.round(v/size*5000);
  edges.forEach((ns,k)=>{
    const front=ns.map(n=>n[2]>1e-6);
    const line = ns.length===1 || front.some(f=>f!==front[0]) ||
      ns.some(n=>n[0]*ns[0][0]+n[1]*ns[0][1]+n[2]*ns[0][2]<0.866);
    if(!line) return;
    const A=V[Math.floor(k/N)], B=V[k%N], len=Math.hypot(B.x-A.x,B.y-A.y);
    if(len<size*1e-5) return; // seen end-on
    const steps=Math.max(1,Math.ceil(len*scale/2)), at=(t: number): Vec3=>[A.x+(B.x-A.x)*t, A.y+(B.y-A.y)*t, A.z+(B.z-A.z)*t];
    for(let i=0,from=-1;i<=steps;i++){
      const on = i<steps && visible(at((i+0.5)/steps));
      if(on && from<0) from=i;
      if(!on && from>=0){
        const [ax,ay]=at(from/steps), [bx,by]=at(i/steps), whole=from===0&&i===steps;
        const key=[[q(ax),q(ay)].join(),[q(bx),q(by)].join()].sort().join(' ');
        // front and back edges often fall on the same line: draw it once
        if((whole||i-from>1) && !done.has(key)){ done.add(key); segs.push({ax,ay,bx,by}); }
        from=-1;
      }
    }
  });
  return segs;
}

// Greedily chains flat edge segments into continuous polylines so the
// plotter lifts the pen as rarely as possible.
function chainSegments(segs: Segment[], tol: number): Path[] {
  const key=(x: number, y: number)=>`${Math.round(x/tol)},${Math.round(y/tol)}`;

  // adjacency: point key -> [{to: pointKey, x, y, idx}]
  const adj=new Map<string, {to: string; x: number; y: number; idx: number}[]>();
  segs.forEach((s,i)=>{
    const ka=key(s.ax,s.ay),kb=key(s.bx,s.by);
    if(!adj.has(ka)) adj.set(ka,[]);
    if(!adj.has(kb)) adj.set(kb,[]);
    adj.get(ka)!.push({to:kb,x:s.bx,y:s.by,idx:i});
    adj.get(kb)!.push({to:ka,x:s.ax,y:s.ay,idx:i});
  });

  const used=new Uint8Array(segs.length);
  const chains: Path[]=[];
  for(let si=0;si<segs.length;si++){
    if(used[si]) continue;
    used[si]=1;
    const chain=[{x:segs[si].ax,y:segs[si].ay},{x:segs[si].bx,y:segs[si].by}];
    // extend one end, then the other
    for(let end=0;end<2;end++){
      let curKey=key(chain.at(-1)!.x,chain.at(-1)!.y);
      while(true){
        const nb=(adj.get(curKey)||[]).find(n=>!used[n.idx]);
        if(!nb) break;
        used[nb.idx]=1; chain.push({x:nb.x,y:nb.y}); curKey=nb.to;
      }
      chain.reverse();
    }
    chains.push(chain);
  }
  return chains;
}

const defaultHeight = (view: MeshView)=>clamp(view.modelH, 20, bedH*0.6);
const makeModelItem = (view: MeshView, drawing: Drawing, redraw: Item['redraw'] = null)=>
  makeItem('3MF: '+view.modelName.slice(0,20), drawing, defaultHeight(view)*view.modelW/view.modelH, defaultHeight(view), {redraw});

export function build3MFOutlineItem(view: MeshView, flipY: boolean): Item {
  const {minX, minY, modelW, modelH} = view, flip = (y: number)=>flipY ? modelH-(y-minY) : y-minY;
  const segs = visibleEdges3MF(view).map(s=>({ax:s.ax-minX, ay:flip(s.ay), bx:s.bx-minX, by:flip(s.by)}));
  // Curved surfaces leave specks where the contour flickers between facets: each would cost a pen lift.
  const speck = Math.max(modelW,modelH)*0.005;
  const paths = chainSegments(segs, Math.max(0.005, Math.min(modelW,modelH)*0.0003)).filter(c=>pathLen(c)>speck);
  if(!paths.length) throw new Error('No edges found: try the filled style.');
  return makeModelItem(view, {paths, unitW:modelW, unitH:modelH});
}
function fillSilhouette(view: MeshView, flipY: boolean, fill: Fill, heightMm: number): Drawing {
  const {vertices, triangles, minX, minY, modelW, modelH} = view, {w, h} = rasterSize(modelW/modelH, heightMm);
  const scale = Math.min(w/modelW,h/modelH)*0.97, padX = (w-modelW*scale)/2, padY = (h-modelH*scale)/2;
  const at = (v: Vertex): [number, number]=>{ const y = (v.y-minY)*scale+padY; return [(v.x-minX)*scale+padX, flipY ? h-y : y]; };
  return fillPicture(ctx=>{
    ctx.fillStyle = '#000';
    for(const [a,b,c] of triangles){
      ctx.beginPath();
      ctx.moveTo(...at(vertices[a])); ctx.lineTo(...at(vertices[b])); ctx.lineTo(...at(vertices[c]));
      ctx.closePath(); ctx.fill();
    }
  }, w, h, fill);
}
export function build3MFHatchItem(view: MeshView, flipY: boolean, fill: Fill): Item {
  const redraw = (_: number, h: number)=>fillSilhouette(view, flipY, fill, h), drawing = redraw(0, defaultHeight(view));
  if(!drawing.paths.length) throw new Error('Nothing to draw: try lines closer together.');
  return makeModelItem(view, drawing, redraw);
}
