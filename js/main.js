import { component, names, sidebarCSS } from './components.js?v=elements2';
// EditPage v1: pull a repo, preview it exactly as GitHub Pages would serve it, select elements.
const $ = (s) => document.querySelector(s);
const API = 'https://api.github.com';
const S = { owner: '', repo: '', branch: '', token: '', tree: [], cache: new Map(), page: null, sel: null, sid: crypto.randomUUID().slice(0, 8) };
let publishedUrl = null;
let showingPublished = false;
let readyTimer;
let connectedDocument;
const frame = $('#frame'), hov = $('#hov'), pick = $('#pick');
const say = (msg, bad) => { const el = $('#status'); el.textContent = msg; el.classList.toggle('bad', !!bad); };
const isHtml = (p) => /\.html?$/i.test(p);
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
    throw new Error(why[r.status] || 'GitHub error ' + r.status);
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
  const node = S.tree.find((n) => n.path === path);
  if (!node) return null;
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
  const sha = S.tree.find(n => n.path === path)?.sha;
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

// Resolve a link against the current page. Returns a repo path or null.
function resolve(from, href) {
  if (!href || /^(#|[a-z][a-z0-9+.-]*:|\/\/)/i.test(href)) return null;
  return decodeURIComponent(new URL(href.split(/[?#]/)[0], 'http://x/' + from).pathname.slice(1));
}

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
  $('#info').textContent = 'Turn on Select elements to inspect the repository source.';
  say('Published preview');
}

async function open(path) {
  try { await swReady; } catch (e) { return say(e.message, true); }
  clearTool();
  showingPublished = false;
  frame.setAttribute('sandbox', 'allow-same-origin');
  S.sel = null;
  S.page = path; mark();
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
  document.querySelectorAll('#tree button').forEach((b) => (b.dataset.path === S.page ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
}

function place(div, el) {
  if (!el || !el.isConnected || !$('#select').checked) { div.hidden = true; return; }
  const r = el.getBoundingClientRect();
  Object.assign(div.style, { left: frame.offsetLeft + r.left + 'px', top: frame.offsetTop + r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  div.hidden = false;
}
const redraw = () => { place(pick, S.sel); if (!S.sel) hov.hidden = true; };

function cssPath(el) {
  const p = [];
  for (; el && el.nodeType === 1 && el !== el.ownerDocument.documentElement; el = el.parentElement) {
    let i = 1, s = el;
    while ((s = s.previousElementSibling)) i++;
    p.unshift(el.tagName.toLowerCase() + ':nth-child(' + i + ')');
  }
  return p.join(' > ');
}

function showInfo(el) {
  const r = el.getBoundingClientRect(), cls = el.getAttribute('class') || '';
  const rows = [['Element', `<${el.tagName.toLowerCase()}>`], ['Id', el.id || 'none'], ['Classes', cls || 'none'],
    ['Size', `${Math.round(r.width)} x ${Math.round(r.height)}px`], ['Text', (el.childElementCount ? '' : el.textContent).trim().slice(0, 120) || 'none'], ['Path', cssPath(el)]];
  const dl = document.createElement('dl');
  for (const [k, v] of rows) {
    const dt = Object.assign(document.createElement('dt'), { textContent: k });
    const dd = document.createElement('dd'), c = document.createElement('code');
    c.textContent = v; dd.append(c); dl.append(dt, dd);
  }
  const out = [dl];
  const a = el.closest('a[href]'), target = a && resolve(S.page, a.getAttribute('href'));
  if (target && S.tree.some((n) => n.path === target && isHtml(n.path))) {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: `Open ${target}` });
    b.addEventListener('click', () => open(target));
    out.push(b);
  }
  $('#info').replaceChildren(...out);
}

// Runs on every page load in the preview. The preview is same-origin, so the editor reads its DOM directly
// and draws its outlines in its own overlay, leaving the site's own markup untouched.
function connectPreview() {
  if (showingPublished) return;
  let doc, base;
  try { doc = frame.contentDocument; base = new URL('__p/', document.baseURI).pathname; } catch { return; }
  if (!doc?.body || connectedDocument === doc || !doc.URL.startsWith(new URL('__p/', document.baseURI).href)) return;
  clearInterval(readyTimer);
  connectedDocument = doc;
  const rest = decodeURIComponent(frame.contentWindow.location.pathname.slice(base.length));
  const page = rest.slice(rest.indexOf('/') + 1);
  S.page = !page || page.endsWith('/') ? page + 'index.html' : page;
  S.sel = null; hov.hidden = pick.hidden = true; mark();
  say((draft(S.page) ? 'Local draft · ' : '') + S.page);
  $('#info').textContent = 'Click an element in the preview.';
  doc.addEventListener('mouseover', (e) => place(hov, e.target), true);
  doc.addEventListener('mouseleave', () => { hov.hidden = true; });
  doc.addEventListener('scroll', redraw, true);
  doc.addEventListener('click', (e) => {
    if (!$('#select').checked) return;
    e.preventDefault(); e.stopPropagation();
    S.sel = e.target.closest('[data-editpage-id]') || e.target; place(pick, S.sel); showInfo(S.sel); editSelection(S.sel);
  }, true);
  restoreSelection();
}
frame.addEventListener('load',connectPreview);
addEventListener('resize', redraw);
$('#select').addEventListener('change', () => {
  clearTool();
  if (draft(S.page) && !showingPublished) { hov.hidden = pick.hidden = true; return; }
  if (publishedUrl && !$('#select').checked && $('#scripts').checked) return openPublished();
  if (showingPublished && S.page) return open(S.page);
  hov.hidden = true; redraw();
});

// ---------- UI ----------
function renderTree() {
  const ul = $('#tree');
  ul.replaceChildren();
  for (const n of [...S.tree].sort((a, b) => a.path.localeCompare(b.path))) {
    const depth = n.path.split('/').length - 1, name = n.path.split('/').pop();
    const li = document.createElement('li');
    li.style.paddingLeft = depth * 12 + 'px';
    if (isHtml(n.path)) {
      const b = component('button',{label:name});
      b.dataset.path = n.path;
      b.addEventListener('click', () => { $('#select').checked = true; open(n.path); });
      li.append(b);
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

$('#connect').addEventListener('submit', async (e) => {
  e.preventDefault();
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
    const tr = await gh(`/repos/${r.owner}/${r.repo}/git/trees/${info.default_branch}?recursive=1`);
    Object.assign(S, r, { branch: info.default_branch, tree: tr.tree.filter((n) => n.type === 'blob'), cache: new Map() });
    renderTree(); check();
    const start = S.tree.find((n) => n.path === 'index.html') || S.tree.find((n) => isHtml(n.path));
    S.page = start?.path || null;
    mark();
    if (publishedUrl && !$('#select').checked && $('#scripts').checked) {
      if (draft(S.page)) await open(S.page);
      else if (!showingPublished || frame.src !== publishedUrl) openPublished();
    } else if (start) await open(start.path);
    else say('No HTML files found in this repository.', true);
  } catch (err) { say(err.message, true); }
});

for (const id of ['export','push']) {
  const original=document.getElementById(id);
  const button=component('button',{label:original.textContent});
  button.id=id;
  button.disabled=original.disabled;
  original.replaceWith(button);
}
const widths=$('.seg');
const widthOptions=[...widths.children];
const widthToolbar=component('toolbar',{label:widthOptions.map(b=>b.textContent).join(' | ')});
widthToolbar.className='seg';
widthToolbar.setAttribute('aria-label','Preview width');
widthToolbar.querySelectorAll('button').forEach((button,i)=>{
  button.dataset.w=widthOptions[i].dataset.w;
  button.setAttribute('aria-pressed',widthOptions[i].getAttribute('aria-pressed'));
});
widths.replaceWith(widthToolbar);
$('#scripts').addEventListener('change', () => publishedUrl && !$('#select').checked && $('#scripts').checked ? openPublished() : S.page && open(S.page));
document.querySelectorAll('.seg button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('.seg button').forEach((o) => o.setAttribute('aria-pressed', o === b));
  frame.style.setProperty('--w', b.dataset.w);
  setTimeout(redraw, 0);
}));

// The chrome uses the same components as the palette.
const sharedStyles=document.createElement('style');
sharedStyles.textContent=sidebarCSS;
document.head.append(sharedStyles);
for (const [id, label, width] of [['left','Library',200],['right','Inspector',230]]) {
  const panel = document.getElementById(id);
  const sidebar = component('sidebar',{label,width});
  sidebar.lastElementChild.replaceChildren(...panel.childNodes);
  panel.append(sidebar);
}
const repoDetails = $('#repos details');
const repoToggle = component('toggle',{label:'Add Repo'});
repoToggle.lastElementChild.append($('#connect'));
repoDetails.replaceWith(repoToggle);
const pullButton = component('button',{label:'Pull site'});
pullButton.type='submit';
$('#connect button').replaceWith(pullButton);
const tabs = component('toolbar',{label:'Repositories | Elements'});
$('#tabs').append(tabs);
const tabButtons = [...tabs.querySelectorAll('button')];
function switchTab(elements) {
  $('#repos').hidden = elements;
  $('#elements').hidden = !elements;
  tabButtons.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===Number(elements))));
}
tabButtons.forEach((button,i)=>button.onclick=()=>switchTab(i===1));
switchTab(false);

const properties = $('#properties');
let tool = null;
const title = document.createElement('strong');
const fieldLabels = {label:'Text',font:'Font',size:'Size (px)',color:'Text colour',bg:'Background',width:'Width (px)',height:'Height (px)',href:'Destination',src:'Image URL or path',body:'Contents',buttonMode:'Text button'};
function clearTool() {
  tool=null;
  properties.replaceChildren();
}
function field(name, value, caption=fieldLabels[name]) {
  const label=document.createElement('label');
  label.textContent=caption;
  const input=document.createElement(name==='font'?'select':'input');
  input.name=name;
  if(name==='font') {
    for(const family of ['system-ui, sans-serif','Arial, sans-serif','Georgia, serif','monospace']) input.add(new Option(family.split(',')[0],family));
  } else if(name==='buttonMode') {
    input.type='checkbox';input.checked=!!value;
  } else if(['size','width','height'].includes(name)) {
    input.type='number';input.min=1;input.max=name==='size'?256:8192;input.required=true;
  } else if(['color','bg'].includes(name)) input.type='color';
  if(name!=='buttonMode') input.value=value ?? '';
  if(name==='href') input.placeholder=tool.type==='toolbar'?'#home | about.html':'#section or about.html';
  label.append(input);properties.append(label);
  return label;
}
function configure(type, opts={}, previous=null, existing=false) {
  const page=S.page;
  if(!page) {say('Pull a repository and open an HTML page first.',true);return;}
  const defaults={label:type==='toolbar'?'Home | About':names[type],font:'system-ui, sans-serif',size:type==='header'?24:15,color:'#202433',bg:'#ffffff',width:240,height:144,body:'Contents',...opts};
  properties.replaceChildren(title);
  title.textContent=(previous?'Edit ':'Add ')+names[type];
  tool={type,previous,existing,key:draftKey(page),defaults};
  if(type!=='window') field('label',defaults.label,type==='image'?'Alt text':type==='toolbar'?'Labels ( | )':'Text');
  if(!['window','image'].includes(type)){
    field('font',defaults.font);field('size',defaults.size);field('color',defaults.color);
  }
  if(!['text','header'].includes(type)) field('bg',defaults.bg);
  if(['sidebar','window','image'].includes(type)) field('width',defaults.width);
  if(['window','image'].includes(type)) field('height',defaults.height);
  if(type==='image') field('src',defaults.src);
  if(['toggle','sidebar'].includes(type)) field('body',defaults.body);
  if(type==='text' && !existing) field('buttonMode',defaults.buttonMode);
  if(['button','toolbar'].includes(type)||type==='text'&&!existing) {
    const link=field('href',defaults.href,type==='toolbar'?'Destinations ( | )':'Destination');
    const mode=properties.elements.buttonMode;
    if(mode){const sync=()=>{link.hidden=!mode.checked;link.style.display=mode.checked?'grid':'none'};mode.onchange=sync;sync();}
  }
  const apply=component('button',{label:previous?'Apply changes':'Insert'});
  apply.type='submit';properties.append(apply);
}
for(const [type,label] of Object.entries(names)){
  const button=component('button',{label});
  button.onclick=()=>configure(type);
  $('#elements').append(button);
}
function editSelection(el){
  clearTool();
  if(el.dataset.editpageId && el.dataset.editpageOptions) {
    try {configure(el.dataset.editpageType,JSON.parse(el.dataset.editpageOptions),el);} catch {}
  } else if (!el.childElementCount && el.matches('p,h1,h2,h3,h4,h5,h6,a[href],button')) {
    const type=el.matches('a,button')?'button':el.matches('p')?'text':'header';
    configure(type,{label:el.textContent,href:el.getAttribute('href')||''},el,true);
  }
}
function replaceOnce(source, old, replacement) {
  const start=source.indexOf(old);
  if(start<0 || source.indexOf(old,start+old.length)>=0) throw Error('This element could not be matched uniquely to its source.');
  return source.slice(0,start)+replacement+source.slice(start+old.length);
}
function withSidebarStyle(source) {
  if(source.includes('<style data-editpage-sidebar>')) return source;
  const style='<style data-editpage-sidebar>'+sidebarCSS+'</style>';
  const headEnd=source.search(/<\/head\s*>/i);
  return headEnd<0 ? insertBeforeBodyEnd(source,style) : source.slice(0,headEnd)+style+source.slice(headEnd);
}
function childContainer(el) {
  if(!el?.dataset.editpageId) return null;
  if(el.dataset.editpageType==='window') return el;
  if(['toggle','sidebar'].includes(el.dataset.editpageType)) return el.lastElementChild;
  return null;
}
function insertBeforeBodyEnd(source, markup){
  const endings=[...source.matchAll(/<\/body\s*>/gi)];
  const offset=endings.length?endings.at(-1).index:source.length;
  return source.slice(0,offset)+'\n'+markup+'\n'+source.slice(offset);
}
properties.onsubmit=async event=>{
  event.preventDefault();
  const action=tool;
  if(!action||draftKey(S.page)!==action.key)return;
  const page=S.page;
  const options=Object.fromEntries(new FormData(properties));
  options.buttonMode=!!properties.elements.buttonMode?.checked;
  try {
    const raw=await bytes(page);
    if(!raw||action!==tool||action.key!==draftKey(S.page))return;
    let source=new TextDecoder().decode(raw);
    let el=component(action.type,options);
    if(action.existing){
      const old=action.previous;
      const copy=old.cloneNode(false);
      copy.append(...el.childNodes);
      for(const [key,prop] of [['font','fontFamily'],['size','fontSize'],['color','color'],['bg','backgroundColor']]){
        if(options[key]!==undefined && String(options[key])!==String(action.defaults[key])) copy.style[prop]=el.style[prop];
      }
      if(copy.matches('a')) copy.setAttribute('href',el.getAttribute('href')||'');
      if(copy.matches('button') && options.href) throw Error('To add navigation, insert a linked button. Existing button handlers are preserved.');
      el=copy;
    } else {
      el.dataset.editpageId=action.previous?.dataset.editpageId || crypto.randomUUID();
      el.dataset.editpageType=action.type;
      el.dataset.editpageOptions=JSON.stringify(options);
    }
    if(action.type==='sidebar') source=withSidebarStyle(source);
    if(action.previous){
      const before=childContainer(action.previous), after=childContainer(el);
      if(before && after) {
        // Keep nested components and externally added markup when editing the shell.
        if(action.type==='window' || options.body===action.defaults.body) {
          after.replaceChildren(...Array.from(before.childNodes,n=>n.cloneNode(true)));
        } else {
          const original=component(action.type,action.defaults).lastElementChild.innerHTML;
          if(!before.innerHTML.startsWith(original)) throw Error('This container has custom contents. Keep the Contents field unchanged to preserve them.');
          after.insertAdjacentHTML('beforeend',before.innerHTML.slice(original.length));
        }
      }
      // Native disclosure controls can change their open state during use.
      const old=action.previous.cloneNode(true);
      if(old.matches('details[data-editpage-id]'))old.open=true;
      source=replaceOnce(source,old.outerHTML,el.outerHTML);
    } else if(S.sel?.isConnected && S.sel.ownerDocument===frame.contentDocument && source.includes(S.sel.outerHTML)){
      const parent=S.sel.cloneNode(true), container=childContainer(parent);
      if(container) container.append(el.cloneNode(true));
      source=replaceOnce(source,S.sel.outerHTML,container ? parent.outerHTML : S.sel.outerHTML+'\n'+el.outerHTML);
    } else source=insertBeforeBodyEnd(source,el.outerHTML);
    localStorage.setItem(action.key,source);
    $('#select').checked=true;
    pendingSelection=el.dataset.editpageId||null;
    await open(page);
  } catch(error){say(error.message,true);}
};
let pendingSelection=null;
function restoreSelection(){
  if(!pendingSelection||showingPublished)return;
  const el=frame.contentDocument?.querySelector('[data-editpage-id="'+CSS.escape(pendingSelection)+'"]');
  if(!el)return;
  pendingSelection=null;
  S.sel=el;el.scrollIntoView({block:'nearest'});place(pick,el);showInfo(el);editSelection(el);
}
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
  if(!token){say('Enter a repository write token under Add Repo to push this page.',true);return;}
  const target=S.owner+'/'+S.repo, branch=S.branch;
  const entry=S.tree.find(item=>item.path===page);
  if(!entry || !confirm('Commit '+page+' to '+target+' on '+branch+'?'))return;
  $('#push').disabled=true;
  try {
    const data=new TextEncoder().encode(html);
    let binary='';
    for(let i=0;i<data.length;i+=8192)binary+=String.fromCharCode(...data.subarray(i,i+8192));
    const response=await fetch(API+'/repos/'+target+'/contents/'+enc(page),{
      method:'PUT',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({message:'Edit '+page+' with EditPage',branch,sha:entry.sha,content:btoa(binary)})
    });
    if(!response.ok)throw Error(response.status===409?'The page changed on GitHub. Download your draft and pull the latest source.':'GitHub refused the commit ('+response.status+'). Your draft is available to download.');
    const result=await response.json();
    if(S.tree.includes(entry)){
      const current=localStorage.getItem(key);
      entry.sha=result.content.sha;
      S.cache.set(page,data.buffer);
      if(current && current!==html)localStorage.setItem(draftKey(page),current);
      localStorage.removeItem(key);
      say('Pushed '+page+' · '+result.commit.sha.slice(0,7));
    }
  }catch(error){say(error.message,true);}
  finally{mark();}
};
