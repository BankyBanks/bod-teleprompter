// Recording mode: one beat per screen, timers, markers, takes. Plus the session summary.
import { playlist, fmtDur } from './parser.js';
import { esc, rich, plainText, toast, icon, shareOrDownload, fileSafe } from './ui.js';

const KIND = { script: 'Word for word', question: 'Question', point: 'Talking point', card: 'On screen', say: 'Say out loud', cue: 'Cue', sub: 'Section' };

export function startPrompter(app, ep, settings, { saveSettings, onExit }) {
  const list = playlist(ep);
  const chapters = ep.chapters.filter((c) => c.enabled);
  const S = {
    idx: 0, running: false, base: 0, since: 0, lastTick: 0, chapterMs: {}, markers: [], takes: {}, seen: new Set([0]),
    chapterMarked: new Set(), wake: null, drawer: null, ended: false
  };
  const now = () => performance.now();
  const elapsed = () => (S.base + (S.running ? now() - S.since : 0)) / 1000;
  const cur = () => list[S.idx];
  const chMs = (ci) => S.chapterMs[ci] || 0;
  const over = (ci) => { const c = ep.chapters[ci]; return c && c.target ? chMs(ci) / 1000 > c.target : false; };

  app.innerHTML = `<div class="prompter" tabindex="-1">
    <div class="p-top">
      <button class="icon-btn" data-exit aria-label="Finish">${icon.x}</button>
      <div class="chap"><div class="name" id="p-chname"></div>
        <div class="times"><span id="p-chtime"></span><span class="progress-dots" id="p-pos"></span></div>
        <div class="pace" id="p-pace"><i></i></div></div>
      <div class="clock" id="p-clock"><span class="dot"></span><span id="p-total">0:00</span></div>
      <button class="icon-btn" data-guest aria-label="Guest view" title="Guest view for Zoom">${icon.guest}</button>
      <button class="icon-btn" data-facts aria-label="Facts">${icon.facts}</button>
      <button class="icon-btn" data-settings aria-label="Settings">${icon.sliders}</button>
    </div>
    <div class="p-stage" id="p-stage"><div class="p-inner" id="p-inner"></div><div class="flash" id="p-flash"></div></div>
    <div class="p-next" id="p-next"></div>
    <div class="p-controls">
      <button class="btn" data-map>${icon.list}<span>Map</span></button>
      <button class="btn" data-prev>${icon.prev}<span>Back</span></button>
      <button class="btn primary" data-run>${icon.rec}<span id="p-runlbl">Start</span></button>
      <button class="btn" data-mark>${icon.flag}<span>Mark</span></button>
      <button class="btn" data-next>${icon.next}<span>Next</span></button>
    </div>
  </div>`;
  const $ = (s) => app.querySelector(s);
  const root = $('.prompter'), inner = $('#p-inner'), stage = $('#p-stage');
  try { if (document.documentElement.requestFullscreen && !document.fullscreenElement && matchMedia('(pointer:coarse)').matches) document.documentElement.requestFullscreen().catch(() => {}); } catch (e) { /* ignore */ }

  // ---------- rendering ----------
  function stageHtml(it) {
    if (it.kind === 'chapter') {
      const c = it.ch; const n = chapters.indexOf(c) + 1;
      const beats = c.beats.filter((b) => b.enabled);
      const must = beats.filter((b) => b.must).length;
      return `<div class="t-chapter">
        <div class="chap-num">Chapter ${n} of ${chapters.length}</div>
        <div class="chap-title">${esc(c.title)}</div>
        <div class="chap-meta">${c.target ? `<span>Target ${fmtDur(c.target)}</span>` : ''}${c.start != null ? `<span>Planned start ${fmtDur(c.start)}</span>` : ''}<span>${beats.length} beats</span>${must ? `<span style="color:var(--bod-orange)">★ ${must} must</span>` : ''}</div>
        ${c.point ? `<div class="chap-point">${rich(c.point)}</div>` : ''}
        ${settings.showNotes && c.notes.length ? `<div class="notes">${c.notes.map((n) => `<div>${rich(n)}</div>`).join('')}</div>` : ''}
        <div class="chap-rule"></div></div>`;
    }
    const b = it.b;
    const kick = [];
    kick.push(`<span class="k-type">${KIND[b.type] || b.type}</span>`);
    if (b.must) kick.push(`<span class="k-must">★ Must</span>`);
    if (b.optional) kick.push(`<span>Optional${b.type === 'question' ? ' · if under time' : ''}</span>`);
    if (b.demote) kick.push(`<span class="pill orange">Demote if long</span>`);
    if (b.type === 'script') {
      const n = S.takes[b.id] || 0; const t = b.takes || 0;
      const lbl = t ? (n >= t ? `✓ ${n} of ${t} takes` : `● Take ${n + 1} of ${t}`) : (n ? `✓ ${n} take${n > 1 ? 's' : ''} · log another` : '● Log take');
      kick.push(`<button class="take-btn ${t && n >= t ? 'done' : ''}" data-take>${lbl}</button>`);
    }
    if (b.type === 'question') kick.push(`<button class="copy-q" data-copy-q>Copy for chat</button>`);
    if (b.recDay && !b.recDone) kick.push(`<span class="pill warn">REC DAY</span>`);
    const text = b.type === 'script' ? rich(b.text, { paragraphs: true }) : rich(b.text, { paragraphs: true, quotes: b.type !== 'cue' });
    const subs = b.sub && b.sub.length ? `<ul class="subs">${b.sub.map((s) => `<li>${rich(s, { quotes: true })}</li>`).join('')}</ul>` : '';
    const table = b.rows && b.rows.length ? `<table class="mini-table">${b.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table>` : '';
    const say = b.say ? `<div class="say-box"><small>SAY OUT LOUD</small>${rich(b.say)}</div>` : '';
    const chips = b.chips && b.chips.length ? `<div class="chips">${b.chips.map((c) => `<span class="pill blue">${esc(c)}</span>`).join('')}</div>` : '';
    const notes = settings.showNotes && b.notes && b.notes.length ? `<div class="notes">${b.notes.map((n) => `<div>${rich(n)}</div>`).join('')}</div>` : '';
    return `<div class="t-${b.type} ${b.optional ? 'opt' : ''}">
      <div class="kicker">${kick.join('')}</div>
      ${b.label ? `<div class="k-label">${esc(b.label)}</div>` : ''}
      ${b.lead ? `<div class="lead">${rich(b.lead)}</div>` : ''}
      <div class="main-text">${text || (subs ? '' : '&nbsp;')}</div>${b.text ? subs : subs.replace('class="subs"', 'class="subs" style="font-size:calc(var(--fs)*0.85);color:var(--text)"')}${table}${say}${chips}${notes}</div>`;
  }
  const SCALE = { chapter: 0.95, script: 1, question: 1, point: 0.95, card: 0.9, say: 1, cue: 0.9, sub: 1 };
  function fit() {
    inner.classList.remove('scrolly');
    const it = cur(); const k = it.kind === 'chapter' ? 'chapter' : it.b.type;
    const wide = Math.min(1.5, Math.max(0.8, stage.clientWidth / 420));
    let fs = Math.round(settings.fontSize * (SCALE[k] || 1) * (wide > 1.2 ? 1.2 : wide));
    const min = 18;
    inner.style.setProperty('--fs', fs + 'px');
    let guard = 40;
    while (inner.scrollHeight > inner.clientHeight + 1 && fs > min && guard--) { fs -= 2; inner.style.setProperty('--fs', fs + 'px'); }
    if (inner.scrollHeight > inner.clientHeight + 1) inner.classList.add('scrolly');
    inner.scrollTop = 0;
  }
  function draw() {
    const it = cur();
    inner.innerHTML = stageHtml(it);
    inner.classList.toggle('mirror', !!settings.mirror);
    const nx = list[S.idx + 1];
    $('#p-next').classList.toggle('hidden', !settings.showNext);
    $('#p-next').innerHTML = nx ? `<b>NEXT</b>${nx.kind === 'chapter' ? '§ ' + esc(nx.ch.title) : esc((nx.b.label ? nx.b.label + ': ' : '') + plainText(nx.b.text || nx.b.sub[0] || KIND[nx.b.type]))}` : '<b>END</b>That\'s the last beat. Tap ✕ to finish.';
    const tb = inner.querySelector('[data-take]');
    if (tb) tb.onclick = (e) => { e.stopPropagation(); logTake(); };
    const cq = inner.querySelector('[data-copy-q]');
    if (cq) cq.onclick = (e) => { e.stopPropagation(); copyQuestion(); };
    fit(); updateTop(); toGuest();
  }
  function updateTop() {
    const it = cur(); const c = it.ch; const ci = it.ci;
    $('#p-chname').textContent = c.title;
    const secs = chMs(ci) / 1000;
    $('#p-chtime').textContent = c.target ? `${fmtDur(secs)} / ${fmtDur(c.target)}` : fmtDur(secs);
    const pace = $('#p-pace'); const pct = c.target ? secs / c.target : 0;
    pace.firstElementChild.style.width = Math.min(100, pct * 100) + '%';
    pace.classList.toggle('over', pct > 1); pace.classList.toggle('way-over', pct > 1.25);
    pace.classList.toggle('hidden', !c.target);
    $('#p-pos').textContent = `${S.idx + 1}/${list.length}`;
    const tot = elapsed();
    $('#p-total').textContent = fmtDur(tot) + (ep.totalTarget ? ' / ' + fmtDur(ep.totalTarget) : '');
    $('#p-clock').classList.toggle('running', S.running);
    $('#p-runlbl').textContent = S.running ? 'Pause' : (S.base > 0 ? 'Resume' : 'Start');
    const rb = app.querySelector('[data-run]');
    rb.innerHTML = (S.running ? icon.pause : icon.rec) + `<span id="p-runlbl">${S.running ? 'Pause' : (S.base > 0 ? 'Resume' : 'Start')}</span>`;
    rb.classList.toggle('rec-on', S.running); rb.classList.toggle('primary', !S.running);
  }

  // ---------- guest view (same device, other window) ----------
  const bc = 'BroadcastChannel' in window ? new BroadcastChannel('bod-guest') : null;
  const guestText = (b) => plainText(b.text || b.sub[0] || '').replace(/\s*\[REC DAY[^\]]*\]/gi, '').trim(); // no host notes for guests
  const guestMsg = () => {
    const it = cur();
    if (it.kind === 'chapter') return { episode: ep.title, kind: 'chapter', text: it.ch.title };
    if (it.b.type === 'question') return { episode: ep.title, kind: 'question', text: guestText(it.b) };
    return { episode: ep.title, kind: 'hold' };
  };
  function toGuest() { if (bc) bc.postMessage(guestMsg()); }
  if (bc) bc.onmessage = (m) => { if (m.data && m.data.hello) toGuest(); };
  function openGuest() {
    const w = window.open(location.pathname + '?guest=1', 'bod-guest', 'popup,width=1100,height=640');
    if (!w) toast('Pop-up blocked. Allow pop-ups for this site, then try again.', 4000);
    else toast('Guest view opened. Share that window in Zoom.', 3500);
  }
  async function copyQuestion() {
    const it = cur(); if (it.kind !== 'beat' || it.b.type !== 'question') return toast('Copy works on question screens');
    try { await navigator.clipboard.writeText(guestText(it.b)); toast('Question copied. Paste it in the Zoom chat.'); }
    catch (e) { toast('Copy not allowed here'); }
  }

  // ---------- actions ----------
  function addMarker(kind, note) {
    const it = cur();
    S.markers.push({ t: elapsed(), kind, chapter: it.ch.title, note: note || (it.kind === 'beat' ? ((it.b.label ? it.b.label + ': ' : '') + plainText(it.b.text)).slice(0, 90) : it.ch.title) });
  }
  function chapterEntered() {
    const it = cur();
    if (S.running && !S.chapterMarked.has(it.ci)) { S.chapterMarked.add(it.ci); addMarker('chapter', it.ch.title); }
  }
  function goTo(i, { skipNote } = {}) {
    S.idx = Math.max(0, Math.min(list.length - 1, i)); S.seen.add(S.idx);
    chapterEntered(); draw();
    if (skipNote) toast(skipNote);
  }
  function next() {
    if (S.idx >= list.length - 1) { toast('End of the episode. Tap ✕ to finish.'); return; }
    let j = S.idx + 1, skipped = 0;
    while (settings.autoSkipOptional && j < list.length - 1 && list[j].kind === 'beat' && (list[j].b.optional || list[j].b.demote) && over(list[j].ci)) { j++; skipped++; }
    goTo(j, { skipNote: skipped ? `Skipped ${skipped} optional (chapter over time)` : '' });
  }
  function prev() { goTo(S.idx - 1); }
  function flash() { const f = $('#p-flash'); f.classList.add('on'); setTimeout(() => f.classList.remove('on'), 60); }
  function mark() { addMarker('mark'); flash(); toast(`Marker at ${fmtDur(elapsed())}`); }
  function logTake() {
    const it = cur(); if (it.kind !== 'beat' || it.b.type !== 'script') return toast('Takes are for word-for-word lines');
    const n = (S.takes[it.b.id] || 0) + 1; S.takes[it.b.id] = n;
    addMarker('take', `Take ${n}${it.b.takes ? ' of ' + it.b.takes : ''} · ${(it.b.label || plainText(it.b.text)).slice(0, 60)}`);
    flash(); draw();
  }
  async function wakeOn() {
    if (!settings.keepAwake || !('wakeLock' in navigator)) return;
    try { S.wake = await navigator.wakeLock.request('screen'); } catch (e) { /* not allowed */ }
  }
  function startRun() {
    if (S.running) return;
    const go = () => { S.running = true; S.since = now(); S.lastTick = now(); chapterEntered(); wakeOn(); updateTop(); };
    if (settings.countdown && S.base === 0) {
      const cd = document.createElement('div'); cd.className = 'countdown'; stage.appendChild(cd);
      let n = 3; cd.textContent = n;
      const t = setInterval(() => { n--; if (n <= 0) { clearInterval(t); cd.remove(); go(); } else cd.textContent = n; }, 700);
    } else go();
  }
  function pause() { if (!S.running) return; tick(); S.base += now() - S.since; S.running = false; updateTop(); }
  function toggleRun() { S.running ? pause() : startRun(); }
  function tick() {
    const t = now();
    if (S.running) { const ci = cur().ci; S.chapterMs[ci] = chMs(ci) + (t - S.lastTick); }
    S.lastTick = t;
  }
  const timer = setInterval(() => { tick(); updateTop(); }, 250);
  wakeOn();
  const onVis = () => { if (document.visibilityState === 'visible') wakeOn(); };
  document.addEventListener('visibilitychange', onVis);

  // ---------- drawers ----------
  function closeDrawer() { if (S.drawer) { S.drawer.remove(); S.drawer = null; root.focus(); } }
  function drawer(title, body, right = false) {
    closeDrawer();
    const d = document.createElement('div');
    d.innerHTML = `<div class="drawer-back"></div><aside class="drawer ${right ? 'right' : ''}" role="dialog" aria-label="${esc(title)}"><header><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="Close">${icon.x}</button></header><div class="scroll">${body}</div></aside>`;
    document.body.appendChild(d); S.drawer = d;
    d.querySelector('.drawer-back').onclick = closeDrawer; d.querySelector('[data-close]').onclick = closeDrawer;
    return d;
  }
  function openMap() {
    let html = '';
    list.forEach((it, i) => {
      if (it.kind === 'chapter') {
        const secs = chMs(it.ci) / 1000;
        html += `<div class="map-ch"><span>${esc(it.ch.title)}</span><span>${secs ? fmtDur(secs) + ' / ' : ''}${it.ch.target ? fmtDur(it.ch.target) : ''}</span></div>`;
        html += `<button class="map-item ${i === S.idx ? 'current' : ''}" data-i="${i}"><span class="ty">Start</span><span class="tx">Chapter card</span></button>`;
      } else {
        const b = it.b;
        html += `<button class="map-item ${i === S.idx ? 'current' : ''} ${S.seen.has(i) ? 'seen' : ''}" data-i="${i}"><span class="ty">${b.must ? '★ ' : ''}${b.type === 'script' ? 'Script' : KIND[b.type].split(' ')[0]}</span><span class="tx">${esc((b.label ? b.label + ': ' : '') + plainText(b.text || b.sub[0] || ''))}</span></button>`;
      }
    });
    const d = drawer('Chapter map', html);
    d.querySelectorAll('[data-i]').forEach((b) => b.onclick = () => { closeDrawer(); goTo(+b.dataset.i); });
    const c = d.querySelector('.map-item.current'); const sc = d.querySelector('.scroll'); if (c && sc) sc.scrollTop = Math.max(0, c.offsetTop - sc.clientHeight / 2);
  }
  function openFacts() {
    const f = ep.facts || [];
    drawer('Facts', f.length ? `<div style="padding:0 16px">${f.map((x) => `<div class="fact ${x.head ? 'head' : ''}" style="padding-left:${(x.depth || 0) * 16}px">${rich(x.md)}</div>`).join('')}</div>` : '<p class="meta" style="padding:16px">No facts for this episode. Add them on the prep screen.</p>', true);
  }
  function openSettings() {
    const d = drawer('Prompter settings', `<div class="settings-body">
      <div class="setting"><span>Text size <b id="fs-val">${settings.fontSize}</b></span><input type="range" min="22" max="72" step="2" value="${settings.fontSize}" data-s="fontSize"></div>
      ${[['mirror', 'Mirror text (for a glass prompter)'], ['autoSkipOptional', 'Skip optional beats when over time'], ['countdown', '3-2-1 countdown on Start'], ['showNext', 'Show the next beat'], ['showNotes', 'Show notes to self'], ['tapToAdvance', 'Tap the screen to move'], ['keepAwake', 'Keep the screen awake']]
        .map(([k, l]) => `<label class="setting"><span>${l}</span><span class="switch"><input type="checkbox" data-s="${k}" ${settings[k] ? 'checked' : ''}><span></span></span></label>`).join('')}
      <button class="btn block" data-guest2>${icon.guest} Open guest view (for Zoom)</button>
      <div class="keys"><b>Clicker / keyboard:</b><br><kbd>→</kbd> <kbd>PgDn</kbd> <kbd>Space</kbd> next · <kbd>←</kbd> <kbd>PgUp</kbd> back · <kbd>S</kbd> start/pause · <kbd>M</kbd> <kbd>B</kbd> <kbd>.</kbd> mark · <kbd>T</kbd> take · <kbd>C</kbd> copy question · <kbd>G</kbd> map · <kbd>F</kbd> facts · <kbd>+</kbd>/<kbd>-</kbd> size</div>
    </div>`, true);
    d.querySelector('[data-guest2]').onclick = openGuest;
    d.querySelectorAll('[data-s]').forEach((el) => el.oninput = el.onchange = () => {
      const k = el.dataset.s; settings[k] = el.type === 'checkbox' ? el.checked : +el.value;
      if (k === 'fontSize') d.querySelector('#fs-val').textContent = el.value;
      saveSettings(settings); draw();
    });
  }

  // ---------- input ----------
  let pd = null;
  stage.addEventListener('pointerdown', (e) => { pd = { x: e.clientX, y: e.clientY, t: Date.now(), target: e.target }; });
  stage.addEventListener('pointerup', (e) => {
    if (!pd) return; const dx = e.clientX - pd.x, dy = e.clientY - pd.y, dt = Date.now() - pd.t; const tgt = pd.target; pd = null;
    if (tgt.closest('button, a, input')) return;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3) { (dx < 0) !== !!settings.mirror ? next() : prev(); return; }
    if (settings.tapToAdvance && Math.abs(dx) < 12 && Math.abs(dy) < 12 && dt < 600) {
      const r = stage.getBoundingClientRect(); const leftZone = (e.clientX - r.left) < r.width / 3;
      leftZone ? prev() : next();
    }
  });
  const onKey = (e) => {
    if (e.target.closest && e.target.closest('input, textarea, select')) return;
    const k = e.key;
    if (S.drawer && k === 'Escape') { closeDrawer(); return; }
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter', 'n', 'N'].includes(k)) { e.preventDefault(); if (!S.drawer) next(); }
    else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace', 'p', 'P'].includes(k)) { e.preventDefault(); if (!S.drawer) prev(); }
    else if (['m', 'M', 'b', 'B', '.'].includes(k)) { e.preventDefault(); mark(); }
    else if (k === 's' || k === 'S') { e.preventDefault(); toggleRun(); }
    else if (k === 't' || k === 'T') { e.preventDefault(); logTake(); }
    else if (k === 'c' || k === 'C') { e.preventDefault(); copyQuestion(); }
    else if (k === 'g' || k === 'G') { e.preventDefault(); S.drawer ? closeDrawer() : openMap(); }
    else if (k === 'f' || k === 'F') { e.preventDefault(); S.drawer ? closeDrawer() : openFacts(); }
    else if (k === '+' || k === '=') { settings.fontSize = Math.min(72, settings.fontSize + 2); saveSettings(settings); draw(); }
    else if (k === '-' || k === '_') { settings.fontSize = Math.max(22, settings.fontSize - 2); saveSettings(settings); draw(); }
    else if (k === 'Escape') { e.preventDefault(); finish(); }
  };
  document.addEventListener('keydown', onKey);
  const onResize = () => fit();
  window.addEventListener('resize', onResize);
  const onPop = () => finish(true);
  window.addEventListener('popstate', onPop);

  app.querySelector('[data-next]').onclick = next;
  app.querySelector('[data-prev]').onclick = prev;
  app.querySelector('[data-run]').onclick = toggleRun;
  app.querySelector('[data-mark]').onclick = mark;
  app.querySelector('[data-map]').onclick = openMap;
  app.querySelector('[data-facts]').onclick = openFacts;
  app.querySelector('[data-guest]').onclick = openGuest;
  app.querySelector('[data-settings]').onclick = openSettings;
  app.querySelector('[data-exit]').onclick = () => finish();

  async function finish(fromPop = false) {
    if (S.ended) return;
    if (S.running && !fromPop && !window.confirm('Finish this session? The timer will stop.')) return;
    S.ended = true; pause(); clearInterval(timer); closeDrawer();
    if (bc) { bc.postMessage({ episode: ep.title, kind: 'end' }); bc.close(); }
    document.removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', onVis);
    window.removeEventListener('resize', onResize); window.removeEventListener('popstate', onPop);
    try { if (S.wake) S.wake.release(); } catch (e) { /* ignore */ }
    try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) { /* ignore */ }
    if (!fromPop && location.hash.startsWith('#prompter')) history.replaceState(null, '', '#prep/' + ep.id);
    const total = S.base / 1000;
    const session = {
      at: Date.now(), total, episode: ep.title,
      chapters: chapters.map((c) => ({ title: c.title, target: c.target, actual: chMs(ep.chapters.indexOf(c)) / 1000 })),
      markers: S.markers, beatsSeen: S.seen.size, beatsTotal: list.length
    };
    onExit(session);
  }

  root.focus();
  draw();
}

