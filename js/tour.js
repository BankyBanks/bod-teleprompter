// Guided tour on a practice episode. Two modes from one script:
// 'watch' plays itself with voiceover (the built-in demo video), 'step' waits for Next.
import { parseBodFormat } from './parser.js';
import { esc, icon } from './ui.js';

const DEMO = `<!-- BOD-PROMPTER v1 -->
# Practice: how to use the prompter
target: 3:00

## Cold open | 0:30
SCRIPT x2 [Cold open]: Every month, companies I own send me cash. Today I'll show you how.
CUE: SOUNDTRACK under the tagline

## Ch1 · The big idea | 1:30
NOTE: The point: a dividend is your share of the profits.
POINT [Start simple]: A dividend is a slice of profit, paid to you for owning the share.
CARD [Example]: £1,000 at a 4% yield
SAY: That's about £40 a year, paid in cash.
Q*: What was the first dividend you ever received? [REC DAY: check today's yield]
Q?: Would you reinvest it or spend it?

## Ch2 · Wrap up | 1:00
SCRIPT [Tagline]: My name is Banky, and remember: you can always bank on dividends.

## FACTS
- Practice episode: nothing here is real data
- Delete it any time from its prep screen
<!-- END BOD-PROMPTER -->`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(sel, ms = 3000) {
  for (let t = 0; t < ms; t += 100) { const el = document.querySelector(sel); if (el && el.getClientRects().length) return el; await sleep(100); }
  return null;
}
const click = async (sel, pause = 400) => { const el = await waitFor(sel); if (el) el.click(); await sleep(pause); };

function steps(ctx) {
  const demoSel = () => `[data-ep="${ctx.demoId}"]`;
  const toQuestion = async () => { for (let i = 0; i < 8 && !document.querySelector('.t-question'); i++) await click('[data-next]', 250); };
  return [
    { text: "Welcome to the Bank on Dividends Teleprompter. In a few minutes you'll see how to load a beat sheet, prep it, and run a recording. I've loaded a practice episode, so nothing of yours is touched." },
    { sel: '[data-import]', text: 'Load a beat sheet here. Pick a Word file or a PDF, straight from Google Drive.' },
    { sel: '[data-paste]', text: "Beat sheet in Google Docs? Open it, select all, copy, then tap Paste script. Headings and bold come through, so it reads just like a Word file." },
    { sel: () => demoSel(), text: 'Every episode you load is listed here. It stays on this device only. Let’s open the practice one.', after: () => click(demoSel(), 700) },
    { sel: '.stats', text: 'This is the prep screen. The counts show chapters, beats, word for word lines, and must-ask questions.' },
    { sel: '.chapter', text: 'The outline. Switch any chapter or beat off with its switch, or tap a beat to edit the wording.' },
    { sel: '[data-tab="rec"]', before: () => click('[data-tab="rec"]', 500), text: 'On recording morning, open REC DAY. Fill in each live figure, like today’s share price, then tick Done.' },
    { sel: '[data-tab="facts"]', before: () => click('[data-tab="facts"]', 500), text: 'Facts is your continuity card. You can pull it up while you record.' },
    { sel: '[data-export]', text: 'Export saves a prompter file with all your prep. Put it in Drive, and you can open the same prep on your phone or another computer.' },
    { sel: '[data-start]', text: 'When you’re ready, open the prompter.', after: () => click('[data-start]', 900) },
    { sel: '#p-stage', text: 'One beat per screen. This is a chapter card. It shows the chapter’s target time and how many beats are in it.' },
    { sel: '[data-run]', text: 'Press Start at the same moment you press record on your recorder. The app doesn’t record sound or video. It times each chapter and logs markers for the edit.', after: async () => { await click('[data-run]', 300); await sleep(2300); } },
    { sel: '.p-top .chap', text: 'The clock is running. Up here is the time in this chapter against its target. The bar turns orange if you run over.' },
    { sel: '#p-stage', text: 'Tap the right side of the screen, or swipe left, for the next beat. Tap the left third to go back. A Bluetooth clicker works too.', after: () => click('[data-next]', 600) },
    { sel: '[data-take]', text: 'This is a word for word line. Tap the take button after each take, and it’s logged with a timestamp.', after: () => click('[data-take]', 500) },
    { sel: '#p-next', text: 'Next up, along the bottom, shows what’s coming, so you’re never caught out.' },
    { sel: '[data-mark]', text: 'Fluffed a line? Tap Mark. It drops a marker you can jump straight to in the edit.', after: () => click('[data-mark]', 500) },
    { sel: '.t-question', before: toQuestion, text: 'Questions have an orange bar. A star means must ask. Optional ones are skipped automatically when a chapter runs long.' },
    { sel: '[data-copy-q]', text: 'Guest on Zoom? Copy for chat puts the question on your clipboard, ready to paste into the Zoom chat.' },
    { sel: () => (document.querySelector('[data-guest]')?.getClientRects().length ? '[data-guest]' : '[data-settings]'),
      text: () => (document.querySelector('[data-guest]')?.getClientRects().length
        ? 'On a computer, Guest view opens a clean window that shows only the question. Share that window in Zoom, and it follows you as you go.'
        : 'Settings has text size, mirror mode and more. On a computer, it also opens Guest view: a clean window with just the question, for sharing in Zoom.') },
    { sel: '[data-map]', text: 'Map jumps to any chapter. Facts is top right, next to settings.' },
    { sel: '[data-exit]', before: async () => { if (document.querySelector('[data-run].rec-on')) await click('[data-run]', 300); }, text: 'When you’ve finished recording, tap the cross.', after: () => click('[data-exit]', 900) },
    { sel: '.sum-table', text: 'The summary shows your time per chapter against target.' },
    { sel: '[data-csv]', text: 'Export the markers as a spreadsheet for the edit. That’s it. Replay this tour any time from the help button. You can always bank on dividends.' },
  ];
}

