import { batch, computed, signal } from '@preact/signals';
import { plan, type Plan } from './nlp/plan';
import { isArabic, normalize, tokenize } from './nlp/normalize';
import { ProviderError } from './lib/net';
import { clientSafe } from './lib/license';
import * as prefs from './lib/prefs';
import { look, likeness, type Look } from './lib/perceptual';
import { openverse } from './providers/openverse';
import { commons } from './providers/commons';
import { icons } from './providers/icons';
import { peeps } from './providers/peeps';
import { local, localFiles, searchLocal } from './providers/local';
import { freesound, pixabay } from './providers/backend';
import { semantic } from './semantic';
import type { Asset, Chip, Filters, Kind, Provider, Tab } from './types';

const isClient = () => prefs.clientMode.value;
export const PROVIDERS: Provider[] = [peeps, icons, local, openverse(isClient), commons(isClient), pixabay, freesound];
export const providerName = (id: string) => PROVIDERS.find(p => p.id === id)?.name ?? id;
export const KINDS: Kind[] = ['video', 'image', 'icon', 'illustration', 'sfx', 'music', 'motion'];
export const NO_FILTERS: Filters = { provider: '', orientation: '', size: '', duration: '', color: '', style: '', license: '', ext: '', sort: 'relevance' };

export const query = signal(''), tab = signal<Tab>('all'), filters = signal<Filters>(NO_FILTERS), chips = signal<Chip[]>([]), currentPlan = signal<Plan | null>(null);
export const undoStack = signal<Chip[][]>([]);
export const grouping = signal(false), rejected = signal<Set<string>>(new Set());
export const reference = signal<{ name: string; url: string; look: Look } | null>(null);

export interface Fail { provider: string; kind: ProviderError['kind']; retryAt?: number }
interface Pull { provider: Provider; q: string; chip: number; page: number; more: boolean; items: Asset[] }
export interface Group { kind: Kind; pulls: Pull[]; items: Asset[]; pending: number; fails: Fail[]; notes: { from: string; to: string }[]; total?: number; started: boolean }
const empty = (kind: Kind): Group => ({ kind, pulls: [], items: [], pending: 0, fails: [], notes: [], started: false });
export const groups = signal<Record<Kind, Group>>(Object.fromEntries(KINDS.map(k => [k, empty(k)])) as Record<Kind, Group>);
export const outbound = signal<string[]>([]);

/* ---- learning: a light, in-memory boost that belongs to one project ---- */
export const scope = signal('none'); const taste = new Map<string, Map<string, number>>();
export function teach(a: Asset, by: 1 | -1) { if (!prefs.learn.value) return; const m = taste.get(scope.value) ?? new Map(); taste.set(scope.value, m); for (const w of new Set([...tokenize(a.title), ...a.tags.flatMap(tokenize)].filter(w => w.length > 3).slice(0, 12))) m.set(w, Math.max(-3, Math.min(3, (m.get(w) ?? 0) + by))); }
export function forgetTaste() { taste.clear(); rejected.value = new Set(); }
const tasteOf = (a: Asset) => { const m = prefs.learn.value ? taste.get(scope.value) : undefined; if (!m) return 0; const ws = tokenize(a.title); return ws.length ? ws.reduce((n, w) => n + (m.get(w) ?? 0), 0) / (ws.length * 3) : 0; };

