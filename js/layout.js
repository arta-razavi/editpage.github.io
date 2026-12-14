import {installSidebars} from './sidebar.js?v=icononly1';
import {iconStyles} from './icons.js?v=menus1';
import {mobileCSS,prepareMobile,phoneStyle} from './mobile.js?v=icons1';
import {choices, styledOptions} from './theme.js?v=rail1';
import {component, disclosureCSS, labelCSS, names, restyle, linkedText} from './components.js?v=icononly1';

// Only these nodes are editable. Layout wrappers and the site's original HTML
// are intentionally absent from hit testing, including hover and drag.
const item = '[data-editpage-id][data-editpage-type][data-editpage-options]';
export const structural = type => type === 'header' || type === 'sidebar';
export function editable(node) {
  const el = node?.closest?.(item);
  return el?.dataset.editpageId && Object.hasOwn(names,el.dataset.editpageType) ? el : null;
}
export function findItem(root,id) {
  return id && root?.querySelector(`[data-editpage-id="${CSS.escape(id)}"]`);
}
export function container(el) {
  if (!el) return null;
  switch (el.dataset.editpageType) {
    case 'window': case 'header': return el;
    case 'sidebar': return el.matches('details') ? el.lastElementChild : el;
    case 'toggle': return el.querySelector(':scope > div');
    default: return null;
  }
}
export function parentId(el) {
  return editable(el?.parentElement)?.dataset.editpageId || '';
}

