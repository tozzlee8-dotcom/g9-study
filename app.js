const $ = document.getElementById('app'), tab = document.getElementById('tab'), LS = localStorage
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const link = s => esc(s).replace(/https?:\/\/[^\s<]+?(?=\.?(\s|$))/g, u => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`)
const get = (k, d) => { try { return JSON.parse(LS[k]) ?? d } catch { return d } }, put = (k, v) => { LS[k] = JSON.stringify(v) }
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), to64 = b => btoa(String.fromCharCode(...new Uint8Array(b)))
let X, key, sub = {}, limit = 15, filter = '', pos = {}, last = '', clean = () => {}
const day = d => { const t = new Date(d.replace(/-/g, '/')); return `${t.getMonth() + 1}月${t.getDate()}日 周${'日一二三四五六'[t.getDay()]}` }
const done = () => get('done', {})

// ---- 解密 ----
const imp = raw => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt'])
// 所有加密文件都走 race：同时最多 4 个。国内直连 github.io 很慢或中途断开，所以准备三条线路，先走上次最快的那条；
// 1.5 秒没有动静或 4 秒没下完就同时试下一条，谁先完整下载并能解密就用谁，全部试过一轮再重试一轮。离开页面会取消没下完的。
// G9 由 build 写进 index.html：r 本次发布的标签，h 核心文件的校验值，m 镜像（标签固定，不会拿到旧文件）。
const REL = window.G9 || { r: '', h: {}, m: [] }, SRC = [...REL.m, '']
let busy = 0, nav = new AbortController(); const wait = []
const slot = async (f, sig) => { if (busy >= 4) await new Promise(r => wait.push(r)); else busy++; try { if (sig.aborted) throw new DOMException('', 'AbortError'); return await f() } finally { const n = wait.shift(); if (n) n(); else busy-- } }
const sha = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(x => x.toString(16).padStart(2, '0')).join('')
async function open_(b, path) {
  if (REL.h[path] && await sha(b) !== REL.h[path]) throw Error('版本不一致')
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, key, b.slice(12))
}
async function pull(url, path, opt, more) {
  const c = new AbortController(), stop = () => c.abort(); let t1, t2; opt.signal.addEventListener('abort', stop)
  const t0 = setTimeout(more, 4000), tick = () => { clearTimeout(t1); clearTimeout(t2); t1 = setTimeout(more, 1500); t2 = setTimeout(stop, 15000) }; tick()
  try {
    if (opt.signal.aborted) stop()
    const r = await fetch(url, { ...opt, signal: c.signal }); if (!r.ok) throw Error('http ' + r.status)
    const ps = [], rd = r.body.getReader(); for (;;) { const { done, value } = await rd.read(); if (done) break; ps.push(value); tick() }
    const b = await new Blob(ps).arrayBuffer(); return [await open_(b, path), b]
  } finally { clearTimeout(t0); clearTimeout(t1); clearTimeout(t2); opt.signal.removeEventListener('abort', stop) }
}
const box = () => window.caches ? caches.open('g9-1') : Promise.reject()
async function race(path, sig) {
  const core = REL.h[path], sw = navigator.serviceWorker && navigator.serviceWorker.controller
  if (!core) { const h = await box().then(c => c.match(path)).catch(() => {}); if (h) try { return await open_(await h.arrayBuffer(), path) } catch (e) {} } // 看过的直接用
  const p = Math.max(SRC.indexOf(get('line', SRC[0])), 0), o = [...new Set([...(core && sw ? [''] : []), SRC[p], ...SRC])], q = [...o, ...o] // 核心文件设备上已有，先问设备
  try {
    return await new Promise((ok, no) => {
      const c = new AbortController(), off = () => c.abort(); let k = 0, live = 0, err
      if (sig.aborted) c.abort(); else sig.addEventListener('abort', off)
      const end = (f, v) => { sig.removeEventListener('abort', off); f(v); c.abort() }
      const next = () => {
        if (k >= q.length || c.signal.aborted) return
        const n = k++, u = q[n]; let moved = false; const go = () => { if (!moved) { moved = true; next() } }; live++
        pull(u + path, path, { signal: c.signal, cache: n >= o.length ? 'reload' : 'default' }, go).then(([v, b]) => {
          if (c.signal.aborted) return
          if (!core) { put('line', u); box().then(x => x.put(path, new Response(b))).catch(() => {}) }
          end(ok, v)
        }, e => { live--; if (!err || err.name === 'AbortError') err = e; go(); if (!live) end(no, err) })
      }
      next(); if (!live) end(no, new DOMException('', 'AbortError'))
    })
  } catch (e) {
    const h = !sig.aborted && !core && await box().then(c => c.match(path, { ignoreSearch: true })).catch(() => {}); if (h) return open_(await h.arrayBuffer(), path)
    throw e
  }
}
// 目录、单词、听力有压缩版（小一半以上）；太旧的系统不能解压，用没压缩的
const ZIP = 'DecompressionStream' in window && !!REL.h['words.z.bin']
async function load(name) {
  const b = await race(name + (ZIP ? '.z.bin' : '.bin'), new AbortController().signal)
  return ZIP ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).json() : JSON.parse(new TextDecoder().decode(b))
}
const waiting = (t, h = location.hash) => { $.innerHTML = `<div class="wrap muted" id="wait">正在加载${t}…</div>`; const e = document.getElementById('wait'); setTimeout(() => { if (e.isConnected) e.textContent = `正在加载${t}…网络有点慢，正在换线路，请不要关掉页面。` }, 5000) }
const why = e => e.name === 'AbortError' ? '网络太慢' : e.name === 'OperationError' ? '文件不完整' : /^http/.test(e.message) ? e.message : navigator.onLine ? '连不上服务器' : '没有联网'
// 同一文件只下载一次；上一页取消掉的会重新下载
const once = (map, k, f) => {
  const o = map.get(k); if (o && (o.ok || !o.sig.aborted)) return o.p
  const e = { sig: nav.signal }; e.p = slot(() => f(e.sig), e.sig).then(v => { e.ok = 1; return v }); e.p.catch(() => { if (map.get(k) === e) map.delete(k) }); map.set(k, e); return e.p
}
const blobs = new Map(), pic = (h, n) => once(blobs, h + '/' + n, s => race(`img/${h}/${n}.bin`, s).then(b => URL.createObjectURL(new Blob([b], { type: 'image/jpeg' }))))
// 译文：每页一段，# 大标题，## 小标题
const trs = new Map(), trans = h => once(trs, h, s => race(`tr/${h}.bin?r=${REL.r}`, s).then(b => JSON.parse(new TextDecoder().decode(b))))
const zhHtml = s => s.split('\n').filter(Boolean).map(l => l.startsWith('## ') ? `<h3>${esc(l.slice(3))}</h3>` : l.startsWith('# ') ? `<h2>${esc(l.slice(2))}</h2>` : `<p>${esc(l)}</p>`).join('')
async function loadIndex() {
  X = await load('data')
  X.subjects.forEach(s => { sub[s.id] = s }); X.posts.forEach(p => { p.D = day(p.d) })
}
async function unlock(pw) {
  const { salt, iter } = REL.k || await (await fetch('salt.json')).json()
  const m = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw.trim().toLowerCase()), 'PBKDF2', false, ['deriveBits'])
  const raw = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: b64(salt), iterations: iter }, m, 256)
  key = await imp(raw); await loadIndex(); LS.g9key = to64(raw)
}
function lock(msg = '') {
  tab.hidden = true
  $.innerHTML = `<form class="lock"><h1>G9 学习资料</h1><label for="pw">请输入密码，这台设备只需输入一次。</label><input id="pw" type="text" autocapitalize="none" autocorrect="off" autocomplete="off" spellcheck="false" required><div class="err" role="alert">${msg}</div><button class="btn">打开</button></form>`
  $.firstChild.onsubmit = async e => {
    e.preventDefault(); const er = $.querySelector('.err'), b = $.querySelector('button'); b.disabled = true; er.textContent = '正在打开…'
    try { await unlock($.querySelector('#pw').value); route() } catch (x) { b.disabled = false; er.textContent = x.name === 'OperationError' ? '密码不对，请检查后重试。' : '没有连上网络，请稍后重试。' }
  }
}

// ---- 页面 ----
function item(p, d, o = {}) {
  const s = sub[p.s], ok = d[p.i], m = []
  if (o.sub) m.push(`<span style="color:${s.c}">${s.zh}</span>`)
  m.push(`<span>${p.y}</span>`); if (o.day) m.push(`<span>${p.D}</span>`); if (p.m.length) m.push(`<span>${p.m.length} 份附件</span>`); if (o.due && p.e) m.push(`<span>截止 ${day(p.e.slice(0, 10))}</span>`)
  return `<a class="item ${ok ? 'done' : ''}" href="#post/${p.i}"><div class="grow"><div class="item-t">${esc(p.t)}</div><div class="item-m">${m.join('')}</div></div><div class="st ${ok ? 'ok' : p.q === '逾期未交' ? 'late' : ''}">${ok ? '已学完' : p.q || ''}</div></a>`
}
const V = {
  ...W, ...L,
  home() {
    const d = done(), L = get('last'), days = []
    X.posts.filter(p => !filter || p.s === filter).forEach(p => { let g = days[days.length - 1]; if (!g || g.d !== p.d) days.push(g = { d: p.d, t: p.D, ps: [] }); g.ps.push(p) })
    $.innerHTML = `<div class="home"><div class="subs">${[{ id: '', zh: '全部' }, ...X.subjects].map(s => `<a href="#home" data-f="${s.id}" class="${filter === s.id ? 'on' : ''}">${s.zh}</a>`).join('')}</div><div class="line">
    ${L ? `<a class="item resume" href="#view/${L.i}/${L.m}/${L.p}"><div class="grow"><div class="muted">接着上次看</div><div class="item-t">${esc(L.t)}</div></div><div class="st">第 ${L.p} 页</div></a>` : ''}
    <div class="muted sum">资料更新到 ${day(X.updated)}，已学完 ${X.posts.filter(p => d[p.i]).length}/${X.posts.length}</div>
    ${days.slice(0, limit).map(g => `<section class="day"><h2>${g.t}</h2><div>${g.ps.map(p => item(p, d, { sub: 1 })).join('')}</div></section>`).join('')}
    ${days.length > limit ? '<button class="btn off" id="more">看更早的内容</button>' : ''}</div></div>`
    $.querySelectorAll('[data-f]').forEach(a => { a.onclick = e => { e.preventDefault(); const x = $.querySelector('.subs').scrollLeft; filter = a.dataset.f; limit = 15; V.home(); $.querySelector('.subs').scrollLeft = x; scrollTo(0, 0) } })
    const m = document.getElementById('more'); if (m) m.onclick = () => { limit += 15; V.home() }
  },
  subject(id) {
    const d = done(); let cur = id || (innerWidth >= 700 ? X.subjects[0].id : ''); const units = new Map()
    X.posts.filter(p => p.s === cur).reverse().forEach(p => { units.has(p.u) || units.set(p.u, []); units.get(p.u).push(p) })
    $.innerHTML = `<div class="wrap two ${cur ? 'has' : ''}"><div class="list">${X.subjects.map(s => { const ps = X.posts.filter(p => p.s === s.id), n = ps.filter(p => d[p.i]).length; return `<a class="s ${s.id === cur ? 'on' : ''}" href="#subject/${s.id}"><div class="row"><span class="s-t" style="color:${s.c}">${s.zh}</span><span class="muted">${n}/${ps.length}</span></div><div class="muted">${esc(s.en)}</div><div class="bar"><i style="width:${n / ps.length * 100}%;background:${s.c}"></i></div></a>` }).join('')}</div>
    ${cur ? `<div class="detail"><a class="back" href="#subject">‹ 全部科目</a><h1 style="color:${sub[cur].c}">${sub[cur].zh} ${esc(sub[cur].en)}</h1>${[...units].map(([u, ps]) => `<section class="unit"><div class="row"><h2>${esc(u)}</h2><span class="muted">学完 ${ps.filter(p => d[p.i]).length}/${ps.length}</span></div>${ps.map(p => item(p, d, { day: 1 })).join('')}</section>`).join('')}</div>` : ''}</div>`
  },
  tasks() {
    const d = done(), f = q => X.posts.filter(p => p.y === '作业' && p.q === q)
    const g = [['假期作业', '老师明确布置的圣诞作业', X.posts.filter(p => X.homework.includes(p.i))], ['逾期未交', 'Classroom 仍显示未交，可以问老师能否补交', f('逾期未交')], ['未提交，没有截止日期', '可能已在课上交了纸质版，请确认', f('未提交')], ['已停收', '老师已关闭提交', f('已停收')], ['已完成', '', f('已完成')]]
    $.innerHTML = `<div class="wrap"><p class="muted">提交状态来自 ${day(X.updated)}的 Classroom，截止日期为西班牙时间。</p>${g.filter(x => x[2].length).map(([t, z, ps]) => `<section class="g"><h2>${t}（${ps.length}）</h2>${z ? `<p class="muted">${z}</p>` : ''}<div class="grid">${ps.map(p => item(p, d, { sub: 1, due: 1 })).join('')}</div></section>`).join('')}</div>`
  },
  post(i) {
    const p = X.posts.find(q => q.i === i); if (!p) return go('home')
    const s = sub[p.s], same = X.posts.filter(q => q.s === p.s), k = same.indexOf(p), nb = (q, t) => q ? `<a href="#post/${q.i}"><div class="muted">${t}</div>${esc(q.t)}</a>` : ''
    $.innerHTML = `<div class="wrap"><a class="back" style="display:inline-block" href="#subject/${p.s}">‹ ${s.zh}</a><div class="kind" style="color:${s.c}">${esc(p.u)}</div><h1>${esc(p.t)}</h1><div class="muted">${p.y}　${p.D}　${esc(p.a)}</div>
    ${p.e || p.q ? `<div class="due ${p.q === '逾期未交' ? 'late' : ''}">${p.q || ''}${p.e ? `　截止 ${day(p.e.slice(0, 10))} ${p.e.slice(11)}（西班牙时间）` : ''}</div>` : ''}
    <div class="cols"><div>${p.z ? `<div class="tip"><div class="lab">学习提示</div>${esc(p.z)}</div>` : ''}${p.b || p.y !== '公告' ? `<div class="orig"><div class="lab">老师原文</div>${p.y !== '公告' ? `<b>${esc(p.o)}</b>` : ''}<div>${link(p.b)}</div></div>` : ''}</div>
    ${p.m.length ? `<div><div class="lab">学习材料</div>${p.m.map((m, n) => m.h ? `<a class="mat" href="#view/${p.i}/${n}/1"><img class="th" alt="" data-h="${m.h}"><div class="grow"><div class="m-n">${esc(m.n)}</div><div class="muted">${m.k}，${m.r.length} 页${m.z ? '，有中文翻译' : ''}</div></div></a>` : `<a class="mat" href="${esc(m.u)}" target="_blank" rel="noopener noreferrer"><div class="grow"><div class="m-n">${esc(m.n)}</div><div class="muted">${m.k}，点按打开</div></div></a>`).join('')}</div>` : ''}</div>
    <button class="btn" id="ok"></button><div class="nb">${nb(same[k + 1], '上一条')}${nb(same[k - 1], '下一条')}</div></div>`
    $.querySelectorAll('[data-h]').forEach(e => pic(e.dataset.h, 1).then(u => { e.src = u }, () => {}))
    const b = document.getElementById('ok'), show = () => { const y = done()[i]; b.textContent = y ? '已学完，点按取消' : '标记为学完'; b.className = 'btn' + (y ? ' off' : '') }
    b.onclick = () => { const d = done(); if (d[i]) delete d[i]; else d[i] = Date.now(); put('done', d); show() }; show()
  },
  view(i, n, start) {
    const p = X.posts.find(q => q.i === i), m = p && p.m[n]; if (!m || !m.h) return go('home')
    let c = 1
    $.innerHTML = `<div class="vh"><a class="back" href="#post/${i}">‹ 返回</a><b>${esc(m.n)}</b>${m.z ? '<button class="zb" id="zb"></button>' : ''}<span class="muted" id="no"></span></div><div class="v" style="max-width:${m.r[0] < 1 ? 1100 : 860}px">${m.r.map((r, k) => `<div class="pg" data-k="${k + 1}" style="aspect-ratio:1/${r}">第 ${k + 1} 页</div>`).join('')}</div>`
    const pg = [...$.querySelectorAll('.pg')], no = document.getElementById('no')
    const fill = async e => { if (e.on) return; e.on = 1; e.textContent = `第 ${e.dataset.k} 页，正在加载…`; try { const u = await pic(m.h, e.dataset.k); e.innerHTML = `<img alt="第 ${e.dataset.k} 页" src="${u}">` } catch (x) { e.on = 0; e.innerHTML = `<button>第 ${e.dataset.k} 页没有加载出来（${why(x)}），点按重试</button>`; e.firstChild.onclick = () => fill(e) } }
    const at = () => { c = 1; pg.forEach((e, k) => { const b = e.getBoundingClientRect(); if (b.top < 220) c = k + 1; if (!e.seen && b.top < innerHeight + 900 && b.bottom > -900) { e.seen = 1; fill(e) } }); no.textContent = c + '/' + pg.length; put('last', { i, m: +n, p: c, t: m.n }) }
    const zb = document.getElementById('zb'); let alive = true
    const zh = async on => {
      zb.className = 'zb' + (on ? ' on' : ''); zb.setAttribute('aria-pressed', on)
      let t = {}
      if (on) { zb.textContent = '加载中…'; try { t = await trans(m.h) } catch (x) { if (alive) { zb.className = 'zb'; zb.textContent = '重试翻译'; put('zh', false) } return } if (!alive || !get('zh')) return }
      const e = pg[c - 1], y = e.getBoundingClientRect().top
      $.querySelectorAll('.zh').forEach(z => z.remove())
      pg.forEach(g => { const s = t[g.dataset.k]; if (s) g.insertAdjacentHTML('afterend', `<div class="zh"><div class="lab">第 ${g.dataset.k} 页中文翻译</div>${zhHtml(s)}</div>`) })
      zb.textContent = on ? '隐藏翻译' : '翻译成中文'; scrollBy(0, e.getBoundingClientRect().top - y); at()
    }
    if (zb) { zb.onclick = () => { const on = !get('zh'); put('zh', on); zh(on) }; setTimeout(() => zh(!!get('zh'))) }
    if (start > 1) scrollTo(0, pg[Math.min(start, pg.length) - 1].offsetTop - 50)
    const first = pg[Math.min(Math.max(+start || 1, 1), pg.length) - 1]; first.seen = 1; fill(first); at() // 先加载要看的那一页
    addEventListener('scroll', at, { passive: true }); addEventListener('resize', at); clean = () => { alive = false; removeEventListener('scroll', at); removeEventListener('resize', at) }
    return true
  }
}
const go = h => { location.hash = h }
function route() {
  if (!X) return
  pos[last] = lastY; clean(); clean = () => {}; nav.abort(); nav = new AbortController()
  const h = location.hash.slice(1) || 'home', [v, ...a] = h.split('/'), f = V[v] ? v : 'home'
  tab.hidden = f === 'view' || f === 'learn' || f === 'hear'; last = h; news()
  if (f !== 'view') scrollTo(0, 0)
  // 来路：返回按钮一律回到来时的页面和位置
  const k = trail.indexOf(h), y = k >= 0 && trail.length > k + 1 || back ? pos[h] || 0 : 0
  if (ROOT[h]) trail = [h]; else if (k >= 0) trail.length = k + 1; else { if (f === 'post' && (trail[trail.length - 1] || '').startsWith('post/')) trail.pop(); trail.push(h) }
  try { sessionStorage.trail = JSON.stringify(trail) } catch (e) {}
  tab.querySelectorAll('a').forEach(e => e.classList.toggle('on', e.hash.slice(1) === (ROOT[trail[0]] ? trail[0] : f === 'word' ? 'words' : f)))
  back = false; lastY = 0
  const end = r => { if (last !== h) return; const b = $.querySelector('.back'), t = trail[trail.length - 2]; if (b && t && f !== 'subject' && f !== 'learn') { b.href = '#' + t; b.textContent = '‹ ' + from(t) } if (r !== true) scrollTo(0, y); lastY = scrollY }
  const r = V[f](...a); r && r.then ? r.then(end) : end(r)
}
const ROOT = { home: '按日期', subject: '按科目', tasks: '作业', words: '单词', listen: '听力' }
const from = h => { const [v, a] = h.split('/'); return v === 'subject' && a && sub[a] ? sub[a].zh : ROOT[v] || { hear: '回到听力', learn: '回到练习', word: '回到 ' + a }[v] || '返回' }
let trail = []; try { trail = JSON.parse(sessionStorage.trail || '[]') } catch (e) {}
let lastY = 0, back = false
addEventListener('scroll', () => { lastY = scrollY }, { passive: true })
addEventListener('popstate', () => { back = true }); addEventListener('click', () => { lastY = scrollY; setTimeout(() => { back = false }) }, true)
addEventListener('hashchange', route); history.scrollRestoration = 'manual'
;(async () => {
  if (!window.crypto || !crypto.subtle) { $.innerHTML = '<div class="lock"><h1>打不开</h1>请使用 https 开头的链接。</div>'; return }
  if (!LS.g9key) return lock()
  waiting('目录'); try { key = await imp(b64(LS.g9key)); await loadIndex(); route() } catch (e) { if (e.name === 'OperationError') { delete LS.g9key; lock('密码已更换，请重新输入。') } else $.innerHTML = '<div class="lock"><h1>没有连上网络</h1>请检查网络后刷新页面。</div>' }
})()
// ---- 新版提示：新内容在后台下载好以后才出现；看资料和练习时不打扰 ----
let reg, fresh = false, going = false
function news() {
  let e = document.getElementById('news')
  if (!fresh) return
  if (!e) { e = document.createElement('button'); e.id = 'news'; e.textContent = '有新内容，点按刷新'; e.onclick = renew; document.body.append(e) }
  e.hidden = tab.hidden
}
function renew() { going = true; if (reg.waiting) { reg.waiting.postMessage('use'); setTimeout(() => location.reload(), 3000) } else location.reload() }
if ('serviceWorker' in navigator) (async () => {
  const sw = navigator.serviceWorker, had = !!sw.controller
  sw.addEventListener('controllerchange', () => { if (going) location.reload() })
  // 后台已换成新版而这一页还是旧的：刚打开就直接刷新，用了一会儿的只显示按钮
  sw.addEventListener('message', e => { if (e.data !== 'new' || going) return; if (performance.now() < 5000) { going = true; location.reload() } else { fresh = true; news() } }); sw.startMessages()
  reg = await sw.getRegistration() // 先看已下载好的，不等网络
  if (reg && reg.waiting && had) { // 上次打开时已下载好，这次直接换上；万一没换成，改为显示按钮，不反复刷新
    if (Date.now() - (+sessionStorage.renewed || 0) > 6e4) { sessionStorage.renewed = Date.now(); return renew() }
    fresh = true; news()
  }
  reg = await sw.register('sw.js', { updateViaCache: 'none' })
  const watch = w => w && w.addEventListener('statechange', () => { if (w.state === 'installed' && reg.waiting === w && sw.controller) setTimeout(() => { if (reg.waiting === w) { fresh = true; news() } }, 500) })
  watch(reg.installing); reg.addEventListener('updatefound', () => watch(reg.installing))
  let t = Date.now(); document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - t > 6e5) { t = Date.now(); reg.update().catch(() => {}) } })
})().catch(() => {})
