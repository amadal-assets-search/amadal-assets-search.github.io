import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { clientMode, localOnly, personal, thumbSize, visualStyle } from '../lib/prefs';
import { num, t, type Key } from '../lib/i18n';
import * as e from '../engine';
import { COLORS, hamming, likeness, videoLooks } from '../lib/perceptual';
import { backend } from '../providers/backend';
import { LINKS } from '../providers/links';
import { canPickFolder, clearLocal, fromInput, localFiles, localUrl, pickFolder } from '../providers/local';
import { normalize } from '../nlp/normalize';
import { replacing } from '../board';
import type { Asset, Chip, Kind, Lens, Tab } from '../types';
import { go, open } from './nav';
import { SoundRow, Tile } from './tile';
import { Icon, IconBtn, Seg, toast } from './bits';

const TABS: Tab[] = ['all', 'video', 'image', 'icon', 'illustration', 'sfx', 'music', 'motion', 'local'];
export const tabName = (k: Tab) => k === 'local' ? t('localTab') : t(k as Key);

/* ---------- ideas ---------- */
const LENSES: Lens[] = ['literal', 'similar', 'emotional', 'metaphor'];
function ChipView({ c }: { c: Chip }) {
  const [edit, setEdit] = useState(false), [v, set] = useState(c.query), [keep, setKeep] = useState(false), all = e.chips.value;
  const swap = (n: Chip) => e.setChips(all.map(x => x.key === c.key ? n : x));
  if (c.negated) return <span class="chip neg" title={t('from', { x: c.why })}><Icon n="eye-off" s={15} /><s>{c.label}</s><small>{t('avoided')}</small></span>;
  if (c.unknown || edit) return <form class="chip edit" onSubmit={ev => {
    ev.preventDefault(); const q = v.trim(); if (!q) return; setEdit(false);
    if (keep && c.unknown && c.why) personal.value = { ...personal.value, [normalize(c.why.split(' ')[0])]: q };
    swap({ ...c, key: c.key === 'new' ? 'own:' + q : c.key, query: q, label: c.unknown || c.lens !== 'literal' ? q : c.label, active: true, unknown: false, icons: undefined, sfx: undefined, music: undefined, motion: undefined });
  }}>
    {c.unknown && c.label && <span class="ask">{t('unknownAsk', { x: c.label })}</span>}
    <input value={v} dir="auto" onInput={ev => set(ev.currentTarget.value)} aria-label={t('edit')} autoFocus={edit} onKeyDown={ev => { if (ev.key === 'Escape') { ev.stopPropagation(); setEdit(false); } }} />
    {c.unknown && c.why && <label class="tick"><input type="checkbox" checked={keep} onChange={ev => setKeep(ev.currentTarget.checked)} />{t('remember')}</label>}
    <button class="ib" aria-label={t('search')}><Icon n="check" s={18} /></button>
  </form>;
  return <span class={'chip idea ' + c.lens + (c.active ? ' on' : '')}>
    <button type="button" aria-pressed={c.active} title={t('from', { x: c.why }) + ' → ' + c.query} onClick={() => swap({ ...c, active: !c.active })}>{c.active && <Icon n="check" s={15} />}{c.label}</button>
    {c.active && <><button type="button" class="mini" aria-label={`${t('edit')}: ${c.label}`} title={t('edit')} onClick={() => { set(c.query); setEdit(true); }}><Icon n="pencil" s={15} /></button>
      <button type="button" class="mini" aria-label={`${t('remove')}: ${c.label}`} title={t('remove')} onClick={() => e.setChips(all.filter(x => x.key !== c.key))}><Icon n="x" s={15} /></button></>}
  </span>;
}
function Ideas() {
  const all = e.chips.value, [lens, setLens] = useState<Lens>('literal'), has = LENSES.filter(l => all.some(c => c.lens === l && !c.negated)), sent = e.outbound.value;
  useEffect(() => setLens('literal'), [e.currentPlan.value]); if (!all.length && !sent.length) return null;
  const main = all.filter(c => c.active || c.negated || c.unknown || c.lens === lens);
  return <section class="ideas" aria-label={t('ideas')}>
    {all.length > 0 && <div class="row"><div class="chips">{main.map(c => <ChipView key={c.key} c={c} />)}
      <button type="button" class="chip add" onClick={() => { e.chips.value = [...all.filter(c => c.key !== 'new'), { key: 'new', label: '', query: '', why: '', lens: 'literal', active: false, unknown: true }]; }}><Icon n="plus" s={15} />{t('addKeyword')}</button>
      {e.undoStack.value.length > 0 && <button type="button" class="chip add" onClick={e.undoChips}><Icon n="arrow-back-up" s={15} />{t('undo')}</button>}</div>
      {has.length > 1 && <Seg label={t('ideas')} value={lens} options={has.map(l => [l, t(l)])} onChange={setLens} />}</div>}
    <p class="sent">{localOnly.value || !sent.length ? t('nothingSent') : <>{t('sent')}: {sent.map((s, i) => <><bdi><code>{s}</code></bdi>{i < sent.length - 1 ? ' ' : ''}</>)}</>}</p>
    {e.isArabicQuick.value && <p class="hint"><Icon n="bulb" s={16} />{t('arabicQuick')}</p>}
  </section>;
}

