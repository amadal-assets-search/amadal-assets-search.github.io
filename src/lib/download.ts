import type { Asset } from '../types';
import { iconSvg } from '../providers/icons';
import { credit } from './license';
export const save = (b: Blob, name: string) => { const u = URL.createObjectURL(b), a = document.createElement('a'); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 30e3); };
export const safeName = (s: string) => s.normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || 'asset';
/** Hosts whose files the browser may read and whose rules allow taking the file directly. Anything else is only linked. */
const HOSTS = [/^(upload|thumb)\.wikimedia\.org$/, /^live\.staticflickr\.com$/, /^[a-z0-9.-]+\.staticflickr\.com$/, /^cdn\.stocksnap\.io$/, /^images\.rawpixel\.com$/, /^openaccess-cdn\.clevelandart\.org$/, /^images\.metmuseum\.org$/, /^fonts\.gstatic\.com$/];
export const ext = (a: Asset, url = a.preview ?? '') => /\.([a-z0-9]{2,5})(?:[?#]|$)/i.exec(new URL(url, location.href).pathname)?.[1]?.toLowerCase() ?? a.format ?? 'bin';
export const canFetch = (url?: string) => { try { const u = new URL(url!, location.href); return u.origin === location.origin || (u.protocol === 'https:' && HOSTS.some(h => h.test(u.host))); } catch { return false; } };
export const canDownload = (a: Asset) => a.kind === 'icon' && !!a.svg || !!a.file || (a.previewIs === 'original' || !!a.variants?.length) && canFetch(a.variants?.[0]?.url ?? a.preview);
export async function fetchBlob(url: string, signal?: AbortSignal, onProgress?: (done: number, total: number) => void): Promise<Blob> {
  const r = await fetch(url, { signal, credentials: 'omit' }); if (!r.ok || !r.body) throw new Error('HTTP ' + r.status);
  const total = +(r.headers.get('content-length') ?? 0), parts: Uint8Array<ArrayBuffer>[] = []; let done = 0; const rd = r.body.getReader();
  for (;;) { const { value, done: end } = await rd.read(); if (end) break; parts.push(value as Uint8Array<ArrayBuffer>); done += value.length; onProgress?.(done, total); }
  return new Blob(parts, { type: r.headers.get('content-type') ?? '' });
}
export async function assetBlob(a: Asset, url?: string, signal?: AbortSignal, onProgress?: (d: number, t: number) => void): Promise<{ blob: Blob; name: string }> {
  if (a.svg) return { blob: new Blob([await iconSvg(a, { size: 256, color: '#000000' })], { type: 'image/svg+xml' }), name: safeName(a.title) + '.svg' };
  if (a.file) return { blob: a.file, name: a.file.name };
  const u = url ?? a.variants?.[0]?.url ?? a.preview!; return { blob: await fetchBlob(u, signal, onProgress), name: `${safeName(a.title)}.${ext(a, u)}` };
}
export async function svgToPng(svg: string, w: number, h: number): Promise<Blob> {
  const u = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d')!.drawImage(i, 0, 0, w, h); return await new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('png')), 'image/png')); } finally { URL.revokeObjectURL(u); }
}
/** Real trim for audio the browser can decode: the chosen seconds, written as 16-bit WAV. */
export async function trimWav(src: Blob, from: number, to: number): Promise<Blob> {
  const ac = new OfflineAudioContext(1, 1, 44100), b = await ac.decodeAudioData(await src.arrayBuffer()), sr = b.sampleRate, s = Math.floor(from * sr), n = Math.max(1, Math.floor(Math.min(to, b.duration) * sr) - s), ch = Math.min(2, b.numberOfChannels), v = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const str = (o: number, t: string) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + n * ch * 2, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true); v.setUint32(24, sr, true); v.setUint32(28, sr * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * ch * 2, true);
  const data = Array.from({ length: ch }, (_, c) => b.getChannelData(c)); let o = 44; for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++, o += 2) { const x = Math.max(-1, Math.min(1, data[c][s + i] ?? 0)); v.setInt16(o, x < 0 ? x * 32768 : x * 32767, true); }
  return new Blob([v.buffer], { type: 'audio/wav' });
}
/** Real peaks from a file we can read. */
export async function peaks(src: Blob, n = 240): Promise<number[]> {
  const b = await new OfflineAudioContext(1, 1, 22050).decodeAudioData(await src.arrayBuffer()), d = b.getChannelData(0), step = Math.max(1, Math.floor(d.length / n)), out: number[] = [];
  for (let i = 0; i < n; i++) { let m = 0; for (let k = i * step, e = Math.min(d.length, k + step); k < e; k += 4) m = Math.max(m, Math.abs(d[k])); out.push(m); } return out;
}
export { credit };
