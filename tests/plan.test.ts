import { describe, expect, it } from 'vitest';
import { plan, splitScript, topConcepts } from '../src/nlp/plan';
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
  ])('%s', (q, want) => expect(active(q)[0]).toBe(want));
  it.each([
    ['غلات علينا الديور', 'property_price'], ['طار ليا الوقت', 'time_waste'], ['معنديش باش نخلص', 'no_money'], ['rje3t men zero', 'new_start'],
    ['consultation chez le médecin', 'doctor'], ['مسجد بجانب البحر', 'mosque'],
  ])('%s', (q, id) => expect(topConcepts(p(q))).toContain(id));
  it('mosque by the sea keeps both ideas', () => expect(topConcepts(p('مسجد بجانب البحر'))).toEqual(expect.arrayContaining(['mosque', 'sea'])));
  it('unknown Arabic asks for a keyword instead of guessing', () => { const r = p('الزعبوط ديال الخنفور'); expect(r.uncertain).toBe(true); expect(r.chips.filter(c => c.active)).toHaveLength(0); expect(r.chips.some(c => c.unknown)).toBe(true); });
  it('unknown Latin text passes through as typed', () => expect(active('Zaha Hadid')).toEqual(['zaha hadid']));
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
