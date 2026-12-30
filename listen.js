// 整篇听力：一篇一个完整音频，按句高亮；可整篇循环、单句重复、调速、显示或隐藏英文和中文，最后有小题。
let HL
async function lessons() { await words(); if (!HL) HL = JSON.parse(new TextDecoder().decode(await load('listen.bin'))); return HL }
const heard = () => get('heard', {}) // { 编号: { n: 完整听过几遍, q: 答对几题 } }
const lset = () => ({ r: 1, en: true, zh: false, loop: false, ...get('lset', {}) })
const hguard = f => async function (...a) { const h = location.hash; if (!HL) wait_('听力'); try { await lessons() } catch (e) { if (location.hash !== h) return; $.innerHTML = `<div class="wrap">听力没有加载出来（${why(e)}）。<button class="btn" onclick="route()">重试</button></div>`; return } if (location.hash === h) f(...a) }
const hpos = {} // 各篇听到第几句，看完单词回来时接着听
const mmss = t => `${t / 60 | 0}:${String(t % 60 | 0).padStart(2, '0')}`
const L = {
  listen: hguard(() => {
    const h = heard(), v = wset().v
    $.innerHTML = `<div class="wrap ws"><h1>听力</h1><p class="muted">像老师讲课一样，每篇讲一个知识点。先不看文字听一遍，再看着英文听，最后跟着读。</p><div class="opt lv"><span>声音</span>${VO.map(([k, t]) => `<button data-vo="${k}" aria-pressed="${v === k}">${t}</button>`).join('')}</div>
    ${X.subjects.map(u => { const l = HL.filter(x => x.s === u.id); return l.length ? `<section class="g"><h2 style="color:${u.c}">${u.zh}</h2>${l.map(x => `<a class="hl" href="#hear/${x.id}"><div><b lang="en">${esc(x.t)}</b><span class="muted">${esc(x.tz)}</span></div><span class="muted">${h[x.id]?.n ? `听过 ${h[x.id].n} 遍` : x.d ? mmss(x.d[v]) : ''}</span></a>`).join('')}</section>` : '' }).join('')}</div>`
    $.querySelectorAll('[data-vo]').forEach(b => { b.onclick = () => { put('wset', { ...wset(), v: b.dataset.vo }); L.listen() } })
  }),
  hear: hguard(id => {
    const x = HL.find(y => y.id === id); if (!x) return go('listen')
    const v = wset().v, T = x.at[v], set = (k, z) => put('lset', { ...lset(), [k]: z }); let cur = hpos[id] || 0, rep = false, want = false, url = '', dead = false
    const text = x.e.map(e => e[0]).join(' '), key = WL.filter(w => w.s === x.s && rx(w.w).test(text)).slice(0, 10)
    $.innerHTML = `<div class="vh"><a class="back" href="#listen">‹ 听力</a><b>${esc(x.tz)}</b><span class="muted" id="tm"></span></div><div class="bar top"><i id="pb" style="background:#16624f;width:0"></i></div>
    <div class="wrap ws hear"><h1 lang="en">${esc(x.t)}</h1><div class="opt"><button data-s="en">英文</button><button data-s="zh">中文</button></div>
    <div class="wc sl">${x.e.map(([e, z], n) => `<div class="ln" data-n="${n}" role="button" tabindex="0"><p class="en" lang="en">${esc(e)}</p><p class="tz2">${esc(z)}</p></div>`).join('')}<p class="hid muted">文字已隐藏，专心听。</p></div>
    ${key.length ? `<div class="wc"><div class="lab">这篇里的重点词</div><div class="chips">${key.map(w => `<a href="#word/${w.w}" lang="en">${w.w}</a>`).join('')}</div><a class="src" href="#view/${x.v}">打开相关的课堂资料</a></div>` : ''}
    <div class="lab">听懂了吗</div>${x.q.map(([q, ...o], n) => `<div class="wc"><p class="en" lang="en">${n + 1}. ${esc(q)}</p><div class="ans" data-q="${n}">${shuf(o).map(a => `<button lang="en" data-ok="${a === o[0] ? 1 : ''}">${esc(a)}</button>`).join('')}</div></div>`).join('')}</div>
    <div class="pl"><div class="plr"><button id="pv" aria-label="上一句">上一句</button><button id="pp" class="pp">播放</button><button id="nxs" aria-label="下一句">下一句</button></div><div class="plr sm"><button id="rp">重复本句</button><button id="lo">整篇循环</button><button id="sp"></button></div></div>`
    const $$ = i => document.getElementById(i), ln = [...$.querySelectorAll('.ln')], total = T[T.length - 1][1]
    const show = () => { const s = lset(); $.querySelector('.sl').className = `wc sl${s.en ? '' : ' noen'}${s.zh ? '' : ' nozh'}`; $.querySelectorAll('[data-s]').forEach(b => b.setAttribute('aria-pressed', !!s[b.dataset.s])); $$('lo').setAttribute('aria-pressed', !!s.loop); $$('rp').setAttribute('aria-pressed', rep); $$('sp').textContent = { 0.7: '慢速', 0.85: '稍慢', 1: '正常速度' }[s.r]; AU.playbackRate = AU.defaultPlaybackRate = s.r }
    const mark = (n, move) => { cur = hpos[id] = n; ln.forEach((e, k) => e.classList.toggle('now', k === n)); if (move) { const b = ln[n].getBoundingClientRect(); if (b.height && (b.top < 70 || b.bottom > innerHeight - 190)) scrollBy({ top: b.top - innerHeight / 3, behavior: 'smooth' }) } }
    const own = () => url && AU.src === url
    const draw = () => { const t = own() ? AU.currentTime : 0; $$('tm').textContent = `${mmss(t)}/${mmss(total)}`; $$('pb').style.width = Math.min(100, t / total * 100) + '%'; $$('pp').textContent = want && !url ? '加载中…' : own() && !AU.paused ? '暂停' : '播放' }
    const play = () => {
      want = true; draw(); if (!url) return
      if (!own()) { AU.src = url; AU.onended = () => { const h = heard(); h[id] = { ...h[id], n: (h[id]?.n || 0) + 1 }; put('heard', h); if (rep) return jump(cur); mark(0); if (lset().loop) { AU.currentTime = 0; AU.play().catch(() => {}) } else { want = false; draw() } } }
      AU.playbackRate = AU.defaultPlaybackRate = lset().r
      AU.play().then(draw, e => { if (!dead && e.name !== 'AbortError') { want = false; draw(); tip(e.name === 'NotAllowedError' ? '再点一次“播放”。' : '没有播放出来，请再点一次。') } })
    }
    const jump = n => { n = Math.max(0, Math.min(n, T.length - 1)); mark(n, true); const f = () => { AU.currentTime = T[n][0]; draw() }; if (!own()) { play(); if (!url) return; AU.readyState ? f() : AU.addEventListener('loadedmetadata', f, { once: true }) } else { f(); play() } }
    const fetchIt = () => pack0(x.a[v]).then(u => { if (dead) return; url = u; if (want) cur ? jump(cur) : play(); draw() }, e => { if (dead) return; want = false; draw(); tip(`声音没有加载出来（${why(e)}），请再点“播放”。`); failed = true }); let failed = false
    hush(); show(); mark(cur); draw(); fetchIt()
    const tk = setInterval(() => {
      if (!own()) return; const t = AU.currentTime
      if (rep && !AU.paused && t >= T[cur][1] + .15) { AU.currentTime = T[cur][0]; return }
      const n = T.findIndex(([, e]) => t < e + .2); if (!rep && !AU.paused && n >= 0 && n !== cur) mark(n, true); draw()
    }, 80)
    clean = () => { dead = true; clearInterval(tk); quit() }
    $$('pp').onclick = () => { if (failed) { failed = false; want = true; draw(); return fetchIt() } if (own() && !AU.paused) { AU.pause(); want = false; draw() } else own() || !cur || !url ? play() : jump(cur) }
    $$('pv').onclick = () => jump(cur - 1); $$('nxs').onclick = () => jump(cur + 1)
    $$('rp').onclick = () => { rep = !rep; show(); if (rep) jump(cur) }
    $$('lo').onclick = () => { set('loop', !lset().loop); show() }
    $$('sp').onclick = () => { const r = [1, .85, .7], s = lset().r; set('r', r[(r.indexOf(s) + 1) % 3]); show() }
    $.querySelectorAll('[data-s]').forEach(b => { b.onclick = () => { set(b.dataset.s, !lset()[b.dataset.s]); show() } })
    ln.forEach((e, n) => { e.onclick = () => jump(n); e.onkeydown = k => { if (k.key === 'Enter') jump(n) } })
    let right = 0, done = 0
    $.querySelectorAll('[data-q]').forEach(g => g.querySelectorAll('button').forEach(b => { b.onclick = () => { g.querySelectorAll('button').forEach(c => { c.disabled = true; if (c.dataset.ok) c.classList.add('yes') }); if (b.dataset.ok) right++; else b.classList.add('no'); if (++done === x.q.length) { const h = heard(); h[id] = { ...h[id], q: right }; put('heard', h); tip(right === done ? '全部答对。' : `答对 ${right} 题。再听一遍，找找答案在哪一句。`) } } }))
    if (navigator.mediaSession && window.MediaMetadata) navigator.mediaSession.metadata = new MediaMetadata({ title: x.t, artist: x.tz })
  })
}
const pack0 = id => once(packs, id, s => race(`au/${id}.bin`, s).then(b => URL.createObjectURL(new Blob([b], { type: 'audio/mpeg' }))))
