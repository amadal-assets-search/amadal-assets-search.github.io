import { useEffect, useRef, useState } from 'preact/hooks';
import { fontSample, localOnly, panel } from '../lib/prefs';
import { archiveMedia } from '../providers/archive';
import { isPicked, pick } from '../selection';
import { useSignal } from '@preact/signals';
import { credit, lic, licName } from '../lib/license';
import { lang } from '../lib/prefs';
import { t } from '../lib/i18n';
import { assetBlob, canDownload, canFetch, fetchBlob, safeName, save, svgToPng, trimWav } from '../lib/download';
import { iconSvg } from '../providers/icons';
import { localUrl } from '../providers/local';
import { providerName, rejected, similarTo, teach, visible, groups, tab, localResults, chips } from '../engine';
import { coverage } from '../rank';
import { addToScene, marks, setMark } from '../board';
import * as player from '../player';
import type { Asset, Kind } from '../types';
import { closePreview, go, screen, selected, startAt } from './nav';
import { FavBtn, IconArt, Spec, Wave } from './tile';
import { Icon, IconBtn, bytes, copy, fmtFine, toast } from './bits';

const progress = { ctl: null as AbortController | null };
export async function download(a: Asset, url?: string) {
  if (!canDownload(a)) { toast(t('dlBlocked')); return; }
  progress.ctl?.abort(); const ctl = progress.ctl = new AbortController();
  try {
    toast(t('downloading', { p: '' })); let shown = 0;
    const { blob, name } = await assetBlob(a, url, ctl.signal, (d, total) => { if (Date.now() - shown < 200) return; shown = Date.now(); toast(t('downloading', { p: total ? Math.round(d / total * 100) + '%' : bytes(d) }), { label: t('cancel'), run: () => ctl.abort() }); });
    save(blob, name); toast(t('downloaded'));
  } catch { if (ctl.signal.aborted) return toast(t('cancel')); toast(a.page ? t('dlBlocked') : t('mediaFail')); }
}
export function similar(a: Asset) { similarTo(a); if (selected.value) selected.value = null; toast(t('similarNote')); if (screen.value !== 'search') go('search', { tab: a.kind }); else history.replaceState(null, '', location.hash.replace(/tab=\w+/, 'tab=' + tab.value)); scrollTo({ top: 0 }); }
export function putInScene(a: Asset) { const n = addToScene(a, a.matchedBy ?? ''); toast(t('addedScene', { x: t('sceneN', { n }) })); }
export const siblings = (a: Asset) => { const l = tab.value === 'local' ? visible(localResults.value) : visible(groups.value[a.kind as Kind].items); return l.length ? l : [a]; };
export function step(by: number) { const a = selected.value; if (!a) return; const l = siblings(a), i = l.findIndex(x => x.id === a.id); if (l.length > 1) { const n = l[(i + by + l.length) % l.length]; selected.value = n; requestAnimationFrame(() => document.querySelector(`[data-id="${CSS.escape(n.id)}"]`)?.scrollIntoView({ block: 'nearest' })); } }

/** The open video, so keyboard shortcuts can reach it. */
export const stageVideo: { el: HTMLVideoElement | null } = { el: null };
export const currentTime = (a: Asset) => a.kind === 'sfx' || a.kind === 'music' ? (player.now.value?.id === a.id ? player.at.value : 0) : stageVideo.el?.currentTime ?? 0;

