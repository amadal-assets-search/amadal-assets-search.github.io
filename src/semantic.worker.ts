import { env, pipeline, type FeatureExtractionPipeline } from '@huggingface/transformers';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import mjsUrl from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import { MODEL } from './semantic-model';

env.allowLocalModels = false; env.useBrowserCache = true; env.cacheKey = 'amadal-search-models';
env.backends.onnx.wasm!.wasmPaths = { wasm: new URL(wasmUrl, self.location.href).href, mjs: new URL(mjsUrl, self.location.href).href };
env.backends.onnx.wasm!.numThreads = 1; // GitHub Pages is not cross-origin isolated, so threads are unavailable
let pipe: Promise<FeatureExtractionPipeline> | undefined; const files = new Map<string, [number, number]>();
const load = () => pipe ??= pipeline('feature-extraction', MODEL.id, {
  revision: MODEL.revision, dtype: 'q8', device: 'wasm',
  progress_callback: (p: { status: string; file?: string; loaded?: number; total?: number }) => { if (p.status === 'progress' && p.file) { files.set(p.file, [p.loaded ?? 0, p.total ?? 0]); const s = [...files.values()].reduce((a, b) => [a[0] + b[0], a[1] + b[1]], [0, 0]); postMessage({ type: 'progress', loaded: s[0], total: s[1] }); } },
}) as Promise<FeatureExtractionPipeline>;
onmessage = async ({ data }: MessageEvent<{ id: number; texts: string[] }>) => {
  try { const p = await load(), t = await p(data.texts, { pooling: 'mean', normalize: true }), d = t.dims[1], all = t.data as Float32Array; postMessage({ id: data.id, vectors: data.texts.map((_, i) => all.slice(i * d, (i + 1) * d)) }); }
  catch (e) { pipe = undefined; postMessage({ id: data.id, error: (e as Error).message }); }
};
