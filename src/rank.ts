import { normalize, tokenize } from './nlp/normalize';
import { isPlaceWord, samePlace } from './nlp/places';
import type { Asset } from './types';

/**
 * Orders candidates from several sources by what they say about themselves, not by which source answered first.
 * Sources disagree wildly on what "relevant" means, so their own order only breaks ties (reciprocal rank).
 * Everything here is plain word matching: a title that never mentions the subject is weak evidence, not proof, so weak
 * matches are shown lower and labelled instead of being removed.
 */
export interface Wanted { query: string; also?: string[]; avoid?: string[]; allow?: string; /** The place was typed by the person, so a result that never mentions it is not a clear match. */ placed?: boolean }
export interface Scored { asset: Asset; score: number; strong: boolean; off: boolean }

/** Words that fit almost any picture. Matching only these says little about the subject. */
const GENERIC = new Set('price rise high cost low big small new old close up view person people man woman day time open opening turn turning blank empty front back busy making start end good best free background video footage clip shot scene photo image picture animation chart'.split(' ').map(stem));
/** Hard news, military and official footage crowds open archives. It is only pushed down when the request has nothing to do with it. */
const OFFTOPIC = new Set('arrest arrested killed attack attacked robbery robber burglary murder homicide shooting shot gunfire firing gun rifle artillery missile bomb bombing airstrike military army navy marine soldier troops insurgent exercise patrol war combat terror terrorist fire wildfire arson explosion crash president pope minister senator congressman ambassador secretary senate parliament'.split(' ').map(stem));
const SMALL = new Set('a an the of in on at to for and or with by from my is'.split(' '));

export function stem(w: string): string {
  w = normalize(w); if (w.length < 4) return w;
  if (w.endsWith('ies') && w.length > 4) return w.slice(0, -3) + 'y';
  if (/(?:ss|us|is)$/.test(w)) return w;
  if (/(?:ch|sh|x|ss)es$/.test(w)) return w.slice(0, -2);
  if (w.endsWith('s')) w = w.slice(0, -1);
  if (w.endsWith('ing') && w.length > 6) { w = w.slice(0, -3); if (/(.)\1$/.test(w) && !/[ls]{2}$/.test(w)) w = w.slice(0, -1); return w; }
  return w.endsWith('e') && w.length > 4 ? w.slice(0, -1) : w;
}
/** Different words for one thing, so a search for "drone" recognises a title that says "aerial". */
const SAME: Record<string, string> = { drone: 'aerial', uav: 'aerial', dron: 'aerial', aerien: 'aerial', aerienne: 'aerial', mosquee: 'mosque', masjid: 'mosque', مسجد: 'mosque', plage: 'beach', maison: 'house', film: 'video', footage: 'video' };
export const words = (s: string) => tokenize(s).filter(w => !SMALL.has(w)).map(w => stem(SAME[w] ?? samePlace(w)));
const GEN = new Set([...GENERIC].map(stem)), weight = (w: string) => GEN.has(w) ? .45 : 1;

