// Turns files (docx, pdf, md, txt) into blocks, then into an Episode.
import { parseBlocks, markdownToBlocks, isBodFormat, parseBodFormat } from './parser.js';

// ---------- HTML (from mammoth) to blocks ----------
export function htmlToBlocks(html, DOMParserImpl) {
  const DP = DOMParserImpl || globalThis.DOMParser;
  const doc = new DP().parseFromString('<html><body>' + html + '</body></html>', 'text/html');
  const out = [];
  const inline = (node) => {
    let s = '';
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { s += n.textContent; continue; }
      if (n.nodeType !== 1) continue;
      const t = n.tagName.toLowerCase();
      if (t === 'ul' || t === 'ol' || t === 'table') continue;
      if (t === 'br') { s += '\n'; continue; }
      const inner = inline(n);
      if (t === 'strong' || t === 'b') s += wrap(inner, '**');
      else if (t === 'em' || t === 'i') s += wrap(inner, '*');
      else s += inner;
    }
    return s;
  };
  const wrap = (s, m) => {
    if (!s.trim()) return s;
    const lead = s.match(/^\s*/)[0], trail = s.match(/\s*$/)[0];
    return lead + m + s.trim() + m + trail;
  };
  const tidy = (s) => s.replace(/ /g, ' ').replace(/\*\*\*\*/g, '').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').trim();
  const walk = (el, depth) => {
    for (const c of el.children) {
      const t = c.tagName.toLowerCase();
      if (/^h[1-6]$/.test(t)) out.push({ t: 'h' + Math.min(4, +t[1]), md: tidy(inline(c)).replace(/\*\*/g, ''), depth: 0 });
      else if (t === 'p') { const md = tidy(inline(c)); if (md) out.push({ t: 'p', md, depth: 0 }); }
      else if (t === 'ul' || t === 'ol') {
        let n = 0;
        for (const li of c.children) {
          if (li.tagName.toLowerCase() !== 'li') continue;
          n++;
          const md = tidy(inline(li));
          if (md) out.push({ t: 'li', md, depth, num: t === 'ol' ? n : undefined });
          for (const sub of li.children) {
            const st = sub.tagName.toLowerCase();
            if (st === 'ul' || st === 'ol') walk({ children: [sub] }, depth + 1);
            else if (st === 'table') walk({ children: [sub] }, depth);
            else if (st === 'p' && li.children.length > 1) { /* paragraphs inside li already inlined */ }
          }
        }
      } else if (t === 'table') {
        const rows = [];
        for (const tr of c.querySelectorAll('tr')) rows.push([...tr.children].map((td) => tidy(inline(td)).replace(/\n/g, ' ')));
        if (rows.length) out.push({ t: 'table', md: '', depth, rows });
      } else if (t === 'div' || t === 'section' || t === 'blockquote') walk(c, depth);
    }
  };
  walk(doc.body, 0);
  return out;
}

