import { useEffect, useRef, useState } from 'preact/hooks';
import * as b from '../board';
import { num, t } from '../lib/i18n';
import { licName } from '../lib/license';
import { localUrl } from '../providers/local';
import type { Asset, Scene, SceneItem } from '../types';
import * as player from '../player';
import { splitScript } from '../nlp/plan';
import { go, open } from './nav';
import { IconArt } from './tile';
import { Icon, IconBtn, fmtFine, toast } from './bits';

/** Deleting needs a second click on the same button, so there is no blocking dialog. */
export function Danger({ label, run, icon }: { label: string; run: () => void; icon?: boolean }) { const [arm, set] = useState(false); useEffect(() => { if (!arm) return; const i = setTimeout(() => set(false), 3500); return () => clearTimeout(i); }, [arm]); return <button type="button" class={(icon && !arm ? 'ib' : 'btn soft') + (arm ? ' danger' : '')} aria-label={arm ? t('confirmDelete') : label} title={label} onClick={() => arm ? run() : set(true)}>{arm ? t('confirmDelete') : icon ? <Icon n="trash" /> : <><Icon n="trash" s={17} />{label}</>}</button>; }
const Thumb = ({ a }: { a: Asset }) => a.kind === 'icon' ? <IconArt a={a} size={44} /> : a.kind === 'sfx' || a.kind === 'music' ? <Icon n={a.kind === 'music' ? 'music' : 'wave-sine'} s={30} /> : a.kind === 'video' && a.file ? <video src={(localUrl(a) ?? '') + '#t=0.5'} muted preload="metadata" /> : a.thumb || a.file ? <img src={localUrl(a) ?? a.thumb} alt="" loading="lazy" /> : <Icon n="photo" s={30} />;
function Item({ s, i }: { s: Scene; i: SceneItem }) {
  const a = i.asset, upd = (f: (x: SceneItem) => SceneItem | null) => b.changeScene(s.id, sc => ({ ...sc, items: sc.items.flatMap(x => x.asset.id === a.id ? (f(x) ?? []) : [x]) }));
  return <li class={'shot' + (i.chosen ? ' on' : '')}><button type="button" class={'pic' + (a.provider === 'peeps' ? ' paper' : '')} onClick={() => a.kind === 'sfx' || a.kind === 'music' ? player.toggle(a) : open(a)} aria-label={a.title}><Thumb a={a} /></button><b dir="auto" title={a.title}>{a.title}</b><small>{licName(a) || t('localTab')}{(i.in !== undefined || i.out !== undefined) && <bdi> · {fmtFine(i.in)} → {i.out !== undefined ? fmtFine(i.out) : '…'}</bdi>}</small>
    <div><button type="button" class="chip" aria-pressed={i.chosen} onClick={() => upd(x => ({ ...x, chosen: !x.chosen }))}>{i.chosen && <Icon n="check" s={14} />}{i.chosen ? t('chosen') : t('choose')}</button><IconBtn n="replace" label={t('replace')} onClick={() => { b.activeScene.value = s.id; b.replacing.value = { scene: s.id, asset: a.id, title: a.title }; go('search', { q: i.query || a.title, tab: a.kind }); }} /><IconBtn n="x" label={t('remove')} onClick={() => upd(() => null)} /></div></li>;
}
function SceneCard({ s, n, of }: { s: Scene; n: number; of: number }) {
  const [drop, setDrop] = useState(false), [cmp, setCmp] = useState(false), on = b.scene.value?.id === s.id, seen = s.items.filter(i => ['image', 'video', 'illustration', 'icon', 'motion'].includes(i.asset.kind));
  return <li class={'scene' + (on ? ' on' : '') + (drop ? ' drop' : '')} onClick={() => (b.activeScene.value = s.id)} onDragOver={e => { if (e.dataTransfer?.types.includes('text/amadal-scene')) { e.preventDefault(); setDrop(true); } }} onDragLeave={() => setDrop(false)} onDrop={e => { setDrop(false); const id = e.dataTransfer?.getData('text/amadal-scene'); if (id) { e.preventDefault(); b.place(id, s.id); } }}>
    <header draggable onDragStart={e => e.dataTransfer?.setData('text/amadal-scene', s.id)}><h3>{t('sceneN', { n })}</h3><span class="gap" /><IconBtn n="chevron-up" label={t('moveUp')} disabled={n === 1} onClick={() => b.move(s.id, -1)} /><IconBtn n="chevron-down" label={t('moveDown')} disabled={n === of} onClick={() => b.move(s.id, 1)} /><Danger icon label={t('deleteScene')} run={() => b.change(p => ({ ...p, scenes: p.scenes.filter(x => x.id !== s.id) }))} /></header>
    <textarea dir="auto" rows={2} value={s.text} aria-label={t('sceneN', { n })} onInput={e => { const v = e.currentTarget.value; b.changeScene(s.id, x => ({ ...x, text: v })); }} />
    {s.items.length ? <ul class={'shots' + (cmp ? ' cmp' : '')}>{s.items.map(i => <Item key={i.asset.id} s={s} i={i} />)}</ul> : <p class="count">{t('emptyScene')}</p>}
    <div class="chips"><button type="button" class="btn soft" disabled={!s.text.trim()} onClick={() => { b.activeScene.value = s.id; go('search', { q: s.text.trim().slice(0, 300), tab: 'all' }); }}><Icon n="search" s={17} />{t('findShots')}</button>{seen.length > 1 && <button type="button" class="chip" aria-pressed={cmp} onClick={() => setCmp(!cmp)}><Icon n="columns" s={15} />{t('compare')}</button>}</div>
    <input class="notes" dir="auto" placeholder={t('notes')} aria-label={`${t('notes')} ${n}`} value={s.note} onInput={e => { const v = e.currentTarget.value; b.changeScene(s.id, x => ({ ...x, note: v })); }} />
  </li>;
}
export function Board() {
  const p = b.project.value, [txt, set] = useState(''), file = useRef<HTMLInputElement>(null), [prog, setProg] = useState(''), ctl = useRef<AbortController | null>(null), n = splitScript(txt).length;
  const imp = async (f?: File) => { if (!f) return; const ok = f.size < 20e6 && b.importProject(await f.text()); toast(ok ? t('imported') : t('importBad')); };
  const chosen = p?.scenes.flatMap(s => s.items).filter(i => i.chosen).length ?? 0;
  const zip = async () => { ctl.current = new AbortController(); try { setProg('0'); const r = await b.exportFiles((d, m) => setProg(`${d}/${m}`), ctl.current.signal); toast(`${t('downloaded')}: ${num(r.files)}${r.links ? ` + ${num(r.links)} links.txt` : ''}`); } catch { toast(t('cancel')); } setProg(''); };
  const intake = <div class="intake"><textarea dir="auto" rows={p ? 3 : 7} value={txt} onInput={e => set(e.currentTarget.value)} placeholder={t('pasteScript')} aria-label={t('pasteScript')} /><button type="button" class="btn" disabled={!n} onClick={() => { b.createFromScript(txt); set(''); }}>{n ? t('toScenes', { n }) : t('split')}</button></div>;
  return <main id="main" class="board"><header class="bhead"><h1>{t('board')}</h1><div class="chips">{b.projects.value.map(x => <button type="button" class="chip" aria-pressed={x.id === p?.id} onClick={() => b.select(x.id)}><bdi>{x.name}</bdi></button>)}<button type="button" class="chip add" onClick={() => b.create()}><Icon n="plus" s={15} />{t('newProject')}</button><button type="button" class="chip add" onClick={() => file.current!.click()}><Icon n="file-import" s={15} />{t('importJson')}</button><input ref={file} type="file" accept=".json,application/json" hidden onChange={e => { imp(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} /></div></header>
    {!p && <><p class="lead">{t('boardEmpty')}</p>{intake}</>}
    {p && <><div class="pbar"><input class="pname" dir="auto" value={p.name} aria-label={t('projectName')} onInput={e => { const v = e.currentTarget.value; b.change(x => ({ ...x, name: v })); }} /><span class={'tag' + (p.saved ? '' : ' warn')}>{p.saved ? t('savedHere') : t('unsaved')}</span><button type="button" class="btn" disabled={p.saved} onClick={b.saveHere}><Icon n="device-floppy" s={17} />{t('saveHere')}</button><button type="button" class="btn soft" onClick={b.exportJson}><Icon n="file-export" s={17} />{t('exportJson')}</button><button type="button" class="btn soft" disabled={!p.scenes.some(s => s.items.length)} onClick={b.exportCredits}><Icon n="list-details" s={17} />{t('exportCredits')}</button><button type="button" class="btn soft" disabled={!p.scenes.some(s => s.items.length)} onClick={b.exportCsv}><Icon n="table" s={17} />{t('exportCsv')}</button><button type="button" class="btn soft" title={t('exportFilesHint')} disabled={!chosen} onClick={() => prog ? ctl.current?.abort() : zip()}><Icon n="file-zip" s={17} />{prog ? `${t('cancel')} ${prog}` : `${t('exportFiles')}${chosen ? ` (${num(chosen)})` : ''}`}</button><Danger label={t('deleteProject')} run={() => b.removeProject(p.id)} /></div>
      {p.scenes.length === 1 && !p.scenes[0].text && !p.scenes[0].items.length && intake}
      <ol class="scenes">{p.scenes.map((s, i) => <SceneCard key={s.id} s={s} n={i + 1} of={p.scenes.length} />)}</ol><button type="button" class="btn soft" onClick={b.addScene}><Icon n="plus" s={17} />{t('addSceneBtn')}</button></>}
  </main>;
}
