export function pageScroller(doc) {
  const body=doc.querySelector('[data-ep-body]');
  if(!body) return doc.querySelector('[data-editpage-main]');
  const layout=body.parentElement;
  return layout.querySelector(':scope > [data-ep-scrolls]')?layout:body;
}

// The saved surface has a fixed cutoff. Extra space and the drag handle exist
// only in the editing iframe, never in the source used for Preview or export.
export function installPageEnd(doc,save) {
  const surface=doc.querySelector('[data-ep-surface]');
  if(!surface) return;
  const scroller=()=>pageScroller(doc);
  const view=doc.defaultView;
  // The phone layout normally scrolls the document. Use the same scroll
  // container on both canvases while the handle is active.
  const style=doc.createElement('style');
  style.textContent=`
    [data-editpage-layout]:has([data-ep-end]) {height:100dvh!important}
    [data-editpage-layout] > [data-editpage-main]:has([data-ep-end]) {overflow:auto!important;min-height:0}
  `;
  doc.head.append(style);
  const line=doc.createElement('button');
  line.type='button';
  line.dataset.epEnd='';
  line.setAttribute('aria-label','End of page');
  line.title='Drag to change the page height, or use the arrow keys';
  line.style.cssText='position:absolute;left:0;width:100%;height:28px;transform:translateY(-50%);z-index:1000;'+
    'display:flex;align-items:center;justify-content:center;background:transparent;border:0;padding:0;'+
    'touch-action:none;cursor:ns-resize;user-select:none;color:white;font:500 12px system-ui';
  const rule=doc.createElement('span');
  rule.style.cssText='flex:1;border-top:2px dashed #376aca;pointer-events:none';
  const caption=doc.createElement('span');
  caption.style.cssText='background:#295dbf;padding:4px 12px;border-radius:12px;pointer-events:none';
  line.append(rule,caption,rule.cloneNode());
  let height=Number(surface.dataset.epSurface);
  let extent=3000;
  let drag,animation;
  function grow() {
    const main=scroller();
    extent=Math.max(extent,height+main.clientHeight,main.scrollTop+2*main.clientHeight);
    if(surface.style.height!==extent+'px') surface.style.height=extent+'px';
  }
  function draw(value) {
    height=Math.max(32,Math.round(value));
    line.style.top=height+'px';
    caption.textContent='End of page · '+height+' px';
    grow();
  }
  function commit() {
    if(height===Number(surface.dataset.epSurface)) return;
    if(save(height)) {
      surface.dataset.epSurface=height;
      surface.style.setProperty('--ep-end',height+'px');
    } else draw(Number(surface.dataset.epSurface));
  }
  function move() {
    const main=scroller();
    const r=main.getBoundingClientRect();
    const speed=!drag.moved?0:Math.max(-28,Math.min(28,drag.y<r.top+38?drag.y-r.top-38:
      drag.y>r.bottom-38?drag.y-r.bottom+38:0));
    if(speed) main.scrollTop+=speed;
    draw(drag.y-surface.getBoundingClientRect().top-drag.offset);
    animation=view.requestAnimationFrame(move);
  }
  line.onpointerdown=e=>{
    if(e.button!==0 || drag) return;
    e.preventDefault();
    line.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,y:e.clientY,offset:e.clientY-surface.getBoundingClientRect().top-height};
    move();
  };
  line.onpointermove=e=>{if(drag?.id===e.pointerId && drag.y!==e.clientY) {
      drag.y=e.clientY;
      drag.moved=true;
    }};
  function finish(cancel) {
    if(!drag) return;
    view.cancelAnimationFrame(animation);
    drag=null;
    if(cancel) draw(Number(surface.dataset.epSurface));
    else commit();
  }
  line.onpointerup=e=>{
    if(e.pointerId!==drag?.id) return;
    draw(e.clientY-surface.getBoundingClientRect().top-drag.offset);
    finish(false);
  };
  line.onlostpointercapture=line.onpointercancel=()=>finish(true);
  line.onkeydown=e=>{
    if(!['ArrowUp','ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    draw(height+(e.key==='ArrowDown'?1:-1)*(e.shiftKey?50:10));
    commit();
    line.scrollIntoView({block:'nearest'});
  };
  const escape=e=>{if(e.key==='Escape') finish(true);};
  doc.addEventListener('keydown',escape);
  doc.addEventListener('scroll',grow,true);
  surface.append(line);
  draw(height);
  return ()=>{
    finish(true);
    doc.removeEventListener('scroll',grow,true);
    doc.removeEventListener('keydown',escape);
    line.remove();
    style.remove();
    surface.style.removeProperty('height');
  };
}
