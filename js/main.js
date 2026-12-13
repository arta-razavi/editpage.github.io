import {toolbar} from './toolbar.js?v=inline1';
import {editText, editingCSS, labelIndex, settings} from './inline.js?v=inline1';
import {starterFiles,pushStarter} from './starter.js';
import {choices, themeCSS, styledOptions, readTheme, writeTheme, themeControls} from './theme.js?v=inline1';
import {enableMovement, dropAt} from './move.js?v=inline1';
import {labels, restyle, names, disclosureCSS} from './components.js?v=inline1';
import {container, editable, findItem, parentId, structural, restyleItems, restyleLayout, updateLayout} from './layout.js?v=inline1';
import {blankPage, folder, isHtml, pagePath, restorePages} from './pages.js?v=inline1';

const $ = (s) => document.querySelector(s);
const API = 'https://api.github.com';
const S = { owner: '', repo: '', branch: '', token: '', tree: [], entries: new Map(), cache: new Map(), page: null, sel: null, sid: crypto.randomUUID().slice(0, 8) };
let publishedUrl = null;
let showingPublished = false;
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
  const state=S.sel?'Editing':draft(S.page)?'Preview':'Live';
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
async function gh(path) {
  const headers = { Accept: 'application/vnd.github+json' };
  if (S.token) headers.Authorization = 'Bearer ' + S.token;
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
    url.protocol = 'https:';
    const owner = url.hostname.split('.')[0];
    const first = url.pathname.split('/')[1];
    const repo = first && !/\.html?$/i.test(first) ? first : url.hostname;
    return { owner, repo, published: url.href };
  }
  const m = input.replace(/\/$/, '').replace(/\.git$/, '').match(/^(?:(?:https?:\/\/)?github\.com\/)?([\w.-]+)\/([\w.-]+)$/i);
  return m ? { owner: m[1], repo: m[2] } : null;
}

// Raw bytes of a repo file. Public repos use raw.githubusercontent.com, which does not count against the API limit.
async function originalBytes(path) {
  const node = S.entries.get(path);
  if (!node?.sha) return null;
  if (!S.cache.has(path)) {
    const r = S.token
      ? await fetch(`${API}/repos/${S.owner}/${S.repo}/git/blobs/${node.sha}`, { headers: { Accept: 'application/vnd.github.raw+json', Authorization: 'Bearer ' + S.token } })
      : await fetch(`https://raw.githubusercontent.com/${S.owner}/${S.repo}/${S.branch}/${enc(path)}`);
    if (!r.ok) return null;
    S.cache.set(path, await r.arrayBuffer());
  }
  return S.cache.get(path);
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
  if (!port) return;
  try {
    const b = e.data.sid === S.sid ? await bytes(e.data.path) : null;
    const copy = b && b.slice(0);
    port.postMessage(copy, copy ? [copy] : []);
  } catch { port.postMessage(null); }
});

// ---------- Preview ----------
function openPublished() {
  clearInterval(readyTimer);
  clearTool();
  showingPublished = true;
  S.sel = null;
  hov.hidden = pick.hidden = true;
  frame.setAttribute('sandbox', 'allow-scripts allow-forms allow-popups');
  frame.src = publishedUrl;
  frame.hidden = false;
  $('#empty').hidden = true;
  statusDot();
}

