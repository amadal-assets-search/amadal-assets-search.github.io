import { render } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { effect } from '@preact/signals';
import '@fontsource-variable/archivo/wdth.css';
import '@fontsource-variable/noto-sans-arabic/index.css';
import './styles.css';
import { lang, railOpen, semanticOn, theme, toggleFav } from './lib/prefs';
import { dir, t } from './lib/i18n';
import { pruneCache } from './lib/net';
import { favorites } from './lib/prefs';
import { groups, KINDS, localResults, teach } from './engine';
import { finishPopup, initBackend } from './providers/backend';
import { loadSaved, projects, setMark } from './board';
import { turnOn } from './semantic';
import * as player from './player';
import { authParams, closePreview, focusId, go, helpOpen, open, route, screen, selected } from './ui/nav';
import { Home } from './ui/home';
import { Results } from './ui/results';
import { Board } from './ui/board';
import { Favorites, Settings } from './ui/settings';
import { currentTime, download, Preview, similar, stageVideo, step } from './ui/preview';
import { ModeSeg, SearchBox } from './ui/searchbox';
import { Wave } from './ui/tile';
import { Icon, IconBtn, Mark, toastMsg, type Glyph } from './ui/bits';
import type { Asset } from './types';

const NAV: [string, Glyph, 'home' | 'results' | 'sound' | 'board' | 'favorites' | 'localTab' | 'settings', () => void][] = [
  ['home', 'home', 'home', () => go('home')], ['search', 'search', 'results', () => go('search', { tab: 'all' })], ['sound', 'volume', 'sound', () => go('search', { tab: 'sfx' })], ['local', 'folder', 'localTab', () => go('search', { tab: 'local' })], ['board', 'layout-kanban', 'board', () => go('board')], ['favorites', 'star', 'favorites', () => go('favorites')], ['settings', 'settings', 'settings', () => go('settings')],
];
const where = () => { if (screen.value !== 'search') return screen.value; const m = /tab=(\w+)/.exec(location.hash)?.[1]; return m === 'sfx' || m === 'music' ? 'sound' : m === 'local' ? 'local' : 'search'; };
const Rail = () => { const on = where(); return <nav class={'rail' + (railOpen.value ? ' open' : '')} aria-label="Amadal">
  <a class="brand" href="#/" aria-label="Amadal"><Mark /><b lang="en">Amadal</b></a>
  {NAV.map(([k, g, l, run]) => <button type="button" class={'k-' + k} aria-current={on === k ? 'page' : undefined} title={t(l)} onClick={run}><Icon n={g} s={22} /><span>{t(l)}</span></button>)}
  <span class="gap" /><button type="button" class="k-help" title={t('help')} onClick={() => (helpOpen.value = true)}><Icon n="keyboard" s={22} /><span>{t('help')}</span></button><button type="button" class="k-exp" aria-expanded={railOpen.value} title={railOpen.value ? t('collapse') : t('expand')} onClick={() => (railOpen.value = !railOpen.value)}><Icon n="menu-2" s={22} /><span>{t('collapse')}</span></button>
</nav>; };
const PlayerBar = () => { const a = player.now.value; if (!a) return null; return <div class="player" role="region" aria-label={t('sound')}><IconBtn n={player.playing.value ? 'player-pause' : 'player-play'} cls="pp" label={player.playing.value ? t('pause') : t('play')} onClick={() => player.toggle(a)} /><button type="button" class="who" onClick={() => open(a)}><b dir="auto">{a.title}</b><small>{player.failed.value === a.id ? t('mediaFail') : a.previewIs === 'preview' ? t('isPreview') : t('isOriginal')}</small></button><Wave key={a.id} a={a} h={36} big /><label class="vol"><Icon n="volume" s={18} /><input type="range" min="0" max="1" step="0.05" value={player.volume.value} aria-label={t('volume')} onInput={e => player.setVolume(+e.currentTarget.value)} /></label><IconBtn n="x" label={t('close')} onClick={player.stop} /></div>; };
function Help() {
  const d = useRef<HTMLDialogElement>(null); useEffect(() => { d.current!.showModal(); }, []);
  const rows: [string, string][] = [['Ctrl / ⌘ K', t('kSearch')], ['Space', t('kPlay')], ['← → ↑ ↓', t('kNav')], ['D', t('kDl')], ['F', t('kFav')], ['S', t('kSim')], ['I / O', t('kTrim')], ['Esc', t('kClose')]];
  return <dialog ref={d} class="help" onClose={() => (helpOpen.value = false)} onClick={e => e.target === d.current && d.current!.close()}><header><h2>{t('help')}</h2><IconBtn n="x" label={t('close')} onClick={() => d.current!.close()} /></header><dl>{rows.map(([k, v]) => <><dt dir="ltr"><kbd>{k}</kbd></dt><dd>{v}</dd></>)}</dl></dialog>;
}
function App() {
  const s = screen.value, tm = toastMsg.value; if (s === 'auth') { finishPopup(authParams.value); return <p class="lead">{t('close')}</p>; }
  return <div class={'app' + (selected.value ? ' drawer-on' : '') + (player.now.value ? ' playing' : '') + (s === 'home' ? ' at-home' : '')}><a class="skip" href="#main" onClick={e => { e.preventDefault(); const m = document.getElementById('main'); m?.setAttribute('tabindex', '-1'); m?.focus(); }}>{t('skip')}</a><Rail />
    <div class="page">{s !== 'home' && <header class="top"><SearchBox /><ModeSeg /></header>}{s === 'home' ? <><header class="hometop"><span class="lock"><Mark s={30} /><b lang="en">Amadal</b><small>{t('descriptor')}</small></span></header><Home /></> : s === 'search' ? <Results /> : s === 'board' ? <Board /> : s === 'favorites' ? <Favorites /> : <Settings />}</div>
    {selected.value && <Preview />}<PlayerBar />{helpOpen.value && <Help />}<div class="toast" role="status">{tm && <span>{tm.text}{tm.act && <button type="button" class="link" onClick={() => { tm.act!.run(); toastMsg.value = null; }}>{tm.act.label}</button>}</span>}</div></div>;
}

