// Shared by all editor dropdowns. Place the returned menu immediately
// after its trigger. Keep specialised content inside the common shell.
export function dropdown(trigger,kind='') {
  const menu=document.createElement('div');
  menu.className=('palette-menu '+kind).trim();
  menu.popover='auto';
  trigger.setAttribute('aria-expanded','false');
  if(trigger.matches('button')) {
    trigger.type='button';
    if(!trigger.matches('.chip')) trigger.classList.add('menu-trigger');
    trigger.popoverTargetElement=menu;
    trigger.popoverTargetAction='show';
  } else {
    trigger.addEventListener('click',show);
  }
  let timer, hoverArea=trigger;
  function show() {
    clearTimeout(timer);
    if(!trigger.disabled && menu.isConnected && !menu.matches(':popover-open')) menu.showPopover();
  }
  function leave() {
    clearTimeout(timer);
    timer=setTimeout(()=>{
      if(!menu.matches(':popover-open') || menu.matches(':hover,:focus-within') || hoverArea.matches(':hover')) return;
      if(menu.querySelector(':popover-open')) return;
      menu.hidePopover();
    },200);
  }
  function enter(event) {
    if(event.pointerType==='mouse') show();
  }
  // Include the caption for single-control toolbar tabs, but keep
  // adjacent colour chips and multi-field groups independent.
  queueMicrotask(()=>{
    const group=trigger.parentElement;
    const single=group?.matches('.control') &&
      group.querySelectorAll(':scope > :is(button,input,select):not([hidden])').length===1;
    if(single) {
      hoverArea=group;
      group.addEventListener('pointerenter',enter);
      group.addEventListener('pointerleave',leave);
    }
  });
  trigger.addEventListener('pointerenter',enter);
  trigger.addEventListener('pointerleave',leave);
  menu.addEventListener('pointerenter',()=>clearTimeout(timer));
  menu.addEventListener('pointerleave',leave);
  menu.addEventListener('focusout',leave);
  menu.addEventListener('toggle',event=>{
    const open=event.newState==='open';
    trigger.setAttribute('aria-expanded',String(open));
    if(!open) clearTimeout(timer);
  });
  menu.addEventListener('beforetoggle',event=>{
    if(event.newState==='open') requestAnimationFrame(()=>{
      if(menu.matches(':popover-open')) anchor(trigger,menu);
    });
  });
  return menu;
}

// Keep the original select as the source of values and change events.
function enhance(select) {
  if(select.hasAttribute('data-enhanced') || select.multiple) return;
  select.dataset.enhanced='';
  const trigger=document.createElement('button');
  trigger.type='button';
  trigger.className='choice-trigger';
  const caption=select.getAttribute('aria-label') || select.labels?.[0]?.firstChild?.textContent?.trim() || 'Choose';
  const popup=dropdown(trigger,'choice-menu');
  popup.setAttribute('role','listbox');
  popup.setAttribute('aria-label',caption);
  trigger.setAttribute('aria-haspopup','listbox');
  trigger.setAttribute('aria-expanded','false');
  trigger.setAttribute('aria-label',caption);
  trigger.dataset.field=select.name;
  select.hidden=true;
  select.after(trigger,popup);
  function sync() {
    trigger.textContent=select.selectedOptions[0]?.textContent||caption;
    trigger.title=caption+' · '+trigger.textContent;
    trigger.disabled=select.disabled;
  }
  function options() {
    const fragment=document.createDocumentFragment();
    for(const option of select.options) {
      if(option.hidden || option.disabled || option.selected) continue;
      const button=document.createElement('button');
      button.type='button';
      button.setAttribute('role','option');
      button.textContent=option.textContent;
      if(option.value==='+') button.className='menu-add';
      button.onclick=()=>{
        popup.hidePopover();
        select.value=option.value;
        select.dispatchEvent(new Event('input',{bubbles:true}));
        select.dispatchEvent(new Event('change',{bubbles:true}));
        sync();
      };
      fragment.append(button);
    }
    popup.replaceChildren(fragment);
    if(!popup.children.length) {
      const msg=document.createElement('small');
      msg.textContent='No other options';
      popup.append(msg);
    }
  }
  select.addEventListener('change',sync);
  new MutationObserver(sync).observe(select,{attributes:true,childList:true,subtree:true});
  popup.onbeforetoggle=e=>{if(e.newState==='open') options();};
  trigger.onkeydown=e=>{
    if(!['ArrowDown','ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    popup.showPopover();
    popup.querySelector(e.key==='ArrowDown'?'button':'button:last-child')?.focus();
  };
  menuKeys(popup);
  sync();
}

function menuKeys(popup) {
  popup.onkeydown=e=>{
    if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key)) return;
    e.preventDefault();
    const buttons=[...popup.querySelectorAll('button')];
    const i=buttons.indexOf(e.target);
    const next=e.key==='Home'?0:e.key==='End'?buttons.length-1:i+(e.key==='ArrowDown'?1:-1);
    buttons[(next+buttons.length)%buttons.length]?.focus();
  };
}

