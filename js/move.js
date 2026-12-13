import {editable, container, structural} from './layout.js?v=inline1';

function targetAt(doc,x,y,moving) {
  // Ignore the moving subtree so a child can be dragged out of its parent.
  for (const hit of doc.elementsFromPoint(x,y)) {
    if (moving?.contains(hit)) continue;
    const el = editable(hit);
    if (container(el)) return el;
    return editable(el?.parentElement);
  }
  return null;
}

function bounds(el) {
  const box = el.getBoundingClientRect();
  const css = el.ownerDocument.defaultView.getComputedStyle(el);
  const left = box.left + el.clientLeft + parseFloat(css.paddingLeft);
  const top = box.top + el.clientTop + parseFloat(css.paddingTop);
  return {left,top,right:box.left+el.clientLeft+el.clientWidth-parseFloat(css.paddingRight)};
}
const id = el => el?.dataset.editpageId;
const items = (node, moving) => [...node.children].filter(n => n !== moving && id(n));
const snap = (distance,free) => Math.max(0,Math.round(!free && distance < 7 ? 0 : distance));

// A drop belongs to exactly one region. Track the insertion point, never a
// translate that could cross a boundary in a narrower viewport.
export function dropAt(doc,x,y,{moving,dx=0,dy=0,free=false}={}) {
  const host = targetAt(doc,x,y,moving);
  const area = container(host) || doc.querySelector('[data-editpage-main]') || doc.body;
  const box = bounds(area);
  if (area === doc.body) {
    // First drop creates the grid. Subtract its padding even before it exists.
    const css = doc.defaultView.getComputedStyle(doc.documentElement);
    box.top = box.left = parseFloat(css.getPropertyValue('--ep-margin') || '24');
    box.top -= doc.defaultView.scrollY;
    box.right = doc.documentElement.clientWidth - box.left;
  }
  const size = moving?.getBoundingClientRect();
  const width = Math.min(size?.width || 120, Math.max(0,box.right-box.left));
  const left = Math.max(box.left,Math.min(x-dx,box.right-width));
  const top = Math.max(box.top,y-dy);
  const point = {width:Math.ceil(width)};
  if (host) {
    const vertical = host.dataset.editpageType === 'sidebar';
    point.before = id(items(area,moving).find(el => {
      const r = el.getBoundingClientRect();
      return vertical ? y < r.top+r.height/2 : y < r.top || (y < r.bottom && x < r.left+r.width/2);
    }));
  } else {
    const rows = [...doc.querySelectorAll('[data-editpage-row]')];
    const gap = parseFloat(doc.defaultView.getComputedStyle(area).gap) || 0;
    let start = box.left, last = box.top - area.scrollTop;
    for (const [i,row] of rows.entries()) {
      const siblings = items(row,moving);
      if (!siblings.length) continue;
      const r = row.getBoundingClientRect();
      if (y < r.top - (free ? 0 : 6)) {point.beforeRow = i; break;}
      if (y <= r.bottom + (free ? 0 : 6)) {
        point.row = i;
        for (const sibling of siblings) {
          const rect = sibling.getBoundingClientRect();
          if (y < rect.top || (y <= rect.bottom && x < rect.left + rect.width/2)) {
            point.before = id(sibling);
            break;
          }
          if (y <= rect.bottom) start = rect.right + gap;
        }
        break;
      }
      last = r.bottom + gap;
    }
    point.x = snap(left-start,free);
    point.y = snap(top-last,free);
  }
  return {target:id(host) || '', point, guide:{left,top,width,height:size?.height || 36}};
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
    if(!drag.drop && Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5) return;
    if(!drag.drop){
      drag.el.setPointerCapture(e.pointerId);
      doc.getSelection()?.removeAllRanges();
    }
    drag.drop=dropAt(doc,e.clientX,e.clientY,{moving:drag.el,dx:drag.dx,dy:drag.dy,free:e.shiftKey});
    e.preventDefault();
    guide(drag.drop);
  },true);
  function end(e,cancel=false) {
    if(!drag || drag.pointer!==e.pointerId) return;
    const {el,drop}=drag;
    drag=null;
    if(!drop) return;
    guide(null);
    if(!cancel && enabled()){
      select(el);
      save(el,drop);
    }
    suppressClick=true;
    setTimeout(()=>{suppressClick=false;},0);
    redraw();
  }
  doc.addEventListener('pointerup',end,true);
  doc.addEventListener('pointercancel',e=>end(e,true),true);
  doc.addEventListener('lostpointercapture',e=>end(e,true),true);
  doc.addEventListener('click',e=>{if(suppressClick){e.preventDefault();e.stopImmediatePropagation();}},true);
}
