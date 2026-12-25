import { effect, signal } from '@preact/signals';
import type { Asset, Lang } from '../types';

/** All browser storage for this site lives under this prefix, so a reset never touches anything else on the origin. */
export const NS = 'amadal-search:v1:';
export function stored<T>(key: string, fallback: T) {
  let v = fallback; try { const raw = localStorage.getItem(NS + key); if (raw !== null) v = JSON.parse(raw); } catch { /* storage blocked or malformed: use the default */ }
  const s = signal<T>(v); let first = true;
  effect(() => { const x = s.value; if (first) { first = false; return; } if (resetting) return; try { localStorage.setItem(NS + key, JSON.stringify(x)); } catch { /* storage full or blocked */ } });
  return s;
}
let resetting = false;
const guess = (navigator.languages ?? [navigator.language]).map(l => l.slice(0, 2)).find(l => ['ar', 'fr', 'en'].includes(l)) as Lang | undefined;
export const lang = stored<Lang>('lang', guess ?? 'en');
export const theme = stored<'dark' | 'light'>('theme', 'light');
export const mode = stored<'auto' | 'quick' | 'smart'>('mode', 'auto');
export const clientMode = stored('client', false);
export const localOnly = stored('localOnly', false);
export const dataSaver = stored('dataSaver', !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);
export const keepRecent = stored('keepRecent', false);
export const recent = stored<string[]>('recent', []);
export const learn = stored('learn', true);
export const view = stored<'film' | 'masonry' | 'grid' | 'compact'>('view', 'film');
/** Where to look, which is a separate choice from how the words are read. */
export const where = stored<'all' | 'web' | 'stock' | 'local'>('where', 'all');
export const fontSample = stored('fontSample', '');
export const panel = stored('panel', 440);
export const thumbSize = stored('thumb', 260);
export const visualStyle = stored('style', '');
export const personal = stored<Record<string, string>>('personal', {});
/** Words explained inside a project stay with that project. Older ones, saved before projects had their own, keep working everywhere. */
export const personalBy = stored<Record<string, Record<string, string>>>('personalBy', {});
export const wordsFor = (project: string) => ({ ...personal.value, ...personalBy.value[project] });
export function learnWord(project: string, word: string, keyword: string) { if (project === 'none') personal.value = { ...personal.value, [word]: keyword }; else personalBy.value = { ...personalBy.value, [project]: { ...personalBy.value[project], [word]: keyword } }; }
export const semanticOn = stored('semantic', false);
const isAsset = (a: unknown): a is Asset => { const x = a as Asset; return !!x && typeof x.id === 'string' && typeof x.title === 'string' && typeof x.kind === 'string' && Array.isArray(x.tags); };
export const favorites = stored<Asset[]>('favorites', []);
if (!Array.isArray(favorites.peek())) favorites.value = []; else if (!favorites.peek().every(isAsset)) favorites.value = favorites.peek().filter(isAsset);
export const isFav = (id: string) => favorites.value.some(f => f.id === id);
/** Local files are named in a collection but never stored: the browser cannot reopen them without permission. */
export const slim = (a: Asset): Asset => { const { file: _f, path: _p, about: _a, loose: _l, ...rest } = a; return rest; };
export function toggleFav(a: Asset) { const on = isFav(a.id); favorites.value = on ? favorites.value.filter(f => f.id !== a.id) : [slim(a), ...favorites.value]; return !on; }

export async function resetSite() {
  resetting = true;
  try { Object.keys(localStorage).filter(k => k.startsWith(NS)).forEach(k => localStorage.removeItem(k)); } catch { /* nothing stored */ }
  const { closeDb, DB_NAME } = await import('./net'); await closeDb();
  await new Promise<void>(ok => { const r = indexedDB.deleteDatabase(DB_NAME); r.onsuccess = r.onerror = r.onblocked = () => ok(); });
  try { await caches.delete('amadal-search-models'); } catch { /* no model cache */ }
  location.hash = ''; location.reload();
}
