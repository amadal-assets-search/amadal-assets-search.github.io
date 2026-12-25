import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { clientMode, thumbSize, view, visualStyle } from '../lib/prefs';
import { num, t, type Key } from '../lib/i18n';
import * as e from '../engine';
import { COLORS, likeness, videoLooks } from '../lib/perceptual';
import { backend, signIn } from '../providers/backend';
import { LINKS } from '../providers/links';
import { canPickFolder, clearLocal, fromInput, localFiles, localUrl, pickFolder } from '../providers/local';
import { replacing } from '../board';
import { cancelPictures, deletePictures, findPictures, indexed, indexPictures, pictures, readable, turnOnPictures, type Hit } from '../pictures';
import { CLIP } from '../semantic-model';
import type { Asset, Kind, Tab } from '../types';
import { go, open, startAt, textGone } from './nav';
import { AssetList } from './gallery';
import { Ideas } from './ideas';
import { bytes, fmt, Icon, IconBtn, Seg, Switch, toast, type Glyph } from './bits';

/** Audio is one tab with sound effects and music inside it. */
const TABS: Tab[] = ['all', 'video', 'image', 'icon', 'illustration', 'sfx', 'motion', 'local'];
export const tabName = (k: Tab) => k === 'local' ? t('localTab') : t(k as Key);

/* ---------- filters ---------- */
const Sel = ({ label, value, set, opts }: { label: string; value: string; set: (v: string) => void; opts: [string, string][] }) => <label class={'sel' + (value && value !== 'relevance' ? ' on' : '')}><span>{label}</span><select value={value} onChange={ev => set(ev.currentTarget.value)}>{opts.map(([v, l]) => <option value={v}>{l}</option>)}</select></label>;
const active = (f: typeof e.filters.value) => (Object.keys(f) as (keyof typeof f)[]).filter(k => f[k] !== e.NO_FILTERS[k]).length;
function Filters({ kind }: { kind: Tab }) {
  const [shown, show] = useState(false), box = useRef<HTMLDivElement>(null), f = e.filters.value, n = active(f) + (e.grouping.value ? 1 : 0), refetch = new Set(['provider', 'orientation', 'size', 'style', 'license', 'ext', 'sort']);
  useEffect(() => { if (!shown) return; const out = (ev: Event) => { if (!box.current?.contains(ev.target as Node)) show(false); }; addEventListener('pointerdown', out); return () => removeEventListener('pointerdown', out); }, [shown]);
  const set = (k: keyof typeof f) => (v: string) => { e.filters.value = { ...f, [k]: v }; if (refetch.has(k)) e.fetchResults(); };
  const pic = kind === 'image' || kind === 'illustration', av = kind === 'video' || kind === 'motion', snd = kind === 'sfx' || kind === 'music', provs = e.PROVIDERS.filter(p => p.ready() && (kind === 'all' || p.kinds.includes(kind as Kind)));
  const any: [string, string] = ['', t('any')], canNew = provs.some(p => p.can.newest && p.id !== 'local') && kind !== 'all';
  return <div ref={box} class="popwrap" onKeyDown={ev => { if (ev.key === 'Escape' && shown) { ev.stopPropagation(); show(false); box.current?.querySelector('button')?.focus(); } }}>
    <button type="button" class={'tool' + (n ? ' on' : '')} aria-expanded={shown} onClick={() => show(!shown)}><Icon n="adjustments" />{t('filters')}{n > 0 && <b class="badge">{num(n)}</b>}</button>
    {shown && <div class="pop filters" role="group" aria-label={t('filters')}>
    {canNew && <Sel label={t('sort')} value={f.sort} set={set('sort')} opts={[['relevance', t('relevance')], ['newest', t('newest')]]} />}
    {provs.length > 1 && <Sel label={t('provider')} value={f.provider} set={set('provider')} opts={[['', t('anyProvider')], ...provs.map(p => [p.id, p.id === 'local' ? t('localTab') : p.name] as [string, string])]} />}
    {(pic || av || kind === 'all') && <Sel label={t('orientation')} value={f.orientation} set={set('orientation')} opts={[any, ['wide', t('wide')], ['tall', t('tall')], ['square', t('square')]]} />}
    {(pic || av) && <Sel label={t('size')} value={f.size} set={set('size')} opts={[any, ['large', t('large')]]} />}
    {(av || snd) && <Sel label={t('duration')} value={f.duration} set={set('duration')} opts={[any, ['short', t('short')], ['medium', t('medium')], ['long', t('long')]]} />}
    {(pic || av) && <Sel label={t('color')} value={f.color} set={set('color')} opts={[any, ...COLORS.map(([c]) => [c, COLOR[c][{ ar: 0, fr: 1, en: 2 }[document.documentElement.lang as 'ar'] ?? 2]] as [string, string])]} />}
    {kind === 'icon' && <Sel label={t('style')} value={f.style} set={set('style')} opts={[any, ['outline', t('outline')], ['filled', t('filled')]]} />}
    {kind !== 'icon' && kind !== 'local' && <Sel label={t('license')} value={f.license} set={set('license')} opts={[any, ['cc0', t('lCc0')], ['by', t('lBy')], ...(clientMode.value ? [] : [['sa', t('lSa')], ['nc', t('lNc')]] as [string, string][])]} />}
    {(pic || av || snd) && <Sel label={t('fileType')} value={f.ext} set={set('ext')} opts={[any, ...(pic ? ['jpg', 'png', 'svg', 'gif'] : av ? ['webm', 'ogg'] : ['mp3', 'wav', 'ogg', 'flac']).map(x => [x, x.toUpperCase()] as [string, string])]} />}
    {pic && <Switch on={e.grouping.value} set={v => (e.grouping.value = v)} title={t('group')} />}
    {(kind === 'icon' || view.value === 'grid') && <label class="rng"><span>{t('thumbs')}</span><input type="range" min="150" max="420" step="10" value={thumbSize.value} onInput={ev => (thumbSize.value = +ev.currentTarget.value)} /></label>}
    {n > 0 && <button type="button" class="link" onClick={() => { e.filters.value = e.NO_FILTERS; e.grouping.value = false; e.fetchResults(); }}>{t('clearFilters')}</button>}
  </div>}</div>;
}
const VIEWS = ['film', 'grid', 'compact'] as const, VIEW_ICON: Record<typeof view.value, Glyph> = { film: 'layout-dashboard', grid: 'layout-grid', compact: 'grid-dots' };
const ViewBtn = () => <IconBtn n={VIEW_ICON[view.value]} cls="viewb" label={t('view', { x: t(view.value) })} onClick={() => (view.value = VIEWS[(VIEWS.indexOf(view.value) + 1) % 3])} />;
const COLOR: Record<string, [string, string, string]> = { red: ['أحمر', 'Rouge', 'Red'], orange: ['برتقالي', 'Orange', 'Orange'], yellow: ['أصفر', 'Jaune', 'Yellow'], green: ['أخضر', 'Vert', 'Green'], cyan: ['سماوي', 'Cyan', 'Cyan'], blue: ['أزرق', 'Bleu', 'Blue'], purple: ['بنفسجي', 'Violet', 'Purple'], pink: ['وردي', 'Rose', 'Pink'], brown: ['بني', 'Marron', 'Brown'], white: ['أبيض', 'Blanc', 'White'], gray: ['رمادي', 'Gris', 'Grey'], black: ['أسود', 'Noir', 'Black'] };