/* ---------- filters ---------- */
const Sel = ({ label, value, set, opts }: { label: string; value: string; set: (v: string) => void; opts: [string, string][] }) => <label class={'sel' + (value && value !== 'relevance' ? ' on' : '')}><span>{label}</span><select value={value} onChange={ev => set(ev.currentTarget.value)}>{opts.map(([v, l]) => <option value={v}>{l}</option>)}</select></label>;
function Filters({ kind }: { kind: Tab }) {
  const f = e.filters.value, refetch = new Set(['provider', 'orientation', 'size', 'style', 'license', 'ext', 'sort']);
  const set = (k: keyof typeof f) => (v: string) => { e.filters.value = { ...f, [k]: v }; if (refetch.has(k)) e.fetchResults(); };
  const pic = kind === 'image' || kind === 'illustration', av = kind === 'video' || kind === 'motion', snd = kind === 'sfx' || kind === 'music', provs = e.PROVIDERS.filter(p => p.ready() && (kind === 'all' || p.kinds.includes(kind as Kind)));
  const any: [string, string] = ['', t('any')], dirty = JSON.stringify(f) !== JSON.stringify(e.NO_FILTERS), canNew = provs.some(p => p.can.newest && p.id !== 'local') && kind !== 'all';
  return <div class="filters" role="group" aria-label={t('filters')}>
    {provs.length > 1 && <Sel label={t('provider')} value={f.provider} set={set('provider')} opts={[['', t('anyProvider')], ...provs.map(p => [p.id, p.id === 'local' ? t('localTab') : p.name] as [string, string])]} />}
    {(pic || av || kind === 'all') && <Sel label={t('orientation')} value={f.orientation} set={set('orientation')} opts={[any, ['wide', t('wide')], ['tall', t('tall')], ['square', t('square')]]} />}
    {(pic || av) && <Sel label={t('size')} value={f.size} set={set('size')} opts={[any, ['large', t('large')]]} />}
    {(av || snd) && <Sel label={t('duration')} value={f.duration} set={set('duration')} opts={[any, ['short', t('short')], ['medium', t('medium')], ['long', t('long')]]} />}
    {(pic || av) && <Sel label={t('color')} value={f.color} set={set('color')} opts={[any, ...COLORS.map(([c]) => [c, COLOR[c][{ ar: 0, fr: 1, en: 2 }[document.documentElement.lang as 'ar'] ?? 2]] as [string, string])]} />}
    {kind === 'icon' && <Sel label={t('style')} value={f.style} set={set('style')} opts={[any, ['outline', t('outline')], ['filled', t('filled')]]} />}
    {kind !== 'icon' && kind !== 'local' && <Sel label={t('license')} value={f.license} set={set('license')} opts={[any, ['cc0', t('lCc0')], ['by', t('lBy')], ...(clientMode.value ? [] : [['sa', t('lSa')], ['nc', t('lNc')]] as [string, string][])]} />}
    {(pic || av || snd) && <Sel label={t('fileType')} value={f.ext} set={set('ext')} opts={[any, ...(pic ? ['jpg', 'png', 'svg', 'gif'] : av ? ['webm', 'ogg'] : ['mp3', 'wav', 'ogg', 'flac']).map(x => [x, x.toUpperCase()] as [string, string])]} />}
    {canNew && <Sel label={t('sort')} value={f.sort} set={set('sort')} opts={[['relevance', t('relevance')], ['newest', t('newest')]]} />}
    {pic && <button type="button" class="chip" aria-pressed={e.grouping.value} onClick={() => (e.grouping.value = !e.grouping.value)}><Icon n="copy" s={15} />{t('group')}</button>}
    {dirty && <button type="button" class="link" onClick={() => { e.filters.value = e.NO_FILTERS; e.fetchResults(); }}>{t('clearFilters')}</button>}
  </div>;
}
const COLOR: Record<string, [string, string, string]> = { red: ['أحمر', 'Rouge', 'Red'], orange: ['برتقالي', 'Orange', 'Orange'], yellow: ['أصفر', 'Jaune', 'Yellow'], green: ['أخضر', 'Vert', 'Green'], cyan: ['سماوي', 'Cyan', 'Cyan'], blue: ['أزرق', 'Bleu', 'Blue'], purple: ['بنفسجي', 'Violet', 'Purple'], pink: ['وردي', 'Rose', 'Pink'], brown: ['بني', 'Marron', 'Brown'], white: ['أبيض', 'Blanc', 'White'], gray: ['رمادي', 'Gris', 'Grey'], black: ['أسود', 'Noir', 'Black'] };

