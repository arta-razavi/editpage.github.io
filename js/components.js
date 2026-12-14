import {paintText} from './textColours.js';
// The editor chrome and the exported elements use the same native HTML factories.
// Inline component styles travel with the HTML when it is downloaded.
export const names = {button:'Button',text:'Text box',image:'Image box',header:'Header',window:'Custom window',toolbar:'Toolbar',sidebar:'Sidebar',toggle:'Toggle list'};
export const disclosureCSS = `
.ep-disclosure>summary {display:flex;justify-content:space-between;align-items:center;gap:12px;min-height:38px;list-style:none;cursor:pointer;position:relative}
.ep-disclosure>summary::-webkit-details-marker {display:none}
.ep-disclosure>summary::after,.ep-disclosure>summary::before {content:"";width:12px;height:1.5px;background:currentColor}
.ep-disclosure>summary::before {position:absolute;right:0;top:calc(50% - .75px);transform:rotate(90deg);transition:transform .2s ease}
.ep-disclosure[open]>summary::before {transform:rotate(0)}
.ep-section-list>.ep-disclosure>summary::before,.ep-section-list>.ep-disclosure>summary::after,
.ep-drawer>summary::before,.ep-drawer>summary::after {content:none}
.ep-disclosure[open]>div {animation:ep-reveal .2s ease}
@keyframes ep-reveal {from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:translateY(0)}}
@media(prefers-reduced-motion:reduce){.ep-disclosure>summary::before,.ep-disclosure[open]>div{animation:none;transition:none}}
`;
const font = 'system-ui, sans-serif';

// Reserve a consistent line for accents and descenders, regardless of the
// letters typed. Only standalone text gets the compact, fixed inset.
export const labelCSS = `
[data-editpage-layout] [data-ep-collapsible] {
  position:relative; transition:padding .2s ease;
}
[data-ep-collapse] {color:inherit;font:inherit}
[data-ep-collapse] > summary {
  display:flex;align-items:center;gap:.4em;justify-content:center;cursor:pointer;
  list-style:none;min-height:1.8em;min-width:1.8em;border-radius:.35em;user-select:none;
}
[data-ep-collapse] > summary:hover {background:color-mix(in srgb,currentColor 9%,transparent)}
[data-ep-collapse] > summary::-webkit-details-marker {display:none}
[data-ep-collapse] > summary::after {
  content:"";width:.42em;height:.42em;flex:none;border:solid currentColor;border-width:0 .12em .12em 0;
  transform:rotate(-45deg);transition:transform .2s ease;
}
[data-ep-collapse][open] > summary::after,
[data-editpage-region=right] > [data-ep-collapse]:not([open]) > summary::after {transform:rotate(135deg)}
[data-editpage-region=right] > [data-ep-collapse][open] > summary::after {transform:rotate(-45deg)}
[data-ep-collapse][open] {position:absolute;top:4px;right:4px;z-index:2;margin:0!important}
[data-editpage-region=right] > [data-ep-collapse][open] {left:4px;right:auto}
[data-ep-collapsible]:has(> [data-ep-collapse][open]) {padding-top:max(var(--ep-edge),2.25em)}
[data-ep-collapse][open] span,[data-ep-compact] {display:none}
[data-ep-collapsible]:has(> [data-ep-collapse]:not([open])) {
  display:flex!important;flex-flow:column nowrap;align-items:center;padding:.5em!important;
}
[data-ep-collapsible]:has(> [data-ep-collapse]:not([open])) > :not([data-ep-collapse]):not(:has(> [data-ep-compact])) {display:none!important}
[data-ep-collapse]:not([open]) ~ :has(> [data-ep-compact]) {
  width:auto!important;max-width:100%!important;min-height:0!important;margin:0!important;align-self:center;
}
[data-ep-collapse]:not([open]) ~ * > [data-ep-compact] {display:inline}
[data-ep-collapse]:not([open]) ~ :has(> [data-ep-compact]) > [data-editpage-text] {display:none}
[data-ep-collapse]:not([open]) span,[data-ep-collapse]:not([open]) ~ * > [data-ep-compact],
[data-ep-collapse][open] ~ * {animation:ep-reveal .2s ease}
@media(prefers-reduced-motion:reduce) {
  [data-ep-collapsible],[data-ep-collapse] > summary::after {transition:none!important}
  [data-ep-collapsible] * {animation:none!important}
}

[data-ep-darken]:hover {
  box-shadow:inset 0 0 0 1px #45556838,inset 0 0 0 100vmax #60758f09;
}
[data-editpage-type=text], [data-editpage-type=button] {
  display:inline-flex!important; align-items:center; justify-content:center; text-align:center;
}
[data-editpage-type=text] {padding:1px 2px!important}
[data-editpage-type=text], [data-editpage-type=text] > [data-editpage-text] {
  line-height:1.15!important;
}
[data-editpage-type=text] > [data-editpage-text] {min-height:0}
`;

