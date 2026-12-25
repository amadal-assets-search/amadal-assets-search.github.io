import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { effect } from '@preact/signals';
import '@fontsource-variable/red-hat-display/index.css';
import '@fontsource-variable/red-hat-text/index.css';
import '@fontsource-variable/alexandria/index.css';
import './styles.css';
import { lang, panel, semanticOn, theme, toggleFav } from './lib/prefs';
import { dir, t } from './lib/i18n';
import { pruneCache } from './lib/net';
import { favorites } from './lib/prefs';
import { chips, groups, KINDS, localResults, query, teach } from './engine';
import { backend, finishPopup, initBackend } from './providers/backend';
import { loadSaved, projects, setMark } from './board';
import { turnOn } from './semantic';
import * as player from './player';
import { authParams, closePreview, focusId, go, helpOpen, open, route, screen, selected } from './ui/nav';
import { Home } from './ui/home';
import { Library, Results } from './ui/results';
import { Board } from './ui/board';
import { Favorites, Settings } from './ui/settings';
import { currentTime, download, Preview, similar, stageVideo, step } from './ui/preview';
import { SearchBox } from './ui/searchbox';
import { signInNow } from './ui/results';
import { Compare, Dock } from './ui/dock';
import { comparing, pick, picked } from './selection';
import { Wave } from './ui/tile';
import { Icon, IconBtn, Logo, toastMsg, type Glyph } from './ui/bits';
import type { Asset } from './types';

const NAV: [string, Glyph, 'discover' | 'board' | 'favorites' | 'library' | 'settings', () => void][] = [
  ['discover', 'search', 'discover', () => go(query.value || chips.value.length ? 'search' : 'home')], ['board', 'movie', 'board', () => go('board')], ['favorites', 'bookmark', 'favorites', () => go('favorites')], ['library', 'folder', 'library', () => go('library')], ['settings', 'settings', 'settings', () => go('settings')],
];
const Nav = () => { const on = screen.value === 'search' || screen.value === 'home' ? 'discover' : screen.value; return <nav class="mainnav" aria-label="Amadal">{NAV.map(([k, g, l, run]) => <button type="button" key={k} class={'k-' + k} aria-current={on === k ? 'page' : undefined} onClick={run}><Icon n={g} s={22} /><span>{t(l)}</span></button>)}</nav>; };
/** Shows the real sign-in state. With no backend there is no account, so nothing is shown. */
const Account = () => { const s = backend.value.state; return s === 'signed-in' ? <span class="me" role="img" aria-label={t('ghOn')} title={t('ghOn')}><Icon n="brand-github" s={18} /><i /></span> : s === 'signed-out' ? <button type="button" class="tool signin" aria-label={t('ghIn')} onClick={signInNow}><Icon n="brand-github" /><span>{t('ghIn')}</span></button> : null; };
const TopBar = () => <header class="topbar"><a class="brand" href="#/" aria-label={'Amadal Creative, ' + t('home')} dir="ltr"><Logo /></a><Nav /><div class="tools"><IconBtn n="keyboard" cls="k-help" label={t('help')} onClick={() => (helpOpen.value = true)} /><IconBtn n="settings" cls="k-set" label={t('settings')} pressed={screen.value === 'settings'} onClick={() => go('settings')} /><Account /></div></header>;
/** The search row stays in reach and gets smaller once the page has moved under it. */
function StickySearch() { const at = useRef<HTMLDivElement>(null), [small, set] = useState(false); useEffect(() => { const o = new IntersectionObserver(x => set(!x[0].isIntersecting)); o.observe(at.current!); return () => o.disconnect(); }, []); return <><div ref={at} class="edge" /><div class={'searchrow' + (small ? ' small' : '')}><SearchBox /></div></>; }
const PlayerBar = () => { const a = player.now.value; if (!a) return null; return <div class="player" role="region" aria-label={t('sound')}><IconBtn n={player.playing.value ? 'player-pause' : 'player-play'} cls="pp" label={player.playing.value ? t('pause') : t('play')} onClick={() => player.toggle(a)} /><button type="button" class="who" onClick={() => open(a)}><b dir="auto">{a.title}</b><small>{player.failed.value === a.id ? t('mediaFail') : a.previewIs === 'preview' ? t('isPreview') : t('isOriginal')}</small></button><Wave key={a.id} a={a} h={36} big /><label class="vol"><Icon n="volume" s={18} /><input type="range" min="0" max="1" step="0.05" value={player.volume.value} aria-label={t('volume')} onInput={e => player.setVolume(+e.currentTarget.value)} /></label><IconBtn n="x" label={t('close')} onClick={player.stop} /></div>; };
function Help() {
  const d = useRef<HTMLDialogElement>(null); useEffect(() => { d.current!.showModal(); }, []);
  const rows: [string, string][] = [['Ctrl / ⌘ K', t('kSearch')], ['Space', t('kPlay')], ['← → ↑ ↓', t('kNav')], ['D', t('kDl')], ['F', t('kFav')], ['X', t('kPick')], ['Shift', t('kRange')], ['S', t('kSim')], ['I / O', t('kTrim')], ['Esc', t('kClose')]];
  return <dialog ref={d} class="help" onClose={() => (helpOpen.value = false)} onClick={e => e.target === d.current && d.current!.close()}><header><h2>{t('help')}</h2><IconBtn n="x" label={t('close')} onClick={() => d.current!.close()} /></header><dl>{rows.map(([k, v]) => <><dt dir="ltr"><kbd>{k}</kbd></dt><dd>{v}</dd></>)}</dl></dialog>;
}
function App() {
  const s = screen.value, tm = toastMsg.value; if (s === 'auth') { finishPopup(authParams.value); return <p class="lead">{t('close')}</p>; }
  return <div class={'app' + (selected.value ? ' drawer-on' : '') + (player.now.value ? ' playing' : '') + (picked.value.length ? ' docked picking' : '')} style={{ '--panel-w': panel.value + 'px' }}><a class="skip" href="#main" onClick={e => { e.preventDefault(); const m = document.getElementById('main'); m?.setAttribute('tabindex', '-1'); m?.focus(); }}>{t('skip')}</a><TopBar />
    <div class="page">{s === 'home' ? <Home /> : s === 'search' ? <><StickySearch /><Results /></> : s === 'board' ? <Board /> : s === 'favorites' ? <Favorites /> : s === 'library' ? <Library /> : <Settings />}</div>
    {selected.value && <Preview />}<Dock /><PlayerBar />{comparing.value && <Compare />}{helpOpen.value && <Help />}<div class="toast" role="status">{tm && <span>{tm.text}{tm.act && <button type="button" class="link" onClick={() => { tm.act!.run(); toastMsg.value = null; }}>{tm.act.label}</button>}</span>}</div></div>;
}