/* ---------- lists ---------- */
const useWidth = () => { const r = useRef<HTMLDivElement>(null), [w, set] = useState(0); useEffect(() => { const o = new ResizeObserver(x => set(Math.round(x[0].contentRect.width))); o.observe(r.current!); return () => o.disconnect(); }, []); return [r, w] as const; };
/** Only what is near the screen is mounted; more is added as the person scrolls. */
function useWindow(total: number, step: number, reset: unknown) {
  const [n, set] = useState(step), r = useRef<HTMLDivElement>(null); useEffect(() => set(step), [reset]);
  useEffect(() => { const el = r.current; if (!el || n >= total) return; const o = new IntersectionObserver(x => x.some(i => i.isIntersecting) && set(m => m + step), { rootMargin: '900px' }); o.observe(el); return () => o.disconnect(); }, [n, total]);
  return [n, r] as const;
}
function nearGroups(items: Asset[]): { a: Asset; more: Asset[] }[] {
  const L = e.looksReady.value, out: { a: Asset; more: Asset[] }[] = [];
  for (const a of items) { const l = L.get(a.id), g = l && out.find(o => { const m = L.get(o.a.id); return m && hamming(l.hash, m.hash) <= 6 && likeness(l, m) > .86; }); if (g) g.more.push(a); else out.push({ a, more: [] }); }
  return out;
}
function Masonry({ items, list }: { items: Asset[]; list: string }) {
  const [box, w] = useWidth(), [openG, setOpen] = useState<Set<string>>(new Set()), cols = Math.max(2, Math.floor((w + 12) / (Math.min(thumbSize.value, w / 2) + 12))) || 2;
  const entries = e.grouping.value ? nearGroups(items) : items.map(a => ({ a, more: [] as Asset[] })), flat = entries.flatMap(x => openG.has(x.a.id) ? [x, ...x.more.map(a => ({ a, more: [] as Asset[] }))] : [x]);
  const [n, end] = useWindow(flat.length, 48, list), hs = Array(cols).fill(0) as number[], columns: typeof flat[] = Array.from({ length: cols }, () => []);
  flat.slice(0, n).forEach(x => { const i = hs.indexOf(Math.min(...hs)); columns[i].push(x); hs[i] += 1 / Math.max(.5, Math.min(2.4, x.a.width && x.a.height ? x.a.width / x.a.height : 4 / 3)) + .2; });
  return <><div ref={box} class="masonry">{w > 0 && columns.map((c, i) => <div class="col" key={i}>{c.map(({ a, more }) => <div class="cell" key={a.id}><Tile a={a} list={list} />{more.length > 0 && <button type="button" class="dup" aria-expanded={openG.has(a.id)} onClick={() => { const s = new Set(openG); s.has(a.id) ? s.delete(a.id) : s.add(a.id); setOpen(s); }}>{openG.has(a.id) ? '−' : '+'}{num(more.length)}</button>}</div>)}</div>)}</div><div ref={end} /></>;
}
function Grid({ items, list, icon }: { items: Asset[]; list: string; icon?: boolean }) { const [n, end] = useWindow(items.length, icon ? 120 : 36, list); return <><div class={'grid' + (icon ? ' icons' : '')} style={{ '--w': (icon ? Math.max(84, thumbSize.value * .42) : thumbSize.value) + 'px' }}>{items.slice(0, n).map(a => <Tile key={a.id} a={a} list={list} />)}</div><div ref={end} /></>; }
export function AssetList({ kind, items, list = kind }: { kind: Kind; items: Asset[]; list?: string }) {
  const [n, end] = useWindow(items.length, 30, list);
  if (kind === 'sfx' || kind === 'music') return <><div class="sounds">{items.slice(0, n).map(a => <SoundRow key={a.id} a={a} />)}</div><div ref={end} /></>;
  return kind === 'image' || kind === 'illustration' ? <Masonry items={items} list={list} /> : <Grid items={items} list={list} icon={kind === 'icon'} />;
}

