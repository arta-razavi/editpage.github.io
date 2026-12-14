import {refreshColours} from './textColours.js';
// Page Style owns shared values. Elements remember preset IDs so renaming a
// preset or removing its neighbour never changes which one they use.
export const families = [
  'system-ui, sans-serif','Arial, sans-serif','Georgia, serif','monospace',
  'Verdana, sans-serif','Tahoma, sans-serif','Trebuchet MS, sans-serif',
  'Times New Roman, serif','Courier New, monospace'
];
const preset = (id,name,value) => ({id,name,value});
const defaults = {
  fonts:preset('page','Default',families[0]),
  sizes:preset('body','Default',15),
  colors:preset('text','Default','#202433'),
  radii:preset('primary','Default',6)
};
const initial={background:'#ffffff',outlineColor:'#d5d9e2',margin:24,gap:12};
const hex = /^#[0-9a-f]{6}$/i;
const valid = {
  fonts:value=>families.includes(value),
  sizes:value=>Number.isInteger(value) && value>0 && value<=256,
  radii:value=>Number.isInteger(value) && value>=0 && value<=999,
  colors:value=>typeof value==='string' && hex.test(value)
};
const lengths=['margin','gap'];
const groups={font:'fonts',size:'sizes',color:'colors',bg:'colors',stroke:'colors',radius:'radii'};
const labels={fonts:'Font',sizes:'Size',colors:'Colour',radii:'Radius'};
const outlinedTypes=['button','toggle','toolbar','window','image','header','sidebar'];
export const defaultOutline=(type,theme)=>theme.outlines || !['button','toggle','toolbar'].includes(type);
const themeTag=/<style data-editpage-theme="([^"]*)">([^<]*)<\/style>/;

// Keep existing choices by ID. Previous releases populated every page with
// extra roles, even when those roles had never been used.
const legacy={
  secondary:['Alternate',families[2]], small:['Small',13], heading:['Heading',24],
  surface:['Surface','#ffffff'], accent:['Accent','#345ba8']
};
function clean(value={},used=new Set()) {
  const theme={outlines:value.outlines!==false};
  for(const key of ['background','outlineColor']) {
    theme[key]=valid.colors(value[key]) ? value[key] : initial[key];
  }
  for(const key of lengths) {
    const n=value[key];
    theme[key]=Number.isInteger(n) && n>=0 && n<=999 ? n : initial[key];
  }
  for(const group of Object.keys(valid)) {
    const base={...defaults[group]};
    const list=theme[group]=[base];
    let saved=value[group];
    if(group==='fonts' && !saved && value.font) saved=[value.font];
    if(group==='radii' && !saved) {
      if(valid.radii(value.primary)) base.value=value.primary;
      if(valid.radii(value.secondary) && (value.secondary!==3 || used.has('radius:secondary'))) {
        list.push(preset('secondary','Small corners',value.secondary));
      }
    }
    if(!Array.isArray(saved)) continue;
    saved.forEach((entry,i)=>{
      const raw=typeof entry==='string' ? entry : entry?.value;
      if(!valid[group](raw)) return;
      if(i===0) {base.value=raw;return;}
      const id=typeof entry?.id==='string' && /^[a-z0-9-]+$/i.test(entry.id)
        ? entry.id : group+i;
      if(list.some(item=>item.id===id)) return;
      let name=String(entry?.name||'').trim().slice(0,32);
      if(!value.radii && Object.hasOwn(legacy,id)) {
        const [caption,original]=legacy[id];
        if(raw===original && !used.has(id)) return;
        name=caption;
      }
      list.push(preset(id,name || labels[group]+' '+i,raw));
    });
  }
  for(const key of ['dimensions','insets']) {
    const list=Array.isArray(value[key])?value[key]:[];
    theme[key]=list.filter(p=>p && typeof p.id==='string' && typeof p.name==='string' &&
      (key==='dimensions'?Number.isInteger(p.value) && p.value>=1 && p.value<=8192:
        ['top','right','bottom','left'].every(k=>Number.isInteger(p.value?.[k]) && p.value[k]>=0 && p.value[k]<=999)));
  }
  return theme;
}

function fields(type) {
  if(type==='divider') return ['color'];
  const keys=['image','window','sidebar'].includes(type) ? [] : ['font','size','color'];
  keys.push('bg');
  if(outlinedTypes.includes(type)) keys.push('stroke');
  if(['button','toggle','toolbar','image','window'].includes(type)) keys.push('radius');
  return keys;
}