// The same CSS goes into the downloaded HTML. Grid reserves the rail tracks,
// flex wrapping and gaps enforce spacing even after text or viewport changes.
export const layoutCSS = `
body:has(> [data-editpage-layout]) {margin:0}
[data-editpage-layout]:has([data-ep-surface]) {
  height:100dvh; grid-template-rows:auto minmax(0,1fr);
}
[data-ep-surface] {
  box-sizing:border-box; position:relative; overflow:clip; display:flow-root;
  height:var(--ep-end); margin:calc(-1 * var(--ep-edge)); padding:var(--ep-edge);
}
[data-editpage-layout] {
  --ep-edge:var(--ep-margin,24px); --ep-space:var(--ep-gap,12px);
  display:grid; grid-template-columns:fit-content(44%) minmax(0,1fr) fit-content(44%);
  grid-template-rows:auto 1fr; min-height:100vh; min-height:100dvh; width:100%;
}
[data-editpage-layout]:has(> [data-editpage-region=header]) {
  height:100dvh; grid-template-rows:auto minmax(0,1fr);
}
[data-editpage-layout]:has(> [data-editpage-region=left]):has(> [data-editpage-region=right]) {
  grid-template-columns:fit-content(31%) minmax(0,1fr) fit-content(31%);
}
[data-editpage-main],[data-editpage-region] {
  min-width:0; box-sizing:border-box; padding:var(--ep-edge); overflow-wrap:anywhere;
  gap:var(--ep-space);
}
[data-editpage-main] {grid-area:2 / 2; overflow:auto; min-height:0}
[data-editpage-region] {display:flex; flex-direction:column; align-items:flex-start; overflow:auto}
[data-editpage-region=header] {
  grid-area:1 / 1 / 2 / -1; max-height:70dvh; flex-flow:row wrap; align-items:center;
  border-bottom:1px solid #d5d9e2;
}
[data-editpage-region=left] {grid-area:2 / 1; border-right:1px solid #d5d9e2}
[data-editpage-region=right] {grid-area:2 / 3; border-left:1px solid #d5d9e2}
[data-editpage-rows], [data-editpage-row], [data-editpage-type=window],
[data-editpage-type=toggle] > div {
  display:flex; flex-wrap:wrap; gap:var(--ep-space); align-items:flex-start; align-content:flex-start;
}
[data-editpage-rows] {flex-flow:column nowrap; align-items:stretch; container-type:inline-size}
[data-editpage-row] {min-width:0; width:100%; margin-top:var(--ep-y,0px)}
[data-editpage-row] > [data-editpage-id] {
  --ep-indent:min(var(--ep-x,0px),max(0px,100% - var(--ep-width,120px)));
  margin-inline-start:var(--ep-indent)!important;
  max-width:calc(100% - var(--ep-indent))!important;
}
[data-editpage-layout] [data-editpage-id], [data-editpage-region] > *,
[data-editpage-type=toolbar] > * {
  min-width:0; max-width:100%; overflow-wrap:anywhere; white-space:normal; box-sizing:border-box;
}
[data-editpage-layout] [data-editpage-id] {position:static; margin:0; flex-shrink:0}
[data-editpage-type=window]:has(> [data-editpage-id]) {padding:var(--ep-space)!important}
[data-editpage-layout] [data-editpage-grid] {
  display:grid;grid-template-columns:var(--ep-columns);grid-template-rows:var(--ep-lines);
  align-items:start;justify-items:start;align-content:start;gap:0;
}
[data-editpage-grid] > [data-editpage-row] {display:contents}
[data-ep-small-grid] > [data-ep-for],[data-editpage-grid] > :not([data-editpage-row]),[data-editpage-grid] > [data-editpage-row] > [data-editpage-id] {
  --ep-col:1 / -1;--ep-line:auto;--ep-after:0px;--ep-below:0px;--ep-extra:0px;--ep-before:0px;
  grid-column:var(--ep-col);grid-row:var(--ep-line);
  margin:var(--ep-extra) var(--ep-after) var(--ep-below) var(--ep-before)!important;
  max-width:max(0px,calc(100% - var(--ep-after,0px) - var(--ep-before,0px)))!important;min-width:0;
}
/* A balanced pair follows the available width as the desktop changes. */
[data-editpage-grid] > [data-editpage-row] > [data-ep-pair],
[data-editpage-layout] [data-editpage-grid] > [data-ep-pair] {
  grid-column:1/-1; justify-self:var(--ep-side);
  margin:0 var(--ep-inset) var(--ep-below)!important;
  width:var(--ep-half)!important; max-width:calc(50% - var(--ep-space)/2 - var(--ep-inset))!important;
}
/* A scrolling header shares the outer scrollport with the page. A fixed
   header stays in the first row while the body below it scrolls instead. */
[data-editpage-layout]:has(> [data-ep-body]) {
  height:100dvh; grid-template-columns:minmax(0,1fr); grid-template-rows:auto minmax(0,1fr);
}
[data-ep-body] {
  grid-area:2 / 1; min-height:0; display:grid; overflow:auto; container-type:size;
  grid-template-columns:fit-content(44%) minmax(0,1fr) fit-content(44%);
  grid-template-rows:0 auto; align-content:stretch;
}
[data-ep-body]:has(> [data-editpage-region=left]):has(> [data-editpage-region=right]) {
  grid-template-columns:fit-content(31%) minmax(0,1fr) fit-content(31%);
}
[data-editpage-layout]:has(> [data-ep-scrolls]) {
  overflow:auto; grid-template-rows:max-content minmax(min-content,1fr);
}
[data-editpage-layout] > [data-ep-scrolls] ~ [data-ep-body] {
  overflow:visible; container-type:normal; min-height:min-content;
}
[data-ep-body] > [data-editpage-main] {overflow:visible}
[data-ep-body] > [data-editpage-region]:not([data-ep-scrolls]) {
  position:sticky; top:0; align-self:start; height:100cqh; max-height:100dvh;
}
[data-editpage-layout] > [data-ep-scrolls] ~ [data-ep-body] > [data-editpage-region]:not([data-ep-scrolls]) {
  height:100dvh;
}
@container (max-width:480px) {
  [data-editpage-row] > [data-editpage-id] {--ep-indent:0px}
}
` + disclosureCSS + labelCSS + mobileCSS;

const fixed='<!--editpage:fixed-->';
const viewport='<meta name="viewport" content="width=device-width,initial-scale=1">';
export const responsive=source=>!source.includes(fixed);
export function setResponsive(source,enabled) {
  let next=source.replace(fixed,'');
  if(!enabled) next=/<\/head\s*>/i.test(next)?next.replace(/<\/head\s*>/i,fixed+'$&'):fixed+next;
  return next.includes(start)?openLayout(next).save():next;
}
export function needsMobile(source) {
  return source?.includes(start) && !source.includes('--ep-phone-size');
}
export function upgradeDraft(source) {
  const oldLabels=source?.includes(start) && !source.includes(labelCSS);
  return needsMobile(source) || oldLabels ? openLayout(source).save() : source;
}

const start = '<!--editpage:layout-->', end = '<!--editpage:/layout-->';
const content = '<!--editpage:content-->', close = '<!--editpage:/content-->';
const sheet = /<style data-editpage-layout-style>[^<]*<\/style>/;
const rows = root => root.querySelector('[data-editpage-rows]');
const directItems = parent => [...parent.children].filter(n => n.matches(item));

