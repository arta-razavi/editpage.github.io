import {editable,structural} from './layout.js?v=icononly1';

const textBox='[data-editpage-type=text][data-editpage-id]';
const shell='[data-editpage-main],[data-editpage-region],[data-editpage-type=window],[data-editpage-type=toggle]';

function atEdge(r,x,y) {
  // Keep the middle of even a very short word available for a caret.
  return Math.min(x-r.left,r.right-x,y-r.top,r.bottom-y)<=Math.min(5,r.width/4,r.height/4);
}

// Include a few pixels outside a borderless text box. Never reach through
// another control, out of a scroll container or into a different region.
export function hitTest(e) {
  const el=editable(e.target);
  const x=e.clientX,y=e.clientY;
  if(el?.matches(textBox)) return {el,border:atEdge(el.getBoundingClientRect(),x,y)};
  if((!el || el.matches(shell)) && !e.target.closest('[data-editpage-text],a,button,input,select,textarea')) {
    const doc=e.target.ownerDocument;
    const region=e.target.closest(shell);
    for(const text of (region || doc).querySelectorAll(textBox)) {
      if(text.parentElement.closest(shell)!==region || !editable(text)) continue;
      const r=text.getBoundingClientRect();
      if(!r.width || !r.height || x<r.left-3 || x>r.right+3 || y<r.top-3 || y>r.bottom+3) continue;
      const hit=doc.elementFromPoint(Math.max(r.left+1,Math.min(x,r.right-1)),Math.max(r.top+1,Math.min(y,r.bottom-1)));
      if(text.contains(hit)) return {el:text,border:true};
    }
  }
  return {el,border:false};
}

export function canMarquee(el,target,event) {
  if(target.closest('input,textarea,select,button,a,[contenteditable],[data-editpage-text]')) return false;
  if(!el || structural(el.dataset.editpageType)) return true;
  if(el.dataset.editpageType==='toggle' && target===el.querySelector(':scope > div')) return true;
  // Leave the rim of a populated window available for moving the window.
  return el.dataset.editpageType==='window' && el.querySelector('[data-editpage-id]') &&
    !atEdge(el.getBoundingClientRect(),event.clientX,event.clientY);
}

export function marqueeRect(x,y,event) {
  return {left:Math.min(event.clientX,x),top:Math.min(event.clientY,y),
    width:Math.abs(x-event.clientX),height:Math.abs(y-event.clientY)};
}

// A whole window or list carries its contents. Never move a child twice.
export function roots(items) {
  const all=new Set(items);
  return [...all].filter(el=>{
    for(let p=el.parentElement;p;p=p.parentElement) if(all.has(p)) return false;
    return true;
  });
}
export function enclosed(doc,box,previous=[]) {
  const hits=[];
  for(const el of doc.querySelectorAll('[data-editpage-id]')) {
    if(!editable(el) || structural(el.dataset.editpageType) || !el.getClientRects().length) continue;
    const r=el.getBoundingClientRect();
    if(!r.width || !r.height || r.left<box.left || r.top<box.top ||
       r.right>box.left+box.width || r.bottom>box.top+box.height) continue;
    const visible=doc.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
    if(visible && el.contains(visible)) hits.push(el);
  }
  return roots([...previous,...hits]);
}
