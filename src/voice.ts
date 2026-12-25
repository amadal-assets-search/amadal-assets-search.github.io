import { signal } from '@preact/signals';
import { distance, tokenize } from './nlp/normalize';
import { guessSeconds } from './nlp/segment';
import { WHISPER } from './semantic-model';

/** Reading a voice-over. The sound is decoded and, if asked, transcribed on this device; it is never sent anywhere. */
export const hearing = signal<{ state: 'off' | 'reading' | 'loading' | 'working' | 'error'; loaded: number; total: number; error?: string }>({ state: 'off', loaded: 0, total: 0 });
export interface Word { text: string; start: number; end: number }
export interface Times { start: number; end: number; timed: 'measured' | 'estimated' }
const RATE = 16000;

export async function decode(f: Blob): Promise<{ samples: Float32Array; seconds: number }> {
  const b = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await f.arrayBuffer()), out = new OfflineAudioContext(1, Math.max(1, Math.ceil(b.duration * RATE)), RATE), src = out.createBufferSource(); src.buffer = b; src.connect(out.destination); src.start();
  return { samples: (await out.startRendering()).getChannelData(0), seconds: b.duration };
}
/** The middles of the quiet moments, at least a quarter of a second long. */
export function pauses(x: Float32Array, rate = RATE): number[] {
  const n = Math.round(rate * .02), e: number[] = []; for (let i = 0; i + n <= x.length; i += n) { let s = 0; for (let k = i; k < i + n; k++) s += x[k] * x[k]; e.push(Math.sqrt(s / n)); }
  const loud = [...e].sort((a, b) => a - b)[Math.floor(e.length * .9)] ?? 0, floor = loud * .12, out: number[] = []; let from = -1;
  e.forEach((v, i) => { if (v < floor) { if (from < 0) from = i; } else { if (from > 0 && (i - from) * .02 >= .24) out.push((from + i) / 2 * .02); from = -1; } }); return out;
}
/** Shares the length out by the number of words, then moves each cut to a real pause close by. Still an estimate, and labelled as one. */
export function estimate(texts: string[], seconds?: number, quiet: number[] = []): Times[] {
  const w = texts.map(guessSeconds), all = w.reduce((a, b) => a + b, 0), scale = seconds ? seconds / all : 1; let at = 0; const cuts = w.map(x => (at += x * scale));
  let prev = 0; const snapped = cuts.map((c, i) => { if (i === cuts.length - 1) return c; const near = quiet.filter(q => q > prev + .3 && Math.abs(q - c) < Math.min(1.5, w[i] * scale * .6)).sort((a, b) => Math.abs(a - c) - Math.abs(b - c))[0] ?? c; return prev = Math.max(near, prev + .2); });
  return snapped.map((end, i) => ({ start: r1(i ? snapped[i - 1] : 0), end: r1(end), timed: 'estimated' }));
}
const r1 = (n: number) => Math.round(n * 10) / 10;
const alike = (a: string, b: string) => a === b ? 1 : a.length > 3 && b.length > 3 && distance(a, b) <= Math.max(1, Math.floor(Math.max(a.length, b.length) / 4)) ? .7 : 0;
/**
 * Lays the script over the words that were heard, in order. A scene is "measured" when at least 40% of its words were recognised there.
 * The others get the time between their neighbours and stay "estimated". The script itself is never changed to match what was heard.
 */
export function align(texts: string[], heard: Word[], seconds: number, quiet: number[] = []): Times[] {
  const a = texts.flatMap((t, s) => tokenize(t).map(w => ({ w, s }))), b = heard.flatMap(h => tokenize(h.text).map(w => ({ w, h }))), n = a.length, m = b.length; if (!n || !m) return estimate(texts, seconds, quiet);
  const W = m + 1, d = new Float32Array((n + 1) * W); for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) d[i * W + j] = Math.max(d[(i - 1) * W + j], d[i * W + j - 1], d[(i - 1) * W + j - 1] + alike(a[i - 1].w, b[j - 1].w));
  const got = texts.map(() => [] as Word[]); for (let i = n, j = m; i && j;) { const s = alike(a[i - 1].w, b[j - 1].w); if (s && d[i * W + j] === Math.fround(d[(i - 1) * W + j - 1] + s)) { got[a[i - 1].s].unshift(b[j - 1].h); i--; j--; } else if (d[(i - 1) * W + j] >= d[i * W + j - 1]) i--; else j--; }
  const out: (Times | null)[] = texts.map((t, i) => { const c = tokenize(t).length, g = got[i]; return c && g.length / c >= .4 ? { start: r1(g[0].start), end: r1(g[g.length - 1].end), timed: 'measured' } : null; });
  for (let i = 0; i < out.length; i++) if (!out[i]) { let j = i; while (j < out.length && !out[j]) j++; const from = i ? out[i - 1]!.end : 0, to = j < out.length ? out[j]!.start : seconds, part = estimate(texts.slice(i, j), Math.max(.1 * (j - i), to - from)); part.forEach((p, k) => (out[i + k] = { start: r1(from + p.start), end: r1(from + p.end), timed: 'estimated' })); }
  return out as Times[];
}

let worker: Worker | null = null;
export function stopHearing() { worker?.terminate(); worker = null; hearing.value = { state: 'off', loaded: 0, total: 0 }; }
/** Starts its own worker and ends it afterwards, so the memory is given back at once. */
export function transcribe(samples: Float32Array, language?: string): Promise<Word[]> {
  worker?.terminate(); hearing.value = { state: 'loading', loaded: 0, total: 0 };
  return new Promise<Word[]>((ok, no) => {
    const w = worker = new Worker(new URL('./semantic.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }) => { if (data.type === 'progress') { hearing.value = { ...hearing.value, state: data.loaded >= data.total && data.total > 5e6 ? 'working' : 'loading', loaded: data.loaded, total: data.total }; return; } if (data.type === 'loaded') { hearing.value = { ...hearing.value, state: 'working' }; return; } data.error ? no(new Error(data.error)) : ok(data.words); };
    w.onerror = e => no(new Error(e.message || 'worker failed')); w.postMessage({ id: 1, voice: samples, language }, [samples.buffer]);
  }).then(x => { stopHearing(); return x; }, e => { stopHearing(); hearing.value = { state: 'error', loaded: 0, total: 0, error: String(e.message).slice(0, 160) }; throw e; });
}
export { WHISPER };
