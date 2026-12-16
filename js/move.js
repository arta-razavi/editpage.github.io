import {findSeams,insertBetween} from './insert.js?v=insert1';
import {insertion,mobilePeers} from './mobile.js?v=icons1';
import {canMarquee, enclosed, hitTest, marqueeRect} from './selection.js?v=icononly1';
import {editable, container, structural} from './layout.js?v=icononly1';
import {snapRect} from './snap.js?v=rail1';

const id=el=>el?.dataset.editpageId;
const rect=el=>{
  const {left,top,width,height}=el.getBoundingClientRect();
  return {left,top,width,height};
};
function targetAt(doc,x,y,moving,size) {
  for(const hit of doc.elementsFromPoint(x,y)) {
    if(moving.some(el=>el?.contains(hit))) continue;
    const el=editable(hit);
    // Even with a zero gap, the shared edge between two windows should
    // accept an insertion. Keep their interiors available for nesting.
    if(size && container(el) && !structural(el.dataset.editpageType)) {
      const r=el.getBoundingClientRect();
      if(Math.min(x-r.left,r.right-x,y-r.top,r.bottom-y)<=6) {
        const parent=editable(el.parentElement);
        const peers=neighbours(region(doc,parent),parent,moving);
        const seams=findSeams(peers,{left:x,top:y},size,pageGap(doc));
        if(seams.some(s=>s.first.id===id(el) || s.second.id===id(el))) return parent;
      }
    }
    return container(el)?el:editable(el?.parentElement);
  }
  return null;
}
function bounds(doc,area,gap) {
  const view=doc.defaultView;
  if(area===doc.body) {
    const margin=parseFloat(view.getComputedStyle(doc.documentElement).getPropertyValue('--ep-margin')||'24');
    return {outer:{left:0,top:0,width:doc.documentElement.clientWidth,height:view.innerHeight},left:margin,top:margin-view.scrollY,width:doc.documentElement.clientWidth-2*margin,
      height:Math.max(view.innerHeight,doc.documentElement.scrollHeight)-2*margin};
  }
  const r=rect(area),css=view.getComputedStyle(area);
  const emptyWindow=area.dataset.editpageType==='window' && !area.querySelector(':scope > [data-editpage-id]');
  const inset=side=>emptyWindow ? gap : parseFloat(css['padding'+side]);
  return {outer:{left:r.left+area.clientLeft,top:r.top+area.clientTop,width:area.clientWidth,height:area.clientHeight},
    left:r.left+area.clientLeft+inset('Left')-area.scrollLeft,
    top:r.top+area.clientTop+inset('Top')-area.scrollTop,
    width:area.clientWidth-inset('Left')-inset('Right'),
    height:Math.max(area.scrollHeight,area.clientHeight)-inset('Top')-inset('Bottom')};
}
function elements(area,host) {
  if(host) return [...area.children].filter(n=>!n.matches('style,script,[data-ep-collapse],[data-ep-grip]'));
  return [...area.querySelectorAll('[data-editpage-rows] > [data-editpage-row] > [data-editpage-id]')];
}
function resizeRect(start,edge,dx,dy) {
  const r={...start};
  if(edge.includes('w')) {r.left+=dx;r.width-=dx;}
  if(edge.includes('e')) r.width+=dx;
  if(edge.includes('n')) {r.top+=dy;r.height-=dy;}
  if(edge.includes('s')) r.height+=dy;
  return r;
}

