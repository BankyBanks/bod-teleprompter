// Bank on Dividends Teleprompter: app shell, library, prep screen, help.
import { fileToEpisode, htmlToBlocks } from './ingest.js';
import { fmtDur, parseDuration, exportBodFormat, playlist, BEAT_TYPES, parseBlocks, markdownToBlocks, isBodFormat, parseBodFormat } from './parser.js';
import { listEpisodes, saveEpisode, deleteEpisode, loadSettings, saveSettings } from './store.js';
import { esc, rich, plainText, toast, icon, brandMark, modal, confirmBox, shareOrDownload, loadScript, fileSafe } from './ui.js';
import { startPrompter, renderSummary } from './prompter.js';
import { startTour, makeDemoEpisode } from './tour.js';

export const VERSION = '1.1.1';
const app = document.getElementById('app');
const isGuest = new URLSearchParams(location.search).has('guest');
const state = { view: 'library', episodes: [], epId: null, tab: 'outline', settings: loadSettings(), installEvt: null, swReady: false, open: {} };
const ep = () => state.episodes.find((e) => e.id === state.epId);

const TYPE_NAME = { script: 'Word for word', question: 'Question', point: 'Point', card: 'Card', say: 'Say', cue: 'Cue', sub: 'Section' };
const recOpen = (e) => e.chapters.filter((c) => c.enabled).flatMap((c) => c.beats).filter((b) => b.enabled && b.recDay && !b.recDone).length;

async function refresh() { state.episodes = (await listEpisodes()).sort((a, b) => (b.importedAt || 0) - (a.importedAt || 0)); }
async function persist(e) { await saveEpisode(e); }

function go(view, extra = {}) {
  Object.assign(state, { view }, extra);
  const hash = view === 'library' ? '' : '#' + view + (state.epId ? '/' + state.epId : '');
  if (location.hash !== hash) history.pushState(null, '', hash || location.pathname);
  render();
}
window.addEventListener('popstate', () => {
  const [v, id] = location.hash.slice(1).split('/');
  if (document.querySelector('.prompter')) return; // prompter handles its own exit
  state.view = v || 'library'; state.epId = id || state.epId; render();
});

function render() {
  if (isGuest) return;
  window.scrollTo(0, 0);
  if (state.view === 'prep' && ep()) return renderPrep();
  if (state.view === 'help') return renderHelp();
  if (state.view === 'summary' && ep()) return renderSummary(app, ep(), state.lastSession, { onBack: () => go('prep'), onSave: persist });
  return renderLibrary();
}

