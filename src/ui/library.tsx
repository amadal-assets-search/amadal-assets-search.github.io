import { useEffect, useRef, useState } from 'preact/hooks';
import { num, t } from '../lib/i18n';
import * as e from '../engine';
import { likeness, videoLooks } from '../lib/perceptual';
import { canPickFolder, clearLocal, fromInput, localFiles, localUrl, pickFolder } from '../providers/local';
import { cancelPictures, deleteIndex, deletePictures, findPictures, indexed, indexPictures, likePicture, pausePictures, pictures, readable, resumePictures, turnOnPictures, type Hit } from '../pictures';
import { CLIP } from '../semantic-model';
import type { Asset } from '../types';
import { open, startAt } from './nav';
import { AssetList } from './gallery';
import { tabName } from './results';
import { bytes, fmt, Icon, toast } from './bits';

/** The person's own folders: names first, and what the pictures show only when they ask for it. */
export function Library() {
  const [q, set] = useState(e.query.peek());
  return <main id="main" class="results library"><header class="bhead"><h1>{t('library')}</h1>{localFiles.value.length > 0 && <form class="find slim" role="search" onSubmit={x => { x.preventDefault(); e.runSearch(q.trim(), true); }}><input id="q" type="search" dir="auto" value={q} placeholder={t('localLink')} aria-label={t('localLink')} onInput={x => set(x.currentTarget.value)} /><button class="btn submit">{t('search')}</button></form>}</header><LocalTab /></main>;
}
export function LocalPick() {
  const dirIn = useRef<HTMLInputElement>(null), files = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false), [denied, setDenied] = useState(false);
  const done = (n: number) => { setBusy(false); toast(t('localAdded', { n: num(n) })); };
  const folder = async () => { setDenied(false); if (!canPickFolder()) { dirIn.current!.click(); return; } setBusy(true); const r = await pickFolder(); setBusy(false); if (r === 'denied') setDenied(true); else if (r !== 'cancel') done(r); };
  const take = (l: FileList | null) => { if (l?.length) { setBusy(true); fromInput(l).then(done); } };
  return <div class="pick"><p>{t('localBody')}</p><div class="chips"><button type="button" class="btn" disabled={busy} onClick={folder}><Icon n="folder" s={18} />{busy ? t('localReading') : t('pickFolder')}</button><button type="button" class="btn soft" disabled={busy} onClick={() => files.current!.click()}>{t('pickFiles')}</button>{localFiles.value.length > 0 && <button type="button" class="link" onClick={clearLocal}>{t('forget')}</button>}</div>
    {denied && <p class="note warn" role="alert"><span><Icon n="alert-triangle" s={17} />{t('localDenied')}</span></p>}
    <input ref={dirIn} type="file" hidden multiple {...{ webkitdirectory: true }} onChange={ev => take(ev.currentTarget.files)} /><input ref={files} type="file" hidden multiple accept="image/*,video/*,audio/*,.json,.txt,.svg" onChange={ev => take(ev.currentTarget.files)} /></div>;
}
export function LocalTab() {
  const items = e.visible(e.localResults.value), kinds = e.KINDS.filter(k => items.some(a => a.kind === k)), ref = e.reference.value;
  useEffect(() => { if (ref || e.filters.value.color) e.ensureLooks(items.filter(a => a.kind === 'image')); }, [ref, items.length, e.filters.value.color]);
  return <><LocalPick /><Pictures />{ref && items.some(a => a.kind === 'video') && <Frames items={items.filter(a => a.kind === 'video').slice(0, 40)} />}{localFiles.value.length > 0 && !items.length && <div class="none"><h2>{t('noResults', { x: e.query.value })}</h2></div>}{kinds.map(k => <section class="group"><header><h2>{tabName(k)}</h2><p class="count">{num(items.filter(a => a.kind === k).length)}</p></header><AssetList kind={k} list={'local-' + k} items={items.filter(a => a.kind === k)} /></section>)}</>;
}
/** Optional search inside the person's own pictures and clips. */
function Pictures() {
  const s = pictures.value, all = readable(localFiles.value), n = all.filter(a => indexed.value.has(a.id)).length, [hits, setHits] = useState<Hit[] | null>(null), typed = e.query.value.trim(), planned = e.chips.value.filter(c => c.active && !c.negated).map(c => c.query).slice(0, 3).join(' and '), wordings = [...new Set([typed.length < 40 && /^[\x20-\x7e]+$/.test(typed) ? typed.toLowerCase() : '', planned.toLowerCase()])].filter(Boolean), words = wordings.join(' · ');
  const ref = e.reference.value;
  useEffect(() => { if ((!words && !ref?.file) || !n || s.state !== 'ready') { setHits(null); return; } let on = true; (ref?.file ? likePicture(ref.file, all) : findPictures(wordings, all)).then(h => on && setHits(h), () => {}); return () => { on = false; }; }, [words, n, s.state, ref]);
  if (!all.length) return null;
  return <section class="note see"><div><b>{t('clipTitle')}</b><p>{t('clipBody')}</p></div>
    <div class="chips">{s.state === 'off' || s.state === 'error' ? <button type="button" class="btn soft" onClick={turnOnPictures}><Icon n="cpu-2" s={18} />{t('clipOn', { x: CLIP.mb })}</button> : s.state === 'loading' ? <><span class="tag">{t('semLoading', { x: s.total ? `${bytes(s.loaded)} / ${bytes(s.total)}` : '…' })}</span><button type="button" class="link" onClick={cancelPictures}>{t('cancel')}</button></>
      : s.state === 'indexing' || s.state === 'paused' ? <><span class="tag" role="status">{t(s.state === 'paused' ? 'clipPaused' : 'clipBusy', { n: num(s.done), t: num(s.of) })}</span><progress max={s.of || 1} value={s.done} aria-label={t('clipRun')} /><button type="button" class="btn soft" onClick={s.state === 'paused' ? resumePictures : pausePictures}><Icon n={s.state === 'paused' ? 'player-play' : 'player-pause'} s={17} />{t(s.state === 'paused' ? 'clipResume' : 'clipPause')}</button><button type="button" class="link" onClick={cancelPictures}>{t('cancel')}</button></> : <>{n < all.length && s.bad + n < all.length && <button type="button" class="btn soft" onClick={() => indexPictures(localFiles.value)}>{t('clipRun')} ({num(all.length - n)})</button>}<span class="tag ok">{t('clipReady', { n: num(n) })}</span></>}
      {n > 0 && s.state === 'ready' && <button type="button" class="link quiet" onClick={deleteIndex}>{t('clipForget')}</button>}{s.state !== 'loading' && <button type="button" class="link quiet" onClick={deletePictures}>{t('clipDelete')}</button>}</div>
    {s.state === 'error' && <p class="warn">{t('semFail', { x: s.error ?? '' })}</p>}{s.bad > 0 && <p>{t('clipBad', { n: num(s.bad) })}</p>}
    {hits && <div class="hits"><p>{ref?.file ? t('clipLike') : <>{t('clipFor')}: <code><bdi>{words}</bdi></code></>}</p>{hits.length ? <div class="hitrow">{hits.slice(0, 12).map(h => <button type="button" key={h.a.id} aria-label={h.a.title + (h.t !== undefined ? ' ' + fmt(h.t) : '')} onClick={() => { startAt.value = h.t === undefined ? null : { id: h.a.id, t: h.t }; open(h.a); }}>{h.a.kind === 'video' ? <video src={`${localUrl(h.a)}#t=${h.t!.toFixed(1)}`} muted preload="metadata" /> : <img src={localUrl(h.a)} alt="" />}{h.t !== undefined && <span class="pill time">{fmt(h.t)}</span>}</button>)}</div> : <p>{t('clipNone')}</p>}</div>}
  </section>;
}
function Frames({ items }: { items: Asset[] }) {
  const [n, setN] = useState(-1), [hits, setHits] = useState<{ a: Asset; t: number; s: number }[]>([]), ctl = useRef<AbortController | undefined>(undefined); useEffect(() => () => ctl.current?.abort(), []);
  const run = async () => { ctl.current = new AbortController(); const sig = ctl.current.signal, out: typeof hits = []; setHits([]); for (let i = 0; i < items.length && !sig.aborted; i++) { setN(i); try { const fr = await videoLooks(localUrl(items[i])!, sig), best = fr.map(f => ({ t: f.t, s: likeness(e.reference.value!.look, f.look) })).sort((x, y) => y.s - x.s)[0]; if (best) out.push({ a: items[i], ...best }); } catch { /* codec the browser cannot open */ } setHits([...out].sort((x, y) => y.s - x.s)); } setN(-1); };
  return <div class="note"><button type="button" class="btn soft" onClick={() => n >= 0 ? ctl.current?.abort() : run()}>{n >= 0 ? `${t('cancel')} · ${t('framesRun', { n: n + 1, t: items.length })}` : t('frames')}</button><div class="chips">{hits.slice(0, 8).map(h => <button type="button" class="chip" onClick={() => { startAt.value = { id: h.a.id, t: h.t }; open(h.a); }}><bdi>{h.a.title}</bdi> · {h.t.toFixed(1)}s</button>)}</div></div>;
}

