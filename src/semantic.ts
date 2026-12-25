import { signal } from '@preact/signals';
import { CONCEPTS, passage } from './nlp/plan';
import { idb } from './lib/net';
import { MODEL } from './semantic-model';

export const semantic = signal<{ state: 'off' | 'loading' | 'ready' | 'error'; loaded: number; total: number; error?: string; loadMs?: number }>({ state: 'off', loaded: 0, total: 0 });
/** Names, places and things that belong to no idea in the list. Some ideas sit close to everything in this model ("heart health" is near most country names), so each idea is measured against how close it is to these. */
export const UNRELATED = ['Peru', 'Oslo', 'البيرو', 'Lisbonne', 'Marie Dubois', 'Kenji Tanaka', 'سعيد الناصري', 'Bluetooth', 'Saturn', 'Picasso', 'xylophone', 'Acme Corp', '1987', 'purple', 'Slovakia', 'نهر النيل', 'triangle', 'Sahel', 'Norwegian', 'Beethoven', 'Toyota Corolla', 'كوريا', 'Galaxy S9', 'Brésil'];
let base: number[] = [];
let worker: Worker | null = null, seq = 0, vectors: Float32Array[] = [], idle: ReturnType<typeof setTimeout> | undefined;
const waiting = new Map<number, { ok: (v: Float32Array[]) => void; no: (e: Error) => void }>();

function start() {
  if (worker) return worker;
  worker = new Worker(new URL('./semantic.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (data.type === 'progress') { if (semantic.value.state === 'loading') semantic.value = { ...semantic.value, loaded: data.loaded, total: data.total }; return; }
    const w = waiting.get(data.id); waiting.delete(data.id); if (data.error) w?.no(new Error(data.error)); else w?.ok(data.vectors);
  };
  worker.onerror = e => { waiting.forEach(w => w.no(new Error(e.message || 'worker failed'))); waiting.clear(); worker?.terminate(); worker = null; };
  return worker;
}
const embed = (texts: string[]) => new Promise<Float32Array[]>((ok, no) => { const id = ++seq; waiting.set(id, { ok, no }); start().postMessage({ id, texts }); });
/** Frees the model's memory after five quiet minutes. The next Smart search loads it again from the local cache. */
const rest = () => { clearTimeout(idle); idle = setTimeout(() => { if (!waiting.size) { worker?.terminate(); worker = null; } }, 300e3); };

export async function turnOn() {
  if (semantic.value.state === 'loading' || semantic.value.state === 'ready') return;
  semantic.value = { state: 'loading', loaded: 0, total: 0 }; const t0 = performance.now();
  try {
    const cards = CONCEPTS.map(passage), key = `${MODEL.revision}:v4:${await digest(cards.join('\n'))}`;
    const cached = await idb<Float32Array[]>('vectors', 'readonly', s => s.get(key));
    if (cached?.length === cards.length + UNRELATED.length) { await embed(['query: test']); vectors = cached; }
    else { const out: Float32Array[] = []; for (let i = 0; i < cards.length; i += 16) out.push(...await embed(cards.slice(i, i + 16).map(c => 'passage: ' + c))); out.push(...await embed(UNRELATED.map(x => 'query: ' + x))); vectors = out; await idb('vectors', 'readwrite', s => s.put(out, key)); }
    const away = vectors.slice(cards.length); vectors = vectors.slice(0, cards.length); base = vectors.map(v => away.reduce((n, u) => n + dot(v, u), 0) / away.length);
    semantic.value = { ...semantic.value, state: 'ready', loadMs: performance.now() - t0 }; rest();
  } catch (e) { worker?.terminate(); worker = null; semantic.value = { state: 'error', loaded: 0, total: 0, error: (e as Error).message.slice(0, 160) }; }
}
export function turnOff() { clearTimeout(idle); worker?.terminate(); worker = null; vectors = []; semantic.value = { state: 'off', loaded: 0, total: 0 }; }
/** Removes one model's files and leaves the other model alone. */
export async function dropFiles(model: string) { try { const c = await caches.open('amadal-search-models'); for (const r of await c.keys()) if (r.url.includes(model)) await c.delete(r); if (!(await c.keys()).some(r => r.url.includes('/resolve/'))) await caches.delete('amadal-search-models'); } catch { /* nothing cached */ } }
export async function deleteModel() { turnOff(); await dropFiles(MODEL.id); }
const digest = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('');

const dot = (a: Float32Array, b: Float32Array) => { let n = 0; for (let i = 0; i < a.length; i++) n += a[i] * b[i]; return n; };
/**
 * Raw E5 scores sit between about 0.79 and 0.87 for everything, so a top score proves nothing. What counts is how far an idea rises above its own usual level
 * (`lift`) and above the other ideas for this sentence (`lead`). Set on 30 sentences and 30 unrelated names: no name passed SURE, and WORTH let through one.
 */
export const WORTH = { lift: .042, lead: .034 }, SURE = { lift: .056, lead: .036 };
export function judge(sims: number[], usual: number[]): { i: number; lift: number; lead: number }[] {
  const lift = sims.map((s, i) => s - usual[i]), mean = lift.reduce((n, x) => n + x, 0) / lift.length;
  return lift.map((x, i) => ({ i, lift: x, lead: x - mean })).filter(x => x.lift >= WORTH.lift && x.lead >= WORTH.lead).sort((a, b) => b.lift - a.lift);
}
/** The ideas this sentence clearly stands for. Often none, and that is an answer too. */
export async function rankConcepts(text: string): Promise<{ id: string; score: number; sure: boolean }[]> {
  const [q] = await embed(['query: ' + text.slice(0, 600)]); rest();
  return judge(vectors.map(v => dot(v, q)), base).slice(0, 3).map(x => ({ id: CONCEPTS[x.i].id, score: x.lift, sure: x.lift >= SURE.lift && x.lead >= SURE.lead }));
}
