import { AutoProcessor, AutoTokenizer, CLIPTextModelWithProjection, CLIPVisionModelWithProjection, env, pipeline, RawImage, type FeatureExtractionPipeline } from '@huggingface/transformers';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import mjsUrl from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import { CLIP, MODEL, WHISPER } from './semantic-model';

env.allowLocalModels = false; env.useBrowserCache = true; env.cacheKey = 'amadal-search-models';
env.backends.onnx.wasm!.wasmPaths = { wasm: new URL(wasmUrl, self.location.href).href, mjs: new URL(mjsUrl, self.location.href).href };
env.backends.onnx.wasm!.numThreads = 1; // GitHub Pages is not cross-origin isolated, so threads are unavailable
let pipe: Promise<FeatureExtractionPipeline> | undefined; const files = new Map<string, [number, number]>();
const progress = (p: { status: string; file?: string; loaded?: number; total?: number }) => { if (p.status === 'progress' && p.file) { files.set(p.file, [p.loaded ?? 0, p.total ?? 0]); const s = [...files.values()].reduce((a, b) => [a[0] + b[0], a[1] + b[1]], [0, 0]); postMessage({ type: 'progress', loaded: s[0], total: s[1] }); } };
const load = () => pipe ??= pipeline('feature-extraction', MODEL.id, {
  revision: MODEL.revision, dtype: 'q8', device: 'wasm',
  progress_callback: progress,
}) as Promise<FeatureExtractionPipeline>;

/* ---- pictures: the same worker file and runtime, started as its own instance only when asked for ---- */
type Tensor = { data: Float32Array; dims: number[] };
const clip = { revision: CLIP.revision, dtype: 'q8', device: 'wasm', progress_callback: progress } as const;
let words: Promise<[(t: string[], o: object) => object, (i: object) => Promise<{ text_embeds: Tensor }>]> | undefined, eyes: Promise<[(i: RawImage[]) => Promise<object>, (i: object) => Promise<{ image_embeds: Tensor }>]> | undefined;
const loadWords = () => words ??= Promise.all([AutoTokenizer.from_pretrained(CLIP.id, { revision: CLIP.revision }), CLIPTextModelWithProjection.from_pretrained(CLIP.id, clip)]) as unknown as NonNullable<typeof words>;
const loadEyes = () => eyes ??= Promise.all([AutoProcessor.from_pretrained(CLIP.id, { revision: CLIP.revision }), CLIPVisionModelWithProjection.from_pretrained(CLIP.id, clip)]) as unknown as NonNullable<typeof eyes>;
const unit = (t: Tensor) => { const d = t.dims[1]; return Array.from({ length: t.dims[0] }, (_, i) => { const v = t.data.slice(i * d, (i + 1) * d), n = Math.hypot(...v); return v.map(x => x / n); }); };
const pixels = (b: ImageBitmap) => { const c = new OffscreenCanvas(b.width, b.height), x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(b, 0, 0); b.close(); return new RawImage(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height, 4).rgb(); };

type Ask = { id: number; texts?: string[]; captions?: string[]; pictures?: ImageBitmap[]; warm?: boolean };
async function answer(a: Ask): Promise<Float32Array[]> {
  if (a.warm) { await Promise.all([loadWords(), loadEyes()]); return []; }
  if (a.captions) { const [tok, run] = await loadWords(); return unit((await run(tok(a.captions, { padding: true, truncation: true }))).text_embeds); }
  if (a.pictures) { const [prep, run] = await loadEyes(); return unit((await run(await prep(a.pictures.map(pixels)))).image_embeds); }
  const p = await load(), t = await p(a.texts!, { pooling: 'mean', normalize: true }), d = t.dims[1], all = t.data as Float32Array; return a.texts!.map((_, i) => all.slice(i * d, (i + 1) * d));
}
/* ---- voice: one recording, then the worker is ended by the page ---- */
async function hear(samples: Float32Array, language?: string) {
  const run = await pipeline('automatic-speech-recognition', WHISPER.id, { revision: WHISPER.revision, dtype: 'q8', device: 'wasm', progress_callback: progress }) as unknown as (x: Float32Array, o: object) => Promise<{ chunks?: { text: string; timestamp: [number, number | null] }[] }>;
  postMessage({ type: 'loaded' }); const r = await run(samples, { return_timestamps: 'word', chunk_length_s: 30, stride_length_s: 5, task: 'transcribe', ...(language ? { language } : {}) });
  return (r.chunks ?? []).map(c => ({ text: c.text.trim(), start: c.timestamp[0], end: c.timestamp[1] ?? c.timestamp[0] + .3 })).filter(c => c.text);
}
onmessage = async ({ data }: MessageEvent<Ask & { voice?: Float32Array; language?: string }>) => {
  if (data.voice) { try { postMessage({ id: data.id, words: await hear(data.voice, data.language) }); } catch (e) { postMessage({ id: data.id, error: (e as Error).message }); } return; }
  try { postMessage({ id: data.id, vectors: await answer(data) }); }
  catch (e) { pipe = words = eyes = undefined; postMessage({ id: data.id, error: (e as Error).message }); }
};