function makeItem(type,options,id) {
  const el = component(type, options);
  if(structural(type)) el.toggleAttribute('data-ep-scrolls',options.static===false);
  el.dataset.editpageId = id;
  el.dataset.editpageType = type;
  el.dataset.editpageOptions = JSON.stringify(options);
  return el;
}
function dock(root, el) {
  const side = el.dataset.editpageRegion;
  if (root.querySelector(`[data-editpage-region="${side}"]`)) {
    throw Error(side === 'header' ? 'This page already has a header.' : 'That side already has a sidebar.');
  }
  if (side === 'header') root.prepend(el);
  else if (side === 'left') root.querySelector('[data-editpage-main]').before(el);
  else root.querySelector('[data-editpage-main]').after(el);
}
function rowFor(list, point) {
  if (!point && list.lastElementChild) return list.lastElementChild;
  if (point?.row != null && list.children[point.row]) return list.children[point.row];
  const row = document.createElement('div');
  row.dataset.editpageRow = '';
  if (point?.y > 0) row.style.setProperty('--ep-y',point.y+'px');
  list.insertBefore(row,list.children[point?.beforeRow] || null);
  return row;
}
// A positioned region is a CSS grid. Each distinct start creates a track.
// Spanning up to the next obstacle keeps empty space where the user put it,
// and lets longer text or an expanded list push later rows down safely.
const placement=['--ep-before','--ep-col','--ep-line','--ep-after','--ep-below'];
const tracks=['--ep-columns','--ep-lines','--ep-small-columns','--ep-small-lines'];
function copyProperties(old,next,properties) {
  for(const name of properties) {
    const value=old.style.getPropertyValue(name);
    if(value) next.style.setProperty(name,value);
  }
}
function unpair(el) {
  el.removeAttribute('data-ep-pair');
  for(const name of ['--ep-side','--ep-inset','--ep-half']) el.style.removeProperty(name);
}
function pairRows(entries,point) {
  if(!point.available) return;
  const near=(a,b)=>Math.abs(a-b)<.1;
  for(const l of entries) {
    if(!l.node.matches(item) || l.left+l.width>point.available/2) continue;
    const r=entries.find(q=>q!==l && q.node.matches(item) && near(l.top,q.top) &&
      near(l.width,q.width) && near(l.left+q.left+q.width,point.available));
    if(!r || entries.some(q=>q!==l && q!==r && q.top<l.top+Math.max(l.height,r.height) &&
       q.top+q.height>l.top)) continue;
    const gutter=r.left-l.left-l.width;
    if(gutter<point.gap-.1) continue;
    const half=near(gutter,point.gap)?'calc(50% - var(--ep-space)/2 - var(--ep-inset))':l.width+'px';
    for(const p of [l,r]) {
      p.node.dataset.epPair='';
      p.node.style.setProperty('--ep-side',p===l?'start':'end');
      p.node.style.setProperty('--ep-inset','min('+l.left+'px, max(0px, 50% - var(--ep-space)/2 - 16px))');
      p.node.style.setProperty('--ep-half',half);
    }
  }
}
function resizeItem(p) {
  if(!p.resize) return;
  const o=JSON.parse(p.node.dataset.editpageOptions);
  o.width=p.width;
  p.node.style.width=p.width+'px';
  p.node.dataset.editpageOptions=JSON.stringify(o);
}
function arrange(area,placements,point) {
  const children=[...area.children].filter(n=>!n.matches(item) && !n.matches('[data-ep-collapse],[data-ep-grip]'));
  const entries=point.entries.map(p=>({...p,node:p.id ? findItem(area,p.id) : children[p.index]}))
    .filter(p=>p.node && !p.margins && !placements.some(m=>m.node===p.node));
  // Independently placed items span the grid, so crossing another item
  // never resizes its column. Negative offsets reach into the region padding.
  const positioned=p=>p.node.matches(item) && JSON.parse(p.node.dataset.editpageOptions).margins;
  for(const p of placements) {
    const m=positioned(p);
    if(!m) {
      p.node.style.removeProperty('--ep-before');
      entries.push(p);
      continue;
    }
    resizeItem(p);
    unpair(p.node);
    const style=p.node.style;
    style.setProperty('--ep-col','1 / -1');
    style.setProperty('--ep-line','1 / -1');
    style.setProperty('--ep-before',p.left+'px');
    style.setProperty('--ep-extra',p.top+'px');
    // Unlike a fixed canvas, a sidebar's intrinsic width comes from its
    // children. Preserve the requested trailing space as the text grows.
    const rail=area.matches('[data-editpage-type=sidebar]');
    const after=rail ? 'calc('+(m.right||0)+'px - var(--ep-rail-edge))'
      : Math.min(0,point.available-p.left-p.width)+'px';
    style.setProperty('--ep-after',after);
    style.setProperty('--ep-below',Math.min(0,point.availableHeight-p.top-p.height || 0)+'px');
    (area.hasAttribute('data-editpage-rows')?rowFor(area,{}):area).append(p.node);
  }
  const starts=axis=>[...new Set([0,...entries.map(p=>p[axis])])].sort((a,b)=>a-b);
  const xs=starts('left'),ys=starts('top');
  // Offsets stay at the chosen pixel coordinates until the content stops
  // fitting, then the columns share the available width proportionally.
  const extent=Math.max(1,...entries.map(p=>p.left+p.width));
  // Give the last control room for a short label before shrinking its
  // neighbours. Keep a fraction of each track even on the smallest screen.
  const reserve=Math.min(112,extent-xs.at(-1));
  const cols=xs.slice(1).map((v,i)=>{
    const d=v-xs[i],ratio=d/Math.max(1,extent-reserve);
    // A small tolerance avoids accumulating fractional-pixel rounding on
    // successive moves at the exact threshold for shrinking a column.
    const responsive='calc('+(100*ratio)+'% - '+(reserve*ratio)+'px + 0.02px)';
    return 'minmax(0,min('+d+'px,max('+(50*d/extent)+'%,'+responsive+')))';
  });
  const lines=ys.slice(1).map((v,i)=>'minmax(min-content,'+(v-ys[i])+'px)');
  const compact=placements[0]?.node.hasAttribute('data-ep-for');
  if(compact) area.dataset.epSmallGrid='';
  else area.dataset.editpageGrid='';
  area.style.setProperty(compact?'--ep-small-columns':'--ep-columns',[...cols,'minmax(0,1fr)'].join(' '));
  area.style.setProperty(compact?'--ep-small-lines':'--ep-lines',[...lines,'auto'].join(' '));
  for(const p of entries) {
    let right=Infinity,bottom=Infinity;
    for(const q of entries) {
      if(q===p) continue;
      if(q.top>=p.top+p.height+point.gap-.1) bottom=Math.min(bottom,q.top);
      else if(p.top<q.top+q.height+point.gap-.1 && q.left>p.left) right=Math.min(right,q.left);
    }
    resizeItem(p);
    unpair(p.node);
    const s=p.node.style;
    s.removeProperty('--ep-extra');
    s.setProperty('--ep-col',(xs.indexOf(p.left)+1)+' / '+(isFinite(right)?xs.indexOf(right)+1:-1));
    s.setProperty('--ep-line',(ys.indexOf(p.top)+1)+' / '+(isFinite(bottom)?ys.indexOf(bottom)+1:-1));
    s.setProperty('--ep-after',isFinite(right)?'var(--ep-space)':'0px');
    s.setProperty('--ep-below',isFinite(bottom)?'var(--ep-space)':'0px');
  }
  if(area.matches('[data-editpage-rows],[data-editpage-region=header]')) pairRows(entries,point);
  // Keep keyboard navigation in reading order even after moving an item up.
  const ordered=entries.filter(p=>p.node.matches(item)).sort((a,b)=>a.top-b.top||a.left-b.left);
  if(area.hasAttribute('data-editpage-rows')) {
    for(const p of ordered) rowFor(area,{}).append(p.node);
  } else {
    for(const p of ordered) area.append(p.node);
  }
}
function put(root, el, target, point) {
  const host = findItem(root, target);
  if (target && (!container(host) || el.contains(host))) throw Error('Choose another region.');
  const area=container(host) || rows(root);
  unpair(el);
  for(const k of [...placement,'--ep-extra']) el.style.removeProperty(k);
  if(point?.rect) {
    el.style.removeProperty('--ep-x');
    el.style.removeProperty('--ep-width');
    arrange(area,[{...point.rect,node:el}],point);
    return;
  }
  if(area.hasAttribute('data-editpage-grid')) el.style.setProperty('--ep-extra','var(--ep-space)');
  const dest = container(host) || rowFor(area,point);
  const before = findItem(root, point?.before);
  el.style.removeProperty('--ep-x');
  el.style.removeProperty('--ep-width');
  if (!host && point?.x > 0) {
    el.style.setProperty('--ep-x',point.x+'px');
    el.style.setProperty('--ep-width',(parseFloat(el.style.width) || point.width || 120)+'px');
  }
  dest.insertBefore(el, before?.parentElement === dest ? before : null);
}