const region=(doc,host)=>container(host) || doc.querySelector('[data-editpage-main]') || doc.body;
const pageGap=doc=>parseFloat(doc.defaultView.getComputedStyle(doc.documentElement).getPropertyValue('--ep-gap')||'12');
const local=(r,box)=>({...r,left:Math.max(0,r.left-box.left),top:Math.max(0,r.top-box.top)});
function neighbours(area,host,ignored) {
  const siblings=elements(area,host).filter(el=>!ignored.includes(el));
  const plain=siblings.filter(el=>!id(el));
  return siblings.map(el=>{
    const r=rect(el);
    // Auto-sized text and labels keep their natural width. Only a panel or
    // a deliberately sized control can donate width in an otherwise full row.
    if(id(el) && (el.style.width || el.hasAttribute('data-ep-pair'))) {
      r.minWidth=Math.min(r.width,el.matches('button,a,nav,details')?88:64);
    }
    const margins=id(el) && JSON.parse(el.dataset.editpageOptions).margins;
    return {...r,id:id(el),index:plain.indexOf(el),margins};
  }).filter(p=>p.width && p.height);
}
function growRegion(host,box,want,edge,m) {
  const type=host?.dataset.editpageType;
  if(type==='sidebar') {
    // An auto-sized sidebar can widen for a newly added or resized control.
    const layout=host.closest('[data-editpage-layout]');
    const two=layout?.querySelectorAll('[data-editpage-type=sidebar]').length===2;
    const max=layout ? rect(layout).width*(two ? .31 : .44)-(rect(host).width-box.width) : box.width;
    const extra=edge && host.dataset.editpageRegion==='left' ? Math.max(0,want.left-box.left) : 0;
    const padding=box.outer.width-box.width;
    const needed=m && m!=='override'?m.left+m.right-padding:0;
    const width=Math.max(box.width,Math.min(max,want.width+extra+Math.max(0,needed)));
    box.outer.width+=width-box.width;
    if(host.dataset.editpageRegion==='right' && width>box.width) {
      box.outer.left-=width-box.width;
      box.left-=width-box.width;
      if(!edge) want.left=box.left;
    }
    box.width=width;
  }
  if(type==='header' || type==='toggle') {
    const h=Math.max(box.height,want.height+Math.max(0,want.top-box.top));
    box.outer.height=Math.max(box.outer.height+h-box.height,want.height+(m?.top||0)+(m?.bottom||0));
    box.height=h;
  }
}

// New items share a section with desktop, but only get a phone order.
export function phoneAddition(doc,x,y) {
  const host=targetAt(doc,x,y,[]);
  const area=container(host) || doc.querySelector('[data-editpage-rows]') || doc.body;
  const first=elements(area,host).find(el=>id(el));
  return {target:id(host)||'',...insertion(area,first?mobilePeers(first):[],y)};
}

// Expand obstacles by the larger of the two facing clearances. Override
// elements can overlap in either direction and never displace a neighbour.
function obstacles(entries,m,gap) {
  return entries.filter(p=>p.margins!=='override').map(p=>{
    const other=p.margins || {left:gap,right:gap,top:gap,bottom:gap};
    const l=Math.max(m.right,other?.left||0),r=Math.max(m.left,other?.right||0);
    const t=Math.max(m.bottom,other?.top||0),b=Math.max(m.top,other?.bottom||0);
    return {left:p.left-l,top:p.top-t,width:p.width+l+r,height:p.height+t+b};
  });
}
function marginBox(area,box,m) {
  const {left,top,width,height}=box.outer;
  return {outer:box.outer,left:left-area.scrollLeft+m.left,top:top-area.scrollTop+m.top,
    width:width-m.left-m.right,height:Math.max(area.scrollHeight,height)-m.top-m.bottom};
}
const zero={left:0,right:0,top:0,bottom:0};

