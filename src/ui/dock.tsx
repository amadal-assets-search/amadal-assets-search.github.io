import { useEffect, useRef, useState } from 'preact/hooks';
import { clearPicked, comparing, pick, picked } from '../selection';
import { activeScene, addToScene, project, scene, shotList } from '../board';
import { credit, licName } from '../lib/license';
import { isFav, toggleFav } from '../lib/prefs';
import { num, t } from '../lib/i18n';
import { localUrl } from '../providers/local';
import { providerName } from '../engine';
import type { Asset } from '../types';
import * as player from '../player';
import { save } from '../lib/download';
import { go } from './nav';
import { IconArt, Spec } from './tile';
import { copy, fmt, Icon, IconBtn, toast } from './bits';

const Small = ({ a }: { a: Asset }) => a.kind === 'icon' ? <IconArt a={a} size={26} /> : a.kind === 'font' ? <Icon n="typography" s={22} /> : a.kind === 'sfx' || a.kind === 'music' ? <Icon n="wave-sine" s={22} /> : a.kind === 'video' && a.file ? <video src={localUrl(a) + '#t=0.5'} muted preload="metadata" /> : <img src={localUrl(a) ?? a.thumb} alt="" />;
/** Puts every picked shot in the current scene. Originals and collections are left alone. */
function addAll() { const l = picked.value; let n = 1; l.forEach(a => { n = addToScene(a, a.matchedBy ?? ''); }); clearPicked(); toast(t('addedN', { n: num(l.length), x: t('sceneN', { n }) }), { label: t('board'), run: () => go('board') }); }

export function Dock() {
  const l = picked.value, [more, setMore] = useState(false), box = useRef<HTMLDivElement>(null), scenes = project.value?.scenes ?? [];
  useEffect(() => { if (!more) return; const out = (ev: Event) => { if (!box.current?.contains(ev.target as Node)) setMore(false); }; addEventListener('pointerdown', out); return () => removeEventListener('pointerdown', out); }, [more]);
  if (!l.length) return null; const item = (n: Parameters<typeof Icon>[0]['n'], text: string, run: () => void) => <button type="button" onClick={() => { setMore(false); run(); }}><Icon n={n} s={18} />{text}</button>;
  return <div class="dock" role="region" aria-label={t('nPicked', { n: num(l.length) })}>
    <span class="stack" aria-hidden="true">{l.slice(-3).map(a => <i key={a.id}><Small a={a} /></i>)}</span><b class="n" role="status">{t('nPicked', { n: num(l.length) })}</b>
    <button type="button" class="tool" disabled={l.length < 2} onClick={() => (comparing.value = true)}><Icon n="columns" /><span>{t('compare')}</span></button>
    {scenes.length > 1 && <label class="scenesel"><select aria-label={t('inScene')} value={scene.value?.id} onChange={x => (activeScene.value = x.currentTarget.value)}>{scenes.map((s, i) => <option key={s.id} value={s.id}>{t('sceneN', { n: i + 1 })}</option>)}</select></label>}
    <button type="button" class="btn" onClick={addAll}>{t('addScene')}<Icon n="arrow-up-right" s={18} /></button>
    <div ref={box} class="popwrap" onKeyDown={x => { if (x.key === 'Escape' && more) { x.stopPropagation(); setMore(false); } }}><IconBtn n="dots" label={t('more_')} expanded={more} onClick={() => setMore(!more)} />
      {more && <div class="pop up menu">{item('bookmark', t('favAll'), () => { l.filter(a => !isFav(a.id)).forEach(toggleFav); toast(t('favorites')); })}{item('copy', t('copyCredits'), async () => toast(await copy(l.filter(a => !a.file).map(credit).join('\n')) ? t('copied') : t('copyFail')))}{item('table', t('exportCsv'), () => save(new Blob([shotList(l.map(a => ({ scene: '', order: '', text: '', note: '', status: '', asset: a })))], { type: 'text/csv;charset=utf-8' }), 'amadal selection.csv'))}{item('x', t('clearPick'), clearPicked)}</div>}</div>
  </div>;
}

/** The picked shots next to each other at the same size, with what matters for choosing. */
export function Compare() {
  const d = useRef<HTMLDialogElement>(null), l = picked.value.slice(0, 4); useEffect(() => { d.current!.showModal(); player.stop(); }, []);
  return <dialog ref={d} class="compare" aria-label={t('compare')} onClose={() => (comparing.value = false)}><header><h2>{t('compare')}</h2><IconBtn n="x" label={t('close')} onClick={() => d.current!.close()} /></header>
    <div class="pairs" style={{ '--n': l.length }}>{l.map(a => <figure key={a.id}><div class="stagebox">{a.kind === 'video' && (a.file || a.preview) ? <video src={localUrl(a) ?? a.preview} poster={a.thumb} controls muted playsInline preload="metadata" /> : a.kind === 'icon' ? <IconArt a={a} size={130} /> : a.kind === 'font' ? <Spec a={a} size={34} /> : a.kind === 'sfx' || a.kind === 'music' ? <audio src={localUrl(a) ?? a.preview} controls preload="none" /> : <img src={localUrl(a) ?? a.thumb} alt={a.title} />}</div>
      <figcaption><b dir="auto">{a.title}</b><small>{[a.width && a.height && `${a.width} × ${a.height}`, a.duration && fmt(a.duration)].filter(Boolean).join(' · ') || t('unknown')}</small><small>{a.file ? t('localTab') : providerName(a.provider)} · {licName(a) || t('unknown')}</small>{a.creator && <small><bdi>{a.creator}</bdi></small>}
        <span class="acts"><button type="button" class="btn soft" onClick={() => { picked.value = [a]; d.current!.close(); }}>{t('keepOne')}</button>{l.length > 2 && <button type="button" class="link" onClick={() => pick(a)}>{t('unpick')}</button>}</span></figcaption></figure>)}</div></dialog>;
}
