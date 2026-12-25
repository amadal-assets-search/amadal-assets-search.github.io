import { useEffect, useRef, useState } from 'preact/hooks';
import { dataSaver, fontSample, isFav, localOnly, thumbSize, toggleFav } from '../lib/prefs';
import { licName } from '../lib/license';
import { isPicked, pick, pickTo, remember } from '../selection';
import { signal } from '@preact/signals';
import { num, t, type Key } from '../lib/i18n';
import { iconSvg } from '../providers/icons';
import { localUrl, setLocalMeta } from '../providers/local';
import { waveform } from '../providers/openverse';
import { peaks, canDownload, canFetch, fetchBlob } from '../lib/download';
import { loadFont } from '../providers/fonts';
import { groups, matchOf, providerName, query, refBy, reference, tab, teach } from '../engine';
import * as player from '../player';
import type { Asset } from '../types';
import { focusId, open, selected } from './nav';
import { REFBY } from './results';
import { download, putInScene, similar } from './preview';
import { Icon, IconBtn, fmt, type Glyph } from './bits';

export function FavBtn({ a }: { a: Asset }) { const on = isFav(a.id); return <IconBtn n={on ? 'bookmark-filled' : 'bookmark'} cls={'fav' + (on ? ' on' : '')} label={on ? t('unfav') : t('fav')} pressed={on} onClick={e => { e.stopPropagation(); if (toggleFav(a)) teach(a, 1); }} />; }
/** Picks a shot for the dock. With Shift it picks everything since the last one. */
export function PickBtn({ a, list }: { a: Asset; list: string }) { const on = isPicked(a.id); return <IconBtn n="check" cls={'pick-one' + (on ? ' on' : '')} label={`${on ? t('unpick') : t('pick')}: ${a.title}`} pressed={on} onClick={e => { e.stopPropagation(); e.shiftKey ? pickTo(a, list) : pick(a, list); }} />; }

export function IconArt({ a, size = 40, color, stroke }: { a: Asset; size?: number; color?: string; stroke?: number }) {
  const [svg, set] = useState('');
  useEffect(() => { let on = true; if (a.svg) iconSvg(a, { size, color, stroke }).then(s => on && set(s), () => {}); return () => { on = false; }; }, [a.id, size, color, stroke]);
  // Only bundled Tabler paths are placed inline. SVG files from anywhere else are shown through <img>, which cannot run scripts.
  return a.svg ? <span class="svg" dangerouslySetInnerHTML={{ __html: svg }} /> : <img src={localUrl(a) ?? a.thumb} alt="" width={size} height={size} />;
}

/** The one clip playing on hover. Entering another stops the last. */
const live = signal('');
/** Muted video that plays after a short pause and follows the pointer, so a clip can be scrubbed before opening it. */
function HoverVideo({ a }: { a: Asset }) {
  const v = useRef<HTMLVideoElement>(null), [x, setX] = useState(-1), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), local = !!a.file, src = localUrl(a) ?? a.preview, on = live.value === a.id;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const enter = (e: PointerEvent) => { if (e.pointerType === 'touch' || dataSaver.value || !src) return; timer.current = setTimeout(() => (live.value = a.id), 280); };
  const leave = () => { clearTimeout(timer.current); if (live.peek() === a.id) live.value = ''; setX(-1); };
  const move = (e: PointerEvent) => { const el = v.current; if (!on || !el || !Number.isFinite(el.duration)) return; const r = (e.currentTarget as HTMLElement).getBoundingClientRect(), p = Math.max(0, Math.min(.995, (e.clientX - r.left) / r.width)); setX(p); el.pause(); if (!el.seeking) el.currentTime = p * el.duration; clearTimeout(timer.current); if (!calm) timer.current = setTimeout(() => el.play().catch(() => {}), 650); };
  useEffect(() => leave, []);
  return <div class="media" onPointerEnter={enter} onPointerLeave={leave} onPointerMove={move}>
    {a.thumb ? <img src={a.thumb} alt="" loading="lazy" decoding="async" /> : local ? <video src={src + '#t=0.5'} preload="metadata" muted playsInline onLoadedMetadata={e => { const el = e.currentTarget; setLocalMeta(a.id, { duration: el.duration, width: el.videoWidth || undefined, height: el.videoHeight || undefined }); }} /> : null}
    {on && <video ref={v} class="live" src={src} muted playsInline loop preload="auto" onLoadedData={e => !calm && x < 0 && e.currentTarget.play().catch(() => {})} onTimeUpdate={e => { const el = e.currentTarget; if (!el.paused && el.duration) setX(el.currentTime / el.duration); }} />}
    {on && x >= 0 && <i class="scrub"><i style={{ width: x * 100 + '%' }} /></i>}
  </div>;
}
const ratio = (a: Asset) => a.width && a.height ? Math.max(.5, Math.min(2.4, a.width / a.height)) : a.kind === 'video' || a.kind === 'motion' ? 16 / 9 : 4 / 3;
/** Only sizes the source reported. */
const sizeOf = (a: Asset) => !a.width || !a.height || a.format === 'svg' ? '' : a.kind === 'video' ? (Math.min(a.width, a.height) >= 2160 ? '4K' : Math.min(a.width, a.height) + 'p') : `${a.width} × ${a.height}`;
const from = (a: Asset) => a.file ? t('localTab') : providerName(a.provider);