// Use the actual content box, including padding, scroll position and borders.
// Reference lines may cross regions. Only siblings constrain the drop.
export function dropAt(doc,x,y,{moving,dx=0,dy=0,free=false,size,edge='',start,keepParent=false,
    margins=moving && JSON.parse(moving.dataset.editpageOptions).margins}={}) {
  size=size || rect(moving);
  const host=edge || keepParent || moving?.hasAttribute('data-ep-for') ? editable(moving.parentElement) : targetAt(doc,x,y,[moving],!free && !margins && size);
  const area=region(doc,host);
  const gap=pageGap(doc);
  const box=bounds(doc,area,gap);
  const want=edge ? resizeRect(start,edge,dx,dy) :
    {left:x-dx,top:y-dy,width:size.width,height:size.height};
  const type=host?.dataset.editpageType;
  growRegion(host,box,want,edge,margins);
  if(box.width<=0 || box.height<=0) return null;
  const entries=neighbours(area,host,[moving]);
  const special=entries.some(p=>p.margins);
  if(!edge && !free && !margins && !special && entries.length>=2) {
    const insert=insertBetween({entries,box,want,x,y,gap});
    if(insert && moving && editable(moving.parentElement)===host) {
      insert.shifts.push({from:{...rect(moving),id:id(moving)},to:insert.rect});
    }
    if(insert) return {
      target:id(host)||'',guide:insert.rect,lines:insert.lines,shifts:insert.shifts,
      point:{available:box.width,entries:insert.entries.map(r=>local(r,box)),rect:local(insert.rect,box),gap}
    };
  }
  const peers=[...entries];
  for(const el of doc.querySelectorAll('[data-editpage-id]')) {
    if(structural(el.dataset.editpageType) || moving?.contains(el) || el.contains(moving) ||
       el.contains(area) || entries.some(p=>p.id===id(el)) || editable(el.parentElement)!==null && area.contains(el)) continue;
    const r=rect(el);
    if(r.width && r.height) peers.push(r);
  }
  let min;
  if(edge) {
    const css=doc.defaultView.getComputedStyle(moving);
    const height=['window','image'].includes(moving.dataset.editpageType)?24:
      ['lineHeight','paddingTop','paddingBottom','borderTopWidth','borderBottomWidth']
        .reduce((total,k)=>total+(parseFloat(css[k])||0),0);
    min={width:Math.min(32,start.width),height:Math.min(Math.max(16,height),start.height)};
  }
  if(margins) {
    const override=margins==='override', m=override?zero:margins;
    const limits=marginBox(area,box,m);
    if(host?.hasAttribute('data-ep-collapsible')) {
      limits.height=Math.min(limits.height,box.top+box.height-limits.top);
    }
    if(limits.width<(min?.width??want.width)-.1 || limits.height<(min?.height??want.height)-.1) return null;
    const solution=snapRect({want,box:limits,peers,occupied:override?[]:obstacles(entries,m,gap),
      gap:0,spacing:gap,margins:m,edge,free:free||override,min});
    if(!solution) return null;
    const r=solution.rect;
    return {target:id(host)||'',guide:r,lines:solution.lines,point:{available:box.width,availableHeight:box.height,gap,
      entries:entries.map(p=>local(p,box)),rect:{...r,left:r.left-box.left,top:r.top-box.top}}};
  }
  const occupied=special?obstacles(entries,{left:gap,right:gap,top:gap,bottom:gap},gap):entries;
  const plan=()=>snapRect({want,box,peers,occupied,gap:special?0:gap,spacing:gap,edge,free,min});
  let solution=plan();
  if(!solution && !edge && (type==='header'||type==='toggle')) {
    box.height+=gap+want.height;
    solution=plan();
  }
  if(!solution) return null;
  return {target:id(host)||'',point:{available:box.width,entries:entries.map(r=>local(r,box)),rect:local(solution.rect,box),gap},
    guide:solution.rect,lines:solution.lines};
}

