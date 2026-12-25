import { describe, expect, it } from 'vitest';
import { plan, splitScript, topConcepts, wider } from '../src/nlp/plan';
import { normalize } from '../src/nlp/normalize';
import holdout from './holdout.json';
const p = (t: string) => plan(t, { lang: 'en' });
const active = (t: string) => p(t).chips.filter(c => c.active).map(c => c.query);

describe('normalisation', () => {
  it('folds alef, tashkeel, digits and accents', () => { expect(normalize('أَكَادِير')).toBe('اكادير'); expect(normalize('١٩٣')).toBe('193'); expect(normalize('médecin')).toBe('medecin'); });
});
describe('brief examples', () => {
  it('travel, return to Morocco, starting below zero', () => {
    const r = p('بعد 193 يوم من السفر رجعت للمغرب وبديت من تحت الصفر'), t = r.chips.map(c => c.concept);
    expect(r.places).toContain('Morocco'); expect(r.numbers).toEqual(['193']);
    expect(topConcepts(r, 4)).toEqual(expect.arrayContaining(['homecoming', 'new_start']));
    expect(t).toContain('day_counter'); expect(t).not.toContain('no_money'); expect(t).not.toContain('sadness');
    expect(r.chips.some(c => c.label.includes('193'))).toBe(true);
  });
  it('wasted time', () => { const r = p('ضياع الوقت'); expect(topConcepts(r)[0]).toBe('time_waste'); expect(active('ضياع الوقت')[0]).toBe('hourglass'); });
  it('did not travel, stayed home', () => { const r = p('ما سافرتش وبقيت فالدار'); expect(topConcepts(r)[0]).toBe('home'); expect(r.excluded).toContain('travel_depart'); expect(topConcepts(r)).not.toContain('travel_depart'); });
});
describe('smoke queries', () => {
  it.each([
    ['Morocco drone', 'Morocco aerial'], ['أكادير بالدرون', 'Agadir aerial'],
  ])('%s', (q, want) => expect(active(q)).toContain(want));
  it('what was typed is asked for first', () => { expect(active('Morocco drone')[0]).toBe('Morocco drone'); expect(active('Agadir drone')[0]).toBe('Agadir drone'); });
  it.each([
    ['غلات علينا الديور', 'property_price'], ['طار ليا الوقت', 'time_waste'], ['معنديش باش نخلص', 'no_money'], ['rje3t men zero', 'new_start'],
    ['consultation chez le médecin', 'doctor'], ['مسجد بجانب البحر', 'mosque'],
  ])('%s', (q, id) => expect(topConcepts(p(q))).toContain(id));
  it('mosque by the sea keeps both ideas', () => expect(topConcepts(p('مسجد بجانب البحر'))).toEqual(expect.arrayContaining(['mosque', 'sea'])));
  it('unknown Arabic is searched as typed and asks for a keyword, without guessing an idea', () => { const r = p('الزعبوط ديال الخنفور'); expect(r.uncertain).toBe(true); expect(r.chips.filter(c => c.active).map(c => c.query)).toEqual(['الزعبوط ديال الخنفور']); expect(r.chips.some(c => c.unknown)).toBe(true); });
  it('unknown Latin text passes through as typed', () => expect(active('Zaha Hadid')).toEqual(['Zaha Hadid']));
  it('typo', () => expect(topConcepts(p('airprot'))).toContain('travel_depart'));
  it('negation in French and English', () => { expect(p("je ne voyage pas").excluded).toContain('travel_depart'); expect(p('without money').excluded.concat(topConcepts(p('without money')))).toContain('money'); });
});
it('splits scripts', () => expect(splitScript('جملة أولى. جملة ثانية؟\nPhrase trois!')).toHaveLength(3));
it('lexical planning stays under 100 ms', () => { const t = performance.now(); for (let i = 0; i < 20; i++) p('بعد 193 يوم من السفر رجعت للمغرب وبديت من تحت الصفر'); expect((performance.now() - t) / 20).toBeLessThan(100); });
it('reports held-out top-three usefulness', () => {
  const miss = (holdout.cases as [string, string[]][]).filter(([q, ok]) => !topConcepts(p(q)).some(c => ok.includes(c)));
  console.log(`dictionary only: ${holdout.cases.length - miss.length}/${holdout.cases.length}`, miss.map(([q]) => `${q} → ${topConcepts(p(q))}`));
  expect(holdout.cases).toHaveLength(30);
});

/** The queries the site must get right, checked on what would be sent. */
describe('acceptance queries', () => {
  const all = (q: string) => p(q).chips.filter(c => !c.negated).map(c => c.query).join(' | '), health = /blood|heart|doctor|hospital|medic|pill/i;
  it.each(['Tunisia', 'Tunisie', 'تونس'])('%s stays the country', q => { const on = active(q); expect(on.some(x => /tunisi|تونس/i.test(x))).toBe(true); expect(on.join(' ')).not.toMatch(/newspaper|berber|arrest/i); expect(all(q)).not.toMatch(health); });
  it('every spelling reaches the same place, and the city is not the country', () => { expect(active('تونس')).toContain('Tunisia'); expect(active('Tunisie')).toContain('Tunisia'); expect(active('Tunis')).not.toContain('Tunisia'); });
  it.each(['Hassan II Mosque', 'Vietnam Muslim village', 'Cristiano Ronaldo', 'Morocco 1960', 'blank notebook', 'Zubarev Lintok', 'New Zealand mountains', 'Marrakech souk at night', 'match report'])('%s is asked for whole', q => expect(active(q)[0]).toBe(q));
  it('nothing falls back to a phrase that lost its subject', () => { for (const q of ['blank notebook', 'house prices', 'Morocco 1960', 'New Zealand mountains']) for (const c of p(q).chips) for (const alt of c.active ? c.alts ?? [] : []) expect(['blank', 'house', 'prices', '1960', 'zealand mountains', 'mountains']).not.toContain(alt.toLowerCase()); });
  it('staying home never offers an airport', () => expect(all('ما سافرتش وبقيت فالدار')).not.toMatch(/airport|airplane|passport|luggage|suitcase/i));
  it('house prices bring no crime and no medicine', () => { for (const q of ['غلات علينا الديور', 'house prices']) expect(all(q)).not.toMatch(/robber|arrest|crime|police|pill|medic|pharmac/i); expect(active('غلات علينا الديور').join(' ')).toMatch(/house|real estate|property|rent/i); });
  it('time flies in Darija is about time', () => expect(active('طار ليا الوقت').join(' ')).toMatch(/hourglass|clock|time/i));
  it('a guess from the language model cannot switch itself on for a short search, or take the typed words away', () => {
    const semantic = [{ id: 'heart_health', score: .09, sure: true }, { id: 'news', score: .08, sure: true }];
    for (const q of ['Tunisia', 'تونس', 'Cristiano Ronaldo', 'blank notebook']) { const r = plan(q, { lang: 'en', semantic }); expect(r.chips.filter(c => c.active).map(c => c.query)).toEqual(active(q)); expect(r.chips.some(c => c.concept === 'heart_health')).toBe(false); }
  });
});
it('a drone search with nothing clear asks wider without losing the shot or the town', () => {
  expect(wider('Agadir drone').map(x => x.q)).toEqual(['Agadir aerial', 'Morocco drone', 'Agadir']); expect(wider('Agadir drone').map(x => x.whole)).toEqual([true, false, false]);
  expect(wider('Agadir beach')).toEqual([]); expect(wider('"Agadir drone"')).toEqual([]);
});