/* ---------- states ---------- */
/** Limits, failures and wider wordings from every group, said once. */
function Status({ kinds }: { kinds: Kind[] }) {
  const gs = kinds.map(k => e.groups.value[k]), fails = [...new Map(gs.flatMap(g => g.fails).map(f => [f.provider, f])).values()], notes = [...new Map(gs.flatMap(g => g.items.length ? g.notes : []).map(n => [n.from + n.to, n])).values()], places = [...new Set(notes.flatMap(n => n.place ?? []))];
  const [now, tick] = useState(Date.now()), timed = fails.some(f => f.retryAt); useEffect(() => { if (!timed) return; const i = setInterval(() => tick(Date.now()), 1000); return () => clearInterval(i); }, [timed]);
  if (!fails.length && !notes.length) return null;
  return <div class="status" role="status" aria-label={t('notes_')}>
    {fails.length > 0 && <p class="warn">{fails.map(f => { const p = e.providerName(f.provider), s = f.retryAt ? Math.max(0, Math.ceil((f.retryAt - now) / 1000)) : 0; return <span key={f.provider}><Icon n={f.kind === 'offline' ? 'wifi-off' : 'alert-triangle'} s={16} />{f.kind === 'quota' ? f.retryAt && s < 600 ? t('eQuota', { p, s }) : t('eQuotaLong', { p }) : f.kind === 'offline' ? t('eOffline') : f.kind === 'auth' ? t('eAuth', { p }) : t('eFailed', { p })}</span>; })}<button type="button" class="link" onClick={() => e.fetchResults()}>{t('retry')}</button></p>}
    {notes.length > 0 && <p>{notes.slice(0, 3).map(n => <bdi key={n.from + n.to}>{t('widened', { x: n.from, y: n.to })} </bdi>)}{places.length > 0 && <b>{t('placeOpen', { p: places.join(', ') })}</b>}</p>}
  </div>;
}
const Skeleton = ({ kind }: { kind: Kind }) => kind === 'sfx' || kind === 'music' ? <div class="sounds">{Array.from({ length: 5 }, () => <div class="srow sk" />)}</div> : <div class={'grid' + (kind === 'icon' ? ' icons' : '')} style={{ '--w': (kind === 'icon' ? Math.max(84, thumbSize.value * .42) : thumbSize.value) + 'px' }}>{Array.from({ length: kind === 'icon' ? 10 : 6 }, () => <div class="sk" style={{ aspectRatio: kind === 'icon' ? '1' : '16/10' }} />)}</div>;

