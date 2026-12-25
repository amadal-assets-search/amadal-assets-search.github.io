import { useEffect, useRef, useState } from 'preact/hooks';
import { thumbSize, view } from '../lib/prefs';
import { num } from '../lib/i18n';
import * as e from '../engine';
import { hamming, likeness } from '../lib/perceptual';
import type { Asset, Kind } from '../types';
import { SoundRow, Tile } from './tile';

const useWidth = () => { const r = useRef<HTMLDivElement>(null), [w, set] = useState(0); useEffect(() => { const o = new ResizeObserver(x => set(Math.floor(x[0].contentRect.width))); o.observe(r.current!); return () => o.disconnect(); }, []); return [r, w] as const; };
/** Only what is near the screen is mounted; more is added as the person scrolls. */
function useWindow(total: number, step: number, reset: unknown) {
  const [n, set] = useState(step), r = useRef<HTMLDivElement>(null); useEffect(() => set(step), [reset]);
  useEffect(() => { const el = r.current; if (!el || n >= total) return; const o = new IntersectionObserver(x => x.some(i => i.isIntersecting) && set(m => m + step), { rootMargin: '900px' }); o.observe(el); return () => o.disconnect(); }, [n, total]);
  return [n, r] as const;
}
interface Entry { a: Asset; more: Asset[] }
function nearGroups(items: Asset[]): Entry[] {
  const L = e.looksReady.value, out: Entry[] = [];
  for (const a of items) { const l = L.get(a.id), g = l && out.find(o => { const m = L.get(o.a.id); return m && hamming(l.hash, m.hash) <= 6 && likeness(l, m) > .86; }); if (g) g.more.push(a); else out.push({ a, more: [] }); }
  return out;
}
/** Near duplicates fold into the first of them and unfold on request. */
function useEntries(items: Asset[]) {
  const [openG, setOpen] = useState<Set<string>>(new Set()), all = e.grouping.value ? nearGroups(items) : items.map(a => ({ a, more: [] as Asset[] }));
  const flat = all.flatMap(x => openG.has(x.a.id) ? [x, ...x.more.map(a => ({ a, more: [] as Asset[] }))] : [x]);
  const badge = ({ a, more }: Entry) => more.length > 0 && <button type="button" class="dup" aria-expanded={openG.has(a.id)} onClick={() => { const s = new Set(openG); s.has(a.id) ? s.delete(a.id) : s.add(a.id); setOpen(s); }}>{openG.has(a.id) ? '−' : '+'}{num(more.length)}</button>;
  return [flat, badge] as const;
}

export const ratioOf = (a: Asset) => a.width && a.height ? Math.max(.56, Math.min(2.4, a.width / a.height)) : a.kind === 'video' || a.kind === 'motion' ? 16 / 9 : 4 / 3;
export interface Row { from: number; h: number; w: number[]; full: boolean }
/** Lays frames out in reading order: an opening pair at about 58 to 42 when both are wide, then rows filled by their real proportions, about three across. */
export function filmRows(ratios: number[], width: number, gap = 12, compact = false): Row[] {
  const out: Row[] = [], narrow = width < 620; let i = 0;
  while (i < ratios.length) {
    if (!compact && !narrow && i === 0 && ratios.length > 1 && Math.min(ratios[0], ratios[1]) > 1.3) { const w = width - gap, a = Math.round(w * .58); out.push({ from: 0, h: Math.min(440, Math.round(width * .27)), w: [a, w - a], full: true }); i = 2; continue; }
    const target = compact ? width * (narrow ? .19 : .115) : narrow ? width * (i ? .34 : .62) : width * (i ? .212 : .3); let n = 0, sum = 0, h = Infinity;
    while (i + n < ratios.length && h > target) { sum += ratios[i + n]; n++; h = (width - gap * (n - 1)) / sum; }
    const full = h <= target; if (!full) h = i ? Math.min(target, out[out.length - 1].h) : target; h = Math.round(Math.min(h, 460));
    const w = ratios.slice(i, i + n).map(r => Math.floor(r * h)); if (full) w[n - 1] = width - gap * (n - 1) - w.slice(0, -1).reduce((x, y) => x + y, 0);
    out.push({ from: i, h, w, full }); i += n;
  }
  return out;
}
/** Cropping more than about 30% would hide what the shot is about, so such a frame is shown whole. */
export const crops = (ratio: number, box: number) => 1 - Math.min(ratio, box) / Math.max(ratio, box) > .3;

function Film({ items, list, compact }: { items: Asset[]; list: string; compact?: boolean }) {
  const [box, w] = useWidth(), [flat, badge] = useEntries(items), [n, end] = useWindow(flat.length, 48, list), gap = compact || w < 620 ? 8 : 12, rows = w ? filmRows(flat.slice(0, n).map(x => ratioOf(x.a)), w, gap, compact) : [];
  return <><div ref={box} class={'filmrows' + (compact ? ' dense' : '')} style={{ gap: gap + 'px' }}>{rows.map(r => <div class="filmrow" key={flat[r.from].a.id} style={{ gap: gap + 'px' }}>{r.w.map((cw, i) => { const x = flat[r.from + i]; return <div class="cell" key={x.a.id} style={{ width: cw + 'px' }}><Tile a={x.a} list={list} box={{ w: cw, h: r.h }} whole={crops(ratioOf(x.a), cw / r.h)} />{badge(x)}</div>; })}</div>)}</div><div ref={end} /></>;
}
function Masonry({ items, list }: { items: Asset[]; list: string }) {
  const [box, w] = useWidth(), [flat, badge] = useEntries(items), cols = Math.max(2, Math.floor((w + 12) / (Math.min(thumbSize.value, w / 2) + 12))) || 2, [n, end] = useWindow(flat.length, 48, list), hs = Array(cols).fill(0) as number[], columns: Entry[][] = Array.from({ length: cols }, () => []);
  flat.slice(0, n).forEach(x => { const i = hs.indexOf(Math.min(...hs)); columns[i].push(x); hs[i] += 1 / ratioOf(x.a) + .04; });
  return <><div ref={box} class="masonry">{w > 0 && columns.map((c, i) => <div class="col" key={i}>{c.map(x => <div class="cell" key={x.a.id}><Tile a={x.a} list={list} />{badge(x)}</div>)}</div>)}</div><div ref={end} /></>;
}
function Grid({ items, list, icon }: { items: Asset[]; list: string; icon?: boolean }) { const [n, end] = useWindow(items.length, icon ? 120 : 36, list), dense = view.value === 'compact' ? .7 : 1; return <><div class={'grid' + (icon ? ' icons' : '')} style={{ '--w': (icon ? Math.max(72, thumbSize.value * .42 * dense) : thumbSize.value) + 'px' }}>{items.slice(0, n).map(a => <Tile key={a.id} a={a} list={list} whole={!icon && crops(ratioOf(a), 16 / 9)} />)}</div><div ref={end} /></>; }

export function AssetList({ kind, items, list = kind }: { kind: Kind; items: Asset[]; list?: string }) {
  const [n, end] = useWindow(items.length, 30, list);
  if (kind === 'sfx' || kind === 'music') return <><div class={'sounds' + (view.value === 'compact' ? ' dense' : '')}>{items.slice(0, n).map(a => <SoundRow key={a.id} a={a} list={list} />)}</div><div ref={end} /></>;
  if (kind === 'icon') return <Grid items={items} list={list} icon />;
  return view.value !== 'grid' ? <Film items={items} list={list} compact={view.value === 'compact'} /> : kind === 'image' || kind === 'illustration' ? <Masonry items={items} list={list} /> : <Grid items={items} list={list} />;
}