// For a group, snap the outer bounds and apply a single translation to every
// member. Test actual members for collisions so an unselected item in a gap
// between them doesn't push the whole selection away.
function groupDrop(doc,items,drag,e) {
  const parts=items.map(el=>({el,...rect(el),parent:editable(el.parentElement),
    margins:JSON.parse(el.dataset.editpageOptions).margins}));
  const shared=parts.every(p=>p.parent===parts[0].parent);
  const gap=pageGap(doc);
  const scenes=new Map();
  const left=Math.min(...parts.map(p=>p.left)),top=Math.min(...parts.map(p=>p.top));
  const width=Math.max(...parts.map(p=>p.left+p.width))-left;
  const height=Math.max(...parts.map(p=>p.top+p.height))-top;
  const host=shared ? targetAt(doc,e.clientX,e.clientY,items,!e.shiftKey && {width,height}) : null;
  let xMin=-Infinity,yMin=-Infinity,xMax=Infinity,yMax=Infinity;
  for(const p of parts) {
    const parent=shared?host:p.parent;
    if(!scenes.has(parent)) {
      const area=region(doc,parent);
      const box=bounds(doc,area,gap);
      if(shared) growRegion(parent,box,{width,height,left:box.left,top:box.top},false);
      scenes.set(parent,{area,box,entries:neighbours(area,parent,items),target:id(parent)||'',parts:[]});
    }
    const scene=scenes.get(parent);
    const b=p.margins?marginBox(scene.area,scene.box,p.margins==='override'?zero:p.margins):scene.box;
    scene.parts.push(p);
    p.obstacles=scene.entries;
    p.left-=left;p.top-=top;
    // Selections that span several regions keep their original parents.
    xMin=Math.max(xMin,b.left-p.left);
    xMax=Math.min(xMax,b.left+b.width-p.left-p.width);
    yMin=Math.max(yMin,b.top-p.top);
    yMax=Math.min(yMax,b.top+b.height-p.top-p.height);
  }
  if(xMax<xMin-.05 || yMax<yMin-.05) return null;
  const box={left:xMin,top:yMin,width:Math.max(0,xMax-xMin)+width,height:Math.max(0,yMax-yMin)+height};
  if(scenes.size===1) box.outer=scenes.values().next().value.box.outer;
  const want={left:left+e.clientX-drag.x,top:top+e.clientY-drag.y,width,height};
  const peers=[...scenes.values()].flatMap(s=>s.entries);
  const special=parts.some(p=>p.margins) || peers.some(p=>p.margins);
  if(special) for(const p of parts) {
    const m=p.margins || {top:gap,bottom:gap,left:gap,right:gap};
    p.obstacles=m==='override'?[]:obstacles(p.obstacles,m,gap);
  }
  const insert=!special && shared && !e.shiftKey && peers.length>=2 &&
    insertBetween({entries:peers,box,want,x:e.clientX,y:e.clientY,gap});
  const solution=insert || snapRect({want,box,peers,parts,free:e.shiftKey || parts.some(p=>p.margins==='override'),spacing:gap,gap:special?0:gap});
  if(!solution) return null;
  const placed=p=>({id:id(p.el),left:solution.rect.left+p.left,top:solution.rect.top+p.top,width:p.width,height:p.height});
  if(insert && host===parts[0].parent) {
    for(const p of parts) insert.shifts.push({from:{...rect(p.el),id:id(p.el)},to:placed(p)});
  }
  const plans=[...scenes.values()].map(s=>({
    target:s.target,gap,available:s.box.width,availableHeight:s.box.height,entries:(solution.entries || s.entries).map(r=>local(r,s.box)),
    placements:s.parts.map(p=>{
      const r=placed(p);
      return p.margins?{...r,left:r.left-s.box.left,top:r.top-s.box.top}:local(r,s.box);
    })
  }));
  return {plans,guide:solution.rect,ghosts:parts.map(placed),lines:solution.lines,shifts:solution.shifts};
}