/* ---- keyboard ---- */
const find = (id: string): Asset | undefined => { for (const k of KINDS) { const a = groups.value[k].items.find(x => x.id === id); if (a) return a; } return localResults.value.find(x => x.id === id) ?? favorites.value.find(x => x.id === id) ?? projects.value.flatMap(p => p.scenes.flatMap(s => s.items.map(i => i.asset))).find(x => x.id === id); };
window.addEventListener('keydown', e => {
  const el = e.target as HTMLElement, typing = el.matches?.('textarea, select, [contenteditable], input:not([type=range]):not([type=checkbox])');
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); const q = document.getElementById('q') as HTMLTextAreaElement | null; if (q) { q.focus(); q.select(); } else go('home'); return; }
  if (e.isComposing || e.keyCode === 229 || document.querySelector('dialog[open]')) return;
  if (e.key === 'Escape') { if (selected.value) { e.preventDefault(); closePreview(); } else if (typing) el.blur(); return; }
  if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
  const a = selected.value ?? find(focusId.value), k = e.key.length === 1 ? e.code.replace(/^Key/, '').toLowerCase() : e.key; // by position, so shortcuts also work on an Arabic layout
  if (k.startsWith('Arrow')) {
    if (el.matches('input[type=range]')) return; const rtl = dir() === 'rtl', fwd = k === (rtl ? 'ArrowLeft' : 'ArrowRight'), bk = k === (rtl ? 'ArrowRight' : 'ArrowLeft');
    if (selected.value && (fwd || bk)) { e.preventDefault(); step(fwd ? 1 : -1); return; }
    const all = [...document.querySelectorAll<HTMLElement>('.page .tile .open, .page .srow .open')]; if (!all.length) return; const cur = document.activeElement?.closest('.tile, .srow')?.querySelector<HTMLElement>('.open'); if (!cur) { if (el === document.body || el.id === 'main') { e.preventDefault(); all[0].focus(); } return; }
    e.preventDefault(); const r = cur.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2; let best: HTMLElement | null = null, score = 1e9;
    for (const x of all) { if (x === cur) continue; const q = x.getBoundingClientRect(), dx = q.left + q.width / 2 - cx, dy = q.top + q.height / 2 - cy, [main, side] = k === 'ArrowRight' ? [dx, dy] : k === 'ArrowLeft' ? [-dx, dy] : k === 'ArrowDown' ? [dy, dx] : [-dy, dx]; if (main < 8) continue; const sc = main + Math.abs(side) * 2.5; if (sc < score) { score = sc; best = x; } }
    best?.focus(); best?.scrollIntoView({ block: 'nearest' }); return;
  }
  if (!a) return;
  if (e.code === 'Space') { if (el.matches('button:not(.open), a, input, summary')) return; e.preventDefault(); if (a.kind === 'sfx' || a.kind === 'music') player.toggle(a); else if (stageVideo.el) stageVideo.el.paused ? stageVideo.el.play() : stageVideo.el.pause(); else if (!selected.value) open(a); }
  else if (k === 'd') download(a); else if (k === 'f') { if (toggleFav(a)) teach(a, 1); } else if (k === 's') similar(a);
  else if ((k === 'i' || k === 'o') && (selected.value || player.now.value?.id === a.id)) setMark(a, k === 'i' ? 'in' : 'out', currentTime(a));
});

effect(() => { const d = document.documentElement; d.lang = lang.value; d.dir = dir(); d.dataset.theme = theme.value; document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme.value === 'dark' ? '#0D1110' : '#F6F8F7'); });
let booted = false; effect(() => { lang.value; if (booted && screen.peek() === 'search') setTimeout(() => route(true)); });
addEventListener('hashchange', () => { if (selected.value && innerWidth < 900) selected.value = null; route(); });
addEventListener('beforeunload', e => { if (projects.value.some(p => !p.saved && p.scenes.some(s => s.items.length || s.text))) e.preventDefault(); });
addEventListener('visibilitychange', () => { if (document.hidden) stageVideo.el?.pause(); });
history.scrollRestoration = 'manual'; route(true); booted = true; render(<App />, document.getElementById('app')!);
loadSaved(); pruneCache(); initBackend(); if (semanticOn.value) (window.requestIdleCallback ?? setTimeout)(() => turnOn());
