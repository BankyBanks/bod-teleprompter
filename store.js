// Offline storage: IndexedDB for episodes, localStorage for settings.
const DB = 'bod-prompter', STORE = 'episodes';
let dbp = null;
function db() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    } catch (e) { rej(e); }
  });
  return dbp;
}
const LS_KEY = 'bod-prompter-episodes';
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(STORE, mode); const s = t.objectStore(STORE);
    const out = fn(s);
    t.oncomplete = () => res(out && 'result' in out ? out.result : undefined);
    t.onerror = () => rej(t.error);
  });
}
function lsAll() { try { return JSON.parse(localStorage.getItem(LS_KEY) || '[]'); } catch (e) { return []; } }
function lsSave(list) { try { localStorage.setItem(LS_KEY, JSON.stringify(list)); } catch (e) { /* full or blocked */ } }

export async function listEpisodes() {
  try { return (await tx('readonly', (s) => s.getAll())) || []; } catch (e) { return lsAll(); }
}
export async function saveEpisode(ep) {
  ep.updatedAt = Date.now();
  const clean = JSON.parse(JSON.stringify(ep));
  try { await tx('readwrite', (s) => s.put(clean)); } catch (e) { const l = lsAll().filter((x) => x.id !== ep.id); l.push(clean); lsSave(l); }
}
export async function deleteEpisode(id) {
  try { await tx('readwrite', (s) => s.delete(id)); } catch (e) { lsSave(lsAll().filter((x) => x.id !== id)); }
}

const SET_KEY = 'bod-prompter-settings';
export const DEFAULT_SETTINGS = { fontSize: 38, mirror: false, autoSkipOptional: true, countdown: true, showNext: true, showNotes: true, tapToAdvance: true, keepAwake: true };
export function loadSettings() {
  try { return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SET_KEY) || '{}') }; } catch (e) { return { ...DEFAULT_SETTINGS }; }
}
export function saveSettings(s) { try { localStorage.setItem(SET_KEY, JSON.stringify(s)); } catch (e) { /* ignore */ } }
