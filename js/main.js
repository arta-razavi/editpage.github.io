import {installSidebars} from './sidebar.js?v=icononly1';
import './dropdowns.js?v=menus1';
import {installIcons} from './icons.js?v=menus1';
import {editColours} from './textColours.js';
import {presetEditor} from './presetEditor.js';
import {recolour,swatches} from './textColours.js';
import {installPageEnd,pageScroller} from './scrolling.js?v=static1';
import {pagesRoot, scriptedPreview} from './preview.js?v=preview1';
import {mobileOptions, mobilePeers, mobileRanks, mobileDrop, phoneResize, prepareMobile} from './mobile.js?v=icons1';
import {pageHistory} from './history.js?v=insert1';
import {hitTest,roots} from './selection.js?v=icononly1';
import {toolbar,mobileToolbar} from './toolbar.js?v=icononly1';
import {editText, editingCSS, labelIndex, settings, textSelection} from './inline.js?v=icononly1';
import {starterFiles,pushStarter} from './starter.js';
import {choices, themeCSS, styledOptions, readTheme, writeTheme, themeControls} from './theme.js?v=rail1';
import {enableMovement, enableResize, dropAt, splitPair, phoneAddition} from './move.js?v=icononly1';
import {component, labels, restyle, names, disclosureCSS, labelCSS} from './components.js?v=icononly1';
import {counterpart, migrateSidebar, setPageEnd, container, editable, findItem, layoutCSS, parentId, structural, restyleItems, restyleLayout, updateLayout, mobileLayout, setResponsive, responsive, upgradeDraft, needsMobile} from './layout.js?v=icononly1';
import {blankPage, folder, isHtml, pagePath, restorePages} from './pages.js?v=insert1';

let toggleSidebar;
installIcons(document);
const $ = (s) => document.querySelector(s);
const API = 'https://api.github.com';
const S = { owner: '', repo: '', branch: '', token: '', tree: [], entries: new Map(), cache: new Map(), page: null, items: [],
  get sel(){return this.items.length===1?this.items[0]:null;},
  sid: crypto.randomUUID() };
let publicRoot = null;
const preview=scriptedPreview($('#canvas'));
const mode=$('#mode'),select=$('#select'),scripts=$('#scripts');
let readyTimer;
let connectedDocument;
const frame = $('#frame'), hov = $('#hov'), pick = $('#pick');
let feedbackTimer;
function say(msg,bad=false) {
  const el=$('#feedback');
  el.textContent=msg;el.hidden=!msg;
  el.classList.toggle('bad',bad);
  clearTimeout(feedbackTimer);
  feedbackTimer=setTimeout(()=>el.hidden=true,bad?8000:3500);
}
function statusDot() {
  const dot=$('#status');
  dot.hidden=!S.page;
  const state=select.checked?'Editing':'Preview';
  if(dot.dataset.state===state.toLowerCase()) return;
  dot.dataset.state=state.toLowerCase();
  $('#status-text').textContent=state;
  dot.setAttribute('aria-label',state);
}
const enc = (p) => p.split('/').map(encodeURIComponent).join('/');
sessionStorage.removeItem('ep-token'); // v0 stored it; it now lives in memory only

const swReady = ('serviceWorker' in navigator && !location.pathname.includes('/__p/'))
  ? navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready)
  : Promise.reject(new Error('Preview needs a browser with service workers, and cannot run inside another preview.'));
swReady.catch(() => {});