const AddBtn = ({ a }: { a: Asset }) => <IconBtn n="plus" cls="add-one" label={t('addScene')} onClick={e => { e.stopPropagation(); putInScene(a); }} />;
const icon0 = (a: Asset) => a.kind === 'icon';
const KIND: Partial<Record<Asset['kind'], [Glyph, Key]>> = { image: ['photo', 'photo1'], video: ['movie', 'video'], motion: ['sparkles', 'motion'], illustration: ['brush', 'illustration'] };

export function Tile({ a, list, box, whole }: { a: Asset; list: string; box?: { w: number; h: number }; whole?: boolean }) {
  const [bad, setBad] = useState(false), ref = reference.value, match = ref && !icon0(a) ? matchOf(a) : -1, sel = selected.value?.id === a.id, picked = isPicked(a.id), kind = KIND[a.kind]; remember(a);
  const video = a.kind === 'video' || (a.kind === 'motion' && a.format !== 'json'), icon = a.kind === 'icon', px = sizeOf(a), short = a.kind === 'video' ? px : Math.max(a.width ?? 0, a.height ?? 0) >= 3840 && a.format !== 'svg' ? '4K' : '';
  return <article class={'tile ' + a.kind + (sel ? ' picked' : '') + (picked ? ' chosen' : '') + (a.provider === 'peeps' ? ' paper' : '') + (whole ? ' whole' : '') + (box && box.w < 200 ? ' tiny' : '')} data-id={a.id} data-list={list}>
    <button type="button" class="open" onClick={e => e.shiftKey ? pickTo(a, list) : e.ctrlKey || e.metaKey ? pick(a, list) : open(a)} onFocus={() => (focusId.value = a.id)} onPointerEnter={() => (focusId.value = a.id)} aria-label={a.title}>
      <div class="frame" style={box ? { height: box.h + 'px' } : { aspectRatio: icon ? '1' : video ? '16/9' : String(ratio(a)) }}>
        {icon ? <IconArt a={a} size={Math.round(thumbSize.value / 6)} /> : video ? <HoverVideo a={a} /> : a.format === 'json' ? <span class="ph"><Icon n="sparkles" s={32} /></span>
          : bad || !(a.thumb || a.file) ? <span class="ph"><Icon n="alert-triangle" /></span> : <img src={localUrl(a) ?? a.thumb} alt="" loading="lazy" decoding="async" onError={() => setBad(true)} onLoad={e => a.file && setLocalMeta(a.id, { width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })} />}
        {!icon && <span class="scrim"><b dir="auto">{a.title}</b><small>{[px, from(a), licName(a) || (a.file ? '' : t('unknown'))].filter(Boolean).join(' · ')}</small></span>}
        {!icon && <span class="tags2">{a.duration !== undefined && video ? <span class="pill time"><Icon n="player-play" s={13} />{fmt(a.duration)}</span> : <i />}{ref && match >= 0 ? <span class="pill like">{t(REFBY[refBy.value])} {num(Math.round(match * 100))}</span> : kind && <span class="pill"><Icon n={kind[0]} s={14} />{a.provider === 'pixabay' ? <span class="src">Pixabay</span> : t(kind[1])}{short && <><s /><span class="q">{short}</span></>}</span>}</span>}
      </div>
      {icon && <span class="cap"><b dir="auto">{a.title}</b></span>}
    </button><PickBtn a={a} list={list} /><div class="over"><FavBtn a={a} /><AddBtn a={a} /></div>{!icon && <div class="under"><IconBtn n="sparkles" label={t('findSimilar')} onClick={() => similar(a)} />{canDownload(a) && !a.file && <IconBtn n="download" label={t('download')} onClick={() => download(a)} />}</div>}
  </article>;
}
/** A font's own letters, loaded once the card is on screen. */
export function Spec({ a, size }: { a: Asset; size?: number }) {
  const box = useRef<HTMLDivElement>(null), [face, set] = useState(''), [bad, setBad] = useState(false), ar = a.tags.includes('arabic'), typed = fontSample.value || (tab.value === 'font' && groups.value.font.pulls.some(p => p.sample) ? query.value.slice(0, 60) : ''), text = typed || (ar ? 'أهلا بالعالم Hello' : 'Amadal Creative');
  useEffect(() => { if (localOnly.value) return; const o = new IntersectionObserver(x => { if (x.some(i => i.isIntersecting)) { o.disconnect(); loadFont(a).then(set, () => setBad(true)); } }, { rootMargin: '200px' }); o.observe(box.current!); return () => o.disconnect(); }, [a.id, localOnly.value]);
  return <div ref={box} class="spec" dir="auto" style={{ fontFamily: face || 'inherit', opacity: face ? 1 : .35, ...(size ? { fontSize: size + 'px' } : {}) }}>{localOnly.value ? <small>{t('sampleOff')}</small> : bad ? <small>{t('mediaFail')}</small> : text}</div>;
}
export function FontTile({ a, list }: { a: Asset; list: string }) {
  remember(a); return <article class={'tile font' + (selected.value?.id === a.id ? ' picked' : '') + (isPicked(a.id) ? ' chosen' : '')} data-id={a.id} data-list={list}>
    <button type="button" class="open" onClick={() => open(a)} onFocus={() => (focusId.value = a.id)} onPointerEnter={() => (focusId.value = a.id)} aria-label={a.title}><div class="frame"><Spec a={a} /></div><span class="cap"><b>{a.title}</b><small>{[a.tags.includes('arabic') && t('arabicF'), licName(a).replace('SIL Open Font License', 'OFL'), a.format?.toUpperCase()].filter(Boolean).join(' · ')}</small></span></button>
    <PickBtn a={a} list={list} /><div class="over"><FavBtn a={a} /><AddBtn a={a} /></div></article>;
}
/** A sound inside the mixed gallery. */
export function SoundCard({ a, list }: { a: Asset; list: string }) {
  remember(a); const mine = player.now.value?.id === a.id, on = mine && player.playing.value;
  return <article class={'tile sound' + (isPicked(a.id) ? ' chosen' : '')} data-id={a.id} data-list={list} style={{ height: '100%' }}><div class="scard frame">
    <IconBtn n={on ? 'player-pause' : 'player-play'} cls="pp" label={(on ? t('pause') : t('play')) + ' ' + a.title} onClick={() => player.toggle(a)} /><Wave a={a} />
    <button type="button" class="open" onClick={() => open(a)} onFocus={() => (focusId.value = a.id)} onPointerEnter={() => (focusId.value = a.id)}><b dir="auto">{a.title}</b><span dir="ltr">{a.duration ? fmt(a.duration) : ''}</span></button></div><PickBtn a={a} list={list} /><div class="over"><FavBtn a={a} /><AddBtn a={a} /></div></article>;
}

