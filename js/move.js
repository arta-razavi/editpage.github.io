import {editable, container, structural} from './layout.js?v=snap1';
import {snapRect} from './snap.js?v=snap1';

const id=el=>el?.dataset.editpageId;
const rect=el=>{
  const {left,top,width,height}=el.getBoundingClientRect();
  return {left,top,width,height};
};
function targetAt(doc,x,y,moving) {
  for(const hit of doc.elementsFromPoint(x,y)) {
    if(moving?.contains(hit)) continue;
    const el=editable(hit);
    return container(el)?el:editable(el?.parentElement);
  }
  return null;
}
function bounds(doc,area,gap) {
  const view=doc.defaultView;
  if(area===doc.body) {
    const margin=parseFloat(view.getComputedStyle(doc.documentElement).getPropertyValue('--ep-margin')||'24');
    return {left:margin,top:margin-view.scrollY,width:doc.documentElement.clientWidth-2*margin,
      height:Math.max(view.innerHeight,doc.documentElement.scrollHeight)-2*margin};
  }
  const r=rect(area),css=view.getComputedStyle(area);
  const emptyWindow=area.dataset.editpageType==='window' && !area.querySelector(':scope > [data-editpage-id]');
  const inset=side=>emptyWindow ? gap : parseFloat(css['padding'+side]);
  return {left:r.left+area.clientLeft+inset('Left')-area.scrollLeft,
    top:r.top+area.clientTop+inset('Top')-area.scrollTop,
    width:area.clientWidth-inset('Left')-inset('Right'),
    height:Math.max(area.scrollHeight,area.clientHeight)-inset('Top')-inset('Bottom')};
}
function elements(area,host) {
  if(host) return [...area.children].filter(n=>!n.matches('style,script'));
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

// Use the actual content box, including padding, scroll position and borders.
// Reference lines may cross regions. Only siblings constrain the drop.
export function dropAt(doc,x,y,{moving,dx=0,dy=0,free=false,size,edge='',start}={}) {
  const host=edge ? editable(moving.parentElement) : targetAt(doc,x,y,moving);
  const area=container(host) || doc.querySelector('[data-editpage-main]') || doc.body;
  const gap=parseFloat(doc.defaultView.getComputedStyle(doc.documentElement).getPropertyValue('--ep-gap')||'12');
  const box=bounds(doc,area,gap);
  size=size || rect(moving);
  const want=edge ? resizeRect(start,edge,dx,dy) :
    {left:x-dx,top:y-dy,width:size.width,height:size.height};
  const type=host?.dataset.editpageType;
  if(type==='sidebar') {
    // An auto-sized sidebar can widen for a newly added or resized control.
    const layout=host.closest('[data-editpage-layout]');
    const two=layout?.querySelectorAll('[data-editpage-type=sidebar]').length===2;
    const max=layout ? rect(layout).width*(two ? .31 : .44)-(rect(host).width-box.width) : box.width;
    const extra=edge && host.dataset.editpageRegion==='left' ? Math.max(0,want.left-box.left) : 0;
    const width=Math.max(box.width,Math.min(max,want.width+extra));
    if(host.dataset.editpageRegion==='right' && width>box.width) {
      box.left-=width-box.width;
      if(!edge) want.left=box.left;
    }
    box.width=width;
  }
  if(type==='header' || type==='toggle') box.height=Math.max(box.height,want.height+Math.max(0,want.top-box.top));
  if(box.width<=0 || box.height<=0) return null;
  const siblings=elements(area,host).filter(el=>el!==moving);
  const plain=siblings.filter(el=>!id(el));
  const entries=siblings.map(el=>({...rect(el),id:id(el),index:plain.indexOf(el)})).filter(p=>p.width && p.height);
  const peers=[...entries];
  for(const el of doc.querySelectorAll('[data-editpage-id]')) {
    if(structural(el.dataset.editpageType) || moving?.contains(el) || el.contains(moving) ||
       el.contains(area) || siblings.includes(el) || editable(el.parentElement)!==null && area.contains(el)) continue;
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
  const plan=()=>snapRect({want,box,peers,occupied:entries,gap,edge,free,min});
  let solution=plan();
  if(!solution && !edge && (type==='header'||type==='toggle')) {
    box.height+=gap+want.height;
    solution=plan();
  }
  if(!solution) return null;
  const local=r=>({...r,left:Math.max(0,r.left-box.left),top:Math.max(0,r.top-box.top)});
  return {target:id(host)||'',point:{entries:entries.map(local),rect:local(solution.rect),gap},
    guide:solution.rect,lines:solution.lines};
}

export function enableMovement(doc,{enabled,select,save,guide,redraw}) {
  let drag, suppressClick=false;
  doc.addEventListener('pointerdown',e=>{
    if(!enabled() || e.button!==0 || !e.isPrimary || e.ctrlKey || e.metaKey || e.target.isContentEditable) return;
    const el=editable(e.target);
    if(!el || structural(el.dataset.editpageType)) return;
    const rect=el.getBoundingClientRect();
    drag={pointer:e.pointerId,el,x:e.clientX,y:e.clientY,dx:e.clientX-rect.left,dy:e.clientY-rect.top};
  },true);
  doc.addEventListener('dragstart',e=>{if(enabled() && editable(e.target)) e.preventDefault();},true);
  doc.addEventListener('pointermove',e=>{
    if(!drag || drag.pointer!==e.pointerId) return;
    if(!drag.active && Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5) return;
    if(!drag.active){
      drag.active=true;
      drag.el.setPointerCapture(e.pointerId);
      doc.getSelection()?.removeAllRanges();
    }
    drag.drop=dropAt(doc,e.clientX,e.clientY,{moving:drag.el,dx:drag.dx,dy:drag.dy,free:e.shiftKey});
    e.preventDefault();
    guide(drag.drop);
  },true);
  function end(e,cancel=false) {
    if(!drag || drag.pointer!==e.pointerId) return;
    const {el,drop,active}=drag;
    drag=null;
    if(!active) return;
    guide(null);
    if(drop && !cancel && enabled()){
      select(el);
      save(el,drop);
    }
    suppressClick=true;
    setTimeout(()=>{suppressClick=false;},0);
    redraw();
  }
  doc.addEventListener('keydown',e=>{
    if(e.key==='Escape' && drag) end({pointerId:drag.pointer},true);
  },true);
  doc.addEventListener('pointerup',end,true);
  doc.addEventListener('pointercancel',e=>end(e,true),true);
  doc.addEventListener('lostpointercapture',e=>end(e,true),true);
  doc.addEventListener('click',e=>{if(suppressClick){e.preventDefault();e.stopImmediatePropagation();}},true);
}

// The resize handles live in the editor overlay. Pointer capture keeps a
// continuous drag as the cursor moves between that overlay and the iframe.
export function enableResize(pick,{selected,guide,save,redraw}) {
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
    drag.drop=dropAt(el.ownerDocument,0,0,{moving:el,edge,start,dx,dy,free:e.shiftKey});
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
