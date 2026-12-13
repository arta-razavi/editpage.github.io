import {defaultOutline, choices, families, groups, roles, roleCount, styledOptions} from './theme.js?v=history1';
import {container, editable, parentId, structural} from './layout.js?v=history1';
import {names, isBold} from './components.js?v=history1';
import {isHtml, pageLink} from './pages.js?v=history1';

const captions={font:'Font',size:'Size',color:'Text colour',bg:'Background',stroke:'Outline'};
const pair=(value,label)=>[value,label];
function group(bar, title) {
  const holder=document.createElement('div');
  holder.className='control';
  const label=document.createElement('span');
  label.textContent=title;
  holder.append(label);
  bar.append(holder);
  return holder;
}
function select(holder,name,title,values,current) {
  const el=document.createElement('select');
  el.name=name;
  el.setAttribute('aria-label',title);
  for(const [value,caption] of values) el.add(new Option(caption,value));
  el.value=current;
  holder.append(el);
  return el;
}
function input(holder,name,title,type,value) {
  const el=document.createElement('input');
  el.type=type;
  el.name=name;
  el.value=value ?? '';
  el.setAttribute('aria-label',title);
  holder.append(el);
  return el;
}

// Build controls only for the selected element. Changing a preset leaves its
// value in Page Style. Custom uses a literal value on this element alone.
export function toolbar(bar,{el,options,theme,page,tree,index=0,change,editBody,editList}) {
  const type=el.dataset.editpageType;
  const doc=el.ownerDocument;
  const ids=choices(theme,type,options);
  const fields=styledOptions(theme,type,options,ids);
  let target=parentId(el);
  bar.replaceChildren();
  bar.onkeydown=e=>{
    if(e.key==='Enter' && e.target.matches('input')) e.target.blur();
  };

  function save() {
    const result=styledOptions(theme,type,fields,ids);
    if(result.radiusMode) result.radius=theme[result.radiusMode];
    change(result,target);
  }
  function menu(name,label,options,value,onChange) {
    const holder=group(bar,label);
    const field=select(holder,name,label,options,value);
    field.onchange=()=>onChange(field.value);
    return field;
  }
  function action(holder,title,caption,run) {
    const button=document.createElement('button');
    button.type='button';button.title=title;
    button.setAttribute('aria-label',title);button.textContent=caption;
    button.onclick=run;
    holder.append(button);
    return button;
  }
  function dimension(name,title) {
    const field=input(group(bar,title),name,title,'number',fields[name]);
    field.min=1; field.max=8192; field.required=true;
    field.oninput=()=>{if(field.validity.valid){fields[name]=field.value;save();}};
    field.onblur=()=>{field.value=fields[name];};
  }
  function typography(key) {
    const list=theme[groups[key]], count=roleCount(groups[key]);
    const main=list.slice(0,count);
    const holder=group(bar,captions[key]);
    const mode=select(holder,key,captions[key],[...main.map((p,i)=>pair(p.id,roles[i])),pair('custom','Custom')],
      main.some(p=>p.id===ids[key]) ? ids[key] : 'custom');
    const value=key==='font'?
      select(holder,'customFont','Custom font',families.map(f=>pair(f,f.split(',')[0])),fields.font):
      input(holder,'customSize','Custom size','number',fields.size);
    if(key==='font') {
      for(const option of value.options) option.style.fontFamily=option.value;
    } else {
      value.min=1;value.max=256;value.required=true;
    }
    // Extra named or imported presets remain accessible under Custom.
    const extra=list.slice(count);
    const saved=extra.length && select(holder,key+'Preset','Saved '+captions[key].toLowerCase(),
      [pair('custom','Custom value'),...extra.map(p=>pair(p.id,p.name))],ids[key]);
    function sync() {
      value.hidden=mode.value!=='custom';
      if(saved) {
        saved.hidden=value.hidden;
        saved.value=ids[key];
      }
      if(key==='font') value.style.fontFamily=value.value;
    }
    if(saved) saved.onchange=()=>{
      ids[key]=saved.value;
      const item=extra.find(p=>p.id===saved.value);
      if(item) value.value=item.value;
      fields[key]=value.value;
      sync();save();
    };
    mode.onchange=()=>{
      ids[key]=mode.value;
      if(mode.value!=='custom') value.value=list.find(p=>p.id===mode.value).value;
      fields[key]=value.value;
      sync();save();
      if(!value.hidden) value.scrollIntoView({block:'nearest',inline:'nearest'});
    };
    value.oninput=()=>{
      if(!value.validity.valid) return;
      ids[key]='custom';fields[key]=value.value;
      sync(); save();
    };
    value.onblur=()=>{if(!value.validity.valid) value.value=fields[key];};
    sync();
  }
  function colour(key) {
    const title=captions[key], stroke=key==='stroke';
    const holder=group(bar,title);
    holder.classList.add('palette');
    const trigger=document.createElement('button');
    trigger.type='button'; trigger.name=key;
    trigger.className='chip';
    trigger.setAttribute('aria-label',title);
    trigger.title=title;
    const popup=document.createElement('div');
    popup.className='palette-menu'; popup.popover='auto';
    popup.setAttribute('role','group');popup.setAttribute('aria-label',title+' choices');
    trigger.popoverTargetElement=popup;
    holder.append(trigger,popup);
    const fill=key==='bg' && type==='text';
    let enabled=fill ? !!fields.filled : !stroke || fields.outlined!==false;
    function paint() {
      const picked=theme.colors.find(p=>p.id===ids[key]);
      trigger.style.backgroundColor=picked?.value || fields[key] || '#d5d9e2';
      trigger.classList.toggle('no-colour',!enabled);
      for(const chip of popup.querySelectorAll('[data-colour]')) {
        chip.setAttribute('aria-pressed',String(chip.dataset.colour===ids[key] && enabled));
      }
    }
    popup.addEventListener('beforetoggle',event=>{
      if(event.newState!=='open') return;
      const pos=trigger.getBoundingClientRect();
      popup.style.left=Math.max(8,Math.min(pos.left-8,innerWidth-156))+'px';
      popup.style.top=bar.getBoundingClientRect().bottom+4+'px';
    });
    function choose(id,value) {
      ids[key]=id;
      fields[key]=value;
      if(fill){fields.filled=true;enabled=true;}
      if(stroke){fields.outline='show';enabled=true;}
      paint();save();
    }
    const grid=document.createElement('div');
    grid.className='swatch-grid';
    popup.append(grid);
    theme.colors.forEach((p,i)=>{
      const chip=document.createElement('button');
      chip.type='button'; chip.className='chip';
      chip.style.backgroundColor=p.value;
      chip.dataset.colour=p.id;
      chip.title=roles[i] || p.name;
      chip.setAttribute('aria-label',chip.title);
      chip.onclick=()=>{choose(p.id,p.value);popup.hidePopover();};
      grid.append(chip);
    });
    const custom=input(grid,key+'Custom','Custom '+title.toLowerCase(),'color',fields[key] || '#d5d9e2');
    custom.title='Custom';
    custom.oninput=()=>choose('custom',custom.value);
    if(fill) action(popup,'Transparent','Transparent',()=>{
      fields.filled=false;enabled=false;paint();save();popup.hidePopover();
    });
    if(stroke) {
      const modes=[['hide','No outline'],['default','Page default']];
      for(const [mode,label] of modes) {
        const button=document.createElement('button');
        button.type='button';button.textContent=label;
        button.onclick=()=>{
          fields.outline=mode;
          enabled=mode!=='hide' && defaultOutline(type,theme);
          if(mode==='default'){ids.stroke='custom';fields.stroke='#d5d9e2';}
          paint();save();popup.hidePopover();
        };
        popup.append(button);
      }
    }
    paint();
  }
  if(type==='sidebar') {
    const side=el.dataset.editpageRegion || options.side || 'left';
    const sideMenu=menu('side','Side',[pair('left','Left'),pair('right','Right')],side,value=>{
      fields.side=value;save();
    });
    for(const opt of sideMenu.options) {
      const other=doc.querySelector('[data-editpage-region="'+opt.value+'"]');
      opt.disabled=!!other && other!==el;
    }
  } else if(!structural(type)) {
    const targets=[pair('','Main page')];
    for(const node of doc.querySelectorAll('[data-editpage-id]')) {
      if(!editable(node) || !container(node) || el.contains(node)) continue;
      const {editpageRegion:side,editpageType:kind,editpageId:id}=node.dataset;
      const label=kind==='sidebar' ? (side==='right'?'Right sidebar':'Left sidebar') : names[kind];
      targets.push(pair(id,label));
    }
    if(targets.length>1) menu('target','Region',targets,target,value=>{target=value;save();});
  }
  if(ids.font) {
    typography('font');typography('size');
    const bold=action(group(bar,'Bold'),'Bold','B',()=>{
      fields.bold=!isBold(type,fields);
      bold.setAttribute('aria-pressed',String(fields.bold));
      save();
    });
    bold.name='bold';bold.title='Bold (Ctrl+B)';
    bold.setAttribute('aria-pressed',String(isBold(type,fields)));
    bold.onmousedown=e=>e.preventDefault();
  }
  for(const key of ['color','bg','stroke']) if(ids[key]) colour(key);
  if(ids.stroke && !structural(type)) {
    menu('radiusMode','Corners',[pair('primary','Primary'),pair('secondary','Secondary')],fields.radiusMode||'primary',
      value=>{fields.radiusMode=value;save();});
  }
  if(type==='window' || type==='image') {
    dimension('width','Width');dimension('height','Height');
  }
  if(!structural(type) && type!=='image' && type!=='window' && (fields.width||fields.height)) {
    action(group(bar,'Dimensions'),'Fit to contents','Fit to contents',()=>{
      delete fields.width;delete fields.height;
      save();
    });
  }
  if(type==='image') {
    for(const [key,label] of [['src','Image URL'],['label','Alt text']]) {
      const field=input(group(bar,label),key,label,'text',fields[key]);
      field.onchange=()=>{fields[key]=field.value.trim();save();};
    }
  }
  if(['sidebar','toggle'].includes(type)) action(group(bar,'Contents'),'Edit description','Description',editBody);
  if(type==='toolbar') {
    const controls=group(bar,'Items');
    action(controls,'Add item','+',()=>editList(1));
    action(controls,'Remove item','−',()=>editList(-1)).disabled=el.children.length<=1;
  }
  if(['button','text','toolbar'].includes(type)) {
    const multi=type==='toolbar';
    const href=multi?(fields.href||'').split('|')[index]?.trim() || '':fields.href || '';
    const links=tree.filter(n=>isHtml(n.path)).map(n=>pair(pageLink(page,n.path),n.path));
    const holder=group(bar,'Link to');
    const dest=select(holder,'link','Link to',[pair('','No link'),...links,pair('custom','Custom URL')],
      !href || links.some(([path])=>path===href) ? href : 'custom');
    const url=input(holder,'href','Destination','text',dest.value==='custom'?href:'');
    url.placeholder='URL or #section';
    url.hidden=dest.value!=='custom';
    function linkTo(path) {
      dest.options[0].textContent='No link';
      if(multi) {
        const parts=(fields.href || '').split('|');
        parts[index]=path;fields.href=parts.join('|');
      } else {
        fields.href=path;
        if(type==='text') fields.buttonMode=!!path;
      }
      save();
    }
    dest.onchange=()=>{
      url.hidden=dest.value!=='custom';
      if(url.hidden) linkTo(dest.value);
      else {
        url.focus();
        if(url.value) linkTo(url.value.trim().replaceAll('|','%7C'));
      }
    };
    url.onchange=()=>linkTo(url.value.trim().replaceAll('|','%7C'));
    if(type==='text' && fields.buttonMode && !href) dest.options[0].textContent='Choose page…';
  }
}