// Let numeric fields keep free typing and offer saved lengths on click.
function lengths(input) {
  const list=input.list;
  if(!list) return;
  input.removeAttribute('list');
  const popup=dropdown(input,'choice-menu');
  input.after(popup);
  menuKeys(popup);
  popup.onbeforetoggle=event=>{
    if(event.newState!=='open') return;
    popup.replaceChildren();
    for(const option of list.options) {
      const value=Number(option.value);
      if(value===input.valueAsNumber || value<Number(input.min) || value>Number(input.max)) continue;
      const button=document.createElement('button');
      button.type='button';
      button.textContent=option.label+' · '+value+' px';
      button.onclick=()=>{
        popup.hidePopover();
        input.valueAsNumber=value;
        input.dispatchEvent(new Event('input',{bubbles:true}));
        input.dispatchEvent(new Event('change',{bubbles:true}));
      };
      popup.append(button);
    }
    if(!popup.childElementCount) event.preventDefault();
  };
  input.addEventListener('input',()=>popup.hidePopover());
  input.addEventListener('keydown',e=>{
    if(e.altKey && e.key==='ArrowDown') {
      e.preventDefault();
      popup.showPopover();
      popup.firstElementChild?.focus();
    }
  });
}

// Popovers escape the toolbar's scrolling container. Anchor each one to
// its own trigger, even when the menu is wider or close to a screen edge.
function anchor(trigger,menu) {
  const place=()=>{
    if(!menu.matches(':popover-open')) {
      cleanup();
      return;
    }
    const r=trigger.getBoundingClientRect();
    menu.style.borderRadius=getComputedStyle(trigger).borderRadius;
    menu.style.minWidth=Math.min(innerWidth-12,Math.max(r.width,120))+'px';
    const lower=innerHeight-r.bottom;
    const below=lower>=Math.min(menu.scrollHeight+8,240) || lower>=r.top;
    menu.style.maxHeight=Math.max(40,(below?lower:r.top)-10)+'px';
    menu.style.left=Math.max(6,Math.min(r.left,innerWidth-menu.offsetWidth-6))+'px';
    menu.style.top=(below?r.bottom+3:r.top-menu.offsetHeight-3)+'px';
  };
  const observer=new ResizeObserver(place);
  observer.observe(menu);
  observer.observe(trigger);
  const events=new AbortController();
  window.addEventListener('resize',place,{signal:events.signal});
  document.addEventListener('scroll',e=>{
    if(!menu.contains(e.target)) place();
  },{capture:true,signal:events.signal});
  function cleanup() {
    observer.disconnect();
    events.abort();
  }
  menu.addEventListener('beforetoggle',cleanup,{once:true});
  place();
}

function scan(node) {
  if(node.nodeType!==1 || node.closest('.icon-grid')) return;
  if(node.matches('button,option')) return;
  const fields='select,input[list="saved-lengths"]';
  for(const field of node.matches(fields)?[node]:node.querySelectorAll(fields)) {
    if(field.matches('select')) enhance(field);
    else lengths(field);
  }
}
scan(document.body);
new MutationObserver(records=>{
  for(const r of records) for(const node of r.addedNodes) scan(node);
}).observe(document.body,{childList:true,subtree:true});
