import { useRef } from 'preact/hooks';
import * as p from '../lib/prefs';
import { t } from '../lib/i18n';
import { fetchResults, forgetTaste, KINDS, PROVIDERS } from '../engine';
import { backend } from '../providers/backend';
import { LINKS } from '../providers/links';
import { deleteModel, semantic, turnOff, turnOn } from '../semantic';
import { MODEL } from '../semantic-model';
import { cleanAsset } from '../board';
import { save } from '../lib/download';
import { signInNow, StylePick, tabName } from './results';
import { AssetList } from './gallery';
import { Danger } from './board';
import { ModeSeg } from './searchbox';
import { Icon, Seg, Switch, bytes, toast } from './bits';

function Meaning() {
  const s = semantic.value; return <section><h2>{t('semTitle')}</h2><p>{t('semBody')}</p>
    <div class="chips">{s.state === 'ready' ? <><span class="tag ok"><Icon n="check" s={14} />{t('semReady')}</span><button type="button" class="btn soft" onClick={() => { p.semanticOn.value = false; turnOff(); }}>{t('semOff')}</button></> : s.state === 'loading' ? <span class="tag">{t('semLoading', { x: s.total ? `${bytes(s.loaded)} / ${bytes(s.total)}` : '…' })}</span> : <button type="button" class="btn" onClick={() => { p.semanticOn.value = true; turnOn(); }}><Icon n="cpu-2" s={18} />{t('semOn')}</button>}<span class="count">{t('semSize', { x: MODEL.mb })}</span><button type="button" class="link" onClick={() => { p.semanticOn.value = false; deleteModel(); }}>{t('semDelete')}</button></div>{s.state === 'error' && <p class="note warn"><bdi>{t('semFail', { x: s.error ?? '' })}</bdi></p>}</section>;
}
export function Settings() {
  const b = backend.value; return <main id="main" class="settings"><h1>{t('settings')}</h1>
    <section class="pair"><div><h2>{t('language')}</h2><Seg label={t('language')} value={p.lang.value} options={[['ar', 'العربية'], ['fr', 'Français'], ['en', 'English']]} onChange={v => (p.lang.value = v)} /></div><div><h2>{t('theme')}</h2><Seg label={t('theme')} value={p.theme.value} options={[['dark', <><Icon n="moon" s={16} />{t('dark')}</>], ['light', <><Icon n="sun" s={16} />{t('light')}</>]]} onChange={v => (p.theme.value = v)} /></div><div><h2>{t('usage')}</h2><Seg label={t('usage')} value={p.clientMode.value ? 'c' : 'p'} options={[['p', t('personalUse')], ['c', t('clientUse')]]} onChange={v => { p.clientMode.value = v === 'c'; fetchResults(); }} /></div><div><h2>{t('visualStyle')}</h2><StylePick /></div><div><h2>{t('mode')}</h2><ModeSeg /></div></section>
    <Meaning />
    <section><h2>{t('resources')}</h2><Switch on={p.localOnly.value} set={v => { p.localOnly.value = v; fetchResults(); }} title={t('localOnlyL')} note={t('localOnlyD')} /><Switch on={p.dataSaver.value} set={v => (p.dataSaver.value = v)} title={t('saverL')} note={t('saverD')} /><Switch on={p.keepRecent.value} set={v => { p.keepRecent.value = v; if (!v) p.recent.value = []; }} title={t('recentL')} note={t('recentD')} /><Switch on={p.learn.value} set={v => { p.learn.value = v; if (!v) forgetTaste(); }} title={t('learnL')} note={t('learnD')} /><button type="button" class="link" onClick={() => { forgetTaste(); toast(t('learnReset')); }}>{t('learnReset')}</button></section>
    {Object.keys(p.personal.value).length > 0 && <section><h2>{t('myWords')}</h2><div class="chips">{Object.entries(p.personal.value).map(([k, v]) => <button type="button" class="chip" aria-label={`${t('remove')} ${k}`} onClick={() => { const { [k]: _, ...r } = p.personal.value; p.personal.value = r; }}><bdi>{k}</bdi> = <bdi>{v}</bdi><Icon n="x" s={14} /></button>)}</div></section>}
    <section><h2>{t('sources')}</h2><ul class="srcs">{PROVIDERS.filter(x => x.id !== 'local').map(x => <li><a href={x.home} target="_blank" rel="noopener noreferrer">{x.name}</a><span>{x.kinds.map(k => tabName(k)).join(' · ')}</span><span class={'tag' + (x.local || !x.can.auth || x.ready() ? ' ok' : '')}>{x.local ? t('srcBundled') : !x.can.auth ? t('srcLive') : x.ready() ? t('signedIn') : t('srcBackend')}</span></li>)}<li><span>{LINKS.map(l => l.name).filter((n, i, a) => a.indexOf(n) === i && !['Freesound', 'Pixabay'].includes(n)).join(' · ')}</span><span class="tag">{t('srcLink')}</span></li></ul>{b.state === 'signed-out' && <button type="button" class="btn" onClick={signInNow}><Icon n="brand-github" s={18} />{t('ghIn')}</button>}</section>
    <section><h2>{t('privacy')}</h2><p>{t('privacyBody')}</p><Danger label={t('reset')} run={p.resetSite} /><p class="count">{t('resetD')}</p></section>
    <section><h2>{t('licences')}</h2><p>{t('licencesBody')} <a href="./THIRD-PARTY.txt">THIRD-PARTY.txt</a></p></section>
  </main>;
}
export function Favorites() {
  const f = p.favorites.value, file = useRef<HTMLInputElement>(null);
  const imp = async (x?: File) => { if (!x) return; try { const j = JSON.parse(await x.text()), l = (Array.isArray(j) ? j : j.favorites).map(cleanAsset).filter(Boolean); if (!l.length) throw 0; const have = new Set(f.map(a => a.id)); p.favorites.value = [...f, ...l.filter((a: { id: string }) => !have.has(a.id))]; toast(t('imported')); } catch { toast(t('importBad')); } };
  return <main id="main" class="results collections"><header class="bhead"><h1>{t('favorites')}</h1><div class="chips"><button type="button" class="chip add" disabled={!f.length} onClick={() => save(new Blob([JSON.stringify({ app: 'amadal-assets-search', version: 1, favorites: f }, null, 2)], { type: 'application/json' }), 'amadal-favorites.json')}><Icon n="file-export" s={15} />{t('exportFav')}</button><button type="button" class="chip add" onClick={() => file.current!.click()}><Icon n="file-import" s={15} />{t('importFav')}</button><input ref={file} type="file" accept=".json" hidden onChange={e => { imp(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} /></div></header>
    {!f.length && <p class="lead">{t('favEmpty')}</p>}{KINDS.filter(k => f.some(a => a.kind === k)).map(k => <section class="group"><header><h2>{tabName(k)}</h2></header><AssetList kind={k} list={'fav-' + k} items={f.filter(a => a.kind === k)} /></section>)}</main>;
}
