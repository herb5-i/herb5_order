// 화면 틀만 기억해요. 파일 · 목록(/api)은 절대 저장하지 않아요 → 서버가 꺼지면 '연결 안 됨'으로 솔직하게 보여요.
const V = 'hc-shell-1'
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(['/', '/theme.js', '/icon-192.png', '/manifest.webmanifest'])).then(() => self.skipWaiting())) })
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())) })
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api')) return
  if (e.request.mode === 'navigate') { e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(V).then(x => x.put('/', c))) } return r }).catch(() => caches.match('/'))); return }
  if (u.pathname.startsWith('/assets/')) e.respondWith(caches.match(e.request).then(m => m || fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(V).then(x => x.put(e.request, c))) } return r })))
  else e.respondWith(fetch(e.request).catch(() => caches.match(e.request).then(m => m || Response.error())))
})
