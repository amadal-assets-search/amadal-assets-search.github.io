import { describe, expect, it } from 'vitest';
import { coverage, offTopic, score, shorter, stem, STRONG } from '../src/rank';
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
  it('never widens to a phrase that lost its subject', () => { expect(shorter('Homecoming in Morocco')).toBeUndefined(); expect(shorter('blank notebook')).toBeUndefined(); expect(shorter('old city street')).toBe('city street'); });
  it('weak matches are kept, only marked', () => expect(order({ query: 'mosque' }, ['Untitled 1', 'Untitled 2'])).toHaveLength(2));
});
