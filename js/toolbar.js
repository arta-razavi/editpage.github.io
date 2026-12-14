import {dropdown} from './dropdowns.js?v=menus1';
import {iconPicker} from './icons.js?v=menus1';
import {swatches} from './textColours.js';
import {marginMenu} from './margins.js?v=menus1';
import {bulleted} from './bullets.js?v=ink1';
import {defaultOutline, choices, presets, styledOptions} from './theme.js?v=rail1';
import {container, editable, parentId, structural} from './layout.js?v=icononly1';
import {names, isBold} from './components.js?v=icononly1';
import {isHtml, pageLink} from './pages.js?v=insert1';

const captions={font:'Font',size:'Size',color:'Text colour',bg:'Background',stroke:'Outline',radius:'Corners'};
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

function checkControl(bar,name,title,checked,change) {
  const label=group(bar,title);
  label.classList.add('palette','check-control');
  const box=document.createElement('input');
  box.type='checkbox';
  box.name=name;
  box.setAttribute('aria-label',title);
  box.checked=checked;
  box.onchange=()=>change(box.checked);
  label.append(box);
  label.firstChild.onclick=()=>box.click();
}
function staticControl(bar,checked,change) {
  checkControl(bar,'static','Static',checked,change);
}
// The toolbar and Page Style use the same ordered list of named presets.
export function toolbar(bar,{el,addPreset,options,theme,page,tree,index=0,change,editBody,editList,toggleBullets,setMargins,colourSelection,changeColour,insertIcon,collapse,switchVersion}) {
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
    const holder=group(bar,title);
    const field=input(holder,name,title,'number',fields[name]);
    field.setAttribute('list','saved-lengths');
    action(holder,'Add '+title.toLowerCase()+' preset','+',()=>{
      addPreset('dimensions',field.valueAsNumber||120,item=>{
        fields[name]=item.value;
        save();
      });
    });
    field.min=1; field.max=8192; field.required=true;
    field.oninput=()=>{if(field.validity.valid){fields[name]=field.value;save();}};
    field.onblur=()=>{field.value=fields[name];};
  }
  function presetMenu(key) {
    const list=presets(theme,key);
    const groupName={font:'fonts',size:'sizes',radius:'radii'}[key];
    const field=menu(key,captions[key],[...list.map(p=>pair(p.id,p.name)),pair('+','+ Add '+key)],ids[key],id=>{
      if(id==='+') {
        field.value=ids[key];
        addPreset(groupName,fields[key],item=>{
          ids[key]=item.id;
          save();
        });
      } else {
        ids[key]=id;
        save();
      }
    });
  }
  function colour(key,holder=group(bar,type==='divider'?'Colour':captions[key]),ink=null) {
    const list=presets(theme,key);
    const title=type==='divider'?'Colour':captions[key], stroke=key==='stroke';
    holder.classList.add('palette');
    const trigger=document.createElement('button');
    trigger.type='button'; trigger.name=key;
    trigger.className='chip';
    trigger.setAttribute('aria-label',title);
    trigger.title=title;
    let range;
    if(ink) {
      trigger.dataset.ink=ink.value;
      trigger.title=title+' '+ink.value+' — change selected text or all matching text';
      trigger.setAttribute('aria-label',title+' '+ink.value);
      trigger.onpointerdown=()=>{range=colourSelection();};
      trigger.onmousedown=e=>e.preventDefault();
      trigger.onkeydown=()=>{range=colourSelection();};
    }
    const popup=dropdown(trigger,'colour-menu');
    popup.setAttribute('role','group');popup.setAttribute('aria-label',title+' choices');
    holder.append(trigger,popup);
    const fill=key==='bg' && type==='text';
    let enabled=fill ? !!fields.filled : !stroke || fields.outlined!==false;
    function paint() {
      const picked=ink||list.find(p=>p.id===ids[key]);
      trigger.style.backgroundColor=picked?.value || fields[key] || '#d5d9e2';
      trigger.classList.toggle('no-colour',!enabled);
      const transparent=popup.querySelector('[aria-label="Transparent"]');
      if(transparent) transparent.hidden=!enabled;
      for(const mode of popup.querySelectorAll('[data-outline-mode]')) {
        mode.hidden=mode.dataset.outlineMode===(fields.outline||'default');
      }
      for(const chip of popup.querySelectorAll('[data-colour]')) {
        chip.hidden=enabled && chip.dataset.colour===(ink?.id||ids[key]);
      }
    }
    if(ink) popup.onbeforetoggle=e=>{
      if(e.newState==='open') range=colourSelection()??range;
    };
    function choose(id,value) {
      if(ink) {
        if(popup.matches(':popover-open')) popup.hidePopover();
        changeColour(range,ink.value,{id,value});
        return;
      }
      ids[key]=id;
      fields[key]=value;
      if(fill){fields.filled=true;enabled=true;}
      if(stroke){fields.outline='show';enabled=true;}
      paint();save();
    }
    const grid=document.createElement('div');
    grid.className='swatch-grid';
    popup.append(grid);
    list.forEach(p=>{
      const chip=document.createElement('button');
      chip.type='button'; chip.className='chip';
      chip.style.backgroundColor=p.value;
      chip.dataset.colour=p.id;
      chip.title=p.name;
      chip.setAttribute('aria-label',chip.title);
      chip.onclick=()=>{if(!ink) popup.hidePopover();choose(p.id,p.value);};
      grid.append(chip);
    });
    if(ink) {
      const label=document.createElement('label');
      label.className='check';
      const custom=document.createElement('input');
      custom.type='color';
      custom.value=ink.value;
      custom.style.cssText='width:26px;height:24px;border:none;padding:0;cursor:pointer';
      custom.onchange=()=>choose(list.find(p=>p.value===custom.value)?.id,custom.value);
      label.append(custom,'Custom');
      popup.append(label);
    }
    action(popup,'Add colour','+ Add colour',()=>{
      popup.hidePopover();
      addPreset('colors',ink?.value||fields[key],item=>choose(item.id,item.value));
    });
    if(fill) action(popup,'Transparent','Transparent',()=>{
      fields.filled=false;enabled=false;paint();save();popup.hidePopover();
    });
    if(stroke) {
      const modes=[['hide','No outline'],['default','Default']];
      for(const [mode,label] of modes) {
        const button=document.createElement('button');
        button.type='button';button.textContent=label;
        button.dataset.outlineMode=mode;
        button.onclick=()=>{
          fields.outline=mode;
          enabled=mode!=='hide' && defaultOutline(type,theme);
          if(mode==='default'){ids.stroke=list[0].id;fields.stroke=list[0].value;}
          paint();save();popup.hidePopover();
        };
        popup.append(button);
      }
    }
    paint();
  }
  if(structural(type)) staticControl(bar,fields.static!==false,value=>{
    fields.static=value;
    save();
  });
  if(type==='sidebar') {
    checkControl(bar,'collapsible','Collapsible',!!fields.collapsible,collapse);
    checkControl(bar,'resizable','Resizable',!!fields.resizable,value=>{fields.resizable=value;save();});
    const side=el.dataset.editpageRegion || options.side || 'left';
    const sideMenu=menu('side','Side',[pair('left','Left'),pair('right','Right')],side,value=>{
      fields.side=value;save();
    });
    for(const opt of sideMenu.options) {
      const other=doc.querySelector('[data-editpage-region="'+opt.value+'"]');
      opt.disabled=!!other && other!==el;
    }
  } else if(!structural(type) && !el.hasAttribute('data-ep-for')) {
    const targets=[pair('','Main page')];
    for(const node of doc.querySelectorAll('[data-editpage-id]')) {
      if(!editable(node) || !container(node) || el.contains(node)) continue;
      const {editpageRegion:side,editpageType:kind,editpageId:id}=node.dataset;
      const label=kind==='sidebar' ? (side==='right'?'Right sidebar':'Left sidebar') : names[kind];
      targets.push(pair(id,label));
    }
    if(targets.length>1) menu('target','Region',targets,target,value=>{target=value;save();});
  }
  if(!structural(type)) marginMenu(group(bar,'Margins'),fields.margins,theme,setMargins,addPreset);
  if(el.parentElement.matches('[data-editpage-type=sidebar][data-ep-collapsible]')) {
    checkControl(bar,'collapsed','Collapsed',el.hasAttribute('data-ep-for'),switchVersion);
  }
  if(type==='divider') {
    const vertical=fields.orientation==='vertical';
    menu('orientation','Orientation',[pair('horizontal','Horizontal'),pair('vertical','Vertical')],
      vertical?'vertical':'horizontal',value=>{
        fields.orientation=value;
        [fields.width,fields.height]=[fields.height,fields.width];
        save();
      });
    dimension('width',vertical?'Thickness':'Length');
    dimension('height',vertical?'Length':'Thickness');
    colour('color');
  }
  if(ids.font) {
    iconPicker(group(bar,'Icon'),'Insert icon',colourSelection,insertIcon);
    presetMenu('font');presetMenu('size');
    const bold=action(group(bar,'Bold'),'Bold','B',()=>{
      fields.bold=!isBold(type,fields);
      bold.setAttribute('aria-pressed',String(fields.bold));
      save();
    });
    bold.name='bold';bold.title='Bold (Ctrl+B)';
    bold.setAttribute('aria-pressed',String(isBold(type,fields)));
    bold.onmousedown=e=>e.preventDefault();
  }
  if(type==='text') {
    const align=group(bar,'Align');
    for(const value of ['left','center','right']) {
      const button=action(align,'Align '+(value==='center'?'centre':value),'',()=>{
        fields.textAlign=value;
        for(const other of align.querySelectorAll('button')) other.setAttribute('aria-pressed',String(other===button));
        save();
      });
      button.onmousedown=e=>e.preventDefault();
      button.setAttribute('aria-pressed',String((fields.textAlign||'center')===value));
      const x={left:1,center:4,right:7}[value];
      button.innerHTML=`<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" style="display:block">
        <path stroke="currentColor" stroke-width="1.6" d="M1 2h14 M${x} 6h8 M1 10h14 M${x} 14h8"/></svg>`;
    }
    const list=action(group(bar,'List'),'Bulleted list','',toggleBullets);
    list.innerHTML='<svg width="16" height="16" aria-hidden="true" style="display:block"><path stroke="currentColor" stroke-width="2" d="M1 3h2 M1 8h2 M1 13h2 M5 3h10 M5 8h10 M5 13h10"/></svg>';
    list.name='bullets';
    list.title='Bulleted list (Ctrl+Shift+8)';
    list.onmousedown=e=>e.preventDefault();
    list.setAttribute('aria-pressed',String(bulleted(fields.label||'')));
  }
  if(type==='button') {
    const hover=action(group(bar,'Hover'),'Darken on hover','Darken',()=>{
      fields.darken=!fields.darken;
      hover.setAttribute('aria-pressed',String(fields.darken));
      save();
    });
    hover.setAttribute('aria-pressed',String(!!fields.darken));
  }
  if(type==='text') {
    const holder=group(bar,captions.color);
    const colours=swatches(fields);
    holder.style.gridTemplateColumns='repeat('+colours.length+',minmax(23px,1fr))';
    for(const ink of colours) colour('color',holder,ink);
  } else if(ids.color && type!=='divider') colour('color');
  for(const key of ['bg','stroke']) if(ids[key]) colour(key);
  if(ids.radius) presetMenu('radius');
  if(type==='window' || type==='image') {
    dimension('width','Width');dimension('height','Height');
  }
  if(!structural(type) && !['image','window','divider'].includes(type) && (fields.width||fields.height)) {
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
  if(type==='toggle') action(group(bar,'Contents'),'Edit description','Description',editBody);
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

// These controls change the presentation on phones only. Content and links
// stay on the single underlying element in both views.
export function mobileToolbar(bar,{el,addPreset,values,theme,index,count,change,reorder,reset,setStatic}) {
  bar.replaceChildren();
  bar.onkeydown=null;
  const tag=document.createElement('span');
  tag.className='phone-tag';
  tag.textContent='Mobile';
  bar.append(tag);
  function action(holder,title,text,run) {
    const b=document.createElement('button');
    b.type='button';b.textContent=text;b.title=title;
    b.setAttribute('aria-label',title);
    b.onclick=run;
    holder.append(b);
    return b;
  }
  const type=el.dataset.editpageType;
  if(structural(type)) staticControl(bar,!el.hasAttribute('data-ep-scrolls'),setStatic);
  if(!structural(type)) {
    const align=select(group(bar,'Align'),'mobileAlign','Mobile alignment',
      [['left','Left'],['center','Centre'],['right','Right'],['fill','Full width']],values.align || 'left');
    align.onchange=()=>change({align:align.value});
    if(count>1) {
      const holder=group(bar,'Order');
      action(holder,'Move up','↑',()=>reorder(index-1)).disabled=index===0;
      action(holder,'Move down','↓',()=>reorder(index+1)).disabled=index===count-1;
    }
  }
  if(!['sidebar','divider','image','window'].includes(type)) {
    const size=select(group(bar,'Text size'),'mobileSize','Mobile text size',
      [['','Auto'],...theme.sizes.map(s=>pair(s.id,s.name)),pair('+','+ Add size')],values.size || '');
    size.onchange=()=>{
      if(size.value==='+') {
        size.value=values.size||'';
        addPreset('sizes',values.sizePx||theme.sizes[0].value,item=>change({size:item.id,sizePx:item.value}));
      } else change({size:size.value||undefined,sizePx:theme.sizes.find(p=>p.id===size.value)?.value});
    };
  }
  const button=action(bar,'Reset mobile layout for this element','Reset mobile',reset);
  button.className='split-pair';
  button.disabled=!Object.keys(values).length;
}
