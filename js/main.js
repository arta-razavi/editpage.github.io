import {starterFiles,pushStarter} from './starter.js';
import {choices, presetMenu, styledOptions, readTheme, writeTheme, themeControls} from './theme.js?v=presets1';
import {enableMovement, dropAt} from './move.js?v=presets1';
import {component, names, disclosureCSS} from './components.js?v=presets1';
import {container, editable, findItem, parentId, structural, restyleLayout, updateLayout} from './layout.js?v=presets1';
import {blankPage, folder, isHtml, pageLink, pagePath, restorePages} from './pages.js?v=presets1';

const $ = (s) => document.querySelector(s);
const API = 'https://api.github.com';
const S = { owner: '', repo: '', branch: '', token: '', tree: [], entries: new Map(), cache: new Map(), page: null, sel: null, sid: crypto.randomUUID().slice(0, 8) };
let publishedUrl = null;
let showingPublished = false;
let readyTimer;
let connectedDocument;
const frame = $('#frame'), hov = $('#hov'), pick = $('#pick');
const say = (msg, bad) => { const el = $('#status'); el.textContent = msg; el.classList.toggle('bad', !!bad); };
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
  say('Published preview');
}

async function open(path) {
  try { await swReady; } catch (e) { return say(e.message, true); }
  clearTool();
  showingPublished = false;
  frame.setAttribute('sandbox', 'allow-same-origin');
  S.sel = null;
  hov.hidden = pick.hidden = true;
  S.page = path; mark();
  await loadTheme(path);
  if(S.page!==path)return;
  say('Loading ' + path + '...');
  const previewURL = new URL(`__p/${S.sid}.0/${enc(path)}`, document.baseURI).href;
  const previousDocument = frame.contentDocument;
  clearInterval(readyTimer);
  frame.src = previewURL;
  readyTimer = setInterval(() => {
    const doc = frame.contentDocument;
    if (doc && doc !== previousDocument && doc.URL === previewURL && doc.readyState !== 'loading') connectPreview();
  }, 120);
  frame.hidden = false;
  $('#empty').hidden = true;
}

