// Small UI helpers shared by screens.
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// mini-markdown to safe HTML
export function rich(md, { paragraphs = false, quotes = false } = {}) {
  let h = esc(md || '');
  h = h.replace(/\[(REC DAY[^\]]*)\]/gi, '<mark class="rec">$1</mark>').replace(/\bREC DAY\b(?![^<]*<\/mark>)/g, '<mark class="rec">REC DAY</mark>');
  h = h.replace(/\*\*([^*]+?)\*\*/g, '<strong>$1</strong>').replace(/\*\*/g, '');
  h = h.replace(/(^|[^*\w])\*([^*\n]+?)\*(?!\w)/g, '$1<em>$2</em>').replace(/(^|\s)\*(\s|$)/g, '$1$2');
  if (quotes) h = h.replace(/(&quot;|“)([^]*?)(&quot;|”)/g, '<span class="q">$1$2$3</span>');
  if (paragraphs) h = h.split(/\n{2,}/).map((p) => '<p>' + p.replace(/\n/g, '<br>') + '</p>').join('');
  else h = h.replace(/\n/g, '<br>');
  return h;
}

export const plainText = (md) => String(md || '').replace(/\*\*/g, '').replace(/\*/g, '').trim();

let toastTimer = null;
export function toast(msg, ms = 2200) {
  const el = document.getElementById('toast');
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

const P = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const icon = {
  back: P('<path d="M15 18l-6-6 6-6"/>'),
  prev: P('<path d="M15 18l-6-6 6-6"/>'),
  next: P('<path d="M9 18l6-6-6-6"/>'),
  upload: P('<path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M5 20h14"/>'),
  play: P('<path d="M7 4l13 8-13 8z" fill="currentColor"/>'),
  pause: P('<rect x="6" y="4" width="4" height="16" fill="currentColor"/><rect x="14" y="4" width="4" height="16" fill="currentColor"/>'),
  rec: P('<circle cx="12" cy="12" r="7" fill="currentColor"/>'),
  trash: P('<path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13"/><path d="M9 7V4h6v3"/>'),
  edit: P('<path d="M4 20h4L19 9l-4-4L4 16z"/>'),
  list: P('<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/>'),
  info: P('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'),
  sliders: P('<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>'),
  x: P('<path d="M6 6l12 12M18 6L6 18"/>'),
  flag: P('<path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/>'),
  download: P('<path d="M12 4v12"/><path d="M7 11l5 5 5-5"/><path d="M5 20h14"/>'),
  share: P('<path d="M12 3v13"/><path d="M7 8l5-5 5 5"/><path d="M5 13v7h14v-7"/>'),
  facts: P('<path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h7M9 8h3"/>'),
  check: P('<path d="M5 12l5 5 9-10"/>'),
  copy: P('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>'),
  paste: P('<rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4V2h6v2"/><path d="M9 11h6M9 15h4"/>'),
  guest: P('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>'),
  tour: P('<circle cx="12" cy="12" r="9"/><path d="M10 8.5l6 3.5-6 3.5z" fill="currentColor"/>'),
  sound: P('<path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/>'),
  mute: P('<path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M17 9l5 6M22 9l-5 6"/>'),
};

export const brandMark = `<img class="brand-mark" src="icons/logo-96.png" alt="" width="38" height="38">`;

export function modal(html, onMount) {
  const root = document.getElementById('modal-root');
  root.innerHTML = `<div class="modal-backdrop"><div class="modal" role="dialog" aria-modal="true">${html}</div></div>`;
  const back = root.firstElementChild;
  const close = () => { root.innerHTML = ''; document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  back.addEventListener('click', (e) => { if (e.target === back) close(); });
  if (onMount) onMount(back.firstElementChild, close);
  return close;
}

export function confirmBox(msg, okLabel = 'OK', danger = false) {
  return new Promise((res) => {
    modal(`<h2>${esc(msg)}</h2><div class="modal-actions"><button class="btn" data-no>Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" data-yes>${esc(okLabel)}</button></div>`, (m, close) => {
      m.querySelector('[data-no]').onclick = () => { close(); res(false); };
      m.querySelector('[data-yes]').onclick = () => { close(); res(true); };
      m.querySelector('[data-yes]').focus();
    });
  });
}

export async function shareOrDownload(filename, text, mime = 'text/plain') {
  const blob = new Blob([text], { type: mime });
  try {
    const file = new File([blob], filename, { type: mime });
    if (navigator.canShare && navigator.canShare({ files: [file] }) && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) {
      await navigator.share({ files: [file], title: filename });
      return 'shared';
    }
  } catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  return 'downloaded';
}

export function loadScript(src) {
  return new Promise((res, rej) => {
    if (document.querySelector(`script[src="${src}"]`)) return res();
    const s = document.createElement('script'); s.src = src; s.onload = () => res(); s.onerror = () => rej(new Error('Could not load ' + src));
    document.head.appendChild(s);
  });
}

export function fileSafe(s) { return String(s || 'episode').replace(/[^\w£$ .-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'episode'; }
