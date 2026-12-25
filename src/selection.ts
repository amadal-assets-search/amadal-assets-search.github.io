import { signal } from '@preact/signals';
import type { Asset } from './types';

/** What the editor has picked. It outlives a new search, so shots can be gathered across several. */
export const picked = signal<Asset[]>([]);
export const comparing = signal(false);
export const isPicked = (id: string) => picked.value.some(a => a.id === id);
/** Every asset drawn so far, so a range on screen can be turned back into assets. */
const drawn = new Map<string, Asset>();
export const remember = (a: Asset) => { drawn.set(a.id, a); };
let anchor: { id: string; list: string } | null = null;

export function pick(a: Asset, list = '') { anchor = { id: a.id, list }; picked.value = isPicked(a.id) ? picked.value.filter(x => x.id !== a.id) : [...picked.value, a]; if (picked.value.length < 2) comparing.value = false; }
export function clearPicked() { picked.value = []; comparing.value = false; anchor = null; }
/** The ids from one end to the other, whichever was chosen first. Falls back to the last one alone when the first is no longer listed. */
export function span(ids: string[], from: string, to: string): string[] { const a = ids.indexOf(from), b = ids.indexOf(to); return b < 0 ? [] : a < 0 ? [to] : ids.slice(Math.min(a, b), Math.max(a, b) + 1); }
/** Shift picks everything between the last pick and this one, in the order they are shown. */
export function pickTo(a: Asset, list: string) {
  if (!anchor || anchor.list !== list) return pick(a, list);
  const ids = [...document.querySelectorAll<HTMLElement>(`.tile[data-list="${CSS.escape(list)}"]`)].map(x => x.dataset.id!), have = new Set(picked.value.map(x => x.id));
  picked.value = [...picked.value, ...span(ids, anchor.id, a.id).filter(id => !have.has(id)).flatMap(id => drawn.get(id) ?? [])];
}
