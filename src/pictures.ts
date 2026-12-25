import { signal } from '@preact/signals';
import { idb } from './lib/net';
import { localUrl } from './providers/local';
import { dropFiles } from './semantic';
import { CLIP } from './semantic-model';
import { likeness, lookAt, type Look } from './lib/perceptual';
import type { Asset } from './types';

/** Search by what a local picture or video frame shows. Off until asked for; nothing leaves the device. */
interface Entry { v: Float32Array[]; t: number[] }
export interface Hit { a: Asset; t?: number; s: number }
export const pictures = signal<{ state: 'off' | 'loading' | 'ready' | 'indexing' | 'paused' | 'error'; loaded: number; total: number; done: number; of: number; bad: number; error?: string }>({ state: 'off', loaded: 0, total: 0, done: 0, of: 0, bad: 0 });
export const indexed = signal<Map<string, Entry>>(new Map());
let worker: Worker | null = null, seq = 0, ctl: AbortController | null = null, idle: ReturnType<typeof setTimeout> | undefined;
const waiting = new Map<number, { ok: (v: Float32Array[]) => void; no: (e: Error) => void }>();
const state = (): string => pictures.value.state;
const set = (n: Partial<typeof pictures.value>) => { pictures.value = { ...pictures.value, ...n }; };

