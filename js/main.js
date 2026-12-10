// EditPage v1: pull a repo, preview it safely, select elements.
const $ = (s) => document.querySelector(s);
const API = 'https://api.github.com';
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', ico: 'image/x-icon', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf' };
const S = { owner: '', repo: '', tree: [], cache: new Map(), page: null };
const frame = $('#frame');

const say = (msg, bad) => { const el = $('#status'); el.textContent = msg; el.classList.toggle('bad', !!bad); };
const ext = (p) => p.split('.').pop().toLowerCase();

// ---------- GitHub ----------
async function gh(path) {
  const token = sessionStorage.getItem('ep-token');
  const headers = { Accept: 'application/vnd.github+json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const r = await fetch(API + path, { headers });
  if (!r.ok) {
    const why = { 401: 'GitHub rejected the token.', 404: 'Repository not found, or the token cannot access it.', 403: 'GitHub refused the request. You may have hit the rate limit; adding a token raises it.' };
    throw new Error(why[r.status] || 'GitHub error ' + r.status);
  }
  return r.json();
}

function parseRepo(v) {
  const m = v.trim().replace(/\.git$/, '').replace(/\/$/, '').match(/(?:github\.com[/:])?([\w.-]+)\/([\w.-]+)$/i);
  return m ? { owner: m[1], repo: m[2] } : null;
}

async function blob(path) {
  const node = S.tree.find((n) => n.path === path);
  if (!node) return null;
  if (!S.cache.has(path)) {
    const b = await gh(`/repos/${S.owner}/${S.repo}/git/blobs/${node.sha}`);
    S.cache.set(path, b.content.replace(/\n/g, ''));
  }
  return S.cache.get(path);
}
async function text(path) {
  const b = await blob(path);
  if (b == null) return null;
  return new TextDecoder().decode(Uint8Array.from(atob(b), (c) => c.charCodeAt(0)));
}
async function dataUri(path) {
  const node = S.tree.find((n) => n.path === path);
  if (!node || node.size > 2e6) return null;
  const b = await blob(path);
  return `data:${MIME[ext(path)] || 'application/octet-stream'};base64,${b}`;
}

// Resolve a relative link against the file that contains it. Returns a repo path or null.
function resolve(from, href) {
  if (!href || /^(#|[a-z][a-z0-9+.-]*:|\/\/)/i.test(href)) return null;
  return decodeURIComponent(new URL(href.split(/[?#]/)[0], 'http://x/' + from).pathname.slice(1));
}

// ---------- Preview ----------
async function inlineCss(path, css) {
  const re = /url\(\s*['"]?([^'")]+)['"]?\s*\)/g;
  const urls = [...new Set([...css.matchAll(re)].map((m) => m[1]))];
  const map = {};
  await Promise.all(urls.map(async (u) => { const p = resolve(path, u); map[u] = p && await dataUri(p); }));
  return css.replace(re, (m, u) => (map[u] ? `url("${map[u]}")` : m));
}

// Runs inside the preview. Serialised with toString(), so it must not use outer variables.
function agent() {
  const st = document.createElement('style');
  st.textContent = '.__h{outline:2px dashed #5b3df5!important;outline-offset:-2px}.__s{outline:2px solid #5b3df5!important;outline-offset:-2px}';
  document.head.appendChild(st);
  let hov = null, sel = null;
  const path = (el) => {
    const p = [];
    for (; el && el !== document.documentElement; el = el.parentElement) {
      let i = 1, s = el;
      while ((s = s.previousElementSibling)) i++;
      p.unshift(el.tagName.toLowerCase() + ':nth-child(' + i + ')');
    }
    return p.join(' > ');
  };
  document.addEventListener('mouseover', (e) => { hov && hov.classList.remove('__h'); hov = e.target; hov.classList.add('__h'); });
  document.addEventListener('click', (e) => {
    e.preventDefault(); e.stopPropagation();
    sel && sel.classList.remove('__s');
    sel = e.target; sel.classList.add('__s');
    const a = sel.closest('a[href]'), r = sel.getBoundingClientRect();
    parent.postMessage({
      type: 'ep-select', tag: sel.tagName.toLowerCase(), id: sel.id,
      classes: [...sel.classList].filter((c) => c[0] !== '_' || c[1] !== '_').join(' '),
      text: (sel.childElementCount ? '' : sel.textContent).trim().slice(0, 120),
      path: path(sel), href: a ? a.getAttribute('href') : '',
      w: Math.round(r.width), h: Math.round(r.height),
    }, '*');
  }, true);
}

async function build(path) {
  const doc = new DOMParser().parseFromString(await text(path), 'text/html');
  const run = $('#scripts').checked;

  for (const l of doc.querySelectorAll('link[rel~="stylesheet"]')) {
    const p = resolve(path, l.getAttribute('href')), css = p && await text(p);
    if (css == null) continue;
    const s = doc.createElement('style');
    s.textContent = await inlineCss(p, css);
    l.replaceWith(s);
  }
  for (const l of doc.querySelectorAll('link[rel~="icon"]')) l.remove();

  for (const s of doc.querySelectorAll('script')) {
    if (!run) { s.remove(); continue; }
    const src = s.getAttribute('src');
    if (!src) continue;
    const p = resolve(path, src), code = p && await text(p);
    if (code != null) { s.removeAttribute('src'); s.removeAttribute('type'); s.textContent = code.replace(/<\/script/gi, '<\\/script'); }
  }
  if (!run) for (const el of doc.querySelectorAll('*')) for (const a of [...el.attributes]) if (a.name.startsWith('on')) el.removeAttribute(a.name);

  for (const img of doc.querySelectorAll('img[src], source[src]')) {
    const p = resolve(path, img.getAttribute('src')), uri = p && await dataUri(p);
    if (uri) img.setAttribute('src', uri);
  }

  const tag = doc.createElement('script');
  tag.textContent = `(${agent})()`;
  doc.body.appendChild(tag);
  return '<!doctype html>' + doc.documentElement.outerHTML;
}

async function open(path) {
  S.page = path;
  document.querySelectorAll('#tree button').forEach((b) => (b.dataset.path === path ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  say('Building preview...');
  try {
    frame.srcdoc = await build(path);
    frame.hidden = false;
    $('#empty').hidden = true;
    $('#info').textContent = 'Click an element in the preview.';
    say(`${S.owner}/${S.repo}: ${path}`);
  } catch (e) { say(e.message, true); }
}

// ---------- UI ----------
function renderTree() {
  const ul = $('#tree');
  ul.replaceChildren();
  for (const n of [...S.tree].sort((a, b) => a.path.localeCompare(b.path))) {
    const depth = n.path.split('/').length - 1, name = n.path.split('/').pop();
    const li = document.createElement('li');
    li.style.paddingLeft = depth * 12 + 'px';
    if (/\.html?$/i.test(n.path)) {
      const b = document.createElement('button');
      b.type = 'button'; b.dataset.path = n.path; b.textContent = name;
      b.addEventListener('click', () => open(n.path));
      li.append(b);
    } else {
      const s = document.createElement('span');
      s.className = 'file'; s.textContent = name;
      li.append(s);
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

function showInfo(d) {
  const rows = [['Element', `<${d.tag}>`], ['Id', d.id || 'none'], ['Classes', d.classes || 'none'], ['Size', `${d.w} x ${d.h}px`], ['Text', d.text || 'none']];
  const dl = document.createElement('dl');
  for (const [k, v] of rows) {
    const dt = Object.assign(document.createElement('dt'), { textContent: k });
    const dd = document.createElement('dd'), c = document.createElement('code');
    c.textContent = v; dd.append(c); dl.append(dt, dd);
  }
  const out = [dl];
  const target = resolve(S.page, d.href);
  if (target && S.tree.some((n) => n.path === target && /\.html?$/i.test(n.path))) {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: `Open ${target}` });
    b.addEventListener('click', () => open(target));
    out.push(b);
  }
  $('#info').replaceChildren(...out);
}

$('#connect').addEventListener('submit', async (e) => {
  e.preventDefault();
  const r = parseRepo($('#repo').value);
  if (!r) return say('Enter a repository like owner/repo or a GitHub link.', true);
  const t = $('#token').value.trim();
  t ? sessionStorage.setItem('ep-token', t) : sessionStorage.removeItem('ep-token');
  say('Pulling site...');
  try {
    const info = await gh(`/repos/${r.owner}/${r.repo}`);
    const tr = await gh(`/repos/${r.owner}/${r.repo}/git/trees/${info.default_branch}?recursive=1`);
    Object.assign(S, r, { tree: tr.tree.filter((n) => n.type === 'blob'), cache: new Map() });
    renderTree(); check();
    const start = S.tree.find((n) => n.path === 'index.html') || S.tree.find((n) => /\.html?$/i.test(n.path));
    start ? await open(start.path) : say('No HTML files found in this repository.', true);
  } catch (err) { say(err.message, true); }
});

addEventListener('message', (e) => { if (e.source === frame.contentWindow && e.data && e.data.type === 'ep-select') showInfo(e.data); });
$('#scripts').addEventListener('change', () => S.page && open(S.page));
document.querySelectorAll('.seg button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('.seg button').forEach((o) => o.setAttribute('aria-pressed', o === b));
  frame.style.setProperty('--w', b.dataset.w);
}));
