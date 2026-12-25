import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { clientMode, fontSample, mode, thumbSize, view, visualStyle, where } from '../lib/prefs';
import { num, t, type Key } from '../lib/i18n';
import * as e from '../engine';
import { COLORS } from '../lib/perceptual';
import { signIn } from '../providers/backend';
import { localFiles } from '../providers/local';
import { replacing } from '../board';
import { pictures, turnOnPictures } from '../pictures';
import { CLIP } from '../semantic-model';
import type { Kind, Tab } from '../types';
import { go, textGone } from './nav';
import { AssetList, Mixed } from './gallery';
import { LocalTab } from './library';
import { Ideas } from './ideas';
import { bytes, Icon, IconBtn, Seg, Switch, toast, type Glyph } from './bits';

const TABS: [Tab, Glyph][] = [['all', 'layout-grid'], ['image', 'photo'], ['video', 'movie'], ['illustration', 'brush'], ['icon', 'stack-2'], ['sfx', 'wave-sine'], ['music', 'music'], ['motion', 'sparkles'], ['font', 'typography'], ['local', 'folder']];
/** On a small screen the last ones wait under More. */
const FIRST = 6;
export const tabName = (k: Tab) => k === 'local' ? t('localTab') : t(k as Key);

const setMode = (m: typeof mode.value) => { mode.value = m; if (location.hash.startsWith('#/search') && e.query.value.trim()) go('search'); };
/* ---------- filters ---------- */
const Sel = ({ label, value, set, opts }: { label: string; value: string; set: (v: string) => void; opts: [string, string][] }) => <label class={'sel' + (value && value !== 'relevance' ? ' on' : '')}><span>{label}</span><select value={value} onChange={ev => set(ev.currentTarget.value)}>{opts.map(([v, l]) => <option value={v}>{l}</option>)}</select></label>;
const active = (f: typeof e.filters.value) => (Object.keys(f) as (keyof typeof f)[]).filter(k => f[k] !== e.NO_FILTERS[k]).length;
function Filters({ kind }: { kind: Tab }) {
  const [shown, show] = useState(false), box = useRef<HTMLDivElement>(null), f = e.filters.value, n = active(f) + (e.grouping.value ? 1 : 0) + (where.value !== 'all' ? 1 : 0), refetch = new Set(['provider', 'orientation', 'size', 'style', 'license', 'ext', 'sort']);
  useEffect(() => { if (!shown) return; const out = (ev: Event) => { if (!box.current?.contains(ev.target as Node)) show(false); }; addEventListener('pointerdown', out); return () => removeEventListener('pointerdown', out); }, [shown]);
  const set = (k: keyof typeof f) => (v: string) => { e.filters.value = { ...f, [k]: v }; if (refetch.has(k)) e.fetchResults(); };
  const pic = kind === 'image' || kind === 'illustration', av = kind === 'video' || kind === 'motion', snd = kind === 'sfx' || kind === 'music', provs = e.PROVIDERS.filter(p => p.ready() && (kind === 'all' || p.kinds.includes(kind as Kind)));
  const any: [string, string] = ['', t('any')], canNew = provs.some(p => p.can.newest && p.id !== 'local') && kind !== 'all';
  return <div ref={box} class="popwrap" onKeyDown={ev => { if (ev.key === 'Escape' && shown) { ev.stopPropagation(); show(false); box.current?.querySelector('button')?.focus(); } }}>
    <button type="button" class={'tool' + (n ? ' on' : '')} aria-expanded={shown} onClick={() => show(!shown)}><Icon n="adjustments" />{t('filters')}{n > 0 && <b class="badge">{num(n)}</b>}</button>
    {shown && <div class="pop filters" role="group" aria-label={t('filters')}>
    <Sel label={t('mode')} value={mode.value} set={v => setMode(v as typeof mode.value)} opts={(['auto', 'quick', 'smart'] as const).map(m => [m, t(m)])} />
    <Sel label={t('where_')} value={where.value === 'all' ? '' : where.value} set={v => { where.value = (v || 'all') as typeof where.value; if (v === 'local' && kind !== 'local') go('search', { tab: 'local' }); else e.fetchResults(); }} opts={[['', t('whereAll')], ['web', t('whereWeb')], ['stock', t('whereStock')], ['local', t('whereLocal')]]} />
    {canNew && <Sel label={t('sort')} value={f.sort} set={set('sort')} opts={[['relevance', t('relevance')], ['newest', t('newest')]]} />}
    {provs.length > 1 && <Sel label={t('provider')} value={f.provider} set={set('provider')} opts={[['', t('anyProvider')], ...provs.map(p => [p.id, p.id === 'local' ? t('localTab') : p.name] as [string, string])]} />}
    {(pic || av || kind === 'all') && <Sel label={t('orientation')} value={f.orientation} set={set('orientation')} opts={[any, ['wide', t('wide')], ['tall', t('tall')], ['square', t('square')]]} />}
    {(pic || av) && <Sel label={t('size')} value={f.size} set={set('size')} opts={[any, ['large', t('large')]]} />}
    {(av || snd) && <Sel label={t('duration')} value={f.duration} set={set('duration')} opts={[any, ['short', t('short')], ['medium', t('medium')], ['long', t('long')]]} />}
    {(pic || av) && <Sel label={t('color')} value={f.color} set={set('color')} opts={[any, ...COLORS.map(([c]) => [c, COLOR[c][{ ar: 0, fr: 1, en: 2 }[document.documentElement.lang as 'ar'] ?? 2]] as [string, string])]} />}
    {kind === 'icon' && <Sel label={t('style')} value={f.style} set={set('style')} opts={[any, ['outline', t('outline')], ['filled', t('filled')], ['colour', t('colourArt')]]} />}
    {kind === 'font' && <Sel label={t('style')} value={f.style} set={set('style')} opts={[any, ['arabic', t('arabicF')], ['sans-serif', t('sansF')], ['serif', t('serifF')], ['handwriting', t('handF')], ['display', t('displayF')], ['monospace', 'Mono']]} />}
    {!['icon', 'local', 'font'].includes(kind) && <Sel label={t('license')} value={f.license} set={set('license')} opts={[any, ['free', t('rFree')], ['client', t('rClient')], ['cc0', t('rPd')], ...(clientMode.value ? [] : [['sa', t('lSa')], ['nc', t('lNc')], ['unknown', t('rUnknown')]] as [string, string][])]} />}
    {(pic || av || snd) && <Sel label={t('fileType')} value={f.ext} set={set('ext')} opts={[any, ...(pic ? ['jpg', 'png', 'svg', 'gif'] : av ? ['webm', 'ogg'] : ['mp3', 'wav', 'ogg', 'flac']).map(x => [x, x.toUpperCase()] as [string, string])]} />}
    {pic && <Switch on={e.grouping.value} set={v => (e.grouping.value = v)} title={t('group')} />}
    {n > 0 && <button type="button" class="link" onClick={() => { e.filters.value = e.NO_FILTERS; e.grouping.value = false; where.value = 'all'; e.fetchResults(); }}>{t('clearFilters')}</button>}
  </div>}</div>;
}
const VIEWS: [typeof view.value, Glyph][] = [['film', 'layout-dashboard'], ['masonry', 'columns'], ['grid', 'layout-grid'], ['compact', 'grid-dots']];
function Layout() {
  const [shown, show] = useState(false), box = useRef<HTMLDivElement>(null); useEffect(() => { if (!shown) return; const out = (ev: Event) => { if (!box.current?.contains(ev.target as Node)) show(false); }; addEventListener('pointerdown', out); return () => removeEventListener('pointerdown', out); }, [shown]);
  return <div ref={box} class="popwrap" onKeyDown={ev => { if (ev.key === 'Escape' && shown) { ev.stopPropagation(); show(false); box.current?.querySelector('button')?.focus(); } }}><IconBtn n={VIEWS.find(v => v[0] === view.value)?.[1] ?? 'layout-dashboard'} cls="viewb" label={t('view', { x: t(view.value) })} expanded={shown} onClick={() => show(!shown)} />
    {shown && <div class="pop menu layouts" role="group" aria-label={t('view', { x: '' })}>{VIEWS.map(([v, g]) => <button type="button" key={v} aria-pressed={view.value === v} onClick={() => (view.value = v)}><Icon n={g} s={18} />{t(v)}{view.value === v && <Icon n="check" s={16} />}</button>)}
      <label class="rng"><span>{t('thumbs')}</span><input type="range" min="150" max="420" step="10" value={thumbSize.value} onInput={ev => (thumbSize.value = +ev.currentTarget.value)} /></label></div>}</div>;
}
const COLOR: Record<string, [string, string, string]> = { red: ['أحمر', 'Rouge', 'Red'], orange: ['برتقالي', 'Orange', 'Orange'], yellow: ['أصفر', 'Jaune', 'Yellow'], green: ['أخضر', 'Vert', 'Green'], cyan: ['سماوي', 'Cyan', 'Cyan'], blue: ['أزرق', 'Bleu', 'Blue'], purple: ['بنفسجي', 'Violet', 'Purple'], pink: ['وردي', 'Rose', 'Pink'], brown: ['بني', 'Marron', 'Brown'], white: ['أبيض', 'Blanc', 'White'], gray: ['رمادي', 'Gris', 'Grey'], black: ['أسود', 'Noir', 'Black'] };