/** 0 to 1: how much of what was asked the asset's own words cover, the title counting more than tags and tags more than prose. */
export function coverage(query: string, a: Asset): number {
  const q = [...new Set(words(query))]; if (!q.length) return 0;
  const title = words(a.title), t = new Set(title), tags = new Set(a.tags.flatMap(words)), text = new Set(words(a.about ?? ''));
  let got = 0, all = 0; for (const w of q) { all += weight(w); got += weight(w) * (t.has(w) ? 1 : tags.has(w) ? .8 : text.has(w) ? .6 : 0); }
  const near = q.length > 1 && q.some((w, i) => i && title.some((x, k) => x === q[i - 1] && title[k + 1] === w));
  return Math.min(1, got / all + (near ? .1 : 0));
}
/** The words side by side and in the order they were typed: "house prices" is a price chart, "Price House" is somebody's house. */
export function together(query: string, a: Asset): boolean {
  const q = words(query), title = words(a.title); return q.length > 1 && title.some((_, k) => q.every((w, i) => title[k + i] === w));
}
/** Press releases from armed forces fill open archives and carry the names of the places where units trained. */
const OFFICIAL = /\b(?:u\.?s\.? (?:army|navy|marine corps|air force|coast guard)|dvids|defense visual information|african lion|nato exercise|armed forces)\b/i;
/** Recordings of one word or of an encyclopedia article read aloud: named after every subject, useful as a sound for none. */
const SPOKEN = /\bpronunciations?\b|\bspoken (?:\w+ )?wiki|audio versions of wikipedia/i;
/** Recordings of talks at wiki conferences carry the host town's name and show a stage. */
const MEETING = /\bwiki ?(?:indaba|mania|con|conference)\b/i;
/** Adverts, site banners and logos saved as pictures. */
const PROMO = /\b(?:blogspot|wordpress|logo)\b|\bwww\.|\.(?:com|net|org)\b/i;
/** Topics nobody asked for, 0 to 1. Asking for "police" or "fire" switches the matching words off. */
export function offTopic(w: Wanted, a: Asset): number {
  const asked = new Set(words([w.query, ...(w.also ?? []), w.allow ?? ''].join(' '))), own = new Set([...words(a.title), ...a.tags.flatMap(words)]);
  if ((w.avoid ?? []).some(p => { const v = words(p); return v.length && v.every(x => own.has(x)); })) return 1;
  const force = OFFICIAL.test([a.title, a.creator ?? '', a.about ?? '', ...a.tags].join(' | ')) && ![...asked].some(x => OFFTOPIC.has(x) || OFFICIAL.test(w.query));
  const read = a.kind === 'sfx' && SPOKEN.test([a.title, ...a.tags].join(' | ')) && !SPOKEN.test(w.query);
  const meeting = MEETING.test([a.title, ...a.tags].join(' | ')) && !MEETING.test(w.query), promo = (a.kind === 'image' || a.kind === 'video') && PROMO.test(a.title) && !PROMO.test(w.query);
  return force || read || meeting || promo || [...own].some(x => OFFTOPIC.has(x) && !asked.has(x)) ? .6 : 0;
}
/** 0 to 1: how much of the title is the subject. "Kairouan, Tunisia" is about Tunisia; a long headline only mentions it. */
export function focus(query: string, a: Asset): number { const q = new Set(words(query)), t = words(a.title); return t.length ? t.filter(w => q.has(w)).length / t.length : 0; }
export const STRONG = .6;
/** Does the asset name the place that was asked for? True when no place was asked for. */
export function inPlace(query: string, a: Asset): boolean {
  const ps = tokenize(query).filter(isPlaceWord).map(w => stem(samePlace(w))); if (!ps.length) return true;
  const own = new Set([...words(a.title), ...a.tags.flatMap(words), ...words(a.about ?? '')]); return ps.every(p => own.has(p));
}
/** Words in quotes must appear together, in that order. */
export function quoted(query: string, a: Asset): boolean {
  const all = ` ${[a.title, ...a.tags, a.about ?? ''].map(x => tokenize(x).join(' ')).join(' | ')} `; return [...query.matchAll(/"([^"]+)"/g)].every(m => all.includes(` ${tokenize(m[1]).join(' ')} `));
}

/** `at` is the asset's place in its own source's list. `taste` is the small nudge learned inside this project. */
export function score(w: Wanted, a: Asset, at: number, taste = 0): Scored {
  const own = coverage(w.query, a), side = Math.max(0, ...(w.also ?? []).map(q => coverage(q, a) * .85)), fit = Math.max(own, side), off = offTopic(w, a);
  return { asset: a, off: off > 0, strong: fit >= STRONG && !off && (!w.placed || inPlace(w.query, a)) && (!w.query.includes('"') || quoted(w.query, a)), score: (fit + (together(w.query, a) ? .25 : 0) + focus(w.query, a) * .15) * (1 - off) + (a.provider === 'archive' && a.kind === 'image' ? .2 : .35) * (8 / (8 + at)) + taste * .1 };
}