export function enableMovement(doc,{enabled,selected,select,marquee,save,guide,redraw,phoneDrop,clearPreview}) {
  let drag,suppressClick=false;
  doc.addEventListener('pointerdown',e=>{
    suppressClick=false;
    if(e.target.closest('[data-ep-menu],[data-ep-end],[data-ep-collapse],[data-ep-grip]') || !enabled() || e.button!==0 || !e.isPrimary || e.ctrlKey || e.metaKey) return;
    const {el,border}=hitTest(e);
    if(e.target.isContentEditable) return;
    if(border || e.shiftKey && el) {
      e.preventDefault();
      if(doc.activeElement?.isContentEditable) doc.activeElement.blur();
    }
    const current=selected();
    const items=el && current.includes(el) ? current : el?[el]:[];
    const onSelection=el && current.includes(el) && !structural(el.dataset.editpageType);
    const drawing=!border && !onSelection && canMarquee(el,e.target,e);
    if(!drawing && (!el || structural(el.dataset.editpageType))) return;
    const r=el?.getBoundingClientRect();
    const add=e.shiftKey?current.filter(item=>!structural(item.dataset.editpageType)):[];
    drag={pointer:e.pointerId,el,items,drawing,add,x:e.clientX,y:e.clientY,
      dx:r?e.clientX-r.left:0,dy:r?e.clientY-r.top:0};
  },true);
  doc.addEventListener('dragstart',e=>{if(enabled() && (drag || editable(e.target))) e.preventDefault();},true);
  doc.addEventListener('pointermove',e=>{
    if(!enabled()) return;
    if(!drag) {
      const {el,border}=hitTest(e);
      doc.documentElement.toggleAttribute('data-ep-move',!e.target.isContentEditable &&
        (border || (selected().length>1 && selected().includes(el))));
      return;
    }
    if(drag.pointer!==e.pointerId) return;
    if(!drag.active && Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5) return;
    if(!drag.active){
      drag.active=true;
      doc.documentElement.setPointerCapture(e.pointerId);
      doc.getSelection()?.removeAllRanges();
    }
    e.preventDefault();
    if(drag.drawing) {
      const box=marqueeRect(drag.x,drag.y,e);
      drag.hits=enclosed(doc,box,drag.add);
      marquee(drag.hits,box);
    } else {
      clearPreview();
      drag.drop=phoneDrop?.(drag.items,e.clientY) ?? (drag.items.length>1 ? groupDrop(doc,drag.items,drag,e) :
        dropAt(doc,e.clientX,e.clientY,{moving:drag.el,dx:drag.dx,dy:drag.dy,free:e.shiftKey}));
      guide(drag.drop);
    }
  },true);
  function end(e,cancel=false) {
    if(!drag || drag.pointer!==e.pointerId) return;
    const {items,drop,active,drawing,hits}=drag;
    drag=null;
    if(!active) return;
    suppressClick=true;
    guide(null);
    if(!cancel && enabled()) {
      if(drawing) select(hits);
      else if(drop) {
        select(items);
        save(items,drop);
      }
    }
    redraw();
  }
  doc.addEventListener('keydown',e=>{
    if(e.key==='Escape' && drag) {
      e.preventDefault();
      end({pointerId:drag.pointer},true);
    }
  },true);
  doc.addEventListener('pointerup',e=>end(e),true);
  doc.addEventListener('pointercancel',e=>end(e,true),true);
  doc.addEventListener('lostpointercapture',e=>end(e,true),true);
  doc.addEventListener('click',e=>{
    if(suppressClick && e.detail) {e.preventDefault();e.stopImmediatePropagation();suppressClick=false;}
  },true);
}

