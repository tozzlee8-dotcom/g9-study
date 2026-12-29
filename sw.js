// 核心文件（页面、目录、单词、听力）整套存在设备上，打开时直接用，不等网络；有新版时在后台整套下载并核对，点“刷新”或下次打开时一起换。
// CORE 由 tools/build_web.mjs 填入：{ 文件: SHA-256 }，任何一个文件变了 sw.js 就会变，浏览器据此发现新版。
const CORE = {"index.html":"5a914945e1b6f1adc3c330a672699016dc607613139603fa3d43a67136c6c142","style.css":"de9ed4f0afadc953661cec02e6461243586a43b597ae70f455a5cbb761bd7895","app.js":"dd42d63fef49e03be83da9cd59af38fd57fccd52b9b6b3f8367580afd58a7154","words.js":"220c6ea29722c1c54a1161beb08d7e8aa3ca8824db49071e9b72efa212fee279","listen.js":"7f991cea1a74174c0857dde3fc2eb05f2b9856f803114fbdf2b59ad253f73f16","manifest.json":"7577c1e092feea4d1831779f195293897254ffaa764c4358233801dfc7e65dca","icon.png":"37ac8f8532caa111f949d2945b05e6e269b2cf8fe8b6e6990ac4734c278e6296","salt.json":"10372e029c97bb615cb04379e7f6db17bcaae6595d5b9328edf25e1141a22bbf","data.bin":"21dbfbad1ed22a9d5b4e1d42dd4fb68ec93aa879065fcbfb7a1a0ab082aed132","words.bin":"fb0e5af91ab6f855e0deaf9de7f035457773bad032f435c0b9d8b913496e94f5","listen.bin":"662c49e52afd7d78dff382cf35e2c45f03bb75d2a6d1c90f0809745a95cb2f68"}, V = 'core-66f15b776f40', C = 'g9-1' // C 存看过的图片、声音、译文
const base = new URL('./', location).pathname
const hex = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(x => x.toString(16).padStart(2, '0')).join('')
async function take(c, f) {
  if (await c.match(base + f)) return
  // 没变的文件从旧版复制，不重复下载
  for (const k of await caches.keys()) if (k.startsWith('core-') && k !== V) { const o = await (await caches.open(k)).match(base + f); if (o && await hex(await o.clone().arrayBuffer()) === CORE[f]) return c.put(base + f, o) }
  const r = await fetch(`${base}${f}?v=${CORE[f].slice(0, 12)}`, { cache: 'no-cache' }); if (!r.ok) throw Error('http ' + r.status)
  if (await hex(await r.clone().arrayBuffer()) !== CORE[f]) throw Error('新旧文件混在一起，下次再试: ' + f)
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
  if (f.startsWith('tr/')) e.waitUntil(hit.then(h => h && net()).catch(() => {})) // 译文可能修改，先显示存下的，后台更新
})