// ---------- summary ----------
const hms = (s) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
export function markersCsv(session) {
  const q = (s) => '"' + String(s ?? '').replace(/"/g, '""') + '"';
  return ['time,seconds,type,chapter,note', ...session.markers.map((m) => [hms(m.t), m.t.toFixed(1), m.kind, q(m.chapter), q(m.note)].join(','))].join('\n') + '\n';
}
export function markersText(session) {
  return [`${session.episode}: recording session ${new Date(session.at).toLocaleString('en-GB')}`, `Total ${hms(session.total)}`, '',
    ...session.markers.map((m) => `${hms(m.t)}  ${m.kind === 'chapter' ? '§ ' + m.chapter : (m.kind === 'take' ? '▶ ' : '⚑ ') + m.note}`)].join('\n') + '\n';
}
export function renderSummary(app, ep, session, { onBack }) {
  if (!session) { onBack(); return; }
  const tgt = session.chapters.reduce((a, c) => a + (c.target || 0), 0);
  app.innerHTML = `<div class="screen">
    <header class="appbar"><button class="icon-btn" data-back aria-label="Back">${icon.back}</button><h1>Session summary</h1></header>
    <main class="content">
      <div class="panel" style="display:flex;gap:20px;align-items:flex-end;flex-wrap:wrap">
        <div><div class="meta">Raw time</div><div class="big-num">${hms(session.total)}</div></div>
        ${tgt ? `<div><div class="meta">Edited target</div><div class="big-num" style="color:var(--muted)">${hms(ep.totalTarget || tgt)}</div></div>` : ''}
        <div><div class="meta">Markers</div><div class="big-num">${session.markers.filter((m) => m.kind !== 'chapter').length}</div></div>
      </div>
      <div class="section-title">Chapters</div>
      <div class="panel" style="padding:4px 10px"><table class="sum-table"><thead><tr><th>Chapter</th><th>Target</th><th>Actual</th></tr></thead><tbody>
        ${session.chapters.map((c) => `<tr><td>${esc(c.title)}</td><td>${c.target ? fmtDur(c.target) : '–'}</td><td class="${c.target && c.actual > c.target * 1.15 ? 'over' : ''}">${c.actual ? fmtDur(c.actual) : '–'}</td></tr>`).join('')}
      </tbody></table></div>
      <div class="section-title">Markers for the edit</div>
      <div class="panel" style="padding:4px 10px">${session.markers.length ? `<table class="sum-table"><tbody>${session.markers.map((m) => `<tr><td style="width:70px">${hms(m.t)}</td><td>${m.kind === 'chapter' ? `<b>§ ${esc(m.chapter)}</b>` : `${m.kind === 'take' ? '▶' : '⚑'} ${esc(m.note)}`}</td></tr>`).join('')}</tbody></table>` : '<p class="meta">No markers this time.</p>'}</div>
      <div class="hero-actions">
        <button class="btn primary" data-csv>${icon.download} Export markers (CSV)</button>
        <button class="btn" data-txt>${icon.share} Share markers as text</button>
        <button class="btn" data-copy>${icon.copy} Copy markers</button>
      </div>
      <p class="meta">Times are from when you pressed Start, so line them up with the start of your raw recording.</p>
    </main></div>`;
  app.querySelector('[data-back]').onclick = onBack;
  const base = fileSafe(ep.title) + ' markers ' + new Date(session.at).toISOString().slice(0, 10);
  app.querySelector('[data-csv]').onclick = () => shareOrDownload(base + '.csv', markersCsv(session), 'text/csv');
  app.querySelector('[data-txt]').onclick = () => shareOrDownload(base + '.txt', markersText(session), 'text/plain');
  app.querySelector('[data-copy]').onclick = async () => { try { await navigator.clipboard.writeText(markersText(session)); toast('Copied'); } catch (e) { toast('Copy not allowed here. Use Share instead.'); } };
}