// The resize handles live in the editor overlay. Pointer capture keeps a
// continuous drag as the cursor moves between that overlay and the iframe.
export function enableResize(pick,{selected,guide,save,redraw,resize}) {
  let drag;
  for(const edge of ['nw','n','ne','e','se','s','sw','w']) {
    const handle=document.createElement('span');
    handle.dataset.edge=edge;
    handle.style.cursor=edge+'-resize';
    handle.onpointerdown=e=>{
      const el=selected();
      if(!el || e.button!==0 || !e.isPrimary || structural(el.dataset.editpageType)) return;
      e.preventDefault();
      el.ownerDocument.activeElement?.blur();
      handle.setPointerCapture(e.pointerId);
      drag={el,edge,pointer:e.pointerId,start:rect(el),x:e.clientX,y:e.clientY};
    };
    pick.append(handle);
  }
  pick.addEventListener('pointermove',e=>{
    if(!drag || e.pointerId!==drag.pointer) return;
    const {el,edge,start,x,y}=drag;
    const dx=e.clientX-x,dy=e.clientY-y;
    if(!drag.drop && Math.hypot(dx,dy)<2) return;
    drag.drop=resize?.(el,edge,start,dx,dy) || dropAt(el.ownerDocument,0,0,{moving:el,edge,start,dx,dy,free:e.shiftKey});
    guide(drag.drop,true);
  });
  function end(e,cancel=false) {
    if(!drag || e.pointerId!==drag.pointer) return;
    const {el,edge,drop}=drag;
    drag=null;
    guide(null);
    if(!cancel && drop && el===selected()) save(el,edge,drop);
    redraw();
  }
  pick.addEventListener('pointerup',end);
  pick.addEventListener('pointercancel',e=>end(e,true));
  pick.addEventListener('lostpointercapture',e=>end(e,true));
  const cancel=()=>{if(drag) end({pointerId:drag.pointer},true);};
  window.addEventListener('blur',cancel);
  return cancel;
}

// Put two selected controls on one row using the same coordinates and
// clearance as pointer placement. Never push another control out of its way.
export function splitPair(items) {
  if(items.length!==2) return;
  const [a,b]=items, host=editable(a.parentElement);
  if(host!==editable(b.parentElement) ||
     host && host.dataset.editpageType!=='header') return;
  const doc=a.ownerDocument,area=region(doc,host),gap=pageGap(doc);
  const box=bounds(doc,area,gap);
  const entries=neighbours(area,host,items).map(p=>({...p,left:p.left-box.left,top:p.top-box.top}));
  const sorted=items.map(el=>{
    const margins=JSON.parse(el.dataset.editpageOptions).margins;
    const r=rect(el), limits=margins?marginBox(area,box,margins==='override'?zero:margins):box;
    return {...r,left:r.left-box.left,top:r.top-box.top,id:id(el),margins,limits};
  }).sort((p,q)=>p.left-q.left||p.top-q.top);
  const [l,r]=sorted;
  const clearance=(p,side)=>p.margins==='override'?0:(p.margins?.[side]??gap);
  const between=(p,q,s,t)=>p.margins==='override'||q.margins==='override'?0:Math.max(clearance(p,s),clearance(q,t));
  const gutter=between(l,r,'right','left');
  const left=l.limits.left-box.left, right=r.limits.left+r.limits.width-box.left;
  const width=(right-left-gutter)/2;
  const top=Math.max(Math.min(l.top,r.top),...sorted.map(p=>p.limits.top-box.top));
  const placements=sorted.map((p,i)=>({id:p.id,left:i?right-width:left,top,width,height:p.height,resize:true}));
  if(width<32 || placements.some((p,i)=>{
    const m=sorted[i], lim=m.limits;
    if(p.left+box.left<lim.left-.05 || p.left+width+box.left>lim.left+lim.width+.05 ||
       m.margins && top+p.height+box.top>lim.top+lim.height+.05) return true;
    return entries.some(q=>q.margins!=='override' && m.margins!=='override' &&
      p.left<q.left+q.width+between(q,m,'right','left')-.05 &&
      q.left<p.left+p.width+between(m,q,'right','left')-.05 &&
      p.top<q.top+q.height+between(q,m,'bottom','top')-.05 &&
      q.top<p.top+p.height+between(m,q,'bottom','top')-.05);
  })) return;
  return {target:id(host)||'',available:box.width,availableHeight:box.height,entries,gap,placements};
}
