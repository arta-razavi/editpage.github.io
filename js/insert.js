// Try the gap under the pointer, independent of where the user grabbed the
// moving item. Work in viewport coordinates, in one region at a time.
const epsilon=.05;
const length=a=>a==='left'?'width':'height';
const end=(r,a)=>r[a]+r[length(a)];
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const overlaps=(p,q,a,gap)=>end(p,a)+gap>q[a]+epsilon && end(q,a)+gap>p[a]+epsilon;

export function findSeams(entries,pointer,want,gap) {
  const matches=[];
  for(const [axis,cross] of [['left','top'],['top','left']]) {
    const lane=entries.filter(r=>pointer[cross]>=r[cross]-4 && pointer[cross]<=end(r,cross)+4)
      .sort((a,b)=>a[axis]-b[axis]);
    for(let i=1;i<lane.length;i++) {
      const first=lane[i-1],second=lane[i];
      if(!first.id || !second.id || !overlaps(first,second,cross,0)) continue;
      const low=end(first,axis),high=second[axis];
      // Leave spacious gaps to the ordinary alignment and distribution guides.
      if(high<low-epsilon || high-low>=want[length(axis)]+2*gap-epsilon) continue;
      const tolerance=Math.min(12,first[length(axis)]/4,second[length(axis)]/4);
      if(pointer[axis]<low-tolerance || pointer[axis]>high+tolerance) continue;
      const cut=(low+high)/2;
      matches.push({axis,cross,first,second,cut,distance:Math.abs(pointer[axis]-cut)});
    }
  }
  return matches.sort((a,b)=>a.distance-b.distance);
}

// Measure from each outer edge toward the insertion point. A forward pass
// finds how far the row can compress without crossing a margin. The return
// pass moves only the neighbours that the insertion actually touches.
function side(entries,box,axis,cross,reverse,slot,gap) {
  const size=length(axis);
  const nodes=entries.map(r=>({r,span:r[size],start:reverse?end(box,axis)-end(r,axis):r[axis]-box[axis]}))
    .sort((p,q)=>p.start-q.start);
  const touches=(a,b)=>overlaps(a,b,cross,gap);
  let limit=0;
  for(let i=0;i<nodes.length;i++) {
    const n=nodes[i];
    n.min=n.r.id?0:n.start; // region titles and descriptions stay anchored
    for(let j=0;j<i;j++) {
      const p=nodes[j];
      if(touches(n.r,p.r)) n.min=Math.max(n.min,p.min+p.span+gap);
    }
    if(touches(n.r,slot)) limit=Math.max(limit,n.min+n.span);
  }
  function push(boundary) {
    for(let i=nodes.length-1;i>=0;i--) {
      const n=nodes[i];
      let start=n.start;
      if(touches(n.r,slot)) start=Math.min(start,boundary-gap-n.span);
      for(let j=i+1;j<nodes.length;j++) {
        const q=nodes[j];
        if(touches(n.r,q.r)) start=Math.min(start,q.start-gap-n.span);
      }
      if(start<n.min-epsilon) return false;
      if(start<n.start-epsilon) {
        n.start=start;
        n.r[axis]=reverse?end(box,axis)-start-n.span:box[axis]+start;
      }
    }
    return true;
  }
  return {limit,push};
}

function fit(seam,want,box,original,gap) {
  const {axis,cross,cut,first,second}=seam;
  const size=length(axis),depth=length(cross);
  const slot={...want};
  if(slot[depth]>box[depth]+epsilon || slot[size]+2*gap>box[size]) return;
  // Continue a shared top, bottom or centre line. Keep a group rigid.
  for(const t of [0,.5,1]) {
    const line=first[cross]+t*first[depth];
    if(Math.abs(line-second[cross]-t*second[depth])<1) {
      slot[cross]=line-t*slot[depth];
      break;
    }
  }
  slot[cross]=clamp(slot[cross],box[cross],end(box,cross)-slot[depth]);
  const entries=original.map(r=>({...r}));
  const before=entries.filter(r=>end(r,axis)<=cut+epsilon);
  const after=entries.filter(r=>r[axis]>=cut-epsilon);
  const pack=()=>[side(before,box,axis,cross,false,slot,gap),side(after,box,axis,cross,true,slot,gap)];
  let [left,right]=pack();
  const shortfall=left.limit+right.limit+slot[size]+2*gap-box[size];
  if(shortfall>epsilon) {
    // Full-width split panels have no empty space to shift into. Share
    // the deficit between explicitly sized neighbours, never the selection.
    if(axis!=='left') return;
    const a=entries[original.indexOf(first)],b=entries[original.indexOf(second)];
    const flex=r=>Math.max(0,r.width-(r.minWidth ?? r.width));
    if(flex(a)+flex(b)<shortfall-epsilon) return;
    const take=clamp(shortfall/2,Math.max(0,shortfall-flex(b)),Math.min(shortfall,flex(a)));
    a.width-=take;
    b.left+=shortfall-take;
    b.width-=shortfall-take;
    a.resize=take>epsilon;
    b.resize=shortfall-take>epsilon;
    [left,right]=pack();
  }
  const low=left.limit+gap,high=box[size]-right.limit-gap-slot[size];
  if(low>high+epsilon) return;
  const offset=clamp(cut-box[axis]-slot[size]/2,low,high);
  slot[axis]=box[axis]+offset;
  if(!left.push(offset) || !right.push(box[size]-offset-slot[size])) return;
  const collision=(p,q)=>overlaps(p,q,axis,gap) && overlaps(p,q,cross,gap);
  if(entries.some(p=>collision(p,slot))) return;
  const shifts=[];
  for(let i=0;i<entries.length;i++) {
    const p=entries[i],old=original[i];
    if(!p.resize && Math.abs(p[axis]-old[axis])<=epsilon) continue;
    if(entries.some(q=>p!==q && collision(p,q))) return;
    shifts.push({from:old,to:p});
  }
  const a=entries[original.indexOf(first)],b=entries[original.indexOf(second)];
  const coordinate=slot[cross]+slot[depth]/2;
  const lines=[[a,slot],[slot,b]].map(([p,q])=>({
    axis:cross,coordinate,from:end(p,axis),to:q[axis],spacing:true
  }));
  return {rect:slot,entries,shifts,lines};
}

export function insertBetween({entries,box,want,x,y,gap}) {
  for(const seam of findSeams(entries,{left:x,top:y},want,gap)) {
    const result=fit(seam,want,box,entries,gap);
    if(result) return result;
  }
  return null;
}