/* ---- ranking ---- */
const canonical = (u: string) => u.replace(/^https?:\/\/(www\.)?/, '').replace(/[?#].*$/, '').replace(/\/$/, '').toLowerCase();
function merge(g: Group): Asset[] {
  const score = new Map<string, number>(), seen = new Map<string, Asset>(), pages = new Map<string, string>();
  for (const p of g.pulls) p.items.forEach((a, i) => {
    const key = a.page && a.provider !== 'peeps' ? canonical(a.page) : a.id, id = pages.get(key) ?? a.id; pages.set(key, id);
    if (!seen.has(id)) seen.set(id, a);
    // Round-robin between ideas and sources: rank inside its own list matters, not which source answered first.
    score.set(id, (score.get(id) ?? 0) + (a.weight ?? 1) / (8 + (p.page - 1) * 20 + i) + (p.chip === 0 ? .012 : 0) + tasteOf(a) * .02);
  });
  return [...seen].sort((x, y) => score.get(y[0])! - score.get(x[0])!).map(([, a]) => a);
}
const update = (k: Kind, f: (g: Group) => Group) => { groups.value = { ...groups.value, [k]: f(groups.value[k]) }; };

/* ---- what each kind asks for ---- */
export function askFor(kind: Kind): string[] {
  if (prefs.mode.value === 'quick' || !currentPlan.value) return query.value.trim() ? [query.value.trim()] : [];
  const on = chips.value.filter(c => c.active && !c.negated && c.query.trim()).slice(0, 3);
  const pick = (c: Chip) => kind === 'icon' ? (c.icons?.[0] ?? c.query) : kind === 'illustration' ? c.query : kind === 'sfx' ? (c.sfx?.[0] ?? c.query) : kind === 'music' ? (c.music?.[0] ?? c.query) : kind === 'motion' ? (c.motion?.[0] ?? c.query) : c.query;
  const list = on.map(pick); if (kind === 'icon') on.forEach(c => c.icons?.slice(1).forEach(i => list.push(i)));
  return [...new Set(list)].slice(0, kind === 'icon' ? 9 : 3);
}
/** Local people illustrations are tagged with plain words, so they are matched by the idea, not by the outbound phrase. */
const peepWords = () => chips.value.filter(c => c.active && !c.negated).map(c => [c.concept?.replace(/_/g, ' '), c.query].filter(Boolean).join(' '));

/** Full-text sources want every word. If a phrase finds nothing, drop the last word, up to twice, and say so. */
async function pull(p: Provider, kind: Kind, q: string, page: number, signal: AbortSignal) {
  let words = q.split(/\s+/);
  for (let i = 0; ; i++) {
    const text = words.join(' '), r = await p.search({ text, kind, page, filters: filters.value, signal });
    if (r.items.length || page > 1 || p.local || p.scarce || i >= 2 || words.length < 2) return { ...r, used: text };
    words = words.slice(0, -1);
  }
}
let ctl = new AbortController();
const eligible = (kind: Kind) => PROVIDERS.filter(p => p.kinds.includes(kind) && p.ready() && (!prefs.localOnly.value || p.local) && (!filters.value.provider || filters.value.provider === p.id)
  && (filters.value.sort !== 'newest' || p.can.newest || p.local));
const supportsFilter = (p: Provider) => !(filters.value.orientation && p.id === 'tabler');

async function load(kind: Kind, asks: string[], light: boolean, sig: AbortSignal) {
  const ps = eligible(kind).filter(supportsFilter), jobs: { p: Provider; q: string; chip: number }[] = [];
  ps.filter(p => p.local).forEach(p => (p.id === 'peeps' && prefs.mode.value === 'smart' ? peepWords() : asks).forEach((q, chip) => jobs.push({ p, q, chip })));
  (light ? asks.slice(0, 1) : asks).forEach((q, chip) => ps.filter(p => !p.local && !(light && kind === 'illustration') && !(p.scarce && (chip > 0 || light))).forEach(p => jobs.push({ p, q, chip })));
  update(kind, () => ({ ...empty(kind), started: true, pending: jobs.length }));
  if (!jobs.length) return;
  await Promise.all(jobs.map(async j => {
    try {
      const r = await pull(j.p, kind, j.q, 1, sig); if (sig.aborted) return;
      update(kind, g => {
        const items = r.items.map(a => ({ ...a, matchedBy: r.used })), n = { ...g, pulls: [...g.pulls, { provider: j.p, q: r.used, chip: j.chip, page: 1, more: r.more, items }], pending: g.pending - 1 };
        n.total = n.pulls.length === 1 ? r.total : undefined;
        if (r.used !== j.q && items.length) n.notes = [...g.notes, { from: j.q, to: r.used }];
        // Keep what the person is already looking at in place once they have scrolled.
        if (scrollY > 240 && g.items.length) { const have = new Set(g.items.map(a => a.id)); n.items = [...g.items, ...merge(n).filter(a => !have.has(a.id))]; } else n.items = merge(n);
        return n;
      });
    } catch (e) {
      if (sig.aborted) return;
      const err = e instanceof ProviderError ? e : new ProviderError('failed', String(e));
      update(kind, g => ({ ...g, pending: g.pending - 1, fails: g.fails.some(f => f.provider === j.p.id) ? g.fails : [...g.fails, { provider: j.p.id, kind: err.kind, retryAt: err.retryAt }] }));
    }
  }));
}
export async function fetchResults() {
  ctl.abort(); ctl = new AbortController(); const sig = ctl.signal, tb = tab.value;
  const kinds: Kind[] = tb === 'all' ? ['icon', 'illustration', 'video', 'image', 'sfx'] : tb === 'local' ? [] : [tb];
  batch(() => { groups.value = Object.fromEntries(KINDS.map(k => [k, { ...empty(k), started: !kinds.includes(k) ? false : true, pending: kinds.includes(k) ? 1 : 0 }])) as Record<Kind, Group>; });
  const out = new Set<string>(), online = PROVIDERS.some(p => !p.local && p.ready()) && !prefs.localOnly.value;
  if (online) kinds.filter(k => eligible(k).some(p => !p.local) && !(tb === 'all' && k === 'illustration')).forEach(k => askFor(k).slice(0, tb === 'all' ? 1 : 3).forEach(q => out.add(q)));
  outbound.value = tb === 'all' && prefs.mode.value === 'smart' ? [...new Set([...['video', 'image'].flatMap(k => askFor(k as Kind)), ...askFor('sfx').slice(0, 1)])].filter(() => online) : [...out];
  await Promise.all(kinds.map(k => load(k, askFor(k), tb === 'all' && k !== 'image' && k !== 'video', sig)));
}
export async function loadMore(kind: Kind) {
  const g = groups.value[kind], last = new Map<string, Pull>(); g.pulls.forEach(p => { const k = p.provider.id + '|' + p.q; if ((last.get(k)?.page ?? 0) < p.page) last.set(k, p); });
  const all = [...last.values()].filter(p => p.more), plenty = all.filter(p => !p.provider.scarce), next = plenty.length ? plenty : all; if (!next.length || g.pending) return; const sig = ctl.signal;
  update(kind, x => ({ ...x, pending: next.length, fails: [] }));
  await Promise.all(next.map(async p => {
    try { const r = await pull(p.provider, kind, p.q, p.page + 1, sig); if (sig.aborted) return; update(kind, x => { const have = new Set(x.items.map(a => a.id)), items = r.items.map(a => ({ ...a, matchedBy: p.q })), n = { ...x, pending: x.pending - 1, pulls: [...x.pulls, { ...p, page: p.page + 1, more: r.more, items }] }; n.items = [...x.items, ...merge(n).filter(a => !have.has(a.id))]; return n; }); }
    catch (e) { if (sig.aborted) return; const er = e as ProviderError; update(kind, x => ({ ...x, pending: x.pending - 1, fails: [...x.fails, { provider: p.provider.id, kind: er.kind ?? 'failed', retryAt: er.retryAt }] })); }
  }));
}
export const hasMore = (k: Kind) => { const g = groups.value[k], last = new Map<string, Pull>(); g.pulls.forEach(p => last.set(p.provider.id + '|' + p.q, p)); return [...last.values()].some(p => p.more); };

/* ---- running a search ---- */
let planned = '';
export async function runSearch(text: string, keepChips = false) {
  query.value = text;
  if (prefs.keepRecent.value && text.trim() && text.length < 160) prefs.recent.value = [text.trim(), ...prefs.recent.value.filter(r => r !== text.trim())].slice(0, 8);
  if (prefs.mode.value === 'smart' && text.trim()) {
    const key = [text, prefs.lang.value, prefs.visualStyle.value].join('\u0000');
    if (!keepChips || planned !== key) {
      const o = { lang: prefs.lang.value, style: prefs.visualStyle.value, personal: prefs.personal.value };
      const first = plan(text, o); batch(() => { currentPlan.value = first; chips.value = first.chips; undoStack.value = []; }); planned = key;
      if (semantic.value.state === 'ready') semanticPass(text, o, key);
    }
  } else { currentPlan.value = null; chips.value = []; planned = ''; }
  await fetchResults();
}
/** The dictionary answers at once; the model refines the ideas when it is done, unless the person already edited them. */
async function semanticPass(text: string, o: Parameters<typeof plan>[1], key: string) {
  const { rankConcepts } = await import('./semantic'), ranked = await rankConcepts(text).catch(() => null);
  if (!ranked || planned !== key || undoStack.value.length) return;
  const p = plan(text, { ...o, semantic: ranked }), sig = (c: Chip[]) => c.filter(x => x.active).map(x => x.query).join('|'), changed = sig(p.chips) !== sig(chips.value);
  batch(() => { currentPlan.value = p; chips.value = p.chips; }); if (changed) fetchResults();
}
export function setChips(next: Chip[]) { undoStack.value = [...undoStack.value.slice(-19), chips.value]; chips.value = next; fetchResults(); }
export function undoChips() { const s = undoStack.value; if (!s.length) return; chips.value = s[s.length - 1]; undoStack.value = s.slice(0, -1); fetchResults(); }
export const isArabicQuick = computed(() => prefs.mode.value === 'quick' && isArabic(query.value));

const WEAK = new Set(['file', 'image', 'photo', 'picture', 'video', 'the', 'and', 'with', 'from', 'untitled', 'jpg', 'png']);
export function similarTo(a: Asset) {
  const words = [...new Set([...tokenize(a.title), ...a.tags.flatMap(tokenize)])].filter(w => w.length > 2 && !WEAK.has(w) && !/\d/.test(w)).slice(0, a.kind === 'icon' ? 1 : 3), q = a.kind === 'icon' ? (a.tags[1] ?? words[0] ?? a.title) : words.join(' ') || a.title;
  const base = currentPlan.value ?? { chips: [], hits: [], places: [], modifiers: [], numbers: [], unknown: [], excluded: [], uncertain: false, ms: 0 };
  prefs.mode.value = 'smart'; currentPlan.value = base; if (tab.value === 'local') { return searchLocal(q); }
  tab.value = a.kind; setChips([{ key: 'similar:' + a.id, label: a.title.slice(0, 40), query: q, lens: 'similar', why: a.title, active: true }, ...chips.value.map(c => ({ ...c, active: false }))]);
}

/* ---- what is shown ---- */
export const looksReady = signal<Map<string, Look | null>>(new Map());
let looking = 0;
export async function ensureLooks(items: Asset[]) {
  const run = ++looking; const todo = items.filter(a => !looksReady.peek().has(a.id)); let n = 0;
  await Promise.all(todo.map(async a => { const l = await look(a); looksReady.peek().set(a.id, l); if (++n % 8 === 0 || n === todo.length) if (run === looking || n === todo.length) looksReady.value = new Map(looksReady.peek()); }));
}
const orient = (a: Asset) => !a.width || !a.height ? '' : a.width / a.height > 1.1 ? 'wide' : a.width / a.height < .9 ? 'tall' : 'square';
const len = (a: Asset) => a.duration === undefined ? '' : a.duration < 10 ? 'short' : a.duration <= 60 ? 'medium' : 'long';
export function visible(items: Asset[]): Asset[] {
  const f = filters.value, L = looksReady.value, ref = reference.value;
  let out = items.filter(a => !rejected.value.has(a.id) && (!prefs.clientMode.value || clientSafe(a)) && (!f.orientation || a.kind === 'icon' || orient(a) === f.orientation) && (!f.duration || len(a) === f.duration)
    && (!f.size || (a.width ?? 0) >= 1900 || a.format === 'svg') && (!f.color || a.kind === 'icon' || L.get(a.id)?.main === f.color) && (!f.ext || a.format === f.ext || (f.ext === 'jpg' && a.format === 'jpeg')) && (!f.license || ({ cc0: ['cc0', 'pdm', 'mit'], by: ['cc0', 'pdm', 'mit', 'by'], sa: ['by-sa'], nc: ['by-nc', 'by-nc-sa', 'by-nc-nd'] }[f.license]).includes(a.license)));
  if (ref) out = out.map(a => [a, L.get(a.id) ? likeness(ref.look, L.get(a.id)!) : -1] as const).sort((x, y) => y[1] - x[1]).map(([a]) => a);
  return out;
}
export const localResults = computed(() => { localFiles.value; return searchLocal(prefs.mode.value === 'smart' && currentPlan.value && chips.value.some(c => c.active) ? [query.value, ...chips.value.filter(c => c.active).map(c => c.query)].join(' ') : query.value); });
export { normalize };
