import data from './concepts.json';
import { BROAD, DAY_WORDS, KIN, MODIFIERS, NEG, OUTRANKS, PLACED, SPEECH, STOP, STYLES, TOGETHER, negatedVerb } from './lexicon';
import { distance, isArabic, normalize, tokenize, variants } from './normalize';
import { placeOf } from './places';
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
  chips: Chip[]; hits: Hit[]; places: string[]; modifiers: string[]; numbers: string[]; unknown: string[]; sentence: boolean; excluded: string[]; uncertain: boolean; ms: number;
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
    if (used.has(i) || t.length < 5 || STOP.has(t) || /\d/.test(t) && !/[a-z]/.test(t) || placeOf([t], false) || modifierOf([t])) return;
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

function modifierOf(ws: string[]) { const s = ws.join(' '); return MODIFIERS.find(([, , al]) => al.some(a => a === s || (ws.length === 1 && variants(ws[0]).includes(a))))?.[0]; }

/** Is this someone talking, or a name or keyword? Keywords keep their own words; only a sentence is turned into ideas. */
export function isSentence(text: string): boolean {
  const w = tokenize(text); if (/["“«].+["”»]/.test(text) && w.length <= 8) return false;
  return w.length > 5 || w.some((x, i) => SPEECH.has(x) || (negatedVerb(x) && !findConcepts(x).length && !placeOf([x], true)) || /\d[a-z]|[a-z]\d[a-z]/.test(x) || (/^\d+$/.test(x) && DAY_WORDS.has(w[i + 1] ?? ''))) || negationScope(w).some(Boolean) && findConcepts(text).some(h => h.negated) || (w.length > 2 && /[.!؟?…]\s*$/.test(text));
}
/** Two or more capitalised words in a row inside a sentence are almost always somebody's or something's name. */
const namesIn = (text: string) => [...text.matchAll(/\p{Lu}[\p{L}'’-]+(?:\s+(?:\p{Lu}[\p{L}'’-]+|[IVX]{1,4}\b|\d{1,4}\b))+/gu)].map(m => m[0]);
/** The next wider wording that still holds the subject: only a broad noun or a stock-photo word may go, never a name, a place or a year. */
export function relax(asked: string): string | undefined {
  if (/"/.test(asked)) return undefined; const raw = asked.trim().split(/\s+/), keep = raw.filter((w, i) => !BROAD.has(normalize(w)) || !!placeOf(tokenize(`${w} ${raw[i + 1] ?? ''}`)));
  while (keep.length && STOP.has(normalize(keep[0]))) keep.shift(); while (keep.length && STOP.has(normalize(keep[keep.length - 1]))) keep.pop();
  return keep.length < raw.length && keep.filter(w => !STOP.has(normalize(w))).length > 1 ? keep.join(' ') : undefined;
}
const MOROCCAN = new Set('Agadir Marrakech Casablanca Rabat Fes Tangier Essaouira Meknes Ouarzazate Merzouga Chefchaouen Tetouan Oujda Laayoune Dakhla Taroudant'.split(' '));
/**
 * Free footage of one town from the air is rare. When such a search finds nothing clear: the other name for the shot, then the same
 * shot across the country, then the town filmed any other way. `whole` marks a wording that still says everything that was typed.
 */
export function wider(asked: string): { q: string; whole: boolean; place?: string }[] {
  if (/"/.test(asked)) return []; const raw = asked.trim().split(/\s+/), shot = raw.findIndex(w => modifierOf([normalize(w)]) === 'aerial'); if (shot < 0 || raw.length < 2) return [];
  const rest = raw.filter((_, i) => i !== shot).join(' '), town = placeOf(tokenize(rest))?.name, swap = /^drone?$/i.test(raw[shot]) ? 'aerial' : 'drone', out: { q: string; whole: boolean; place?: string }[] = [{ q: `${town ?? rest} ${swap}`, whole: true }];
  if (town && MOROCCAN.has(town)) out.push({ q: 'Morocco drone', whole: false, place: town });
  if (town) out.push({ q: town, whole: false });
  return out;
}
export interface PlanOptions { lang: Lang; style?: string; semantic?: { id: string; score: number; sure?: boolean }[]; personal?: Record<string, string> }

const uniq = <T,>(a: T[]) => [...new Set(a)];

export function plan(text: string, opts: PlanOptions): Plan {
  const t0 = performance.now(), tokens = tokenize(text);
  const sentence = isSentence(text), clean = text.trim().replace(/\s+/g, ' ').replace(/[“”«»]/g, '"');
  const places: string[] = [], modifiers: string[] = [], taken = new Set<number>(), spelt: { at: number; n: number; name: string; other: string[] }[] = [];
  for (let n = 3; n >= 1; n--) for (let i = 0; i + n <= tokens.length; i++) {
    if (taken.has(i)) continue; const ws = tokens.slice(i, i + n), p = placeOf(ws, !sentence), m = modifierOf(ws);
    if (p) { places.push(p.name); spelt.push({ at: i, n, ...p }); } if (m) modifiers.push(m); if (p || m) for (let k = 0; k < n; k++) taken.add(i + k);
  }
  const numbers = tokens.filter(t => /^\d+$/.test(t));
  let hits = findConcepts(text);
  // "Home" next to "came back to Morocco" is the same idea twice; and a named place should not also read as a generic word.
  // A near miss is only worth offering for one mistyped word. In a name or a phrase it would be a guess about somebody's name.
  if (!sentence && tokens.length > 1) hits = hits.filter(h => !h.fuzzy);
  hits = hits.filter(h => !(h.len === 1 && taken.has(h.at) && placeOf([tokens[h.at]], !sentence) && !h.concept.id.startsWith('home')));
  for (const [a, b, id] of TOGETHER) { const x = hits.find(h => !h.negated && a.includes(h.concept.id)), y = hits.find(h => !h.negated && b.includes(h.concept.id)); if (x && y && !hits.some(h => h.concept.id === id)) hits.unshift({ ...x, concept: byId.get(id)!, score: x.score + y.score, via: `${x.via} + ${y.via}` }); }
  const lower = new Set(hits.filter(h => !h.negated).flatMap(h => OUTRANKS[h.concept.id] ?? []));
  const found = hits.filter(h => !h.negated), lexical = [...found.filter(h => !lower.has(h.concept.id)), ...found.filter(h => lower.has(h.concept.id))], negated = hits.filter(h => h.negated);
  const negIds = new Set(negated.flatMap(h => [h.concept.id, ...(KIN[h.concept.id] ?? [])]));

  // The dictionary decides. The meaning model has already dropped what it is unsure of, and it only adds ideas after the dictionary's own, for sentences.
  const guesses = sentence ? (opts.semantic ?? []).filter(s => byId.has(s.id) && !negIds.has(s.id) && !lexical.some(h => h.concept.id === s.id)).slice(0, 3) : [], guessed = new Set(guesses.map(s => s.id));
  const ordered = [...lexical.filter(h => !negIds.has(h.concept.id)).map(h => h.concept), ...guesses.map(s => byId.get(s.id)!)].slice(0, 7);

  const dayAt = tokens.findIndex((t, i) => /^\d+$/.test(t) && DAY_WORDS.has(tokens[i + 1] ?? ''));
  const L = opts.lang, place = places[0], suffix = [place, ...modifiers].filter(Boolean).join(' '), style = opts.style ? STYLES[opts.style] : '';
  const compose = (q: string, placed = true) => uniq([q, ...(placed ? suffix : modifiers.join(' ')).split(' ').filter(w => w && !q.toLowerCase().includes(w.toLowerCase())), style].filter(Boolean)).join(' ');
  const chips: Chip[] = [], alt = (c: Concept, q: string) => uniq([compose(q, PLACED.has(c.id)) !== q ? q : '', ...c.literal.filter(x => x !== q)].filter(Boolean)).slice(0, 2);
  const add = (c: Concept, lens: Lens, q: string, active: boolean, why: string, label = lens === 'literal' ? c.label[L] : q) => {
    const here = PLACED.has(c.id), query = compose(q, here); if (chips.some(x => x.query === query)) return;
    chips.push({ key: `${c.id}:${lens}:${q}`, concept: c.id, label, query, lens, why, active, place: here ? place : undefined, sfx: c.sfx, music: c.music, motion: c.motion, icons: c.icons, photo: c.photo, drawing: c.drawing, alts: lens === 'literal' ? alt(c, q) : query !== q ? [q] : undefined });
  };
  const covered = new Set(hits.filter(h => !h.fuzzy).flatMap(h => Array.from({ length: h.len }, (_, k) => h.at + k))), content = tokens.map((t, i) => [t, i] as const).filter(([t]) => !STOP.has(t) && !NEG.has(t));
  const understood = content.every(([, i]) => covered.has(i) || taken.has(i)), idiom = !sentence && lexical.some(h => !h.fuzzy && h.len > 1 && content.every(([, i]) => i >= h.at && i < h.at + h.len)), arabicText = isArabic(text);
  const typedWords = new Set(content.map(([t]) => t.replace(/s$/, ''))), keepsSubject = (c: Concept) => tokenize(c.literal[0] ?? '').some(w => typedWords.has(w.replace(/s$/, ''))) && content.length === 1;
  const sure = (c: Concept) => !lexical.find(h => h.concept === c)?.fuzzy;
  /** How many ideas may be switched on by themselves. A name, a place or a plain keyword is searched as typed and ideas are only offered. */
  const room = sentence || idiom || (arabicText && understood) ? 3 : arabicText ? 1 : 0;
  const idea = (c: Concept, i: number) => !lower.has(c.id) && (guessed.has(c.id) ? !lexical.length && i < 1 && !!guesses.find(g => g.id === c.id)?.sure : sure(c) ? i < room || (i === 0 && keepsSubject(c)) : sentence && !lexical.some(h => !h.fuzzy) && i < 1);
  const viaOf = (c: Concept) => { const h = lexical.find(x => x.concept === c); return h ? h.via : '≈'; };
  ordered.forEach((c, i) => c.literal[0] && add(c, 'literal', c.literal[0], idea(c, i), viaOf(c)));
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
  const freeLatin = latin.filter(w => !personal[w] && !/\d/.test(w)).slice(0, 5), front: Chip[] = [], named = (key: string, q: string, active: boolean, lens: Lens = 'literal'): Chip => ({ key, label: q, query: style ? `${q} ${style}` : q, lens, why: q, active, place, alts: uniq([...spelt.flatMap(s => s.other.map(o => tokenize(q).join(' ') === normalize(s.name) ? o : '')), relax(q) ?? ''].filter(Boolean)).slice(0, 2) });
  // The same words with the place and the camera word in English, the language most sources are described in: "Tunisie plage" also asks for "Tunisia plage".
  const raw = clean.split(' '), plain = raw.length === tokens.length ? tokens.flatMap((t, i) => { const s = spelt.find(x => i >= x.at && i < x.at + x.n); if (s) return i === s.at ? [s.name] : []; const m = modifierOf([t]); return m ? [m] : [raw[i]]; }).join(' ') : '';
  const onlyNames = content.every(([, i]) => taken.has(i)), sameWords = normalize(plain) === normalize(clean);
  if (!sentence && content.length + numbers.length > 0) {
    if (!arabicText) front.push(named('typed:' + clean, clean, true));
    else if (!understood || (onlyNames && !modifiers.length)) front.push(named('typed:' + clean, clean, true));
    if (onlyNames && !sameWords && plain && !isArabic(plain)) front[arabicText ? 'unshift' : 'push'](named('place:' + plain, plain, true));
    else if (onlyNames && modifiers.length && arabicText) front.push(named('place:' + suffix, suffix, true));
    else if (spelt.length && !sameWords && !arabicText) front.push(named('place:' + plain, plain, true));
    // Other spellings of the same place, offered but never switched on.
    if (onlyNames && spelt.length === 1 && !modifiers.length) spelt[0].other.forEach(o => { if (!front.some(c => normalize(c.query) === normalize(o))) front.push(named('spelling:' + o, o, false, 'similar')); });
  } else {
    namesIn(text).filter(n => !placeOf(tokenize(n))).slice(0, 1).forEach(n => front.push(named('name:' + n, n, true)));
    if (freeLatin.length && !ordered.length && !front.length) front.push(named('typed:' + freeLatin.join('-'), compose(freeLatin.join(' ')), true));
    if (!ordered.length && !freeLatin.length && suffix) front.push(named('place:' + suffix, suffix, true));
    else if (place && ordered.length) chips.push(named('place:' + suffix, suffix, modifiers.length > 0 && ordered.length < 3, 'similar'));
  }
  { const q = new Set(chips.filter(c => c.lens === 'literal' && c.concept).map(c => c.query.toLowerCase())), add = front.filter(c => !q.has(c.query.toLowerCase())); idiom ? chips.splice(1, 0, ...add) : chips.unshift(...add); }
  const unknown = arabic.filter(w => !personal[w]);
  negated.forEach(h => chips.push({ key: 'neg:' + h.concept.id, concept: h.concept.id, label: h.concept.label[L], query: h.concept.literal[0] ?? '', lens: 'literal', why: h.via, active: false, negated: true }));
  // Nothing a ruled-out idea stands for is offered in another form.
  const away = new Set([...negIds].flatMap(id => byId.get(id)?.literal ?? []).flatMap(tokenize).filter(w => !BROAD.has(w))); if (negated.length) for (let i = chips.length - 1; i >= 0; i--) if (!chips[i].active && !chips[i].negated && tokenize(chips[i].query).some(w => away.has(w))) chips.splice(i, 1);
  if (arabicText && !understood || !chips.some(c => c.active && !c.negated)) unknown.slice(0, 1).forEach(() => chips.push({ key: 'unknown', label: unknown.slice(0, 3).join(' '), query: '', lens: 'literal', why: unknown.join(' '), active: false, unknown: true }));
  return { chips, hits, places, modifiers, numbers, unknown, sentence, excluded: negated.map(h => h.concept.id), uncertain: !lexical.length || lexical.every(h => h.fuzzy), ms: performance.now() - t0 };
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
