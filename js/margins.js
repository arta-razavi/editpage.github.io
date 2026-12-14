// Each side sets a minimum distance from the region edge and nearby controls.
const sides=['top','right','bottom','left'];
export function marginMenu(holder,current,theme,apply,addPreset) {
  const {gap,insets}=theme;
  const selected=insets.find(item=>sides.every(k=>item.value[k]===current?.[k]));
  const trigger=document.createElement('button');
  trigger.type='button';
  trigger.name='margins';
  const customActive=!!current && current!=='override' && !selected;
  trigger.textContent=selected?.name || (customActive?'Custom':current?'Override':'Default');
  trigger.title=trigger.textContent;
  trigger.setAttribute('aria-label','Margins');
  trigger.setAttribute('aria-expanded','false');
  const menu=document.createElement('div');
  menu.className='palette-menu margin-menu';
  menu.popover='auto';
  menu.setAttribute('role','group');
  menu.setAttribute('aria-label','Element margins');
  holder.append(trigger,menu);
  let timer;
  const show=()=>{
    clearTimeout(timer);
    if(menu.matches(':popover-open')) return;
    const pos=trigger.getBoundingClientRect();
    menu.style.left=Math.max(6,Math.min(pos.left,innerWidth-210))+'px';
    menu.style.top=pos.bottom+'px';
    menu.showPopover();
  };
  holder.onpointerenter=e=>{if(e.pointerType==='mouse') show();};
  holder.onpointerleave=()=>{
    timer=setTimeout(()=>{
      if(!menu.matches(':hover,:focus-within') && menu.isConnected) menu.hidePopover();
    },200);
  };
  trigger.onclick=show;
  menu.ontoggle=()=>trigger.setAttribute('aria-expanded',String(menu.matches(':popover-open')));
  function option(label,run) {
    const button=document.createElement('button');
    button.type='button';
    button.textContent=label;
    button.onclick=run;
    menu.append(button);
    return button;
  }
  const choose=value=>{
    menu.hidePopover();
    apply(value);
  };
  if(current) option('Default',()=>choose(null));
  if(current!=='override') option('Override',()=>choose('override')).title='Allow overlap and drag to the edges';
  for(const item of insets) {
    if(item!==selected) option(item.name,()=>choose(item.value));
  }
  const custom=option(customActive?'Edit values':'Custom margin',()=>{
    form.hidden=!form.hidden;
    custom.setAttribute('aria-expanded',String(!form.hidden));
    if(!form.hidden) form.elements.top.select();
  });
  custom.setAttribute('aria-expanded','false');
  const form=document.createElement('form');
  form.hidden=true;
  form.innerHTML='<small>Minimum spacing (px)</small>';
  const grid=document.createElement('div');
  grid.style.cssText='display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:8px 0';
  for(const side of sides) {
    const label=document.createElement('label');
    label.textContent=side[0].toUpperCase()+side.slice(1);
    const input=document.createElement('input');
    Object.assign(input,{name:side,type:'number',min:0,max:999,required:true,value:current?.[side]??gap});
    input.setAttribute('list','saved-lengths');
    label.append(input);
    grid.append(label);
  }
  const submit=document.createElement('button');
  submit.textContent='Apply';
  submit.style.cssText='color:var(--accent);padding:5px 6px;font-weight:600';
  form.append(grid,submit);
  form.onkeydown=e=>e.stopPropagation();
  form.onsubmit=e=>{
    e.preventDefault();
    choose(Object.fromEntries(sides.map(side=>[side,form.elements[side].valueAsNumber])));
  };
  menu.append(form);
  option('+ Add margin',()=>{
    if(!form.reportValidity()) return;
    const values=Object.fromEntries(sides.map(side=>[side,form.elements[side].valueAsNumber]));
    menu.hidePopover();
    addPreset('insets',values,item=>apply(item.value));
  });
}
