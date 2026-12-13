// Page Style owns shared values. Elements remember preset IDs so renaming a
// preset or removing its neighbour never changes which one they use.
export const families = [
  'system-ui, sans-serif','Arial, sans-serif','Georgia, serif','monospace',
  'Verdana, sans-serif','Tahoma, sans-serif','Trebuchet MS, sans-serif',
  'Times New Roman, serif','Courier New, monospace'
];
const preset = (id,name,value) => ({id,name,value});
const initial = {
  fonts:[preset('page','Page',families[0]),preset('secondary','Alternate',families[2])],
  sizes:[preset('body','Body',15),preset('small','Small',13),preset('heading','Heading',24)],
  colors:[preset('text','Text','#202433'),preset('surface','Surface','#ffffff'),preset('accent','Accent','#345ba8')],
  background:'#ffffff',outlines:true,primary:6,secondary:3,margin:24,gap:12
};
const hex = /^#[0-9a-f]{6}$/i;
const valid = {
  fonts:value=>families.includes(value),
  sizes:value=>Number.isInteger(value) && value>0 && value<=256,
  colors:value=>typeof value==='string' && hex.test(value)
};
const lengths=['primary','secondary','margin','gap'];
export const groups={font:'fonts',size:'sizes',color:'colors',bg:'colors',stroke:'colors'};
export const roles=['Primary','Secondary','Tertiary'];
export const roleCount=group=>group==='fonts'?2:3;
const outlinedTypes=['button','toggle','toolbar','window','image','header','sidebar'];
export const defaultOutline=(type,theme)=>theme.outlines || !['button','toggle','toolbar'].includes(type);
const themeTag=/<style data-editpage-theme="([^"]*)">([^<]*)<\/style>/;

function clean(value={}) {
  const theme={background:hex.test(value.background)?value.background:initial.background,
    outlines:value.outlines!==false};
  for(const key of lengths) {
    const n=value[key];
    theme[key]=Number.isInteger(n) && n>=0 && n<=999 ? n : initial[key];
  }
  for(const group of Object.keys(valid)) {
    const list=[];
    let saved=value[group];
    // Early drafts stored a single font and an array of raw colour strings.
    if(group==='fonts' && !saved && value.font) saved=[value.font];
    if(Array.isArray(saved)) saved.forEach((entry,i)=>{
      const fallback=initial[group][i];
      const raw=typeof entry==='string' ? entry : entry?.value;
      if(!valid[group](raw)) return;
      const id=typeof entry?.id==='string' && /^[a-z0-9-]+$/i.test(entry.id)
        ? entry.id : fallback?.id || group+i;
      if(list.some(item=>item.id===id)) return;
      const name=String(entry?.name||'').trim().slice(0,32) || fallback?.name || 'Preset '+(i+1);
      list.push(preset(id,name,raw));
    });
    for(const item of initial[group]) {
      if(list.length >= roleCount(group)) break;
      if (!list.some(p=>p.id===item.id)) list.push({...item});
    }
    theme[group]=list;
  }
  return theme;
}

function fields(type) {
  const keys=type==='image' || type==='window' ? [] : ['font','size','color'];
  keys.push('bg');
  if(outlinedTypes.includes(type)) keys.push('stroke');
  return keys;
}

function importLegacyPresets(theme,source) {
  if(!source.includes('data-editpage-options')) return;
  const template=document.createElement('template');
  template.innerHTML=source;
  for(const el of template.content.querySelectorAll('[data-editpage-id][data-editpage-options]')) {
    let o;
    try {o=JSON.parse(el.dataset.editpageOptions);} catch {continue;}
    if(!o || o.presets) continue;
    for(const key of fields(el.dataset.editpageType)) {
      if(key==='font' && o.pageFont) continue;
      const group=groups[key], list=theme[group];
      const value=key==='size'? Number(o[key]) : o[key];
      if(!valid[group](value) || list.some(item=>item.value===value)) continue;
      list.push(preset(crypto.randomUUID(),'Imported '+(list.length+1),value));
    }
  }
}

