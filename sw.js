// PCAM offline support: app files + fonts + AI libraries/models are cached after first use.
const APP = 'pcam-app-v45', LIBS = 'clipdraft-libs-v1';
const SHELL = ['./', './index.html', './app.js', './commands.js', './sfx.js', './layers.js', './grade.js', './extras.js', './more.js', './view.js', './media.js', './cloud.js', './render.js', './pro.js', './ui.js', './help.js', './edits.js', './select.js', './auto.js', './perf.js', './native.js', './privacy.html', './lib/mediabunny.min.mjs', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];
const LIB_HOSTS = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com', 'storage.googleapis.com', 'huggingface.co', 'cdn-lfs.huggingface.co', 'cas-bridge.xethub.hf.co'];
self.addEventListener('install', e => { e.waitUntil(caches.open(APP).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== APP && k !== LIBS).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.origin === location.origin) {
    if (u.search.includes('load=')) return;            // dev test files
    // network first for the app (so updates arrive), cache as fallback offline
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const c = r.clone(); caches.open(APP).then(x => x.put(e.request, c)); } return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('./index.html'))));
  } else if (LIB_HOSTS.some(h => u.hostname === h || u.hostname.endsWith('.' + h))) {
    // cache first for libraries, fonts and AI models (they never change for a pinned URL)
    e.respondWith(caches.open(LIBS).then(c => c.match(e.request).then(hit => hit || fetch(e.request).then(r => { if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()); return r; }))));
  }
});
