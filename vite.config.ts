import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import preact from '@preact/preset-vite';
export default defineConfig({ base: '/', plugins: [preact()],
  // The CPU-only runtime is half the size of the WebGPU one that Transformers.js imports by default.
  resolve: { alias: [{ find: /^onnxruntime-web\/webgpu$/, replacement: fileURLToPath(new URL('./node_modules/onnxruntime-web/dist/ort.wasm.min.mjs', import.meta.url)) }] },
  worker: { format: 'es' }, build: { target: 'es2022', sourcemap: false, assetsInlineLimit: 2048, chunkSizeWarningLimit: 1500 } });