// Pages created by earlier EditPage versions used loose, sometimes absolutely
// positioned elements. Adopt just those elements on the first layout change.
function adopt(root, html) {
  if (!html.includes('data-editpage-id')) return html;
  const template = document.createElement('template');
  template.innerHTML = html;
  const elements = [...template.content.querySelectorAll(item)].filter(el => !editable(el.parentElement));
  for (const el of elements) {
    if (!editable(el)) continue;
    const markup = el.outerHTML;
    if (html.split(markup).length !== 2) throw Error('Could not safely match an older element in the page source.');
    html = html.replace(markup,'');
    const {editpageType:type, editpageId:id, editpageOptions:data} = el.dataset;
    const x = parseInt(el.style.left), y = parseInt(el.style.top);
    for (const child of [el,...el.querySelectorAll(item)]) {
      for (const prop of ['position','left','top','translate']) child.style.removeProperty(prop);
    }
    if (structural(type)) {
      const options = JSON.parse(data);
      if (type === 'sidebar') options.side = root.querySelector('[data-editpage-region=left]') ? 'right' : 'left';
      const shell = makeItem(type,options,id);
      if (type === 'sidebar') {
        const body = container(el);
        // The old disclosure's leading text is now a separate description.
        const legacy=document.createElement('div');
        if(options.body) linkedText(legacy,options.body);
        const description=legacy.innerHTML;
        if (!body.innerHTML.startsWith(description)) throw Error('Check the existing sidebar contents before converting it.');
        body.innerHTML = body.innerHTML.slice(description.length);
        shell.append(...body.childNodes);
      }
      dock(root,shell);
    } else put(root, el, '', Number.isFinite(x) ? {x,y} : null);
  }
  return html;
}