/* ---------- states ---------- */
/** Limits, failures and wider wordings from every group, said once. */
function Status({ kinds }: { kinds: Kind[] }) {
  const gs = kinds.map(k => e.groups.value[k]), fails = [...new Map(gs.flatMap(g => g.fails).map(f => [f.provider, f])).values()], notes = [...new Map(gs.flatMap(g => g.items.length ? g.notes : []).map(n => [n.from + n.to, n])).values()], places = [...new Set(notes.flatMap(n => n.place ?? []))];
  const [now, tick] = useState(Date.now()), timed = fails.some(f => f.retryAt); useEffect(() => { if (!timed) return; const i = setInterval(() => tick(Date.now()), 1000); return () => clearInterval(i); }, [timed]);
  const [open_, show] = useState(false), have = gs.some(g => g.items.length > 0), aside = kinds.length > 1 && gs.some(g => g.items.some(a => a.off));
  if (!fails.length && !notes.length && !aside) return null;
  const said = <div class="status" role="status" aria-label={t('notes_')}>
    {fails.length > 0 && <p class="warn">{fails.map(f => { const p = e.providerName(f.provider), s = f.retryAt ? Math.max(0, Math.ceil((f.retryAt - now) / 1000)) : 0; return <span key={f.provider}><Icon n={f.kind === 'offline' ? 'wifi-off' : 'alert-triangle'} s={16} />{f.kind === 'quota' ? f.retryAt && s < 600 ? t('eQuota', { p, s }) : t('eQuotaLong', { p }) : f.kind === 'offline' ? t('eOffline') : f.kind === 'auth' ? t('eAuth', { p }) : t('eFailed', { p })}</span>; })}<button type="button" class="link" onClick={() => e.fetchResults()}>{t('retry')}</button></p>}
    {notes.length > 0 && <p>{notes.slice(0, 3).map(n => <bdi key={n.from + n.to}>{t('widened', { x: n.from, y: n.to })} </bdi>)}{places.length > 0 && <b>{t('placeOpen', { p: places.join(', ') })}</b>}</p>}
    {aside && <SetAside kinds={kinds} />}
  </div>;
  // With results on screen the details fold into one button, so the gallery starts at the top.
  return !have ? said : <div class={'popwrap srcnote' + (open_ ? ' open' : '')} onKeyDown={ev => { if (ev.key === 'Escape' && open_) { ev.stopPropagation(); show(false); } }}><button type="button" class={'tool' + (fails.length ? ' warn' : '')} aria-expanded={open_} onClick={() => show(!open_)}><Icon n={fails.length ? 'alert-triangle' : 'info-circle'} s={18} /><span>{fails.length ? t(fails[0].kind === 'quota' ? 'limit_' : 'paused_', { p: e.providerName(fails[0].provider) }) : t('notes_')}</span></button>{open_ && <div class="pop">{said}</div>}</div>;
}
const Skeleton = ({ kind }: { kind: Kind }) => kind === 'sfx' || kind === 'music' ? <div class="sounds">{Array.from({ length: 5 }, () => <div class="srow sk" />)}</div> : <div class={'grid' + (kind === 'icon' ? ' icons' : '')} style={{ '--w': (kind === 'icon' ? Math.max(84, thumbSize.value * .42) : thumbSize.value) + 'px' }}>{Array.from({ length: kind === 'icon' ? 10 : 6 }, () => <div class="sk" style={{ aspectRatio: kind === 'icon' ? '1' : '16/10' }} />)}</div>;

