import { localUrl } from '../providers/local';
import type { Asset } from '../types';
/** Small browser version of a perceptual hash (dHash, 64 bits) plus a coarse colour histogram. Only for pixels we are allowed to read. */
export interface Look { hash: Uint8Array; hist: Float32Array; main: string }
export const COLORS: [string, string][] = [['red', '#e5484d'], ['orange', '#f0852d'], ['yellow', '#f2d13c'], ['green', '#3fb572'], ['cyan', '#3cc0cf'], ['blue', '#3f7fe0'], ['purple', '#8a5cd8'], ['pink', '#e77ab0'], ['brown', '#8b5e3c'], ['white', '#f4f4f2'], ['gray', '#8b918e'], ['black', '#15191a']];
const looks = new Map<string, Promise<Look | null>>();

function nameOf(r: number, g: number, b: number) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), v = mx / 255, s = mx ? (mx - mn) / mx : 0;
  if (v < .18) return 11; if (s < .14) return v > .85 ? 9 : 10;
  let h = mx === mn ? 0 : mx === r ? (g - b) / (mx - mn) : mx === g ? 2 + (b - r) / (mx - mn) : 4 + (r - g) / (mx - mn); h = (h * 60 + 360) % 360;
  if (h < 48 && h >= 12 && v < .62) return 8; if (h < 14 || h >= 345) return 0; if (h < 42) return 1; if (h < 68) return 2; if (h < 165) return 3; if (h < 200) return 4; if (h < 255) return 5; if (h < 290) return 6; return 7;
}
export function lookAt(src: CanvasImageSource): Look {
  const c = new OffscreenCanvas(9, 8), x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(src, 0, 0, 9, 8);
  const d = x.getImageData(0, 0, 9, 8).data, g = (i: number) => d[i * 4] * .299 + d[i * 4 + 1] * .587 + d[i * 4 + 2] * .114, hash = new Uint8Array(64);
  for (let y = 0; y < 8; y++) for (let k = 0; k < 8; k++) hash[y * 8 + k] = g(y * 9 + k) > g(y * 9 + k + 1) ? 1 : 0;
  const c2 = new OffscreenCanvas(24, 24), x2 = c2.getContext('2d', { willReadFrequently: true })!; x2.drawImage(src, 0, 0, 24, 24);
  const p = x2.getImageData(0, 0, 24, 24).data, hist = new Float32Array(12); for (let i = 0; i < p.length; i += 4) hist[nameOf(p[i], p[i + 1], p[i + 2])] += 1 / 576;
  return { hash, hist, main: COLORS[hist.indexOf(Math.max(...hist))][0] };
}
const loadImg = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => no(new Error('unreadable')); i.src = src; });
let busy = 0; const wait: (() => void)[] = [];
export function look(a: Asset): Promise<Look | null> {
  let p = looks.get(a.id); if (p) return p;
  p = (async () => {
    const src = a.kind === 'image' ? (localUrl(a) ?? a.thumb) : a.thumb; if (!src) return null;
    if (busy >= 4) await new Promise<void>(r => wait.push(r)); busy++;
    try { return lookAt(await loadImg(src)); } catch { return null; } finally { busy--; wait.shift()?.(); }
  })();
  looks.set(a.id, p); return p;
}
export const hamming = (a: Uint8Array, b: Uint8Array) => a.reduce((n, v, i) => n + (v ^ b[i]), 0);
/** 0 to 1. Colour carries more weight than layout, because crops and mirrored frames change the layout most. */
export const palette = (a: Look, b: Look) => a.hist.reduce((n, v, i) => n + Math.min(v, b.hist[i]), 0), layout = (a: Look, b: Look) => 1 - hamming(a.hash, b.hash) / 64;
export const likeness = (a: Look, b: Look, by = 'all') => by === 'palette' ? palette(a, b) : by === 'layout' ? layout(a, b) : .6 * palette(a, b) + .4 * layout(a, b);
export const fileLook = async (f: Blob) => { const b = await createImageBitmap(f); try { return lookAt(b); } finally { b.close(); } };

/** Up to 12 evenly spaced frames of one local video. */
export async function videoLooks(url: string, signal: AbortSignal): Promise<{ t: number; look: Look }[]> {
  const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = url;
  const ev = (n: string) => new Promise<void>((ok, no) => { v.addEventListener(n, () => ok(), { once: true }); v.addEventListener('error', () => no(new Error('codec')), { once: true }); signal.addEventListener('abort', () => no(new DOMException('', 'AbortError')), { once: true }); setTimeout(() => no(new Error('slow')), 8000); });
  try { await ev('loadeddata'); const out: { t: number; look: Look }[] = [], n = Math.min(12, Math.max(1, Math.round(v.duration / 2))); for (let i = 0; i < n; i++) { const s = ev('seeked'); v.currentTime = v.duration * (i + .5) / n; await s; out.push({ t: v.currentTime, look: lookAt(v) }); } return out; }
  finally { v.removeAttribute('src'); v.load(); }
}
