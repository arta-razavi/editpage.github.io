// Keep the original select as the source of values and change events.
function enhance(select) {
  if(select.hasAttribute('data-enhanced') || select.multiple) return;
  select.dataset.enhanced='';
  const trigger=document.createElement('button');
  trigger.type='button';
  trigger.className='menu-trigger choice-trigger';
  const caption=select.getAttribute('aria-label') || select.labels?.[0]?.firstChild?.textContent?.trim() || 'Choose';
  const popup=document.createElement('div');
  popup.className='palette-menu choice-menu';
  popup.popover='auto';
  popup.setAttribute('role','listbox');
  popup.setAttribute('aria-label',caption);
  trigger.popoverTargetElement=popup;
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
  popup.ontoggle=e=>trigger.setAttribute('aria-expanded',String(e.newState==='open'));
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
  const popup=document.createElement('div');
  popup.className='palette-menu choice-menu';
  popup.popover='auto';
  input.after(popup);
  menuKeys(popup);
  function show() {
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
    if(popup.childElementCount) popup.showPopover();
  }
  input.addEventListener('click',show);
  input.addEventListener('input',()=>popup.hidePopover());
  input.addEventListener('keydown',e=>{
    if(e.altKey && e.key==='ArrowDown') {
      e.preventDefault();
      show();
      popup.firstElementChild?.focus();
    }
  });
}

// Popovers escape the toolbar's scrolling container. Anchor each one to
// its own trigger, even when the menu is wider or close to a screen edge.
document.addEventListener('beforetoggle',event=>{
  const menu=event.target;
  if(event.newState!=='open' || !menu.matches('.palette-menu')) return;
  const trigger=menu.previousElementSibling;
  if(!trigger) return;
  const place=()=>{
    if(!menu.matches(':popover-open')) return;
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
  menu.addEventListener('beforetoggle',()=>observer.disconnect(),{once:true});
  requestAnimationFrame(place);
},true);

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
