import data from './concepts.json';
import { DAY_WORDS, MODIFIERS, NEG, OUTRANKS, PLACED, PLACES, STOP, STYLES, TOGETHER, negatedVerb } from './lexicon';
import { distance, isArabic, normalize, tokenize, variants } from './normalize';
import type { Chip, Lang, Lens } from '../types';

export interface Concept {
  id: string; label: Record<Lang, string>; aliases: string[];
  literal: string[]; emotional: string[]; metaphor: string[]; sfx: string[]; music: string[]; motion: string[]; icons: string[]; photo?: string[]; drawing?: string[];
}
export const CONCEPTS = data as Concept[];
export const byId = new Map(CONCEPTS.map(c => [c.id, c]));

interface Alias { concept: Concept; words: string[]; stem: boolean; raw: string }
const ALIASES: Alias[] = CONCEPTS.flatMap(concept => concept.aliases.map(raw => {
  const stem = raw.endsWith('*'); return { concept, words: tokenize(stem ? raw.slice(0, -1) : raw), stem, raw };
})).filter(a => a.words.length);

export interface Hit { concept: Concept; score: number; at: number; len: number; negated: boolean; via: string; fuzzy?: boolean }
export interface Plan {
  chips: Chip[]; hits: Hit[]; places: string[]; modifiers: string[]; numbers: string[]; unknown: string[]; excluded: string[]; uncertain: boolean; ms: number;
}

const fits = (alias: string, stem: boolean, vs: string[]) => vs.some(v => v === alias || (stem && v.startsWith(alias)));

/** Which tokens sit under a negation. Darija and French wrap the verb, so scope is short: the marker plus the next two words. */
function negationScope(tokens: string[]): boolean[] {
  const neg = tokens.map(() => false);
  tokens.forEach((t, i) => {
    if (negatedVerb(t)) neg[i] = true;
    if (NEG.has(t)) for (let j = i + 1; j <= i + (t === 'ne' || t.startsWith("n'") ? 2 : 2) && j < tokens.length; j++) {
      // "لا" and "ما" bind to the next word only
      if ((t === 'ما' || t === 'لا') && j > i + 1) break;
      // a new clause ends the scope: "and", "و…", "et", "but"
      if (['and', 'et', 'but', 'mais', 'و', 'ولكن', 'walakin'].includes(tokens[j])) break;
      neg[j] = true;
    }
    if (t === 'pas' && i > 0) neg[i - 1] = true;
    // Arabizi writes the wrapper as two words: "ma safertch". French "ma" (my) is never followed by such a verb.
    if (t === 'ma' && /^[a-z0-9]{3,}(?:ch|sh|x)$/.test(tokens[i + 1] ?? '')) neg[i + 1] = true;
  });
  return neg;
}

/** Strips the ma…ch wrapper so the verb inside can still be recognised. */
const unwrap = (w: string) => { const m = /^(?:و|ف)?ما?(.{2,})ش$/.exec(w) ?? /^ma(.{3,}?)(?:ch|sh|x)$/.exec(w); return m ? [m[1]] : []; };

export function findConcepts(text: string): Hit[] {
  const tokens = tokenize(text), neg = negationScope(tokens);
  const vs = tokens.map(t => [...variants(t), ...(negatedVerb(t) ? unwrap(t) : [])]);
  const hits: Hit[] = [];
  for (const a of ALIASES) {
    for (let i = 0; i + a.words.length <= tokens.length; i++) {
      if (!a.words.every((w, k) => fits(w, a.stem && k === a.words.length - 1, vs[i + k]))) continue;
      // An alias that itself contains the negation ("معنديش باش") describes the negative idea, so it is not negated.
      const ownNeg = a.words.some(w => NEG.has(w) || negatedVerb(w) || /^(?:م|ما)عنديش$|^ma?3e?ndich$/.test(w));
      const negated = !ownNeg && a.words.some((_, k) => neg[i + k]);
      const exact = !a.stem || vs[i + a.words.length - 1].includes(a.words[a.words.length - 1]);
      hits.push({ concept: a.concept, score: a.words.length * 3 + a.words.join('').length * .12 + (exact ? .6 : 0) - i * .02, at: i, len: a.words.length, negated, via: tokens.slice(i, i + a.words.length).join(' ') });
      break;
    }
  }
  // A longer phrase wins over a shorter one that lies inside it, so "المدينة القديمة" is the medina, not any city.
  const kept = hits.filter(h => !hits.some(o => o !== h && o.len > h.len && o.at <= h.at && o.at + o.len >= h.at + h.len && o.concept !== h.concept));
  // Typos: only for words nothing recognised, and only one or two letters away from a known word.
  const used = new Set(kept.flatMap(h => Array.from({ length: h.len }, (_, k) => h.at + k)));
  tokens.forEach((t, i) => {
    if (used.has(i) || t.length < 5 || STOP.has(t) || /\d/.test(t) && !/[a-z]/.test(t) || placeOf([t]) || modifierOf([t])) return;
    let best: { a: Alias; d: number } | null = null; const max = t.length > 7 ? 2 : 1;
    for (const a of ALIASES) {
      if (a.words.length > 1 || a.words[0].length < 5) continue;
      for (const v of variants(t)) { const d = distance(v, a.words[0], max); if (d <= max && (!best || d < best.d)) best = { a, d }; }
    }
    if (best) kept.push({ concept: best.a.concept, score: 2.2 - best.d * .6, at: i, len: 1, negated: neg[i], via: `${t} ≈ ${best.a.words[0]}`, fuzzy: true });
  });
  const best = new Map<string, Hit>();
  for (const h of kept) { const p = best.get(h.concept.id); if (!p || (p.negated && !h.negated) || (p.negated === h.negated && h.score > p.score)) best.set(h.concept.id, h); }
  return [...best.values()].sort((a, b) => b.score - a.score);
}