// ---------- voice ----------
let voice = null;
function pickVoice() {
  if (!('speechSynthesis' in window)) return null;
  const vs = speechSynthesis.getVoices();
  return vs.find((v) => v.lang === 'en-GB' && /natural|neural|google/i.test(v.name)) || vs.find((v) => v.lang === 'en-GB') || vs.find((v) => /^en/i.test(v.lang)) || null;
}
if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = () => { voice = pickVoice(); };
const readMs = (t) => t.split(/\s+/).length * 330 + 1200;
function say(text, muted) {
  return new Promise((res) => {
    const fallback = setTimeout(res, readMs(text) + (muted ? 0 : 4000));
    if (muted || !('speechSynthesis' in window)) { clearTimeout(fallback); setTimeout(res, readMs(text)); return; }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    voice = voice || pickVoice(); if (voice) u.voice = voice;
    u.lang = (voice && voice.lang) || 'en-GB'; u.rate = 1.02;
    u.onend = u.onerror = () => { clearTimeout(fallback); res(); };
    speechSynthesis.speak(u);
  });
}
const hush = () => { try { speechSynthesis.cancel(); } catch (e) { /* none */ } };

// ---------- runner ----------
export async function makeDemoEpisode() { return parseBodFormat(DEMO, { fileName: 'Practice episode' }); }