// Compact counterparts are ordinary editable elements with their own ID,
// text, styles, dimensions and placement. Only one version participates
// in layout at a time, so both can use normal editing and undo.
function compactCopy(el,label) {
  const copy=el.cloneNode(true);
  copy.dataset.epFor=el.dataset.editpageId;
  const keys=new Map();
  for(const child of [copy,...copy.querySelectorAll(item)]) {
    const id=child.dataset.editpageId;
    keys.set(id,crypto.randomUUID());
    child.dataset.editpageId=keys.get(id);
  }
  for(const child of copy.querySelectorAll('[data-ep-for]')) {
    child.dataset.epFor=keys.get(child.dataset.epFor)||child.dataset.epFor;
  }
  const options=JSON.parse(copy.dataset.editpageOptions);
  const type=copy.dataset.editpageType;
  if(label) {
    options.label=label;
    delete options.colorRuns;
    copy.replaceChildren(...component(type,options).childNodes);
    copy.removeAttribute('aria-label');
  }
  if(type==='divider' && options.orientation!=='vertical') {
    options.width=Math.min(32,options.width);
    copy.style.width=options.width+'px';
  } else if(['text','button','toggle','toolbar'].includes(type)) {
    delete options.width;delete options.height;
    copy.style.removeProperty('width');
    copy.style.removeProperty('min-height');
  }
  copy.dataset.editpageOptions=JSON.stringify(options);
  for(const k of [...placement,'--ep-extra']) copy.style.removeProperty(k);
  if(options.margins && options.margins!=='override') {
    const m=options.margins;
    copy.style.setProperty('--ep-before','calc('+m.left+'px - var(--ep-rail-edge))');
    copy.style.setProperty('--ep-after','calc('+m.right+'px - var(--ep-rail-edge))');
  }
  el.after(copy);
  return copy;
}
export function counterpart(el) {
  const children=directItems(el.parentElement);
  return el.hasAttribute('data-ep-for') ? children.find(n=>n.dataset.editpageId===el.dataset.epFor)
    : children.find(n=>n.dataset.epFor===el.dataset.editpageId);
}

