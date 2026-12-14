// All geometry is measured in the preview's viewport, including distant peers.
// Both moving and resizing solve for the same edges before testing clearance.
const radius=6, epsilon=.05;
export const end=(r,axis)=>r[axis]+r[axis==='left'?'width':'height'];
const axes=['left','top'];
const length=axis=>axis==='left'?'width':'height';
const across=axis=>axis==='left'?'top':'left';
const centre=(r,a)=>r[a]+r[length(a)]/2;
const clamp=(x,low,high)=>Math.max(low,Math.min(high,x));
const intersects=(r,s,a,g=0)=>end(r,a)+g>s[a]+epsilon && end(s,a)+g>r[a]+epsilon;
const distance=(r,s)=>axes.reduce((n,a)=>n+(r[a]-s[a])**2+(end(r,a)-end(s,a))**2,0);
const edgeFor=(edge,a)=>edge && (a==='left'?edge.match(/[ew]/):edge.match(/[ns]/))?.[0];
const leading=side=>side==='w'||side==='n';

function adjust(rect,a,side,delta) {
  const next={...rect};
  if(!side || leading(side)) next[a]+=delta;
  if(side) next[length(a)]+=leading(side)?-delta:delta;
  return next;
}
function guide(axis,coordinate,r,peer) {
  const cross=across(axis);
  return {axis,coordinate,from:Math.min(r[cross],peer[cross]),to:Math.max(end(r,cross),end(peer,cross))};
}
function space(axis,first,last) {
  return {axis:across(axis),coordinate:centre(first,across(axis)),from:end(first,axis),to:last[axis],spacing:true};
}

function magnets(a,rect,side,peers,box,gap,siblings,margins) {
  const cross=across(a), size=length(a);
  const start=!side||leading(side), finish=!side||!leading(side);
  const candidates=[];
  function offer(delta,priority,lines) {
    if(Math.abs(delta)<=radius) candidates.push({delta,priority,lines});
  }
  // Use the padded region for alignment, but measure the visible space
  // all the way to the physical edge, including the page margin.
  const mid=centre(box,a), outer=box.outer || box;
  const inset=(r,left)=>({axis:cross,coordinate:centre(r,cross),spacing:true,margin:true,
    from:left?outer[a]:end(r,a),to:left?r[a]:end(outer,a)});
  const middle=r=>guide(a,mid,r,box);
  if(start) offer(box[a]-rect[a],0,r=>[guide(a,box[a],r,box),inset(r,true)]);
  if(finish) offer(end(box,a)-end(rect,a),0,r=>[guide(a,end(box,a),r,box),inset(r,false)]);

  // The first half of a split can snap before its neighbour even exists.
  // Mirror either edge of a sibling to centre a wider gutter or balance
  // the outside margins, keeping the stationary resize handle fixed.
  if(a==='left' && box.width>gap) {
    const half=gap/2;
    const split=r=>[middle(r),{axis:cross,coordinate:centre(r,cross),
      from:mid-half,to:mid+half,spacing:true,margin:true}];
    if(finish) offer(mid-half-end(rect,a),0,split);
    if(start) offer(mid+half-rect[a],0,split);
    for(const peer of siblings) {
      if(!intersects(rect,peer,cross)) continue;
      const onLeft=end(peer,a)<=mid-half+epsilon;
      if(!onLeft && peer[a]<mid+half-epsilon) continue;
      const outside=r=>[inset(peer,onLeft),inset(r,!onLeft)];
      const inside=r=>{
        const [l,h]=onLeft?[peer,r]:[r,peer];
        return [middle(r),{...space(a,l,h),margin:true},...(Math.abs(l[a]+end(h,a)-2*mid)<epsilon?outside(r):[])];
      };
      if(start) offer(2*mid-end(peer,a)-rect[a],-1,onLeft?inside:outside);
      if(finish) offer(2*mid-peer[a]-end(rect,a),-1,onLeft?outside:inside);
    }
  }
  const alignments=new Map();
  for(const peer of [box,...peers]) {
    const align=(x,y)=>{
      if(Math.abs(y-x)>radius) return;
      // A repeated edge is a stronger signal than a stray nearby edge.
      const key=[Math.round(x*4),Math.round(y*4)].join(':');
      if(!alignments.has(key)) alignments.set(key,{delta:y-x,y,refs:[]});
      alignments.get(key).refs.push(peer);
    };
    if(start) align(rect[a],peer[a]);
    if(finish) align(end(rect,a),end(peer,a));
    if(!side) align(centre(rect,a),centre(peer,a));
    if(peer===box) continue;
    if(side) {
      const delta=(peer[size]-rect[size])*(start?-1:1);
      offer(delta,2,r=>[r,peer].map(item=>({...guide(cross,centre(item,cross),item,item),spacing:true})));
    }
    if(!intersects(rect,peer,cross,gap)) {
      if(start) align(rect[a],end(peer,a));
      if(finish) align(end(rect,a),peer[a]);
    }
  }

  for(const {delta,y,refs} of alignments.values()) {
    const repeated=refs.filter(p=>p!==box).length>1;
    offer(delta,repeated?-1:1,r=>{
      const line=guide(a,y,r,refs[0]);
      for(const p of refs) {
        line.from=Math.min(line.from,p[cross]);
        line.to=Math.max(line.to,end(p,cross));
      }
      return [line];
    });
  }

  // Infer the rhythm in this row or column. Match a repeated gap at either
  // end, or split the available space equally between neighbouring items.
  const lane=peers.filter(p=>intersects(rect,p,cross)).sort((p,q)=>p[a]-q[a]);
  for(let i=0;i<lane.length;i++) {
    const p=lane[i],q=lane[i+1];
    const opposite=a==='left'?'right':'bottom';
    const after=Math.max(margins?.[a]??gap,p.margins?.[opposite]??gap);
    const before=Math.max(margins?.[opposite]??gap,p.margins?.[a]??gap);
    if(start) offer(end(p,a)+after-rect[a],3,r=>[space(a,p,r)]);
    if(finish) offer(p[a]-before-end(rect,a),3,r=>[space(a,r,p)]);
    if(!q) continue;
    const step=q[a]-end(p,a);
    if(step<gap-epsilon) continue;
    if(start) offer(end(q,a)+step-rect[a],0,r=>[space(a,p,q),space(a,q,r)]);
    if(finish) offer(p[a]-step-end(rect,a),0,r=>[space(a,r,p),space(a,p,q)]);
    if(!side && step>=rect[size]+2*gap)
      offer(end(p,a)+(step-rect[size])/2-rect[a],0,r=>[space(a,p,r),space(a,r,q)]);
  }
  const score=c=>Math.abs(c.delta)-(c.priority===-1?3.5:c.priority===0?2:0);
  return candidates.sort((p,q)=>score(p)-score(q)||p.priority-q.priority);
}