export async function signInNow() { if (await signIn()) { toast(t('signedIn')); if (location.hash.startsWith('#/search')) e.fetchResults(); } else toast(t('signFail')); }
function Section({ kind }: { kind: Kind }) {
  const g = e.groups.value[kind], f = e.filters.value, items = useMemo(() => e.visible(g.items), [g.items, f, e.looksReady.value, e.reference.value, e.rejected.value, e.chips.value, e.refBy.value, e.subjects.value, e.showOff.value, clientMode.value]), needLook = (f.color || e.reference.value || e.grouping.value) && kind !== 'icon' && kind !== 'sfx' && kind !== 'music';
  useEffect(() => { if (needLook) e.ensureLooks(g.items); }, [needLook, g.items]);
  // Weak matches stay below a divider, so they never pass for answers.
  const by = !e.reference.value && f.sort === 'relevance', clear = by ? items.filter(a => !a.loose) : items, weak = by ? items.filter(a => a.loose) : [];
  const shown = clear, rest = weak, busy = g.pending > 0;
  return <section class="group" aria-busy={busy}>
    {kind === 'font' && <label class="sample"><span>{t('sampleL')}</span><input dir="auto" value={fontSample.value} placeholder="أهلا بالعالم Hello" onInput={ev => (fontSample.value = ev.currentTarget.value.slice(0, 80))} /></label>}
    {kind === 'font' && !busy && e.query.value && g.pulls.some(p => p.sample) && <p class="hint">{t('sampleNone')}</p>}
    {!items.length && busy ? <Skeleton kind={kind} /> : shown.length > 0 && <AssetList kind={kind} items={shown} />}
    {rest.length > 0 && !(busy && !clear.length) && <div class="weak"><p class="divide"><b>{clear.length ? t('looseT') : t('looseOnly')}</b> <span>{t('looseD')}</span></p><AssetList kind={kind} items={rest} list={kind + '-weak'} /></div>}
    {!busy && !items.length && !g.fails.length && (e.askFor(kind).length ? <div class="none"><h2>{t('noResults', { x: e.askFor(kind)[0] })}</h2><p>{t('noResultsHint')}</p></div> : <div class="none"><h2>{e.query.value ? t('noKeywordKind') : textGone.value ? t('textGone') : t('startHint')}</h2></div>)}
    {items.length > 0 && e.hasMore(kind) && <button type="button" class="btn soft morebtn" disabled={busy} onClick={() => e.loadMore(kind)}>{busy ? t('loading') : t('more')}</button>}
    <header><p class="count" role="status">{busy && !items.length ? t('loading') : g.total !== undefined && g.total > items.length && items.length === g.items.length ? t('ofTotal', { n: num(items.length), t: num(g.total) }) : t('showing', { n: num(items.length) })}</p>
      <SetAside kinds={[kind]} /></header>
  </section>;
}

