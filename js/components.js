import {sidebarControls,sidebarCSS} from './sidebar.js?v=icononly1';
import {paintText} from './textColours.js';
// The editor chrome and the exported elements use the same native HTML factories.
// Inline component styles travel with the HTML when it is downloaded.
export const names = {button:'Button',text:'Text box',divider:'Divider',image:'Image box',header:'Header',window:'Custom window',toolbar:'Toolbar',sidebar:'Sidebar',toggle:'Toggle list'};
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
${sidebarCSS}
[data-ep-darken]:hover {
  box-shadow:inset 0 0 0 1px #45556838,inset 0 0 0 100vmax #60758f09;
}
[data-editpage-type=text], [data-editpage-type=button] {
  display:inline-flex!important; align-items:center; justify-content:center; text-align:center;
}
[data-editpage-type=text] {align-items:flex-start!important; padding:1px 2px!important}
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
  if(type==='divider') {el.style.backgroundColor=o.color;return;}
  if(type==='text') alignText(el,o);
  o={...o,bold:isBold(type,o)};
  if(type!=='image' && type!=='window' && type!=='sidebar') {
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
  const style={['border'+side]:buttonStyle(o).border};
  if(type==='sidebar' && /^#[a-f0-9]{6}$/i.test(o.bg)) {
    const [r,g,b]=o.bg.slice(1).match(/../g).map(v=>parseInt(v,16));
    style.color=r*.299+g*.587+b*.114>145?'#24292f':'#f0f6fc';
  }
  return style;
}
export const labels=o=>o.labels || (o.label || '').split('|').map(label=>label.trim());
export function component(type, options = {}) {
  const o = {label:names[type],size:15,font,color:'#202433',bg:'#ffffff',...options};
  o.bold=isBold(type,o);
  const text = textStyle(o);
  const box = {...text,backgroundColor:o.bg,...buttonStyle(o),borderRadius:(o.radius ?? 6)+'px'};
  let el;
  if(type==='divider') {
    const vertical=o.orientation==='vertical';
    el=node('div',{width:(o.width??(vertical?1:160))+'px',height:(o.height??(vertical?160:1))+'px',
      backgroundColor:o.color,border:'none',boxSizing:'border-box',flexShrink:'0'});
    el.setAttribute('role','separator');
    el.setAttribute('aria-orientation',vertical?'vertical':'horizontal');
  } else if (type === 'button' || (type === 'text' && o.buttonMode)) {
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
    el = node(header ? 'header' : 'aside', {...(header?text:{}),backgroundColor:o.bg,...edge(type,o)});
    el.dataset.editpageRegion = header ? 'header' : o.side === 'right' ? 'right' : 'left';
    if(!header) sidebarControls(el,o);
    else if(o.label) {
      const label = node('strong', {fontWeight:'inherit'});
      label.append(baseText(o,'label',true));
      el.append(label);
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
  if(type==='text') alignText(el,o);
  if(['button','toolbar','text','toggle'].includes(type) && (o.width || o.height)) {
    if(o.width) el.style.width=o.width+'px';
    if(o.height) el.style.minHeight=o.height+'px';
  }
  return el;
}