// ---------- PDF to blocks (best effort) ----------
export async function pdfToBlocks(pdfDoc) {
  const lines = [];
  for (let p = 1; p <= pdfDoc.numPages; p++) {
    const page = await pdfDoc.getPage(p);
    try { await page.getOperatorList(); } catch (e) { /* fonts may not resolve, fine */ }
    const tc = await page.getTextContent();
    const fontInfo = (name) => {
      let real = '';
      try { const f = page.commonObjs.get(name); real = (f && (f.name || f.loadedName)) || ''; } catch (e) { real = ''; }
      const fam = (tc.styles[name] && tc.styles[name].fontFamily) || '';
      const s = real + ' ' + fam;
      return { bold: /bold|black|heavy|semibold|demi/i.test(s), italic: /italic|oblique/i.test(s) };
    };
    const items = tc.items.filter((it) => it.str !== undefined).map((it) => ({
      str: it.str, x: it.transform[4], y: it.transform[5], size: Math.hypot(it.transform[2], it.transform[3]) || Math.abs(it.transform[0]), w: it.width, eol: it.hasEOL, ...fontInfo(it.fontName)
    }));
    // group into lines by y
    items.sort((a, b) => (b.y - a.y) || (a.x - b.x));
    let cur = null;
    for (const it of items) {
      if (!it.str.trim() && !cur) continue;
      if (!cur || Math.abs(cur.y - it.y) > Math.max(2, it.size * 0.4)) {
        if (cur) lines.push(cur);
        cur = { page: p, y: it.y, x: it.x, size: 0, parts: [] };
      }
      cur.parts.push(it);
      if (it.str.trim()) cur.size = Math.max(cur.size, it.size);
      cur.x = Math.min(cur.x, it.x);
    }
    if (cur) lines.push(cur);
  }
  // line text with bold markup
  for (const l of lines) {
    l.parts.sort((a, b) => a.x - b.x);
    let md = '', bold = false, ital = false, prevEnd = null, chars = 0, boldChars = 0;
    for (const it of l.parts) {
      let s = it.str.replace(/[​­]/g, '');
      if (prevEnd != null && it.x - prevEnd > it.size * 0.15 && !/\s$/.test(md) && !/^\s/.test(s)) s = ' ' + s;
      if (s.trim()) {
        if (it.bold !== bold) { md = md.replace(/\s*$/, (m) => (bold ? '**' : '') + m); if (it.bold) { md += md && !/\s$/.test(md) ? ' **' : '**'; s = s.replace(/^\s+/, ''); } bold = it.bold; }
        chars += s.trim().length; if (it.bold) boldChars += s.trim().length;
      }
      md += s; prevEnd = it.x + (it.w || 0);
    }
    if (bold) md = md.replace(/\s*$/, '**');
    l.md = md.replace(/\*\*\s*\*\*/g, ' ').replace(/\s+/g, ' ').trim();
    l.text = l.md.replace(/\*\*/g, '');
    l.boldRatio = chars ? boldChars / chars : 0;
  }
  const useful = lines.filter((l) => l.text && !/^\d+$/.test(l.text) && !/^page \d+/i.test(l.text));
  if (!useful.length) return [];
  // body size = most common size
  const freq = {};
  for (const l of useful) { const k = Math.round(l.size * 2) / 2; freq[k] = (freq[k] || 0) + l.text.length; }
  const body = +Object.entries(freq).sort((a, b) => b[1] - a[1])[0][0];
  const baseX = Math.min(...useful.map((l) => l.x));
  const out = []; let block = null; let prev = null;
  const flush = () => { if (block) { block.md = block.md.replace(/\*\*\s*\*\*/g, ' ').replace(/\s+/g, ' ').trim(); out.push(block); block = null; } };
  const BULLET = /^(?:[-–•◦▪●]|\d+\.)\s*/;
  for (const l of useful) {
    const ratio = l.size / body;
    const gap = prev && prev.page === l.page ? prev.y - l.y : 999;
    if (ratio >= 1.18) {
      flush();
      const t = ratio >= 1.45 ? 'h1' : ratio >= 1.25 ? 'h2' : 'h3';
      if (prev && prev._head === t && gap < l.size * 1.6 && out.length && out[out.length - 1].t === t) { out[out.length - 1].md += ' ' + l.text; prev = l; l._head = t; continue; }
      out.push({ t, md: l.text, depth: 0 }); l._head = t; prev = l; continue;
    }
    const bm = BULLET.exec(l.text);
    if (bm && l.text.length > bm[0].length) {
      flush();
      const depth = Math.max(0, Math.round((l.x - baseX) / 22) - 1);
      const num = /^(\d+)\./.exec(l.text);
      block = { t: 'li', md: l.md.replace(/^(\*\*)?\s*(?:[-–•◦▪●]|\d+\.)\s*/, '$1'), depth, num: num ? +num[1] : undefined, _x: l.x };
      prev = l; continue;
    }
    const newPara = !block || gap > l.size * 1.75 || (block.t === 'li' && l.x < block._x - 2) || (l.boldRatio > 0.9 && /:$/.test(l.text)) || (prev && /[.:!?"”)]$/.test(prev.text) && l.boldRatio > 0.9 && prev.boldRatio < 0.9);
    if (newPara) { flush(); block = { t: 'p', md: l.md, depth: 0, _x: l.x }; }
    else block.md += ' ' + l.md;
    prev = l;
  }
  flush();
  // chapter-like paragraphs promoted to h2 when the PDF has no detectable h2
  if (!out.some((b) => b.t === 'h2')) {
    for (const b of out) if (b.t === 'p' && /^(Ch\d+\s*·|Cold open|Banky'?s Take|What this means|Action \+|Run of show|Teleprompter|Sources|How to use)/i.test(b.md.replace(/\*\*/g, '')) && b.md.length < 120) { b.t = 'h2'; b.md = b.md.replace(/\*\*/g, ''); }
  }
  return out;
}

// ---------- dispatcher ----------
export async function fileToEpisode(file, libs = {}) {
  const name = file.name || 'beat-sheet';
  const ext = (name.split('.').pop() || '').toLowerCase();
  let ep;
  if (ext === 'docx') {
    const mammoth = libs.mammoth || globalThis.mammoth;
    if (!mammoth) throw new Error('Word reader not loaded');
    const buf = await file.arrayBuffer();
    const res = await mammoth.convertToHtml({ arrayBuffer: buf });
    const raw = await mammoth.extractRawText({ arrayBuffer: buf });
    if (isBodFormat(raw.value)) ep = parseBodFormat(raw.value, { fileName: name });
    else ep = parseBlocks(htmlToBlocks(res.value, libs.DOMParser), { fileName: name });
  } else if (ext === 'pdf') {
    const pdfjs = libs.pdfjs || globalThis.pdfjsLib;
    if (!pdfjs) throw new Error('PDF reader not loaded');
    const buf = await file.arrayBuffer();
    const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise;
    const blocks = await pdfToBlocks(doc);
    const allText = blocks.map((b) => b.md).join('\n');
    if (isBodFormat(allText)) ep = parseBodFormat(allText.replace(/\*\*/g, ''), { fileName: name });
    else ep = parseBlocks(blocks, { fileName: name });
    ep.warnings.push('Read from PDF: layout is guessed, so check the outline. Word (.docx) files import more accurately.');
  } else {
    const text = await file.text();
    if (isBodFormat(text)) ep = parseBodFormat(text, { fileName: name });
    else ep = parseBlocks(markdownToBlocks(text), { fileName: name });
  }
  ep.source = name;
  return ep;
}
