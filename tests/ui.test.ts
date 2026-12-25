import { describe, expect, it, vi } from 'vitest';
vi.hoisted(() => { const g = globalThis as Record<string, unknown>, box = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; }; const el = { dataset: {}, style: { setProperty() {} }, classList: { toggle() {} }, setAttribute() {} }; g.localStorage = box(); g.document ??= { documentElement: el, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, createElement: () => ({ ...el, canPlayType: () => '' }) }; g.matchMedia ??= () => ({ matches: false, addEventListener() {} }); g.addEventListener ??= () => {}; g.Audio ??= class { addEventListener() {} }; g.location ??= { hash: '', origin: '', pathname: '/', href: 'http://localhost/' }; });
const { crops, filmRows } = await import('../src/ui/gallery');
const { span } = await import('../src/selection');
const { isShareable } = await import('../src/ui/nav');
const { cell, shotList } = await import('../src/board');
const { closest, FLOOR } = await import('../src/pictures');

describe('film layout', () => {
  const ratios = [16 / 9, 16 / 9, 9 / 16, 1, 4 / 3, 2.4, 16 / 9, 3 / 2, 16 / 9, 1, 16 / 9];
  it.each([328, 720, 1024, 1500])('keeps every frame once, in order, inside %i px', w => { for (const compact of [false, true]) { const rows = filmRows(ratios, w, 12, compact); expect(rows.flatMap(r => r.w.map((_, i) => r.from + i))).toEqual(ratios.map((_, i) => i)); for (const r of rows) { const all = r.w.reduce((a, b) => a + b, 0) + 12 * (r.w.length - 1); expect(all).toBeLessThanOrEqual(w); if (r.full) expect(all).toBe(w); } } });
  it('opens with a pair at about 58 to 42', () => { const [r] = filmRows([16 / 9, 16 / 9, 1], 1500); expect(r.w).toHaveLength(2); expect(r.w[0] / 1488).toBeCloseTo(.58, 1); });
  it('shows a frame whole when cropping would lose more than about 30%', () => { expect(crops(9 / 16, 16 / 9)).toBe(true); expect(crops(16 / 9, 3 / 2)).toBe(false); });
});
it('a range runs either way and copes with a missing end', () => { const l = ['a', 'b', 'c', 'd']; expect(span(l, 'd', 'b')).toEqual(['b', 'c', 'd']); expect(span(l, 'x', 'b')).toEqual(['b']); expect(span(l, 'a', 'x')).toEqual([]); });
it('only short keywords may appear in the address', () => { expect(isShareable('Morocco drone')).toBe(true); for (const q of ['ضياع الوقت', 'I came back home after 193 days', 'He left. She cried.', 'x'.repeat(61)]) expect(isShareable(q)).toBe(false); });
describe('shot list', () => {
  it('quotes, and disarms formulas', () => { expect(cell('=1+1')).toBe("'=1+1"); expect(cell('@x')).toBe("'@x"); expect(cell('a "b", c')).toBe('"a ""b"", c"'); expect(cell(undefined)).toBe(''); });
  it('writes the exact moments it was given and nothing where none was set', () => { const asset = { id: '1', provider: 'commons', kind: 'video', title: 'Beach', page: 'https://example.org/1', license: 'by', tags: [] } as never; const x = shotList([{ scene: 1, order: 1, text: 'مشهد', note: '', status: 'chosen', asset, in: 1.25, out: 4 }, { scene: 1, order: 2, text: '', note: '', status: 'candidate', asset }]); expect(x.startsWith('\ufeff')).toBe(true); expect(x).toContain('مشهد'); expect(x).toMatch(/1\.25/); expect(x.trim().split(/\r?\n/)).toHaveLength(3); });
});
it('picture search: best moment per file, nothing under the floor', () => { const v = (s: number) => new Float32Array([s, Math.sqrt(1 - s * s)]), f = (id: string, kind: string) => ({ id, kind }) as never, ix = new Map([['v', { v: [v(.2), v(.3)], t: [1, 9] }], ['i', { v: [v(.26)], t: [0] }], ['n', { v: [v(FLOOR - .02)], t: [0] }]]); const r = closest(new Float32Array([1, 0]), ix, [f('n', 'image'), f('i', 'image'), f('v', 'video'), f('z', 'image')]); expect(r.map(h => [h.a.id, h.t])).toEqual([['v', 9], ['i', undefined]]); });