export function migrateSidebar(panel) {
  const o=JSON.parse(panel.dataset.editpageOptions);
  const oldControl=panel.querySelector(':scope > [data-ep-collapse]');
  if(oldControl && !oldControl.querySelector('svg')) oldControl.replaceWith(component('sidebar',o).firstElementChild);
  // Preserve authored headings and descriptions as independent text boxes.
  for(const slot of panel.querySelectorAll(':scope > :is(strong,div):not([data-editpage-id]) > [data-editpage-text]')) {
    const label=slot.textContent;
    if(!label || label==='Sidebar' && slot.dataset.editpageText==='label' && !o.compactLabel) slot.parentElement.remove();
    else {
      const text=makeItem('text',{label,font:o.font,size:o.size,color:o.color,bold:o.bold??true,pageFont:o.pageFont},panel.dataset.editpageId+'-'+slot.dataset.editpageText);
      slot.parentElement.replaceWith(text);
      if(o.compactLabel && slot.dataset.editpageText==='label') compactCopy(text,o.compactLabel).dataset.editpageId=text.dataset.editpageId+'-compact';
    }
  }
  for(const el of directItems(panel)) {
    const m=JSON.parse(el.dataset.editpageOptions).margins;
    if(m && el.style.getPropertyValue('--ep-before')) {
      el.style.setProperty('--ep-after','calc('+(Number(m.right)||0)+'px - var(--ep-rail-edge))');
    }
    const compact=el.querySelector(':scope > [data-ep-compact]');
    if(!compact) continue;
    const label=compact.textContent;
    compact.remove();
    el.removeAttribute('aria-label');
    if(!counterpart(el)) compactCopy(el,label).dataset.editpageId=el.dataset.editpageId+'-compact';
  }
}