export function readTheme(source,fallback) {
  let theme;
  try {
    const saved=source.match(themeTag);
    theme=clean(saved ? JSON.parse(decodeURIComponent(saved[1])) :
      {...JSON.parse(fallback||'{}'),margin:initial.margin,gap:initial.gap});
  } catch {theme=clean();}
  importLegacyPresets(theme,source);
  return theme;
}
export function themeCSS(t) {
  return `:root{--ep-primary:${t.primary}px;--ep-secondary:${t.secondary}px;--ep-margin:${t.margin}px;--ep-gap:${t.gap}px;--ep-font:${t.fonts[0].value}}`+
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

function defaultPreset(theme,type,key) {
  const list=theme[groups[key]];
  if(key==='bg') return list.find(item=>item.id==='surface') || list[1] || list[0];
  if(key==='size' && type==='header') return list.find(item=>item.id==='heading') || list[0];
  return list[0];
}
export function choices(theme,type,options) {
  const ids={};
  for(const key of fields(type)) {
    const list=theme[groups[key]];
    const chosen=options.presets?.[key];
    if(chosen==='custom' || (key==='stroke' && !chosen)) {ids[key]='custom';continue;}
    const match=chosen ? list.find(item=>item.id===chosen) :
      key==='font' && options.pageFont ? list[0] : list.find(item=>String(item.value)===String(options[key]));
    ids[key]=(match || defaultPreset(theme,type,key)).id;
  }
  return ids;
}
export function styledOptions(theme,type,options,ids) {
  const result={...options,presets:{}};
  for(const key of fields(type)) {
    const group=groups[key];
    const custom=key==='size'?Number(options.size):options[key] ?? (key==='stroke'?'#d5d9e2':null);
    if(ids[key]==='custom' && valid[group](custom)) {
      result.presets[key]='custom';
      result[key]=custom;
      continue;
    }
    const item=theme[group].find(p=>p.id===ids[key]) || defaultPreset(theme,type,key);
    result.presets[key]=item.id;
    result[key]=item.value;
  }
  result.pageFont=result.presets.font===theme.fonts[0].id;
  if(outlinedTypes.includes(type)) {
    result.outlined=options.outline==='show' || (options.outline!=='hide' && defaultOutline(type,theme));
  }
  return result;
}
export function themeControls(form, save) {
  const f=form.elements;
  const lists={
    fonts:form.querySelector('#fonts'), sizes:form.querySelector('#sizes'), colors:form.querySelector('#swatches')
  };
  const labels={fonts:'Font',sizes:'Size',colors:'Colour'};
  function append(group,item) {
    const list=lists[group], label=labels[group];
    const row=document.createElement('div');
    row.className='preset';
    row.dataset.id=item.id;
    const name=document.createElement('input');
    name.type='text'; name.maxLength=32; name.required=true; name.pattern='.*\\S.*';
    name.setAttribute('aria-label',label+' preset name');
    name.value=item.name;
    const input=document.createElement(group==='fonts'?'select':'input');
    input.setAttribute('aria-label',label+' preset value');
    if(group==='fonts') {
      for(const family of families) input.add(new Option(family.split(',')[0],family));
    } else if(group==='sizes') {
      input.type='number'; input.min=1; input.max=256; input.required=true;
    } else input.type='color';
    input.value=item.value;
    const remove=document.createElement('button');
    remove.type='button'; remove.textContent='×';
    remove.setAttribute('aria-label','Remove '+label.toLowerCase()+' preset');
    remove.title='Remove preset and use the default for affected elements';
    remove.onclick=()=>{row.remove();commit();};
    const index=list.childElementCount, builtIn=index<roleCount(group);
    if(builtIn) {
      name.value=roles[index]; name.readOnly=true;
      input.setAttribute('aria-label',roles[index]+' '+label.toLowerCase());
    }
    row.append(name,input,remove);
    remove.hidden=builtIn;
    list.append(row);
    return name;
  }
  for(const [group,id] of Object.entries({fonts:'font',sizes:'size',colors:'colour'})) {
    form.querySelector('#add-'+id).onclick=()=>{
      const value=group==='fonts'?families[1]:group==='sizes'?18:'#808080';
      const name=append(group,preset(crypto.randomUUID(),labels[group]+' '+(lists[group].childElementCount+1),value));
      name.focus();name.select();commit();
    };
  }
  function commit(){
    if(!form.checkValidity()) return;
    const values={background:f.background.value,outlines:f.outlines.checked};
    for(const key of lengths) values[key]=f[key].valueAsNumber;
    for(const [group,list] of Object.entries(lists)) {
      values[group]=[...list.children].map(row=>{
        const [name,input]=row.children;
        return preset(row.dataset.id,name.value,group==='sizes'?input.valueAsNumber:input.value);
      });
    }
    save(clean(values));
  }
  form.onsubmit=e=>e.preventDefault();
  form.addEventListener('input',commit);
  return values=>{
    for(const key of [...lengths,'background']) f[key].value=values[key];
    f.outlines.checked=values.outlines;
    for(const [group,list] of Object.entries(lists)) {
      list.replaceChildren();
      for(const item of values[group]) append(group,item);
    }
  };
}