// ---------- library ----------
function renderLibrary() {
  const eps = state.episodes;
  app.innerHTML = `<div class="screen">
    <header class="appbar"><div class="brand">${brandMark}<div class="brand-text"><b>Bank on Dividends</b><span>Teleprompter</span></div></div>
      ${state.installEvt ? `<button class="btn" data-install>Install</button>` : ''}
      <button class="icon-btn" data-tour aria-label="How to use it" title="How to use it">${icon.tour}</button>
      <button class="icon-btn" data-help aria-label="Help">${icon.info}</button></header>
    <main class="content">
      <div class="hero-actions">
        <button class="btn primary lg" data-import>${icon.upload} Load a beat sheet</button>
        <button class="btn lg" data-paste>${icon.paste} Paste script (Google Docs)</button>
        <div class="meta" style="justify-content:center">Word, PDF, Markdown or text from Google Drive. For a Google Doc, copy it and use Paste script.</div>
      </div>
      <input type="file" id="file" accept=".docx,.pdf,.md,.markdown,.txt,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/pdf,text/markdown,text/plain" hidden>
      ${eps.length ? `<div class="section-title">Episodes on this device</div><div class="card-list">${eps.map(epCard).join('')}</div>`
        : `<div class="empty">${brandMark.replace('class="brand-mark"', 'class="brand-mark" style="width:88px;height:88px"')}<h2>No episodes yet</h2><p>Load a beat sheet to get started. It stays on this device, so the app works offline after that.</p></div>`}
    </main>
    <div class="foot">v${VERSION} · ${state.swReady ? 'Works offline ✓' : 'Offline mode starts after the first load'}<span class="tag">You can always bank on dividends</span></div>
  </div>`;
  const input = app.querySelector('#file');
  app.querySelector('[data-import]').onclick = () => input.click();
  input.onchange = () => { if (input.files[0]) importFile(input.files[0]); input.value = ''; };
  app.querySelector('[data-help]').onclick = () => go('help');
  app.querySelector('[data-paste]').onclick = pasteScript;
  app.querySelector('[data-tour]').onclick = offerTour;
  let offered = true; try { offered = !!localStorage.getItem('bod-tour-offered'); } catch (e) { /* ignore */ }
  if (!offered && !document.querySelector('.tour-bubble') && !document.querySelector('.modal')) offerTour(true);
  const inst = app.querySelector('[data-install]');
  if (inst) inst.onclick = async () => { state.installEvt.prompt(); state.installEvt = null; render(); };
  app.querySelectorAll('[data-ep]').forEach((el) => el.onclick = () => go('prep', { epId: el.dataset.ep, tab: 'outline' }));
}
function epCard(e) {
  const beats = e.chapters.filter((c) => c.enabled).flatMap((c) => c.beats.filter((b) => b.enabled));
  const ro = recOpen(e); const last = (e.sessions || [])[0];
  return `<button class="panel ep-card" data-ep="${e.id}">
    <h3>${esc(e.title)}</h3>
    <div class="meta"><span>${e.chapters.filter((c) => c.enabled).length} chapters</span><span>${beats.length} beats</span>${e.totalTarget ? `<span>Target ${fmtDur(e.totalTarget)}</span>` : ''}</div>
    <div class="meta">${ro ? `<span class="pill warn">${ro} REC DAY open</span>` : `<span class="pill ok">Ready</span>`}
      ${last ? `<span>Last session ${new Date(last.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · ${fmtDur(last.total)}</span>` : ''}
      <span>${esc(e.source || '')}</span></div>
  </button>`;
}

async function importFile(file) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  toast('Reading ' + file.name + '…', 6000);
  try {
    if (ext === 'docx') await loadScript('vendor/mammoth.browser.min.js');
    if (ext === 'pdf') { await loadScript('vendor/pdf.min.js'); window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js'; }
    if (!['docx', 'pdf', 'md', 'markdown', 'txt'].includes(ext)) throw new Error('Unsupported file type: .' + ext);
    await addEpisode(await fileToEpisode(file));
  } catch (err) {
    console.error(err);
    toast('Could not read that file: ' + (err.message || err), 5000);
  }
}
async function addEpisode(e) {
  const dup = state.episodes.find((x) => x.title === e.title);
  if (dup && await confirmBox(`"${e.title}" is already loaded. Replace it?`, 'Replace')) { e.id = dup.id; e.sessions = dup.sessions || []; }
  await persist(e); await refresh();
  toast(`Loaded: ${e.chapters.length} chapters, ${e.chapters.reduce((a, c) => a + c.beats.length, 0)} beats`);
  go('prep', { epId: e.id, tab: 'outline' });
}

// Google Docs puts bold and italic on <span style>, and wraps everything in <b style="font-weight:normal">.
function cleanPastedHtml(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('style, meta, script, title, link').forEach((n) => n.remove());
  doc.querySelectorAll('b, strong').forEach((el) => { if (/font-weight:\s*(normal|[1-4]00)/i.test(el.getAttribute('style') || '')) el.replaceWith(...el.childNodes); });
  doc.querySelectorAll('span').forEach((el) => {
    const st = el.getAttribute('style') || '';
    let node = doc.createDocumentFragment(); node.append(...el.childNodes);
    if (/font-style:\s*italic/i.test(st)) { const em = doc.createElement('em'); em.append(node); node = em; }
    if (/font-weight:\s*(bold|[6-9]00)/i.test(st)) { const b = doc.createElement('strong'); b.append(node); node = b; }
    el.replaceWith(node);
  });
  return doc.body.innerHTML;
}
function pasteScript() {
  let html = '', text = '';
  modal(`<h2>Paste a script</h2>
    <p class="meta">Open the beat sheet in Google Docs, then Select all and Copy. Come back here, tap the box and Paste. Headings and bold come through, so it reads like a Word file.</p>
    <div class="paste-box" id="pbox" contenteditable="true" data-ph="Tap here, then Paste"></div>
    <div class="modal-actions"><button class="btn" data-cancel>Cancel</button><button class="btn primary" data-go disabled>Read script</button></div>`, (m, close) => {
    const box = m.querySelector('#pbox'), goBtn = m.querySelector('[data-go]');
    const ready = () => { box.textContent = `Pasted ${text.length.toLocaleString('en-GB')} characters${html ? ' with formatting ✓' : ' (plain text)'}`; box.classList.add('ok'); goBtn.disabled = !text.trim(); };
    box.addEventListener('paste', (ev) => {
      const cd = ev.clipboardData; const h = cd && cd.getData('text/html'), t = cd && cd.getData('text/plain');
      if (!h && !t) return; // let the browser paste, then read the box
      ev.preventDefault(); html = h || ''; text = t || ''; ready(); box.blur();
    });
    box.addEventListener('input', () => { if (box.classList.contains('ok')) return; html = box.innerHTML; text = box.innerText; goBtn.disabled = !text.trim(); });
    m.querySelector('[data-cancel]').onclick = close;
    goBtn.onclick = async () => { close(); await importPasted(html, text); };
  });
}
async function importPasted(html, text) {
  try {
    let e;
    if (isBodFormat(text)) e = parseBodFormat(text, { fileName: 'Pasted script' });
    else if (html) e = parseBlocks(htmlToBlocks(cleanPastedHtml(html)), { fileName: 'Pasted script' });
    else e = parseBlocks(markdownToBlocks(text), { fileName: 'Pasted script' });
    if (!html && e.chapters.length < 2) e.warnings.push('This came through as plain text, so headings may be missing. In Google Docs, use Share and export, then Save as Word (.docx), and load that file instead.');
    e.source = 'Pasted';
    await addEpisode(e);
  } catch (err) { console.error(err); toast('Could not read that script: ' + (err.message || err), 5000); }
}

// ---------- tour ----------
function offerTour(first = false) {
  modal(`<div style="text-align:center">${brandMark.replace('class="brand-mark"', 'class="brand-mark" style="width:72px;height:72px"')}</div>
    <h2 style="text-align:center">${first ? 'Welcome to the BoD Teleprompter' : 'How to use the prompter'}</h2>
    <p class="meta" style="justify-content:center;text-align:center">A quick run-through on a practice episode, so nothing of yours is touched. It covers loading, prep, recording, markers and guests.</p>
    <div class="card-list">
      <button class="btn primary block" data-mode="watch">${icon.tour} Watch the demo (with voice)</button>
      <button class="btn block" data-mode="step">Step through it myself</button>
      <button class="btn ghost block" data-cancel>${first ? 'Not now' : 'Close'}</button>
    </div>`, (m, close) => {
    try { localStorage.setItem('bod-tour-offered', '1'); } catch (e) { /* ignore */ }
    m.querySelector('[data-cancel]').onclick = close;
    m.querySelectorAll('[data-mode]').forEach((b) => b.onclick = () => { close(); runTour(b.dataset.mode); });
  });
}
async function runTour(mode) {
  if (document.querySelector('.prompter')) return toast('Finish the prompter first, then start the tour.');
  const demo = await makeDemoEpisode();
  const old = state.episodes.find((x) => x.title === demo.title);
  if (old) demo.id = old.id;
  await persist(demo); await refresh();
  go('library', { epId: null });
  startTour({ demoId: demo.id }, mode);
}

// ---------- prep ----------
function renderPrep() {
  const e = ep();
  const all = e.chapters.flatMap((c) => c.beats);
  const live = e.chapters.filter((c) => c.enabled).flatMap((c) => c.beats.filter((b) => b.enabled));
  const recBeats = e.chapters.flatMap((c) => c.beats.map((b) => ({ c, b }))).filter((x) => x.b.recDay && x.c.enabled && x.b.enabled);
  const ro = recOpen(e);
  const tgt = e.chapters.filter((c) => c.enabled).reduce((a, c) => a + (c.target || 0), 0);
  app.innerHTML = `<div class="screen">
    <header class="appbar"><button class="icon-btn" data-back aria-label="Back">${icon.back}</button><h1>${esc(e.title)}</h1>
      <button class="icon-btn" data-export aria-label="Export">${icon.share}</button>
      <button class="icon-btn" data-del aria-label="Delete episode">${icon.trash}</button></header>
    <main class="content">
      <div class="stats">
        <span class="pill">${e.chapters.filter((c) => c.enabled).length} chapters</span>
        <span class="pill">${live.length} beats</span>
        <span class="pill">${live.filter((b) => b.type === 'script').length} word for word</span>
        <span class="pill orange">★ ${live.filter((b) => b.must).length} must</span>
        ${tgt ? `<span class="pill blue">Target ${fmtDur(e.totalTarget && Math.abs(e.totalTarget - tgt) < 90 ? e.totalTarget : tgt)}</span>` : ''}
        ${ro ? `<span class="pill warn">${ro} REC DAY open</span>` : (recBeats.length ? `<span class="pill ok">REC DAY done</span>` : '')}
      </div>
      ${(e.warnings || []).map((w) => `<div class="notice">${esc(w)}</div>`).join('')}
      <div class="tabs" role="tablist">
        ${[['outline', 'Outline'], ['rec', `REC DAY${recBeats.length ? ' (' + ro + ')' : ''}`], ['facts', 'Facts']].map(([k, l]) => `<button role="tab" aria-selected="${state.tab === k}" data-tab="${k}">${l}</button>`).join('')}
      </div>
      <div id="tab"></div>
    </main>
    <div class="bar-bottom"><button class="btn accent lg" data-start>${icon.play} Open prompter</button></div>
  </div>`;
  app.querySelector('[data-back]').onclick = () => go('library');
  app.querySelector('[data-start]').onclick = () => openPrompter();
  app.querySelector('[data-del]').onclick = async () => { if (await confirmBox(`Delete "${e.title}" from this device?`, 'Delete', true)) { await deleteEpisode(e.id); await refresh(); go('library', { epId: null }); } };
  app.querySelector('[data-export]').onclick = () => exportMenu(e);
  app.querySelectorAll('[data-tab]').forEach((b) => b.onclick = () => { state.tab = b.dataset.tab; renderPrep(); });
  const tab = app.querySelector('#tab');
  if (state.tab === 'rec') tab.innerHTML = recTab(e, recBeats);
  else if (state.tab === 'facts') tab.innerHTML = factsTab(e);
  else tab.innerHTML = outlineTab(e);
  wirePrep(tab, e);
}

function beatSummary(b) {
  const bits = [];
  if (b.lead) bits.push(esc(b.lead) + ' ');
  bits.push(rich(b.text || (b.sub[0] || '') || (b.rows ? '(table)' : '')));
  return `${b.label ? `<b class="lbl">${esc(b.label)}:</b> ` : ''}${bits.join('')}`;
}
function outlineTab(e) {
  return e.chapters.map((c, ci) => {
    const open = state.open[c.id] ?? (c.enabled && !c.cardOnly && ci < 2);
    const must = c.beats.filter((b) => b.enabled && b.must).length;
    return `<section class="panel chapter ${c.enabled ? '' : 'off'}">
      <div class="chapter-head">
        <button class="icon-btn" data-toggle-open="${c.id}" aria-label="Expand" style="transform:rotate(${open ? 90 : 0}deg)">${icon.next}</button>
        <div class="t" data-toggle-open="${c.id}" style="cursor:pointer"><h3>${esc(c.title)}</h3>
          <div class="meta">${c.target ? `<span>${fmtDur(c.target)}</span>` : '<span>no target</span>'}${c.start != null ? `<span>starts ${fmtDur(c.start)}</span>` : ''}<span>${c.beats.filter((b) => b.enabled).length} beats</span>${must ? `<span style="color:var(--bod-orange)">★ ${must}</span>` : ''}</div></div>
        <button class="icon-btn" data-edit-ch="${ci}" aria-label="Edit chapter">${icon.edit}</button>
        <label class="switch" aria-label="Include chapter"><input type="checkbox" data-ch-on="${ci}" ${c.enabled ? 'checked' : ''}><span></span></label>
      </div>
      ${open ? c.beats.map((b, bi) => `<div class="beat-row ${b.enabled ? '' : 'off'}">
          <div class="type-tag ${b.type}">${b.must ? '★ ' : ''}${TYPE_NAME[b.type] || b.type}${b.optional ? '<br><span style="color:var(--muted)">optional</span>' : ''}${b.takes > 1 ? `<br>${b.takes} takes` : ''}</div>
          <div class="body" data-edit="${ci}:${bi}" style="cursor:pointer"><div class="txt">${beatSummary(b)}</div>
            ${b.recDay ? `<div style="margin-top:4px">${b.recDone ? '<span class="pill ok">REC DAY done</span>' : '<span class="pill warn">REC DAY</span>'}</div>` : ''}</div>
          <label class="switch" aria-label="Include beat"><input type="checkbox" data-b-on="${ci}:${bi}" ${b.enabled ? 'checked' : ''}><span></span></label>
        </div>`).join('') + `<div class="beat-row"><button class="btn ghost" data-add="${ci}">+ Add beat</button></div>` : ''}
    </section>`;
  }).join('');
}
function recTab(e, items) {
  if (!items.length) return `<div class="empty"><h2>No REC DAY placeholders</h2><p>Nothing in this sheet needs filling in on recording day.</p></div>`;
  return `<p class="meta">Fill in each figure on recording morning: tap Edit, replace the placeholder with the real number, then tick Done.</p>` + items.map(({ c, b }) => {
    const ci = e.chapters.indexOf(c), bi = c.beats.indexOf(b);
    const blob = [b.text, b.say && 'SAY: ' + b.say, ...b.sub, ...b.notes].filter(Boolean).filter((x) => /REC DAY/i.test(x));
    return `<div class="panel rec-item ${b.recDone ? 'done' : ''}">
      <div class="meta"><b style="color:var(--text)">${esc(c.title)}</b><span>${TYPE_NAME[b.type]}${b.label ? ' · ' + esc(b.label) : ''}</span></div>
      <div style="font-size:15px">${blob.map((x) => rich(x)).join('<br>')}</div>
      <div class="row"><button class="btn" data-edit="${ci}:${bi}">${icon.edit} Edit</button>
        <label class="check"><input type="checkbox" data-rec-done="${ci}:${bi}" ${b.recDone ? 'checked' : ''}> Done</label></div>
    </div>`;
  }).join('');
}
function factsTab(e) {
  return `<p class="meta">Shown in the Facts drawer while you record. Edit as plain text, one line each. Start a line with two spaces to indent it.</p>
    <div class="panel">${(e.facts || []).length ? e.facts.map((f) => `<div class="fact ${f.head ? 'head' : ''}" style="padding-left:${(f.depth || 0) * 16}px">${rich(f.md)}</div>`).join('') : '<div class="meta">No facts section found in this sheet.</div>'}</div>
    <div style="margin-top:12px"><button class="btn" data-edit-facts>${icon.edit} Edit facts</button></div>`;
}

function wirePrep(tab, e) {
  tab.querySelectorAll('[data-toggle-open]').forEach((el) => el.onclick = () => { const id = el.dataset.toggleOpen; const c = e.chapters.find((x) => x.id === id); const ci = e.chapters.indexOf(c); state.open[id] = !(state.open[id] ?? (c.enabled && !c.cardOnly && ci < 2)); renderPrep(); });
  tab.querySelectorAll('[data-ch-on]').forEach((el) => el.onchange = async () => { e.chapters[+el.dataset.chOn].enabled = el.checked; await persist(e); renderPrep(); });
  tab.querySelectorAll('[data-b-on]').forEach((el) => el.onchange = async () => { const [ci, bi] = el.dataset.bOn.split(':').map(Number); e.chapters[ci].beats[bi].enabled = el.checked; await persist(e); el.closest('.beat-row').classList.toggle('off', !el.checked); });
  tab.querySelectorAll('[data-rec-done]').forEach((el) => el.onchange = async () => { const [ci, bi] = el.dataset.recDone.split(':').map(Number); e.chapters[ci].beats[bi].recDone = el.checked; await persist(e); renderPrep(); });
  tab.querySelectorAll('[data-edit]').forEach((el) => el.onclick = () => { const [ci, bi] = el.dataset.edit.split(':').map(Number); editBeat(e, ci, bi); });
  tab.querySelectorAll('[data-add]').forEach((el) => el.onclick = () => { const ci = +el.dataset.add; editBeat(e, ci, -1); });
  tab.querySelectorAll('[data-edit-ch]').forEach((el) => el.onclick = () => editChapter(e, +el.dataset.editCh));
  const ef = tab.querySelector('[data-edit-facts]'); if (ef) ef.onclick = () => editFacts(e);
}

function editBeat(e, ci, bi) {
  const isNew = bi < 0;
  const b = isNew ? { id: 'b' + Date.now().toString(36), type: 'point', text: '', label: '', must: false, optional: false, takes: null, notes: [], sub: [], chips: [], say: '', rows: null, recDay: false, recDone: false, demote: false, enabled: true, lead: '' } : e.chapters[ci].beats[bi];
  modal(`<h2>${isNew ? 'Add beat' : 'Edit beat'} · ${esc(e.chapters[ci].title)}</h2>
    <div class="row"><div class="field" style="flex:1"><label for="f-type">Type</label><select id="f-type">${BEAT_TYPES.map((t) => `<option value="${t}" ${t === b.type ? 'selected' : ''}>${TYPE_NAME[t]}</option>`).join('')}</select></div>
      <div class="field" style="width:110px"><label for="f-takes">Takes</label><input id="f-takes" type="number" min="1" max="9" value="${b.takes || ''}"></div></div>
    <div class="field"><label for="f-label">Label (optional)</label><input id="f-label" type="text" value="${esc(b.label)}"></div>
    <div class="field"><label for="f-text">Text${b.type === 'script' ? ' (word for word)' : ''}</label><textarea id="f-text" rows="5">${esc((b.lead ? b.lead + ' ' : '') + b.text)}</textarea></div>
    <div class="field"><label for="f-sub">Bullets, one per line</label><textarea id="f-sub" rows="3">${esc(b.sub.join('\n'))}</textarea></div>
    <div class="field"><label for="f-say">SAY out loud (cards)</label><input id="f-say" type="text" value="${esc(b.say)}"></div>
    <div class="field"><label for="f-notes">Notes to self, one per line</label><textarea id="f-notes" rows="3">${esc([...b.notes, ...b.chips.map((c) => '[' + c + ']')].join('\n'))}</textarea></div>
    <div class="row"><label class="check"><input type="checkbox" id="f-must" ${b.must ? 'checked' : ''}> ★ Must cover</label>
      <label class="check"><input type="checkbox" id="f-opt" ${b.optional ? 'checked' : ''}> Optional</label>
      <label class="check"><input type="checkbox" id="f-rec" ${b.recDone ? 'checked' : ''}> REC DAY done</label></div>
    <div class="modal-actions">${isNew ? '' : '<button class="btn danger" data-rm>Delete</button>'}<button class="btn" data-cancel>Cancel</button><button class="btn primary" data-save>Save</button></div>`, (m, close) => {
    m.querySelector('[data-cancel]').onclick = close;
    const rm = m.querySelector('[data-rm]');
    if (rm) rm.onclick = async () => { e.chapters[ci].beats.splice(bi, 1); await persist(e); close(); renderPrep(); };
    m.querySelector('[data-save]').onclick = async () => {
      const v = (id) => m.querySelector(id).value;
      const lines = (id) => v(id).split('\n').map((s) => s.trim()).filter(Boolean);
      Object.assign(b, { type: v('#f-type'), takes: +v('#f-takes') || null, label: v('#f-label').trim(), text: v('#f-text').trim(), lead: '', sub: lines('#f-sub'), say: v('#f-say').trim(), notes: lines('#f-notes').filter((l) => !/^\[.*\]$/.test(l)), chips: lines('#f-notes').filter((l) => /^\[.*\]$/.test(l)).map((l) => l.slice(1, -1)), must: m.querySelector('#f-must').checked, optional: m.querySelector('#f-opt').checked, recDone: m.querySelector('#f-rec').checked });
      b.recDay = b.recDay || [b.text, b.say, ...b.sub, ...b.notes].some((x) => /REC DAY/i.test(x));
      if (isNew) e.chapters[ci].beats.push(b);
      await persist(e); close(); renderPrep();
    };
    m.querySelector('#f-text').focus();
  });
}
function editChapter(e, ci) {
  const c = e.chapters[ci];
  modal(`<h2>Edit chapter</h2>
    <div class="field"><label for="c-title">Title</label><input id="c-title" type="text" value="${esc(c.title)}"></div>
    <div class="row"><div class="field" style="flex:1"><label for="c-target">Target length (m:ss)</label><input id="c-target" type="text" inputmode="numeric" value="${c.target ? fmtDur(c.target) : ''}"></div>
      <div class="field" style="flex:1"><label for="c-start">Planned start (m:ss)</label><input id="c-start" type="text" inputmode="numeric" value="${c.start != null ? fmtDur(c.start) : ''}"></div></div>
    <div class="field"><label for="c-point">The point (shown on the chapter card)</label><textarea id="c-point" rows="3">${esc(c.point)}</textarea></div>
    <div class="row"><button class="btn ghost" data-up ${ci === 0 ? 'disabled' : ''}>Move up</button><button class="btn ghost" data-down ${ci === e.chapters.length - 1 ? 'disabled' : ''}>Move down</button></div>
    <div class="modal-actions"><button class="btn" data-cancel>Cancel</button><button class="btn primary" data-save>Save</button></div>`, (m, close) => {
    m.querySelector('[data-cancel]').onclick = close;
    const move = async (d) => { const [x] = e.chapters.splice(ci, 1); e.chapters.splice(ci + d, 0, x); await persist(e); close(); renderPrep(); };
    m.querySelector('[data-up]').onclick = () => move(-1);
    m.querySelector('[data-down]').onclick = () => move(1);
    m.querySelector('[data-save]').onclick = async () => {
      c.title = m.querySelector('#c-title').value.trim() || c.title;
      c.target = parseDuration(m.querySelector('#c-target').value);
      c.start = parseDuration(m.querySelector('#c-start').value);
      c.point = m.querySelector('#c-point').value.trim();
      await persist(e); close(); renderPrep();
    };
  });
}
function editFacts(e) {
  const txt = (e.facts || []).map((f) => '  '.repeat(f.depth || 0) + (f.head ? '# ' + plainText(f.md) : f.md)).join('\n');
  modal(`<h2>Facts drawer</h2><p class="meta">One line each. Start a line with "# " for a heading, or two spaces to indent.</p>
    <div class="field"><textarea id="facts" rows="14">${esc(txt)}</textarea></div>
    <div class="modal-actions"><button class="btn" data-cancel>Cancel</button><button class="btn primary" data-save>Save</button></div>`, (m, close) => {
    m.querySelector('[data-cancel]').onclick = close;
    m.querySelector('[data-save]').onclick = async () => {
      e.facts = m.querySelector('#facts').value.split('\n').filter((l) => l.trim()).map((l) => {
        const depth = Math.floor((l.match(/^\s*/)[0].length) / 2); const t = l.trim();
        return /^#\s/.test(t) ? { md: '**' + t.slice(2) + '**', depth: 0, head: true } : { md: t, depth };
      });
      await persist(e); close(); renderPrep();
    };
  });
}
function exportMenu(e) {
  modal(`<h2>Export</h2>
    <p class="meta">The prompter file keeps your edits and REC DAY figures. Save it to Google Drive and load it on any other device.</p>
    <div class="card-list">
      <button class="btn block" data-x="md">${icon.share} Prompter file (.bod.md)</button>
      <button class="btn block" data-x="all">${icon.download} Prompter file, including switched-off parts</button>
    </div>
    <div class="modal-actions"><button class="btn" data-cancel>Close</button></div>`, (m, close) => {
    m.querySelector('[data-cancel]').onclick = close;
    m.querySelectorAll('[data-x]').forEach((b) => b.onclick = async () => {
      const md = exportBodFormat(e, { includeDisabled: b.dataset.x === 'all' });
      const r = await shareOrDownload(fileSafe(e.title) + '.bod.md', md, 'text/markdown');
      if (r !== 'cancelled') toast(r === 'shared' ? 'Shared' : 'Downloaded'); close();
    });
  });
}

// ---------- prompter ----------
function openPrompter() {
  const e = ep();
  if (!playlist(e).length) return toast('Nothing to show: switch on at least one chapter.');
  history.pushState(null, '', '#prompter/' + e.id);
  startPrompter(app, e, state.settings, {
    saveSettings: (s) => { state.settings = s; saveSettings(s); },
    onExit: async (session) => {
      if (session && (session.total >= 1 || session.markers.length)) {
        e.sessions = [session, ...(e.sessions || [])].slice(0, 10);
        await persist(e);
        state.lastSession = session; go('summary');
      } else go('prep');
    }
  });
}

// ---------- help ----------
function renderHelp() {
  app.innerHTML = `<div class="screen">
    <header class="appbar"><button class="icon-btn" data-back aria-label="Back">${icon.back}</button><h1>How it works</h1></header>
    <main class="content" style="font-size:15px">
      <div class="hero-actions"><button class="btn primary" data-mode="watch">${icon.tour} Watch the demo (with voice)</button><button class="btn" data-mode="step">Step through the tour myself</button></div>
      <div class="section-title">1 · Load</div>
      <p>Tap <b>Load a beat sheet</b>. On your phone the picker includes Google Drive, so pick the FINAL sheet from there. Word files read best. For a Google Doc, open it, Select all, Copy, then use <b>Paste script</b>.
      Each device keeps its own copy, so load the sheet on every device you use, or Export a prompter file from the prep screen and open it on the other device to carry your prep across. The app reads chapters, word-for-word lines, ★ questions, CARD and SAY lines, cues and REC DAY placeholders, and leaves out the production sections (review fixes, sources, edit gates, Shorts).</p>
      <div class="section-title">2 · Prep</div>
      <p>Check the outline. Switch any chapter or beat off, or tap a beat to edit it. On recording morning, open the <b>REC DAY</b> tab, fill in each figure and tick Done. The <b>Facts</b> tab is the continuity card, and you can open it while recording.</p>
      <div class="section-title">3 · Record</div>
      <p>The app doesn't record sound or video. Start your recorder and tap <b>Start</b> at the same moment, so the app's timers and markers line up with your recording.</p>
      <p>Tap <b>Open prompter</b>, then <b>Start</b> when you press record. One beat per screen. Tap the right two-thirds of the screen (or swipe left) for the next beat, and the left third (or swipe right) to go back. <b>Mark</b> drops a timestamp for the edit. Tap the take counter on a word-for-word line to log each take.</p>
      <p>Optional questions are skipped automatically when a chapter is over its time. You can switch this off in settings.</p>
      <div class="section-title">Clicker and keyboard</div>
      <div class="keys">
        <kbd>→</kbd> <kbd>↓</kbd> <kbd>Page Down</kbd> <kbd>Space</kbd> next ·
        <kbd>←</kbd> <kbd>↑</kbd> <kbd>Page Up</kbd> back ·
        <kbd>S</kbd> start or pause ·
        <kbd>M</kbd> <kbd>B</kbd> <kbd>.</kbd> mark ·
        <kbd>T</kbd> log a take ·
        <kbd>G</kbd> chapter map ·
        <kbd>F</kbd> facts ·
        <kbd>+</kbd> <kbd>-</kbd> text size ·
        <kbd>Esc</kbd> close
      </div>
      <p class="meta">Most Bluetooth presentation clickers send Page Up and Page Down, so they work straight away. The "blank screen" button usually sends B or ".", which drops a marker.</p>
      <div class="section-title">Guests on Zoom</div>
      <p>On question screens, <b>Copy for chat</b> puts the question on your clipboard for the Zoom chat. On a computer, the screen button at the top of the prompter (or Settings, then Guest view) opens a clean window with just the question. Share that window in Zoom and it follows you as you move through the episode.</p>
      <div class="section-title">After recording</div>
      <p>The summary shows the time per chapter against target, plus every marker. Export the markers as a CSV for the edit.</p>
      <div class="section-title">Prompter file format</div>
      <p>Any sheet can be exported as a <b>.bod.md</b> file (the share button on the prep screen). It's plain text, so a beat sheet chat can write it directly. See FORMAT.md in the app folder for the rules.</p>
      <div class="section-title">Privacy</div>
      <p>Your scripts never leave this device. Nothing is uploaded, and there's no account.</p>
      <div class="foot">Bank on Dividends Teleprompter v${VERSION}<span class="tag">You can always bank on dividends</span></div>
    </main></div>`;
  app.querySelector('[data-back]').onclick = () => go('library');
  app.querySelectorAll('[data-mode]').forEach((b) => b.onclick = () => runTour(b.dataset.mode));
}

// ---------- guest view (its own window, shared in Zoom) ----------
function renderGuest() {
  document.title = 'Bank on Dividends · Guest view';
  app.innerHTML = `<div class="guest"><header><img src="icons/logo-96.png" alt=""><div><b>Bank on Dividends</b><span id="g-ep">Guest view</span></div></header>
    <main><div class="g-kind" id="g-kind">Waiting for the host</div><div class="g-text" id="g-text">Welcome to the show</div><div class="g-rule"></div></main>
    <footer>You can always bank on dividends</footer></div>`;
  if (!('BroadcastChannel' in window)) { document.getElementById('g-text').textContent = 'This browser cannot show the guest view.'; return; }
  const bc = new BroadcastChannel('bod-guest');
  bc.onmessage = ({ data: d }) => {
    if (!d || d.kind === 'hold' || d.hello) return;
    if (d.episode) document.getElementById('g-ep').textContent = d.episode;
    const [k, t] = d.kind === 'question' ? ['Question', d.text] : d.kind === 'chapter' ? ['Coming up', d.text] : ['That’s a wrap', 'Thanks for joining Bank on Dividends'];
    document.getElementById('g-kind').textContent = k; document.getElementById('g-text').textContent = t;
  };
  bc.postMessage({ hello: true });
}

// ---------- boot ----------
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); state.installEvt = e; if (state.view === 'library') render(); });
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => { state.swReady = true; if (state.view === 'library') render(); }).catch(() => {});
}
(async () => {
  if (isGuest) return renderGuest();
  await refresh();
  const [v, id] = location.hash.slice(1).split('/');
  if (id && state.episodes.some((e) => e.id === id) && (v === 'prep' || v === 'prompter' || v === 'summary')) { state.epId = id; state.view = 'prep'; }
  render();
})();
