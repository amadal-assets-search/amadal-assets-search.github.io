import { PLACES } from './lexicon';
import { normalize, tokenize, variants } from './normalize';

/** Country names come from the browser's own language data, so every country is known in Arabic, French and English without a hand-made list. */
interface Country { code: string; en: string; fr: string; ar: string }
let table: { byName: Map<string, Country>; single: Map<string, string> } | undefined;
function countries() {
  if (table) return table;
  const byName = new Map<string, Country>(), single = new Map<string, string>(), A = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'], names = (['en', 'fr', 'ar'] as const).map(l => new Intl.DisplayNames([l], { type: 'region', fallback: 'none' }));
  const skip = new Set(['EU', 'EZ', 'UN', 'QO', 'XA', 'XB', 'ZZ']);
  for (const a of A) for (const b of A) {
    if (skip.has(a + b)) continue; const [en, fr, ar] = names.map(n => n.of(a + b)); if (!en || !fr || !ar) continue; const c = { code: a + b, en, fr, ar };
    for (const n of [en, fr, ar]) { const k = tokenize(n).join(' '); if (!k || byName.has(k)) continue; byName.set(k, c); if (!k.includes(' ') && !tokenize(en)[1]) single.set(k, normalize(en)); }
  }
  PLACES.forEach(([name, al]) => { if (!name.includes(' ')) al.forEach(x => { const k = normalize(x); if (!k.includes(' ')) single.set(k, normalize(name)); }); });
  return table = { byName, single };
}
export interface Place { name: string; other: string[] }
/** The place a run of words names. `loose` also accepts a very short country name, which in a sentence is usually another word ("مالي"). */
export function placeOf(ws: string[], loose = true): Place | undefined {
  const s = ws.join(' '), forms = ws.length === 1 ? variants(ws[0]) : [s], own = PLACES.find(([, al]) => al.some(a => forms.includes(a) || a === s));
  const c = (own ? countries().byName.get(normalize(own[0])) : forms.map(f => countries().byName.get(f)).find(Boolean));
  if (own) return { name: own[0], other: c ? [c.fr, c.ar].filter(x => normalize(x) !== s && x !== own[0]) : [] };
  if (!c || (!loose && s.length < 5)) return undefined;
  return { name: c.en, other: [c.fr, c.ar].filter(x => normalize(x) !== normalize(c.en) && normalize(x) !== s) };
}
/** One spelling for a place, whatever language a title uses, so "Tunisie" and "تونس" count as "tunisia" when results are ranked. */
export const samePlace = (w: string) => countries().single.get(w) ?? (/^[\u0600-\u06ff]/.test(w) ? variants(w).map(v => countries().single.get(v)).find(Boolean) : undefined) ?? w;
export const isPlaceWord = (w: string) => { const s = countries().single; return s.has(w) || [...s.values()].includes(w); };
