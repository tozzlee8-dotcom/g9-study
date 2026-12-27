// 背单词：每天 20 个（先复习到期的旧词，剩下的学新词），每 5 个一组：学 → 听 → 说。进度只存在这台设备。
const GAP = [1, 4, 14], MAXOLD = 15
let WL, WM, snd = 0
async function words() { if (!WL) { WL = JSON.parse(new TextDecoder().decode(await load('words.bin', { cache: 'no-cache' }))); WM = new Map(WL.map(x => [x.w, x])) } return WL }
const ymd = (n = 0) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const shuf = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]] } return a }

// ---- 发音：用手机自带的英语语音，不用联网下载 ----
const TTS = 'speechSynthesis' in window
if (TTS) speechSynthesis.getVoices()
const wset = () => ({ acc: 'en-US', n: 20, ...get('wset', {}) })
function voice(acc) {
  const vs = speechSynthesis.getVoices().filter(v => v.lang.replace('_', '-').startsWith(acc)), like = acc === 'en-US' ? /samantha|ava|allison|google us/i : /daniel|kate|serena|martha|google uk/i
  return vs.find(v => like.test(v.name) && /enhanced|premium/i.test(v.name)) || vs.find(v => like.test(v.name)) || vs.find(v => v.default) || vs[0]
}
const parts = s => (s.match(/.+?[.!?]+["”]?(?=\s+[A-Z“"]|$)|.+$/g) || [s]).map(t => t.trim())
function hush() { snd++; if (TTS) speechSynthesis.cancel(); document.querySelectorAll('.say').forEach(e => e.classList.remove('say')) }
function speak(text, slow, el) {
  hush(); if (!TTS) return tip('这个浏览器不能发音，请用 Safari 打开。')
  const id = snd, { acc } = wset(), v = voice(acc)
  parts(text).forEach((t, k, a) => {
    const u = new SpeechSynthesisUtterance(t); u.lang = acc; if (v) u.voice = v; u.rate = slow ? 0.55 : 0.9
    const s = el && el.querySelectorAll('.sen')[k]
    u.onstart = () => { if (id === snd && s) s.classList.add('say') }; u.onend = () => { if (s) s.classList.remove('say') }
    u.onerror = e => { if (id === snd && !/interrupted|canceled/.test(e.error)) tip('没有发出声音。请调大音量、关掉静音，再点一次。') }
    speechSynthesis.speak(u)
  })
}
let tipT; function tip(s) { let e = document.getElementById('tip'); if (!e) { e = document.createElement('div'); e.id = 'tip'; e.setAttribute('role', 'status'); document.body.append(e) } e.textContent = s; e.hidden = false; clearTimeout(tipT); tipT = setTimeout(() => { e.hidden = true }, 4000) }

// ---- 录音：只留在当前页面，不保存也不上传 ----
let rec, recUrl, recId = 0
function recStop() { recId++; if (rec && rec.state !== 'inactive') rec.stop(); rec = null; if (recUrl) { URL.revokeObjectURL(recUrl); recUrl = '' } }
async function record(btn, play) {
  if (rec && rec.state === 'recording') return rec.stop()
  if (!navigator.mediaDevices || !window.MediaRecorder) return tip('这个浏览器不能录音，可以直接大声跟读。')
  hush(); recStop(); play.hidden = true; const id = recId
  let st; try { st = await navigator.mediaDevices.getUserMedia({ audio: true }) } catch (e) { return tip('没有麦克风权限。可以在浏览器设置里允许，或者直接跟读。') }
  if (id !== recId) return st.getTracks().forEach(t => t.stop())
  const r = rec = new MediaRecorder(st), ch = []; const t = setTimeout(() => { if (r.state === 'recording') r.stop() }, 20000)
  r.ondataavailable = e => ch.push(e.data)
  r.onstop = () => { clearTimeout(t); st.getTracks().forEach(x => x.stop()); btn.textContent = '重新录音'; btn.classList.remove('on'); if (id !== recId) return; recUrl = URL.createObjectURL(new Blob(ch, { type: r.mimeType })); play.hidden = false; play.onclick = () => { hush(); new Audio(recUrl).play().catch(() => tip('录音没有播放出来，请重录。')) } }
  r.start(); btn.textContent = '正在录音，点按停止'; btn.classList.add('on')
}

