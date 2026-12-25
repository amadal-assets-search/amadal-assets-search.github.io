import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { thumbSize, view } from '../lib/prefs';
import { num, t } from '../lib/i18n';
import * as e from '../engine';
import { hamming, likeness } from '../lib/perceptual';
import type { Asset, Kind } from '../types';
import { FontTile, SoundCard, SoundRow, Tile } from './tile';

const useWidth = () => { const r = useRef<HTMLDivElement>(null), [w, set] = useState(0); useEffect(() => { const o = new ResizeObserver(x => set(Math.floor(x[0].contentRect.width))); o.observe(r.current!); return () => o.disconnect(); }, []); return [r, w] as const; };
/** Only what is near the screen is mounted; more is added as the person scrolls. */
function useWindow(total: number, step: number, reset: unknown) {
  const [n, set] = useState(step), r = useRef<HTMLDivElement>(null); useEffect(() => set(step), [reset]);
  useEffect(() => { const el = r.current; if (!el || n >= total) return; const o = new IntersectionObserver(x => x.some(i => i.isIntersecting) && set(m => m + step), { rootMargin: '900px' }); o.observe(el); return () => o.disconnect(); }, [n, total]);
  return [n, r] as const;
}
/** One place in the gallery. `set` holds a few icons shown together on one card. */
interface Entry { a: Asset; more: Asset[]; set?: Asset[] }
function nearGroups(items: Asset[]): Entry[] {
  const L = e.looksReady.value, out: Entry[] = [];
  for (const a of items) { const l = L.get(a.id), g = l && out.find(o => { const m = L.get(o.a.id); return m && hamming(l.hash, m.hash) <= 6 && likeness(l, m) > .86; }); if (g) g.more.push(a); else out.push({ a, more: [] }); }
  return out;
}
/** Photos of one series share an author and a title that differs only by its number. Three or more fold into the first. */
export const seriesOf = (a: Asset) => { const s = a.title.toLowerCase().replace(/\.[a-z0-9]{2,4}$/, '').replace(/[\d()[\]#_.,-]+/g, ' ').replace(/\s+/g, ' ').trim(); return a.creator && s.length > 3 && a.kind !== 'icon' && a.kind !== 'font' && !a.file ? `${a.kind}|${a.creator}|${s}` : ''; };
export function series(items: Asset[]): Entry[] {
  const n = new Map<string, number>(); items.forEach(a => { const k = seriesOf(a); if (k) n.set(k, (n.get(k) ?? 0) + 1); });
  const out: Entry[] = [], at = new Map<string, Entry>(); for (const a of items) { const k = seriesOf(a), had = k && n.get(k)! > 2 ? at.get(k) : undefined; if (had) had.more.push(a); else { const x = { a, more: [] as Asset[] }; out.push(x); if (k) at.set(k, x); } } return out;
}
/** Near duplicates fold into the first of them and unfold on request. */
function useEntries(items: Asset[]) {
  const [openG, setOpen] = useState<Set<string>>(new Set()), all = e.grouping.value ? nearGroups(items) : series(items);
  const flat = all.flatMap(x => openG.has(x.a.id) ? [x, ...x.more.map(a => ({ a, more: [] as Asset[] }))] : [x]);
  const badge = ({ a, more }: Entry) => more.length > 0 && <button type="button" class="dup" aria-expanded={openG.has(a.id)} aria-label={t('seriesN', { n: num(more.length), x: a.title })} onClick={() => { const s = new Set(openG); s.has(a.id) ? s.delete(a.id) : s.add(a.id); setOpen(s); }}>{openG.has(a.id) ? '−' : '+'}{num(more.length)}</button>;
  return [flat, badge] as const;
}

export const ratioOf = (a: Asset) => a.width && a.height ? Math.max(.56, Math.min(2.4, a.width / a.height)) : a.kind === 'video' || a.kind === 'motion' ? 16 / 9 : 4 / 3;
export interface Row { from: number; h: number; w: number[]; full: boolean }
/** Lays frames out in reading order, in rows filled by their real proportions: five to seven across on a wide screen, two on a phone. `size` is the person's own choice of height, 1 by default. */
export function filmRows(ratios: number[], width: number, gap = 12, compact = false, size = 1): Row[] {
  const out: Row[] = [], narrow = width < 620; let i = 0; const target = Math.max(narrow ? 84 : 96, (compact ? width * (narrow ? .2 : .095) : narrow ? width * .34 : Math.min(250, Math.max(150, width * .128))) * size);
  while (i < ratios.length) {
    let n = 0, sum = 0, h = Infinity;
    while (i + n < ratios.length && h > target) { sum += ratios[i + n]; n++; h = (width - gap * (n - 1)) / sum; }
    const full = h <= target; if (!full) h = i ? Math.min(target, out[out.length - 1].h) : target; h = Math.round(Math.min(h, 460));
    const w = ratios.slice(i, i + n).map(r => Math.floor(r * h)); if (full) w[n - 1] = width - gap * (n - 1) - w.slice(0, -1).reduce((x, y) => x + y, 0);
    out.push({ from: i, h, w, full }); i += n;
  }
  return out;
}
/** Cropping more than about 30% would hide what the shot is about, so such a frame is shown whole. */
export const crops = (ratio: number, box: number) => 1 - Math.min(ratio, box) / Math.max(ratio, box) > .3;

const isSound = (a: Asset) => a.kind === 'sfx' || a.kind === 'music';
const boxRatio = (x: Entry) => x.set ? 1.3 : isSound(x.a) ? 1.75 : ratioOf(x.a);
const Cell = ({ x, list, box }: { x: Entry; list: string; box?: { w: number; h: number } }) => x.set ? <div class="icl" style={box ? { height: box.h + 'px' } : { aspectRatio: '1.3' }}>{x.set.map(a => <Tile key={a.id} a={a} list={list} />)}</div> : isSound(x.a) ? <div style={box ? { height: box.h + 'px' } : { aspectRatio: '1.75' }}><SoundCard a={x.a} list={list} /></div> : <Tile a={x.a} list={list} box={box} whole={box && crops(ratioOf(x.a), box.w / box.h)} />;

function Rows({ flat, badge, list, compact }: { flat: Entry[]; badge: (x: Entry) => ComponentChildren; list: string; compact?: boolean }) {
  const [box, w] = useWidth(), [n, end] = useWindow(flat.length, 48, list), gap = compact || w < 620 ? 8 : 12, rows = w ? filmRows(flat.slice(0, n).map(boxRatio), w, gap, compact, thumbSize.value / 260) : [];
  return <><div ref={box} class={'filmrows' + (compact ? ' dense' : '')} style={{ gap: gap + 'px' }}>{rows.map(r => <div class="filmrow" key={flat[r.from].a.id} style={{ gap: gap + 'px' }}>{r.w.map((cw, i) => { const x = flat[r.from + i]; return <div class="cell" key={x.a.id} style={{ width: cw + 'px' }}><Cell x={x} list={list} box={{ w: cw, h: r.h }} />{badge(x)}</div>; })}</div>)}</div><div ref={end} /></>;
}
function Columns({ flat, badge, list }: { flat: Entry[]; badge: (x: Entry) => ComponentChildren; list: string }) {
  const [box, w] = useWidth(), cols = Math.max(2, Math.round((w + 12) / (Math.min(thumbSize.value, w / 2) + 12))) || 2, [n, end] = useWindow(flat.length, 48, list), hs = Array(cols).fill(0) as number[], columns: Entry[][] = Array.from({ length: cols }, () => []);
  flat.slice(0, n).forEach(x => { const i = hs.indexOf(Math.min(...hs)); columns[i].push(x); hs[i] += 1 / boxRatio(x) + .04; });
  return <><div ref={box} class="masonry">{w > 0 && columns.map((c, i) => <div class="col" key={i}>{c.map(x => <div class="cell" key={x.a.id}><Cell x={x} list={list} />{badge(x)}</div>)}</div>)}</div><div ref={end} /></>;
}
function Uniform({ flat, badge, list }: { flat: Entry[]; badge: (x: Entry) => ComponentChildren; list: string }) { const [box, w] = useWidth(), [n, end] = useWindow(flat.length, 36, list), cols = Math.max(2, Math.floor((w + 12) / (thumbSize.value + 12))), cw = Math.floor((w - 12 * (cols - 1)) / cols), h = Math.round(cw * .625); return <><div ref={box} class="grid" style={{ gridTemplateColumns: `repeat(${cols},minmax(0,1fr))` }}>{w > 0 && flat.slice(0, n).map(x => <div class="cell" key={x.a.id}><Cell x={x} list={list} box={{ w: cw, h }} />{badge(x)}</div>)}</div><div ref={end} /></>; }
function Gallery({ flat, badge, list }: { flat: Entry[]; badge: (x: Entry) => ComponentChildren; list: string }) { return view.value === 'masonry' ? <Columns flat={flat} badge={badge} list={list} /> : view.value === 'grid' ? <Uniform flat={flat} badge={badge} list={list} /> : <Rows flat={flat} badge={badge} list={list} compact={view.value === 'compact'} />; }
const Pictures = ({ items, list }: { items: Asset[]; list: string }) => { const [flat, badge] = useEntries(items); return <Gallery flat={flat} badge={badge} list={list} />; };

/** How the kinds take turns in the mixed gallery. A kind with nothing left is skipped. */
const TURN = 'I V I D I S V I C I V I D I I V I S I V'.split(' ');
export function weave(items: Asset[], icons: Asset[]): Entry[] {
  const all = series(items), q: Record<string, Entry[]> = { I: all.filter(x => x.a.kind === 'image'), V: all.filter(x => x.a.kind === 'video' || x.a.kind === 'motion'), D: all.filter(x => x.a.kind === 'illustration'), S: all.filter(x => isSound(x.a)), C: [] }, out: Entry[] = [];
  for (let i = 0; i + 3 <= icons.length && i < 12; i += 6) q.C.push({ a: icons[i], more: [], set: icons.slice(i, i + 6) });
  for (let i = 0; Object.values(q).some(l => l.length); i++) { const k = TURN[i % TURN.length], x = q[k].shift(); if (x) out.push(x); else if (!q.I.length && !q.V.length) { const o = ['D', 'S', 'C'].find(z => q[z].length); if (o) out.push(q[o].shift()!); } }
  return out;
}
/** Everything in one gallery. A place that is already on screen keeps its asset, and later answers join at the end. */
export function Mixed({ items, icons, list }: { items: Asset[]; icons: Asset[]; list: string }) {
  const [openG, setOpen] = useState<Set<string>>(new Set()), kept = useRef<string[]>([]), all = weave(items, icons), key = (x: Entry) => x.set ? 'set:' + x.set[0].id : x.a.id, by = new Map(all.map(x => [key(x), x]));
  const order = [...kept.current.filter(k => by.has(k)), ...all.map(key).filter(k => !kept.current.includes(k))]; useEffect(() => { kept.current = order; });
  const flat = order.map(k => by.get(k)!).flatMap(x => openG.has(x.a.id) ? [x, ...x.more.map(a => ({ a, more: [] as Asset[] }))] : [x]);
  const badge = ({ a, more }: Entry) => more.length > 0 && <button type="button" class="dup" aria-expanded={openG.has(a.id)} aria-label={t('seriesN', { n: num(more.length), x: a.title })} onClick={() => { const s = new Set(openG); s.has(a.id) ? s.delete(a.id) : s.add(a.id); setOpen(s); }}>{openG.has(a.id) ? '−' : '+'}{num(more.length)}</button>;
  return <Gallery flat={flat} badge={badge} list={list} />;
}
function Icons({ items, list }: { items: Asset[]; list: string }) { const [n, end] = useWindow(items.length, 120, list), dense = view.value === 'compact' ? .7 : 1; return <><div class="grid icons" style={{ '--w': Math.max(72, thumbSize.value * .42 * dense) + 'px' }}>{items.slice(0, n).map(a => <Tile key={a.id} a={a} list={list} />)}</div><div ref={end} /></>; }

export function AssetList({ kind, items, list = kind }: { kind: Kind; items: Asset[]; list?: string }) {
  const [n, end] = useWindow(items.length, 30, list);
  if (kind === 'sfx' || kind === 'music') return <><div class={'sounds' + (view.value === 'compact' ? ' dense' : '')}>{items.slice(0, n).map(a => <SoundRow key={a.id} a={a} list={list} />)}</div><div ref={end} /></>;
  if (kind === 'font') return <><div class="fontlist">{items.slice(0, n).map(a => <FontTile key={a.id} a={a} list={list} />)}</div><div ref={end} /></>;
  return kind === 'icon' ? <Icons items={items} list={list} /> : <Pictures items={items} list={list} />;
}
