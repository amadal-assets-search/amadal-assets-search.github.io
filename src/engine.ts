import { batch, computed, signal } from '@preact/signals';
import { byId, CONCEPTS, findConcepts, plan, splitScript, type Plan } from './nlp/plan';
import { isArabic, normalize, tokenize } from './nlp/normalize';
import { DAY_WORDS } from './nlp/lexicon';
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
import { coverage, score as rate, STRONG, type Wanted } from './rank';
import type { Asset, Chip, Filters, Kind, Provider, Tab } from './types';

const isClient = () => prefs.clientMode.value;
export const PROVIDERS: Provider[] = [peeps, icons, local, openverse(isClient), commons(isClient), pixabay, freesound];
export const providerName = (id: string) => PROVIDERS.find(p => p.id === id)?.name ?? id;
export const KINDS: Kind[] = ['video', 'image', 'icon', 'illustration', 'sfx', 'music', 'motion'];
export const NO_FILTERS: Filters = { provider: '', orientation: '', size: '', duration: '', color: '', style: '', license: '', ext: '', sort: 'relevance' };

export const query = signal(''), tab = signal<Tab>('all'), filters = signal<Filters>(NO_FILTERS), chips = signal<Chip[]>([]), currentPlan = signal<Plan | null>(null);

/* ---- Quick or Smart ---- */
/** Words the English stock vocabulary already uses. A short request made only of these is a keyword search as it stands. */
const PLAIN = new Set(CONCEPTS.flatMap(c => [c.label.en, ...c.literal, ...c.sfx, ...c.music, ...c.motion, ...c.icons.map(i => i.replace(/-/g, ' '))]).flatMap(tokenize));
export function readAs(text: string): 'quick' | 'smart' {
  const w = tokenize(text); if (!w.length) return 'quick';
  if (isArabic(text) || w.length > 4 || w.some(x => DAY_WORDS.has(x))) return 'smart';
  const hits = findConcepts(text); if (hits.some(h => h.negated)) return 'smart';
  const known = (x: string) => PLAIN.has(x) || PLAIN.has(x.replace(/s$/, '')) || PLAIN.has(x + 's');
  return hits.length && !w.every(known) ? 'smart' : 'quick';
}
/** What the current text is really treated as. A long sentence is never sent to a source word for word, whatever the setting. */
export const mode = computed<'quick' | 'smart'>(() => tokenize(query.value).length > 8 ? 'smart' : prefs.mode.value === 'auto' ? readAs(query.value) : prefs.mode.value);
export const scenesIn = (text: string) => splitScript(text).length;

export const undoStack = signal<Chip[][]>([]);
export const grouping = signal(false), rejected = signal<Set<string>>(new Set());
export const reference = signal<{ name: string; url: string; look: Look } | null>(null);

export interface Fail { provider: string; kind: ProviderError['kind']; retryAt?: number }
interface Pull { provider: Provider; q: string; asked: string; chip: number; page: number; more: boolean; items: Asset[] }
export interface Group { kind: Kind; pulls: Pull[]; items: Asset[]; pending: number; fails: Fail[]; notes: { from: string; to: string; place?: string }[]; loose: number; total?: number; started: boolean }
const empty = (kind: Kind): Group => ({ kind, pulls: [], items: [], pending: 0, fails: [], notes: [], loose: 0, started: false });
export const groups = signal<Record<Kind, Group>>(Object.fromEntries(KINDS.map(k => [k, empty(k)])) as Record<Kind, Group>);
export const outbound = signal<string[]>([]);

/* ---- learning: a light, in-memory boost that belongs to one project ---- */
export const scope = signal('none'); const taste = new Map<string, Map<string, number>>();
export function teach(a: Asset, by: 1 | -1) { if (!prefs.learn.value) return; const m = taste.get(scope.value) ?? new Map(); taste.set(scope.value, m); for (const w of new Set([...tokenize(a.title), ...a.tags.flatMap(tokenize)].filter(w => w.length > 3).slice(0, 12))) m.set(w, Math.max(-3, Math.min(3, (m.get(w) ?? 0) + by))); }
export function forgetTaste() { taste.clear(); rejected.value = new Set(); }
const tasteOf = (a: Asset) => { const m = prefs.learn.value ? taste.get(scope.value) : undefined; if (!m) return 0; const ws = tokenize(a.title); return ws.length ? ws.reduce((n, w) => n + (m.get(w) ?? 0), 0) / (ws.length * 3) : 0; };