function node(tag, styles) {
  const el = document.createElement(tag);
  Object.assign(el.style, styles);
  return el;
}
export function destination(value, image = false) {
  if (!value) return '';
  const url = new URL(value, 'https://example.org/');
  if (!(image ? ['https:', 'http:'] : ['https:', 'http:', 'mailto:', 'tel:']).includes(url.protocol)) throw Error('Enter a page path, section link or supported URL.');
  return value;
}
export function linkedText(el, text) {
  for (const part of text.split(/((?:https?:\/\/|www\.)[^\s<>]+)/gi)) {
    if (!/^(https?:\/\/|www\.)/i.test(part)) { el.append(part); continue; }
    const link = node('a', {color:'inherit',textDecoration:'underline'});
    link.textContent = part.replace(/[.,;!?]+$/, '');
    link.href = destination(/^www\./i.test(part) ? 'https://' + link.textContent : link.textContent);
    el.append(link, part.slice(link.textContent.length));
  }
}
// Every visible label and description uses this text element. Its parent
// supplies the same typography to punctuation, old markup and native controls.
export function baseText(o, field='label', linkify=false) {
  const span=node('span',{...textStyle(o),maxWidth:'100%',overflowWrap:'anywhere'});
  span.dataset.editpageText=field;
  if(linkify) linkedText(span,o[field] || '');
  else span.textContent=o[field] || '';
  if(field==='label') paintText(span,o);
  return span;
}
export const isBold=(type,o)=>o.bold ?? (type==='header' || type==='sidebar');
function textStyle(o) {
  return {fontFamily:'EditPageIcons, '+(o.pageFont?'var(--ep-font, '+o.font+')':o.font),
    fontSize:o.size+'px',color:o.color,fontWeight:o.bold?'700':'400',whiteSpace:'pre-wrap',
    lineHeight:'1.4',boxSizing:'border-box'};
}
function buttonStyle(o) {
  // Keep the hit area and layout identical when a border is turned off.
  return {border:o.outlined===false?'0':'1px solid '+(o.stroke||'#d5d9e2'),
    padding:o.outlined===false?'8px 13px':'7px 12px'};
}
const toggleLabel={cursor:'pointer',fontWeight:'inherit',minHeight:'0'};

function alignText(el,o) {
  const align=['left','right'].includes(o.textAlign)?o.textAlign:'center';
  el.style.textAlign=align;
  el.style.justifyContent={left:'flex-start',center:'center',right:'flex-end'}[align];
}