/** Said plainly and undone with one press: nothing is dropped behind the person's back. */
function SetAside({ kinds }: { kinds: Kind[] }) { const n = kinds.reduce((x, k) => x + e.groups.value[k].items.filter(a => a.off).length, 0); return n > 0 ? <p class="set"><span>{t('offCount', { n: num(n) })}</span><button type="button" class="link" onClick={() => (e.showOff.value = !e.showOff.value)}>{e.showOff.value ? t('hideThem') : t('showThem')}</button></p> : null; }

/* ---------- everything in one gallery ---------- */
const MIX: Kind[] = ['image', 'video', 'illustration', 'sfx'], ALL: Kind[] = [...MIX, 'icon'];
function Everything() {
  const gs = e.groups.value, see = (k: Kind) => e.visible(gs[k].items), items = MIX.flatMap(see), icons = see('icon').filter(a => !a.loose), by = !e.reference.value, clear = by ? items.filter(a => !a.loose) : items, weak = by ? items.filter(a => a.loose) : [], busy = ALL.some(k => gs[k].pending), needLook = !!(e.filters.value.color || e.reference.value || e.grouping.value);
  useEffect(() => { if (needLook) e.ensureLooks(items.filter(a => a.kind !== 'sfx')); }, [needLook, items.length]);
  // The first screen waits a moment for the fast sources, so pictures do not jump as each one answers.
  const [ready, setReady] = useState(false), run = e.searchId.value; useEffect(() => { setReady(false); const i = setTimeout(() => setReady(true), 1300); return () => clearTimeout(i); }, [run]);
  const show = ready || !busy || (!gs.image.pending && !gs.video.pending), key = [run, JSON.stringify(e.filters.value), e.reference.value?.url, e.refBy.value, e.showOff.value].join('|'), have = clear.length + icons.length > 0;
  return <section class="group" aria-busy={busy}><p class="sr" role="status">{busy ? t('loading') : t('showing', { n: num(items.length + icons.length) })}</p>
    {!show || (busy && !have) ? <Wait /> : have ? <Mixed key={key} items={clear} icons={icons} list="all" /> : null}
    {!busy && weak.length > 0 && <div class="weak"><p class="divide"><b>{clear.length ? t('looseT') : t('looseOnly')}</b> <span>{t('looseD')}</span></p><Mixed key={key + 'w'} items={weak.slice(0, 24)} icons={[]} list="all-weak" /></div>}
    {!busy && !items.length && !icons.length && <div class="none"><h2>{t('noResults', { x: e.askFor('video')[0] ?? '' })}</h2><p>{t('noResultsHint')}</p></div>}
    {!busy && have && (['image', 'video'] as Kind[]).some(e.hasMore) && <button type="button" class="btn soft morebtn" onClick={() => (['image', 'video'] as Kind[]).filter(e.hasMore).forEach(e.loadMore)}>{t('more')}</button>}</section>;
}
const Wait = () => <div class="filmrows" style={{ gap: '12px' }} aria-hidden="true">{[[1.5, 1.8, .8, 1.5, 1.3], [1.8, 1.4, 1.6, 1.5]].map(r => <div class="filmrow" style={{ gap: '12px' }}>{r.map(x => <div class="sk" style={{ flex: x, height: 'clamp(110px,12.8vw,250px)' }} />)}</div>)}</div>;