// Resolve a collision at the nearest legal boundary. Using the two axes
// separately also lets an item fit into a corner between several neighbours.
function clearSpace(rect,box,occupied,gap,edge,min,parts) {
  const collides=r=>{
    if(!parts) return occupied.some(p=>axes.every(a=>intersects(r,p,a,gap)));
    return parts.some(part=>{
      const member={...part,left:r.left+part.left,top:r.top+part.top};
      return part.obstacles.some(p=>axes.every(a=>intersects(member,p,a,gap)));
    });
  };
  if(!collides(rect)) return rect;
  let best=null,score=Infinity;
  const choices=axes.map(a=>{
    const side=edgeFor(edge,a);
    const values=new Set([0]);
    if(edge && !side) return values;
    const members=parts || [{left:0,top:0,width:rect.width,height:rect.height,obstacles:occupied}];
    for(const member of members) for(const p of member.obstacles) {
      if(!side || leading(side)) values.add(end(p,a)+gap-rect[a]-member[a]);
      if(!side || !leading(side)) values.add(p[a]-gap-rect[a]-end(member,a));
    }
    return values;
  });
  for(const dx of choices[0]) for(const dy of choices[1]) {
    if(dx*dx+dy*dy>score) continue;
    let r=adjust(rect,'left',edgeFor(edge,'left'),dx);
    r=adjust(r,'top',edgeFor(edge,'top'),dy);
    if(axes.some(a=>r[a]<box[a]-epsilon || end(r,a)>end(box,a)+epsilon || r[length(a)]<min[length(a)]-epsilon)) continue;
    const d=distance(rect,r);
    if(d<score && !collides(r)) {score=d;best=r;}
  }
  return best;
}

export function snapRect({want,box,peers,occupied,parts,gap,spacing=gap,margins,edge='',free=false,min={width:1,height:1}}) {
  let rect={...want};
  const selected=[];
  for(const a of axes) {
    const side=edgeFor(edge,a),size=length(a);
    if(edge && !side) continue;
    if(!side) {
      rect[size]=Math.min(rect[size],box[size]);
      rect[a]=clamp(rect[a],box[a],end(box,a)-rect[size]);
    } else if(leading(side)) {
      const fixed=end(rect,a);
      rect[a]=clamp(rect[a],box[a],fixed-min[size]);
      rect[size]=fixed-rect[a];
    } else rect[size]=clamp(rect[size],min[size],end(box,a)-rect[a]);
    if(free) continue;
    for(const match of magnets(a,rect,side,peers,box,spacing,occupied || (parts ? peers : []),margins)) {
      const next=adjust(rect,a,side,match.delta);
      if(next[a]<box[a]-epsilon || end(next,a)>end(box,a)+epsilon || next[size]<min[size]) continue;
      rect=next;
      selected.push({a,match});
      break;
    }
  }
  const result=clearSpace(rect,box,occupied,gap,edge,min,parts);
  if(!result) return null;
  const lines=selected.flatMap(({a,match})=>
    Math.abs(rect[a]-result[a])<epsilon && Math.abs(end(rect,a)-end(result,a))<epsilon ? match.lines(result) : []);
  // A collision can push a control to its exact clearance from farther
  // away than the snap radius. Measure the final gap, not the rejected one.
  if(!free && (margins || peers.some(p=>p.margins))) {
    for(const a of axes) {
      const other=a==='left'?'right':'bottom';
      for(const p of peers) {
        if(p.margins==='override' || !intersects(result,p,across(a))) continue;
        const after=Math.max(margins?.[a]??spacing,p.margins?.[other]??spacing);
        const before=Math.max(margins?.[other]??spacing,p.margins?.[a]??spacing);
        let line;
        if(Math.abs(result[a]-end(p,a)-after)<epsilon) line=space(a,p,result);
        if(Math.abs(p[a]-end(result,a)-before)<epsilon) line=space(a,result,p);
        if(line && !lines.some(l=>l.axis===line.axis && l.from===line.from && l.to===line.to)) lines.push(line);
      }
    }
  }
  return {rect:result,lines};
}
