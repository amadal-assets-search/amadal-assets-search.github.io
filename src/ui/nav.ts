import { signal } from '@preact/signals';
import * as eng from '../engine';
import { mode } from '../lib/prefs';
import { isArabic, tokenize } from '../nlp/normalize';
import type { Asset, Tab } from '../types';
export type Screen = 'home' | 'search' | 'favorites' | 'library' | 'board' | 'settings' | 'auth';
export const screen = signal<Screen>('home'), selected = signal<Asset | null>(null), focusId = signal(''), helpOpen = signal(false), authParams = signal(new URLSearchParams());
/** The moment a frame match was found at, so the preview opens there. */
export const startAt = signal<{ id: string; t: number } | null>(null);
/** True when the address points at a private text this tab no longer holds, for example after a reload. */
export const textGone = signal(false);
/** The place for a script is shown on the board, even when a project is open. */
export const intaking = signal(false);

/* ---- opening and closing the panel without losing the place ---- */
const tileOf = (id: string) => document.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
/** The page gets narrower or wider and its rows re-flow, so the tile is held at the same height on screen. */
function hold(id: string, run: () => void, done?: () => void) {
  const y = tileOf(id)?.getBoundingClientRect().top; run(); let n = 0;
  const fix = () => { const e = tileOf(id); if (y !== undefined && e) { const d = e.getBoundingClientRect().top - y; if (Math.abs(d) > 1) scrollBy(0, d); } if (++n < 5) requestAnimationFrame(fix); else done?.(); };
  requestAnimationFrame(fix);
}
let back: HTMLElement | null = null, opened: { id: string; before: number; after: number } | null = null;
export function open(a: Asset) {
  if (selected.value) { selected.value = a; return; }
  back = document.activeElement as HTMLElement; const before = scrollY; hold(a.id, () => { selected.value = a; }, () => { opened = { id: a.id, before, after: scrollY }; });
}
export function closePreview() {
  const id = selected.value?.id ?? '', o = opened, exact = o && o.id === id && Math.abs(scrollY - o.after) < 4 ? o.before : undefined; opened = null;
  hold(id, () => { selected.value = null; }, () => { if (exact !== undefined) scrollTo(0, exact); });
  // If the person has already moved on, for example to the search box, their focus is left alone.
  requestAnimationFrame(() => { if (document.activeElement && document.activeElement !== document.body && !document.activeElement.closest('.drawer')) return; const el = tileOf(id)?.querySelector<HTMLElement>('.open') ?? back; el?.focus({ preventScroll: true }); });
}

/* ---- addresses ---- */
const TABS: Tab[] = ['all', 'video', 'image', 'icon', 'illustration', 'sfx', 'music', 'motion', 'font', 'local'];
/** Short keywords may appear in the address. Sentences, scripts and anything in Arabic stay in this tab's memory. */
export const isShareable = (q: string) => !isArabic(q) && q.length <= 60 && tokenize(q).length <= 5 && !/[.!?;\n]/.test(q.trim());
const texts = new Map<string, string>();
function idFor(q: string) { for (const [k, v] of texts) if (v === q) return k; const id = crypto.randomUUID().slice(0, 8); texts.set(id, q); return id; }
function address(q: string, tab: Tab) { const u = new URLSearchParams(); if (q) isShareable(q) ? u.set('q', q) : u.set('s', idFor(q)); u.set('tab', tab); if (mode.value !== 'auto') u.set('mode', mode.value); return '#/search?' + u; }
/** A link that carries only the short keywords already shown on screen. */
export const shareLink = (words: string) => `${location.origin}${location.pathname}#/search?${new URLSearchParams({ q: words, tab: eng.tab.value })}`;

let last = '';
export function go(s: Screen, p?: { q?: string; tab?: Tab }) {
  if (s === 'search') { location.hash = address(p?.q ?? eng.query.value, p?.tab ?? eng.tab.value); if (last === location.hash) route(true); }
  else location.hash = s === 'home' ? '#/' : '#/' + s;
}
const scrolls = new Map<string, number>();
export function route(force = false) {
  scrolls.set(last, scrollY); if (last === location.hash && !force) return; const from = last; last = location.hash;
  const [path, qs = ''] = location.hash.replace(/^#\/?/, '').split('?'), p = new URLSearchParams(qs), s = (['search', 'favorites', 'library', 'board', 'settings', 'auth'].includes(path) ? path : 'home') as Screen;
  if (s === 'auth') { authParams.value = p; screen.value = s; return; }
  if (s === 'search') {
    const id = p.get('s'), q = id ? texts.get(id) ?? '' : p.get('q') ?? '', tb = TABS.includes(p.get('tab') as Tab) ? p.get('tab') as Tab : 'all', m = p.get('mode'), before = eng.mode.value; if (m === 'quick' || m === 'smart') mode.value = m;
    textGone.value = !!id && !texts.has(id);
    // An older link may hold a whole sentence. It still opens, then leaves the address bar and the history entry.
    if (!id && q && !isShareable(q)) { history.replaceState(null, '', address(q, tb)); last = location.hash; }
    const same = eng.mode.value === before && q === eng.query.value && tb === eng.tab.value && !force && Object.values(eng.groups.value).some(g => g.started);
    eng.tab.value = tb; if (!same) eng.runSearch(q, true); else eng.query.value = q;
  }
  const y = scrolls.get(last) ?? 0; screen.value = s; if (from !== last) requestAnimationFrame(() => scrollTo(0, s === 'search' && from.startsWith('#/search') ? 0 : y));
}
