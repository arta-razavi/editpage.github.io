export const fonts = ['system-ui, sans-serif','Arial, sans-serif','Georgia, serif','monospace'];
const initial = {font:fonts[0],background:'#ffffff',colors:['#202433','#ffffff','#345ba8'],primary:6,secondary:3,margin:24,gap:12};
const hex = /^#[0-9a-f]{6}$/i;
function clean(value={}) {
  const colors = [...new Set((Array.isArray(value.colors) ? value.colors : []).filter(c=>hex.test(c)))];
  const pixels = (number,fallback) => Number.isInteger(number) && number>=0 && number<=999 ? number : fallback;
  return {font:fonts.includes(value.font)?value.font:initial.font,background:hex.test(value.background)?value.background:initial.background,
    colors:colors.length?colors:[...initial.colors],primary:pixels(value.primary,6),secondary:pixels(value.secondary,3),
    margin:pixels(value.margin,initial.margin),gap:pixels(value.gap,initial.gap)};
}
const themeTag=/<style data-editpage-theme="([^"]*)">[^<]*<\/style>/;
export function readTheme(source, fallback) {
  try {
    const saved=source.match(themeTag);
    if (saved) return clean(JSON.parse(decodeURIComponent(saved[1])));
    // A page with no saved spacing uses the layout's built-in CSS defaults.
    return clean({...JSON.parse(fallback||'{}'),margin:initial.margin,gap:initial.gap});
  } catch {return clean();}
}
export function writeTheme(source, values) {
  const t=clean(values);
  const css=':root{--ep-primary:'+t.primary+'px;--ep-secondary:'+t.secondary+'px;--ep-margin:'+t.margin+'px;--ep-gap:'+t.gap+'px;--ep-font:'+t.font+'}body{font-family:var(--ep-font);background-color:'+t.background+'}';
  const tag='<style data-editpage-theme="'+encodeURIComponent(JSON.stringify(t))+'">'+css+'</style>';
  if(themeTag.test(source))return source.replace(themeTag,()=>tag);
  const end=source.search(/<\/head\s*>/i);
  return end<0 ? source+tag : source.slice(0,end)+tag+'\n'+source.slice(end);
}
export function themeControls(form, save) {
  const f=form.elements;
  const list=form.querySelector('#swatches');
  for(const font of fonts) f.font.add(new Option(font.split(',')[0],font));
  function swatch(value) {
    const wrap=document.createElement('span');
    wrap.className='swatch';
    const input=document.createElement('input');
    input.type='color'; input.value=value; input.setAttribute('aria-label','Element colour');
    const remove=document.createElement('button');
    remove.type='button'; remove.textContent='×'; remove.setAttribute('aria-label','Remove colour');
    remove.onclick=()=>{if(list.childElementCount>1)wrap.remove();};
    wrap.append(input,remove);list.append(wrap);
  }
  form.querySelector('#add-colour').onclick=()=>{swatch('#808080');list.lastElementChild.firstElementChild.focus();};
  form.onsubmit=e=>{
    e.preventDefault();
    save(clean({font:f.font.value,background:f.background.value,primary:f.primary.valueAsNumber,
      secondary:f.secondary.valueAsNumber,margin:f.margin.valueAsNumber,gap:f.gap.valueAsNumber,
      colors:[...list.querySelectorAll('input')].map(input=>input.value)}));
  };
  return values=>{
    for(const name of ['font','background','primary','secondary','margin','gap']) f[name].value=values[name];
    list.replaceChildren();values.colors.forEach(swatch);
  };
}
