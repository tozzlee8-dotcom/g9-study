// 看过的资料存在设备上，离线也能再看。资料以加密形式缓存；页面和目录优先用网上的最新版。
const C = 'g9-1'
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return
  const save = r => { if (r.ok) { const c = r.clone(); caches.open(C).then(x => x.put(e.request, c)).catch(() => {}) } return r }
  if (/\/(img|au)\//.test(u.pathname)) e.respondWith(caches.match(e.request).catch(() => {}).then(h => h || fetch(e.request).then(save)))
  else e.respondWith((e.request.mode === 'navigate' ? fetch(e.request) : fetch(e.request.url, { cache: 'no-cache' })).then(save).catch(() => caches.match(e.request, { ignoreSearch: true }).then(h => h || Response.error())))
})