// Update only the properties controlled by Page Style. Leave children, links,
// placement and user-authored HTML in existing containers intact.
export function restyle(el,type,o) {
  if(type==='text') alignText(el,o);
  o={...o,bold:isBold(type,o)};
  if(type!=='image' && type!=='window') {
    const style=textStyle(o);
    Object.assign(el.style,style);
    for(const slot of el.querySelectorAll('[data-editpage-text]')) {
      if(slot.closest('[data-editpage-id]')!==el) continue;
      Object.assign(slot.style,style);
      if(type==='text' && !slot.isContentEditable) {
        slot.replaceChildren();
        if(el.matches('p')) linkedText(slot,o.label||'');
        else slot.textContent=o.label||'';
        paintText(slot,o);
      }
    }
    const heading=el.querySelector(':scope > strong');
    if(heading) heading.style.fontWeight=style.fontWeight;
  }
  if(type!=='text' || o.filled) el.style.backgroundColor=o.bg;
  if(o.radius!=null) el.style.borderRadius=o.radius+'px';
  if(type==='header'||type==='sidebar') Object.assign(el.style,edge(type,o));
  if(['button','toggle','toolbar'].includes(type)) Object.assign(el.style,buttonStyle(o));
  if(type==='window'||type==='image') el.style.border=buttonStyle(o).border;
  if(type==='toggle') {
    const summary=el.querySelector(':scope > summary');
    if(summary) Object.assign(summary.style,toggleLabel);
  }
  if(type==='toolbar') {
    for(const child of el.querySelectorAll(':scope > a, :scope > button')) Object.assign(child.style,textStyle(o));
  }
}
function edge(type,o) {
  const side=type==='header'?'Bottom':o.side==='right'?'Left':'Right';
  return {['border'+side]:buttonStyle(o).border};
}
export const labels=o=>o.labels || (o.label || '').split('|').map(label=>label.trim());
export function component(type, options = {}) {
  const o = {label:names[type],size:15,font,color:'#202433',bg:'#ffffff',...options};
  o.bold=isBold(type,o);
  const text = textStyle(o);
  const box = {...text,backgroundColor:o.bg,...buttonStyle(o),borderRadius:(o.radius ?? 6)+'px'};
  let el;
  if (type === 'button' || (type === 'text' && o.buttonMode)) {
    el = node(o.href ? 'a' : 'button',type==='text' ? {...text,background:o.filled?o.bg:'transparent',border:'0',padding:'0',textDecoration:'none',cursor:'pointer'} : {...box,textDecoration:'none',cursor:'pointer'});
    if (o.href) el.setAttribute('href',destination(o.href)); else el.type='button';
    if(type==='button' && o.darken) el.dataset.epDarken='';
    el.append(baseText(o));
  } else if (type === 'toolbar') {
    el=node('nav',{...box,display:'inline-flex',alignItems:'center',gap:'var(--ep-gap, 12px)',flexWrap:'wrap'});
    const items=labels(o);
    const links=(o.href || '').split('|');
    items.forEach((label,i)=>{
      if(i) el.append(' | ');
      el.append(component('text',{...o,width:null,height:null,buttonMode:true,filled:false,label,href:(links[i]||'').trim()}));
    });
  } else if (type === 'header' || type === 'sidebar') {
    const header = type === 'header';
    el = node(header ? 'header' : 'aside', {...text,backgroundColor:o.bg,...edge(type,o)});
    el.dataset.editpageRegion = header ? 'header' : o.side === 'right' ? 'right' : 'left';
    if(!header && o.collapsible) {
      el.dataset.epCollapsible='';
      const toggle=node('details',{});
      toggle.dataset.epCollapse='';
      toggle.open=true;
      const summary=node('summary',{});
      summary.setAttribute('aria-label','Toggle '+(o.label||'sidebar'));
      const compact=node('span',{});
      compact.textContent=o.compactLabel||'';
      summary.append(compact);
      toggle.append(summary);
      el.append(toggle);
    }
    if (o.label) {
      const label = node('strong', {fontWeight:'inherit'});
      label.append(baseText(o,'label',true));
      el.append(label);
    }
    if (!header && o.body) {
      const body = node('div',{whiteSpace:'pre-line'});
      body.append(baseText(o,'body',true));
      el.append(body);
    }
  } else if (type === 'toggle') {
    el=node('details',{...box,maxWidth:'100%',overflow:'auto'});
    el.className='ep-disclosure';
    const summary=node('summary',toggleLabel);
    summary.append(baseText(o));
    const body=node('div',{maxWidth:'100%',paddingTop:'var(--ep-gap, 12px)',whiteSpace:'pre-line'});
    if(o.body) {
      const description=baseText(o,'body',true);
      description.dataset.editpageDescription='';
      body.append(description);
    }
    el.append(summary,body);
  } else if (type === 'window' || type === 'image') {
    el=node(type==='window'?'div':'figure',{...box,width:(o.width || 240)+'px',height:(o.height || 144)+'px',maxWidth:'100%',margin:'0',padding:'0',overflow:type==='window'?'auto':'hidden'});
    if(type==='image' && o.src) {
      const img=node('img',{width:'100%',height:'100%',objectFit:'contain'});
      img.setAttribute('src',destination(o.src,true)); img.alt=o.label; el.append(img);
    }
  } else {
    el=node('p',{...text,backgroundColor:o.filled?o.bg:'transparent',margin:'0'});
    el.append(baseText(o,'label',true));
  }
  if((type==='text'||type==='button') && o.compactLabel) {
    const compact=node('span',{});
    compact.dataset.epCompact='';
    compact.textContent=o.compactLabel;
    el.append(compact);
    if(o.label) el.setAttribute('aria-label',o.label);
  }
  if(type==='text') alignText(el,o);
  if(['button','toolbar','text','toggle'].includes(type) && (o.width || o.height)) {
    if(o.width) el.style.width=o.width+'px';
    if(o.height) el.style.minHeight=o.height+'px';
  }
  return el;
}
