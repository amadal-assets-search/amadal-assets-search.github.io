import { describe, expect, it } from 'vitest';
import { propose, segment } from '../src/nlp/segment';
import { align, estimate, pauses } from '../src/voice';

const SCRIPT = 'بعد 193 يوم من السفر دوزت فيهم خمس دول، رجعت للمغرب. شحال صرفت وشحال ربحت من اليوتيوب؟ واليوم كنبدأ من تحت الصفر.';
describe('from a script to scenes', () => {
  const s = segment(SCRIPT), ideas = s.map((x, i) => propose(x, i, s.length)), all = JSON.stringify(ideas);
  it('keeps every word', () => expect(s.join(' ')).toBe(SCRIPT));
  it('finds the counter, the route, the arrival, the money question and the new start', () => { expect(s).toHaveLength(4); expect(ideas[0].design).toContain('193'); expect(ideas[0].queries.join(' ')).toMatch(/calendar.*map/); expect(ideas[1].shot).toMatch(/arrival/); expect(ideas[2]).toMatchObject({ concept: 'cost_income', purpose: 'question', design: 'two bars compared' }); expect(ideas[3]).toMatchObject({ concept: 'new_start', purpose: 'close' }); });
  it('invents no bankruptcy, no amounts and no country', () => { expect(all).not.toMatch(/bankrupt|empty wallet|debt|broke\b/i); expect(all.replace('193', '')).not.toMatch(/\d{2,}|[$€]/); expect(all.replace(/Morocco/g, '')).not.toMatch(/Spain|France|Turkey|Thailand|Vietnam|Egypt/); });
  it('stays on the speaker when there is nothing to show, and joins leftovers', () => { expect(propose('So, here is the thing.', 1, 3).camera).toBe(true); expect(segment('It was hard. Really hard.')).toEqual(['It was hard. Really hard.']); });
});
describe('timing', () => {
  const heard = (l: [string, number][]) => l.map(([text, start]) => ({ text, start, end: start + .4 }));
  it('is measured where the words were heard and estimated between', () => { const r = align(['the plane lands today', 'xx yy zz', 'my mother opens the door'], heard([['the', 1], ['plain', 1.5], ['lands', 2], ['today', 2.5], ['mumble', 4], ['my', 6], ['mother', 6.4], ['opens', 7], ['the', 7.4], ['door', 8]]), 9); expect(r.map(x => x.timed)).toEqual(['measured', 'estimated', 'measured']); expect(r[0]).toMatchObject({ start: 1, end: 2.9 }); expect(r[1].start).toBe(2.9); expect(r[1].end).toBeLessThanOrEqual(6); expect(r[2]).toMatchObject({ start: 6, end: 8.4 }); });
  it('nothing recognised means nothing is called measured', () => expect(align(['a b c', 'd e f'], heard([['zzzz', 1]]), 6).every(x => x.timed === 'estimated')).toBe(true));
  it('finds a real pause and moves an estimate to it', () => { const x = new Float32Array(16000 * 6).map((_, i) => i > 16000 * 2.6 && i < 16000 * 3.2 ? 0 : Math.sin(i / 9) * .5), q = pauses(x); expect(q).toHaveLength(1); expect(q[0]).toBeCloseTo(2.9, 1); const e = estimate(['one two three four', 'one two three four'], 6, q); expect(e[0].end).toBeCloseTo(2.9, 1); expect(e[1].end).toBe(6); expect(e.every(t => t.timed === 'estimated')).toBe(true); });
});
