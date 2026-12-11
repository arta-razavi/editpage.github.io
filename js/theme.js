export const fonts = ['system-ui, sans-serif','Arial, sans-serif','Georgia, serif','monospace'];
const initial = {font:fonts[0],background:'#ffffff',colors:['#202433','#ffffff','#345ba8'],primary:6,secondary:3};
const hex = /^#[0-9a-f]{6}$/i;
function clean(value={}) {
  const colors = [...new Set((Array.isArray(value.colors) ? value.colors : []).filter(c=>hex.test(c)))];
  const radius = (number,fallback) => Number.isInteger(number) && number>=0 && number<=999 ? number : fallback;
  return {font:fonts.includes(value.font)?value.font:initial.font,background:hex.test(value.background)?value.background:initial.background,
    colors:colors.length?colors:[...initial.colors],primary:radius(value.primary,6),secondary:radius(value.secondary,3)};
}
const themeTag=/<style data-editpage-theme="([^"]*)">[^<]*<\/style>/;
export function readTheme(source, fallback) {
  try {
    const saved=source.match(themeTag);
    return clean(saved ? JSON.parse(decodeURIComponent(saved[1])) : JSON.parse(fallback||'{}'));
  } catch {return clean();}
}
export function writeTheme(source, values) {
  const t=clean(values);
  const css=':root{--ep-primary:'+t.primary+'px;--ep-secondary:'+t.secondary+'px;--ep-font:'+t.font+'}body{font-family:var(--ep-font);background-color:'+t.background+'}';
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
      secondary:f.secondary.valueAsNumber,colors:[...list.querySelectorAll('input')].map(input=>input.value)}));
  };
  return values=>{
    for(const name of ['font','background','primary','secondary']) f[name].value=values[name];
    list.replaceChildren();values.colors.forEach(swatch);
  };
}
