// Service worker: يجعل الواجهة سريعة وتعمل (هيكلها) بدون إنترنت. لا يخزّن بيانات Supabase ولا واجهات /api.
const VERSION = 'bs-app-v2';
const SHELL = ['/app.html', '/app.css', '/app.js', '/manifest.webmanifest', '/assets/icon-192.png', '/assets/lion-logo.jpg', '/assets/header-banner.jpg', '/assets/favicon.svg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  // صفحات وملفات الواجهة: الشبكة أولًا ثم النسخة المخزنة (تحديثات فورية عند وجود إنترنت)
  if (req.mode === 'navigate' || /\.(html|js|css|webmanifest)$/.test(url.pathname)) {
    e.respondWith(fetch(req).then(res => { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); return res; })
      .catch(() => caches.match(req).then(r => r || caches.match('/app.html'))));
    return;
  }
  // الصور والأيقونات: المخزن أولًا
  e.respondWith(caches.match(req).then(r => r || fetch(req).then(res => { if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); } return res; })));
});
