// Keep site markup and author transforms intact. Only the selected node receives a placement rule.
function selector(el) {
  if(el.dataset.editpageId && /^[\w-]+$/.test(el.dataset.editpageId))
    return '[data-editpage-id="'+el.dataset.editpageId+'"]';
  const parts=[];
  while(el && el.localName!=='html') {
    const parent=el.parentElement;
    if(!parent || !/^[a-z][a-z0-9-]*$/.test(el.localName)) return null;
    parts.unshift(el.localName+':nth-of-type('+([...parent.children].filter(n=>n.localName===el.localName).indexOf(el)+1)+')');
    el=parent;
  }
  return 'html>'+parts.join('>');
}
export function placementRule(source,el,translate) {
  const query=selector(el);
  if(!query) throw Error('Choose an HTML element to move.');
  const key=encodeURIComponent(query).replace(/"/g,'%22');
  const start='<style data-editpage-placement="'+key+'">';
  const rule=start+query+'{translate:'+translate+' !important}</style>';
  const index=source.indexOf(start);
  if(index>=0) {
    const end=source.indexOf('</style>',index);
    if(end<0) throw Error('The placement rule is incomplete.');
    return source.slice(0,index)+rule+source.slice(end+8);
  }
  const head=source.search(/<\/head\s*>/i);
  return head<0?source+rule:source.slice(0,head)+rule+'\n'+source.slice(head);
}
function snap(from,targets) {
  let best=7;
  for(const edge of from) for(const target of targets) {
    const distance=target-edge;
    if(Math.abs(distance)<Math.abs(best)) best=distance;
  }
  return best===7?0:best;
}
export function enableMovement(doc,{enabled,select,save,redraw}) {
  let drag, suppressClick=false;
  doc.addEventListener('pointerdown',e=>{
    if(!enabled() || e.button!==0 || !e.isPrimary)return;
    const el=e.target.closest('[data-editpage-id]')||e.target.closest('button,a,img,figure,header,nav,aside,section,article,div,p,h1,h2,h3,h4,h5,h6,details');
    if(!el || el===doc.body)return;
    const rect=el.getBoundingClientRect();
    const computed=doc.defaultView.getComputedStyle(el).translate;
    // Resolve the used translation in pixels, retaining authored percentages at this viewport.
    const coords=computed==='none'?[]:computed.split(/\s+/);
    if(coords.some(v=>!/^[-+.\d]+(?:px|%)?$/.test(v)))return;
    const pixel=(v,span)=>v?.endsWith('%')?parseFloat(v)*span/100:parseFloat(v)||0;
    const siblings=[...el.parentElement.children].filter(x=>x!==el).map(x=>x.getBoundingClientRect()).filter(r=>r.width&&r.height);
    const parent=el.parentElement.getBoundingClientRect();
    drag={id:e.pointerId,el,rect,startX:e.clientX,startY:e.clientY,x:pixel(coords[0],rect.width),y:pixel(coords[1],rect.height),z:coords[2]||'',
      old:el.style.getPropertyValue('translate'),priority:el.style.getPropertyPriority('translate'),active:false,
      xs:[parent.left,parent.right,...siblings.flatMap(r=>[r.left,r.right])],ys:[parent.top,parent.bottom,...siblings.flatMap(r=>[r.top,r.bottom])]};
  },true);
  doc.addEventListener('dragstart',e=>{if(enabled() && drag)e.preventDefault();},true);
  doc.addEventListener('pointermove',e=>{
    if(!drag || drag.id!==e.pointerId)return;
    let dx=e.clientX-drag.startX,dy=e.clientY-drag.startY;
    if(!drag.active && Math.hypot(dx,dy)<5)return;
    if(!drag.active){
      drag.active=true;select(drag.el);
      drag.el.setPointerCapture(e.pointerId);
      doc.getSelection()?.removeAllRanges();
    }
    if(!e.shiftKey){
      dx+=snap([drag.rect.left+dx,drag.rect.right+dx],drag.xs);
      dy+=snap([drag.rect.top+dy,drag.rect.bottom+dy],drag.ys);
    }
    drag.value=(drag.x+Math.round(dx))+'px '+(drag.y+Math.round(dy))+'px '+drag.z;
    drag.el.style.setProperty('translate',drag.value.trim(),'important');
    e.preventDefault();redraw();
  },true);
  function end(e,cancel=false){
    if(!drag || drag.id!==e.pointerId)return;
    const d=drag;drag=null;
    if(!d.active)return;
    d.el.style.removeProperty('translate');
    if(d.old)d.el.style.setProperty('translate',d.old,d.priority);
    if(!d.el.style.length)d.el.removeAttribute('style');
    if(!cancel && d.value)save(d.el,d.value.trim());
    suppressClick=true;setTimeout(()=>{suppressClick=false;},0);
    redraw();
  }
  doc.addEventListener('pointerup',end,true);
  doc.addEventListener('pointercancel',e=>end(e,true),true);
  doc.addEventListener('click',e=>{if(suppressClick){e.preventDefault();e.stopImmediatePropagation();}},true);
}