/* ---------- states ---------- */
function Fails({ g }: { g: e.Group }) {
  const [now, tick] = useState(Date.now()); useEffect(() => { if (!g.fails.some(f => f.retryAt)) return; const i = setInterval(() => tick(Date.now()), 1000); return () => clearInterval(i); }, [g.fails]);
  if (!g.fails.length) return null;
  return <div class="note warn" role="status">{g.fails.map(f => { const p = e.providerName(f.provider), s = f.retryAt ? Math.max(0, Math.ceil((f.retryAt - now) / 1000)) : 0; return <span><Icon n={f.kind === 'offline' ? 'wifi-off' : 'alert-triangle'} s={17} />{f.kind === 'quota' ? f.retryAt && s < 600 ? t('eQuota', { p, s }) : t('eQuotaLong', { p }) : f.kind === 'offline' ? t('eOffline') : f.kind === 'auth' ? t('eAuth', { p }) : t('eFailed', { p })}</span>; })}<button type="button" class="link" onClick={() => e.fetchResults()}>{t('retry')}</button></div>;
}
const Notes = ({ g }: { g: e.Group }) => <>{[...new Map(g.notes.map(n => [n.from, n])).values()].map(n => <p class="note"><bdi>{t('broadened', { x: n.from, y: n.to })}</bdi></p>)}</>;
const Skeleton = ({ kind }: { kind: Kind }) => kind === 'sfx' || kind === 'music' ? <div class="sounds">{Array.from({ length: 5 }, () => <div class="srow sk" />)}</div> : <div class={'grid' + (kind === 'icon' ? ' icons' : '')} style={{ '--w': (kind === 'icon' ? Math.max(84, thumbSize.value * .42) : thumbSize.value) + 'px' }}>{Array.from({ length: kind === 'icon' ? 10 : 6 }, () => <div class="sk" style={{ aspectRatio: kind === 'icon' ? '1' : '16/10' }} />)}</div>;