function Video({ a, src }: { a: Asset; src: string }) {
  const v = useRef<HTMLVideoElement>(null), [p, setP] = useState(0), [d, setD] = useState(a.duration ?? 0), [on, setOn] = useState(false), [bad, setBad] = useState(false), m = marks.value[a.id] ?? {};
  useEffect(() => { stageVideo.el = v.current; setBad(false); const stopV = () => v.current?.pause(); addEventListener('amadal:audio', stopV); return () => { removeEventListener('amadal:audio', stopV); stageVideo.el = null; }; }, [src]);
  return <>{bad ? <p class="bad"><Icon n="alert-triangle" />{t('mediaFail')}</p> : <video ref={v} src={src} poster={a.thumb} playsInline preload="metadata" onClick={() => on ? v.current!.pause() : v.current!.play()} onPlay={() => { setOn(true); dispatchEvent(new CustomEvent('amadal:video')); }} onPause={() => setOn(false)} onTimeUpdate={e => { const el = e.currentTarget; setP(el.currentTime); if (m.out !== undefined && el.currentTime >= m.out && !el.paused) { el.currentTime = m.in ?? 0; } }} onLoadedMetadata={e => { const el = e.currentTarget, at = startAt.value; if (Number.isFinite(el.duration)) setD(el.duration); if (at?.id === a.id) { el.currentTime = at.t; startAt.value = null; } }} onError={() => setBad(true)} />}
    <div class="ctl" dir="ltr"><IconBtn n={on ? 'player-pause' : 'player-play'} label={on ? t('pause') : t('play')} onClick={() => on ? v.current?.pause() : v.current?.play()} />
      <div class="track"><input type="range" min="0" max={d || 1} step="0.05" value={p} aria-label={t('position')} aria-valuetext={fmtFine(p)} onInput={e => { const x = +e.currentTarget.value; setP(x); if (v.current) v.current.currentTime = x; }} />{d > 0 && m.in !== undefined && <u style={{ left: m.in / d * 100 + '%' }} />}{d > 0 && m.out !== undefined && <u style={{ left: m.out / d * 100 + '%' }} />}</div><output>{fmtFine(p)} / {fmtFine(d)}</output></div></>;
}
function Lottie({ a }: { a: Asset }) {
  const box = useRef<HTMLDivElement>(null), [bad, setBad] = useState(false);
  // The light build has no expression support, so a Lottie file cannot run code here.
  useEffect(() => { let anim: { destroy(): void } | undefined, dead = false; (async () => { try { const data = JSON.parse(await a.file!.text()); const strip = (o: unknown): void => { if (Array.isArray(o)) o.forEach(strip); else if (o && typeof o === 'object') { const r = o as Record<string, unknown>; if (typeof r.x === 'string') delete r.x; if (typeof r.p === 'string' && 'u' in r && !String(r.p).startsWith('data:image/')) { r.p = ''; r.u = ''; } Object.values(r).forEach(strip); } }; strip(data); const l = (await import('lottie-web/build/player/lottie_light')).default; if (!dead) anim = l.loadAnimation({ container: box.current!, renderer: 'svg', loop: true, autoplay: !matchMedia('(prefers-reduced-motion: reduce)').matches, animationData: data }); } catch { setBad(true); } })(); return () => { dead = true; anim?.destroy(); }; }, [a.id]);
  return bad ? <p class="bad">{t('mediaFail')}</p> : <div class="lottie" ref={box} />;
}
export function Marks({ a }: { a: Asset }) {
  const m = marks.value[a.id] ?? {}, snd = a.kind === 'sfx' || a.kind === 'music'; useEffect(() => { if (snd) player.loopMarks.value = m; return () => { player.loopMarks.value = {}; }; }, [m.in, m.out, a.id]);
  const wav = snd && (m.in !== undefined || m.out !== undefined) && !lic(a).nd && (a.file || canFetch(a.preview));
  const run = async () => { try { save(await trimWav(a.file ?? await fetchBlob(a.preview!), m.in ?? 0, m.out ?? (player.dur.value || a.duration || 9e9)), safeName(a.title) + '.wav'); } catch { toast(t('wavFail')); } };
  return <div class="marks"><button type="button" class="chip" onClick={() => setMark(a, 'in', currentTime(a))}>{t('markIn')} <bdi>{m.in !== undefined ? fmtFine(m.in) : ''}</bdi></button><button type="button" class="chip" onClick={() => setMark(a, 'out', currentTime(a))}>{t('markOut')} <bdi>{m.out !== undefined ? fmtFine(m.out) : ''}</bdi></button>
    {(m.in !== undefined || m.out !== undefined) && <button type="button" class="link" onClick={() => { setMark(a, 'in'); setMark(a, 'out'); }}>{t('clearMarks')}</button>}{snd && <button type="button" class="chip" aria-pressed={player.looping.value} onClick={() => (player.looping.value = !player.looping.value)}><Icon n="repeat" s={15} />{t('loop')}</button>}{wav && <button type="button" class="chip" onClick={run}><Icon n="scissors" s={15} />{t('exportWav')}</button>}{!snd && <small>{t('marksNote')}</small>}</div>;
}
const INKS = ['#F2F7F4', '#15241E', '#67E5A3', '#F5BF60', '#FF8686', '#80C6FF'];
function VectorTools({ a, ink, stroke }: { a: Asset; ink: { value: string }; stroke: { value: number } }) {
  const [px, setPx] = useState(512), h = a.width && a.height ? a.height / a.width : 1;
  const text = async () => a.svg ? iconSvg(a, { size: 256, color: ink.value, stroke: stroke.value }) : (await fetchBlob(a.preview!)).text();
  return <div class="vec">{a.svg && <><div class="inks" role="group" aria-label={t('color')}>{INKS.map(c => <button type="button" aria-label={c} title={c} aria-pressed={ink.value === c} style={{ '--c': c }} onClick={() => (ink.value = c)} />)}<input type="color" value={ink.value} aria-label={t('color')} onInput={e => (ink.value = e.currentTarget.value)} /></div>{a.svg.style === 'outline' && <label class="rng"><span>{t('stroke')}</span><input type="range" min="0.75" max="3" step="0.25" value={stroke.value} onInput={e => (stroke.value = +e.currentTarget.value)} /></label>}</>}
    <div class="exp"><button type="button" class="btn" onClick={async () => save(new Blob([await text()], { type: 'image/svg+xml' }), safeName(a.title) + '.svg')}><Icon n="download" s={18} />{t('exportSvg')}</button><button type="button" class="btn soft" onClick={async () => save(await svgToPng(await text(), px, Math.round(px * h)), `${safeName(a.title)}-${px}.png`)}>{t('exportPng')}</button><select value={px} aria-label={t('size')} onChange={e => setPx(+e.currentTarget.value)}>{[128, 256, 512, 1024, 2048].map(p => <option value={p}>{p}</option>)}</select></div>
    {a.svg && <button type="button" class="link" onClick={async () => toast(await copy(await text()) ? t('copied') : t('copyFail'))}><Icon n="copy" s={15} />{t('copySvg')}</button>}</div>;
}
const MIN = 340, clamp = (w: number) => Math.round(Math.max(MIN, Math.min(w, innerWidth * .6)));
/** Drag the edge, or use the arrow keys on it, to make the panel wider or narrower. */
function Grip() {
  const rtl = document.documentElement.dir === 'rtl', by = (d: number) => { panel.value = clamp(panel.value + d); };
  return <div class="grip" role="separator" aria-orientation="vertical" tabIndex={0} aria-label={t('resize')} aria-valuenow={panel.value} aria-valuemin={MIN} aria-valuemax={Math.round(innerWidth * .6)}
    onPointerDown={e => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) panel.value = clamp(rtl ? e.clientX : innerWidth - e.clientX); }}
    onKeyDown={e => { const out = e.key === (rtl ? 'ArrowRight' : 'ArrowLeft'), into = e.key === (rtl ? 'ArrowLeft' : 'ArrowRight'); if (out || into) { e.preventDefault(); e.stopPropagation(); by(out ? 24 : -24); } }} />;
}
/** Says when a shot was found with a wider wording than the place that was asked for. */
function placeOpen(a: Asset) { const c = chips.value.find(x => x.active && x.place && (a.matchedBy === x.query || x.alts?.includes(a.matchedBy ?? '') || x.photo?.some(p => a.matchedBy?.startsWith(p)))); return c?.place && a.kind !== 'icon' && a.provider !== 'peeps' && !a.file && !coverage(c.place, a) ? c.place : ''; }
export function Preview() {
  const a = selected.value!, box = useRef<HTMLDivElement>(null), [q, setQ] = useState(-1), [z, setZ] = useState(false), [bad, setBad] = useState(false), ink = useSignal(INKS[0]), stroke = useSignal(1.75);
  useEffect(() => { if (a.provider === 'archive' && !a.preview) archiveMedia(a).then(m => { if (selected.value?.id === a.id) selected.value = { ...selected.value, ...m }; }, () => {}); }, [a.id]);
  useEffect(() => { setQ(-1); setZ(false); setBad(false); box.current?.scrollTo(0, 0); box.current?.focus({ preventScroll: true }); }, [a.id]);
  const snd = a.kind === 'sfx' || a.kind === 'music', lottie = a.format === 'json', vid = !lottie && (a.kind === 'video' || a.kind === 'motion'), playable = a.variants?.filter(v => !/\.(mov|avi)$/i.test(v.url)) ?? [];
  const src = localUrl(a) ?? (q >= 0 ? playable[q]?.url : a.preview) ?? '', art = ['peeps', 'fluent', 'flags'].includes(a.provider), font = a.kind === 'font', vector = !!a.svg || art, playingNow = player.now.value?.id === a.id && player.playing.value, big = a.kind !== 'icon' && !font && !vid && !snd && !lottie;
  const row = (k: string, v?: preact.ComponentChildren) => <><dt>{k}</dt><dd>{v || <i>{t('unknown')}</i>}</dd></>;
  return <div ref={box} class="drawer" role="dialog" aria-label={a.title} tabIndex={-1}><Grip />
    <header><IconBtn n="chevron-left" cls="flip" label={t('prev')} onClick={() => step(-1)} /><IconBtn n="chevron-right" cls="flip" label={t('next')} onClick={() => step(1)} /><span class="gap" /><IconBtn n={isPicked(a.id) ? 'check' : 'plus'} cls={'pick-one' + (isPicked(a.id) ? ' on' : '')} label={isPicked(a.id) ? t('unpick') : t('pick')} pressed={isPicked(a.id)} onClick={() => pick(a)} /><FavBtn a={a} /><IconBtn n="x" label={t('close')} onClick={closePreview} /></header>
    <div class={'stagebox' + (a.provider === 'peeps' ? ' paper' : '') + (z ? ' z' : '')}>
      {font ? <Spec a={a} size={46} /> : a.kind === 'icon' ? <IconArt a={a} size={150} color={ink.value} stroke={stroke.value} /> : lottie ? <Lottie a={a} /> : vid ? <Video key={a.id + q} a={a} src={src} /> : snd ? <div class="snd"><IconBtn n={playingNow ? 'player-pause' : 'player-play'} cls="pp" label={playingNow ? t('pause') : t('play')} onClick={() => player.toggle(a)} /><Wave key={a.id} a={a} h={72} big />{player.failed.value === a.id && <p class="bad">{t('mediaFail')}</p>}</div>
        : bad ? <p class="bad"><Icon n="alert-triangle" />{t('mediaFail')}</p> : <img src={art || a.file ? src : z ? src : a.thumb ?? src} alt={a.title} onError={() => setBad(true)} onClick={() => setZ(!z)} />}
      {big && <IconBtn n="zoom-in" cls="zoom" label={t('zoom')} pressed={z} onClick={() => setZ(!z)} />}
    </div>
    <div class="info"><h2 dir="auto">{a.title}</h2>
      <div class="acts"><button type="button" class={'btn' + (vector ? ' soft' : '')} onClick={() => putInScene(a)}><Icon n="plus" s={18} />{t('addScene')}</button>{!vector && (canDownload(a) ? <button type="button" class="btn soft" onClick={() => download(a, q >= 0 ? playable[q]?.url : undefined)}><Icon n="download" s={18} />{t('download')}</button> : null)}{a.page && <a class="btn soft" href={a.page} target="_blank" rel="noopener noreferrer"><Icon n="external-link" s={18} />{t('openSource')}</a>}</div>
      {vector && <VectorTools a={a} ink={ink} stroke={stroke} />}{font && !localOnly.value && <label class="sample"><span>{t('sampleL')}</span><input dir="auto" value={fontSample.value} onInput={x => (fontSample.value = x.currentTarget.value.slice(0, 80))} /></label>}{a.license === 'unknown' && !a.file && <p class="hint warnt"><Icon n="alert-triangle" s={16} />{t('refOnly')}</p>}{(vid || snd) && <Marks a={a} />}
      {vid && playable.length > 1 && <label class="sel on"><span>{t('quality')}</span><select value={q} onChange={e => setQ(+e.currentTarget.value)}><option value={-1}>{a.previewIs === 'preview' ? t('isPreview') : t('isOriginal')}</option>{playable.map((v, i) => <option value={i}>{v.label}{v.height ? ` · ${v.height}p` : ''}{v.bytes ? ` · ${bytes(v.bytes)}` : ''}</option>)}</select></label>}
      <dl>{row(t('creator'), a.creator && (a.creatorUrl ? <a href={a.creatorUrl} target="_blank" rel="noopener noreferrer"><bdi>{a.creator}</bdi></a> : <bdi>{a.creator}</bdi>))}
        {a.license !== 'local' && row(t('license'), licName(a) && a.license !== 'unknown' && (a.licenseUrl ?? lic(a).url ? <a href={a.licenseUrl ?? lic(a).url} target="_blank" rel="noopener noreferrer"><bdi>{licName(a)}</bdi></a> : licName(a)))}
        {row(t('provider'), a.file ? <bdi>{a.path}</bdi> : [providerName(a.provider), a.source].filter(Boolean).join(' · '))}
        {!snd && !font && a.kind !== 'icon' && row(t('dimensions'), a.width && a.height && !vector ? <bdi>{a.width} × {a.height}</bdi> : vector ? 'SVG' : undefined)}{(vid || snd) && row(t('duration'), a.duration ? <bdi>{fmtFine(a.duration)}</bdi> : undefined)}
        {row(t('format'), a.format?.toUpperCase())}{!vector && row(t('fileSize'), a.bytes && <bdi>{bytes(a.bytes)}</bdi>)}{a.date && row(t('added'), new Date(a.date).toLocaleDateString(lang.value === 'ar' ? 'ar-MA-u-nu-latn' : lang.value))}
        {(snd || vid) && !a.file && row(t('quality'), a.previewIs === 'preview' ? t('isPreview') : t('isOriginal'))}{a.matchedBy && row(t('foundBy'), <bdi>{a.matchedBy}</bdi>)}</dl>
      {placeOpen(a) && <p class="hint"><Icon n="info-circle" s={16} />{t('placeOpen', { p: placeOpen(a) })}</p>}
      {!a.file && <div class="credit"><p dir="auto">{credit(a)}</p><button type="button" class="chip" onClick={async () => toast(await copy(credit(a)) ? t('copied') : t('copyFail'))}><Icon n="copy" s={15} />{t('copyCredit')}</button></div>}
      <div class="chips"><button type="button" class="chip" onClick={() => similar(a)}><Icon n="sparkles" s={15} />{t('findSimilar')}</button>{!a.file && <button type="button" class="chip" onClick={() => { rejected.value = new Set([...rejected.value, a.id]); teach(a, -1); selected.value = null; toast(t('hidden'), { label: t('undo'), run: () => { const s = new Set(rejected.value); s.delete(a.id); rejected.value = s; teach(a, 1); } }); }}><Icon n="eye-off" s={15} />{t('hide')}</button>}</div>
      {a.tags.length > 0 && <p class="tags" dir="auto">{a.tags.slice(0, 12).map(x => <bdi>{x}</bdi>)}</p>}
    </div>
  </div>;
}