// The text, fill and border each have a legible default. Additional swatches
// are shared across all three menus.
export function presets(theme,key) {
  if(key==='bg' || key==='stroke') {
    const name=key==='bg'?'background':'outlineColor';
    return [preset(name,'Default',theme[name]),...theme.colors.slice(1)];
  }
  return theme[groups[key]];
}
function literal(o,key) {
  return key==='size' && o.size!=null ? Number(o.size) : o[key];
}
export function readTheme(source,fallback) {
  const items=[],used=new Set();
  if(source.includes('data-editpage-options')) {
    const template=document.createElement('template');
    template.innerHTML=source;
    for(const el of template.content.querySelectorAll('[data-editpage-id][data-editpage-options]')) {
      let o;
      try {o=JSON.parse(el.dataset.editpageOptions);} catch {continue;}
      if(!o) continue;
      items.push([el.dataset.editpageType,o]);
      for(const [key,id] of Object.entries(o.presets||{})) {
        // The old white surface is already the default background. If it
        // differs, the value check below still preserves the original fill.
        if(key!=='bg' || id!=='surface') used.add(id);
      }
      if(o.radiusMode) used.add('radius:'+o.radiusMode);
    }
  }
  let theme;
  try {
    const saved=source.match(themeTag);
    theme=clean(saved ? JSON.parse(decodeURIComponent(saved[1])) :
      {...JSON.parse(fallback||'{}'),margin:initial.margin,gap:initial.gap},used);
  } catch {theme=clean();}
  // Give one-off values in older drafts a visible, editable preset.
  for(const [type,o] of items) {
    for(const key of fields(type)) {
      const list=presets(theme,key),group=groups[key],value=literal(o,key);
      const id=o.presets?.[key] || (key==='radius' && o.radiusMode);
      if(key==='font' && o.pageFont || list.some(p=>p.id===id)) continue;
      if(!valid[group](value) || list.some(p=>p.value===value)) continue;
      const name=key==='font'?value.split(',')[0]:group==='colors'?value:value+' px';
      theme[group].push(preset(crypto.randomUUID(),name,value));
    }
  }
  return theme;
}
export function themeCSS(t) {
  return `:root{--ep-margin:${t.margin}px;--ep-gap:${t.gap}px;--ep-font:${t.fonts[0].value}}`+
    `body{font-family:var(--ep-font);background-color:${t.background}}`;
}
export function writeTheme(source, values, captureOnly=false) {
  // Keep preset IDs local to each page, even before the user applies a style.
  // Capturing presets must not change the imported document's body styling.
  if(captureOnly && !source.includes('data-editpage-options')) return source;
  const t=clean(values);
  const css=captureOnly ? (source.match(themeTag)?.[2] || '') : themeCSS(t);
  const tag='<style data-editpage-theme="'+encodeURIComponent(JSON.stringify(t))+'">'+css+'</style>';
  if(themeTag.test(source))return source.replace(themeTag,()=>tag);
  const end=source.search(/<\/head\s*>/i);
  return end<0 ? source+tag : source.slice(0,end)+tag+'\n'+source.slice(end);
}