export function Elsewhere({ kind }: { kind?: Kind }) {
  const q = e.askFor(kind ?? 'video')[0] ?? '', ks: Kind[] = kind ? [kind] : ['video', 'image', 'music']; if (!q) return null; const b = backend.value;
  const locked = [['freesound', 'Freesound', ['sfx', 'music']], ['pixabay', 'Pixabay', ['image', 'illustration', 'video']]].filter(([, , k]) => ks.some(x => (k as Kind[]).includes(x))) as [string, string, Kind[]][];
  return <aside class="else"><h3>{t('elsewhere')}</h3><p>{t('elsewhereNote')}</p><div class="chips">{LINKS.filter(l => l.kinds.some(k => ks.includes(k))).map(l => <a class="chip" href={l.url(encodeURIComponent(q))} target="_blank" rel="noopener noreferrer">{l.name}<Icon n="external-link" s={14} /></a>)}</div>
    {b.state !== 'signed-in' && <p>{b.state === 'signed-out' ? <a href="#/settings">{t('signInP', { p: locked.map(l => l[1]).join(', ') })}</a> : locked.map(([, n]) => t('notConnected', { p: n })).join(' ')}</p>}</aside>;
}
function Section({ kind, limit, children }: { kind: Kind; limit?: number; children?: ComponentChildren }) {
  const g = e.groups.value[kind], f = e.filters.value, items = useMemo(() => e.visible(g.items), [g.items, f, e.looksReady.value, e.reference.value, e.rejected.value, clientMode.value]), needLook = (f.color || e.reference.value || e.grouping.value) && kind !== 'icon' && kind !== 'sfx' && kind !== 'music';
  useEffect(() => { if (needLook) e.ensureLooks(g.items); }, [needLook, g.items]);
  const shown = limit ? items.slice(0, limit) : items, busy = g.pending > 0;
  if (limit && !busy && !shown.length && !g.fails.length) return null;
  return <section class="group" aria-busy={busy}>
    <header>{limit ? <h2>{tabName(kind)}</h2> : <p class="count" role="status">{busy && !items.length ? t('loading') : g.total !== undefined && g.total > items.length && items.length === g.items.length ? t('ofTotal', { n: num(items.length), t: num(g.total) }) : t('showing', { n: num(items.length) })}</p>}
      {limit && shown.length > 0 && <button type="button" class="link" onClick={() => go('search', { tab: kind })}>{t('seeAll')}</button>}</header>
    <Notes g={g} /><Fails g={g} />{!shown.length && busy ? <Skeleton kind={kind} /> : <AssetList kind={kind} items={shown} />}
    {!limit && !busy && !items.length && !g.fails.length && (e.askFor(kind).length ? <div class="none"><h2>{t('noResults', { x: e.query.value || e.askFor(kind)[0] })}</h2><p>{t('noResultsHint')}</p></div> : <div class="none"><h2>{e.query.value ? t('noKeywordKind') : t('startHint')}</h2></div>)}
    {!limit && items.length > 0 && e.hasMore(kind) && <button type="button" class="btn soft more" disabled={busy} onClick={() => e.loadMore(kind)}>{busy ? t('loading') : t('more')}</button>}{children}
  </section>;
}

/* ---------- your own files ---------- */
export function LocalPick() {
  const dirIn = useRef<HTMLInputElement>(null), files = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false), [denied, setDenied] = useState(false);
  const done = (n: number) => { setBusy(false); toast(t('localAdded', { n: num(n) })); };
  const folder = async () => { setDenied(false); if (!canPickFolder()) { dirIn.current!.click(); return; } setBusy(true); const r = await pickFolder(); setBusy(false); if (r === 'denied') setDenied(true); else if (r !== 'cancel') done(r); };
  const take = (l: FileList | null) => { if (l?.length) { setBusy(true); fromInput(l).then(done); } };
  return <div class="pick"><p>{t('localBody')}</p><div class="chips"><button type="button" class="btn" disabled={busy} onClick={folder}><Icon n="folder" s={18} />{busy ? t('localReading') : t('pickFolder')}</button><button type="button" class="btn soft" disabled={busy} onClick={() => files.current!.click()}>{t('pickFiles')}</button>{localFiles.value.length > 0 && <button type="button" class="link" onClick={clearLocal}>{t('forget')}</button>}</div>
    {denied && <p class="note warn" role="alert"><span><Icon n="alert-triangle" s={17} />{t('localDenied')}</span></p>}
    <input ref={dirIn} type="file" hidden multiple {...{ webkitdirectory: true }} onChange={ev => take(ev.currentTarget.files)} /><input ref={files} type="file" hidden multiple accept="image/*,video/*,audio/*,.json,.txt,.svg" onChange={ev => take(ev.currentTarget.files)} /></div>;
}
function LocalTab() {
  const items = e.visible(e.localResults.value), kinds = e.KINDS.filter(k => items.some(a => a.kind === k)), ref = e.reference.value;
  useEffect(() => { if (ref || e.filters.value.color) e.ensureLooks(items.filter(a => a.kind === 'image')); }, [ref, items.length, e.filters.value.color]);
  return <><LocalPick />{ref && items.some(a => a.kind === 'video') && <Frames items={items.filter(a => a.kind === 'video').slice(0, 40)} />}{localFiles.value.length > 0 && !items.length && <div class="none"><h2>{t('noResults', { x: e.query.value })}</h2></div>}{kinds.map(k => <section class="group"><header><h2>{tabName(k)}</h2><p class="count">{num(items.filter(a => a.kind === k).length)}</p></header><AssetList kind={k} list={'local-' + k} items={items.filter(a => a.kind === k)} /></section>)}</>;
}
function Frames({ items }: { items: Asset[] }) {
  const [n, setN] = useState(-1), [hits, setHits] = useState<{ a: Asset; t: number; s: number }[]>([]), ctl = useRef<AbortController | undefined>(undefined); useEffect(() => () => ctl.current?.abort(), []);
  const run = async () => { ctl.current = new AbortController(); const sig = ctl.current.signal, out: typeof hits = []; setHits([]); for (let i = 0; i < items.length && !sig.aborted; i++) { setN(i); try { const fr = await videoLooks(localUrl(items[i])!, sig), best = fr.map(f => ({ t: f.t, s: likeness(e.reference.value!.look, f.look) })).sort((x, y) => y.s - x.s)[0]; if (best) out.push({ a: items[i], ...best }); } catch { /* codec the browser cannot open */ } setHits([...out].sort((x, y) => y.s - x.s)); } setN(-1); };
  return <div class="note"><button type="button" class="btn soft" onClick={() => n >= 0 ? ctl.current?.abort() : run()}>{n >= 0 ? `${t('cancel')} · ${t('framesRun', { n: n + 1, t: items.length })}` : t('frames')}</button><div class="chips">{hits.slice(0, 8).map(h => <button type="button" class="chip" onClick={() => open(h.a)}><bdi>{h.a.title}</bdi> · {h.t.toFixed(1)}s</button>)}</div></div>;
}