function placeOf(ws: string[]) { const s = ws.join(' '); return PLACES.find(([, al]) => al.some(a => a === s || (ws.length === 1 && variants(ws[0]).includes(a))))?.[0]; }
function modifierOf(ws: string[]) { const s = ws.join(' '); return MODIFIERS.find(([, , al]) => al.some(a => a === s || (ws.length === 1 && variants(ws[0]).includes(a))))?.[0]; }

export interface PlanOptions { lang: Lang; style?: string; semantic?: { id: string; score: number }[]; personal?: Record<string, string> }

const uniq = <T,>(a: T[]) => [...new Set(a)];

export function plan(text: string, opts: PlanOptions): Plan {
  const t0 = performance.now(), tokens = tokenize(text);
  const places: string[] = [], modifiers: string[] = [], taken = new Set<number>();
  for (let n = 2; n >= 1; n--) for (let i = 0; i + n <= tokens.length; i++) {
    if (taken.has(i)) continue; const ws = tokens.slice(i, i + n), p = placeOf(ws), m = modifierOf(ws);
    if (p) places.push(p); if (m) modifiers.push(m); if (p || m) for (let k = 0; k < n; k++) taken.add(i + k);
  }
  const numbers = tokens.filter(t => /^\d+$/.test(t));
  let hits = findConcepts(text);
  // "Home" next to "came back to Morocco" is the same idea twice; and a named place should not also read as a generic word.
  hits = hits.filter(h => !(h.len === 1 && taken.has(h.at) && placeOf([tokens[h.at]]) && !h.concept.id.startsWith('home')));
  for (const [a, b, id] of TOGETHER) { const x = hits.find(h => !h.negated && a.includes(h.concept.id)), y = hits.find(h => !h.negated && b.includes(h.concept.id)); if (x && y && !hits.some(h => h.concept.id === id)) hits.unshift({ ...x, concept: byId.get(id)!, score: x.score + y.score, via: `${x.via} + ${y.via}` }); }
  const lower = new Set(hits.filter(h => !h.negated).flatMap(h => OUTRANKS[h.concept.id] ?? []));
  const found = hits.filter(h => !h.negated), lexical = [...found.filter(h => !lower.has(h.concept.id)), ...found.filter(h => lower.has(h.concept.id))], negated = hits.filter(h => h.negated);
  const negIds = new Set(negated.map(h => h.concept.id));

  // Reciprocal rank fusion of the dictionary ranking and, when the model is on, the meaning ranking.
  const K = 10, rank = new Map<string, number>();
  lexical.forEach((h, i) => rank.set(h.concept.id, 1.35 / (K + i)));
  (opts.semantic ?? []).slice(0, 6).forEach((s, i) => { if (byId.has(s.id) && !negIds.has(s.id)) rank.set(s.id, (rank.get(s.id) ?? 0) + 1 / (K + i)); });
  const ordered = [...rank].sort((a, b) => b[1] - a[1]).map(([id]) => byId.get(id)!).slice(0, 7);

  const dayAt = tokens.findIndex((t, i) => /^\d+$/.test(t) && DAY_WORDS.has(tokens[i + 1] ?? ''));
  const L = opts.lang, place = places[0], suffix = [place, ...modifiers].filter(Boolean).join(' '), style = opts.style ? STYLES[opts.style] : '';
  const compose = (q: string, placed = true) => uniq([q, ...(placed ? suffix : modifiers.join(' ')).split(' ').filter(w => w && !q.toLowerCase().includes(w.toLowerCase())), style].filter(Boolean)).join(' ');
  const chips: Chip[] = [], alt = (c: Concept, q: string) => uniq([compose(q, PLACED.has(c.id)) !== q ? q : '', ...c.literal.filter(x => x !== q)].filter(Boolean)).slice(0, 2);
  const add = (c: Concept, lens: Lens, q: string, active: boolean, why: string, label = lens === 'literal' ? c.label[L] : q) => {
    const here = PLACED.has(c.id), query = compose(q, here); if (chips.some(x => x.query === query)) return;
    chips.push({ key: `${c.id}:${lens}:${q}`, concept: c.id, label, query, lens, why, active, place: here ? place : undefined, sfx: c.sfx, music: c.music, motion: c.motion, icons: c.icons, photo: c.photo, drawing: c.drawing, alts: lens === 'literal' ? alt(c, q) : query !== q ? [q] : undefined });
  };
  const viaOf = (c: Concept) => { const h = lexical.find(x => x.concept === c); return h ? h.via : '≈'; };
  ordered.forEach((c, i) => c.literal[0] && add(c, 'literal', c.literal[0], i < 3 && !lower.has(c.id), viaOf(c)));
  if (dayAt >= 0) { const c = byId.get('day_counter')!; add(c, 'literal', c.literal[0], ordered.length < 2, `${tokens[dayAt]} ${tokens[dayAt + 1]}`, `${c.label[L]} · ${tokens[dayAt]}`); }
  ordered.slice(0, 4).forEach(c => c.literal.slice(1, 3).forEach(q => add(c, 'similar', q, false, viaOf(c))));
  ordered.slice(0, 3).forEach(c => { c.emotional.slice(0, 1).forEach(q => add(c, 'emotional', q, false, viaOf(c))); c.metaphor.slice(0, 2).forEach(q => add(c, 'metaphor', q, false, viaOf(c))); });

  const used = new Set(hits.flatMap(h => Array.from({ length: h.len }, (_, k) => h.at + k)));
  const rest = tokens.filter((t, i) => !used.has(i) && !taken.has(i) && !STOP.has(t) && !NEG.has(t) && !/^\d+$/.test(t) && !DAY_WORDS.has(t) && t.length > 2);
  // Latin words we do not know may be names or plain English, so they are passed on as typed. Arabic needs a keyword from the person.
  const personal = opts.personal ?? {};
  const latin = rest.filter(w => !isArabic(w)), arabic = rest.filter(w => isArabic(w));
  const learned = uniq([...latin, ...arabic].flatMap(w => personal[w] ? [[w, personal[w]] as const] : []));
  learned.forEach(([w, q]) => chips.unshift({ key: 'personal:' + w, label: w, query: compose(q), lens: 'literal', why: w, active: true, place }));
  const freeLatin = latin.filter(w => !personal[w] && !/\d/.test(w)).slice(0, 5);
  if (freeLatin.length && !ordered.length) chips.unshift({ key: 'typed:' + freeLatin.join('-'), label: freeLatin.join(' '), query: compose(freeLatin.join(' ')), lens: 'literal', why: freeLatin.join(' '), active: true, place });
  else if (freeLatin.length && tokens.length <= 5) chips.push({ key: 'typed:' + freeLatin.join('-'), label: freeLatin.join(' '), query: compose(freeLatin.join(' ')), lens: 'similar', why: freeLatin.join(' '), active: false, place });
  if (!ordered.length && !freeLatin.length && suffix) chips.unshift({ key: 'place:' + suffix, label: suffix, query: suffix, lens: 'literal', why: suffix, active: true, place });
  else if (place && ordered.length) chips.push({ key: 'place:' + suffix, label: suffix, query: suffix, lens: 'similar', why: suffix, active: modifiers.length > 0 && ordered.length < 3, place });
  const unknown = arabic.filter(w => !personal[w]);
  negated.forEach(h => chips.push({ key: 'neg:' + h.concept.id, concept: h.concept.id, label: h.concept.label[L], query: h.concept.literal[0] ?? '', lens: 'literal', why: h.via, active: false, negated: true }));
  if (!chips.some(c => c.active && !c.negated)) unknown.slice(0, 1).forEach(() => chips.push({ key: 'unknown', label: unknown.slice(0, 3).join(' '), query: '', lens: 'literal', why: unknown.join(' '), active: false, unknown: true }));
  return { chips, hits, places, modifiers, numbers, unknown, excluded: negated.map(h => h.concept.id), uncertain: !lexical.length || lexical.every(h => h.fuzzy), ms: performance.now() - t0 };
}

/** The first literal ideas, in order. Used by the tests and the benchmark. */
export const topConcepts = (p: Plan, n = 3) => uniq(p.chips.filter(c => c.concept && !c.negated && c.lens === 'literal').map(c => c.concept!)).slice(0, n);

/** Text that stands for a concept in the meaning model ("passage: …"). */
export const passage = (c: Concept) => [c.label.en, c.label.fr, c.label.ar, ...c.aliases.filter(a => !a.endsWith('*')).slice(0, 8), ...c.literal].join(', ');

/** Splits a pasted script locally into scenes at line breaks and sentence ends. */
export function splitScript(text: string): string[] {
  return text.replace(/\r/g, '').split(/\n+/).flatMap(l => l.match(/[^.!?؟…]+(?:[.!?؟…]+["»”)]*|$)/g) ?? []).map(s => s.trim()).filter(s => /[\p{L}\p{N}]/u.test(s));
}
export { normalize };