async function open(path,hash='') {
  try { await swReady; } catch (e) { return say(e.message, true); }
  clearTool();
  showingPublished = false;
  frame.setAttribute('sandbox', 'allow-same-origin');
  S.sel = null;
  hov.hidden = pick.hidden = true;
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
  $('#export').disabled = !draft(S.page);
  $('#push').disabled = !draft(S.page);
  statusDot();
  document.querySelectorAll('#tree button,#pages button').forEach((b) => (b.dataset.path === S.page ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
}

function outline(div, rect) {
  if (!rect || !$('#select').checked || !rect.width || !rect.height) {div.hidden = true; return;}
  Object.assign(div.style, {left:frame.offsetLeft+rect.left+'px',top:frame.offsetTop+rect.top+'px',
    width:rect.width+'px',height:rect.height+'px'});
  div.hidden=false;
}
function place(div, el) {
  if (!el?.isConnected || !editable(el)) {div.hidden=true;return;}
  const r=el.getBoundingClientRect();
  const parent=el.parentElement.closest('[data-editpage-main],[data-editpage-region]');
  if (!parent) return outline(div,r);
  const bounds=parent.getBoundingClientRect();
  const left=Math.max(r.left,bounds.left), top=Math.max(r.top,bounds.top);
  outline(div,{left,top,width:Math.max(0,Math.min(r.right,bounds.right)-left),
    height:Math.max(0,Math.min(r.bottom,bounds.bottom)-top)});
}
function redraw() {
  place(pick,S.sel);
  hov.hidden=true;
}
function selectItem(el,index=0) {
  S.sel=el;
  selectedIndex=index;
  statusDot();
  if (el) editSelection(el,index);
  else clearTool();
  redraw();
}
function deleteSelected(event) {
  if (event.key !== 'Delete' || event.repeat || event.isComposing || event.defaultPrevented ||
      event.ctrlKey || event.metaKey || event.altKey || !$('#select').checked || !S.sel ||
      !S.sel.isConnected || S.sel.ownerDocument !== frame.contentDocument ||
      event.target.isContentEditable || event.target.closest?.('input,textarea,select,[role=textbox]')) return;
  event.preventDefault();
  saveLayout({id:S.sel.dataset.editpageId,remove:true});
}
document.addEventListener('keydown',deleteSelected);

// Runs on every page load in the preview. The preview is same-origin, so the editor reads its DOM directly
// and draws its outlines in its own overlay, leaving the site's own markup untouched.
function connectPreview() {
  if (showingPublished) return;
  let doc, base;
  try { doc = frame.contentDocument; base = new URL('__p/', document.baseURI).pathname; } catch { return; }
  if (!doc?.body || connectedDocument === doc || !doc.URL.startsWith(new URL('__p/', document.baseURI).href)) return;
  clearInterval(readyTimer);
  connectedDocument = doc;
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
  if(previous!==S.page) loadTheme(S.page).catch(err=>say(err.message,true));
  say('');
  doc.addEventListener('keydown',deleteSelected);
  doc.addEventListener('mouseover', (e) => place(hov, editable(e.target)), true);
  doc.addEventListener('mouseleave', () => { hov.hidden = true; });
  doc.addEventListener('scroll', redraw, true);
  enableMovement(doc,{
    enabled:()=>$('#select').checked,
    select:selectItem, redraw,
    guide:drop=>outline(hov,drop?.guide),
    save:(el,drop)=>saveLayout({...drop,id:el.dataset.editpageId,move:true})
  });
  doc.addEventListener('keydown',boldShortcut);
  doc.addEventListener('click', (e) => {
    if (!$('#select').checked) return;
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
    e.preventDefault(); e.stopPropagation();
    if(e.target.isContentEditable) return;
    const el=editable(e.target);
    const index=labelIndex(el,e.target);
    selectItem(el,index);
    if(!el) return;
    const type=el.dataset.editpageType;
    if(type==='toggle' && e.target.closest('summary')) el.open=true;
    const onLabel=e.target!==el || !el.querySelector('[data-editpage-text]');
    if(onLabel || type==='text' || (structural(type) && !el.querySelector(':scope > strong'))) {
      beginTyping(el,{target:e.target,point:e});
    }
    redraw();
  }, true);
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
$('#select').addEventListener('change', () => {
  selectItem(null);
  const movementStyles=frame.contentDocument?.querySelector('style[data-editpage-transient]');
  if(movementStyles)movementStyles.disabled=!$('#select').checked;
  if (!showingPublished && canShowPublished()) return openPublished();
  if (showingPublished && S.page) return open(S.page);
  hov.hidden = true; redraw();
});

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
  S.token = $('#token').value.trim();
  publishedUrl = r.published || null;
  if (publishedUrl && !$('#select').checked && $('#scripts').checked) openPublished();
  else say('Pulling site...');
  try {
    const info = await gh(`/repos/${r.owner}/${r.repo}`);
    if (!publishedUrl && info.has_pages && !info.private) {
      const root = info.name.toLowerCase() === (r.owner + '.github.io').toLowerCase();
      publishedUrl = 'https://' + r.owner + '.github.io/' + (root ? '' : encodeURIComponent(info.name) + '/');
    }
    const branch=target.branch||info.default_branch;
    let tr;
    try {tr=await gh(`/repos/${r.owner}/${r.repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`);}
    catch(error){if(error.status!==409)throw error;tr={tree:[]};}
    Object.assign(S, r, { branch, tree: tr.tree.filter((n) => n.type === 'blob'), cache: new Map() });
    restorePages(S,localStorage);
    renderTree(); check();
    const start = S.tree.find((n) => n.path === (target.path||'index.html')) || S.tree.find((n) => isHtml(n.path));
    S.page = start?.path || null;
    mark();
    if(!S.page){
      clearInterval(readyTimer);clearTool();S.sel=null;showingPublished=false;
      frame.hidden=true;frame.removeAttribute('src');$('#empty').hidden=false;hov.hidden=pick.hidden=true;
      pageTheme=readTheme('',localStorage.getItem(repoThemeKey()));showTheme(pageTheme);
      return say('Choose New Page + in Pages, or create a starter page under Repository.');
    }
    await loadTheme(S.page);
    if (publishedUrl && !$('#select').checked && $('#scripts').checked) {
      if (S.tree.some(n=>isHtml(n.path) && draft(n.path))) await open(S.page);
      else if (!showingPublished || frame.src !== publishedUrl) openPublished();
    } else if (start) await open(start.path);
    else say('No HTML files found in this repository.', true);
  } catch (err) { say(err.message, true); }
}
$('#connect').onsubmit=e=>{e.preventDefault();pullSite();};

function canShowPublished() {
  return publishedUrl && !$('#select').checked && $('#scripts').checked && S.page==='index.html'
    && !S.tree.some(n=>isHtml(n.path) && draft(n.path));
}
$('#scripts').addEventListener('change', () => canShowPublished() ? openPublished() : S.page && open(S.page));
document.querySelectorAll('.seg button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('.seg button').forEach((o) => o.setAttribute('aria-pressed', o === b));
  frame.style.setProperty('--w', b.dataset.w);
  setTimeout(redraw, 0);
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
function storeDraft(html) {
  localStorage.setItem(draftKey(S.page),html);
  if($('#export').disabled) mark();
  else statusDot();
}
const showTheme=themeControls(themeForm,values=>{
  if(!S.page)return say('Pull a repository and open an HTML page first.',true);
  try {
    const source=sourceText(),previous=pageTheme;
    const html=writeTheme(restyleLayout(source,previous,values),values);
    storeDraft(html);
    pageTheme=values;
    localStorage.setItem(repoThemeKey(),JSON.stringify(values));
    const doc=frame.contentDocument;
    if(!doc || showingPublished || requiresMigration(doc)) return open(S.page);
    let sheet=doc.querySelector('style[data-editpage-theme]');
    if(!sheet) {
      sheet=doc.createElement('style');
      sheet.dataset.editpageTheme='';
      doc.head.append(sheet);
    }
    sheet.textContent=themeCSS(values);
    restyleItems(doc,previous,values);
    if(S.sel) editSelection(S.sel,selectedIndex);
    redraw();
  } catch(error){say(error.message,true);}
});
showTheme(pageTheme);
async function loadTheme(page) {
  const key=draftKey(page);
  const raw=await bytes(page);
  if(key!==draftKey(S.page))return;
  pageTheme=readTheme(raw?new TextDecoder().decode(raw):'',localStorage.getItem(repoThemeKey()));
  showTheme(pageTheme);
}
function requiresMigration(doc) {
  return doc.querySelector('[data-editpage-id]') && !doc.querySelector('[data-editpage-layout]');
}

let pendingSelection,selectedIndex=0;
function saveLayout(change,{typing=false}={}) {
  try {
    const result=updateLayout(sourceText(),change);
    storeDraft(writeTheme(result.source,pageTheme,true));
    $('#select').checked=true;
    const doc=frame.contentDocument,el=S.sel;
    // Keep the iframe, selection, scroll position and undo history while typing.
    const samePlace=change.id && result.element && el?.dataset.editpageId===change.id &&
      parentId(el)===change.target && el.dataset.editpageRegion===result.element.dataset.editpageRegion;
    if(typing || (samePlace && !requiresMigration(doc))) {
      if(typing || el.querySelector('[data-ep-editor]') && settings(el).bold!==change.options.bold) {
        el.dataset.editpageOptions=JSON.stringify(change.options);
        if(!typing) restyle(el,change.type,change.options);
      } else {
        const next=doc.importNode(result.element,true);
        for(const list of [el,...el.querySelectorAll('details[open]')]) {
          if(list.open) (list===el ? next : findItem(next,list.dataset.editpageId))?.setAttribute('open','');
        }
        const {scrollLeft,scrollTop}=el;
        el.replaceWith(next);
        next.scrollTo(scrollLeft,scrollTop);
        S.sel=next;
      }
      redraw();
    } else {
      pendingSelection={id:result.id,focus:!change.id,index:change.id?selectedIndex:0};
      open(S.page);
    }
    return true;
  } catch (error) {say(error.message,true);return false;}
}
function restoreSelection(){
  const pending=pendingSelection;
  pendingSelection=null;
  const el=findItem(frame.contentDocument,pending?.id);
  if (!el) return;
  for(let parent=el.parentElement;parent;parent=parent.parentElement) {
    if(parent.matches('details')) parent.open=true;
  }
  selectItem(el,pending.index);
  el.scrollIntoView({block:'nearest',inline:'nearest'});
  if(pending.focus) beginTyping(el,{selectAll:true});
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
}
function beginTyping(el,config) {
  if(!el) return;
  editText(el,{...config,index:selectedIndex,redraw,save:options=>{
    if(S.sel!==el) return;
    saveLayout({type:el.dataset.editpageType,id:el.dataset.editpageId,options,target:parentId(el)},{typing:true});
  }});
}
function editSelection(el,index=0) {
  try {
    const {editpageId:id,editpageType:type}=el.dataset;
    const options=settings(el);
    toolbar(properties,{el,options,theme:pageTheme,page:S.page,tree:S.tree,index,
      change(next,target) {
        if(S.sel?.dataset.editpageId!==id) return;
        // Text may have changed since the current toolbar was built.
        const current=settings(S.sel);
        if(type!=='image') {
          next.label=current.label ?? names[type];
          next.body=current.body;
          next.labels=current.labels;
        }
        saveLayout({id,type,options:next,target});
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
          if(delta===1) beginTyping(S.sel,{selectAll:true});
        }
      }
    });
  } catch {clearTool();say('Could not read this element’s settings.',true);}
}
function boldShortcut(event) {
  if(!(event.ctrlKey || event.metaKey) || event.key.toLowerCase()!=='b' || event.altKey ||
     !S.sel || event.target.closest?.('input,textarea,select')) return;
  const bold=properties.querySelector('[name=bold]');
  if(!bold) return;
  event.preventDefault();
  bold.click();
}
document.addEventListener('keydown',boldShortcut);
let dragType=null;
const dropLayer=$('#drop-layer');
function stopPaletteDrag(){dragType=null;dropLayer.hidden=true;}
$('#elements').parentElement.addEventListener('toggle',e=>{
  if(e.target.open && S.page && !$('#select').checked) {
    $('#select').checked=true;
    $('#select').dispatchEvent(new Event('change'));
  }
});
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
  const defaults={label:type==='toolbar'?'Home | About':additions[kind]};
  if(type==='sidebar') defaults.side=side;
  if(type==='toggle') defaults.body='Contents';
  if(kind==='linkText') defaults.buttonMode=true;
  if(type==='image'||type==='window') Object.assign(defaults,{width:240,height:144});
  if(!structural(type) && type!=='text') Object.assign(defaults,{radiusMode:'primary',radius:pageTheme.primary});
  const options=styledOptions(pageTheme,type,defaults,choices(pageTheme,type,{}));
  const target=drop?.target ?? (container(S.sel) ? S.sel.dataset.editpageId : parentId(S.sel));
  saveLayout({type,options,target,point:drop?.point});
}
const additions={button:names.button,text:names.text,linkText:'Clickable text',...names};
for(const [type,label] of Object.entries(additions)){
  const button=document.createElement('button');
  button.textContent=label;button.draggable=true;
  button.onclick=()=>configureAddition(type);
  button.ondragstart=e=>{
    if(!S.page){e.preventDefault();say('Open an HTML page first.',true);return;}
    dragType=type;e.dataTransfer.setData('text/plain',label);e.dataTransfer.effectAllowed='copy';
    dropLayer.hidden=false;
  };
  button.ondragend=stopPaletteDrag;
  $('#elements').append(button);
}
dropLayer.ondragover=e=>{if(dragType){e.preventDefault();e.dataTransfer.dropEffect='copy';}};
dropLayer.ondrop=e=>{
  e.preventDefault();
  const type=dragType, rect=frame.getBoundingClientRect(), doc=frame.contentDocument;
  stopPaletteDrag();
  if(!type || !doc || e.clientX<rect.left || e.clientX>=rect.right || e.clientY<rect.top || e.clientY>=rect.bottom) return;
  const x=e.clientX-rect.left, y=e.clientY-rect.top;
  const drop=dropAt(doc,x,y,{free:e.shiftKey});
  drop.side=x<rect.width/2?'left':'right';
  configureAddition(type,drop);
};

$('#export').onclick=()=>{
  const html=draft(S.page);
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
    const data=new TextEncoder().encode(html);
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
