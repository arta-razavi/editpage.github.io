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
function linkedText(el, text) {
  for (const part of text.split(/((?:https?:\/\/|www\.)[^\s<>]+)/gi)) {
    if (!/^(https?:\/\/|www\.)/i.test(part)) { el.append(part); continue; }
    const link = node('a', {color:'inherit',textDecoration:'underline'});
    link.textContent = part.replace(/[.,;!?]+$/, '');
    link.href = destination(/^www\./i.test(part) ? 'https://' + link.textContent : link.textContent);
    el.append(link, part.slice(link.textContent.length));
  }
}
function textStyle(o) {
  return {fontFamily:o.pageFont?'var(--ep-font, '+o.font+')':o.font,
    fontSize:o.size+'px',color:o.color,lineHeight:'1.4',boxSizing:'border-box'};
}
function buttonStyle(o) {
  // Keep the hit area and layout identical when a border is turned off.
  return {fontWeight:'400',border:o.outlined===false?'0':'1px solid #d5d9e2',
    padding:o.outlined===false?'8px 13px':'7px 12px'};
}
const toggleLabel={cursor:'pointer',fontWeight:'inherit',minHeight:'0'};

// Update only the properties controlled by Page Style. Leave children, links,
// placement and user-authored HTML in existing containers intact.
export function restyle(el,type,o) {
  if(type!=='image' && type!=='window') Object.assign(el.style,textStyle(o));
  if(type!=='text') el.style.backgroundColor=o.bg;
  if(['button','toggle','toolbar'].includes(type)) Object.assign(el.style,buttonStyle(o));
  if(type==='toggle') {
    const summary=el.querySelector(':scope > summary');
    if(summary) Object.assign(summary.style,toggleLabel);
  }
  if(type==='toolbar') {
    for(const child of el.querySelectorAll(':scope > a, :scope > button')) Object.assign(child.style,textStyle(o));
  }
}
export function component(type, options = {}) {
  const o = {label:names[type],size:15,font,color:'#202433',bg:'#ffffff',width:240,height:144,...options};
  const text = textStyle(o);
  const box = {...text,backgroundColor:o.bg,...buttonStyle(o),borderRadius:o.radiusMode?'var(--ep-'+(o.radiusMode==='secondary'?'secondary':'primary')+', '+(Number(o.radius)||0)+'px)':'6px'};
  let el;
  if (type === 'button' || (type === 'text' && o.buttonMode)) {
    el = node(o.href ? 'a' : 'button',type==='text' ? {...text,background:'transparent',border:'0',padding:'0',textDecoration:'none',cursor:'pointer'} : {...box,display:'inline-block',textDecoration:'none',cursor:'pointer'});
    if (o.href) el.setAttribute('href',destination(o.href)); else el.type='button';
    el.textContent=o.label;
  } else if (type === 'toolbar') {
    el=node('nav',{...box,display:'inline-flex',alignItems:'center',gap:'var(--ep-gap, 12px)',flexWrap:'wrap'});
    const labels=o.label.split('|');
    const links=(o.href || '').split('|');
    labels.forEach((label,i)=>{
      if(i) el.append(' | ');
      el.append(component('text',{...o,buttonMode:true,label:label.trim(),href:(links[i]||'').trim()}));
    });
  } else if (type === 'header' || type === 'sidebar') {
    const header = type === 'header';
    el = node(header ? 'header' : 'aside', {...text,backgroundColor:o.bg});
    el.dataset.editpageRegion = header ? 'header' : o.side === 'right' ? 'right' : 'left';
    if (o.label) {
      const label = node('strong', {fontWeight:'650'});
      linkedText(label,o.label);
      el.append(label);
    }
    if (!header && o.body) {
      const body = node('div',{whiteSpace:'pre-line'});
      linkedText(body,o.body);
      el.append(body);
    }
  } else if (type === 'toggle') {
    el=node('details',{...box,maxWidth:'100%',overflow:'auto'});
    el.className='ep-disclosure';
    const summary=node('summary',toggleLabel);
    summary.textContent=o.label || names[type];
    const body=node('div',{maxWidth:'100%',paddingTop:'var(--ep-gap, 12px)',whiteSpace:'pre-line'});
    linkedText(body,o.body || '');
    el.append(summary,body);
  } else if (type === 'window' || type === 'image') {
    el=node(type==='window'?'div':'figure',{...box,width:o.width+'px',height:o.height+'px',maxWidth:'100%',margin:'0',padding:'0',overflow:type==='window'?'auto':'hidden'});
    if(type==='image' && o.src) {
      const img=node('img',{width:'100%',height:'100%',objectFit:'contain'});
      img.setAttribute('src',destination(o.src,true)); img.alt=o.label; el.append(img);
    }
  } else {
    el=node('p',{...text,whiteSpace:'pre-wrap',margin:'0'});
    linkedText(el,o.label);
  }
  return el;
}
