import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// Zubaani Saathi: its own app in its own folder, so the original Zubaani is never touched.
// "/" locally and in Docker, "/zubaani/saathi/" on GitHub Pages (npm run build:saathi:pages).
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: process.env.BASE_PATH ?? '/',
  plugins: [react()],
  worker: { format: 'es' },
  resolve: { conditions: ['onnxruntime-web-use-extern-wasm', 'module', 'browser', 'development|production'] },
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  css: { postcss: fileURLToPath(new URL('.', import.meta.url)) },
  build: { outDir: process.env.OUT_DIR ?? 'dist', emptyOutDir: true },
  // fonts and the speech model come from the parent folder's node_modules
  server: { port: 3100, host: true, fs: { allow: [fileURLToPath(new URL('..', import.meta.url))] } },
});