// Parse the editor-owned fragment in an inert template. Keep author HTML, scripts
// and template syntax as source strings instead of reserializing the document.
function openLayout(source) {
  const template = document.createElement('template');
  let original, prefix, suffix;
  const first = source.indexOf(start);
  if (first !== -1) {
    const a = source.indexOf(content,first);
    const b = source.indexOf(close,a);
    const last = source.indexOf(end,b);
    if (a < first || b < a || last < b) throw Error('The page layout markers are incomplete.');
    prefix = source.slice(0,first);
    suffix = source.slice(last+end.length);
    original = source.slice(a+content.length,b);
    template.innerHTML = source.slice(first+start.length,a)+content+source.slice(b+close.length,last);
  } else {
    const head = /<\/head\s*>/i.exec(source);
    const headEnd = head ? head.index + head[0].length : 0;
    const body = /<body\b(?:[^>"']|"[^"]*"|'[^']*')*>/i.exec(source.slice(headEnd));
    const a = headEnd + (body ? body.index + body[0].length : 0);
    const b = [...source.matchAll(/<\/body\s*>/gi)].at(-1)?.index ?? source.length;
    prefix = source.slice(0,a);
    suffix = source.slice(b);
    template.innerHTML = '<div data-editpage-layout><div data-editpage-main><div data-editpage-rows></div>'+content+'</div></div>';
    original = adopt(template.content.firstElementChild,source.slice(a,b));
    // Old translate rules must not move migrated controls across track edges.
    prefix = prefix.replace(/<style data-editpage-placement="[^"]*">\[data-editpage-id="[^"]+"\][^<]*<\/style>/g,'');
  }
  const root = template.content.firstElementChild;
  if (!root?.matches('[data-editpage-layout]') || !rows(root)) throw Error('The page layout is incomplete.');
  for(const panel of root.querySelectorAll('aside[data-editpage-id]')) migrateSidebar(panel);
  function save() {
    for(const copy of root.querySelectorAll('[data-ep-for]')) {
      const owner=findItem(root,copy.dataset.epFor);
      if(!owner) copy.remove();
      else if(owner.parentElement!==copy.parentElement) owner.after(copy);
    }
    // A divider follows the regular version until its compact version
    // is edited independently. Keep the same ID for undo and selection.
    for(const divider of root.querySelectorAll('aside > [data-editpage-type=divider]:not([data-ep-for])')) {
      const old=counterpart(divider);
      if(divider.hasAttribute('data-ep-full-only') || old && !old.hasAttribute('data-ep-auto')) continue;
      const copy=compactCopy(divider);
      copy.dataset.epAuto='';
      if(old) {
        copy.dataset.editpageId=old.dataset.editpageId;
        old.remove();
      }
    }
    prefix=prefix.replace(/<script data-ep-sidebar>[\s\S]*?<\/script>/g,'');
    if(root.querySelector('[data-ep-collapse],[data-ep-grip]')) {
      const runtime='<script data-ep-sidebar>('+installSidebars.toString()+')(document)</script>';
      prefix=/<\/head\s*>/i.test(prefix)?prefix.replace(/<\/head\s*>/i,match=>runtime+match):prefix+runtime;
    }
    for (const row of [...rows(root).children]) {
      if (row.childElementCount) continue;
      row.remove();
    }
    prefix=prefix.replace(/<style data-ep-icon-font>[^<]*<\/style>/g,'');
    if (!root.querySelector(item) && !root.querySelector('[data-ep-surface]')) return prefix.replace(sheet,'') + original + suffix;
    // An emptied region should accept its next item at the normal margin.
    for(const area of root.querySelectorAll('[data-editpage-grid]')) {
      if(area.querySelector(item)) continue;
      delete area.dataset.editpageGrid;
      for(const key of tracks) area.style.removeProperty(key);
      for(const label of area.children) for(const key of placement) label.style.removeProperty(key);
    }
    root.toggleAttribute('data-ep-fixed',!responsive(source));
    prepareMobile(root);
    if(responsive(source) && !/<meta\b[^>]*\bname\s*=\s*["']?viewport\b/i.test(prefix)) {
      prefix=/<\/head\s*>/i.test(prefix)?prefix.replace(/<\/head\s*>/i,viewport+'$&'):prefix+viewport;
    }
    const style = '<style data-editpage-layout-style>'+layoutCSS+'</style>';
    if (sheet.test(prefix)) prefix = prefix.replace(sheet,()=>style);
    else if (/<\/head\s*>/i.test(prefix)) prefix = prefix.replace(/<\/head\s*>/i,match=>style+match);
    else prefix += style;
    const font=iconStyles(root.textContent);
    if(font) prefix=prefix.replace(sheet,match=>match+'<style data-ep-icon-font>'+font+'</style>');
    return prefix + start + root.outerHTML.replace(content,()=>content+original+close) + end + suffix;
  }
  return {root,save};
}

export function setPageEnd(source,height) {
  const {root,save}=openLayout(source);
  const main=root.querySelector('[data-editpage-main]');
  let surface=main.querySelector(':scope > [data-ep-surface]');
  if(!height) {
    if(surface) surface.replaceWith(...surface.childNodes);
  } else {
    if(!surface) {
      surface=document.createElement('div');
      surface.append(...main.childNodes);
      main.append(surface);
    }
    surface.dataset.epSurface=height;
    surface.style.setProperty('--ep-end',height+'px');
  }
  return save();
}

function keepChildren(old, next) {
  if(old.dataset.epMobile) next.dataset.epMobile=old.dataset.epMobile;
  copyProperties(old,next,[...placement,'--ep-extra']);
  if(old.hasAttribute('data-ep-pair') && old.style.width===next.style.width) {
    next.dataset.epPair='';
    copyProperties(old,next,['--ep-side','--ep-inset','--ep-half']);
  }
  if(old.hasAttribute('data-ep-full-only')) next.dataset.epFullOnly='';
  if(old.hasAttribute('data-ep-for')) next.dataset.epFor=old.dataset.epFor;
  if(old.hasAttribute('data-ep-small-grid')) {
    next.dataset.epSmallGrid='';
    copyProperties(old,next,['--ep-small-columns','--ep-small-lines']);
  }
  const oldArea=container(old), newArea=container(next);
  if(oldArea?.hasAttribute('data-editpage-grid') && newArea) {
    newArea.dataset.editpageGrid='';
    copyProperties(oldArea,newArea,tracks);
    for(const child of newArea.children) {
      const previous=[...oldArea.children].find(n=>!n.matches(item) && n.tagName===child.tagName);
      if(previous) copyProperties(previous,child,placement);
    }
  }
  const type = old.dataset.editpageType;
  if(type==='sidebar') {
    next.append(...[...old.childNodes].filter(n=>!n.matches?.('[data-ep-collapse],[data-ep-grip]')));
  } else if (structural(type)) {
    const defaults = component(type,JSON.parse(old.dataset.editpageOptions));
    const count = defaults.childElementCount;
    // Preserve controls and any custom HTML after the generated label/description.
    next.append(...[...old.childNodes].slice(count));
  }
  if (type === 'window') next.append(...old.childNodes);
  if (type === 'toggle') {
    const oldOptions = JSON.parse(old.dataset.editpageOptions);
    const body = container(old), dest = container(next);
    if (!body || !dest) throw Error('This toggle list is missing its contents.');
    const description = body.querySelector(':scope > [data-editpage-description]');
    if (description) description.remove();
    else if(oldOptions.body) {
      // Earlier drafts stored the description as loose text before the controls.
      const original=document.createElement('div');
      linkedText(original,oldOptions.body);
      if(!body.innerHTML.startsWith(original.innerHTML)) throw Error('Check this list’s custom contents before editing it.');
      body.innerHTML=body.innerHTML.slice(original.innerHTML.length);
    }
    dest.append(...body.childNodes);
  }
  for (const name of ['--ep-x','--ep-width']) {
    const value = name === '--ep-width' && next.style.width || old.style.getPropertyValue(name);
    if (value) next.style.setProperty(name,value);
  }
}

export function restyleItems(root, previous, theme) {
  for (const el of root.querySelectorAll(item)) {
    const type = el.dataset.editpageType;
    if (!editable(el)) continue;
    const old = JSON.parse(el.dataset.editpageOptions);
    const options = styledOptions(theme,type,old,choices(previous,type,old));
    restyle(el,type,options);
    el.dataset.editpageOptions = JSON.stringify(options);
    phoneStyle(el,theme);
  }
}
export function restyleLayout(source, previous, theme) {
  if (!source.includes('data-editpage-options')) return source;
  const {root,save} = openLayout(source);
  restyleItems(root, previous, theme);
  return save();
}

export function mobileLayout(source,changes) {
  const {root,save}=openLayout(source);
  for(const [id,values] of changes) {
    const el=findItem(root,id);
    if(!el) throw Error('Reopen the page to edit this element.');
    if(values) el.dataset.epMobile=JSON.stringify(values);
    else delete el.dataset.epMobile;
  }
  return save();
}

export function updateLayout(source, {type,id,ids=[id],plans,options,target='',point,phoneRank,remove=false,move=false,variant=false}) {
  const {root,save} = openLayout(source);
  const nodes=ids.map(key=>findItem(root,key));
  const [old]=nodes;
  if(nodes.some((node,i)=>ids[i] && !node)) throw Error('The selected element could not be found. Reopen the page.');
  if(!variant) for(const node of nodes) node?.removeAttribute('data-ep-auto');
  if(variant) {
    const copy=counterpart(old) || compactCopy(old);
    return {source:save(),id:copy.dataset.editpageId,element:copy};
  }
  if (remove) {
    for(const node of nodes) {
      if(node.hasAttribute('data-ep-for')) {
        const owner=counterpart(node);
        if(owner) owner.dataset.epFullOnly='';
        node.remove();
        continue;
      }
      // Removing a container keeps its nested controls on the page.
      const body = container(node);
      if (body) for (const child of directItems(body)) if(!child.hasAttribute('data-ep-for')) put(root,child,'');
      node.remove();
    }
    return {source:save()};
  }
  if(plans) {
    // Mutate one inert layout and save once, including cross-region moves.
    const selected=new Map(nodes.map(node=>[node.dataset.editpageId,node]));
    const regions=plans.map(plan=>{
      const host=findItem(root,plan.target);
      if(plan.target && (!container(host) || nodes.some(node=>node.contains(host)))) throw Error('Choose another region.');
      const area=container(host) || rows(root);
      const placements=plan.placements.map(p=>{
        const node=selected.get(p.id);
        if(!node || structural(node.dataset.editpageType)) throw Error('Select movable elements.');
        if(node.hasAttribute('data-ep-for') && parentId(node)!==plan.target) throw Error('Move the expanded version to change regions.');
        node.style.removeProperty('--ep-x');
        node.style.removeProperty('--ep-width');
        return {...p,node};
      });
      arrange(area,placements,plan);
      return area;
    });
    return {source:save(),ids,regions};
  }
  if(old?.hasAttribute('data-ep-for') && parentId(old)!==target) throw Error('Move the expanded version to change regions.');
  if (move) {
    if (!structural(old.dataset.editpageType)) put(root,old,target,point);
    return {source:save(),id,element:old};
  }
  const el = makeItem(type,options,id || crypto.randomUUID());
  if (old) keepChildren(old,el);
  else if(Number.isInteger(phoneRank)) el.dataset.epMobile=JSON.stringify({rank:phoneRank});
  if (structural(type)) {
    old?.remove();
    dock(root,el);
  } else if (old && !point && parentId(old) === target) old.replaceWith(el);
  else {
    put(root,el,target,point);
    old?.remove();
  }
  return {source:save(),id:el.dataset.editpageId,element:el};
}
