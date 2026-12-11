// EditPage v1: pull a repo, preview it exactly as GitHub Pages would serve it, select elements.
const $ = (s) => document.querySelector(s);
const API = 'https://api.github.com';
const S = { owner: '', repo: '', branch: '', token: '', tree: [], cache: new Map(), page: null, sel: null, sid: crypto.randomUUID().slice(0, 8) };
let publishedUrl = null;
let showingPublished = false;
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
async function bytes(path) {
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
  showingPublished = false;
  frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups');
  S.page = path; mark();
  say('Loading ' + path + '...');
  frame.src = new URL(`__p/${S.sid}.${$('#scripts').checked ? 1 : 0}/${enc(path)}`, document.baseURI).href;
  frame.hidden = false;
  $('#empty').hidden = true;
}

function mark() {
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
frame.addEventListener('load', () => {
  if (showingPublished) return;
  let doc, base;
  try { doc = frame.contentDocument; base = new URL('__p/', document.baseURI).pathname; } catch { return; }
  if (!doc || !doc.body) return;
  const rest = decodeURIComponent(frame.contentWindow.location.pathname.slice(base.length));
  const page = rest.slice(rest.indexOf('/') + 1);
  S.page = !page || page.endsWith('/') ? page + 'index.html' : page;
  S.sel = null; hov.hidden = pick.hidden = true; mark();
  say(`${S.owner}/${S.repo}: ${S.page}`);
  $('#info').textContent = 'Click an element in the preview.';
  doc.addEventListener('mouseover', (e) => place(hov, e.target), true);
  doc.addEventListener('mouseleave', () => { hov.hidden = true; });
  doc.addEventListener('scroll', redraw, true);
  doc.addEventListener('click', (e) => {
    if (!$('#select').checked) return;
    e.preventDefault(); e.stopPropagation();
    S.sel = e.target; place(pick, S.sel); showInfo(S.sel);
  }, true);
});
addEventListener('resize', redraw);
$('#select').addEventListener('change', () => {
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
      const b = document.createElement('button');
      b.type = 'button'; b.dataset.path = n.path; b.textContent = name;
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
      if (!showingPublished || frame.src !== publishedUrl) openPublished();
    } else if (start) await open(start.path);
    else say('No HTML files found in this repository.', true);
  } catch (err) { say(err.message, true); }
});

$('#scripts').addEventListener('change', () => publishedUrl && !$('#select').checked && $('#scripts').checked ? openPublished() : S.page && open(S.page));
document.querySelectorAll('.seg button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('.seg button').forEach((o) => o.setAttribute('aria-pressed', o === b));
  frame.style.setProperty('--w', b.dataset.w);
  setTimeout(redraw, 0);
}));
