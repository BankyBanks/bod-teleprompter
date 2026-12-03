// Bank on Dividends Teleprompter: beat sheet parser.
// Pure functions, no DOM. Input is a list of "blocks" (from docx, pdf or markdown),
// output is an Episode: chapters of beats, plus facts.
//
// Block: { t: 'h1'|'h2'|'h3'|'h4'|'p'|'li'|'table', md: string, depth: number, rows?: string[][] }
// md is "mini markdown": **bold**, *italic*, and \n for line breaks.

export const BEAT_TYPES = ['script', 'question', 'point', 'card', 'say', 'cue', 'sub'];

let _id = 0;
const uid = (p = 'b') => p + Date.now().toString(36) + (++_id).toString(36);

// ---------- text helpers ----------
export function plain(md) {
  return (md || '').replace(/\*\*/g, '').replace(/(^|[^*])\*(?!\*)/g, '$1').replace(/\s+/g, ' ').trim();
}
function segments(md) {
  const out = []; let b = false, i = false, buf = '';
  for (let k = 0; k < md.length; k++) {
    if (md[k] === '*' && md[k + 1] === '*') { if (buf) out.push({ text: buf, b, i }); buf = ''; b = !b; k++; continue; }
    if (md[k] === '*') { if (buf) out.push({ text: buf, b, i }); buf = ''; i = !i; continue; }
    buf += md[k];
  }
  if (buf) out.push({ text: buf, b, i });
  return out;
}
function coverage(md, key) {
  let tot = 0, hit = 0;
  for (const s of segments(md)) { const n = s.text.replace(/\s/g, '').length; tot += n; if (s[key]) hit += n; }
  return tot ? hit / tot : 0;
}
const words = (s) => (s.match(/[\p{L}\p{N}'’£$€%.,-]+/gu) || []).length;
const norm = (s) => plain(s).toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9£$€% ]+/g, ' ').replace(/\s+/g, ' ').trim();

export function parseDuration(s) {
  const m = /(\d{1,2}):(\d{2})/.exec(s || '');
  return m ? (+m[1]) * 60 + (+m[2]) : null;
}
export function fmtDur(sec) {
  if (sec == null || isNaN(sec)) return '';
  sec = Math.max(0, Math.round(sec));
  return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
}
const NUMWORD = { one: 1, two: 2, three: 3, four: 4, five: 5 };
function parseTakes(s) {
  const m = /\b(\d|one|two|three|four|five)\s+takes?\b/i.exec(s || '');
  if (!m) return null;
  return NUMWORD[m[1].toLowerCase()] || +m[1];
}
function stripStar(md) { return md.replace(/\s*★\s*/g, ' ').replace(/\*\*\s*\*\*/g, '').trim(); }
function cleanMd(md) {
  return md.replace(/\*\*\s*\*\*/g, '').replace(/\*\*(\s+)\*\*/g, '$1').replace(/^\s+|\s+$/g, '').replace(/[ \t]+/g, ' ');
}
const hasRecDay = (s) => /REC DAY/i.test(s);

// Label: "Label: rest" where label is short. Colon must be outside brackets and quotes.
function splitLabel(md) {
  let depth = 0, inQ = false, idx = -1;
  for (let k = 0; k < md.length; k++) {
    const c = md[k];
    if (c === '(' || c === '[') depth++;
    else if ((c === ')' || c === ']') && depth > 0) depth--;
    else if (c === '"' || c === '“' || c === '”') inQ = c === '”' ? false : !inQ;
    else if (c === ':' && depth === 0 && !inQ) { idx = k; break; }
  }
  if (idx < 0) return null;
  const head = md.slice(0, idx);
  const label = plain(head).replace(/★/g, '').replace(/\(\s+/g, '(').trim();
  if (!label || words(label) > 9 || /[?!"“]/.test(label.replace(/\([^)]*\)/g, '')) || !/^[A-Z(★\d]/.test(plain(head).replace(/^★\s*/, ''))) return null;
  let rest = md.slice(idx + 1);
  if ((head.match(/\*\*/g) || []).length % 2 === 1) rest = rest.replace(/^\s*\*\*/, '');
  else if ((head.match(/(^|[^*])\*(?!\*)/g) || []).length % 2 === 1) rest = rest.replace(/^\s*\*(?!\*)/, '');
  return { label, rest: cleanMd(rest) };
}

// Find the dominant quoted span. Returns {quote(md), before, after, ratio}
// words that start a note to self after a spoken line, e.g. '"..." Say it exactly like that.'
const INSTRUCTION = /^(\(|say\b|no\b|do\b|don['’]t\b|keep\b|rounded\b|this\b|then\b|note\b|avoid\b|never\b|only\b)/i;
// a spoken line followed only by a note to self counts as quote-led, however long the note is
const quoteLed = (q) => !!q && !q.before && words(q.quote) >= 6 && INSTRUCTION.test(q.after.replace(/^[\s*.,;]+/, ''));
function quoteInfo(md) {
  const p = plain(md);
  const m = /["“]([^]*?)["”](?=[\s.,;:!?)*]|$)/.exec(p);
  if (!m) return null;
  // extend to last closing quote if the text is mostly one quoted run with inner quotes
  let qStart = m.index, qEnd = m.index + m[0].length;
  const lastClose = Math.max(p.lastIndexOf('"'), p.lastIndexOf('”'));
  const next = p.slice(qEnd).replace(/^[\s*.,;]+/, '');
  if (qStart === 0 && lastClose > qEnd - 1 && !INSTRUCTION.test(next)) qEnd = lastClose + 1;
  const quote = p.slice(qStart + 1, qEnd - 1);
  return { quote, before: p.slice(0, qStart).trim(), after: p.slice(qEnd).trim(), ratio: quote.length / Math.max(1, p.length) };
}

const SCRIPTY_LABEL = /\b(line|lines|hook|tagline|sign[- ]?off|bridge|reset|recap|thesis|open loop|key line|close|ask|subscribe|next week|next monday|cold open|explainer|concession|honesty|frame|open|verdict|compliance|split|beat|backup|say it|pre-?empt|word[- ]for[- ]word)\b/i;
const CUE_RE = /\b(SOUNDTRACK|THEME|DISCLAIMER|STING|MUSIC|SFX|SOUND ?EFFECT|CLIP|B-ROLL|ROOM TONE)\b/;
const GENERIC_SUB = /^(beats to hit|beats|questions( to answer( out loud)?)?|questions? \(.*\)|talking points|points)$/i;

// ---------- section classification ----------
export function classifySection(title) {
  const t = plain(title);
  if (/teleprompter/i.test(t)) return 'card';
  if (/run of show|running order|rundown/i.test(t)) return 'runofshow';
  if (/continuity|facts as at|facts card|cheat ?sheet|fact sheet|time[- ]anchor|^rules\b|\brules\s*(\(|$)|decisions locked|never say|house style/i.test(t)) return 'facts';
  const t0 = t.replace(/^\d+\.\s*/, '').replace(/^★\s*/, '');
  if (/\bshorts\b/i.test(t0)) return 'skip';
  if (/^⚑/.test(t0)) return 'facts';
  if (/^(review fixes|what changed|changes from|change ?log|sources|edit\b|qa\b|screens|graphics|off air|notes\b|answers to|before recording|recording\b|shorts|how to use|checks done|appendix|open questions|to-?do|thumbnail|metadata|youtube|show notes|captions|fact[- ]check|version|b-roll|visuals? list|deliverables|publishing)/i.test(t0)) return 'skip';
  return 'chapter';
}

function parseChapterTitle(raw) {
  let t = plain(raw).replace(/^\d+\.\s*/, '').replace(/^★\s*/, '');
  const target = parseDuration((/\(([^)]*\d:\d\d[^)]*)\)/.exec(t) || [])[1]);
  const takes = parseTakes(t);
  const wfw = /word[- ]for[- ]word|record \d+ takes|record (one|two|three) takes/i.test(t);
  let short = t.replace(/\s*\([^)]*\d:\d\d[^)]*\)/, '').replace(/\s*\([^)]*(word[- ]for[- ]word|takes?\b|unchanged)[^)]*\)/i, '').replace(/\s*[.—–-]+\s*(word[- ]for[- ]word|record \d+ takes|the heart of the episode).*$/i, '').replace(/[.:]\s*$/, '').trim();
  // "Hook (0:30). Word-for-word, record 3 takes" -> "Hook"
  short = short.replace(/\s*\.\s*word[- ]for[- ]word.*$/i, '').trim();
  return { title: short || t, full: t, target, takes, wfw };
}

// ---------- main ----------
export function parseBlocks(blocks, opts = {}) {
  const ep = {
    id: uid('ep'), format: 'bod-prompter-1', title: '', source: opts.fileName || '', importedAt: Date.now(),
    totalTarget: null, chapters: [], facts: [], sessions: [], warnings: []
  };
  // title = first h1, else first block
  const h1 = blocks.find((b) => b.t === 'h1');
  ep.title = plain(h1 ? h1.md : (blocks[0] && blocks[0].md) || opts.fileName || 'Untitled episode');
  ep.title = ep.title.replace(/\s*[—–-]+\s*Beat Sheet.*$/i, '').replace(/^"|"$/g, '').trim() || ep.title;

  // sections: split on h2 (and on h1 after the first)
  const sections = []; let cur = null; let seenH1 = false;
  for (const b of blocks) {
    const isHead = b.t === 'h2' || (b.t === 'h1' && seenH1);
    if (b.t === 'h1' && !seenH1) { seenH1 = true; continue; }
    if (isHead) { cur = { title: b.md, kind: classifySection(b.md), blocks: [] }; sections.push(cur); continue; }
    if (!cur) { cur = { title: '', kind: 'preamble', blocks: [] }; sections.push(cur); }
    cur.blocks.push(b);
  }

  // teleprompter card lines
  const cardLines = {}; let cardSection = null;
  for (const s of sections.filter((x) => x.kind === 'card')) {
    cardSection = s; let n = 0;
    for (const b of s.blocks) {
      if (b.t !== 'li' && b.t !== 'p') continue;
      if (b.t === 'p' && !quoteInfo(b.md)) continue;
      n = b.num || n + 1;
      cardLines[n] = scriptFromBlock(b, {}) ;
      cardLines[n].used = false;
    }
  }

  // run of show
  const ros = [];
  for (const s of sections.filter((x) => x.kind === 'runofshow')) {
    const tt = parseDuration((/\(([^)]*)\)/.exec(plain(s.title)) || [])[1]);
    if (tt) ep.totalTarget = tt;
    for (const b of s.blocks) if (b.t === 'table' && b.rows) {
      const head = b.rows[0].map((c) => plain(c).toLowerCase());
      let ci = { start: head.findIndex((h) => /start|time/.test(h)), name: head.findIndex((h) => /section|segment|chapter|beat/.test(h)), len: head.findIndex((h) => /length|dur|budget/.test(h)) };
      if (ci.name < 0) ci = { start: 0, name: 1, len: 2 };
      for (const r of b.rows.slice(1)) {
        const name = plain(r[ci.name] || ''); if (!name || /^(section|segment)$/i.test(name)) continue;
        ros.push({ name, start: parseDuration(r[ci.start]), len: parseDuration(r[ci.len]) });
      }
    }
  }

  // facts
  for (const s of sections.filter((x) => x.kind === 'facts')) {
    ep.facts.push({ md: '**' + plain(s.title).replace(/^\d+\.\s*/, '') + '**', depth: 0, head: true });
    for (const b of s.blocks) {
      if (b.t === 'table') { for (const r of b.rows) ep.facts.push({ md: r.map(cleanMd).filter(Boolean).join(' · '), depth: 0 }); }
      else ep.facts.push({ md: cleanMd(b.md), depth: b.t === 'li' ? b.depth : 0 });
    }
  }

  // chapters
  const docHasStars = blocks.some((b) => b.md && b.md.includes('★') && b.t !== 'h2');
  for (const s of sections.filter((x) => x.kind === 'chapter')) {
    const ct = parseChapterTitle(s.title);
    const ch = { id: uid('ch'), title: ct.title, fullTitle: ct.full, target: ct.target, start: null, point: '', notes: [], enabled: true, beats: [] };
    parseChapterBody(ch, s.blocks, { wfw: ct.wfw, takes: ct.takes, cardLines, docHasStars, ep });
    ep.chapters.push(ch);
  }

  // match run of show
  for (const ch of ep.chapters) {
    const r = matchRos(ch, ros);
    if (r) { if (ch.target == null && r.len) ch.target = r.len; if (r.start != null) ch.start = r.start; }
  }
  if (!ep.totalTarget) { const sum = ep.chapters.reduce((a, c) => a + (c.target || 0), 0); ep.totalTarget = sum || null; }

  // card lines never placed: keep them reachable as a disabled chapter
  const lines = Object.keys(cardLines).sort((a, b) => a - b).map((k) => cardLines[k]);
  if (lines.length) {
    const unused = lines.filter((l) => !l.used);
    if (unused.length) ep.warnings.push(unused.length + ' word-for-word line(s) from the teleprompter card were not found in a chapter. They are in the "Word-for-word card" chapter.');
    ep.chapters.push({
      id: uid('ch'), title: 'Word-for-word card (all lines)', fullTitle: 'Teleprompter card', target: null, start: null,
      point: 'Every word-for-word line in recording order. Switched off by default: turn it on to rehearse or record lines only.',
      notes: [], enabled: false, cardOnly: true,
      beats: lines.map((l) => ({ ...l, id: uid(), used: undefined }))
    });
  }
  if (!ep.chapters.length) ep.warnings.push('No chapters found. Check the headings in the beat sheet.');
  for (const ch of ep.chapters) for (const b of ch.beats) delete b.used;
  return ep;
}