function mark() {
  $('#export').disabled = !draft(S.page);
  $('#push').disabled = !draft(S.page);
  for (const button of document.querySelectorAll('#pages button')) {
    button.querySelector('small').textContent = draft(button.dataset.path) ? 'Draft' : '';
  }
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
function selectItem(el) {
  S.sel=el;
  if (el) editSelection(el);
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
  movementStyles.textContent='[data-editpage-id] {touch-action:none;user-select:none;cursor:pointer}';
  doc.head.append(movementStyles);
  movementStyles.disabled=!$('#select').checked;
  const rest = decodeURIComponent(frame.contentWindow.location.pathname.slice(base.length));
  const page = rest.slice(rest.indexOf('/') + 1);
  const previous=S.page;
  S.page = !page || page.endsWith('/') ? page + 'index.html' : page;
  selectItem(null); mark();
  if(previous!==S.page) loadTheme(S.page).catch(err=>say(err.message,true));
  say((draft(S.page) ? 'Local draft · ' : '') + S.page);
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
  doc.addEventListener('click', (e) => {
    if (!$('#select').checked) return;
    e.preventDefault(); e.stopPropagation();
    const el=editable(e.target);
    if (el?.dataset.editpageType==='toggle' && e.target.closest('summary')) el.open=!el.open;
    selectItem(el);
  }, true);
  restoreSelection();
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
      pageButton.append(n.path,document.createElement('small'));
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
  panels.forEach(panel=>panel.open=false); clearTool(); S.sel=null;
  hov.hidden=pick.hidden=true;
};
const themeForm=$('#theme');
const repoThemeKey=()=>JSON.stringify(['EditPage style',S.owner,S.repo,S.branch]);
let pageTheme=readTheme('');
const showTheme=themeControls(themeForm,async values=>{
  if(!S.page)return say('Pull a repository and open an HTML page first.',true);
  const page=S.page,key=draftKey(page);
  try {
    const raw=await bytes(page);
    if(!raw || key!==draftKey(S.page))return;
    const source=new TextDecoder().decode(raw);
    const html=writeTheme(restyleLayout(source,pageTheme,values),values);
    localStorage.setItem(key,html);
    localStorage.setItem(repoThemeKey(),JSON.stringify(values));
    pendingSelection=S.sel?.dataset.editpageId;
    await open(page);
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
let pendingSelection=null, expandToggle=false;
async function saveLayout(change) {
  const page=S.page, key=draftKey(page);
  try {
    const raw=await bytes(page);
    if(key!==draftKey(S.page)) return;
    if(!raw) throw Error('Could not read this page. Pull the repository and try again.');
    const result=updateLayout(new TextDecoder().decode(raw),change);
    localStorage.setItem(key,writeTheme(result.source,pageTheme,true));
    $('#select').checked=true;
    pendingSelection=result.id;
    expandToggle=change.type==='toggle' && !!change.id;
    await open(page);
  } catch (error) {say(error.message,true);}
}
function restoreSelection(){
  const el=findItem(frame.contentDocument,pendingSelection);
  pendingSelection=null;
  if (el && expandToggle && el.matches('details')) el.open=true;
  expandToggle=false;
  if (!el) return;
  for(let parent=el.parentElement;parent;parent=parent.parentElement) {
    if(parent.matches('details')) parent.open=true;
  }
  selectItem(el);
  el.scrollIntoView({block:'nearest',inline:'nearest'});
  redraw();
}

const properties = $('#properties');
const bar=component('toolbar',{label:'',bg:'#ffffff'});
bar.className='property-bar';
bar.setAttribute('aria-label','Editing controls');
$('.topbar').append(bar);
bar.replaceChildren(properties,$('#status'));
let tool = null;
const title = document.createElement('strong');
const fieldLabels = {label:'Text',font:'Font',size:'Size',outline:'Outline',color:'Text colour',bg:'Background',width:'Width (px)',height:'Height (px)',href:'Destination',src:'Image URL or path',body:'Contents',buttonMode:'Clickable text',side:'Side',target:'Region',link:'Link to'};
function clearTool() {
  tool=null;
  properties.replaceChildren();
}
function field(name, value, caption=fieldLabels[name]) {
  const label=document.createElement('label');
  label.textContent=caption;
  const input=document.createElement(['font','size','color','bg','outline','radiusMode','side','target','link'].includes(name)?'select':'input');
  input.name=name;
  if (name==='side') {
    input.add(new Option('Left','left'));input.add(new Option('Right','right'));
  } else if (name==='target') {
    input.add(new Option('Main page',''));
    for (const el of frame.contentDocument?.querySelectorAll('[data-editpage-id]') || []) {
      if (!editable(el) || !container(el) || tool.previous?.contains(el)) continue;
      const {editpageId:id,editpageType:type,editpageRegion:region}=el.dataset;
      const caption=type==='sidebar' ? (region==='right'?'Right sidebar':'Left sidebar') : names[type];
      input.add(new Option(caption,id));
    }
    label.hidden=input.length===1;
  } else if (name==='link') {
    input.add(new Option('No link',''));
    for (const {path} of S.tree.filter(n=>isHtml(n.path))) input.add(new Option(path,pageLink(S.page,path)));
    input.add(new Option('Custom URL or section','custom'));
    if (value && ![...input.options].some(opt=>opt.value===value)) value='custom';
  } else if(['font','size','color','bg'].includes(name)) {
    presetMenu(input,pageTheme,name);
  } else if(name==='outline') {
    input.add(new Option('Page default ('+(pageTheme.outlines?'on':'off')+')','default'));
    input.add(new Option('Show','show'));
    input.add(new Option('Hide','hide'));
  } else if(name==='buttonMode') {
    input.type='checkbox';input.checked=!!value;
  } else if(['width','height'].includes(name)) {
    input.type='number';input.min=1;input.max=8192;input.required=true;
  } else if(name==='radiusMode') {
    input.add(new Option('Primary','primary'));input.add(new Option('Secondary','secondary'));
  }
  if(name!=='buttonMode') input.value=value ?? '';
  if(name==='href') input.placeholder=tool.type==='toolbar'?'#home | about.html':'#section or about.html';
  if(name==='color' || name==='bg') {
    const chip=document.createElement('span');
    chip.className='colour-chip';
    const paint=()=>{chip.style.backgroundColor=pageTheme.colors.find(p=>p.id===input.value)?.value || 'transparent';};
    input.addEventListener('change',paint);paint();label.append(chip);
  }
  label.append(input);properties.append(label);
  return label;
}
function configure(type, opts={}, previous=null, drop=null) {
  if(!S.page) return say('Pull a repository and open an HTML page first.',true);
  const doc=frame.contentDocument;
  const left=doc?.querySelector('[data-editpage-region=left]');
  const right=doc?.querySelector('[data-editpage-region=right]');
  if(!previous && type==='header') {
    const header=doc?.querySelector('[data-editpage-type=header]');
    if(header) {selectItem(header);return false;}
  }
  if(!previous && type==='sidebar' && left && right) {
    say('Both sides have a sidebar. Select one to edit it.',true);
    return false;
  }
  const side=left?'right':right?'left':drop?.side || 'left';
  const defaults={label:type==='toolbar'?'Home | About':names[type],radiusMode:'primary',outline:'default',
    width:240,height:144,body:type==='sidebar'?'':'Contents',side,...opts};
  const selected=choices(pageTheme,type,opts);
  const target=previous ? parentId(previous) : drop?.target ?? (container(S.sel) ? S.sel.dataset.editpageId : parentId(S.sel));
  if(!previous) {S.sel=null;redraw();}
  properties.replaceChildren(title);
  title.textContent=(previous?'Edit ':'Add ')+names[type];
  tool={type,previous,key:draftKey(S.page),point:drop?.point};
  if(type==='sidebar') {
    const input=field('side',defaults.side).lastElementChild;
    for (const [index,other] of [left,right].entries()) input.options[index].disabled=!!other && other!==previous;
  } else if(type!=='header') field('target',target);
  if(type!=='window') field('label',defaults.label,type==='image'?'Alt text':type==='toolbar'?'Labels ( | )':'Text');
  if(!['window','image'].includes(type)){
    field('font',selected.font);field('size',selected.size);field('color',selected.color);
  }
  if(type!=='text') {
    field('bg',selected.bg);
    if(['button','toggle','toolbar'].includes(type)) field('outline',defaults.outline);
    if(!structural(type)) field('radiusMode',defaults.radiusMode,'Corners');
  }
  if(['window','image'].includes(type)) {field('width',defaults.width);field('height',defaults.height);}
  if(type==='image') field('src',defaults.src);
  if(['toggle','sidebar'].includes(type)) field('body',defaults.body);
  if(type==='toolbar') field('href',defaults.href,'Destinations ( | )');
  if(type==='button' || type==='text') {
    if(type==='text') field('buttonMode',defaults.buttonMode);
    field('link',defaults.href);
    const url=field('href',defaults.href);
    const {buttonMode,link:choice}=properties.elements;
    const sync=()=>{
      choice.required=!!buttonMode?.checked;
      choice.options[0].textContent=choice.required?'Choose a page…':'No link';
      url.hidden=choice.value!=='custom';
      url.lastElementChild.required=!url.hidden;
    };
    if(buttonMode) buttonMode.onchange=()=>{
      if(!buttonMode.checked) choice.value='';
      sync();
    };
    choice.onchange=()=>{
      if(buttonMode) buttonMode.checked=!!choice.value;
      sync();
    };
    sync();
  }
  const apply=component('button',{label:previous?'Apply changes':'Insert'});
  apply.type='submit';properties.append(apply);
  return true;
}
function editSelection(el) {
  clearTool();
  try {configure(el.dataset.editpageType,JSON.parse(el.dataset.editpageOptions),el);}
  catch {say('Could not read this element’s settings.',true);}
}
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
  if(kind!=='linkText') return configure(kind,{},null,drop);
  // Wait for a destination before inserting a text link, including on a drop.
  if(configure('text',{label:'Clickable text',buttonMode:true},null,drop)) {
    title.textContent='Add Clickable text';
    properties.elements.link.focus();
  }
  return false;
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
  if(configureAddition(type,drop)) properties.requestSubmit();
};

properties.onsubmit=event=>{
  event.preventDefault();
  if(!tool || draftKey(S.page)!==tool.key) return;
  const {type,previous,point}=tool;
  const {target,link,font,size,color,bg,...fields}=Object.fromEntries(new FormData(properties));
  const options=styledOptions(pageTheme,type,fields,{font,size,color,bg});
  if(options.radiusMode) options.radius=pageTheme[options.radiusMode];
  options.buttonMode=!!properties.elements.buttonMode?.checked;
  if(type==='button' || type==='text') {
    options.href=type==='text' && !options.buttonMode ? '' : link==='custom'?options.href.trim():link;
  }
  saveLayout({type,id:previous?.dataset.editpageId,options,target,point});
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
      if (S.page===page && tool?.key===key) tool.key=draftKey(page);
      say('Pushed '+page+' · '+result.commit.sha.slice(0,7));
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
