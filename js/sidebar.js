// This function also runs standalone in exported pages. It only handles the
// editor's sidebar controls. Native details still works without JavaScript.
export function installSidebars(doc,redraw=()=>{}) {
  const view=doc.defaultView;
  const animations=new WeakMap();
  function toggle(panel,open) {
    const details=panel.querySelector(':scope > [data-ep-collapse]');
    if(!details || details.open===open) return;
    const start=panel.getBoundingClientRect().width;
    animations.get(panel)?.cancel();
    details.open=open;
    const end=panel.getBoundingClientRect().width;
    if(!start || !end || start===end || view.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const animation=panel.animate([
      {width:start+'px',minWidth:'0px',overflow:'clip'},
      {width:end+'px',minWidth:'0px',overflow:'clip'}
    ],
      {duration:240,easing:'cubic-bezier(.22,.75,.25,1)'});
    animations.set(panel,animation);
    const tick=()=>{
      redraw();
      if(animation.playState==='running') view.requestAnimationFrame(tick);
    };
    tick();
  }
  doc.addEventListener('click',event=>{
    const details=event.target.closest('[data-ep-collapse] > summary')?.parentElement;
    if(!details) return;
    event.preventDefault();
    toggle(details.parentElement,!details.open);
  });
  function resize(handle,width) {
    const panel=handle.parentElement;
    const max=view.innerWidth*(doc.querySelectorAll('aside[data-editpage-region]').length>1 ? .31 : .44);
    const min=panel.hasAttribute('data-ep-collapsible')?Math.min(168,view.innerWidth*.4):52;
    width=Math.round(Math.max(min,Math.min(max,width)));
    panel.style.setProperty('--ep-resized',width+'px');
    handle.setAttribute('aria-valuemin',Math.round(min));
    handle.setAttribute('aria-valuemax',Math.round(max));
    handle.setAttribute('aria-valuenow',width);
    redraw();
  }
  doc.addEventListener('pointerdown',event=>{
    const handle=event.target.closest('[data-ep-grip]');
    if(!handle || event.button!==0) return;
    event.preventDefault();
    const panel=handle.parentElement;
    const width=panel.getBoundingClientRect().width;
    const direction=panel.dataset.editpageRegion==='right'?-1:1;
    handle.setPointerCapture(event.pointerId);
    handle.onpointermove=e=>resize(handle,width+direction*(e.clientX-event.clientX));
    handle.onlostpointercapture=()=>{handle.onpointermove=null;};
  });
  doc.addEventListener('keydown',event=>{
    const handle=event.target.closest('[data-ep-grip]');
    if(!handle || !['ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    const panel=handle.parentElement;
    const sign=panel.dataset.editpageRegion==='right'?-1:1;
    resize(handle,panel.getBoundingClientRect().width+sign*(event.key==='ArrowLeft'?-12:12));
  });
  doc.addEventListener('dblclick',event=>{
    const handle=event.target.closest('[data-ep-grip]');
    if(!handle) return;
    handle.parentElement.style.removeProperty('--ep-resized');
    handle.removeAttribute('aria-valuenow');
    redraw();
  });
  return toggle;
}

export function sidebarControls(el,o) {
  if(o.collapsible) {
    el.dataset.epCollapsible='';
    const details=document.createElement('details');
    details.dataset.epCollapse='';
    details.open=true;
    const summary=document.createElement('summary');
    summary.innerHTML='<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="1" y="1" width="14" height="14" rx="1" stroke="currentColor" stroke-width="1.4"/><path d="M10 1v14" stroke="currentColor" stroke-width="1.4"/><path d="M7 5 4 8l3 3Z" fill="currentColor"/></svg><span>Collapse sidebar</span><span>Expand sidebar</span>';
    details.append(summary);
    el.append(details);
  }
  if(o.resizable) {
    const grip=document.createElement('div');
    grip.dataset.epGrip='';
    grip.tabIndex=0;
    grip.setAttribute('role','separator');
    grip.setAttribute('aria-orientation','vertical');
    grip.setAttribute('aria-label','Resize sidebar');
    grip.title='Drag to resize · Double-click to fit contents';
    el.append(grip);
  }
}

export const sidebarCSS=`
[data-editpage-layout] [data-editpage-type=sidebar] {
  position:relative;width:var(--ep-resized,auto);min-width:52px;
  --ep-rail-edge:var(--ep-edge);
}
[data-editpage-layout] [data-editpage-type=sidebar]:has(> [data-ep-collapse]) {
  padding-bottom:max(54px,var(--ep-edge));
}
[data-ep-collapse] {
  position:absolute;bottom:0;inset-inline:16px;z-index:2;margin:0!important;
  border-top:1px solid color-mix(in srgb,currentColor 20%,transparent);
  font:500 13px/1.4 system-ui,sans-serif;color:inherit;overflow:hidden;
}
[data-editpage-type=sidebar] > :is([data-ep-grip],[data-ep-collapse]) {grid-area:auto}
[data-ep-collapse]:not([open]) {inset-inline:8px}
[data-ep-collapse] > summary {
  display:flex;align-items:center;gap:8px;cursor:pointer;white-space:nowrap;
  list-style:none;height:44px;padding:0 8px;user-select:none;
}
[data-ep-collapse] > summary:hover {background:color-mix(in srgb,currentColor 7%,transparent)}
[data-ep-collapse] > summary::-webkit-details-marker {display:none}
[data-ep-collapse] svg {flex:none;opacity:.75;transition:transform .22s ease}
[data-ep-collapse] span {overflow:hidden;text-overflow:ellipsis}
[data-ep-collapse][open] span:last-child,[data-ep-collapse]:not([open]) span:first-of-type {display:none}
[data-ep-collapse]:not([open]) span:last-child {position:absolute;clip-path:inset(50%)}
[data-ep-collapse]:not([open]) summary {justify-content:center;padding:0}
[data-ep-collapse]:not([open]) svg,
[data-editpage-region=right] > [data-ep-collapse][open] svg {transform:scaleX(-1)}
[data-editpage-region=right] > [data-ep-collapse]:not([open]) svg {transform:none}
[data-editpage-layout] [data-editpage-type=sidebar]:has(> [data-ep-collapse][open]) {min-width:min(168px,40vw)}
[data-editpage-layout] [data-ep-collapsible]:has(> [data-ep-collapse]:not([open])) {
  width:auto;--ep-rail-edge:10px;padding-inline:var(--ep-rail-edge);
  grid-template-columns:var(--ep-small-columns,minmax(0,1fr));grid-template-rows:var(--ep-small-lines,auto);
  justify-items:center;align-items:center;
}
[data-editpage-layout] [data-ep-collapsible]:has(> [data-ep-collapse]:not([open])) > :not([data-ep-collapse],[data-ep-for]),
[data-editpage-layout] [data-editpage-type=sidebar]:not(:has(> [data-ep-collapse]:not([open]))) > [data-ep-for] {display:none!important}
[data-editpage-layout] [data-ep-collapsible]:not([data-ep-small-grid]):has(> [data-ep-collapse]:not([open])) {
  display:flex;flex-direction:column;gap:var(--ep-space);
}
[data-editpage-layout] [data-ep-collapsible][data-ep-small-grid]:has(> [data-ep-collapse]:not([open])) {
  display:grid;gap:0;align-content:start;align-items:start;justify-items:start;
}
[data-editpage-layout] :not([data-editpage-type=sidebar]) > [data-ep-for] {display:none!important}
[data-ep-collapse]:not([open]) ~ [data-ep-for],[data-ep-collapse][open] ~ [data-editpage-id] {animation:ep-reveal .22s ease}
[data-ep-grip] {position:absolute;inset:0 0 0 auto;width:7px;z-index:3;touch-action:none;cursor:ew-resize;margin:0!important}
[data-editpage-region=right] > [data-ep-grip] {left:0;right:auto}
[data-ep-grip]:is(:hover,:active,:focus-visible) {background:color-mix(in srgb,currentColor 20%,transparent)}
@media(prefers-reduced-motion:reduce) {
  [data-ep-collapsible] * {animation:none!important;transition:none!important}
}
`;
