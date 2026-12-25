import { signal } from '@preact/signals';
import { PROVIDERS, providerName } from './engine';
import * as prefs from './lib/prefs';
import { ProviderError } from './lib/net';
import { propose } from './nlp/segment';
import { score } from './rank';
import { searchLocal } from './providers/local';
import type { Asset, Direction, Filters, Kind, Scene } from './types';

/** Finding material for one scene without touching the search page or the other scenes. */
export interface Finding { state: 'busy' | 'done' | 'none' | 'failed'; note?: string }
export const finding = signal<Record<string, Finding>>({});
const pools = new Map<string, Asset[]>(), key = (s: Scene, d: Direction) => `${s.id}|${s.text}|${d}|${s.shot ?? ''}|${prefs.clientMode.value}|${prefs.localOnly.value}`;
const ORDER: Record<Direction, Kind[]> = { literal: ['video', 'image'], documentary: ['image', 'video'], emotional: ['video', 'image'], cinematic: ['video', 'image'], graphic: ['icon', 'illustration', 'video'] };
const none: Filters = { provider: '', orientation: '', size: '', duration: '', color: '', style: '', license: '', ext: '', sort: 'relevance' };

export const wordsOf = (s: Scene, d: Direction, i = 0, n = 1) => [...new Set([s.shot?.trim(), ...propose(s.text, i, n, d).queries].filter((x): x is string => !!x))].slice(0, 3);
/** The person's own files first, then the sources that allow several requests. Openverse gives a visitor about ten searches a day, so it is left for the search page. */
async function gather(s: Scene, d: Direction, signal: AbortSignal): Promise<Asset[]> {
  const had = pools.get(key(s, d)); if (had) return had;
  const asks = wordsOf(s, d), mine = asks.flatMap(q => searchLocal(q).filter(a => ['video', 'image'].includes(a.kind)).slice(0, 4)), best = new Map<string, { a: Asset; v: number }>(); let error: unknown;
  mine.forEach((a, i) => { if (!best.has(a.id)) best.set(a.id, { a, v: 9 - i * .01 }); });
  for (const [ki, kind] of ORDER[d].entries()) for (const [qi, text] of asks.slice(0, ki ? 1 : 2).entries()) {
    const ps = PROVIDERS.filter(p => p.id !== 'local' && p.id !== 'openverse' && p.id !== 'archive' && p.kinds.includes(kind) && p.ready() && (!prefs.localOnly.value || p.local));
    for (const r of await Promise.allSettled(ps.map(async p => ({ p, r: await p.search({ text, kind, page: 1, filters: { ...none, license: prefs.clientMode.value ? 'client' : '' }, signal }) })))) {
      if (signal.aborted) throw new DOMException('', 'AbortError'); if (r.status === 'rejected') { error = r.reason; continue; }
      r.value.r.items.slice(0, 20).forEach((a, at) => { const v = r.value.p.bundled ? { strong: (a.weight ?? 1) >= 1, score: a.weight ?? 1 } : score({ query: text, placed: true }, a, at); if (v.strong && !best.has(a.id)) best.set(a.id, { a: { ...a, matchedBy: text }, v: v.score + (ki ? 0 : .5) - qi * .15 }); });
    }
  }
  const out = [...best.values()].sort((x, y) => y.v - x.v).map(x => x.a); if (!out.length && error) throw error; pools.set(key(s, d), out); return out;
}
const say = (id: string, f: Finding) => { finding.value = { ...finding.value, [id]: f }; };
/** Up to `n` fresh candidates: nothing already in the scene, nothing the person turned down, and nothing another scene uses. */
export async function candidates(s: Scene, d: Direction, taken: Set<string>, n: number, signal: AbortSignal): Promise<Asset[]> {
  say(s.id, { state: 'busy' });
  try { const no = new Set([...(s.rejected ?? []), ...s.items.map(i => i.asset.id), ...taken]), out = (await gather(s, d, signal)).filter(a => !no.has(a.id)).slice(0, n); say(s.id, { state: out.length ? 'done' : 'none' }); return out; }
  catch (e) { if (signal.aborted) { say(s.id, { state: 'done' }); return []; } say(s.id, { state: 'failed', note: e instanceof ProviderError ? e.kind : 'failed' }); return []; }
}
export { providerName };