/* ---------- the screen ---------- */
export function Results() {
  const tb = e.tab.value, ref = e.reference.value, [showF, setF] = useState(innerWidth > 720), order: Kind[] = ['video', 'image', 'icon', 'illustration', 'sfx'], per: Record<Kind, number> = { video: 8, image: 12, icon: 16, illustration: 6, sfx: 4, music: 4, motion: 4 };
  return <main id="main" class="results">
    <div class="bar"><nav class="tabs" aria-label={t('results')}>{TABS.map(k => <button type="button" aria-current={k === tb ? 'page' : undefined} onClick={() => go('search', { tab: k })}>{tabName(k)}</button>)}</nav>
      <div class="tools"><IconBtn n="adjustments" label={t('filters')} pressed={showF} onClick={() => setF(!showF)} /><label class="scale" title={t('thumbs')}><Icon n="photo" s={14} /><input type="range" min="150" max="420" step="10" value={thumbSize.value} aria-label={t('thumbs')} onInput={ev => (thumbSize.value = +ev.currentTarget.value)} /><Icon n="photo" s={20} /></label></div></div>
    {showF && <Filters kind={tb} />}
    {replacing.value && <p class="note"><span>{t('replacing', { x: replacing.value.title })}</span><button type="button" class="link" onClick={() => (replacing.value = null)}>{t('cancel')}</button></p>}
    {ref && <div class="note ref"><img src={ref.url} alt="" /><span><b>{t('visTitle')}</b>{e.query.value || localFiles.value.length ? t('visNote') : t('visAsk')}</span><IconBtn n="x" label={t('remove')} onClick={() => { URL.revokeObjectURL(ref.url); e.reference.value = null; }} /></div>}
    {tb !== 'local' && <Ideas />}
    {clientMode.value && <p class="hint"><Icon n="shield-lock" s={16} />{t('clientNote')}</p>}
    {tb === 'local' ? <LocalTab /> : tb === 'all' ? (e.query.value || e.chips.value.length ? <>{order.map(k => <Section key={k} kind={k} limit={per[k]} />)}{order.every(k => !e.groups.value[k].pending && !e.visible(e.groups.value[k].items).length) && <div class="none"><h2>{t('noResults', { x: e.query.value })}</h2><p>{t('noResultsHint')}</p></div>}</> : <div class="none"><h2>{t('startHint')}</h2></div>) : <Section key={tb} kind={tb} />}
    {tb !== 'local' && <Elsewhere kind={tb === 'all' ? undefined : tb} />}
  </main>;
}
export const StylePick = () => <Sel label={t('visualStyle')} value={visualStyle.value} set={v => { visualStyle.value = v; }} opts={[['', t('none')], ['cinematic', 'Cinematic'], ['documentary', 'Documentary'], ['minimal', 'Minimal'], ['medical', 'Medical'], ['corporate', 'Corporate'], ['flat', 'Flat'], ['3d', '3D']]} />;