export async function signInNow() { if (await signIn()) { toast(t('signedIn')); if (location.hash.startsWith('#/search')) e.fetchResults(); } else toast(t('signFail')); }
export function Elsewhere({ kind }: { kind?: Kind }) {
  const q = e.askFor(kind ?? 'video')[0] ?? '', ks: Kind[] = kind ? [kind] : ['video', 'image', 'music']; if (!q) return null; const b = backend.value;
  const locked = [['freesound', 'Freesound', ['sfx', 'music']], ['pixabay', 'Pixabay', ['image', 'illustration', 'video']]].filter(([, , k]) => ks.some(x => (k as Kind[]).includes(x))) as [string, string, Kind[]][];
  return <aside class="else"><h3>{t('elsewhere')}</h3><p>{t('elsewhereNote')}</p><div class="chips">{LINKS.filter(l => l.kinds.some(k => ks.includes(k))).map(l => <a class="chip" href={l.url(encodeURIComponent(q))} target="_blank" rel="noopener noreferrer">{l.name}<Icon n="external-link" s={14} /></a>)}</div>
    {b.state !== 'signed-in' && <p>{b.state === 'signed-out' ? <button type="button" class="link" onClick={signInNow}><Icon n="brand-github" s={17} />{t('signInP', { p: locked.map(l => l[1]).join(', ') })}</button> : locked.map(([, n]) => t('notConnected', { p: n })).join(' ')}</p>}</aside>;
}
function Section({ kind, limit, children }: { kind: Kind; limit?: number; children?: ComponentChildren }) {
  const g = e.groups.value[kind], f = e.filters.value, items = useMemo(() => e.visible(g.items), [g.items, f, e.looksReady.value, e.reference.value, e.rejected.value, e.chips.value, clientMode.value]), needLook = (f.color || e.reference.value || e.grouping.value) && kind !== 'icon' && kind !== 'sfx' && kind !== 'music';
  useEffect(() => { if (needLook) e.ensureLooks(g.items); }, [needLook, g.items]);
  // Weak matches stay below a divider, so they never pass for answers.
  const by = !e.reference.value && f.sort === 'relevance', clear = by ? items.filter(a => !a.loose) : items, weak = by ? items.filter(a => a.loose) : [];
  const shown = limit ? clear.slice(0, limit) : clear, rest = limit ? clear.length || g.pending ? [] : weak.slice(0, 3) : weak, busy = g.pending > 0;
  if (limit && !busy && !shown.length && !rest.length) return null;
  return <section class="group" aria-busy={busy}>
    <header>{limit ? <h2>{tabName(kind)}</h2> : <p class="count" role="status">{busy && !items.length ? t('loading') : g.total !== undefined && g.total > items.length && items.length === g.items.length ? t('ofTotal', { n: num(items.length), t: num(g.total) }) : t('showing', { n: num(items.length) })}</p>}
      {limit && items.length > 0 && <button type="button" class="link" onClick={() => go('search', { tab: kind })}>{t('seeAll')}</button>}</header>
    {!items.length && busy ? <Skeleton kind={kind} /> : shown.length > 0 && <AssetList kind={kind} items={shown} />}
    {rest.length > 0 && !(busy && !clear.length) && <div class="weak"><p class="divide"><b>{clear.length ? t('looseT') : t('looseOnly')}</b> <span>{t('looseD')}</span></p><AssetList kind={kind} items={rest} list={kind + '-weak'} /></div>}
    {!limit && !busy && !items.length && !g.fails.length && (e.askFor(kind).length ? <div class="none"><h2>{t('noResults', { x: e.askFor(kind)[0] })}</h2><p>{t('noResultsHint')}</p></div> : <div class="none"><h2>{e.query.value ? t('noKeywordKind') : textGone.value ? t('textGone') : t('startHint')}</h2></div>)}
    {!limit && items.length > 0 && e.hasMore(kind) && <button type="button" class="btn soft morebtn" disabled={busy} onClick={() => e.loadMore(kind)}>{busy ? t('loading') : t('more')}</button>}{children}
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
  return <><LocalPick /><Pictures />{ref && items.some(a => a.kind === 'video') && <Frames items={items.filter(a => a.kind === 'video').slice(0, 40)} />}{localFiles.value.length > 0 && !items.length && <div class="none"><h2>{t('noResults', { x: e.query.value })}</h2></div>}{kinds.map(k => <section class="group"><header><h2>{tabName(k)}</h2><p class="count">{num(items.filter(a => a.kind === k).length)}</p></header><AssetList kind={k} list={'local-' + k} items={items.filter(a => a.kind === k)} /></section>)}</>;
}
/** Optional search inside the person's own pictures and clips. */
function Pictures() {
  const s = pictures.value, all = readable(localFiles.value), n = all.filter(a => indexed.value.has(a.id)).length, [hits, setHits] = useState<Hit[] | null>(null), typed = e.query.value.trim(), planned = e.chips.value.filter(c => c.active && !c.negated).map(c => c.query).slice(0, 3).join(' and '), wordings = [...new Set([typed.length < 40 && /^[\x20-\x7e]+$/.test(typed) ? typed.toLowerCase() : '', planned.toLowerCase()])].filter(Boolean), words = wordings.join(' · ');
  useEffect(() => { if (!words || !n || s.state !== 'ready') { setHits(null); return; } let on = true; findPictures(wordings, all).then(h => on && setHits(h), () => {}); return () => { on = false; }; }, [words, n, s.state]);
  if (!all.length) return null;
  return <section class="note see"><div><b>{t('clipTitle')}</b><p>{t('clipBody')}</p></div>
    <div class="chips">{s.state === 'off' || s.state === 'error' ? <button type="button" class="btn soft" onClick={turnOnPictures}><Icon n="cpu-2" s={18} />{t('clipOn', { x: CLIP.mb })}</button> : s.state === 'loading' ? <><span class="tag">{t('semLoading', { x: s.total ? `${bytes(s.loaded)} / ${bytes(s.total)}` : '…' })}</span><button type="button" class="link" onClick={cancelPictures}>{t('cancel')}</button></>
      : s.state === 'indexing' ? <><span class="tag" role="status">{t('clipBusy', { n: num(s.done), t: num(s.of) })}</span><button type="button" class="link" onClick={cancelPictures}>{t('cancel')}</button></> : <>{n < all.length && s.bad + n < all.length && <button type="button" class="btn soft" onClick={() => indexPictures(localFiles.value)}>{t('clipRun')} ({num(all.length - n)})</button>}<span class="tag ok">{t('clipReady', { n: num(n) })}</span></>}
      {s.state !== 'loading' && <button type="button" class="link quiet" onClick={deletePictures}>{t('clipDelete')}</button>}</div>
    {s.state === 'error' && <p class="warn">{t('semFail', { x: s.error ?? '' })}</p>}{s.bad > 0 && <p>{t('clipBad', { n: num(s.bad) })}</p>}
    {hits && <div class="hits"><p>{t('clipFor')}: <code><bdi>{words}</bdi></code></p>{hits.length ? <div class="hitrow">{hits.slice(0, 12).map(h => <button type="button" key={h.a.id} aria-label={h.a.title + (h.t !== undefined ? ' ' + fmt(h.t) : '')} onClick={() => { startAt.value = h.t === undefined ? null : { id: h.a.id, t: h.t }; open(h.a); }}>{h.a.kind === 'video' ? <video src={`${localUrl(h.a)}#t=${h.t!.toFixed(1)}`} muted preload="metadata" /> : <img src={localUrl(h.a)} alt="" />}{h.t !== undefined && <span class="dur">{fmt(h.t)}</span>}</button>)}</div> : <p>{t('clipNone')}</p>}</div>}
  </section>;
}
function Frames({ items }: { items: Asset[] }) {
  const [n, setN] = useState(-1), [hits, setHits] = useState<{ a: Asset; t: number; s: number }[]>([]), ctl = useRef<AbortController | undefined>(undefined); useEffect(() => () => ctl.current?.abort(), []);
  const run = async () => { ctl.current = new AbortController(); const sig = ctl.current.signal, out: typeof hits = []; setHits([]); for (let i = 0; i < items.length && !sig.aborted; i++) { setN(i); try { const fr = await videoLooks(localUrl(items[i])!, sig), best = fr.map(f => ({ t: f.t, s: likeness(e.reference.value!.look, f.look) })).sort((x, y) => y.s - x.s)[0]; if (best) out.push({ a: items[i], ...best }); } catch { /* codec the browser cannot open */ } setHits([...out].sort((x, y) => y.s - x.s)); } setN(-1); };
  return <div class="note"><button type="button" class="btn soft" onClick={() => n >= 0 ? ctl.current?.abort() : run()}>{n >= 0 ? `${t('cancel')} · ${t('framesRun', { n: n + 1, t: items.length })}` : t('frames')}</button><div class="chips">{hits.slice(0, 8).map(h => <button type="button" class="chip" onClick={() => { startAt.value = { id: h.a.id, t: h.t }; open(h.a); }}><bdi>{h.a.title}</bdi> · {h.t.toFixed(1)}s</button>)}</div></div>;
}