// ---- 复习安排 ----
const wk = () => get('wk', {}) // { 单词: { b: 已通过次数, d: 下次复习日, t: 学习日 } }
const known = r => r && r.b > GAP.length
function plan(n = wset().n, extra) {
  const k = wk(), t = ymd(), due = WL.filter(x => k[x.w] && !known(k[x.w]) && k[x.w].d <= t).sort((a, b) => k[a.w].d < k[b.w].d ? -1 : 1), fresh = WL.filter(x => !k[x.w])
  const old = due.slice(0, fresh.length ? Math.min(MAXOLD, n) : n), neu = fresh.slice(0, n - old.length); if (old.length + neu.length < n) old.push(...due.slice(old.length, n - neu.length))
  const all = [...old.map(x => [x.w, 0]), ...neu.map(x => [x.w, 1])], q = []
  for (let i = 0; i < all.length; i += 5) { const g = all.slice(i, i + 5); g.forEach(([w, f]) => f && q.push(['L', w])); shuf(g).forEach(([w]) => q.push(['H', w])); shuf(g).forEach(([w]) => q.push(['S', w])) }
  return { d: t, q, at: 0, bad: {}, n: all.length, old: old.length, neu: neu.length, extra: !!extra }
}
const today = () => { let p = get('wd'); if (!p || p.d !== ymd() || !p.q.every(([, w]) => WM.has(w))) p = plan(); return p }
function settle(w, ok) { const k = wk(), r = k[w] || { b: 0, t: ymd() }; r.b = ok ? r.b + 1 : 0; r.d = ymd(ok ? GAP[Math.min(r.b - 1, GAP.length - 1)] : 1); k[w] = r; put('wk', k) }

// ---- 卡片 ----
const rx = w => new RegExp(`\\b(${w.endsWith('e') ? w.slice(0, -1) + '(?:e|es|ed|er|ing)?' : w.endsWith('y') ? w.slice(0, -1) + '(?:y|ies|ied|ying)' : w.endsWith('us') ? w + '|' + w.slice(0, -2) + 'i' : w + '(?:s|es|ed|ing)?'})\\b`, 'gi')
const sens = (x, hide) => parts(x.e).map((t, n) => { let o = '', at = 0; for (const m of t.matchAll(rx(x.w))) { o += esc(t.slice(at, m.index)) + (hide ? '<u>＿＿＿＿</u>' : `<mark>${esc(m[0])}</mark>`); at = m.index + m[0].length } return `<span class="sen" data-n="${n}">${o + esc(t.slice(at))}</span>` }).join(' ')
const two = (id, t) => `<div class="au"><button data-a="${id}">${t}</button><button data-a="${id}" data-slow="1">慢速</button></div>`
const recUI = '<div class="au"><button id="rec">录下我的声音</button><button id="play" hidden>听我的录音</button></div>'
const card = x => `<div class="wc"><div class="wh"><h1 lang="en">${x.w}</h1><span class="muted">/${x.i}/</span></div><div class="wz">${esc(x.z)}</div>${two('w', '听单词')}</div>
  <div class="wc"><div class="lab">资料里的原文 <span style="color:${sub[x.s].c}">${sub[x.s].zh}</span></div><p class="en" id="en" lang="en">${sens(x)}</p>${two('e', '听整段')}
  <details><summary>看这段的中文</summary><p>${esc(x.ez)}</p></details><a class="src" href="#view/${x.v}">打开原资料：${esc(x.f)}，第 ${x.v.split('/')[2]} 页</a></div>
  <div class="wc"><div class="lab">课堂上可以这样说</div><p class="en" lang="en">${esc(x.q)}</p><p class="muted">${esc(x.qz)}</p>${two('q', '听句子')}${recUI}</div>`
function wire(x) {
  const box = document.getElementById('en')
  $.querySelectorAll('[data-a]').forEach(b => { b.onclick = () => { const a = b.dataset.a; speak(a === 'w' ? x.w : a === 'e' ? x.e : x.q, b.dataset.slow, a === 'e' ? box : null) } })
  if (box) box.querySelectorAll('.sen').forEach(s => { s.onclick = () => { const p = parts(x.e)[s.dataset.n]; speak(p); s.classList.add('say') } })
  const r = document.getElementById('rec'); if (r) r.onclick = () => record(r, document.getElementById('play'))
}
const quit = () => { hush(); recStop() }
const guard = f => async function (...a) { const h = location.hash; try { await words() } catch (e) { $.innerHTML = `<div class="wrap">单词没有加载出来（${why(e)}）。<button class="btn" onclick="route()">重试</button></div>`; return } if (location.hash === h) f(...a) }

