// Only the script-free editor uses the repository file proxy.
const PREFIX = self.registration.scope + '__p/';
const PREFIX_PATH = new URL(PREFIX).pathname;
const MIME = {
  html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', json: 'application/json',
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
  ico: 'image/x-icon', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', wasm: 'application/wasm',
  txt: 'text/plain; charset=utf-8', md: 'text/markdown; charset=utf-8', glb: 'model/gltf-binary', gltf: 'model/gltf+json',
  mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg',
};

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(clients.claim()));

// Ask the editor tab that owns this session for a file's bytes.
async function ask(sid, path) {
  const all = await clients.matchAll({ type: 'window', includeUncontrolled: true });
  const editors = all.filter(client => {
    const url = new URL(client.url);
    return url.origin === self.location.origin &&
      [self.registration.scope, self.registration.scope + 'index.html'].includes(url.origin + url.pathname);
  });
  if (!editors.length) return null;
  try {
    return await Promise.any(editors.map(client => new Promise((resolve, reject) => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => { channel.port1.close(); reject(); }, 15000);
      channel.port1.onmessage = event => {
        clearTimeout(timer);
        channel.port1.close();
        if (event.data) resolve(event.data);
        else reject();
      };
      client.postMessage({ sid, path }, [channel.port2]);
    })));
  } catch { return null; }
}

async function serve(key, path) {
  if (!/^[a-f0-9-]+\.0$/i.test(key)) return new Response('Not found', { status: 404 });
  const sid = key.slice(0, -2);
  path = decodeURIComponent(path);
  if (!path || path.endsWith('/')) path += 'index.html';
  const buf = await ask(sid, path);
  if (!buf) return new Response('Not found: ' + path, { status: 404, headers: { 'Content-Type': 'text/plain' } });
  const ext = path.split('.').pop().toLowerCase();
  const headers = {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "script-src 'none'; object-src 'none'; worker-src 'none'; form-action 'none'",
  };
  return new Response(buf, { headers });
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith(PREFIX_PATH)) {
    const rest = url.pathname.slice(PREFIX_PATH.length), i = rest.indexOf('/');
    return e.respondWith(serve(i < 0 ? rest : rest.slice(0, i), i < 0 ? '' : rest.slice(i + 1)));
  }
  if (!e.clientId) return;
  // A previewed page asking for a root-absolute path such as /assets/a.bin
  e.respondWith((async () => {
    const c = await clients.get(e.clientId);
    if (c && c.url.startsWith(PREFIX)) {
      const key = new URL(c.url).pathname.slice(PREFIX_PATH.length).split('/')[0];
      return serve(key, url.pathname.slice(1));
    }
    return fetch(e.request);
  })());
});