const waves = new Map<string, Promise<number[]>>();
export const waveOf = (a: Asset) => { let p = waves.get(a.id); if (!p) waves.set(a.id, p = a.waveform ? waveform(a.waveform) : a.file ? peaks(a.file) : canFetch(a.preview) && (a.bytes ?? 0) < 15e6 ? fetchBlob(a.preview!).then(b => peaks(b)) : Promise.reject(new Error('none'))); return p; };

/** Drawn from the sound's own data. With no data it stays a plain timeline and never pretends to be a waveform. */
export function Wave({ a, h = 44, big }: { a: Asset; h?: number; big?: boolean }) {
  const cv = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), [pts, set] = useState<number[] | null>(null), [seen, setSeen] = useState(!!big), [none, setNone] = useState(false);
  const mine = player.now.value?.id === a.id, d = (mine && player.dur.value) || a.duration || 0, p = mine && d ? player.at.value / d : 0, m = player.loopMarks.value;
  useEffect(() => { if (seen) return; const o = new IntersectionObserver(e => e.some(x => x.isIntersecting) && setSeen(true), { rootMargin: '100px' }); o.observe(box.current!); return () => o.disconnect(); }, []);
  useEffect(() => { if (!seen) return; let on = true; waveOf(a).then(x => on && (x.length ? set(x) : setNone(true)), () => on && setNone(true)); return () => { on = false; }; }, [seen, a.id]);
  useEffect(() => {
    const c = cv.current; if (!c || !pts) return; const w = c.clientWidth || 300, r = Math.min(2, devicePixelRatio), g = c.getContext('2d')!; c.width = w * r; c.height = h * r; g.scale(r, r);
    const n = Math.floor(w / 3), mx = Math.max(...pts, .01), css = getComputedStyle(c), a1 = css.getPropertyValue('--key'), a0 = css.getPropertyValue('--wave');
    for (let i = 0; i < n; i++) { const from = Math.floor(i / n * pts.length), to = Math.max(from + 1, Math.floor((i + 1) / n * pts.length)); let v = 0; for (let k = from; k < to; k++) v = Math.max(v, pts[k]); const b = Math.max(2, v / mx * (h - 4)); g.fillStyle = i / n < p ? a1 : a0; g.fillRect(i * 3, (h - b) / 2, 2, b); }
  }, [pts, p, h]);
  const seek = (e: MouseEvent) => { e.stopPropagation(); const r = box.current!.getBoundingClientRect(); player.toggle(a, Math.max(0, Math.min(.99, (e.clientX - r.left) / r.width)) * d); };
  return <div ref={box} class={'wave' + (none ? ' flat' : '')} dir="ltr" style={{ height: h + 'px' }} onClick={seek}>
    {pts ? <canvas ref={cv} style={{ height: h + 'px' }} /> : <span class="line"><i style={{ width: p * 100 + '%' }} /></span>}
    {mine && d > 0 && m.in !== undefined && <u class="mk" style={{ left: m.in / d * 100 + '%' }} />}{mine && d > 0 && m.out !== undefined && <u class="mk" style={{ left: m.out / d * 100 + '%' }} />}
  </div>;
}
export function SoundRow({ a, list }: { a: Asset; list: string }) {
  remember(a); const mine = player.now.value?.id === a.id, on = mine && player.playing.value;
  return <article class={'tile srow' + (selected.value?.id === a.id ? ' picked' : '') + (isPicked(a.id) ? ' chosen' : '')} data-id={a.id} data-list={list}>
    <IconBtn n={on ? 'player-pause' : 'player-play'} cls="pp" label={(on ? t('pause') : t('play')) + ' ' + a.title} onClick={() => player.toggle(a)} />
    <button type="button" class="open" onClick={() => open(a)} onFocus={() => (focusId.value = a.id)} onPointerEnter={() => (focusId.value = a.id)}><b dir="auto">{a.title}</b><small>{[a.creator, licName(a), a.source].filter(Boolean).join(' · ')}</small></button>
    <Wave a={a} /><span class="time" dir="ltr">{a.duration ? fmt(a.duration) : '–:––'}</span><span class={'tag' + (a.previewIs === 'preview' ? ' warn' : '')}>{a.previewIs === 'preview' ? t('isPreview') : t('isOriginal')}</span><div class="over"><FavBtn a={a} /><PickBtn a={a} list={list} /></div>
  </article>;
}
