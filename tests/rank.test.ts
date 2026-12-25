import { describe, expect, it } from 'vitest';
import { coverage, offTopic, score, stem, STRONG } from '../src/rank';
import { facets } from '../src/facets';
import { judge } from '../src/semantic';
import type { Asset } from '../src/types';

let n = 0;
const a = (title: string, tags: string[] = [], about = ''): Asset => ({ id: 't' + n++, provider: 'commons', kind: 'video', title, tags, about, page: 'https://example.org', license: 'by' } as unknown as Asset);
/** The first title once the list has been ordered, whatever place the source gave it. */
const order = (w: Parameters<typeof score>[0], titles: string[]) => titles.map((t, i) => score(w, a(t), i)).sort((x, y) => y.score - x.score);
const first = (w: Parameters<typeof score>[0], titles: string[]) => order(w, titles)[0].asset.title;

describe('ranking on what titles say', () => {
  it('folds simple word endings', () => { expect(stem('houses')).toBe(stem('house')); expect(stem('stories')).toBe(stem('story')); expect(stem('bus')).toBe('bus'); });
  it('counts titles above tags and tags above prose', () => { const q = 'airport arrival'; expect(coverage(q, a('Airport arrival'))).toBeGreaterThan(coverage(q, a('Clip', ['airport arrival']))); expect(coverage(q, a('Clip', ['airport arrival']))).toBeGreaterThan(coverage(q, a('Clip', [], 'airport arrival'))); expect(coverage(q, a('Clip'))).toBe(0); });
  it('homecoming: an airport arrival beats military and game footage listed first', () => { const w = { query: 'airport arrival', also: ['family reunion'] }; expect(first(w, ['Harbor Patrol Blank-Fire Exercise', 'SuperTux Kart arrival', 'Airport arrival hall timelapse'])).toBe('Airport arrival hall timelapse'); expect(first(w, ['Harbor patrol homecoming exercise', 'Family reunion at home'])).toBe('Family reunion at home'); });
  it('house prices: a house for sale beats robberies and fires', () => { const r = order({ query: 'house for sale' }, ['Vicious robberies at a house', 'House fire', 'House for sale sign']); expect(r[0].asset.title).toBe('House for sale sign'); expect(r.filter(x => x.strong)).toHaveLength(1); });
  it('a title with only a general word is weak', () => expect(score({ query: 'house price' }, a('Gas prices rise'), 0).strong).toBe(false));
  it('stayed home: what was ruled out goes last', () => expect(offTopic({ query: 'home window', avoid: ['airport departure'] }, a('Airport departure from home'))).toBe(1));
  it('Agadir: the named place beats another coast', () => expect(first({ query: 'Agadir aerial' }, ['Aerial of Lisbon', 'Beach of Agadir aerial'])).toBe('Beach of Agadir aerial'));
  it('time flies: an hourglass beats a flying plane', () => expect(first({ query: 'hourglass', also: ['clock timelapse'] }, ['Plane flies over town', 'Hourglass running'])).toBe('Hourglass running'));
  it('asking for police or fire keeps police and fire', () => { expect(offTopic({ query: 'house fire' }, a('House fire'))).toBe(0); expect(score({ query: 'police patrol' }, a('Police patrol car'), 0).score).toBeGreaterThan(STRONG); });
  it('weak matches are kept, only marked', () => expect(order({ query: 'mosque' }, ['Untitled 1', 'Untitled 2'])).toHaveLength(2));
  it('a place that was typed must be there: Tunisia is not matched by a health clip', () => { const w = { query: 'Tunisia', placed: true }; expect(score(w, a('Blood pressure check'), 0).strong).toBe(false); expect(score(w, a('Sidi Bou Said', ['Tunisie']), 0).strong).toBe(true); expect(score({ query: 'Morocco 1960', placed: true }, a('Paris 1960 street'), 0).strong).toBe(false); });
  it('drone and aerial are the same request', () => expect(coverage('Agadir drone', a('Aerial view of Agadir'))).toBeGreaterThan(.95));
  it('quoted words must stand together', () => { expect(score({ query: '"red door"' }, a('Door painted red'), 0).strong).toBe(false); expect(score({ query: '"red door"' }, a('A red door in Fez'), 0).strong).toBe(true); });
});
describe('what the model is allowed to say', () => {
  it('is silent when nothing stands out, however high the raw scores are', () => { const usual = [.84, .80, .79, .81]; expect(judge([.85, .81, .80, .82], usual)).toEqual([]); const r = judge([.84, .80, .87, .81], usual); expect(r.map(x => x.i)).toEqual([2]); });
});
describe('related topics', () => {
  const pool = [a('Sidi Bou Said street', ['Tunisia', 'Sidi Bou Said']), a('Blue door, Sidi Bou Said', ['Files uploaded by X']), a('Djerba coast', ['Beaches of Tunisia', 'Djerba']), a('Hotel in Djerba', ['Djerba']), a('Map of Tunisia', ['Maps of Tunisia']), a('Port', ['CC-BY-SA-4.0'])];
  const f = facets('Tunisia', pool, true);
  it('come from the results, keep the subject and skip housekeeping words', () => { const l = f.map(x => x.label); expect(l).toEqual(expect.arrayContaining(['Sidi Bou Said', 'Djerba', 'Beaches', 'Map'])); expect(f.every(x => x.query.startsWith('Tunisia '))).toBe(true); expect(l.join(' ')).not.toMatch(/Files|CC-BY|Flag|Drone/); });
  it('nothing supports them: none are shown', () => expect(facets('Tunisia', [a('Port'), a('Street')], true)).toEqual([]));
});
it('real titles: a drone conference by an army is not aerial footage of Agadir, and a price chart beats Price House', () => {
  const w = { query: 'Agadir drone', placed: true }; expect(score(w, { ...a('African Lion 26 debuts inaugural drone academics', ['Agadir']), creator: 'U.S. Army photo' }, 0).off).toBe(true); expect(score(w, a('Aerial photograph of Agadir'), 5).strong).toBe(true); expect(score({ query: 'US Army drone' }, { ...a('Drone test'), creator: 'U.S. Army photo' }, 0).off).toBe(false);
  expect(score({ query: 'house prices' }, a('Brisbane house price graph'), 3).score).toBeGreaterThan(score({ query: 'house prices' }, a('Price House, Spartanburg'), 0).score);
});
it('a word read aloud is not a sound effect', () => { const s = { ...a('En-us-Ennahdha from Tunisia pronunciation (Voice of America)'), kind: 'sfx' as const }; expect(score({ query: 'Tunisia', placed: true }, s, 0).off).toBe(true); expect(score({ query: 'Tunisia pronunciation' }, s, 0).off).toBe(false); });
it('a site banner, a wiki conference or a long headline does not open a search for a country', () => {
  const w = { query: 'Tunisia', placed: true }, s = (t: string, at = 0) => score(w, a(t), at);
  expect(s('JOBS TUNISIA BLOGSPOT 1244').off).toBe(true); expect(score({ query: 'Tunisia logo' }, a('Tunisia logo'), 0).off).toBe(false); expect(score({ query: 'Agadir', placed: true }, a('Wiki Indaba 2023 - Welcoming Words', ['Agadir']), 0).off).toBe(true);
  expect(s('Kairouan, Tunisia', 1).score).toBeGreaterThan(s('Refugees from Libya Queue for Food at Tunisia Transit Camp').score);
});
