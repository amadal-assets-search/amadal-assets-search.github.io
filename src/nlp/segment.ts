import { DAY_WORDS } from './lexicon';
import { byId, findConcepts, plan, splitScript } from './plan';
import { tokenize } from './normalize';
import type { Direction } from '../types';

const ideas = (t: string) => new Set(findConcepts(t).filter(h => !h.negated && !h.fuzzy).map(h => h.concept.id));
const count = (t: string) => tokenize(t).length;
/**
 * Turns a script into scenes without changing one character of it: joining the scenes gives the same words back.
 * A sentence is divided at a comma only when each side shows something different, and a leftover of one or two words joins its neighbour.
 */
export function segment(text: string): string[] {
  const out: string[] = [];
  for (const s of splitScript(text)) {
    const parts = s.split(/(?<=[،,;؛:])\s+/), mine: string[] = [];
    for (const p of parts) {
      const last = mine[mine.length - 1]; if (last === undefined) { mine.push(p); continue; }
      const a = ideas(last), b = ideas(p), apart = b.size > 0 && a.size > 0 && ![...b].some(x => a.has(x)), long = count(last) + count(p) > 22;
      if ((apart || long) && count(p) > 1 && count(last) > 2) mine.push(p); else mine[mine.length - 1] = `${last} ${p}`;
    }
    for (const p of mine) { const prev = out[out.length - 1]; if (prev !== undefined && count(p) < 3 && !ideas(p).size && count(prev) < 16) out[out.length - 1] = `${prev} ${p}`; else out.push(p); }
  }
  return out;
}

/** About two and a half words a second. Only ever shown as an estimate. */
export const guessSeconds = (t: string) => Math.max(1.5, Math.round(count(t) / 2.5 * 10) / 10);

export interface Proposal { concept?: string; purpose: 'hook' | 'question' | 'fact' | 'turn' | 'close' | 'detail'; shot: string; metaphor: string; design: string; sfx: string; queries: string[]; camera: boolean }
const TURN = new Set(['homecoming', 'new_start', 'travel_arrive', 'no_money', 'accident']);
/** What a scene could show. Everything comes from the scene's own words; with nothing to show it says to stay on the speaker. */
export function propose(text: string, i: number, n: number, direction: Direction = 'literal'): Proposal {
  const p = plan(text, { lang: 'en' }), chips = p.chips.filter(c => !c.negated && !c.unknown), on = chips.filter(c => c.active && c.concept), first = on[0] ?? chips.find(c => c.concept && c.lens === 'literal' && !/^typed/.test(c.key)), typed = chips.find(c => c.key.startsWith('typed:') && c.active && !p.sentence && (p.places.length > 0 || !/[.!?؟…]\s*$/.test(text)));
  const w = tokenize(text), days = w[w.findIndex((x, k) => /^\d+$/.test(x) && DAY_WORDS.has(w[k + 1] ?? ''))], id = first?.concept, place = p.places[0], numbers = p.numbers[0];
  const of = (lens: string) => chips.filter(c => c.concept === id && c.lens === lens).map(c => c.query), calendar = days ? byId.get('day_counter')!.literal[0] : undefined;
  const literal = [...new Set([calendar, ...on.slice(0, 3).filter(c => c.concept !== 'day_counter' && calendar && c.concept !== 'travel_depart').map(c => c.query), first?.query, ...(first?.photo ?? []), ...on.slice(1).map(c => c.query), typed?.query].filter((x): x is string => !!x))], feel = of('emotional'), meta = of('metaphor');
  const design = days ? `day counter 0 → ${days}` : first?.motion?.[0] ?? '';
  const queries = direction === 'emotional' ? [...feel, ...literal] : direction === 'cinematic' ? [...literal.slice(0, 1), ...meta, ...literal.slice(1)] : direction === 'graphic' ? [...(first?.drawing ?? []), ...literal] : literal;
  return {
    concept: id, purpose: /[?؟]\s*$/.test(text) ? 'question' : i === 0 ? 'hook' : id && TURN.has(id) ? i === n - 1 ? 'close' : 'turn' : i === n - 1 ? 'close' : numbers ? 'fact' : 'detail',
    shot: literal[0] ?? '', metaphor: (place ? meta[0]?.replace(place, '').trim() : meta[0]) ?? '', design, sfx: first?.sfx?.[0] ?? '', queries: [...new Set(queries)].slice(0, 3).map(q => place && direction === 'documentary' && !q.includes(place) ? `${q} ${place}` : q), camera: !id && !typed,
  };
}
