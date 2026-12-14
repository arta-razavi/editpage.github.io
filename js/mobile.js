// Shared by the preview and the self-contained HTML export. Only EditPage
// controls participate: the host site's own sections remain intact.
const root='html:not([data-ep-desktop]) [data-editpage-layout]:not([data-ep-fixed])';
export const mobileCSS=`
[data-ep-menu] {display:none}
@media (max-width:640px) {
  ${root} {
    --ep-edge:min(var(--ep-margin,24px),4vw);
    --ep-space:min(var(--ep-gap,12px),4vw);
    display:flex; flex-direction:column; height:auto; min-height:100dvh;
  }
  ${root} [data-editpage-main] {flex:1; overflow:visible; width:100%}
  ${root} :is([data-editpage-rows],[data-editpage-region],[data-editpage-type=window],[data-editpage-type=toggle] > div) {
    display:flex; flex-flow:column nowrap; align-items:flex-start;
    gap:var(--ep-space); min-width:0; box-sizing:border-box;
  }
  ${root} [data-editpage-row] {display:contents}
  ${root} [data-editpage-region] {width:100%; border-inline:none; overflow:visible}
  ${root} [data-editpage-region=header] {
    position:sticky; top:0; max-height:38dvh; overflow:auto; z-index:1;
  }
  ${root}:has(> [data-editpage-region]) {height:100dvh}
  ${root} > [data-editpage-main]:not(:only-child) {overflow:auto;min-height:0}
  ${root} > [data-editpage-type=sidebar] {max-height:30dvh;overflow:auto}
  ${root} > [data-editpage-region=header] {flex:none}
  ${root} > [data-editpage-region=header][data-ep-scrolls] {position:static}
  ${root} > [data-ep-body] {display:block;flex:1 0 auto}
  ${root} > [data-ep-body] > [data-editpage-region] {
    height:auto!important; max-height:38dvh; overflow:auto; top:44px; z-index:2;
  }
  ${root} [data-ep-menu] {
    position:sticky; top:0; z-index:3; display:block; font:500 16px/1.4 var(--ep-font,system-ui); color:var(--ep-menu-ink);
    background:var(--ep-menu-bg); border-bottom:1px solid #8884;
  }
  ${root} [data-ep-menu] summary {
    display:flex; gap:10px; align-items:center; min-height:44px;
    padding:0 var(--ep-edge); list-style:none; cursor:pointer;
  }
  ${root} [data-ep-menu] summary::-webkit-details-marker {display:none}
  ${root} [data-ep-menu] summary::before {content:"☰";font:20px system-ui}
  ${root} [data-ep-menu][open] summary::before {content:"×"}
  ${root} [data-ep-menu]:not([open]) ~ [data-editpage-type=sidebar] {display:none!important}
  ${root} [data-editpage-type=sidebar] {border-bottom:1px solid #8884}
  ${root} [data-editpage-id] {
    margin:0!important; max-width:100%!important; min-width:0;
    align-self:var(--ep-phone-align); order:var(--ep-phone-order);
    font-size:var(--ep-phone-size)!important;
  }
  ${root} [data-editpage-text] {font-size:var(--ep-phone-size)!important; overflow-wrap:anywhere}
  ${root} [data-editpage-id]:not([data-editpage-region]) {
    width:var(--ep-phone-width)!important; min-height:var(--ep-phone-height)!important;
  }
  ${root} :is([data-editpage-type=image],[data-editpage-type=window]) {
    height:auto!important; aspect-ratio:var(--ep-phone-ratio);
  }
  ${root} [data-editpage-type=image] img {display:block}
  ${root} [data-editpage-type=button], ${root} [data-editpage-type=text]:is(a,button) {
    display:inline-flex; align-items:center; justify-content:center;
  }
  ${root} [data-editpage-type=toggle] > summary {min-height:30px}
  ${root} [data-editpage-type=toolbar] {
    font-size:0!important; gap:0 var(--ep-space)!important; flex-wrap:wrap!important;
  }
  ${root} [data-editpage-type=toolbar] > :is(a,button) {
    display:inline-flex; align-items:center; min-height:44px; font-size:var(--ep-phone-size)!important;
  }
}
`;

const controls='[data-editpage-id][data-editpage-options]';
const config=el=>JSON.parse(el.dataset.editpageOptions);
export const mobileOptions=el=>JSON.parse(el.dataset.epMobile || '{}');
const px=value=>Number.isFinite(+value) && +value>0 ? +value+'px' : '';
const stride=10000;