function start() {
  if (worker) return worker;
  worker = new Worker(new URL('./semantic.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => { if (data.type === 'progress') { if (pictures.value.state === 'loading') set({ loaded: data.loaded, total: data.total }); return; } const w = waiting.get(data.id); waiting.delete(data.id); data.error ? w?.no(new Error(data.error)) : w?.ok(data.vectors); };
  worker.onerror = e => stop(new Error(e.message || 'worker failed')); return worker;
}
function stop(why = new Error('stopped')) { clearTimeout(idle); worker?.terminate(); worker = null; waiting.forEach(w => w.no(why)); waiting.clear(); }
const ask = (m: { warm?: boolean; captions?: string[]; pictures?: ImageBitmap[] }) => new Promise<Float32Array[]>((ok, no) => { clearTimeout(idle); const id = ++seq; waiting.set(id, { ok, no }); start().postMessage({ id, ...m }, m.pictures ?? []); }).finally(() => { idle = setTimeout(() => { if (!waiting.size) stop(); }, 120e3); }); // the memory is given back after two quiet minutes

export async function turnOnPictures() { if (pictures.value.state === 'loading') return; set({ state: 'loading', loaded: 0, total: 0, error: undefined }); try { await ask({ warm: true }); set({ state: 'ready' }); } catch (e) { stop(); if (state() === 'loading') set({ state: 'error', error: (e as Error).message.slice(0, 160) }); } }
let go: (() => void) | null = null;
/** Pausing waits after the file being read, so nothing is half done. */
export function pausePictures() { if (pictures.value.state === 'indexing') set({ state: 'paused' }); }
export function resumePictures() { if (pictures.value.state === 'paused') { set({ state: 'indexing' }); go?.(); } }
export function cancelPictures() { ctl?.abort(); go?.(); if (pictures.value.state === 'loading') { stop(); set({ state: 'off' }); } }
/** Forgets what was read from the files and keeps the model. The person's own files are never touched. */
export async function deleteIndex() {
  ctl?.abort(); go?.(); indexed.value = new Map(); set({ done: 0, of: 0, bad: 0 });
  for (const k of await idb<IDBValidKey[]>('vectors', 'readonly', s => s.getAllKeys()) ?? []) if (String(k).startsWith('clip:')) await idb('vectors', 'readwrite', s => s.delete(k));
}
export async function deletePictures() { await deleteIndex(); stop(); pictures.value = { state: 'off', loaded: 0, total: 0, done: 0, of: 0, bad: 0 }; await dropFiles(CLIP.id); }

/* ---- reading files ---- */
/** The stored key is a hash, so no file or folder name is written to storage. */
const keyOf = async (a: Asset) => `clip:${CLIP.revision.slice(0, 8)}:2:${[...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(a.id)))].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('')}`;
const small = { resizeWidth: 336, resizeQuality: 'medium' } as const;
/** Which of the looked-at moments are worth keeping: the first, every clear change of picture, and one in between when nothing changes for long. */
export function keepers(looks: { t: number; look: Look }[], duration: number, max = 24): number[] {
  const out: number[] = []; let last = -1; looks.forEach((l, i) => { if (last < 0 || 1 - likeness(looks[last].look, l.look) > .22 || l.t - looks[last].t > Math.max(4, duration / 10)) { out.push(i); last = i; } });
  return out.length <= max ? out : Array.from({ length: max }, (_, k) => out[Math.floor(k * out.length / max)]);
}
/** Looks quickly at up to 60 moments spread over the clip and keeps those where the picture changes. */
async function frames(a: Asset, signal: AbortSignal): Promise<{ t: number; b: ImageBitmap }[]> {
  const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = localUrl(a)!;
  const ev = (n: string) => new Promise<void>((ok, no) => { const late = setTimeout(() => no(new Error('slow')), 8000), end = (f: () => void) => () => { clearTimeout(late); f(); }; v.addEventListener(n, end(ok), { once: true }); v.addEventListener('error', end(() => no(new Error('codec'))), { once: true }); signal.addEventListener('abort', end(() => no(new DOMException('', 'AbortError'))), { once: true }); });
  try { await ev('loadeddata'); if (!Number.isFinite(v.duration)) return [{ t: 0, b: await createImageBitmap(v, small) }]; const n = Math.min(60, Math.max(2, Math.ceil(v.duration / 1.5))), seen: { t: number; look: Look; b: ImageBitmap }[] = []; for (let i = 0; i < n; i++) { const s = ev('seeked'); v.currentTime = v.duration * (i + .5) / n; await s; const b = await createImageBitmap(v, small); seen.push({ t: v.currentTime, look: lookAt(b), b }); } const keep = new Set(keepers(seen, v.duration)), out = seen.filter((x, i) => keep.has(i) || (x.b.close(), false)); return out; }
  finally { v.removeAttribute('src'); v.load(); }
}
export const readable = (l: Asset[]) => l.filter(a => a.file && (a.kind === 'image' || a.kind === 'video'));
/** Only files that are new since last time are read, a few pictures at a time, so other programs keep their share of the machine. */
export async function indexPictures(all: Asset[]) {
  if (['indexing', 'paused'].includes(state())) return; ctl = new AbortController(); const sig = ctl.signal, todo = readable(all).filter(a => !indexed.value.has(a.id)); let bad = 0, done = 0; set({ state: 'indexing', of: todo.length, done: 0, bad: 0 });
  for (const a of todo) {
    if (state() === 'paused') await new Promise<void>(ok => { go = ok; }); if (sig.aborted) break; const key = await keyOf(a), had = await idb<Entry>('vectors', 'readonly', s => s.get(key));
    try {
      let e = had;
      if (!e) { const fr = a.kind === 'image' ? [{ t: 0, b: await createImageBitmap(a.file!, small) }] : await frames(a, sig); e = { v: [], t: fr.map(f => f.t) }; for (let i = 0; i < fr.length; i += 4) e.v.push(...await ask({ pictures: fr.slice(i, i + 4).map(f => f.b) })); await idb('vectors', 'readwrite', s => s.put(e, key)); }
      indexed.value = new Map(indexed.value).set(a.id, e);
    } catch { if (!sig.aborted) bad++; }
    set({ done: ++done, bad });
  }
  if (['indexing', 'paused'].includes(state())) set({ state: 'ready' });
}
/** Measured on 16 photos: right answers scored 0.245 to 0.310, and 16 subjects that no photo shows stayed at 0.241 or less, bar one near miss. A small sample, so matches are shown as possible ones. */
export const FLOOR = .243;
/** The best moment of each file, best file first. Text and pictures are compared only with this model's own vectors. */
export function closest(q: Float32Array, index: Map<string, Entry>, files: Asset[], floor = FLOOR): Hit[] {
  return files.flatMap(a => { const e = index.get(a.id); if (!e) return []; let s = -1, k = 0; e.v.forEach((v, i) => { let d = 0; for (let j = 0; j < v.length; j++) d += v[j] * q[j]; if (d > s) { s = d; k = i; } }); return s >= floor ? [{ a, s, t: a.kind === 'video' ? e.t[k] : undefined }] : []; }).sort((x, y) => y.s - x.s);
}
/** Each wording is tried and a file keeps its best one, so plain English still counts when the planner has swapped it for an idea. */
export async function findPictures(wordings: string[], files: Asset[]): Promise<Hit[]> {
  const best = new Map<string, Hit>(); for (const q of await ask({ captions: wordings.map(w => `a photo of ${w}`) })) for (const h of closest(q, indexed.value, files)) if (h.s > (best.get(h.a.id)?.s ?? 0)) best.set(h.a.id, h);
  return [...best.values()].sort((x, y) => y.s - x.s);
}
/** Pictures compared with a picture score far higher than pictures compared with words, so they have their own floor. */
export const LIKE = .65;
export async function likePicture(f: Blob, files: Asset[]): Promise<Hit[]> { const [q] = await ask({ pictures: [await createImageBitmap(f, small)] }); return closest(q, indexed.value, files, LIKE); }
/** How close each online thumbnail is in subject. The thumbnails are ones the browser already shows, and the comparison stays on this device. */
export async function subjectScores(f: Blob, items: Asset[], signal: AbortSignal, step: (m: Map<string, number>) => void) {
  const [q] = await ask({ pictures: [await createImageBitmap(f, small)] }), out = new Map<string, number>(), todo = items.filter(a => a.thumb).slice(0, 60);
  for (let i = 0; i < todo.length && !signal.aborted; i += 4) {
    const got = (await Promise.all(todo.slice(i, i + 4).map(async a => { try { const r = await fetch(a.thumb!, { signal, credentials: 'omit' }); if (!r.ok) throw 0; return { a, b: await createImageBitmap(await r.blob(), small) }; } catch { return null; } }))).filter(x => x !== null); if (!got.length) continue;
    (await ask({ pictures: got.map(x => x.b) })).forEach((v, k) => { let d = 0; for (let j = 0; j < v.length; j++) d += v[j] * q[j]; out.set(got[k].a.id, d); }); step(new Map(out));
  }
}
