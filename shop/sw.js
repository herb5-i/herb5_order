// 허브아이 앱 설치용 서비스 워커: 화면 문서만 네트워크 우선, 끊겼을 때만 저장본을 보여 줘요. 데이터 요청은 건드리지 않아요.
const C = 'herb5-shell-v1';   // v3: 상태창 알림 아이콘 (2026-12-16)
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || r.mode !== 'navigate' || new URL(r.url).origin !== self.location.origin) return;
  e.respondWith(fetch(r).then(res => { if (res.ok) { const cp = res.clone(); caches.open(C).then(c => c.put('./', cp)).catch(() => {}); } return res; })
    .catch(() => caches.open(C).then(c => c.match('./')).then(m => m || new Response('인터넷 연결을 확인해 주세요', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }))));
});
// 상태창 알림(푸시): 사이트가 꺼져 있어도 휴대폰 상태창에 띄워요 · 진동 · 알림음은 휴대폰 설정대로 (안드로이드는 진동 모양도)
self.addEventListener('push', e => {
  let j = {}; try { j = e.data ? e.data.json() : {}; } catch (er) { j = { data: { title: '허브아이', body: e.data ? e.data.text() : '' } }; }
  const d = j.data || j.notification || j, url = new URL('./#h5go=' + encodeURIComponent(d.go || ''), self.registration.scope).href;
  e.waitUntil(self.registration.showNotification(d.title || '허브아이', { body: d.body || '', tag: d.tag || 'h5', renotify: true, requireInteraction: true,
    vibrate: [500, 200, 500, 200, 500], icon: 'icon-hi-192.png?v=2', badge: 'badge-hi-96.png?v=2', data: { url, go: d.go || '' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close(); const d = e.notification.data || {};
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(L => {
    const w = L.find(c => c.url.startsWith(self.registration.scope)); if (w) { w.postMessage({ h5push: d.go || '' }); return w.focus(); }
    return self.clients.openWindow(d.url || self.registration.scope); }));
});