export function choices(theme,type,options) {
  const ids={};
  for(const key of fields(type)) {
    const list=presets(theme,key);
    const chosen=options.presets?.[key] || (key==='radius' && options.radiusMode);
    const match=list.find(p=>p.id===chosen) ||
      list.find(p=>p.value===literal(options,key));
    ids[key]=(match || list[0]).id;
  }
  return ids;
}
export function styledOptions(theme,type,options,ids) {
  const result={...options,presets:{}};
  delete result.radiusMode;
  for(const key of fields(type)) {
    const list=presets(theme,key);
    const item=list.find(p=>p.id===ids[key]) || list[0];
    result.presets[key]=item.id;
    result[key]=item.value;
  }
  if(type==='text') refreshColours(result,theme.colors);
  result.pageFont=result.presets.font===theme.fonts[0].id;
  if(outlinedTypes.includes(type)) {
    result.outlined=options.outline==='show' || (options.outline!=='hide' && defaultOutline(type,theme));
  }
  return result;
}
export function themeControls(form, save, editPreset) {
  const f=form.elements;
  const lists={
    fonts:form.querySelector('#fonts'), sizes:form.querySelector('#sizes'), colors:form.querySelector('#swatches'),
    radii:form.querySelector('#radii')
  };
  function append(group,item) {
    const list=lists[group], label=labels[group];
    const row=document.createElement('div');
    row.className='preset';
    row.dataset.id=item.id;
    const name=document.createElement('input');
    name.type='text'; name.maxLength=32; name.required=true; name.pattern='.*\\S.*';
    name.setAttribute('aria-label',label+' preset name');
    name.value=item.name;
    // Leaving a name blank shouldn't block subsequent changes to other presets.
    let lastName=item.name;
    name.onblur=()=>{
      lastName=name.value.trim() || lastName;
      if(name.value!==lastName) {name.value=lastName;commit();}
    };
    const input=document.createElement(group==='fonts'?'select':'input');
    input.setAttribute('aria-label',label+' preset value');
    if(group==='fonts') {
      for(const family of families) input.add(new Option(family.split(',')[0],family));
    } else if(group==='sizes' || group==='radii') {
      input.type='number'; input.min=group==='sizes'?1:0; input.max=group==='sizes'?256:999; input.required=true;
    } else input.type='color';
    input.value=item.value;
    const remove=document.createElement('button');
    remove.type='button'; remove.textContent='×';
    remove.setAttribute('aria-label','Remove '+label.toLowerCase()+' preset');
    remove.title='Remove preset and use the default for affected elements';
    remove.onclick=()=>{row.remove();commit();};
    const builtIn=!list.childElementCount;
    if(builtIn) {
      name.readOnly=true;
      input.setAttribute('aria-label','Default '+label.toLowerCase());
    }
    row.append(name,input,remove);
    remove.hidden=builtIn;
    list.append(row);
    return name;
  }
  for(const [group,id] of Object.entries({fonts:'font',sizes:'size',colors:'colour',radii:'radius'})) {
    form.querySelector('#add-'+id).onclick=()=>{
      const value=group==='fonts'?families[1]:group==='sizes'?18:group==='radii'?0:'#808080';
      const names=[...lists[group].children].map(row=>row.firstChild.value);
      let i=1;
      while(names.includes(labels[group]+' '+i)) i++;
      const name=append(group,preset(crypto.randomUUID(),labels[group]+' '+i,value));
      name.focus();name.select();commit();
    };
  }
  // Geometry values are copied on use. Editing a saved value should never
  // move or resize elements that have since been placed by hand.
  const geometry={dimensions:[],insets:[]};
  function drawGeometry(group) {
    const list=form.querySelector('#'+group);
    list.replaceChildren();
    for(const item of geometry[group]) {
      const row=document.createElement('div');
      row.className='saved-value';
      const edit=document.createElement('button');
      edit.type='button';
      const size=group==='dimensions'?item.value:['top','right','bottom','left'].map(k=>item.value[k]).join(' / ');
      edit.textContent=item.name;
      edit.title='Edit '+item.name+' ('+size+' px)';
      edit.onclick=()=>editPreset(group,item.value,next=>{
        Object.assign(item,next);drawGeometry(group);commit();
      },item);
      const remove=document.createElement('button');
      remove.type='button';
      remove.textContent='×';
      remove.setAttribute('aria-label','Remove '+item.name);
      remove.onclick=()=>{
        geometry[group]=geometry[group].filter(p=>p!==item);
        drawGeometry(group);commit();
      };
      row.append(edit,remove);
      list.append(row);
    }
    if(group==='dimensions') form.querySelector('#saved-lengths').replaceChildren(
      ...geometry.dimensions.map(p=>new Option(p.name,p.value)));
  }
  for(const [group,id] of [['dimensions','dimension'],['insets','inset']]) {
    form.querySelector('#add-'+id).onclick=()=>editPreset(group,group==='dimensions'?120:
      {top:12,right:12,bottom:12,left:12},item=>{
        geometry[group].push(item);drawGeometry(group);commit();
      });
  }
  function colourChoices(colours) {
    form.querySelector('#saved-colours').replaceChildren(...colours.map(p=>new Option(p.name,p.value)));
  }
  function commit(){
    if(!form.checkValidity()) return;
    const values={background:f.background.value,outlineColor:f.outlineColor.value,outlines:f.outlines.checked};
    for(const key of lengths) values[key]=f[key].valueAsNumber;
    for(const [group,list] of Object.entries(lists)) {
      values[group]=[...list.children].map(row=>{
        const [name,input]=row.children;
        return preset(row.dataset.id,name.value,input.type==='number'?input.valueAsNumber:input.value);
      });
    }
    colourChoices(values.colors);
    save(clean({...values,...geometry}));
  }
  form.onsubmit=e=>e.preventDefault();
  form.addEventListener('input',commit);
  return values=>{
    colourChoices(values.colors);
    for(const group of Object.keys(geometry)) {
      geometry[group]=structuredClone(values[group]||[]);
      drawGeometry(group);
    }
    for(const key of [...lengths,'background','outlineColor']) f[key].value=values[key];
    f.outlines.checked=values.outlines;
    for(const [group,list] of Object.entries(lists)) {
      list.replaceChildren();
      for(const item of values[group]) append(group,item);
    }
  };
}
