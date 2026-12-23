import { signal } from '@preact/signals';
import * as eng from '../engine';
import { mode } from '../lib/prefs';
import type { Asset, Tab } from '../types';
export type Screen = 'home' | 'search' | 'favorites' | 'board' | 'settings' | 'auth';
export const screen = signal<Screen>('home'), selected = signal<Asset | null>(null), focusId = signal(''), helpOpen = signal(false), authParams = signal(new URLSearchParams());
let back: HTMLElement | null = null;
export function open(a: Asset) { if (!selected.value) back = document.activeElement as HTMLElement; selected.value = a; }
export function closePreview() { const id = selected.value?.id; selected.value = null; requestAnimationFrame(() => { const el = document.querySelector<HTMLElement>(`[data-id="${CSS.escape(id ?? '')}"] .open`) ?? back; el?.focus({ preventScroll: true }); }); }
const TABS: Tab[] = ['all', 'video', 'image', 'icon', 'illustration', 'sfx', 'music', 'motion', 'local'];
let last = '';
export function go(s: Screen, p?: { q?: string; tab?: Tab }) {
  if (s === 'search') { const u = new URLSearchParams(); const q = p?.q ?? eng.query.value; if (q) u.set('q', q); u.set('tab', p?.tab ?? eng.tab.value); u.set('mode', mode.value); location.hash = '#/search?' + u; if (last === location.hash) route(true); }
  else location.hash = s === 'home' ? '#/' : '#/' + s;
}
const scrolls = new Map<string, number>();
export function route(force = false) {
  scrolls.set(last, scrollY); if (last === location.hash && !force) return; const from = last; last = location.hash;
  const [path, qs = ''] = location.hash.replace(/^#\/?/, '').split('?'), p = new URLSearchParams(qs), s = (['search', 'favorites', 'board', 'settings', 'auth'].includes(path) ? path : 'home') as Screen;
  if (s === 'auth') { authParams.value = p; screen.value = s; return; }
  if (s === 'search') {
    const q = p.get('q') ?? '', tb = TABS.includes(p.get('tab') as Tab) ? p.get('tab') as Tab : 'all', m = p.get('mode'); if (m === 'quick' || m === 'smart') mode.value = m;
    const same = q === eng.query.value && tb === eng.tab.value && !force && Object.values(eng.groups.value).some(g => g.started);
    eng.tab.value = tb; if (!same) eng.runSearch(q, true); else eng.query.value = q;
  }
  const y = scrolls.get(last) ?? 0; screen.value = s; if (from !== last) requestAnimationFrame(() => scrollTo(0, s === 'search' && from.startsWith('#/search') ? 0 : y));
}
