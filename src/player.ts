import { signal } from '@preact/signals';
import { archiveMedia } from './providers/archive';
import { localUrl } from './providers/local';
import type { Asset } from './types';
/** One sound at a time, always started by the person. */
export const now = signal<Asset | null>(null), playing = signal(false), at = signal(0), dur = signal(0), volume = signal(.8), looping = signal(false), failed = signal('');
export const loopMarks = signal<{ in?: number; out?: number }>({});
const el = new Audio(); el.preload = 'none'; el.volume = volume.value;
el.ontimeupdate = () => { at.value = el.currentTime; const { in: a = 0, out } = loopMarks.value; if (out !== undefined && el.currentTime >= out) { if (looping.value) el.currentTime = a; else { el.pause(); el.currentTime = a; } } };
el.onended = () => { if (looping.value) { el.currentTime = loopMarks.value.in ?? 0; el.play(); } else playing.value = false; };
el.onplay = () => { playing.value = true; dispatchEvent(new CustomEvent('amadal:audio')); }; el.onpause = () => (playing.value = false);
el.ondurationchange = () => { if (Number.isFinite(el.duration)) dur.value = el.duration; }; el.onerror = () => { if (now.value && el.getAttribute('src')) { failed.value = now.value.id; playing.value = false; } };
export function toggle(a: Asset, from?: number) {
  if (now.value?.id !== a.id) { failed.value = ''; now.value = a; at.value = 0; dur.value = a.duration ?? 0; const src = localUrl(a) ?? a.preview; if (!src && a.provider === 'archive') { archiveMedia(a).then(m => { if (now.value?.id === a.id && m.preview) { now.value = { ...a, ...m }; dur.value = m.duration ?? 0; el.src = m.preview; el.play().catch(() => {}); } else if (now.value?.id === a.id) failed.value = a.id; }, () => { failed.value = a.id; }); return; } el.src = src ?? ''; if (from !== undefined) el.currentTime = from; el.play().catch(() => {}); return; }
  if (from !== undefined) { el.currentTime = from; at.value = from; if (el.paused) el.play().catch(() => {}); return; }
  el.paused ? el.play().catch(() => {}) : el.pause();
}
export const seek = (t: number) => { el.currentTime = t; at.value = t; };
export const pause = () => el.pause();
export function stop() { el.pause(); el.removeAttribute('src'); el.load(); now.value = null; playing.value = false; }
export function setVolume(v: number) { volume.value = v; el.volume = v; }
addEventListener('amadal:video', () => el.pause());
