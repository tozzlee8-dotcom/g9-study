// 核心文件（页面、目录、单词、听力）整套存在设备上，打开时直接用，不等网络；有新版时在后台整套下载并核对，点“刷新”或下次打开时一起换。
// CORE 由 tools/build_web.mjs 填入：{ 文件: SHA-256 }，任何一个文件变了 sw.js 就会变，浏览器据此发现新版。
const CORE = {"index.html":"82de07b5bd1fe76077c94218fe44684d57035b36f672abd02a4e164ba0b0a104","manifest.json":"7577c1e092feea4d1831779f195293897254ffaa764c4358233801dfc7e65dca","icon.png":"37ac8f8532caa111f949d2945b05e6e269b2cf8fe8b6e6990ac4734c278e6296","salt.json":"10372e029c97bb615cb04379e7f6db17bcaae6595d5b9328edf25e1141a22bbf","data.bin":"21dbfbad1ed22a9d5b4e1d42dd4fb68ec93aa879065fcbfb7a1a0ab082aed132","words.bin":"fb0e5af91ab6f855e0deaf9de7f035457773bad032f435c0b9d8b913496e94f5","listen.bin":"662c49e52afd7d78dff382cf35e2c45f03bb75d2a6d1c90f0809745a95cb2f68"}, V = 'core-528b25f5a70b', C = 'g9-1' // C 存看过的图片、声音、译文
const M = ["https://cdn.jsdelivr.net/gh/tozzlee8-dotcom/g9-study@r-bb3f250f649b/","https://raw.githubusercontent.com/tozzlee8-dotcom/g9-study/r-bb3f250f649b/"] // 镜像地址
const base = new URL('./', location).pathname
const hex = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(x => x.toString(16).padStart(2, '0')).join('')
const TYPE = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', png: 'image/png' }
async function take(c, f) {
  if (await c.match(base + f)) return
  // 没变的文件从旧版复制，不重复下载
  for (const k of await caches.keys()) if (k.startsWith('core-') && k !== V) { const o = await (await caches.open(k)).match(base + f); if (o && await hex(await o.clone().arrayBuffer()) === CORE[f]) return c.put(base + f, o) }
  // 先走镜像，2 秒没好就同时走本站；校验值对得上才用
  const one = async u => { const r = await fetch(u, { cache: 'no-cache', signal: AbortSignal.timeout ? AbortSignal.timeout(90000) : undefined }); if (!r.ok) throw Error('http ' + r.status); const b = await r.arrayBuffer(); if (await hex(b) !== CORE[f]) throw Error('新旧文件混在一起，下次再试: ' + f); return new Response(b, { headers: { 'Content-Type': r.url.startsWith(location.origin) && r.headers.get('Content-Type') || TYPE[f.split('.').pop()] || 'application/octet-stream' } }) }
  const own = `${base}${f}?v=${CORE[f].slice(0, 12)}`, ms = M.map(m => one(m + f)); let r
  if (!ms.length) r = await one(own)
  else { const first = Promise.any(ms); r = await Promise.any([first, Promise.race([first.catch(() => {}), new Promise(k => setTimeout(k, 2000))]).then(x => x || one(own))]) }
  await c.put(base + f, r)
}
self.addEventListener('install', e => e.waitUntil((async () => {
  const first = !(await caches.keys()).some(k => k.startsWith('core-') && k !== V), c = await caches.open(V)
  await Promise.all(Object.keys(CORE).map(f => take(c, f)))
  if (first) await self.skipWaiting()
})()))
self.addEventListener('activate', e => e.waitUntil((async () => {
  let n = 0; for (const k of await caches.keys()) if (k.startsWith('core-') && k !== V) { await caches.delete(k); n++ }
  await self.clients.claim()
  if (n) for (const c of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) c.postMessage('new') // 告诉还开着旧页面的窗口
})()))
self.addEventListener('message', e => { if (e.data === 'use') self.skipWaiting() })
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith(base)) return
  const f = u.pathname.slice(base.length) || 'index.html'
  if (CORE[f]) return e.respondWith(caches.open(V).then(c => c.match(base + f)).catch(() => {}).then(h => h || fetch(e.request)))
  if (!/^(img|au|tr)\//.test(f)) return
  const net = () => fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(C).then(x => x.put(e.request, c)).catch(() => {}) } return r })
  const hit = caches.open(C).then(c => c.match(e.request)).catch(() => {})
  e.respondWith(hit.then(h => h || net()))
})