export function phoneStyle(el,theme) {
  const o=config(el), m=mobileOptions(el),type=el.dataset.editpageType;
  if(theme && m.size) {
    const preset=theme.sizes.find(p=>p.id===m.size);
    if(preset) m.sizePx=preset.value;
    else {delete m.size;delete m.sizePx;}
    el.dataset.epMobile=JSON.stringify(m);
  }
  const set=(key,value)=>el.style.setProperty('--ep-phone-'+key,value);
  const media=type==='image' || type==='window';
  const touch=['button','toggle'].includes(type) || type==='text' && el.matches('a,button');
  const align={left:'flex-start',center:'center',right:'flex-end'}[m.align];
  set('align',align || 'flex-start');
  set('width',m.align==='fill'?'100%':px(m.width) || px(o.width) || 'auto');
  set('height','max('+(touch?44:0)+'px,'+(px(m.height) || (!media && px(o.height)) || '0px')+')');
  set('size',px(m.sizePx) || 'clamp(14px,'+(px(o.size)||'15px')+',max(28px,9vw))');
  if(media) set('ratio',m.height?'auto':(+o.width||240)+' / '+(+o.height||144));
}
export function mobileFamily(el) {
  const parent=el.parentElement;
  return parent.hasAttribute('data-editpage-row') ?
    [...parent.parentElement.querySelectorAll(':scope > [data-editpage-row] > '+controls)] :
    [...parent.children].filter(n=>n.matches(controls) && !n.hasAttribute('data-editpage-region'));
}
function rank(el) {return Number(el.style.getPropertyValue('--ep-phone-order'));}
export function mobilePeers(el) {
  return mobileFamily(el).sort((a,b)=>rank(a)-rank(b));
}
// Leave room between automatic ranks. Only the moved items get overrides.
export function mobileRanks(peers,index,count=1) {
  const before=peers[index-1],after=peers[index];
  const start=before?rank(before):after?rank(after)-(count+1)*stride:0;
  const step=after?(rank(after)-start)/(count+1):stride;
  return Array.from({length:count},(_,i)=>Math.round(start+step*(i+1)));
}

export function prepareMobile(layout) {
  if(!layout) return;
  // Keep the existing main-only scrollport when every region is pinned.
  let body=layout.querySelector(':scope > [data-ep-body]');
  if(layout.querySelector('[data-editpage-region][data-ep-scrolls]')) {
    if(!body) {
      body=layout.ownerDocument.createElement('div');
      body.dataset.epBody='';
      layout.append(body);
    }
    for(const node of layout.querySelectorAll(':scope > :is([data-editpage-main],[data-ep-menu],[data-editpage-type=sidebar])')) body.append(node);
  } else if(body) {
    body.replaceWith(...body.childNodes);
    body=null;
  }
  const area=body || layout;
  const left=area.querySelector(':scope > [data-editpage-region=left]');
  const right=area.querySelector(':scope > [data-editpage-region=right]');
  const main=area.querySelector(':scope > [data-editpage-main]');
  let menu=area.querySelector(':scope > [data-ep-menu]');
  if(left || right) {
    if(!menu) {
      menu=layout.ownerDocument.createElement('details');
      menu.dataset.epMenu='';
      const summary=layout.ownerDocument.createElement('summary');
      summary.textContent='Menu';
      menu.append(summary);
    }
    // Keep keyboard and visual navigation in the same order on phones.
    if(right && right.nextElementSibling!==main) main.before(right);
    const first=left || right;
    if(menu.nextElementSibling!==first) first.before(menu);
    const o=config(first);
    menu.style.setProperty('--ep-menu-ink',o.color || '#202433');
    menu.style.setProperty('--ep-menu-bg',o.bg || '#fff');
  } else menu?.remove();
  const counts=new Map();
  for(const el of layout.querySelectorAll(controls)) {
    phoneStyle(el);
    if(el.hasAttribute('data-editpage-region')) continue;
    const parent=el.parentElement;
    const area=parent.hasAttribute('data-editpage-row')?parent.parentElement:parent;
    const index=(counts.get(area)||0)+1;
    counts.set(area,index);
    const value=mobileOptions(el).rank;
    el.style.setProperty('--ep-phone-order',Number.isInteger(value)?value:index*stride);
  }
}

export function mobileDrop(items,y) {
  const el=items[0],family=mobilePeers(el);
  if(!items.every(item=>family.includes(item))) return null;
  const others=family.filter(item=>!items.includes(item));
  if(!others.length) return null;
  return insertion(phoneArea(el),others,y);
}
function phoneArea(el) {
  return el.parentElement.closest('[data-editpage-rows],[data-editpage-region],[data-editpage-type=window],[data-editpage-type=toggle] > div');
}
export function insertion(area,others,y) {
  const box=area.getBoundingClientRect();
  const css=area.ownerDocument.defaultView.getComputedStyle(area);
  const left=box.left+parseFloat(css.paddingLeft);
  const width=area.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight);
  let index=others.findIndex(node=>{
    const r=node.getBoundingClientRect();
    return y<r.top+r.height/2;
  });
  if(index===-1) index=others.length;
  const next=others[index],sibling=next || others.at(-1);
  const r=sibling?.getBoundingClientRect();
  const top=next?r.top-3:r?r.bottom+3:box.top+parseFloat(css.paddingTop);
  return {index,rank:mobileRanks(others,index)[0],guide:{left,top,width,height:2},lines:[]};
}

export function phoneResize(el,edge,start,dx,dy) {
  const area=phoneArea(el);
  const css=el.ownerDocument.defaultView.getComputedStyle(area);
  const max=area.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight);
  const align=mobileOptions(el).align;
  const factor=align==='center'?2:align==='right'?-1:1;
  const width=/[ew]/.test(edge)?Math.min(max,Math.max(32,start.width+dx*factor)):start.width;
  const touch=el.matches('button,a,details');
  const height=edge.includes('s')?Math.max(touch?44:24,start.height+dy):start.height;
  const left=start.left+(start.width-width)*(align==='right'?1:align==='center' ? .5 : 0);
  const proportional=el.matches('figure,[data-editpage-type=window]') && !edge.includes('s') && !mobileOptions(el).height;
  return {guide:{...start,left,width,height:proportional?start.height*width/start.width:height},lines:[]};
}
