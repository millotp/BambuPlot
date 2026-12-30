/* ================= CONTOURS OF AN INK MASK ================= */
import {pathLen, simplifyPath, type Path} from '../lib/geometry.ts';
// Distance (px) from every ink pixel to the nearest blank one, on a grid padded by
// one blank pixel. Exact Euclidean transform (Felzenszwalb & Huttenlocher).
export function inkDistance(mask: ArrayLike<number>, w: number, h: number): {D: Float64Array; W: number; H: number} {
  const W=w+2, H=h+2, n=Math.max(W,H), far=1e12;
  const D=new Float64Array(W*H);
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) if(mask[y*w+x]) D[(y+1)*W+x+1]=far;
  const f=new Float64Array(n), v=new Int32Array(n), z=new Float64Array(n+1);
  function pass(off: number, stride: number, len: number){
    for(let i=0;i<len;i++) f[i]=D[off+i*stride];
    let k=0; v[0]=0; z[0]=-Infinity; z[1]=Infinity;
    for(let q=1;q<len;q++){
      let t;
      while((t=((f[q]+q*q)-(f[v[k]]+v[k]*v[k]))/(2*(q-v[k])))<=z[k]) k--;
      v[++k]=q; z[k]=t; z[k+1]=Infinity;
    }
    k=0;
    for(let q=0;q<len;q++){ while(z[k+1]<q) k++; D[off+q*stride]=(q-v[k])**2+f[v[k]]; }
  }
  for(let x=0;x<W;x++) pass(x,W,H);
  for(let y=0;y<H;y++) pass(y*W,1,W);
  for(let i=0;i<D.length;i++) D[i]=Math.sqrt(D[i]);
  return {D,W,H};
}
// Closed smooth rings inside the ink at depths first, first+spacing, … (px),
// found with marching squares on the distance field.
export function contourRings(mask: ArrayLike<number>, w: number, h: number, spacing: number, first: number): Path[] {
  const {D,W,H}=inkDistance(mask,w,h);
  const base=0.5+first;                 // the ink edge lies half a pixel before distance 1
  const levels: Map<number, number>[]=[];                      // per level: crossed grid edge -> next crossed edge
  const tl=[0,0,0,0], edge=[0,0,0,0];
  for(let y=0;y<H-1;y++) for(let x=0;x<W-1;x++){
    const i=y*W+x;
    tl[0]=D[i]; tl[1]=D[i+1]; tl[2]=D[i+W+1]; tl[3]=D[i+W];
    const hi=Math.max(tl[0],tl[1],tl[2],tl[3]);
    if(hi<=base) continue;
    const lo=Math.min(tl[0],tl[1],tl[2],tl[3]);
    edge[0]=2*i; edge[1]=2*(i+1)+1; edge[2]=2*(i+W); edge[3]=2*i+1; // even = horizontal, odd = vertical
    for(let l=Math.max(0,Math.ceil((lo-base)/spacing)); base+l*spacing<hi; l++){
      const L=base+l*spacing, next=levels[l]||(levels[l]=new Map());
      for(let e=0;e<4;e++){
        if(!(tl[e]>L && tl[(e+1)%4]<=L)) continue;         // leaving the ink here…
        for(let k=1;k<4;k++){ const g=(e+k)%4;
          if(tl[g]<=L && tl[(g+1)%4]>L){ next.set(edge[e],edge[g]); break; } } // …re-entering there
      }
    }
  }
  const rings: Path[]=[];
  levels.forEach((next,l)=>{
    const L=base+l*spacing;
    const pointOn=(key: number)=>{
      const i=key>>1, j=i+(key&1?W:1), t=(L-D[i])/(D[j]-D[i]);
      const x=i%W-0.5, y=Math.floor(i/W)-0.5;
      return key&1 ? {x,y:y+t} : {x:x+t,y};
    };
    for(const start of next.keys()){
      if(!next.has(start)) continue;
      const ring: Path=[];
      for(let key: number | undefined=start; key!==undefined && next.has(key);){ ring.push(pointOn(key)); const to=next.get(key); next.delete(key); key=to; }
      ring.push(ring[0]);
      if(pathLen(ring)>=4) rings.push(simplifyPath(ring,0.4));
    }
  });
  return rings;
}
