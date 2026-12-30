/* ================= PEN ROUTE =================
   Decides how the pen gets around the drawing: which lines it draws without
   lifting (linkStrokes) and in which order (orderStrokes, improveOrder). */
import {clamp, dist, pathLen, simplifyPath, type Path, type Point} from '../lib/geometry.ts';
const RETRACE_MM = 5; // going back further saves few lifts and darkens more of the drawing

export function routeStrokes(strokes: Path[], pos: Point, gap: number): Path[]{
  const linked = gap>0 ? linkStrokes(strokes, gap) : strokes;
  return improveOrder(orderStrokes(linked, pos), pos);
}

// Joins strokes that touch, or nearly do (up to gap mm), into as few pen-down paths as possible.
// The lines form a graph: its nodes are the line ends and the places where an end meets another line.
// A path passes through a node by entering and leaving it, so only nodes with an odd number of lines
// need a lift. Pairs of those are linked by going back over the short piece of line between them.
interface Cut { at: number; p: Point; id: number }                              // at = segment number + fraction along it
interface Edge { a: number; b: number; pts: Path; len: number; link: boolean } // pts go from node a to node b; a link may stay undrawn
function linkStrokes(strokes: Path[], gap: number): Path[]{
  const isDot = (s: Path)=>pathLen(s)<0.1; // linking dots would turn them into lines
  const dots = strokes.filter(isDot), lines = strokes.filter(s=>!isDot(s));
  // --- where does each line end meet another line?
  const cell=Math.max(1,2*gap), cells=new Map<number, number[]>(), cellOf=(v: number)=>Math.floor(v/cell), keyOf=(x: number, y: number)=>x*100003+y;
  lines.forEach((s,si)=>{
    for(let k=0;k<s.length-1;k++){
      const n=Math.max(1,Math.ceil(dist(s[k],s[k+1])/cell*2));
      let last: number | undefined;
      for(let i=0;i<=n;i++){
        const key=keyOf(cellOf(s[k].x+(s[k+1].x-s[k].x)*i/n), cellOf(s[k].y+(s[k+1].y-s[k].y)*i/n));
        if(key===last) continue;
        last=key;
        const c=cells.get(key); if(c) c.push(si,k); else cells.set(key,[si,k]);
      }
    }
  });
  const cuts: Cut[][]=lines.map(s=>[{at:0,p:s[0],id:0},{at:s.length-1,p:s[s.length-1],id:0}]);
  const links: {a: Cut; b: Cut; len: number}[]=[];
  lines.forEach((s,si)=>{
    for(const end of [cuts[si][0],cuts[si][1]]){
      const p=end.p, near=new Map<number, {d: number; at: number; p: Point}>(), cx=cellOf(p.x), cy=cellOf(p.y);
      for(let x=cx-1;x<=cx+1;x++) for(let y=cy-1;y<=cy+1;y++){
        const c=cells.get(keyOf(x,y)); if(!c) continue;
        for(let i=0;i<c.length;i+=2){
          if(c[i]===si) continue;
          const a=lines[c[i]][c[i+1]], b=lines[c[i]][c[i+1]+1], dx=b.x-a.x, dy=b.y-a.y;
          const t=clamp(((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1),0,1), q={x:a.x+dx*t,y:a.y+dy*t}, d=dist(p,q);
          if(d<=gap && d<(near.get(c[i])?.d ?? Infinity)) near.set(c[i],{d,at:c[i+1]+t,p:q});
        }
      }
      for(const [other,{d,at,p:q}] of near){
        // Reuse a nearby cut, so that lines meeting at one spot share a node.
        let cut=cuts[other].find(c=>dist(c.p,q)<0.02);
        if(!cut) cuts[other].push(cut={at,p:q,id:0});
        links.push({a:end,b:cut,len:d});
      }
    }
    if(dist(s[0],s[s.length-1])<=gap) links.push({a:cuts[si][0],b:cuts[si][1],len:dist(s[0],s[s.length-1])});
  });
  // --- the graph
  const nodes: number[][]=[], edges: Edge[]=[];
  cuts.forEach((list,si)=>{
    list.sort((a,b)=>a.at-b.at).forEach(c=>{ c.id=nodes.length; nodes.push([]); });
    for(let i=1;i<list.length;i++){
      const a=list[i-1], b=list[i], pts=[a.p];
      for(let k=Math.floor(a.at)+1;k<b.at;k++) pts.push(lines[si][k]);
      pts.push(b.p);
      edges.push({a:a.id,b:b.id,pts,len:pathLen(pts),link:false});
    }
  });
  for(const l of links) edges.push({a:l.a.id,b:l.b.id,pts:[l.a.p,l.b.p],len:l.len,link:true});
  edges.forEach((e,i)=>{ nodes[e.a].push(i); nodes[e.b].push(i); });
  const parent=nodes.map((_,i)=>i), find=(i: number)=>{ while(parent[i]!==i) i=parent[i]=parent[parent[i]]; return i; };
  const uses: {e: number; a: number; b: number; done: boolean}[]=[], usesAt: number[][]=nodes.map(()=>[]); // the edges the pen will follow; one may be used twice
  const use=(e: number, a: number, b: number)=>{ usesAt[a].push(uses.length); usesAt[b].push(uses.length); uses.push({e,a,b,done:false}); };
  edges.forEach((e,i)=>{ if(!e.link){ use(i,e.a,e.b); parent[find(e.a)]=find(e.b); } });
  edges.map((_,i)=>i).filter(i=>edges[i].link).sort((i,j)=>edges[i].len-edges[j].len).forEach(i=>{
    const e=edges[i], a=find(e.a), b=find(e.b);
    if(a!==b){ parent[a]=b; use(i,e.a,e.b); }
  });
  // --- pair up odd nodes, nearest first; each group of lines keeps two, where its path starts and ends
  const odd=nodes.map((_,i)=>usesAt[i].length%2===1), oddIn=new Map<number, number>();
  odd.forEach((o,i)=>{ if(o) oddIn.set(find(i),(oddIn.get(find(i))||0)+1); });
  for(const reach of [0.001,0.5,1,2,RETRACE_MM]) for(let from=0;from<nodes.length;from++){
    const group=find(from);
    if(!odd[from] || (oddIn.get(group)!<=2 && reach>0.001)) continue;
    const via=nearestOdd(from, reach);
    if(!via) continue;
    let n=via.to;
    odd[from]=odd[n]=false; oddIn.set(group,oddIn.get(group)!-2);
    while(n!==from){ const i=via.back.get(n)!, e=edges[i], m=e.a===n?e.b:e.a; use(i,m,n); n=m; }
  }
  // Shortest way along the lines to another odd node, at most reach mm (Dijkstra with a binary heap).
  function nearestOdd(from: number, reach: number){
    const best=new Map([[from,0]]), back=new Map<number, number>(), heap: [d: number, node: number][]=[[0,from]];
    while(heap.length){
      const [d,n]=heap[0], end=heap.pop()!;
      if(heap.length){
        let i=0;
        for(;;){ let c=2*i+1; if(c>=heap.length) break; if(c+1<heap.length && heap[c+1][0]<heap[c][0]) c++; if(heap[c][0]>=end[0]) break; heap[i]=heap[c]; i=c; }
        heap[i]=end;
      }
      if(d>best.get(n)!) continue;
      if(n!==from && odd[n]) return {to:n,back};
      for(const i of nodes[n]){
        const e=edges[i], m=e.a===n?e.b:e.a, l=d+e.len;
        if(l>reach || l>=(best.get(m) ?? Infinity)) continue;
        best.set(m,l); back.set(m,i);
        let k=heap.length; heap.push([l,m]);
        while(k && heap[(k-1)>>1][0]>l){ heap[k]=heap[(k-1)>>1]; k=(k-1)>>1; }
        heap[k]=[l,m];
      }
    }
    return null;
  }
  // --- every other odd pair is a lift: link them by an empty edge (e:-1), walk one closed tour per group, cut it there
  const left=Map.groupBy([...nodes.keys()].filter(i=>odd[i]), find);
  for(const l of left.values()) for(let i=1;i<=l.length;i+=2) use(-1,l[i],l[(i+1)%l.length]);
  const times=new Int32Array(edges.length);
  uses.forEach(u=>{ if(u.e>=0) times[u.e]++; });
  const out: Path[]=[];
  // Unit direction in which edge i leaves node n
  const leave=(i: number, n: number)=>{ const p=edges[i].pts, [a,b]=edges[i].a===n?[p[0],p[1]]:[p[p.length-1],p[p.length-2]], d=dist(a,b)||1; return [(b.x-a.x)/d,(b.y-a.y)/d]; };
  interface Step { e: number; from: number }
  const started=new Set<number>();
  for(let n0=0;n0<nodes.length;n0++){
    if(started.has(find(n0)) || !usesAt[n0].length) continue;
    started.add(find(n0));
    const stack: {n: number; u: Step | null}[]=[{n:n0,u:null}], tour: Step[]=[];
    while(stack.length){
      const {n,u}=stack[stack.length-1];
      const free=usesAt[n]=usesAt[n].filter(i=>!uses[i].done);
      if(!free.length){ stack.pop(); if(u) tour.push(u); continue; }
      // Go straight on where possible: corners slow the pen down.
      const came=u && u.e>=0 ? leave(u.e,n) : null;
      let pick=free[0], score=-Infinity;
      for(const i of free){
        const d=uses[i].e>=0 ? leave(uses[i].e,n) : null, sc=!d ? -2 : came ? -(d[0]*came[0]+d[1]*came[1]) : 0;
        if(sc>score){ score=sc; pick=i; }
      }
      uses[pick].done=true;
      const to=uses[pick].a===n ? uses[pick].b : uses[pick].a;
      stack.push({n:to,u:{e:uses[pick].e,from:n}});
    }
    tour.reverse();
    const cut=tour.findIndex(u=>u.e<0), trails: Step[][]=[[]];
    for(const u of cut<0 ? tour : [...tour.slice(cut+1),...tour.slice(0,cut)]) if(u.e<0) trails.push([]); else trails[trails.length-1].push(u);
    for(const t of trails){
      // No need to start or stop on a link or on a piece that is drawn at another time.
      const spare=(u: Step)=>edges[u.e].link || times[u.e]>1;
      while(t.length && spare(t[0])) times[t.shift()!.e]--;
      while(t.length && spare(t[t.length-1])) times[t.pop()!.e]--;
      if(!t.length) continue;
      const pts: Path=[];
      for(const u of t){
        const e=edges[u.e];
        for(const p of e.a===u.from ? e.pts : e.pts.slice().reverse()) if(!pts.length || dist(p,pts[pts.length-1])>1e-6) pts.push(p);
      }
      if(pts.length>1) out.push(simplifyPath(pts,0.01));
    }
  }
  return out.concat(dots);
}

// Shortens the pen-up travel of an order, starting with the longest jumps: turns a run of strokes around
// (2-opt) or moves up to three of them elsewhere (Or-opt). Stops after 1.5 s on huge drawings.
function improveOrder(strokes: Path[], start: Point): Path[] {
  const n=strokes.length+1, idx=new Int32Array(n), flip=new Uint8Array(n), A=new Float64Array(2*n), B=new Float64Array(2*n);
  A[0]=B[0]=start.x; A[1]=B[1]=start.y;
  strokes.forEach((s,i)=>{ const e=s[s.length-1]; idx[i+1]=i; A[2*i+2]=s[0].x; A[2*i+3]=s[0].y; B[2*i+2]=e.x; B[2*i+3]=e.y; });
  const d=(P: Float64Array, i: number, Q: Float64Array, j: number)=>{ const x=P[2*i]-Q[2*j], y=P[2*i+1]-Q[2*j+1]; return Math.sqrt(x*x+y*y); };
  const hop=(P: Float64Array, i: number, j: number)=>j<n ? d(P,i,A,j) : 0; // the plot may end anywhere
  function turn(i: number, j: number){ // reverses strokes i..j, and the direction of each
    for(;i<=j;i++,j--){
      for(let k=0;k<2;k++){
        const p=A[2*i+k], q=B[2*i+k]; A[2*i+k]=B[2*j+k]; B[2*i+k]=A[2*j+k]; A[2*j+k]=q; B[2*j+k]=p;
      }
      const a=idx[i], f=flip[i], g=flip[j]; idx[i]=idx[j]; idx[j]=a; flip[i]=1-g; flip[j]=1-f;
    }
  }
  const until=performance.now()+1500;
  for(let better=true; better && performance.now()<until;){
    better=false;
    const jumps=Array.from({length:n-1},(_,i)=>i).sort((i,j)=>hop(B,j,j+1)-hop(B,i,i+1));
    for(const i of jumps){
      if(performance.now()>until) break;
      for(let j=i+1;j<n;j++){
        const near=d(B,i,B,j), old=hop(B,i,i+1);
        if(near<old+hop(B,j,j+1) && near+hop(A,i+1,j+1)<old+hop(B,j,j+1)-1e-6){ turn(i+1,j); better=true; }
      }
      for(let size=1;size<=3;size++){
        const a=i+1, e=i+size;
        if(e>=n) break;
        const saved=hop(B,i,a)+hop(B,e,e+1)-hop(B,i,e+1);
        let most=1e-6, at=-1, turned=false;
        for(let k=0;k<n;k++){
          if(k>=i && k<=e) continue;
          const old=hop(B,k,k+1), same=saved-d(B,k,A,a)-hop(B,e,k+1)+old, other=saved-d(B,k,B,e)-hop(A,a,k+1)+old;
          if(same>most){ most=same; at=k; turned=false; }
          if(other>most){ most=other; at=k; turned=true; }
        }
        if(at<0) continue;
        better=true;
        if(at>e){ turn(a,at); turn(a,at-size); if(!turned) turn(at-size+1,at); }
        else { turn(at+1,e); turn(at+1+size,e); if(!turned) turn(at+1,at+size); }
      }
    }
  }
  const out=Array.from({length:n-1},(_,i)=>flip[i+1] ? strokes[idx[i+1]].slice().reverse() : strokes[idx[i+1]]);
  // Closed loops can start anywhere: take the point that suits the strokes before and after.
  out.forEach((s,i)=>{
    if(s.length<4 || dist(s[0],s[s.length-1])>=0.01) return;
    const from=i ? out[i-1][out[i-1].length-1] : start, to=i+1<out.length ? out[i+1][0] : null;
    let k=0, least=Infinity;
    s.forEach((p,j)=>{ const l=dist(from,p)+(to?dist(p,to):0); if(l<least-1e-9){ least=l; k=j; } });
    if(k) out[i]=s.slice(k,-1).concat(s.slice(0,k+1));
  });
  return out;
}

// Orders strokes to cut pen-up travel: always continue with the nearest one.
// Open strokes may be drawn backwards; closed loops start at their nearest point.
// Greedy, so it leaves long jumps for the end: improveOrder removes those.
export function orderStrokes(strokes: Path[], pos: Point): Path[] {
  const isLoop=(s: Path)=>s.length>3 && dist(s[0],s[s.length-1])<0.01;
  const used=new Uint8Array(strokes.length), out: Path[]=[];
  let left=strokes.length, grid: Map<number, number[]> | undefined, cell=1, x0=0, y0=0, nx=1, ny=1, builtFor=0;
  function build(){
    const pts: number[]=[], grid=new Map<number, number[]>();
    let x1=-Infinity, y1=-Infinity; x0=Infinity; y0=Infinity;
    strokes.forEach((s,si)=>{
      if(used[si]) return;
      const add=(k: number)=>{ const p=s[k]; pts.push(si,k); x0=Math.min(x0,p.x); y0=Math.min(y0,p.y); x1=Math.max(x1,p.x); y1=Math.max(y1,p.y); };
      if(isLoop(s)) for(let k=0;k<s.length-1;k++) add(k);
      else { add(0); add(s.length-1); }
    });
    cell=Math.max(0.2, Math.sqrt((x1-x0+1)*(y1-y0+1)/(pts.length/2)));
    nx=Math.floor((x1-x0)/cell)+1; ny=Math.floor((y1-y0)/cell)+1;
    builtFor=left;
    for(let i=0;i<pts.length;i+=2){
      const p=strokes[pts[i]][pts[i+1]];
      const key=Math.floor((p.y-y0)/cell)*nx+Math.floor((p.x-x0)/cell);
      const c=grid.get(key); if(c) c.push(pts[i],pts[i+1]); else grid.set(key,[pts[i],pts[i+1]]);
    }
    return grid;
  }
  while(left){
    if(!grid || left<builtFor/2) grid=build();
    const cx=Math.floor((pos.x-x0)/cell), cy=Math.floor((pos.y-y0)/cell);
    let best=Infinity, bs=-1, bk=0;
    // First ring of cells that touches the grid; the pen may be outside it.
    let r=Math.max(0, -cx, cx-nx+1, -cy, cy-ny+1);
    for(; bs<0 || (r-1)*cell<best; r++){
      for(let gy=Math.max(0,cy-r); gy<=Math.min(ny-1,cy+r); gy++){
        const step=(Math.abs(gy-cy)===r || r===0) ? 1 : 2*r;
        for(let gx=cx-r; gx<=cx+r; gx+=step){
          if(gx<0||gx>=nx) continue;
          const c=grid.get(gy*nx+gx); if(!c) continue;
          for(let i=0;i<c.length;i+=2){
            if(used[c[i]]) continue;
            const d=dist(pos,strokes[c[i]][c[i+1]]);
            if(d<best){ best=d; bs=c[i]; bk=c[i+1]; }
          }
        }
      }
    }
    const s=strokes[bs]; used[bs]=1; left--;
    const o = isLoop(s) ? s.slice(bk,-1).concat(s.slice(0,bk+1)) : bk ? s.slice().reverse() : s;
    out.push(o); pos=o[o.length-1];
  }
  return out;
}

// Turns a stroke of a letter around if that takes its stems down, or a level one to the right; it is never cut. The pen
// trails its movement by about 0.1 mm, so stems drawn in different directions would not stand on the same line.
// Long straight pieces decide: squaring makes the short pieces of curves count little.
export function downStroke(line: Path): Path {
  let down=0, right=0;
  for(let i=1;i<line.length;i++){
    const dx=line[i].x-line[i-1].x, dy=line[i].y-line[i-1].y;
    down+=dy*Math.abs(dy); right+=dx*Math.abs(dx);
  }
  return (Math.abs(down)>Math.abs(right)/4 ? down : right)<0 ? line.toReversed() : line;
}
// Orders lettering without turning any stroke around: words keep the order they are written in, the nearest word comes next.
export function orderWords(strokes: Path[], pos: Point): Path[] {
  const WORD_MM=6, words: Path[][]=[], out: Path[]=[]; // between two strokes of a word
  strokes.forEach((s,i)=>{ if(i && dist(strokes[i-1][0],s[0])<WORD_MM) words[words.length-1].push(s); else words.push([s]); });
  while(words.length){
    let next=0;
    words.forEach((w,i)=>{ if(dist(pos,w[0][0])<dist(pos,words[next][0][0])) next=i; });
    const [word]=words.splice(next,1);
    out.push(...word);
    pos=word[word.length-1].at(-1)!;
  }
  return out;
}