/* ---------- the screen ---------- */
const useSmall = () => { const q = matchMedia('(max-width:720px)'), [s, set] = useState(q.matches); useEffect(() => { const f = () => set(q.matches); q.addEventListener('change', f); return () => q.removeEventListener('change', f); }, []); return s; };
function Tabs() {
  const tb = e.tab.value, small = useSmall(), [open_, show] = useState(false), box = useRef<HTMLDivElement>(null), shown = small ? TABS.filter(([k], i) => i < FIRST || k === tb) : TABS, rest = small ? TABS.filter(([k], i) => i >= FIRST && k !== tb) : [];
  useEffect(() => { if (!open_) return; const out = (ev: Event) => { if (!box.current?.contains(ev.target as Node)) show(false); }; addEventListener('pointerdown', out); return () => removeEventListener('pointerdown', out); }, [open_]);
  const label = (k: Tab) => tabName(k);
  return <><nav class="tabs" aria-label={t('results')}>{shown.map(([k, g]) => <button type="button" key={k} class={'t-' + k} aria-current={k === tb ? 'page' : undefined} onClick={() => go('search', { tab: k })}><Icon n={g} s={20} />{label(k)}</button>)}</nav>
    {rest.length > 0 && <div ref={box} class="popwrap"><button type="button" class="tool moretabs" aria-expanded={open_} onClick={() => show(!open_)}>{t('more_')}<Icon n="chevron-down" s={16} /></button>{open_ && <div class="pop menu">{rest.map(([k, g]) => <button type="button" key={k} onClick={() => { show(false); go('search', { tab: k }); }}><Icon n={g} s={18} />{label(k)}</button>)}</div>}</div>}</>;
}
/** Narrower topics taken from the results themselves. */
function Related({ more, toggle }: { more: boolean; toggle: () => void }) {
  const l = e.related.value; return <div class="facets" role="group" aria-label={t('related')}>{l.map(f => <button type="button" class="facet" key={f.query} onClick={() => go('search', { q: f.query })}>{f.from?.thumb ? <img src={f.from.thumb} alt="" loading="lazy" /> : <span class="nopic"><Icon n="search" s={16} /></span>}{e.uiFacet(f.label)}</button>)}<IconBtn n="adjustments" label={t('how')} expanded={more} onClick={toggle} /></div>;
}
export function Results() {
  const tb = e.tab.value, ref = e.reference.value, has = !!(e.query.value.trim() || e.chips.value.length), [ideas, setIdeas] = useState(false); useEffect(() => setIdeas(false), [e.query.value]);
  // A plain keyword needs no explaining, so its related topics take the place of the ideas.
  const plain = e.related.value.length > 0 && !e.chips.value.some(c => c.negated || c.unknown || (c.active && !/^(?:typed|place|own):/.test(c.key))) && !e.undoStack.value.length;
  const have = tb !== 'local' && (tb === 'all' ? ALL : [tb]).some(k => e.groups.value[k].items.length > 0);
  return <main id="main" class="results">
    <div class="bar"><Tabs /><div class="tools">{have && <Status kinds={tb === 'all' ? ALL : [tb]} />}<Filters kind={tb} /><i class="vr" /><Layout /></div></div>
    {tb !== 'local' && (plain ? <><Related more={ideas} toggle={() => setIdeas(!ideas)} />{ideas && <Ideas />}</> : <Ideas />)}
    {replacing.value && <p class="note"><span>{t('replacing', { x: replacing.value.title })}</span><button type="button" class="link" onClick={() => (replacing.value = null)}>{t('cancel')}</button></p>}
    {ref && <RefNote />}
    {clientMode.value && <p class="hint"><Icon n="shield-lock" s={16} />{t('clientNote')}</p>}
    {!have && tb !== 'local' && <Status kinds={tb === 'all' ? ALL : [tb]} />}
    {tb === 'local' ? <LocalTab /> : tb === 'all' ? (has ? <Everything key={e.query.value} /> : <div class="none"><h2>{textGone.value ? t('textGone') : t('startHint')}</h2></div>) : <Section key={tb} kind={tb} />}
  </main>;
}
/** The picture that was dropped in, and what the results are compared by. It never leaves the device. */
function RefNote() {
  const ref = e.reference.value!, by = e.refBy.value, ps = pictures.value.state, ready = ps === 'ready' || ps === 'indexing' || ps === 'paused';
  const items = useMemo(() => e.KINDS.filter(k => ['image', 'video', 'illustration'].includes(k)).flatMap(k => e.groups.value[k].items), [e.groups.value]);
  useEffect(() => { if (by === 'subject' && ready && ref.file) e.subjects.value.size === 0 && e.findSubjects(ref.file, items); }, [by, ready, items.length]);
  return <div class="note ref"><img src={ref.url} alt="" /><span><b>{t('visTitle')}</b>{e.query.value || localFiles.value.length ? t('visNote') : t('visAsk')}</span>
    <Seg label={t('refBy_')} value={by} options={(['all', 'subject', 'layout', 'palette'] as const).map(b => [b, t(REFBY[b])])} onChange={b => (e.refBy.value = b)} />
    {by === 'subject' && !ready && (ps === 'loading' ? <span class="tag">{t('semLoading', { x: pictures.value.total ? `${bytes(pictures.value.loaded)} / ${bytes(pictures.value.total)}` : '…' })}</span> : <button type="button" class="btn soft" onClick={turnOnPictures}><Icon n="cpu-2" s={18} />{t('clipOn', { x: CLIP.mb })}</button>)}
    <IconBtn n="x" label={t('remove')} onClick={() => { URL.revokeObjectURL(ref.url); e.reference.value = null; e.refBy.value = 'all'; e.subjects.value = new Map(); }} /></div>;
}
export const REFBY = { all: 'byAll', subject: 'bySubject', layout: 'byLayout', palette: 'byPalette' } as const;
export { Library } from './library';
export const StylePick = () => <Sel label={t('visualStyle')} value={visualStyle.value} set={v => { visualStyle.value = v; if (e.query.value.trim() && location.hash.startsWith('#/search')) e.runSearch(e.query.value); }} opts={[['', t('none')], ['cinematic', 'Cinematic'], ['documentary', 'Documentary'], ['minimal', 'Minimal'], ['medical', 'Medical'], ['corporate', 'Corporate'], ['flat', 'Flat'], ['3d', '3D']]} />;
