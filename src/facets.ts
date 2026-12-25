import { samePlace } from './nlp/places';
import { normalize, tokenize } from './nlp/normalize';
import { stem } from './rank';
import type { Asset } from './types';

export interface Facet { label: string; query: string; from?: Asset; n: number }
/** Bookkeeping that open archives file next to real subjects. */
const JUNK = /\b(?:taken|photographed|photographs? by|images? (?:from|by|with)|files? |media |uploads?|uploaded|featured|quality|valued|wiki\w*|commons|cc|gfdl|self|licen[cs]e|unidentified|copyright|created|pages?|artworks?|metadata|exif|nikon|canon|sony|iphone|samsung|dji|flickr|geograph|project|needing|missing|supported|template|user|collection|museum of|with \w+ parameter|by (?:country|year|month|photographer|name)|january|february|march|april|may|june|july|august|september|october|november|december|cropped|jpe?g|png|svg|webm|landscape orientation|https?)\b/i;
const LINK = new Set('of in from the and at on by to a an de du des la le les en au aux et d l near with for'.split(' '));
const words = (s: string) => tokenize(s).map(w => stem(samePlace(w)));

/** The subject and its linking words come off, so "Beaches of Tunisia" becomes "Beaches". */
function bare(phrase: string, subject: Set<string>): string {
  const w = phrase.replace(/[_()[\]"“”]/g, ' ').trim().split(/[\s,]+/).filter(x => !subject.has(stem(samePlace(normalize(x))))); while (w.length && LINK.has(normalize(w[0]))) w.shift(); while (w.length && LINK.has(normalize(w[w.length - 1]))) w.pop(); return w.join(' ');
}
const BROAD_FACETS: [string, RegExp][] = [['Beaches', /beach|plage|شاطئ/i], ['Map', /\bmaps?\b|carte\b|خريطة/i], ['Flag', /\bflags?\b|drapeau|علم/i], ['Drone', /drone|aerial|aérien/i], ['Old city', /medina|old (?:city|town)|vieille ville/i], ['Food', /food|cuisine|dish|couscous/i]];

/**
 * Ways to narrow a search, read from what the sources actually returned: a topic is offered only when at least two results mention it.
 * For a place, a few everyday angles (beach, map, flag, drone) join when a result supports them.
 */
export function facets(subject: string, pool: Asset[], place: boolean, max = 8): Facet[] {
  const own = new Set(words(subject)), seen = new Map<string, { label: string; ids: Set<string>; from: Asset }>();
  if (!own.size || !pool.length) return [];
  for (const a of pool) {
    const caps = [...a.title.matchAll(/\p{Lu}[\p{L}'’-]+(?:[ -](?:\p{Lu}[\p{L}'’-]+))+/gu)].map(m => m[0]);
    for (const raw of new Set([...a.tags, ...caps])) {
      if (raw.length > 48 || /(?:formes|aceae|idae|inae|oidea)\b/i.test(raw) || /^(?:men|women|people|persons?|religious) /i.test(raw) || /\d/.test(raw) || JUNK.test(raw)) continue; const label = bare(raw, own), w = words(label); if (!w.length || w.length > 3 || label.length < 3 || w.every(x => own.has(x))) continue;
      const k = [...w].sort().join(' '), s = seen.get(k); if (s) { s.ids.add(a.id); if (!s.from.thumb && a.thumb) s.from = a; } else seen.set(k, { label: label[0].toUpperCase() + label.slice(1), ids: new Set([a.id]), from: a });
    }
  }
  const join = (l: string) => `${subject} ${l.split(' ').length > 1 ? l : l.toLowerCase()}`.trim(), out: (Facet & { ids: Set<string> })[] = [];
  const put = (label: string, ids: Set<string>, from?: Asset) => { const w = words(label); if (out.some(o => words(o.label).some(x => w.includes(x)))) return; out.push({ label, query: join(label), n: ids.size, from, ids }); };
  if (place) for (const [label, re] of BROAD_FACETS) { const hit = pool.filter(a => re.test(a.title) || a.tags.some(t => re.test(t))); if (hit.length) put(label, new Set(hit.map(a => a.id)), hit.find(a => a.thumb)); }
  const broad = out.splice(0);
  // Topics that nearly every result carries do not narrow anything.
  [...seen.values()].filter(s => s.ids.size > 1 && s.ids.size < pool.length * .7).sort((a, b) => b.ids.size - a.ids.size || a.label.length - b.label.length).forEach(s => { if (out.length < (place ? max - Math.min(broad.length, 4) : max)) put(s.label, s.ids, s.from); });
  broad.forEach(b => { if (out.length < max) put(b.label, b.ids, b.from); });
  return out.map(({ ids: _i, ...f }) => f);
}
