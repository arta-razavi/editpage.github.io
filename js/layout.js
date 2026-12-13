import {choices, styledOptions} from './theme.js?v=inline1';
import {component, disclosureCSS, names, restyle, linkedText} from './components.js?v=inline1';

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
const layoutCSS = `
body:has(> [data-editpage-layout]) {margin:0}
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
@container (max-width:480px) {
  [data-editpage-row] > [data-editpage-id] {--ep-indent:0px}
}
` + disclosureCSS;

const start = '<!--editpage:layout-->', end = '<!--editpage:/layout-->';
const content = '<!--editpage:content-->', close = '<!--editpage:/content-->';
const sheet = /<style data-editpage-layout-style>[^<]*<\/style>/;
const rows = root => root.querySelector('[data-editpage-rows]');
const directItems = parent => [...parent.children].filter(n => n.matches(item));

function makeItem(type,options,id) {
  const el = component(type, options);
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
  else root.append(el);
}
function rowFor(root, point) {
  const list = rows(root);
  if (!point && list.lastElementChild) return list.lastElementChild;
  if (point?.row != null && list.children[point.row]) return list.children[point.row];
  const row = document.createElement('div');
  row.dataset.editpageRow = '';
  if (point?.y > 0) row.style.setProperty('--ep-y',point.y+'px');
  list.insertBefore(row,list.children[point?.beforeRow] || null);
  return row;
}
function put(root, el, target, point) {
  const host = findItem(root, target);
  if (target && (!container(host) || el.contains(host))) throw Error('Choose another region.');
  const dest = container(host) || rowFor(root,point);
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
  function save() {
    for (const row of [...rows(root).children]) {
      if (row.childElementCount) continue;
      row.remove();
    }
    if (!root.querySelector(item)) return prefix.replace(sheet,'') + original + suffix;
    const style = '<style data-editpage-layout-style>'+layoutCSS+'</style>';
    if (sheet.test(prefix)) prefix = prefix.replace(sheet,()=>style);
    else if (/<\/head\s*>/i.test(prefix)) prefix = prefix.replace(/<\/head\s*>/i,match=>style+match);
    else prefix += style;
    return prefix + start + root.outerHTML.replace(content,()=>content+original+close) + end + suffix;
  }
  return {root,save};
}

function keepChildren(old, next) {
  const type = old.dataset.editpageType;
  if (structural(type)) {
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
  }
}
export function restyleLayout(source, previous, theme) {
  if (!source.includes('data-editpage-options')) return source;
  const {root,save} = openLayout(source);
  restyleItems(root, previous, theme);
  return save();
}

export function updateLayout(source, {type,id,options,target='',point,remove=false,move=false}) {
  const {root,save} = openLayout(source);
  const old = findItem(root,id);
  if (id && !old) throw Error('The selected element could not be found. Reopen the page.');
  if (remove) {
    // Removing a shell should never silently delete the controls it contains.
    const body = container(old);
    if (body) for (const child of directItems(body)) put(root,child,'');
    old.remove();
    return {source:save()};
  }
  if (move) {
    if (!structural(old.dataset.editpageType)) put(root,old,target,point);
    return {source:save(),id};
  }
  const el = makeItem(type,options,id || crypto.randomUUID());
  if (old) keepChildren(old,el);
  if (structural(type)) {
    old?.remove();
    dock(root,el);
  } else if (old && parentId(old) === target) old.replaceWith(el);
  else {
    put(root,el,target,point);
    old?.remove();
  }
  return {source:save(),id:el.dataset.editpageId,element:el};
}