export async function startTour(ctx, mode = 'step') {
  try { localStorage.setItem('bod-tour-offered', '1'); } catch (e) { /* ignore */ }
  const list = steps(ctx);
  let i = 0, playing = mode === 'watch', alive = true, token = 0;
  let muted = false; try { muted = localStorage.getItem('bod-tour-mute') === '1'; } catch (e) { /* ignore */ }

  const block = document.createElement('div'); block.className = 'tour-block';
  const spot = document.createElement('div'); spot.className = 'tour-spot none';
  const bub = document.createElement('div'); bub.className = 'tour-bubble'; bub.setAttribute('role', 'dialog'); bub.setAttribute('aria-live', 'polite');
  document.body.append(block, spot, bub);

  const end = () => { alive = false; hush(); block.remove(); spot.remove(); bub.remove(); window.removeEventListener('resize', place); };
  let target = null;
  function place() {
    const w = bub.offsetWidth, h = bub.offsetHeight, W = innerWidth, H = innerHeight;
    if (!target) { spot.className = 'tour-spot none'; Object.assign(bub.style, { left: (W - w) / 2 + 'px', top: Math.max(12, (H - h) / 2) + 'px' }); return; }
    const r = target.getBoundingClientRect(); const pad = 4;
    spot.className = 'tour-spot';
    Object.assign(spot.style, { left: r.left - pad + 'px', top: r.top - pad + 'px', width: r.width + pad * 2 + 'px', height: r.height + pad * 2 + 'px' });
    let top;
    if (r.height > H * 0.45) top = Math.min(r.bottom - h - 16, H - h - 12);
    else if (r.top + r.height / 2 < H / 2) top = r.bottom + 14;
    else top = r.top - h - 14;
    const left = Math.min(Math.max(12, r.left + r.width / 2 - w / 2), W - w - 12);
    Object.assign(bub.style, { left: left + 'px', top: Math.max(12, Math.min(top, H - h - 12)) + 'px' });
  }
  window.addEventListener('resize', place);

  async function show(n, ready) {
    const my = ++token; hush();
    const st = list[n];
    if (st.before) await st.before();
    if (ready) ready();
    if (!alive || my !== token) return;
    const sel = typeof st.sel === 'function' ? st.sel() : st.sel;
    target = sel ? await waitFor(sel) : null;
    if (target) target.scrollIntoView({ block: 'nearest' });
    const text = typeof st.text === 'function' ? st.text() : st.text;
    const last = n === list.length - 1;
    bub.innerHTML = `<div class="t-step"><img src="icons/logo-96.png" alt="">${mode === 'watch' ? 'Demo' : 'Tour'} · ${n + 1} of ${list.length}</div>
      <p>${esc(text)}</p><div class="t-bar"><i style="width:${((n + 1) / list.length) * 100}%"></i></div>
      <div class="t-actions">
        <button class="icon-btn" data-mute aria-label="${muted ? 'Turn voice on' : 'Mute voice'}">${muted ? icon.mute : icon.sound}</button>
        ${mode === 'watch' ? `<button class="btn" data-play>${playing ? icon.pause + ' Pause' : icon.play + ' Play'}</button>` : ''}
        <span class="grow"></span>
        ${last ? '' : '<button class="btn ghost" data-skip>Skip</button>'}
        <button class="btn primary" data-next>${last ? 'Done' : 'Next'}</button>
      </div>`;
    place(); requestAnimationFrame(place);
    bub.querySelector('[data-next]').onclick = () => advance();
    const sk = bub.querySelector('[data-skip]'); if (sk) sk.onclick = end;
    bub.querySelector('[data-mute]').onclick = () => { muted = !muted; try { localStorage.setItem('bod-tour-mute', muted ? '1' : '0'); } catch (e) { /* ignore */ } if (muted) hush(); show(i); };
    const pb = bub.querySelector('[data-play]'); if (pb) pb.onclick = () => { playing = !playing; show(i); };
    await say(text, muted);
    if (alive && my === token && playing) { await sleep(700); if (alive && my === token && playing) advance(); }
  }
  let busy = false;
  async function advance() {
    if (busy) return;
    const st = list[i]; hush();
    if (i >= list.length - 1) { end(); return; }
    busy = true; token++; // stop the current step's auto-advance
    bub.querySelectorAll('button').forEach((x) => { x.disabled = true; });
    if (st.after) { bub.style.opacity = '0.5'; await st.after(); bub.style.opacity = ''; }
    if (!alive) return;
    i++; await show(i, () => { busy = false; });
  }

  if (ctx.prepare) await ctx.prepare();
  show(0);
}