/* ---- keyboard ---- */
const find = (id: string): Asset | undefined => { for (const k of KINDS) { const a = groups.value[k].items.find(x => x.id === id); if (a) return a; } return localResults.value.find(x => x.id === id) ?? favorites.value.find(x => x.id === id) ?? picked.value.find(x => x.id === id) ?? projects.value.flatMap(p => p.scenes.flatMap(s => s.items.map(i => i.asset))).find(x => x.id === id); };
window.addEventListener('keydown', e => {
  const el = e.target as HTMLElement, typing = el.matches?.('textarea, select, [contenteditable], input:not([type=range]):not([type=checkbox])');
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); const q = document.getElementById('q') as HTMLTextAreaElement | null; if (q) { q.focus(); q.select(); } else { go('search'); setTimeout(() => document.getElementById('q')?.focus(), 60); } return; }
  if (e.isComposing || e.keyCode === 229 || document.querySelector('dialog[open]')) return;
  if (e.key === 'Escape') { if (selected.value) { e.preventDefault(); closePreview(); } else if (typing) el.blur(); return; }
  if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
  const a = selected.value ?? find(focusId.value), k = e.key.length === 1 ? e.code.replace(/^Key/, '').toLowerCase() : e.key; // by position, so shortcuts also work on an Arabic layout
  if (k.startsWith('Arrow')) {
    if (el.matches('input[type=range]')) return; const rtl = dir() === 'rtl', fwd = k === (rtl ? 'ArrowLeft' : 'ArrowRight'), bk = k === (rtl ? 'ArrowRight' : 'ArrowLeft');
    if (selected.value && (fwd || bk)) { e.preventDefault(); step(fwd ? 1 : -1); return; }
    const all = [...document.querySelectorAll<HTMLElement>('.page .tile .open')]; if (!all.length) return; const cur = document.activeElement?.closest('.tile')?.querySelector<HTMLElement>('.open'); if (!cur) { if (el === document.body || el.id === 'main') { e.preventDefault(); all[0].focus(); } return; }
    e.preventDefault(); const r = cur.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2; let best: HTMLElement | null = null, score = 1e9;
    for (const x of all) { if (x === cur) continue; const q = x.getBoundingClientRect(), dx = q.left + q.width / 2 - cx, dy = q.top + q.height / 2 - cy, [main, side] = k === 'ArrowRight' ? [dx, dy] : k === 'ArrowLeft' ? [-dx, dy] : k === 'ArrowDown' ? [dy, dx] : [-dy, dx]; if (main < 8) continue; const sc = main + Math.abs(side) * 2.5; if (sc < score) { score = sc; best = x; } }
    best?.focus(); best?.scrollIntoView({ block: 'nearest' }); return;
  }
  if (!a) return;
  if (e.code === 'Space') { if (el.matches('button:not(.open), a, input, summary')) return; e.preventDefault(); if (a.kind === 'sfx' || a.kind === 'music') player.toggle(a); else if (stageVideo.el) stageVideo.el.paused ? stageVideo.el.play() : stageVideo.el.pause(); else if (!selected.value) open(a); }
  else if (k === 'd') download(a); else if (k === 'f') { if (toggleFav(a)) teach(a, 1); } else if (k === 's') similar(a); else if (k === 'x') pick(a, document.activeElement?.closest<HTMLElement>('.tile')?.dataset.list);
  else if ((k === 'i' || k === 'o') && (selected.value || player.now.value?.id === a.id)) setMark(a, k === 'i' ? 'in' : 'out', currentTime(a));
});

effect(() => { const d = document.documentElement; d.lang = lang.value; d.dir = dir(); d.dataset.theme = theme.value; document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme.value === 'dark' ? '#0B1122' : '#FAFAF7'); });
let booted = false; effect(() => { lang.value; if (booted && screen.peek() === 'search') setTimeout(() => route(true)); });
addEventListener('hashchange', () => { if (selected.value && innerWidth < 900) selected.value = null; route(); });
addEventListener('beforeunload', e => { if (projects.value.some(p => !p.saved && p.scenes.some(s => s.items.length || s.text))) e.preventDefault(); });
addEventListener('visibilitychange', () => { if (document.hidden) stageVideo.el?.pause(); });
history.scrollRestoration = 'manual'; route(true); booted = true; render(<App />, document.getElementById('app')!);
loadSaved(); pruneCache(); initBackend(); if (semanticOn.value) (window.requestIdleCallback ?? setTimeout)(() => turnOn());