function matchRos(ch, ros) {
  if (!ros.length) return null;
  const t = norm(ch.title);
  const chNum = /^ch\s?(\d+)/.exec(t);
  for (const r of ros) {
    const rn = norm(r.name).replace(/^\d+\s+/, '');
    if (chNum) { const m = /^ch\s?(\d+)/.exec(rn); if (m && m[1] === chNum[1]) return r; continue; }
    const tw = t.split(' ').slice(0, 3).join(' ');
    if (rn.startsWith(tw) || t.startsWith(rn.split(' ').slice(0, 3).join(' '))) return r;
  }
  return null;
}

function makeBeat(type, md, extra = {}) {
  const must = /★/.test(md) || !!extra.must;
  let text = cleanMd(stripStar(md));
  const b = { id: uid(), type, text, label: '', must, optional: false, takes: null, notes: [], sub: [], chips: [], say: '', rows: null, recDay: false, recDone: false, demote: false, enabled: true, ...extra };
  b.must = must;
  return finalizeBeat(b);
}
function finalizeBeat(b) {
  // pull inline [CARD: ...] / [D818 ...] chips out of points & questions
  const dm = /\**\[DEMOTE IF LONG\]\**\s*:?\s*([^]*)$/i.exec(b.text);
  if (dm) { b.demote = true; b.text = b.text.slice(0, dm.index).trim(); if (words(plain(dm[1])) > 1) b.notes.unshift('If long: ' + cleanMd(dm[1])); }
  if (b.type !== 'cue' && b.type !== 'script') {
    b.text = b.text.replace(/\[(?!REC DAY)([^\]]{3,160})\]/g, (m, inner) => {
      if (/^DEMOTE IF LONG$/i.test(plain(inner))) { b.demote = true; return ''; }
      b.chips.push(plain(inner)); return '';
    }).replace(/\*\*\s*\*\*/g, '').replace(/\s{2,}/g, ' ').trim();
  }
  if ((b.type === 'question' || b.type === 'point') && /\S.{8,}\*?\[REC DAY/i.test(b.text)) {
    const k = b.text.search(/\*?\[REC DAY/i);
    const tail = b.text.slice(k).trim(); b.text = b.text.slice(0, k).trim();
    b.notes.unshift(tail);
  }
  if (/DEMOTE IF LONG/i.test(b.text)) { b.demote = true; b.text = b.text.replace(/\**\[?DEMOTE IF LONG\]?\**/gi, '').trim(); }
  b.recDay = hasRecDay(b.text) || hasRecDay(b.say) || b.notes.some(hasRecDay) || b.sub.some(hasRecDay);
  return b;
}

function scriptFromBlock(b, ctx) {
  const lines = b.md.split('\n');
  const main = lines[0];
  const extraNotes = lines.slice(1).map(cleanMd).filter(Boolean);
  let lab = splitLabel(main);
  if (lab && !/^\**\s*["“]/.test(lab.rest)) lab = null;
  const body = lab ? lab.rest : main;
  const qi = quoteInfo(body);
  let text = body, notes = [...extraNotes];
  if (qi && (qi.ratio > 0.5 || quoteLed(qi))) {
    text = qi.quote;
    if (qi.after && words(qi.after) > 1) notes.push(qi.after);
    if (qi.before && words(qi.before) > 1) notes.unshift(qi.before);
  } else {
    text = plain(body).replace(/^["“]|["”]$/g, '');
  }
  const takes = parseTakes(main) || parseTakes(lab && lab.label) || ctx.takes || null;
  const label = lab ? lab.label.replace(/\s*\([^)]*\)/g, '').replace(/,?\s*word[- ]for[- ]word\b.*$/i, '').trim() : '';
  const beat = makeBeat('script', text, { label, takes, notes, must: /★/.test(main) });
  return beat;
}

function cardRefs(md) {
  const p = plain(md);
  const m = /teleprompter (?:card )?lines? ((?:\d+\s*(?:,|and|&|–|-|to)?\s*)+)/i.exec(p);
  if (!m) return null;
  const nums = [];
  const parts = m[1].split(/\s*(?:,|and|&)\s*/);
  for (const part of parts) {
    const r = /(\d+)\s*(?:–|-|to)\s*(\d+)/.exec(part);
    if (r) for (let k = +r[1]; k <= +r[2]; k++) nums.push(k); else if (/\d+/.test(part)) nums.push(+part.match(/\d+/)[0]);
  }
  return { nums, rest: p.replace(m[0], '').replace(/\(\s*\)/g, '').trim() };
}

function markCardUsed(text, cardLines) {
  const n = norm(text);
  for (const k in cardLines) {
    const cl = cardLines[k]; if (cl.used) continue;
    const head = norm(cl.text).split(' ').slice(0, 8).join(' ');
    if (head.length > 20 && n.includes(head)) cl.used = true;
  }
}

function parseChapterBody(ch, blocks, opt) {
  const beats = ch.beats;
  let ctx = { mode: null, pendingScript: null, takes: opt.takes || null, cardBeat: null, cardDepth: null, listParent: null };
  const last = () => beats[beats.length - 1];
  const addNote = (md) => { const l = last(); md = cleanMd(md); if (!md) return; if (l) { l.notes.push(md); l.recDay = l.recDay || hasRecDay(md); } else ch.notes.push(md); };

  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.t === 'table') {
      if (ctx.cardBeat) { ctx.cardBeat.rows = b.rows.map((r) => r.map(plain)); ctx.cardBeat = null; ctx.cardDepth = null; continue; }
      const card = makeBeat('card', '', { rows: b.rows.map((r) => r.map(plain)), label: 'Table' });
      beats.push(card); continue;
    }
    if (b.t === 'h3' || b.t === 'h4') {
      ctx = { ...ctx, mode: null, cardBeat: null, pendingScript: null };
      const p = plain(b.md);
      beats.push(makeBeat('sub', p.replace(/\s*\(([^)]*\d:\d\d[^)]*)\)/, ''), { label: '', subTarget: parseDuration(p) }));
      continue;
    }
    const md = b.md || ''; const p = plain(md); if (!p) continue;
    const firstLine = md.split('\n')[0];
    const isLi = b.t === 'li';

    // card list continuation
    if (ctx.cardBeat && isLi && (ctx.cardDepth == null || b.depth >= ctx.cardDepth)) {
      if (ctx.cardDepth == null) ctx.cardDepth = b.depth;
      const t = cleanMd(md);
      const sayM = /^\**SAY\b[^:]*:\**\s*(.+)$/i.exec(plain(t));
      if (sayM) ctx.cardBeat.say = sayM[1]; else ctx.cardBeat.sub.push(t);
      ctx.cardBeat.recDay = ctx.cardBeat.recDay || hasRecDay(t);
      continue;
    }
    if (ctx.cardBeat && !isLi) { ctx.cardBeat = null; ctx.cardDepth = null; }
    // notes list continuation ("Visuals:" followed by bullets)
    if (ctx.mode === 'notes' && isLi) { addNote(md); continue; }
    if (ctx.mode === 'notes' && !isLi) ctx.mode = null;

    const lab = splitLabel(firstLine);
    const labelText = lab ? lab.label : '';
    const boldCov = coverage(firstLine, 'b');
    const italCov = coverage(firstLine, 'i');

    // "The point: ..."
    if (/^the point$/i.test(labelText) && !ch.point) { ch.point = lab.rest; continue; }

    // producer notes
    if (/^(visuals?|rule source|note|notes|source|edit note|editor|facts checked.*)$/i.test(labelText) || /^\*?(visuals?|rule source)\*?:/i.test(firstLine)) {
      if (lab && words(lab.rest) < 2) ctx.mode = 'notes';
      else addNote(md);
      continue;
    }
    if (!isLi && /^(visuals?|rule source)\s*:?$/i.test(p)) { ctx.mode = 'notes'; continue; }
    if (italCov > 0.85 && !/^\[/.test(p)) { addNote(md); if (/:$/.test(p) && !isLi) ctx.mode = 'notes'; continue; }
    if (words(p) <= 10 && /word[- ]for[- ]word:?$/i.test(p)) { ctx.pendingScript = { takes: parseTakes(p) || ctx.takes }; continue; }

    // teleprompter references
    const refs = cardRefs(md);
    if (refs && refs.nums.length) {
      const cueBits = (p.match(/\[[^\]]+\]/g) || []).filter((x) => CUE_RE.test(x));
      if (cueBits.length) beats.push(makeBeat('cue', cueBits.map((x) => x.slice(1, -1)).join(' → ')));
      let rest = refs.rest.replace(/\[[^\]]+\]/g, '').replace(/→/g, '').replace(/^[\s.,;:]+|[\s.,;:]+$/g, '');
      // remove label-ish leftovers like "bias line" or "REIT explainer:"
      if (words(rest.replace(/^[^:]{0,40}:/, '')) < 4) rest = '';
      const added = [];
      for (const n of refs.nums) {
        const cl = opt.cardLines[n];
        if (cl) { cl.used = true; const s = { ...cl, id: uid(), notes: [...cl.notes], sub: [], chips: [] }; delete s.used; if (/★/.test(md)) s.must = true; beats.push(s); added.push(s); }
        else opt.ep.warnings.push('Teleprompter line ' + n + ' is referenced but missing.');
      }
      if (rest && added.length) { const ln = rest.replace(/^[^:]{0,40}:\s*/, ''); added[0].notes.unshift(ln); added[0].recDay = added[0].recDay || hasRecDay(ln); }
      else if (rest && !added.length) beats.push(makeBeat('point', md));
      continue;
    }

    // cues
    if (/^\[/.test(p) && CUE_RE.test(p)) { beats.push(makeBeat('cue', p.replace(/^\[|\]$/g, '').replace(/\]\s*→\s*\[/g, ' → '))); continue; }

    // sub-headings (bold paragraph, short, no quote)
    const qi = quoteInfo(firstLine);
    if (!isLi && boldCov > 0.85 && words(p) <= 16 && !(qi && qi.ratio > 0.4) && !/\?$/.test(p) && !/\bQ\s*:/.test(p)) {
      const t = p.replace(/:$/, '');
      if (/word[- ]for[- ]word/i.test(t)) { ctx.pendingScript = { takes: parseTakes(t) || ctx.takes }; continue; }
      if (GENERIC_SUB.test(t.replace(/\s*\(.*\)$/, ''))) { ctx.mode = /question/i.test(t) ? 'questions' : null; continue; }
      if (/\bCARD\b|^card\b|card$/i.test(t)) { /* falls through to card */ }
      else { ctx.mode = /question/i.test(t) ? 'questions' : null; beats.push(makeBeat('sub', t.replace(/\s*\(([^)]*\d:\d\d[^)]*)\)/, ''), { subTarget: parseDuration(t) })); continue; }
    }
    if (!isLi && words(p) <= 8 && /:$/.test(p) && GENERIC_SUB.test(p.replace(/:$/, ''))) { ctx.mode = /question/i.test(p) ? 'questions' : null; continue; }

    // SAY line
    const sayM = /^(?:★\s*)?SAY\b[^:]{0,30}:\s*(.+)$/i.exec(p);
    if (sayM) {
      const card = [...beats].reverse().slice(0, 4).find((x) => x.type === 'card' && !x.say);
      if (card) { card.say = sayM[1]; card.recDay = card.recDay || hasRecDay(sayM[1]); }
      else beats.push(makeBeat('say', sayM[1]));
      continue;
    }

    // CARD
    const cardHead = /^(?:★\s*)?((?:[\w'’&,-]+\s){0,5}CARD\b(?:,[^(:]{0,60})?)/.exec(p) || /^(?:★\s*)?(card\b[^:]{0,90}?)(?=\s*:)/i.exec(p) || /^\[((?:CHART|CARD|VISUAL|SCREEN|GRAPHIC|ON SCREEN)\b[^:\]]{0,60})/i.exec(p);
    if (cardHead || /(^|\s)card$/i.test(labelText) || /^card\b/i.test(labelText)) {
      let lb, rest;
      if (cardHead) { lb = cardHead[1].trim(); rest = p.slice(cardHead[0].length); }
      else { lb = labelText; rest = plain(lab.rest); }
      const notes = [];
      const pm = /^\s*(\([^]*?\))\s*:?\s*(.*)$/s.exec(rest);
      if (pm && cardHead) { notes.push(pm[1].slice(1, -1)); rest = pm[2]; }
      rest = rest.replace(/^\s*[:,.]\s*/, '').replace(/\*\*/g, '');
      if (/^\[/.test(p)) rest = rest.replace(/\]\s*$/, '');
      let say = '';
      const sm = /\bSAY\b[^:]{0,30}:\s*(.+)$/s.exec(rest);
      if (sm) { say = sm[1].trim(); rest = rest.slice(0, sm.index).trim(); }
      const card = makeBeat('card', rest, { label: lb.replace(/^★\s*/, ''), say, notes, must: /★/.test(md) });
      beats.push(card);
      if (/:\s*\**\s*$/.test(firstLine) || words(rest) < 12) { ctx.cardBeat = card; ctx.cardDepth = isLi ? b.depth : null; }
      continue;
    }

    // questions
    const qm = /(^|[\s.★*:])Q(?:\s*\(([^)]*)\))?(?:,\s*([^:]{1,30}))?\s*:\s*/.exec(p);
    if (qm || (ctx.mode === 'questions' && (isLi || /\?$/.test(p)))) {
      let lead = '', text = p, qlabel = '', optional = false;
      if (qm) {
        lead = p.slice(0, qm.index + qm[1].length).replace(/★/g, '').replace(/[\s*:]+$/, '').trim();
        text = p.slice(qm.index + qm[0].length);
        if (qm[2] && /optional/i.test(qm[2])) optional = true;
        if (qm[3]) qlabel = qm[3].trim();
        if (/^optional$/i.test(lead)) { optional = true; lead = ''; }
      }
      const must = /★/.test(md);
      if (!must && opt.docHasStars && !qm?.[2]) optional = optional || false;
      if (!must && opt.docHasStars) optional = true;
      const beat = makeBeat('question', text, { label: qlabel, must, optional, lead });
      beats.push(beat); ctx.listParent = beat;
      continue;
    }

    // scripts
    const qb = lab ? quoteInfo(lab.rest) : qi;
    const isQuoteHeavy = qb && ((qb.ratio > 0.55 && words(qb.quote) >= 5) || quoteLed(qb));
    const scriptyLabel = SCRIPTY_LABEL.test(labelText);
    const inWfwSection = opt.wfw && !isLi && italCov < 0.5 && !/^\[/.test(p) && words(p) >= 5;
    if ((isQuoteHeavy && (boldCov > 0.5 || scriptyLabel || (opt.wfw && !isLi) || ctx.pendingScript)) || (ctx.pendingScript && words(p) >= 5) || inWfwSection) {
      const s = scriptFromBlock(b, { takes: (ctx.pendingScript && ctx.pendingScript.takes) || (opt.wfw ? opt.takes : null) });
      if (/^optional|backup/i.test(labelText) || /^backup/i.test(p)) s.optional = true;
      if (/^backup/i.test(p) && !s.label) s.label = 'Backup';
      markCardUsed(s.text, opt.cardLines);
      s._para = !isLi;
      beats.push(s); ctx.pendingScript = null; ctx.listParent = s;
      continue;
    }

    if (qb && (qb.ratio > 0.55 || quoteLed(qb)) && words(qb.quote) >= 6 && /^["“]/.test(plain(lab ? lab.rest : firstLine)) && !/screen|card|chart|visual|caption|title|thumbnail|source/i.test(labelText) && !(isLi && b.depth > 0 && ctx.listParent)) {
      const s = scriptFromBlock(b, { takes: null });
      markCardUsed(s.text, opt.cardLines); s._para = !isLi; beats.push(s); ctx.listParent = s; continue;
    }

    // nested bullet -> attach to parent
    const l = last();
    if (isLi && b.depth > 0 && l && ctx.listParent && b.depth > (ctx.listParent._depth ?? 0)) {
      l.sub.push(cleanMd(md)); l.recDay = l.recDay || hasRecDay(md); continue;
    }

    // default: talking point
    markCardUsed(p, opt.cardLines);
    const optional = /^optional$/i.test(labelText) || /\(optional\)/i.test(labelText);
    let text = md;
    let label = '';
    if (lab && boldCov > 0 && words(labelText) <= 6 && !/^(beats|take)$/i.test(labelText)) { label = labelText; text = lab.rest; }
    else if (lab && /^(beats|optional)$/i.test(labelText)) text = lab.rest;
    const beat = makeBeat('point', text, { label: label.replace(/★/g, '').trim(), optional, must: /★/.test(md) });
    beat._depth = isLi ? b.depth : 0;
    if (beat.text.split('\n').length > 1) { const [a, ...rest] = beat.text.split('\n'); beat.text = a; beat.notes.push(...rest.map(cleanMd).filter(Boolean)); }
    beats.push(beat); ctx.listParent = beat;
  }
  if (opt.wfw) {
    for (let k = beats.length - 1; k > 0; k--) {
      const a = beats[k - 1], c = beats[k];
      if (a.type === 'script' && c.type === 'script' && !c.label && !a.notes.length && a._para && c._para) { a.text += '\n\n' + c.text; a.notes.push(...c.notes); beats.splice(k, 1); }
    }
  }
  for (const b of beats) { delete b._depth; delete b._para; finalizeBeat(b); if (opt.docHasStars === false) b.optional = b.optional && true; }
}

// ---------- markdown (generic) to blocks ----------
export function markdownToBlocks(text) {
  const out = []; const lines = text.replace(/\r/g, '').split('\n');
  let para = null; let table = null;
  const flush = () => { if (para) { out.push(para); para = null; } if (table) { out.push({ t: 'table', md: '', depth: 0, rows: table.filter((r) => !r.every((c) => /^:?-{2,}:?$/.test(c.trim()))) }); table = null; } };
  for (const raw of lines) {
    const line = raw.replace(/\\$/, '');
    if (!line.trim()) { flush(); continue; }
    let m;
    if ((m = /^(#{1,4})\s+(.*)$/.exec(line))) { flush(); out.push({ t: 'h' + m[1].length, md: m[2].trim(), depth: 0 }); continue; }
    if (/^\s*\|.*\|\s*$/.test(line)) { if (para) { out.push(para); para = null; } table = table || []; table.push(line.trim().slice(1, -1).split('|').map((c) => c.trim())); continue; }
    if ((m = /^(\s*)(?:[-*+•]|(\d+)[.)])\s+(.*)$/.exec(line))) { flush(); out.push({ t: 'li', md: m[3].trim(), depth: Math.floor(m[1].replace(/\t/g, '    ').length / 2), num: m[2] ? +m[2] : undefined }); continue; }
    if (/^\s*>\s?/.test(line) && out.length && out[out.length - 1].t === 'li' && !para) { out[out.length - 1].md += ' ' + line.replace(/^\s*>\s?/, '').trim(); continue; }
    if (/^\s{2,}\S/.test(line) && !para && out.length && out[out.length - 1].t === 'li') { out[out.length - 1].md += ' ' + line.trim(); continue; }
    if (para) para.md += ' ' + line.trim(); else para = { t: 'p', md: line.trim(), depth: 0 };
  }
  flush();
  return out;
}

// ---------- strict BoD Prompter format ----------
// See FORMAT.md. Detected by the marker "BOD-PROMPTER" anywhere in the text.
export function isBodFormat(text) { return /BOD-PROMPTER\s*v?1/i.test(text); }

const TYPE_MAP = { SCRIPT: 'script', SAY: 'say', Q: 'question', QUESTION: 'question', POINT: 'point', P: 'point', CARD: 'card', CUE: 'cue', SUB: 'sub', HEAD: 'sub' };

export function parseBodFormat(text, opts = {}) {
  const startIdx = text.search(/BOD-PROMPTER\s*v?1/i);
  const body = text.slice(startIdx).replace(/\r/g, '').split('\n').slice(1);
  const ep = { id: uid('ep'), format: 'bod-prompter-1', title: opts.fileName || 'Untitled episode', source: opts.fileName || '', importedAt: Date.now(), totalTarget: null, chapters: [], facts: [], sessions: [], warnings: [] };
  let ch = null, beat = null, inFacts = false;
  for (let raw of body) {
    raw = raw.replace(/\\$/, '').replace(/^\s*>\s?/, '');
    if (/^\s*(```|<!--|-->)/.test(raw) || /END BOD-PROMPTER/i.test(raw)) { if (/END BOD-PROMPTER/i.test(raw)) break; continue; }
    const line = raw.trimEnd(); if (!line.trim()) continue;
    let m;
    if ((m = /^#\s+(.*)$/.exec(line))) { ep.title = plain(m[1]); continue; }
    if ((m = /^(?:target|length|total)\s*:\s*(.*)$/i.exec(line)) && !ch) { ep.totalTarget = parseDuration(m[1]); continue; }
    if ((m = /^##\s+(.*)$/.exec(line))) {
      const t = m[1].trim();
      if (/^FACTS\b/i.test(t)) { inFacts = true; ch = null; beat = null; continue; }
      inFacts = false;
      const [title, ...meta] = t.split('|').map((x) => x.trim());
      const metaStr = meta.join(' ');
      ch = { id: uid('ch'), title: plain(title), fullTitle: plain(title), target: parseDuration(metaStr), start: null, point: '', notes: [], enabled: !/\boff\b/i.test(metaStr), beats: [] };
      const sm = /start\s*(\d+:\d\d)/i.exec(metaStr); if (sm) ch.start = parseDuration(sm[1]);
      ep.chapters.push(ch); beat = null; continue;
    }
    if (inFacts) { const fm = /^(\s*)[-*]\s+(.*)$/.exec(line); ep.facts.push({ md: fm ? fm[2] : line.trim(), depth: fm ? Math.floor(fm[1].length / 2) : 0, head: /^\*\*.*\*\*$/.test(line.trim()) }); continue; }
    if ((m = /^\s+[-*]\s+(.*)$/.exec(line)) && beat) { beat.sub.push(m[1].trim()); beat.recDay = beat.recDay || hasRecDay(m[1]); continue; }
    if ((m = /^\s+\|(.*)\|\s*$/.exec(line)) && beat) { const cells = m[1].split('|').map((c) => c.trim()); if (!cells.every((c) => /^:?-{2,}:?$/.test(c))) (beat.rows = beat.rows || []).push(cells); continue; }
    if ((m = /^(POINT|P|SCRIPT|SAY|Q|QUESTION|CARD|CUE|SUB|HEAD|NOTE|POINTLINE|OFF)\b([^:]*):\s?(.*)$/i.exec(line.trim()))) {
      const kw = m[1].toUpperCase(); const mods = m[2] || ''; const rest = m[3] || '';
      if (kw === 'NOTE') { if (beat) { beat.notes.push(rest); beat.recDay = beat.recDay || hasRecDay(rest); } else if (ch) { if (!ch.point) ch.point = rest; else ch.notes.push(rest); } continue; }
      if (!ch) { ch = { id: uid('ch'), title: 'Episode', fullTitle: 'Episode', target: null, start: null, point: '', notes: [], enabled: true, beats: [] }; ep.chapters.push(ch); }
      if (/^the point$/i.test(kw)) continue;
      const type = TYPE_MAP[kw] || 'point';
      const label = (/\[([^\]]*)\]/.exec(mods) || [])[1] || '';
      const takes = +((/x\s*(\d+)/i.exec(mods) || [])[1]) || null;
      if (type === 'say') { const card = beat && beat.type === 'card' && !beat.say ? beat : null; if (card) { card.say = rest; card.recDay = card.recDay || hasRecDay(rest); continue; } }
      beat = { id: uid(), type, text: rest.trim(), label, must: /\*/.test(mods), optional: /\?/.test(mods), takes, notes: [], sub: [], chips: [], say: '', rows: null, recDay: false, recDone: /✓|done/i.test(mods), demote: /demote/i.test(mods), enabled: !/\boff\b/i.test(mods), lead: '' };
      beat.recDay = hasRecDay(beat.text);
      ch.beats.push(beat); continue;
    }
    if ((m = /^POINT OF CHAPTER:\s*(.*)$/i.exec(line)) && ch) { ch.point = m[1]; continue; }
    // plain line: continuation of previous beat text
    if (beat) beat.text += ' ' + line.trim(); else if (ch) ch.point = (ch.point ? ch.point + ' ' : '') + line.trim();
  }
  if (!ep.totalTarget) ep.totalTarget = ep.chapters.reduce((a, c) => a + (c.target || 0), 0) || null;
  return ep;
}

export function exportBodFormat(ep, { includeDisabled = false } = {}) {
  const L = [];
  L.push('<!-- BOD-PROMPTER v1 -->');
  L.push('# ' + ep.title);
  if (ep.totalTarget) L.push('target: ' + fmtDur(ep.totalTarget));
  for (const ch of ep.chapters) {
    if (!ch.enabled && !includeDisabled) continue;
    L.push('');
    const meta = [ch.target ? fmtDur(ch.target) : '', ch.start != null ? 'start ' + fmtDur(ch.start) : '', ch.enabled ? '' : 'off'].filter(Boolean);
    L.push('## ' + ch.title + (meta.length ? ' | ' + meta.join(' | ') : ''));
    if (ch.point) L.push('NOTE: ' + ch.point);
    for (const n of ch.notes) L.push('NOTE: ' + n);
    for (const b of ch.beats) {
      if (!b.enabled && !includeDisabled) continue;
      const kw = { script: 'SCRIPT', say: 'SAY', question: 'Q', point: 'POINT', card: 'CARD', cue: 'CUE', sub: 'SUB' }[b.type] || 'POINT';
      let mods = '';
      if (b.must) mods += '*';
      if (b.optional) mods += '?';
      if (b.takes && b.takes > 1) mods += ' x' + b.takes;
      if (b.label) mods += ' [' + b.label + ']';
      if (b.recDay && b.recDone) mods += ' done';
      if (b.demote) mods += ' demote';
      if (!b.enabled) mods += ' off';
      const lead = b.lead ? b.lead + ' ' : '';
      L.push(kw + mods + ': ' + lead + (b.text || '').replace(/\n/g, ' '));
      for (const s of b.sub || []) L.push('  - ' + s.replace(/\n/g, ' '));
      for (const r of b.rows || []) L.push('  | ' + r.join(' | ') + ' |');
      if (b.say) L.push('SAY: ' + b.say);
      for (const c of b.chips || []) L.push('NOTE: [' + c + ']');
      for (const n of b.notes || []) L.push('NOTE: ' + n.replace(/\n/g, ' '));
    }
  }
  if (ep.facts && ep.facts.length) {
    L.push('', '## FACTS');
    for (const f of ep.facts) L.push('  '.repeat(f.depth || 0) + '- ' + f.md);
  }
  L.push('', '<!-- END BOD-PROMPTER -->');
  return L.join('\n') + '\n';
}

// Flatten an episode to the ordered list of playable beats.
export function playlist(ep) {
  const list = [];
  ep.chapters.forEach((ch, ci) => {
    if (!ch.enabled) return;
    list.push({ kind: 'chapter', ci, ch });
    ch.beats.forEach((b, bi) => { if (b.enabled) list.push({ kind: 'beat', ci, bi, ch, b }); });
  });
  return list;
}