// ---------- GitHub ----------
async function gh(path,token=S.token) {
  const headers = { Accept: 'application/vnd.github+json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const r = await fetch(API + path, { headers });
  if (!r.ok) {
    const why = { 401: 'GitHub rejected the token.', 404: 'Repository not found, or the token cannot access it.', 403: 'GitHub refused the request. You may have hit the rate limit; adding a token raises it.' };
    throw Object.assign(new Error(why[r.status] || 'GitHub error ' + r.status), {status:r.status});
  }
  return r.json();
}

function parseRepo(v) {
  const input = v.trim();
  let url;
  try { url = new URL(input.includes('://') ? input : 'https://' + input); }
  catch { return null; }
  if (/^https?:$/.test(url.protocol) && /^[a-z0-9-]+\.github\.io$/i.test(url.hostname) && !url.port && !url.username && !url.password) {
    const owner = url.hostname.split('.')[0];
    const first = url.pathname.split('/')[1];
    const repo = first && !/\.html?$/i.test(first) ? first : url.hostname;
    return { owner, repo };
  }
  const m = input.replace(/\/$/, '').replace(/\.git$/, '').match(/^(?:(?:https?:\/\/)?github\.com\/)?([\w.-]+)\/([\w.-]+)$/i);
  return m ? { owner: m[1], repo: m[2] } : null;
}

// Raw bytes of a repo file. Public repos use raw.githubusercontent.com, which does not count against the API limit.
async function originalBytes(path) {
  const node = S.entries.get(path);
  const cache = S.cache;
  if (!node?.sha) return null;
  if (!cache.has(path)) {
    const r = S.token
      ? await fetch(`${API}/repos/${S.owner}/${S.repo}/git/blobs/${node.sha}`, { headers: { Accept: 'application/vnd.github.raw+json', Authorization: 'Bearer ' + S.token } })
      : await fetch(`https://raw.githubusercontent.com/${S.owner}/${S.repo}/${S.branch}/${enc(path)}`);
    if (!r.ok) return null;
    cache.set(path, await r.arrayBuffer());
  }
  return cache.get(path);
}

function draftKey(path) {
  const sha = S.entries.get(path)?.sha;
  return JSON.stringify(['EditPage', S.owner, S.repo, S.branch, path, sha]);
}
function draft(path) {
  return path && localStorage.getItem(draftKey(path));
}
async function bytes(path) {
  const saved = isHtml(path) && draft(path);
  return saved ? new TextEncoder().encode(saved).buffer : originalBytes(path);
}

// The service worker asks for files here whenever the preview requests one.
navigator.serviceWorker?.addEventListener('message', async (e) => {
  const port = e.ports[0];
  if (!port || e.source!==navigator.serviceWorker.controller) return;
  try {
    const b = e.data.sid === S.sid ? await bytes(e.data.path) : null;
    const copy = b && b.slice(0);
    port.postMessage(copy, copy ? [copy] : []);
  } catch { port.postMessage(null); }
});

// Fullscreen is a view change only. Keep the current iframe and draft alive.
const fullButton=$('#fullscreen'),topbar=$('.topbar');
function fullView(active) {
  document.documentElement.classList.toggle('fullscreen',active);
  fullButton.setAttribute('aria-pressed',String(active));
  fullButton.title=active?'Exit full screen (Esc)':'Enter full screen';
  fullButton.setAttribute('aria-label',active?'Exit full screen':'Enter full screen');
}
document.addEventListener('fullscreenchange',()=>fullView(document.fullscreenElement===document.documentElement));
fullButton.onclick=async()=>{
  if(document.fullscreenElement) {
    await document.exitFullscreen();
  } else if(document.documentElement.classList.contains('fullscreen')) {
    fullView(false);
  } else {
    // Embedded browsers may only allow the editor to fill the current tab.
    try { await document.documentElement.requestFullscreen(); }
    catch { fullView(true); }
  }
};
function viewKey(event) {
  if(event.key==='Tab') topbar.classList.add('keyboard');
  if(event.key==='Escape' && !document.fullscreenElement && !topbar.querySelector(':popover-open')) fullView(false);
}
document.addEventListener('keydown',viewKey);
document.addEventListener('pointermove',()=>topbar.classList.remove('keyboard'));

// ---------- Preview ----------
function stopPreview() {
  preview.stop();
  frame.inert=false;
}
function modeLabel() {
  mode.disabled=!S.page || !connectedDocument;
  const editing=select.checked;
  mode.setAttribute('aria-pressed',String(!editing));
  mode.querySelector('span').textContent=editing?'Preview':'Edit';
  mode.title=editing?(scripts.checked?'Preview with scripts in isolation':'Preview without scripts'):'Return to editing';
}
let removePageEnd;
function savePageEnd(height) {
  try {
    const source=sourceText();
    storeDraft(setPageEnd(source,height),source);
    return true;
  } catch(error) {
    say(error.message,true);
    return false;
  }
}
function syncMode() {
  removePageEnd?.();
  removePageEnd=null;
  stopPreview();
  modeLabel();
  const doc=frame.contentDocument;
  if(!doc || doc!==connectedDocument) return;
  const sheet=doc.querySelector('style[data-editpage-transient]');
  if(!sheet) return;
  sheet.disabled=!select.checked;
  if(select.checked) removePageEnd=installPageEnd(doc,savePageEnd);
  // Ordinary pages keep local navigation between drafts. Only opt into
  // a separate scripting context on an explicit switch to Preview.
  if(select.checked || !scripts.checked || !S.page) return;
  try {
    const source=sourceText();
    if(!doc.querySelector('script,iframe,object,embed') &&
       !/\son[a-z]+\s*=|javascript\s*:/i.test(source)) return;
    preview.start(upgradeDraft(source),publicRoot,S.page);
    frame.inert=true;
  } catch(error) {
    stopPreview();
    say('Could not start the interactive preview. '+error.message,true);
  }
}
function setEditing(editing) {
  frame.contentDocument?.activeElement?.blur();
  select.checked=editing;
  selectItem(null);
  syncMode();
  hov.hidden=true;
  redraw();
}
mode.onclick=()=>setEditing(!select.checked);
select.onchange=()=>setEditing(select.checked);
scripts.onchange=syncMode;

async function open(path,hash='') {
  stopPreview();
  connectedDocument=null;
  mode.disabled=true;
  try { await swReady; } catch (e) { return say(e.message, true); }
  selectItem(null);
  S.page = path; mark();
  await loadTheme(path);
  if(S.page!==path)return;
  say('');
  const previewURL = new URL(`__p/${S.sid}.0/${enc(path)}`, document.baseURI).href;
  const previousDocument = frame.contentDocument;
  clearInterval(readyTimer);
  frame.src = previewURL+hash;
  readyTimer = setInterval(() => {
    const doc = frame.contentDocument;
    if (doc && doc !== previousDocument && doc.URL === previewURL+hash && doc.readyState !== 'loading') connectPreview();
  }, 120);
  frame.hidden = false;
  $('#empty').hidden = true;
}

function mark() {
  modeLabel();
  changes.refresh();
  $('#export').disabled = !draft(S.page);
  $('#push').disabled = !draft(S.page);
  statusDot();
  document.querySelectorAll('#tree button,#pages button').forEach((b) => (b.dataset.path === S.page ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
}

const guides=$('#guides');
// Never feed a visual shift back into the next pointer hit test. Transient
// styles disappear on cancellation, leave, drop or a change of destination.
let insertionPreview;
function clearPreview() {
  insertionPreview?.remove();
  insertionPreview=null;
}
function previewInsertion(shifts) {
  const doc=frame.contentDocument;
  insertionPreview=doc.createElement('style');
  insertionPreview.dataset.epInsertion='';
  insertionPreview.textContent=shifts.map(({from,to})=>{
    const selector='[data-editpage-id="'+CSS.escape(from.id)+'"]';
    const dx=to.left-from.left,dy=to.top-from.top;
    const shift='translate('+dx+'px,'+dy+'px) scaleX('+to.width/from.width+')';
    let rule=selector+'{transform-origin:0 0!important;transform:'+shift+'!important}';
    // The grid already anchors the two halves of a balanced row.
    if(to.resize) rule+='html [data-editpage-layout] '+selector+'[data-ep-pair]{width:'+to.width+'px!important;transform:none!important}';
    return rule;
  }).join('\n');
  doc.head.append(insertionPreview);
}
function showGuides(drop,resizing=false) {
  clearPreview();
  guides.replaceChildren();
  guides.hidden=!drop;
  pick.classList.toggle('adjusting',!!drop);
  multi.hidden=!!drop;
  hov.hidden=true;
  if(!drop) return;
  Object.assign(guides.style,{left:frame.offsetLeft+'px',top:frame.offsetTop+'px',
    width:frame.clientWidth+'px',height:frame.clientHeight+'px'});
  const {left,top,width,height}=drop.guide;
  function draw(className,x,y,w,h) {
    const div=document.createElement('div');
    div.className=className;
    Object.assign(div.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'});
    guides.append(div);
    return div;
  }
  if(drop.shifts?.length) previewInsertion(drop.shifts);
  for(const r of drop.ghosts || [drop.guide]) {
    draw(drop.shifts?'ghost inserting':'ghost',r.left,r.top,r.width,r.height);
  }
  for(const {axis,coordinate,from,to,spacing,margin} of drop.lines) {
    if(to<=from) continue;
    const vertical=axis==='left';
    draw('rule '+(vertical?'vertical':'horizontal')+(spacing?' measure':''),
      vertical?coordinate:from,vertical?from:coordinate,vertical?1:to-from,vertical?to-from:1);
    if(margin && !vertical) {
      const x=Math.max(1,Math.min(frame.clientWidth-35,(from+to)/2-17));
      const y=coordinate>25?coordinate-22:coordinate+4;
      draw('margin-label',x,y,34,16).textContent=Math.round(to-from);
    }
  }
  if(resizing) {
    const x=Math.max(2,Math.min(frame.clientWidth-92,left+(width-90)/2));
    const y=top+height+36<frame.clientHeight?top+height+10:Math.max(2,top-32);
    draw('size-label',x,y,90,22).textContent=Math.round(width)+' × '+Math.round(height);
  }
}
const auto=$('#responsive');
const phoneMode=()=>auto.checked && $('.seg [aria-pressed=true]').dataset.w==='390px';
function syncPreview() {
  $('#mobile-tip').hidden=!phoneMode();
  if(!S.page) return;
  const doc=frame.contentDocument;
  if(!doc) return;
  doc.documentElement.toggleAttribute('data-ep-desktop',!phoneMode());
  const layout=doc.querySelector('[data-editpage-layout]');
  if(layout) {
    layout.toggleAttribute('data-ep-fixed',!auto.checked);
    const sheet=doc.querySelector('style[data-editpage-layout-style]');
    if(sheet && sheet.textContent!==layoutCSS) sheet.textContent=layoutCSS;
    prepareMobile(layout);
    if(phoneMode() && S.items.some(el=>el.closest('[data-editpage-type=sidebar]'))) {
      const menu=layout.querySelector('[data-ep-menu]');
      if(menu) menu.open=true;
    }
  }
  if(S.items.length) selectMany(S.items,selectedIndex);
  redraw();
}
$('#upgrade').onclick=()=>{
  try {
    const source=sourceText();
    storeDraft(upgradeDraft(source),source);
    syncPreview();
    syncMode();
  } catch(error) {say(error.message,true);}
};
auto.onchange=()=>{
  if(!S.page) return;
  try {
    const source=sourceText();
    storeDraft(setResponsive(source,auto.checked),source);
    syncPreview();
    syncMode();
  } catch(error) {auto.checked=!auto.checked;say(error.message,true);}
};
function savePhone(updates) {
  try {
    const source=sourceText();
    const changes=updates.map(([el,values])=>[el.dataset.editpageId,values]);
    storeDraft(writeTheme(mobileLayout(source,changes),pageTheme,true),source);
    for(const [el,values] of updates) {
      if(values) el.dataset.epMobile=JSON.stringify(values);
      else delete el.dataset.epMobile;
    }
    syncPreview();
  } catch(error) {say(error.message,true);}
}
function adjustPhone(el,patch) {
  savePhone([[el,{...mobileOptions(el),...patch}]]);
}
function reorderPhone(items,index) {
  const family=mobilePeers(items[0]);
  const peers=family.filter(node=>!items.includes(node));
  const ranks=mobileRanks(peers,index,items.length);
  const moving=family.filter(node=>items.includes(node));
  const ordered=[...peers.slice(0,index),...moving,...peers.slice(index)];
  if(ordered.every((node,i)=>node===family[i])) return;
  savePhone(moving.map((el,i)=>[el,{...mobileOptions(el),rank:ranks[i]}]));
  items[0].scrollIntoView({block:'nearest'});
}
const cancelResize=enableResize(pick,{
  resize:(...args)=>phoneMode() && phoneResize(...args),
  selected:()=>S.sel,guide:showGuides,redraw,
  save(el,edge,drop) {
    if(phoneMode()) {
      const patch={};
      if(/[ew]/.test(edge)) {
        patch.width=drop.guide.width;
        if(mobileOptions(el).align==='fill') patch.align='left';
      }
      if(edge.includes('s')) patch.height=drop.guide.height;
      adjustPhone(el,patch);
      return;
    }
    const options=settings(el);
    if(/[ew]/.test(edge)) options.width=drop.guide.width;
    if(/[ns]/.test(edge)) options.height=drop.guide.height;
    saveLayout({type:el.dataset.editpageType,id:el.dataset.editpageId,options,...drop});
  }
});
const escapeResize=e=>{if(e.key==='Escape') cancelResize();};
document.addEventListener('keydown',escapeResize);

function outline(div, rect) {
  if (!rect || !$('#select').checked || !rect.width || !rect.height) {div.hidden = true; return;}
  Object.assign(div.style, {left:frame.offsetLeft+rect.left+'px',top:frame.offsetTop+rect.top+'px',
    width:rect.width+'px',height:rect.height+'px'});
  div.hidden=false;
}
function place(div, el) {
  if (!el?.isConnected || !editable(el)) {div.hidden=true;return;}
  const r=el.getBoundingClientRect();
  div.style.borderRadius=el.ownerDocument.defaultView.getComputedStyle(el).borderRadius;
  if(div===pick) {
    const type=el.dataset.editpageType;
    div.classList.toggle('resizable',!structural(type) && !el.querySelector('[data-ep-editor]'));
    div.classList.toggle('phone',phoneMode());
    div.classList.toggle('right',phoneMode() && mobileOptions(el).align==='right');
    const divider=type==='divider';
    div.classList.toggle('compact',!divider && (r.width<46||r.height<28));
    // Keep thin lines draggable along their centre. Thickness has its own field.
    const ends=el.getAttribute('aria-orientation')==='vertical'?'ns':'ew';
    for(const handle of div.querySelectorAll('[data-edge]')) {
      handle.hidden=divider && (handle.dataset.edge.length!==1 || !ends.includes(handle.dataset.edge));
    }
  }
  const parent=el.parentElement.closest('[data-editpage-main],[data-editpage-region],[data-editpage-type=window],[data-editpage-type=toggle]');
  if (!parent) return outline(div,r);
  const bounds=parent.getBoundingClientRect();
  const left=Math.max(r.left,bounds.left), top=Math.max(r.top,bounds.top);
  outline(div,{left,top,width:Math.max(0,Math.min(r.right,bounds.right)-left),
    height:Math.max(0,Math.min(r.bottom,bounds.bottom)-top)});
}
const multi=$('#multi'),band=$('#marquee');
function showSelection(items,rect) {
  multi.replaceChildren();
  outline(band,rect);
  pick.hidden=hov.hidden=true;
  for(const el of items) {
    const marker=document.createElement('div');
    marker.className='ov member';
    multi.append(marker);
    place(marker,el);
  }
}
function redraw() {
  showSelection(S.items.length>1?S.items:[]);
  if(S.sel) place(pick,S.sel);
}
function selectItem(el,index=0) {
  selectMany(el?[el]:[],index);
}
function selectMany(items,index=0) {
  S.items=items;
  selectedIndex=index;
  statusDot();
  if(S.sel) editSelection(S.sel,index);
  else {
    clearTool();
    if(items.length) {
      const count=document.createElement('span');
      count.className='selection-count';
      count.textContent=items.length+' selected';
      count.setAttribute('role','status');
      const remove=document.createElement('button');
      remove.className='delete-selection';
      remove.type='button';
      remove.textContent='Delete';
      remove.title='Delete selected elements';
      remove.onclick=removeSelection;
      properties.append(count);
      if(items.length===2 && !phoneMode() && parentId(items[0])===parentId(items[1]) &&
         (!parentId(items[0]) || editable(items[0].parentElement)?.dataset.editpageType==='header')) {
        const split=document.createElement('button');
        split.className='split-pair';
        split.textContent='Side by side';
        split.title='Equal widths with a centred gap';
        split.onclick=()=>{
          const plan=splitPair(items);
          if(!plan) return say('Choose a row with room across the page.');
          saveLayout({ids:items.map(el=>el.dataset.editpageId),plans:[plan]});
        };
        properties.append(split);
      }
      properties.append(remove);
    }
  }
  redraw();
}
function removeSelection() {
  if(!$('#select').checked || !S.items.length ||
     S.items.some(el=>!el.isConnected || el.ownerDocument!==frame.contentDocument)) return;
  saveLayout({ids:S.items.map(el=>el.dataset.editpageId),remove:true});
}
function selectionKey(event) {
  if(event.repeat || event.isComposing || event.defaultPrevented || event.ctrlKey || event.metaKey ||
     event.altKey || !$('#select').checked || !S.items.length || event.target.isContentEditable ||
     event.target.closest?.('input,textarea,select,[role=textbox]')) return;
  if(event.key==='Escape' && S.items.length>1 && guides.hidden && band.hidden) selectItem(null);
  if(event.key==='Delete') {
    event.preventDefault();
    removeSelection();
  }
}
document.addEventListener('keydown',selectionKey);

// Runs on every page load in the preview. The preview is same-origin, so the editor reads its DOM directly
// and draws its outlines in its own overlay, leaving the site's own markup untouched.
function connectPreview() {
  let doc, base;
  try { doc = frame.contentDocument; base = new URL('__p/', document.baseURI).pathname; } catch { return; }
  if (!doc?.body || connectedDocument === doc || !doc.URL.startsWith(new URL('__p/'+S.sid+'.0/', document.baseURI).href)) return;
  clearInterval(readyTimer);
  connectedDocument = doc;
  toggleSidebar=installSidebars(doc,redraw);
  for(const panel of doc.querySelectorAll('aside[data-editpage-id][data-editpage-options]')) migrateSidebar(panel);
  if(!doc.querySelector('style[data-ep-icon-library]')) installIcons(doc);
  const movementStyles=doc.createElement('style');
  movementStyles.dataset.editpageTransient='';
  movementStyles.textContent=editingCSS;
  doc.head.append(movementStyles);
  movementStyles.disabled=!$('#select').checked;
  const rest = decodeURIComponent(frame.contentWindow.location.pathname.slice(base.length));
  const page = rest.slice(rest.indexOf('/') + 1);
  const previous=S.page;
  S.page = !page || page.endsWith('/') ? page + 'index.html' : page;
  selectItem(null); mark();
  auto.checked=responsive(draft(S.page) || (S.cache.has(S.page)?sourceText():''));
  syncPreview();
  doc.addEventListener('toggle',e=>{
    if(e.target.hasAttribute('data-ep-collapse')) {
      const sidebar=editable(e.target);
      if(sidebar?.contains(S.sel) && sidebar!==S.sel && !S.sel.getClientRects().length) {
        selectItem(counterpart(S.sel)||sidebar);
      }
      redraw();
    }
    if(e.target.hasAttribute('data-ep-menu')) {
      if(!e.target.open && S.items.some(n=>n.closest('[data-editpage-type=sidebar]'))) selectItem(null);
      redraw();
    }
  },true);
  if(previous!==S.page) loadTheme(S.page).catch(err=>say(err.message,true));
  say('');
  doc.addEventListener('keydown',viewKey);
  doc.addEventListener('keydown',changes.shortcut);
  doc.addEventListener('keydown',selectionKey);
  doc.addEventListener('keydown',escapeResize);
  doc.addEventListener('mouseover',e=>{
    const el=editable(e.target);
    place(hov,guides.hidden && band.hidden && !S.items.includes(el)?el:null);
  },true);
  doc.addEventListener('mouseleave', () => { hov.hidden = true; });
  doc.addEventListener('scroll', redraw, true);
  enableMovement(doc,{
    clearPreview,
    enabled:()=>$('#select').checked,
    selected:()=>S.items,select:selectMany,marquee:showSelection,redraw,guide:showGuides,
    phoneDrop:(items,y)=>phoneMode() ? mobileDrop(items,y) || false : undefined,
    save(items,drop) {
      if(phoneMode()) return reorderPhone(items,drop.index);
      const ids=items.map(el=>el.dataset.editpageId);
      if(items.length>1) saveLayout({ids,plans:drop.plans});
      else saveLayout({...drop,id:ids[0],move:true});
    }
  });
  doc.addEventListener('keydown',formatShortcut);
  doc.addEventListener('click', (e) => {
    if (!$('#select').checked || e.target.closest('[data-ep-menu],[data-ep-end],[data-ep-collapse],[data-ep-grip]')) return;
    if (e.ctrlKey || e.metaKey) {
      const link=e.target.closest('a[href]'),summary=e.target.closest('summary');
      if(link) {
        e.preventDefault();
        follow(link);
      } else if(summary?.parentElement.matches('details')) {
        e.preventDefault();
        summary.parentElement.open=!summary.parentElement.open;
        redraw();
      }
      return;
    }
    const {el,border}=hitTest(e);
    if(e.target.isContentEditable && (!border || !doc.getSelection().isCollapsed || e.shiftKey)) {
      if(e.target.closest('a,summary')) e.preventDefault();
      return;
    }
    e.preventDefault(); e.stopPropagation();
    if(e.shiftKey && el && !structural(el.dataset.editpageType)) {
      const items=S.items.filter(n=>!structural(n.dataset.editpageType));
      const next=items.includes(el)?items.filter(n=>n!==el):roots([...items,el]);
      selectMany(next);
      return;
    }
    if(border) {
      if(doc.activeElement?.isContentEditable) doc.activeElement.blur();
      selectItem(el);
      return;
    }
    selectItem(el,labelIndex(el,e.target));
  }, true);
  doc.addEventListener('dblclick',e=>{
    if(!$('#select').checked || e.ctrlKey || e.metaKey || e.shiftKey || e.target.isContentEditable) return;
    const el=editable(e.target);
    if(!el || ['window','image','sidebar','divider'].includes(el.dataset.editpageType)) return;
    const type=el.dataset.editpageType;
    // Blank space within a region or between toolbar items has no label.
    if(type==='toolbar' && !e.target.closest('button,a')) return;
    if(type==='toggle' && !e.target.closest('summary,[data-editpage-text]') &&
       el.querySelector(':scope > summary [data-editpage-text]')) return;
    if(e.target.closest('[data-ep-collapse],[data-ep-compact]')) return;
    if(structural(type) && e.target===el && el.querySelector(':scope > strong')) return;
    e.preventDefault();
    selectItem(el,labelIndex(el,e.target));
    beginTyping(el,{target:e.target,point:e});
  },true);
  changes.ready();
  syncMode();
  restoreSelection();
}
function follow(link) {
  try {
    const url=new URL(link.href);
    const preview=new URL('__p/'+S.sid+'.0/',document.baseURI).href;
    if(url.href.startsWith(preview)) {
      const path=decodeURIComponent(url.href.slice(preview.length).split(/[?#]/)[0]);
      if(path===S.page && url.hash) {
        link.ownerDocument.getElementById(decodeURIComponent(url.hash.slice(1)))?.scrollIntoView();
      } else if(S.entries.has(path) && isHtml(path)) open(path,url.hash);
      else say('This page is missing from the repository.',true);
    } else if(['https:','http:','mailto:','tel:'].includes(url.protocol)) {
      window.open(url.href,'_blank','noopener,noreferrer');
    }
  } catch {say('Could not open that link.',true);}
}
frame.addEventListener('load',connectPreview);
new ResizeObserver(redraw).observe(frame);
// ---------- UI ----------
const createPage=$('#create-page');
const newPage=$('#new-page');
function showPageForm(show) {
  newPage.setAttribute('aria-expanded',String(show));
  createPage.hidden=!show;
  $('#page-error').textContent='';
  if (show) {
    createPage.elements.path.value=folder(S.page);
    createPage.elements.path.focus();
  }
}
newPage.onclick=()=>showPageForm(createPage.hidden);
$('#cancel-page').onclick=()=>showPageForm(false);
createPage.onsubmit=e=>{
  e.preventDefault();
  if (!S.repo) return;
  try {
    const path=pagePath(createPage.elements.path.value,S.tree);
    localStorage.setItem(draftKey(path),blankPage(path,pageTheme));
    S.tree.push({type:'blob',path});
    renderTree();
    $('#select').checked=true;
    open(path);
  } catch (err) {$('#page-error').textContent=err.message;}
};
function renderTree() {
  S.entries=new Map(S.tree.map(n=>[n.path,n]));
  const pages=$('#pages');
  pages.replaceChildren();
  showPageForm(false);
  newPage.disabled=!S.repo;
  const ul = $('#tree');
  ul.replaceChildren();
  for (const n of [...S.tree].sort((a, b) => a.path.localeCompare(b.path))) {
    const depth = n.path.split('/').length - 1, name = n.path.split('/').pop();
    const li = document.createElement('li');
    li.style.paddingLeft = depth * 12 + 'px';
    if (isHtml(n.path)) {
      const b = document.createElement('button'); b.textContent=name;
      b.dataset.path = n.path;
      b.addEventListener('click', () => { $('#select').checked = true; open(n.path); });
      li.append(b);
      const row=document.createElement('li');
      const pageButton=b.cloneNode(false);
      pageButton.textContent=n.path;
      pageButton.onclick=()=>{showPageForm(false);b.click();};
      row.append(pageButton);
      pages.append(row);
    } else {
      li.append(Object.assign(document.createElement('span'), { className: 'file', textContent: name }));
    }
    ul.append(li);
  }
}

function check() {
  const paths = new Set(S.tree.map((n) => n.path)), w = [];
  if (paths.has('_config.yml')) w.push('This looks like a Jekyll site (_config.yml). The preview may not match the source files.');
  if (paths.has('package.json')) w.push('package.json found. If this site has a build step, EditPage cannot edit it safely.');
  const css = S.tree.filter((n) => /\.css$/i.test(n.path)).length;
  if (css > 1) w.push(`${css} stylesheets found. EditPage works best with one.`);
  $('#notes').replaceChildren(...w.map((t) => Object.assign(document.createElement('li'), { textContent: t })));
}

async function pullSite(target={}) {
  const r = parseRepo($('#repo').value);
  if (!r) return say('Enter a repository like owner/repo or a GitHub link.', true);
  const token = $('#token').value.trim();
  setEditing(true);
  say('Pulling site...');
  try {
    const info = await gh(`/repos/${r.owner}/${r.repo}`,token);
    const assets=info.has_pages && !info.private ? pagesRoot(r.owner,info.name) : null;
    const branch=target.branch||info.default_branch;
    let tr;
    try {tr=await gh(`/repos/${r.owner}/${r.repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,token);}
    catch(error){if(error.status!==409)throw error;tr={tree:[]};}
    stopPreview();
    connectedDocument=null;
    publicRoot=assets;
    if(info.private) scripts.checked=false;
    select.checked=true;
    Object.assign(S, r, { token, sid: crypto.randomUUID(), branch, tree: tr.tree.filter((n) => n.type === 'blob'), cache: new Map() });
    restorePages(S,localStorage);
    renderTree(); check();
    const start = S.tree.find((n) => n.path === (target.path||'index.html')) || S.tree.find((n) => isHtml(n.path));
    S.page = start?.path || null;
    mark();
    if(!S.page){
      auto.disabled=true;$('#upgrade').hidden=true;
      clearInterval(readyTimer);selectItem(null);stopPreview();
      frame.hidden=true;frame.removeAttribute('src');$('#empty').hidden=false;hov.hidden=pick.hidden=true;
      pageTheme=readTheme('',localStorage.getItem(repoThemeKey()));showTheme(pageTheme);
      return say('Choose New Page + in Pages, or create a starter page under Repository.');
    }
    await loadTheme(S.page);
    if (start) await open(start.path);
    else say('No HTML files found in this repository.', true);
  } catch (err) { say(err.message, true); }
}
$('#connect').onsubmit=e=>{e.preventDefault();pullSite();};

document.querySelectorAll('.seg button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('.seg button').forEach((o) => o.setAttribute('aria-pressed', o === b));
  $('#canvas').style.setProperty('--w', b.dataset.w);
  syncPreview();
}));

// The compact rail keeps every section label available.
const sections=$('#sections');
const panels=[...sections.querySelectorAll(':scope > details')];
const disclosureStyle=document.createElement('style');
disclosureStyle.textContent=disclosureCSS;document.head.append(disclosureStyle);
sections.classList.add('ep-section-list');
panels.forEach(panel=>{
  panel.classList.add('ep-disclosure');
  panel.name='editpage-workspace';
  panel.querySelector('summary').addEventListener('click',()=>{
    for(const other of panels) if(other!==panel)other.open=false;
  });
});
$('#home').onclick=()=>{
  panels.forEach(panel=>panel.open=false); selectItem(null);
  hov.hidden=pick.hidden=true;
};
const themeForm=$('#theme');
const repoThemeKey=()=>JSON.stringify(['EditPage style',S.owner,S.repo,S.branch]);
let pageTheme=readTheme('');
function sourceText() {
  const saved=draft(S.page);
  if(saved) return saved;
  const original=S.cache.get(S.page);
  if(!original) throw Error('Could not read this page. Pull the repository and try again.');
  return new TextDecoder().decode(original);
}
// Keep a reference by ID so undo, a resize, or a preset edit is reflected in
// the next button without copying a live DOM node or storing stale settings.
const lastButtons=new Map();
const pageKey=()=>JSON.stringify([S.owner,S.repo,S.branch,S.page]);
const changes=pageHistory({
  key:()=>S.page && draftKey(S.page),undo:$('#undo'),redo:$('#redo'),report:say,
  capture:capturePage,restore:restorePage
});
document.addEventListener('keydown',changes.shortcut);
function capturePage(html=sourceText(),caret=textSelection(frame.contentDocument?.activeElement)) {
  const doc=frame.contentDocument;
  const ids=S.items.map(el=>el.dataset.editpageId);
  const opened=[],positions=[];
  if(doc) {
    for(const el of [...doc.querySelectorAll('[data-editpage-id]'),pageScroller(doc)].filter(Boolean)) {
      const id=el.dataset.editpageId || '';
      if(el.open) opened.push(id);
      if(el.scrollLeft || el.scrollTop) positions.push([id,el.scrollLeft,el.scrollTop]);
    }
  }
  return {html,ids,button:lastButtons.get(pageKey()),index:selectedIndex,opened,positions,caret,scroll:doc?.defaultView.scrollY || 0};
}
function restorePage(snapshot) {
  if(!select.checked) setEditing(true);
  const key=draftKey(S.page), original=S.cache.get(S.page);
  if(original && new TextDecoder().decode(original)===snapshot.html) localStorage.removeItem(key);
  else localStorage.setItem(key,snapshot.html);
  // Undoing a layout change must not roll back another page's preset choices.
  if(snapshot.theme && localStorage.getItem(repoThemeKey())===snapshot.theme.from) {
    if(snapshot.theme.to===null) localStorage.removeItem(repoThemeKey());
    else localStorage.setItem(repoThemeKey(),snapshot.theme.to);
  }
  const editing=frame.contentDocument?.activeElement;
  const resume=editing?.hasAttribute('data-ep-editor') &&
    editable(editing)?.dataset.editpageId===snapshot.ids[0];
  lastButtons.set(pageKey(),snapshot.button);
  pendingSelection={...snapshot,caret:resume?snapshot.caret:null};
  open(S.page);
}
// Use one undo step for repeated input from the same control, without
// retaining detached controls or entire preview documents in history.
const inputGroups=new WeakMap();
function inputGroup() {
  const control=document.activeElement;
  if(!control?.matches(':is(#theme, #properties) input:not([type=checkbox],[type=radio])')) return null;
  if(!inputGroups.has(control)) inputGroups.set(control,Symbol());
  return inputGroups.get(control);
}
function storeDraft(html,previous,{merge=inputGroup(),caret,theme}={}) {
  if(previous===html) return;
  $('#upgrade').hidden=!needsMobile(html);
  const before=capturePage(previous,caret);
  if(theme) before.theme={from:JSON.stringify(theme),to:localStorage.getItem(repoThemeKey())};
  localStorage.setItem(draftKey(S.page),html);
  changes.record(before,merge);
  if($('#export').disabled) mark();
  else statusDot();
}
const showTheme=themeControls(themeForm,values=>{
  if(!S.page)return say('Pull a repository and open an HTML page first.',true);
  try {
    const source=sourceText(),previous=pageTheme;
    const html=writeTheme(restyleLayout(source,previous,values),values);
    storeDraft(html,source,{theme:values});
    pageTheme=values;
    localStorage.setItem(repoThemeKey(),JSON.stringify(values));
    const doc=frame.contentDocument;
    if(!doc || requiresMigration(doc)) return open(S.page);
    let sheet=doc.querySelector('style[data-editpage-theme]');
    if(!sheet) {
      sheet=doc.createElement('style');
      sheet.dataset.editpageTheme='';
      doc.head.append(sheet);
    }
    sheet.textContent=themeCSS(values);
    restyleItems(doc,previous,values);
    syncPreview();
    syncMode();
    redraw();
  } catch(error){say(error.message,true);}
},presetEditor);
showTheme(pageTheme);
async function loadTheme(page) {
  const key=draftKey(page);
  const raw=await bytes(page);
  if(key!==draftKey(S.page))return;
  const source=raw?new TextDecoder().decode(raw):'';
  auto.checked=responsive(source);
  auto.disabled=false;
  $('#upgrade').hidden=!needsMobile(source);
  pageTheme=readTheme(source,localStorage.getItem(repoThemeKey()));
  showTheme(pageTheme);
}
function requiresMigration(doc) {
  return doc.querySelector('[data-editpage-id]') && !doc.querySelector('[data-editpage-layout]');
}

// Rebuild only the editor-owned region after a move or resize. The preview
// document stays in place, including the original site's markup and scroll.
function replaceControl(current,source) {
  const doc=current.ownerDocument;
  const next=doc.importNode(source,true);
  const scroll=[];
  for(const el of [current,...current.querySelectorAll('[data-editpage-id]')]) {
    const copy=el===current?next:findItem(next,el.dataset.editpageId);
    if(!copy) continue;
    if(el.open) copy.setAttribute('open','');
    if(el.scrollLeft || el.scrollTop) scroll.push([copy,el.scrollLeft,el.scrollTop]);
  }
  if(current.hasAttribute('data-ep-collapsible') && next.hasAttribute('data-ep-collapsible')) {
    next.querySelector('[data-ep-collapse]').open=current.querySelector('[data-ep-collapse]').open;
  }
  if(current.style.getPropertyValue('--ep-resized') && next.querySelector(':scope > [data-ep-grip]')) {
    next.style.setProperty('--ep-resized',current.style.getPropertyValue('--ep-resized'));
  }
  current.replaceWith(next);
  for(const [el,x,y] of scroll) el.scrollTo(x,y);
  return next;
}
let pendingSelection,selectedIndex=0;
function saveLayout(change,{typing=false,merge,caret}={}) {
  try {
    const source=sourceText();
    const result=updateLayout(source,change);
    storeDraft(writeTheme(result.source,pageTheme,true),source,{merge,caret});
    if(change.type==='button' && result.id) lastButtons.set(pageKey(),result.id);
    $('#select').checked=true;
    const doc=frame.contentDocument,el=S.sel;
    const oldScroll=pageScroller(doc)?.scrollTop || 0;
    // Keep the iframe, selection, scroll position and undo history while typing.
    const samePlace=change.id && result.element && el?.dataset.editpageId===change.id &&
      parentId(el)===change.target && el.dataset.editpageRegion===result.element.dataset.editpageRegion;
    if(change.plans && !requiresMigration(doc) &&
       change.plans.every(plan=>plan.placements.every(p=>parentId(findItem(doc,p.id))===plan.target))) {
      const sheet=doc.querySelector('style[data-editpage-layout-style]');
      if(sheet && sheet.textContent!==layoutCSS) sheet.textContent=layoutCSS;
      for(const [i,area] of result.regions.entries()) {
        if(result.regions.some(other=>other!==area && other.contains(area))) continue;
        const target=change.plans[i].target;
        replaceControl(target?container(findItem(doc,target)):doc.querySelector('[data-editpage-rows]'),area);
      }
      selectMany(result.ids.map(id=>findItem(doc,id)));
    } else if(typing || (samePlace && !requiresMigration(doc))) {
      if(typing || change.options && el.querySelector('[data-ep-editor]') && (settings(el).bold!==change.options.bold || settings(el).textAlign!==change.options.textAlign)) {
        el.dataset.editpageOptions=JSON.stringify(change.options);
        if(!typing) restyle(el,change.type,change.options);
      } else if(change.point) {
        const area=el.parentElement.matches('[data-editpage-row]') ? el.parentElement.parentElement : el.parentElement;
        const sheet=doc.querySelector('style[data-editpage-layout-style]');
        if(sheet && sheet.textContent!==layoutCSS) sheet.textContent=layoutCSS;
        const region=replaceControl(area,result.element.parentElement.closest('[data-editpage-grid],[data-ep-small-grid]'));
        selectItem(findItem(region,result.id),selectedIndex);
      } else {
        if(change.type==='divider' && !el.hasAttribute('data-ep-for')) {
          const compact=counterpart(el), updated=counterpart(result.element);
          if(compact && updated) replaceControl(compact,updated);
        }
        S.items=[replaceControl(el,result.element)];
      }
      if(!typing) {
        prepareMobile(doc.querySelector('[data-editpage-layout]'));
        if(structural(change.type)) pageScroller(doc).scrollTop=oldScroll;
      }
      redraw();
    } else {
      pendingSelection={id:result.id,ids:result.ids,index:change.id?selectedIndex:0};
      open(S.page);
    }
    return true;
  } catch (error) {say(error.message,true);return false;}
}
function restoreSelection(){
  const pending=pendingSelection;
  pendingSelection=null;
  if(!pending) return;
  const doc=frame.contentDocument;
  if(pending.positions) {
    for(const id of pending.opened) findItem(doc,id)?.setAttribute('open','');
    for(const [id,x,y] of pending.positions) (id?findItem(doc,id):pageScroller(doc))?.scrollTo(x,y);
    doc.defaultView.scrollTo(0,pending.scroll);
  }
  const items=(pending.ids || [pending.id]).map(id=>findItem(frame.contentDocument,id)).filter(Boolean);
  const [el]=items;
  if(!el) return;
  for(const item of items) for(let parent=item.parentElement;parent;parent=parent.parentElement) {
    if(parent.matches('details')) parent.open=true;
  }
  if(phoneMode() && items.some(el=>el.closest('[data-editpage-type=sidebar]'))) {
    const menu=doc.querySelector('[data-ep-menu]');
    if(menu) menu.open=true;
  }
  const compact=el.closest('[data-ep-for]');
  const disclosure=compact?.parentElement.querySelector(':scope > [data-ep-collapse]');
  if(disclosure) disclosure.open=false;
  selectMany(items,pending.index);
  if(pending.caret) beginTyping(el,{field:pending.caret.field,caret:pending.caret});
  if(!pending.positions) el.scrollIntoView({block:'nearest',inline:'nearest'});
  redraw();
}

const properties=$('#properties');
properties.addEventListener('wheel',event=>{
  if(event.ctrlKey || event.shiftKey || event.deltaX || event.target.closest('.palette-menu') ||
    properties.scrollWidth<=properties.clientWidth) return;
  properties.scrollLeft+=event.deltaY;
  event.preventDefault();
},{passive:false});
function clearTool() {
  properties.replaceChildren();
  properties.onkeydown=null;
  if(S.items.length || !select.checked || !S.page || !connectedDocument) return;
  const doc=frame.contentDocument;
  const label=document.createElement('label');
  label.className='check';
  const check=document.createElement('input');
  check.type='checkbox';
  check.name='scrolling';
  check.checked=!!doc.querySelector('[data-ep-surface]');
  check.onchange=()=>{
    const main=pageScroller(doc);
    const viewport=main?.clientHeight || frame.clientHeight;
    const end=Math.max(viewport-32,main?.scrollHeight>viewport?main.scrollHeight:0,64);
    if(savePageEnd(check.checked?end:null)) open(S.page);
    else check.checked=!check.checked;
  };
  label.append(check,'Scrolling');
  properties.append(label);
}
function beginTyping(el,config) {
  if(!el || ['divider','sidebar'].includes(el.dataset.editpageType)) return;
  const merge=Symbol();
  editText(el,{...config,index:selectedIndex,redraw,
    listState:active=>properties.querySelector('[name=bullets]')?.setAttribute('aria-pressed',String(active)),
    save:(options,caret)=>{
      if(S.sel!==el) return;
      const type=el.dataset.editpageType;
      const colours=o=>swatches(o).map(r=>r.value).join();
      const changed=type==='text' && colours(settings(el))!==colours(options);
      saveLayout({type,id:el.dataset.editpageId,options,target:parentId(el)},{typing:true,merge,caret});
      if(changed) editSelection(el);
    }
  });
}
function editSelection(el,index=0) {
  try {
    const {editpageId:id,editpageType:type}=el.dataset;
    const options=settings(el);
    function addPreset(group,value,apply) {
      const theme=pageTheme;
      presetEditor(group,value,preset=>{
        if(theme!==pageTheme || S.sel?.dataset.editpageId!==id) return;
        const before=sourceText();
        theme[group].push(preset);
        apply(preset);
        if(before===sourceText()) theme[group].pop();
        showTheme(theme);
        if(S.sel) editSelection(S.sel,index);
      });
    }
    if(phoneMode()) {
      const peers=mobilePeers(el);
      return mobileToolbar(properties,{el,addPreset,values:mobileOptions(el),theme:pageTheme,
        setStatic:value=>saveLayout({id,type,options:{...settings(S.sel),static:value},target:parentId(S.sel)}),
        index:peers.indexOf(el),count:peers.length,change:patch=>adjustPhone(el,patch),
        reorder:index=>reorderPhone([el],index),reset:()=>savePhone([[el,null]])});
    }
    toolbar(properties,{el,addPreset,options,theme:pageTheme,page:S.page,tree:S.tree,index,
      change(next,target) {
        if(S.sel?.dataset.editpageId!==id) return;
        // Text may have changed since the current toolbar was built.
        const current=settings(S.sel);
        if(!['image','divider','sidebar'].includes(type)) {
          next.label=current.label ?? names[type];
          next.body=current.body;
          next.labels=current.labels;
          if(type==='text') {
            next.colorRuns=current.colorRuns;
            next.color=current.color;
            next.presets.color=current.presets?.color||next.presets.color;
          }
        }
        if(saveLayout({id,type,options:next,target}) && type==='divider' &&
          next.orientation!==current.orientation && S.sel) editSelection(S.sel);
      },
      switchVersion(compact) {
        const item=S.sel;
        if(item?.dataset.editpageId!==id) return;
        const panel=item.parentElement;
        let next=counterpart(item);
        if(!next && compact) {
          const source=sourceText();
          const result=updateLayout(source,{id,variant:true});
          storeDraft(writeTheme(result.source,pageTheme,true),source);
          next=item.ownerDocument.importNode(result.element,true);
          item.after(next);
        }
        if(!next) return;
        toggleSidebar(panel,!compact);
        selectItem(next);
        next.scrollIntoView({block:'nearest',inline:'nearest'});
      },
      collapse(enabled) {
        const item=S.sel;
        const next={...settings(item),collapsible:enabled};
        if(saveLayout({id,type,options:next,target:parentId(item)}) && S.sel) editSelection(S.sel,index);
      },
      insertIcon(icon,range) {
        const item=S.sel;
        if(item?.dataset.editpageId!==id) return;
        const next=settings(item), field=range?.field||'label';
        const items=type==='toolbar'?labels(next):null;
        const text=(items?items[index]:next[field])||'';
        const {start,end}=range||{start:0,end:0};
        const insert=!range && text?icon+' ':icon;
        const value=text.slice(0,start)+insert+text.slice(end);
        if(type==='text') editColours(next,value,range,[{start,end,length:insert.length}]);
        if(items) {
          items[index]=value;
          next.labels=items;
          next.label=items.join(' | ');
        } else next[field]=value;
        item.querySelector('[data-ep-editor]')?.blur();
        if(!saveLayout({id,type,options:next,target:parentId(item)},{caret:range}) || !S.sel) return;
        editSelection(S.sel,index);
        if(range) {
          const pos=start+insert.length;
          beginTyping(S.sel,{field,caret:{field,start:pos,end:pos}});
        }
      },
      colourSelection:()=>textSelection(S.sel?.querySelector('[data-ep-editor]')),
      changeColour(range,from,to) {
        const item=S.sel;
        if(item?.dataset.editpageId!==id) return;
        const next=settings(item);
        const custom=!to.id;
        if(custom) {
          to.id=crypto.randomUUID();
          pageTheme.colors.push({...to,name:to.value});
        }
        recolour(next,range,from,to);
        item.querySelector('[data-ep-editor]')?.blur();
        if(!saveLayout({id,type,options:next,target:parentId(item)},{caret:range})) {
          if(custom) pageTheme.colors.pop();
          return;
        }
        if(custom) showTheme(pageTheme);
        if(!S.sel) return;
        editSelection(S.sel);
        if(range) beginTyping(S.sel,{caret:{...range,start:range.end}});
      },
      setMargins(margins) {
        const item=S.sel;
        if(item?.dataset.editpageId!==id) return;
        const options=settings(item);
        options.margins=margins;
        const {left,top}=item.getBoundingClientRect();
        const drop=dropAt(item.ownerDocument,left,top,{moving:item,margins,keepParent:true,free:true});
        if(!drop) return say('These margins do not fit here. Try smaller values.',true);
        saveLayout({id,type,options,...drop});
      },
      toggleBullets() {
        if(!S.sel?.querySelector('[data-ep-editor]')) beginTyping(S.sel,{selectAll:true});
        S.sel?.querySelector('[data-ep-editor]')?.toggleBullets();
      },
      editBody() {
        if(type==='toggle') S.sel.open=true;
        beginTyping(S.sel,{field:'body',selectAll:true});
      },
      editList(delta) {
        const current=settings(S.sel),items=labels(current),links=(current.href||'').split('|');
        if(delta===1) items.push('Item');
        else {items.splice(index,1);links.splice(index,1);}
        const next={...current,labels:items,label:items.join(' | '),href:links.join('|')};
        if(saveLayout({id,type,options:next,target:parentId(S.sel)}) && S.sel) {
          selectItem(S.sel,delta===1?items.length-1:Math.min(index,items.length-1));
        }
      }
    });
  } catch {clearTool();say('Could not read this element’s settings.',true);}
}
function formatShortcut(event) {
  if((event.metaKey || event.ctrlKey) && event.shiftKey && event.code==='Digit8' &&
     !event.target.closest?.('input,textarea,select')) {
    const list=properties.querySelector('[name=bullets]');
    if(list) {event.preventDefault();list.click();}
    return;
  }
  if(!(event.ctrlKey || event.metaKey) || event.key.toLowerCase()!=='b' || event.altKey ||
     !S.sel || event.target.closest?.('input,textarea,select')) return;
  const bold=properties.querySelector('[name=bold]');
  if(!bold) return;
  event.preventDefault();
  bold.click();
}
document.addEventListener('keydown',formatShortcut);
let dragType=null,dragSize=null;
const dropLayer=$('#drop-layer');
function stopPaletteDrag(){dragType=null;dragSize=null;dropLayer.hidden=true;showGuides(null);}
$('#elements').parentElement.addEventListener('toggle',e=>{
  if(e.target.open && S.page && !select.checked) setEditing(true);
});
function additionOptions(kind,type,side) {
  const defaults={label:type==='toolbar'?'Home | About':additions[kind]};
  if(structural(type)) defaults.static=false;
  if(type==='sidebar') {defaults.side=side;delete defaults.label;}
  if(type==='divider') Object.assign(defaults,{orientation:'horizontal',width:160,height:1});
  if(type==='toggle') defaults.body='Contents';
  if(kind==='linkText') defaults.buttonMode=true;
  if(type==='image'||type==='window') Object.assign(defaults,{width:240,height:144});
  if(type==='button') {
    const previous=findItem(frame.contentDocument,lastButtons.get(pageKey()));
    if(previous?.dataset.editpageType==='button') {
      const options=settings(previous);
      const {bold,outline,width,height,href}=options;
      Object.assign(defaults,{presets:choices(pageTheme,type,options),bold,outline,width,height,href});
    }
  }
  return styledOptions(pageTheme,type,defaults,choices(pageTheme,type,defaults));
}
function measureAddition(kind) {
  const type=kind==='linkText'?'text':kind;
  const doc=frame.contentDocument;
  if(!doc?.body || structural(type)) return null;
  const sample=doc.importNode(component(type,additionOptions(kind,type)),true);
  sample.dataset.editpageType=type;
  // A blank page has no layout stylesheet until its first drop.
  let sheet;
  if(!doc.querySelector('style[data-editpage-layout-style]')) {
    sheet=doc.createElement('style');
    sheet.textContent=labelCSS;
    doc.head.append(sheet);
  }
  Object.assign(sample.style,{position:'fixed',visibility:'hidden',width:sample.style.width||'max-content',
    top:'0',left:'0',maxWidth:'100%',pointerEvents:'none'});
  doc.body.append(sample);
  const {width,height}=sample.getBoundingClientRect();
  sample.remove();
  sheet?.remove();
  return {width,height};
}
function configureAddition(kind,drop=null) {
  if(!S.page) return say('Pull a repository and open an HTML page first.',true);
  const doc=frame.contentDocument;
  const type=kind==='linkText'?'text':kind;
  const left=doc?.querySelector('[data-editpage-region=left]');
  const right=doc?.querySelector('[data-editpage-region=right]');
  if(type==='header') {
    const header=doc?.querySelector('[data-editpage-type=header]');
    if(header) return selectItem(header);
  }
  if(type==='sidebar' && left && right) return say('Both sides have a sidebar. Select one to edit it.',true);
  const side=left?'right':right?'left':drop?.side || 'left';
  const options=additionOptions(kind,type,side);
  const target=drop?.target ?? (container(S.sel) ? S.sel.dataset.editpageId : parentId(S.sel));
  saveLayout({type,options,target,point:drop?.point,phoneRank:drop?.rank});
}
const additions={button:names.button,text:names.text,linkText:'Clickable text',...names};
for(const [type,label] of Object.entries(additions)){
  const button=document.createElement('button');
  button.textContent=label;button.draggable=true;
  button.onclick=()=>configureAddition(type);
  button.ondragstart=e=>{
    if(!S.page){e.preventDefault();say('Open an HTML page first.',true);return;}
    dragType=type;dragSize=measureAddition(type);e.dataTransfer.setData('text/plain',label);e.dataTransfer.effectAllowed='copy';
    dropLayer.hidden=false;
  };
  button.ondragend=stopPaletteDrag;
  $('#elements').append(button);
}
function paletteDrop(e) {
  clearPreview();
  const rect=frame.getBoundingClientRect(),doc=frame.contentDocument;
  const x=e.clientX-rect.left,y=e.clientY-rect.top;
  if(!dragType || !doc || x<0 || x>=rect.width || y<0 || y>=rect.height) return null;
  if(!dragSize) return {side:x<rect.width/2?'left':'right'};
  if(phoneMode()) return phoneAddition(doc,x,y);
  return dropAt(doc,x,y,{size:dragSize,free:e.shiftKey});
}
dropLayer.ondragover=e=>{
  if(!dragType) return;
  e.preventDefault();
  const drop=paletteDrop(e);
  e.dataTransfer.dropEffect=drop?'copy':'none';
  showGuides(drop?.guide ? drop : null);
};
dropLayer.ondragleave=()=>showGuides(null);
dropLayer.ondrop=e=>{
  e.preventDefault();
  const type=dragType,drop=paletteDrop(e);
  stopPaletteDrag();
  if(drop) configureAddition(type,drop);
};

$('#export').onclick=()=>{
  const html=upgradeDraft(draft(S.page));
  if(!html)return;
  const url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));
  const link=document.createElement('a');
  link.href=url;link.download=S.page.split('/').pop();link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
};

$('#push').onclick=async()=>{
  const page=S.page, key=draftKey(page), html=draft(page);
  if(!html)return;
  const token=$('#token').value.trim();
  if(!token){say('Enter a repository write token under Repository to push this page.',true);return;}
  const target=S.owner+'/'+S.repo, branch=S.branch;
  const entry=S.entries.get(page);
  if(!entry || !confirm('Commit '+page+' to '+target+' on '+branch+'?'))return;
  $('#push').disabled=true;
  try {
    const data=new TextEncoder().encode(upgradeDraft(html));
    let binary='';
    for(let i=0;i<data.length;i+=8192)binary+=String.fromCharCode(...data.subarray(i,i+8192));
    const response=await fetch(API+'/repos/'+target+'/contents/'+enc(page),{
      method:'PUT',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({message:(entry.sha?'Edit ':'Create ')+page+' with EditPage',branch,sha:entry.sha,content:btoa(binary)})
    });
    if(!response.ok)throw Error([409,422].includes(response.status)?'The page changed on GitHub. Download your draft and pull the latest source.':'GitHub refused the commit ('+response.status+'). Your draft is available to download.');
    const result=await response.json();
    if(S.tree.includes(entry)){
      const current=localStorage.getItem(key);
      entry.sha=result.content.sha;
      S.cache.set(page,data.buffer);
      if(current && current!==html)localStorage.setItem(draftKey(page),current);
      localStorage.removeItem(key);
      changes.rebase(key,draftKey(page));
      if(S.page===page && current===html) selectItem(null);
    }
  }catch(error){say(error.message,true);}
  finally{mark();}
};

// Starter creation works before the first pull, including for a repository with no commits.
const starterForm=$('#starter');
const starterStatus=$('#starter-status');
const starterButton=$('#starter-open');
let starterRepo=null;
let starterBusy=false;
function starterRequest(repo,token) {
  const base=API+'/repos/'+encodeURIComponent(repo.owner)+'/'+encodeURIComponent(repo.repo);
  const headers={Accept:'application/vnd.github+json'};
  if(token)headers.Authorization='Bearer '+token;
  return (path,options={})=>fetch(base+path,{...options,headers:{...headers,...(options.body?{'Content-Type':'application/json'}:{})}});
}
function showStarterFiles() {
  const f=starterForm.elements;
  const files=starterFiles(f.title.value.trim(),f.folder.value);
  $('#starter-files').textContent=starterRepo.owner+'/'+starterRepo.repo+' · '+f.branch.value+' · '+files.map(file=>file.path).join(', ');
}
starterForm.oninput=()=>{if(starterRepo)showStarterFiles();};
$('#repo').addEventListener('input',()=>{
  starterRepo=null;starterForm.hidden=true;starterStatus.textContent='';
});
starterButton.onclick=async()=>{
  if(starterBusy)return;
  const input=$('#repo').value;
  const repo=parseRepo(input);
  if(!repo){starterStatus.textContent='Enter a GitHub repository link first.';$('#repo').focus();return;}
  starterButton.disabled=true;starterForm.hidden=true;
  starterStatus.textContent='Checking repository…';
  try{
    const request=starterRequest(repo,$('#token').value.trim());
    const response=await request('');
    if(!response.ok)throw Error('Could not open the repository ('+response.status+'). Check the link and access token.');
    const info=await response.json();
    let source=null;
    if(info.has_pages){
      const pages=await request('/pages');
      if(pages.ok){
        const settings=await pages.json();
        if(settings.build_type!=='workflow')source=settings.source;
      }
    }
    if(input!==$('#repo').value)return;
    starterRepo={...repo,defaultBranch:info.default_branch,hasPages:info.has_pages};
    const f=starterForm.elements;
    f.title.value=info.name.replace(/\.github\.io$/i,'')||info.name;
    f.branch.value=source?.branch||info.default_branch;
    f.folder.value=source?.path==='/docs'?'docs':'';
    $('#pages-settings').href='https://github.com/'+repo.owner+'/'+repo.repo+'/settings/pages';
    showStarterFiles();starterForm.hidden=false;
    starterStatus.textContent=info.has_pages&&!source?'Check that the branch and folder match your Pages deployment.':'';
    f.title.focus();
  }catch(error){if(input===$('#repo').value)starterStatus.textContent=error.message;}
  finally{starterButton.disabled=false;}
};
starterForm.onsubmit=async event=>{
  event.preventDefault();
  if(starterBusy||!starterRepo)return;
  const token=$('#token').value.trim();
  if(!token){starterStatus.textContent='Enter a GitHub token with Contents write access for this repository.';$('#token').focus();return;}
  const repo=starterRepo,f=starterForm.elements,branch=f.branch.value.trim(),title=f.title.value.trim();
  if(!branch||!title){starterStatus.textContent='Enter a site title and branch.';return;}
  const files=starterFiles(title,f.folder.value);
  starterBusy=true;
  const controls=[...starterForm.elements,starterButton,$('#repo'),$('#token'),$('#connect button[type=submit]')||$('#connect button')];
  controls.forEach(control=>control.disabled=true);
  try{
    starterStatus.textContent='Creating starter files…';
    await pushStarter({files,branch,defaultBranch:repo.defaultBranch,request:starterRequest(repo,token)});
    starterStatus.textContent='Starter files are on '+branch+'.'+(repo.hasPages?'':' Select this branch and folder in GitHub Pages settings to publish.');
    $('#select').checked=true;
    await pullSite({branch,path:files[1].path});
  }catch(error){starterStatus.textContent=error.message;}
  finally{starterBusy=false;controls.forEach(control=>control.disabled=false);}
};