const W = {
  words: guard(() => {
    const k = wk(), p = today(), fin = p.at >= p.q.length, s = wset(), got = WL.filter(x => k[x.w]).length, ok = WL.filter(x => known(k[x.w])).length, days = get('wdone', [])
    const wkd = (new Date().getDay() + 6) % 7, st = Array.from({ length: 7 }, (_, i) => { const d = ymd(i - wkd); return `<span class="${days.includes(d) ? 'y' : ''}${i === wkd ? ' t' : ''}">${'一二三四五六日'[i]}</span>` }).join('')
    const next = WL.map(x => k[x.w]).filter(r => r && !known(r)).map(r => r.d).sort()[0]
    $.innerHTML = `<div class="wrap ws"><h1>单词</h1><div class="wc"><div class="lab">今天</div>${p.n ? `<div class="big">${p.n} 个词</div><p class="muted">复习 ${p.old} 个，新学 ${p.neu} 个。每 5 个一组：先学，再听，最后说。</p>` : `<p>今天没有要复习的词。${next ? `下次复习：${day(next)}` : ''}</p>`}
    ${p.n ? `<div class="bar"><i style="width:${p.at / p.q.length * 100}%;background:#16624f"></i></div>${fin ? '<p class="ok">今天的单词完成了。</p><button class="btn off" id="more">再练一组</button>' : `<a class="btn go" href="#learn">${p.at ? '继续' : '开始'}</a>`}` : ''}<div class="wk">${st}</div></div>
    <div class="wc"><div class="lab">进度</div><p>学过 ${got}/${WL.length}，记牢 ${ok}</p><p class="muted">一个词学会后，隔 1 天、4 天、14 天再复习，都答对就算记牢。进度存在这台设备上。</p>
    <div class="opt"><span>发音</span>${[['en-US', '美音'], ['en-GB', '英音']].map(([v, t]) => `<button data-acc="${v}" aria-pressed="${s.acc === v}">${t}</button>`).join('')}</div><div class="opt"><span>每天</span>${[10, 20, 30].map(v => `<button data-num="${v}" aria-pressed="${s.n === v}">${v} 个</button>`).join('')}</div></div>
    ${X.subjects.map(u => { const l = WL.filter(x => x.s === u.id); return l.length ? `<section class="g"><h2 style="color:${u.c}">${u.zh}（${l.length}）</h2>${l.map(x => `<div class="wl"><button data-w="${x.w}" aria-label="听 ${x.w}">听</button><a href="#word/${x.w}"><b lang="en">${x.w}</b><span class="muted">${esc(x.z)}</span></a>${known(k[x.w]) ? '<span class="ok">记牢</span>' : k[x.w] ? '<span class="muted">学过</span>' : ''}</div>`).join('')}</section>` : '' }).join('')}</div>`
    clean = quit
    $.querySelectorAll('[data-w]').forEach(b => { b.onclick = () => speak(b.dataset.w) })
    $.querySelectorAll('[data-acc]').forEach(b => { b.onclick = () => { put('wset', { ...wset(), acc: b.dataset.acc }); W.words(); speak('Hello, this is my voice.') } })
    $.querySelectorAll('[data-num]').forEach(b => { b.onclick = () => { put('wset', { ...wset(), n: +b.dataset.num }); const p = get('wd'); if (p && p.d === ymd() && !p.at) delete LS.wd; else if (p && p.d === ymd() && p.at < p.q.length) tip('今天已经开始了，明天起按新的数量。'); W.words() } })
    const m = document.getElementById('more'); if (m) m.onclick = () => { const p = plan(10, true); if (!p.n) return tip('没有更多要练的词了。'); put('wd', p); go('learn') }
  }),
  word: guard(w => { const x = WM.get(w); if (!x) return go('words'); $.innerHTML = `<div class="wrap ws"><a class="back" href="#words">‹ 单词</a>${card(x)}</div>`; clean = quit; wire(x) }),
  learn: guard(() => {
    const p = today(); if (!p.n) return go('words'); put('wd', p)
    clean = quit
    const step = () => {
      quit(); scrollTo(0, 0)
      if (p.at >= p.q.length) { const d = get('wdone', []); if (!d.includes(p.d)) put('wdone', [...d, p.d]); const bad = Object.keys(p.bad); $.innerHTML = `<div class="wrap ws"><h1>完成了</h1><p>今天练了 ${p.n} 个词。${bad.length ? '下面这些明天再复习：' : '全部答对。'}</p>${bad.map(w => `<div class="wl"><button data-w="${w}" aria-label="听 ${w}">听</button><a href="#word/${w}"><b lang="en">${w}</b><span class="muted">${esc(WM.get(w).z)}</span></a></div>`).join('')}<a class="btn go" href="#words">回到单词</a></div>`; $.querySelectorAll('[data-w]').forEach(b => { b.onclick = () => speak(b.dataset.w) }); return }
      const [t, w] = p.q[p.at], x = WM.get(w), next = () => { p.at++; put('wd', p); step() }
      const head = `<div class="vh"><a class="back" href="#words">‹ 退出</a><b>${{ L: '学新词', H: '听一听', S: '说一说' }[t]}</b><span class="muted">${p.at + 1}/${p.q.length}</span></div><div class="bar top"><i style="width:${p.at / p.q.length * 100}%;background:#16624f"></i></div>`
      if (t === 'L') { $.innerHTML = `${head}<div class="wrap ws">${card(x)}<button class="btn" id="nx">下一个</button></div>`; wire(x); document.getElementById('nx').onclick = next; speak(w) }
      if (t === 'H') {
        const ans = shuf([x, ...shuf(WL.filter(y => y.w !== w && y.z !== x.z)).slice(0, 3)])
        $.innerHTML = `${head}<div class="wrap ws"><div class="wc"><p>听发音，选出意思。</p>${two('w', '再听一遍')}</div><div class="ans">${ans.map(y => `<button data-y="${y.w}">${esc(y.z)}</button>`).join('')}</div><div id="fb" aria-live="polite"></div></div>`; wire(x); speak(w)
        $.querySelectorAll('[data-y]').forEach(b => { b.onclick = () => {
          const ok = b.dataset.y === w; if (!ok) { p.bad[w] = 1; b.classList.add('no') }
          $.querySelectorAll('[data-y]').forEach(c => { c.disabled = true; if (c.dataset.y === w) c.classList.add('yes') })
          document.getElementById('fb').innerHTML = `<div class="wc"><div class="${ok ? 'ok' : 'late'}">${ok ? '对了' : '答案是'}</div><div class="wh"><h1 lang="en">${w}</h1><span class="muted">/${x.i}/</span></div><p class="en" id="en" lang="en">${sens(x)}</p>${two('e', '听整段')}</div><button class="btn" id="nx">下一个</button>`
          wire(x); document.getElementById('nx').onclick = next; if (!ok) speak(w)
        } })
      }
      if (t === 'S') {
        $.innerHTML = `${head}<div class="wrap ws"><div class="wc"><p>看中文，大声说出英语单词。</p><div class="big">${esc(x.z)}</div><p class="en" lang="en">${sens(x, true)}</p></div><button class="btn" id="sh">看答案并跟读</button></div>`
        document.getElementById('sh').onclick = () => {
          $.innerHTML = `${head}<div class="wrap ws"><div class="wc"><div class="wh"><h1 lang="en">${w}</h1><span class="muted">/${x.i}/</span></div><div class="wz">${esc(x.z)}</div>${two('w', '听单词')}</div><div class="wc"><div class="lab">跟读这句，再听听自己的录音</div><p class="en" lang="en">${esc(x.q)}</p><p class="muted">${esc(x.qz)}</p>${two('q', '听句子')}${recUI}</div><p>刚才自己说出这个词了吗？</p><div class="ans two2"><button id="n">还没有</button><button id="y">说出来了</button></div></div>`
          wire(x); speak(w); scrollTo(0, 0)
          const end = ok => { if (!ok) p.bad[w] = 1; settle(w, !p.bad[w]); next() }
          document.getElementById('n').onclick = () => end(false); document.getElementById('y').onclick = () => end(true)
        }
      }
    }
    step()
  })
}