/* ---------- the screen ---------- */
const ORDER: Kind[] = ['video', 'image', 'icon', 'illustration', 'sfx'], PER: Record<Kind, number> = { video: 5, image: 8, icon: 16, illustration: 6, sfx: 4, music: 4, motion: 4 };
export function Results() {
  const tb = e.tab.value, ref = e.reference.value, sound = tb === 'sfx' || tb === 'music', kinds = tb === 'all' ? ORDER : tb === 'local' ? [] : [tb];
  return <main id="main" class="results">
    {tb !== 'local' && <Ideas />}
    <div class="bar"><nav class="tabs" aria-label={t('results')}>{TABS.map(k => <button type="button" key={k} class={'t-' + k} aria-current={k === tb || (k === 'sfx' && sound) ? 'page' : undefined} onClick={() => go('search', { tab: k })}>{k === 'sfx' ? t('audio') : tabName(k)}</button>)}</nav>
      <div class="tools"><Filters kind={tb} /><i class="vr" /><ViewBtn /></div></div>
    {sound && <Seg label={t('audio')} value={tb} options={[['sfx', t('sfx')], ['music', t('music')]]} onChange={k => go('search', { tab: k })} />}
    {replacing.value && <p class="note"><span>{t('replacing', { x: replacing.value.title })}</span><button type="button" class="link" onClick={() => (replacing.value = null)}>{t('cancel')}</button></p>}
    {ref && <div class="note ref"><img src={ref.url} alt="" /><span><b>{t('visTitle')}</b>{e.query.value || localFiles.value.length ? t('visNote') : t('visAsk')}</span><IconBtn n="x" label={t('remove')} onClick={() => { URL.revokeObjectURL(ref.url); e.reference.value = null; }} /></div>}
    {clientMode.value && <p class="hint"><Icon n="shield-lock" s={16} />{t('clientNote')}</p>}
    <Status kinds={kinds} />
    {tb === 'local' ? <LocalTab /> : tb === 'all' ? (e.query.value || e.chips.value.length ? <>{ORDER.map(k => <Section key={k} kind={k} limit={PER[k]} />)}{ORDER.every(k => !e.groups.value[k].pending && !e.visible(e.groups.value[k].items).length) && <div class="none"><h2>{t('noResults', { x: e.askFor('video')[0] ?? '' })}</h2><p>{t('noResultsHint')}</p></div>}</> : <div class="none"><h2>{textGone.value ? t('textGone') : t('startHint')}</h2></div>) : <Section key={tb} kind={tb} />}
    {tb !== 'local' && <Elsewhere kind={tb === 'all' ? undefined : tb} />}
  </main>;
}
export const StylePick = () => <Sel label={t('visualStyle')} value={visualStyle.value} set={v => { visualStyle.value = v; if (e.query.value.trim() && location.hash.startsWith('#/search')) e.runSearch(e.query.value); }} opts={[['', t('none')], ['cinematic', 'Cinematic'], ['documentary', 'Documentary'], ['minimal', 'Minimal'], ['medical', 'Medical'], ['corporate', 'Corporate'], ['flat', 'Flat'], ['3d', '3D']]} />;