/* ---- ranking ---- */
const canonical = (u: string) => u.replace(/^https?:\/\/(www\.)?/, '').replace(/[?#].*$/, '').replace(/\/$/, '').toLowerCase();
/** What a candidate is measured against: the idea it was asked for, other names for the same idea, and what to keep away from. */
function wantedFor(p: Pull): Wanted {
  const c = mode.value === 'smart' ? chips.value.find(x => x.active && (x.query === p.asked || [x.sfx, x.music, x.motion, x.photo, x.drawing].some(l => l?.includes(p.asked)))) : undefined, idea = c?.concept ? byId.get(c.concept) : undefined;
  return { query: p.asked, also: [...(c?.place ? [c.query.replace(c.place, '').trim()] : []), ...(idea?.literal ?? []), ...(idea?.photo ?? [])], avoid: chips.value.filter(x => x.negated && !x.excluded).flatMap(x => x.concept ? byId.get(x.concept)?.literal ?? [] : [x.query]), allow: [query.value, ...chips.value.filter(x => x.active).map(x => `${x.label} ${x.query}`)].join(' ') };
}
export function merge(g: Pick<Group, 'kind' | 'pulls'>): Asset[] {
  const best = new Map<string, { asset: Asset; score: number; strong: boolean }>(), pages = new Map<string, string>(), own = g.kind === 'icon';
  for (const p of g.pulls) {
    const wanted = wantedFor(p);
    p.items.forEach((a, i) => {
      const key = a.page && a.provider !== 'peeps' ? canonical(a.page) : a.id, id = pages.get(key) ?? a.id; pages.set(key, id);
      const at = (p.page - 1) * 20 + i, had = best.get(id);
      // The bundled icon and people catalogues, and the person's own files, already rank themselves by name and tags.
      const r = own || a.provider === 'peeps' || a.file ? { asset: a, strong: true, score: (a.weight ?? 1) * 8 / (8 + at) + (p.chip === 0 ? .1 : 0) + tasteOf(a) * .1 } : rate(wanted, a, at, tasteOf(a));
      if (!own) r.score += p.chip === 0 ? .08 : p.chip === 1 ? .04 : 0;
      if (!had) best.set(id, r); else { had.strong ||= r.strong; had.score = Math.max(had.score, r.score) + .03; } // found twice: a small vote of confidence
    });
  }
  return [...best.values()].sort((x, y) => +y.strong - +x.strong || y.score - x.score).map(r => r.strong ? (r.asset.loose ? { ...r.asset, loose: false } : r.asset) : { ...r.asset, loose: true });
}
const update = (k: Kind, f: (g: Group) => Group) => { groups.value = { ...groups.value, [k]: f(groups.value[k]) }; };

/* ---- what each kind asks for ---- */
const wordsFor = (kind: Kind, c: Chip): string => (kind === 'icon' ? c.icons?.[0] : kind === 'sfx' ? c.sfx?.[0] : kind === 'music' ? c.music?.[0] : kind === 'motion' ? c.motion?.[0] : c.lens !== 'literal' ? undefined : kind === 'image' ? withPlace(c, c.photo?.[0]) : kind === 'illustration' ? c.drawing?.[0] : undefined) ?? c.query;
const withPlace = (c: Chip, q?: string) => q && c.place && !q.includes(c.place) ? `${q} ${c.place}` : q;
const live = () => chips.value.filter(c => c.active && !c.negated && c.query.trim());
export function askFor(kind: Kind): string[] {
  const typed = query.value.trim(), smart = mode.value === 'smart' && currentPlan.value, on = live().slice(0, 3), list = [...(smart || !typed || on.some(c => c.key.startsWith('similar:')) ? [] : [typed]), ...on.map(c => wordsFor(kind, c))];
  if (kind === 'icon') on.forEach(c => c.icons?.slice(1).forEach(i => list.push(i)));
  return [...new Set(list)].slice(0, kind === 'icon' ? 9 : 3);
}
/** The next best wording for the same idea. Never a phrase with a word chopped off: "blank notebook" must not become "blank". */
function otherWording(kind: Kind, asked: string): { q: string; place?: string }[] {
  const c = mode.value === 'smart' ? live().find(x => wordsFor(kind, x) === asked) : undefined;
  if (c) { const list = (kind === 'sfx' ? c.sfx?.slice(1) : kind === 'music' ? c.music?.slice(1) : kind === 'motion' ? c.motion?.slice(1) : kind === 'image' && c.photo ? [...(c.place ? [c.photo[0]] : []), ...c.photo.slice(1)] : c.alts) ?? []; return [...new Set(list)].filter(q => q && q !== asked).map(q => ({ q, place: c.place && !q.includes(c.place) ? c.place : undefined })); }
  const w = asked.split(/\s+/); return w.length > 2 ? [{ q: w.slice(1).join(' ') }] : []; // typed words: only drop a leading qualifier, and keep at least two
}
/** Local people illustrations are tagged with plain words, so they are matched by the idea, not by the outbound phrase. */
const peepWords = () => chips.value.filter(c => c.active && !c.negated).map(c => [c.concept?.replace(/_/g, ' '), c.query].filter(Boolean).join(' '));

/** Fewer clear matches than this and one other wording is tried. */
const ENOUGH = 4;
let ctl = new AbortController();
const eligible = (kind: Kind) => PROVIDERS.filter(p => p.kinds.includes(kind) && p.ready() && (!prefs.localOnly.value || p.local) && (!filters.value.provider || filters.value.provider === p.id)
  && (filters.value.sort !== 'newest' || p.can.newest || p.local));
const supportsFilter = (p: Provider) => !(filters.value.orientation && p.id === 'tabler');

async function load(kind: Kind, asks: string[], light: boolean, sig: AbortSignal) {
  const ps = eligible(kind).filter(supportsFilter), jobs: { p: Provider; q: string; chip: number }[] = [];
  ps.filter(p => p.local).forEach(p => (p.id === 'peeps' && live().length ? peepWords() : asks).forEach((q, chip) => jobs.push({ p, q, chip })));
  (light ? asks.slice(0, 1) : asks).forEach((q, chip) => ps.filter(p => !p.local && !(light && kind === 'illustration') && !(p.scarce && (chip > 0 || light))).forEach(p => jobs.push({ p, q, chip })));
  update(kind, () => ({ ...empty(kind), started: true, pending: jobs.length }));
  if (!jobs.length) return;
  let spare = light ? 1 : 2; // other wordings this kind may still try, so one search stays a handful of requests
  const add = (g: Group, pull: Pull, total?: number) => {
    const n = { ...g, pulls: [...g.pulls, pull] }; n.total = n.pulls.length === 1 ? total : undefined; const all = merge(n);
    // Keep what the person is already looking at in place once they have scrolled.
    if (scrollY > 240 && g.items.length) { const have = new Set(g.items.map(a => a.id)); n.items = [...g.items, ...all.filter(a => !have.has(a.id))]; } else n.items = all;
    n.loose = n.items.filter(a => a.loose).length; return n;
  };
  await Promise.all(jobs.map(async j => {
    try {
      let q = j.q; const tried = new Set([q]);
      for (;;) {
        const r = await j.p.search({ text: q, kind, page: 1, filters: filters.value, signal: sig }); if (sig.aborted) return;
        const items = r.items.map(a => ({ ...a, matchedBy: q })), used = q;
        if (items.length) update(kind, g => add(g, { provider: j.p, q: used, asked: used, chip: j.chip, page: 1, more: r.more, items }, r.total));
        // Judge this idea on its own results, so a full first idea does not hide an empty second one.
        const clear = items.filter(a => coverage(used, a) >= STRONG).length, next = j.p.local || (j.p.scarce && (items.length > 0 || j.p.id === 'openverse')) || kind === 'icon' || clear >= ENOUGH || spare < 1 ? undefined : otherWording(kind, j.q).find(o => !tried.has(o.q)); if (!next) break;
        spare--; tried.add(next.q); q = next.q; update(kind, g => ({ ...g, notes: [...g.notes, { from: j.q, to: next.q, place: next.place }] }));
        if (!outbound.value.includes(q)) outbound.value = [...outbound.value, q];
      }
      update(kind, g => ({ ...g, pending: g.pending - 1 }));
    } catch (e) {
      if (sig.aborted) return;
      const err = e instanceof ProviderError ? e : new ProviderError('failed', String(e));
      update(kind, g => ({ ...g, pending: g.pending - 1, fails: g.fails.some(f => f.provider === j.p.id) ? g.fails : [...g.fails, { provider: j.p.id, kind: err.kind, retryAt: err.retryAt }] }));
    }
  }));
}
export async function fetchResults() {
  clearTimeout(soon);
  ctl.abort(); ctl = new AbortController(); const sig = ctl.signal, tb = tab.value;
  const kinds: Kind[] = tb === 'all' ? ['icon', 'illustration', 'video', 'image', 'sfx'] : tb === 'local' ? [] : [tb];
  batch(() => { groups.value = Object.fromEntries(KINDS.map(k => [k, { ...empty(k), started: !kinds.includes(k) ? false : true, pending: kinds.includes(k) ? 1 : 0 }])) as Record<Kind, Group>; });
  const out = new Set<string>(), online = PROVIDERS.some(p => !p.local && p.ready()) && !prefs.localOnly.value;
  if (online) kinds.filter(k => eligible(k).some(p => !p.local) && !(tb === 'all' && k === 'illustration')).forEach(k => askFor(k).slice(0, tb === 'all' ? 1 : 3).forEach(q => out.add(q)));
  outbound.value = tb === 'all' && mode.value === 'smart' ? [...new Set([...['video', 'image'].flatMap(k => askFor(k as Kind)), ...askFor('sfx').slice(0, 1)])].filter(() => online) : [...out];
  await Promise.all(kinds.map(k => load(k, askFor(k), tb === 'all' && k !== 'image' && k !== 'video', sig)));
}
export async function loadMore(kind: Kind) {
  const g = groups.value[kind], last = new Map<string, Pull>(); g.pulls.forEach(p => { const k = p.provider.id + '|' + p.q; if ((last.get(k)?.page ?? 0) < p.page) last.set(k, p); });
  const all = [...last.values()].filter(p => p.more), plenty = all.filter(p => !p.provider.scarce), next = plenty.length ? plenty : all; if (!next.length || g.pending) return; const sig = ctl.signal;
  update(kind, x => ({ ...x, pending: next.length, fails: [] }));
  await Promise.all(next.map(async p => {
    try { const r = await p.provider.search({ text: p.q, kind, page: p.page + 1, filters: filters.value, signal: sig }); if (sig.aborted) return; update(kind, x => { const have = new Set(x.items.map(a => a.id)), items = r.items.map(a => ({ ...a, matchedBy: p.q })), n = { ...x, pending: x.pending - 1, pulls: [...x.pulls, { ...p, page: p.page + 1, more: r.more, items }] }; n.items = [...x.items, ...merge(n).filter(a => !have.has(a.id))]; n.loose = n.items.filter(a => a.loose).length; return n; }); }
    catch (e) { if (sig.aborted) return; const er = e as ProviderError; update(kind, x => ({ ...x, pending: x.pending - 1, fails: [...x.fails, { provider: p.provider.id, kind: er.kind ?? 'failed', retryAt: er.retryAt }] })); }
  }));
}
export const hasMore = (k: Kind) => { const g = groups.value[k], last = new Map<string, Pull>(); g.pulls.forEach(p => last.set(p.provider.id + '|' + p.q, p)); return [...last.values()].some(p => p.more); };

/* ---- running a search ---- */
let planned = '';
export async function runSearch(text: string, keepChips = false) {
  query.value = text;
  if (prefs.keepRecent.value && text.trim() && text.length < 160) prefs.recent.value = [text.trim(), ...prefs.recent.value.filter(r => r !== text.trim())].slice(0, 8);
  if (text.trim()) {
    const smart = mode.value === 'smart', key = [text, prefs.lang.value, prefs.visualStyle.value, mode.value].join('\u0000');
    if (!keepChips || planned !== key) {
      const o = { lang: prefs.lang.value, style: prefs.visualStyle.value, personal: prefs.personal.value }, first = plan(text, o);
      // Quick keeps the typed words as they are. The same ideas are only offered beside them, switched off.
      const offered = smart ? first.chips : first.chips.filter(c => !c.unknown && !c.negated && !c.key.startsWith('typed:') && normalize(c.query) !== normalize(text)).map(c => ({ ...c, active: false }));
      batch(() => { currentPlan.value = first; chips.value = offered; undoStack.value = []; }); planned = key;
      if (smart && semantic.value.state === 'ready') semanticPass(text, o, key);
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
let soon: ReturnType<typeof setTimeout> | undefined;
/** Several quick taps on suggestions become one search. */
const later = () => { clearTimeout(soon); soon = setTimeout(fetchResults, 220); };
export function setChips(next: Chip[]) { undoStack.value = [...undoStack.value.slice(-19), chips.value]; chips.value = next; later(); }
export function undoChips() { const s = undoStack.value; if (!s.length) return; chips.value = s[s.length - 1]; undoStack.value = s.slice(0, -1); later(); }
export const isArabicQuick = computed(() => mode.value === 'quick' && isArabic(query.value));

const WEAK = new Set(['file', 'image', 'photo', 'picture', 'video', 'the', 'and', 'with', 'from', 'untitled', 'jpg', 'png']);
export function similarTo(a: Asset) {
  const words = [...new Set([...tokenize(a.title), ...a.tags.flatMap(tokenize)])].filter(w => w.length > 2 && !WEAK.has(w) && !/\d/.test(w)).slice(0, a.kind === 'icon' ? 1 : 3), q = a.kind === 'icon' ? (a.tags[1] ?? words[0] ?? a.title) : words.join(' ') || a.title;
  const base = currentPlan.value ?? { chips: [], hits: [], places: [], modifiers: [], numbers: [], unknown: [], excluded: [], uncertain: false, ms: 0 };
  currentPlan.value = base; if (tab.value === 'local') { return searchLocal(q); }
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
  const kept_out = chips.value.filter(c => c.excluded).map(c => c.query), f = filters.value, L = looksReady.value, ref = reference.value;
  let out = items.filter(a => !rejected.value.has(a.id) && !kept_out.some(q => coverage(q, a) > .95) && (!prefs.clientMode.value || clientSafe(a)) && (!f.orientation || a.kind === 'icon' || orient(a) === f.orientation) && (!f.duration || len(a) === f.duration)
    && (!f.size || (a.width ?? 0) >= 1900 || a.format === 'svg') && (!f.color || a.kind === 'icon' || L.get(a.id)?.main === f.color) && (!f.ext || a.format === f.ext || (f.ext === 'jpg' && a.format === 'jpeg')) && (!f.license || ({ cc0: ['cc0', 'pdm', 'mit'], by: ['cc0', 'pdm', 'mit', 'by'], sa: ['by-sa'], nc: ['by-nc', 'by-nc-sa', 'by-nc-nd'] }[f.license]).includes(a.license)));
  if (ref) out = out.map(a => [a, L.get(a.id) ? likeness(ref.look, L.get(a.id)!) : -1] as const).sort((x, y) => y[1] - x[1]).map(([a]) => a);
  return out;
}
export const localResults = computed(() => { localFiles.value; return searchLocal(currentPlan.value && chips.value.some(c => c.active) ? [query.value, ...chips.value.filter(c => c.active).map(c => c.query)].join(' ') : query.value); });
export { normalize };
