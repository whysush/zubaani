// The speech models: where they come from, and how they are kept on this device.
// Every file is pinned to one exact version and checked (sha256) before it is used.
// Files are fetched in pieces, so a download that stops carries on where it stopped.
import { Lang } from '../core/lang/langs';

export interface ModelFile { url: string; size: number; sha: string }
export type PackId = Lang | 'voice';

const HF = 'https://huggingface.co/';

// AI4Bharat IndicConformer (MIT): one model per Indian language. [version, sha256]
const INDIC: Record<Exclude<Lang, 'en'>, [string, string]> = {
  hi: ['8960b8611af5b8c375d442d52907360176410c8b', 'c2044177b6d44494fe40be755466845a4c7bd1b5a5d1f6a15b33b2b4ba6011cd'],
  bn: ['46053d8f1c1b1ed12eb1b34f3f7ccf8512fb08b1', '800f1dd216bc85ebd0ab9b18f35e83d34665b61f24db382683a68616922bf753'],
  mr: ['b738dbf822f12c57ae8d9ea46c9fa9a52f977060', 'df2d4fb0af1a2b395e6f21f6536c5dfd6510e7db9b567b634f0bc0b412d34c93'],
  te: ['d952dec2a1d256a1569cdfc9a9615cba05a1a2e3', 'd615acecbfcffca3fa04ed8bc62284ba30cf48f90f537d4d0040b1b0e75f0b1c'],
  ta: ['10e43940d12106763c3aebe1922b70d37fc0c6fd', 'b96af48383b0bd4b31014cddf3810e253c89865776264562a88926bfec339b48'],
  gu: ['2042e7df6f2cbcffc4c1046b2122da77ad5d8ceb', 'a8e5612fac4960c333ea34b8826a34c94999d5b7655666399505da129e29eec7'],
  ur: ['c93610bb4c08642b1e48b6f17b2141d5446898fc', 'e4e3ac4b30544c1f2b3531c791d4986341df61f40ea25d93050f135e02f6faac'],
  kn: ['55b6f618ade2fc7cf8127f1c6778ea069961fb8c', '40f8b318a22bb2f1ba943bb7d897369776707b98b746821e914420aa82619813'],
  or: ['d22557deb8610706dcd841b10ff5edeab9ec4b64', '175d16b83013d0426883beeb5783808f9b08fa3117827606cac417ec14c0223f'],
  ml: ['e3c79c0a33835432119fd27bf7d53a40138a6401', 'e1d1bfd48ecc92d3731b40f14e4ed68741b7365d42835ae0fab87ea2fdb9a415'],
  pa: ['a02bd2a0b75d41bd26c9f1e6d7e520a8f83f468d', 'fc4b5b704338d3d83c9d67d7c44824e7d5c05d8e71c36a85de2dcc27a262a89c'],
};

// The Android app carries the Hindi and English models inside it (built with
// VITE_BUNDLED_MODELS=1): they are read from the app itself, with no internet, on first start.
export const BUNDLED = import.meta.env?.VITE_BUNDLED_MODELS === '1';
const BUNDLED_LANGS: Lang[] = ['hi', 'en'];
export const bundledFile = (lang: Lang) => `asr-${lang}.int8.onnx`;
const isLocal = (f: ModelFile) => !/^https?:/.test(f.url);
const asr = (lang: Lang): ModelFile[] => (BUNDLED && BUNDLED_LANGS.includes(lang) ? asrRemote(lang).map((f) => ({ ...f, url: `${import.meta.env?.BASE_URL ?? '/'}models/${bundledFile(lang)}` })) : asrRemote(lang));
const asrRemote = (lang: Lang): ModelFile[] => (lang === 'en'
  // NVIDIA NeMo Conformer CTC (Apache-2.0)
  ? [{ url: `${HF}csukuangfj/sherpa-onnx-nemo-ctc-en-conformer-medium/resolve/1ff1f9cf6cc2ec9f7b57c21d8e3d6262be2942ab/model.int8.onnx`, size: 67632742, sha: 'c6a9ebcdd25bd7a4609ab64e694ce91b7e2503f4a8c77df6daca405b2734df6a' }]
  : [{ url: `${HF}OpenVoiceOS/ai4bharat-indicconformer-${lang}-onnx/resolve/${INDIC[lang][0]}/model.int8.onnx`, size: 137677313, sha: INDIC[lang][1] }]);

// Supertonic 3 (OpenRAIL-M): the natural voice, Hindi and English
const TTS = `${HF}Supertone/supertonic-3/resolve/3cadd1ee6394adea1bd021217a0e650ede09a323/`;
export const VOICE_FILES = {
  duration: { url: `${TTS}onnx/duration_predictor.onnx`, size: 3700147, sha: 'c3eb91414d5ff8a7a239b7fe9e34e7e2bf8a8140d8375ffb14718b1c639325db' },
  encoder: { url: `${TTS}onnx/text_encoder.onnx`, size: 36416150, sha: 'c7befd5ea8c3119769e8a6c1486c4edc6a3bc8365c67621c881bbb774b9902ff' },
  estimator: { url: `${TTS}onnx/vector_estimator.onnx`, size: 256534781, sha: '883ac868ea0275ef0e991524dc64f16b3c0376efd7c320af6b53f5b780d7c61c' },
  vocoder: { url: `${TTS}onnx/vocoder.onnx`, size: 101424195, sha: '085de76dd8e8d5836d6ca66826601f615939218f90e519f70ee8a36ed2a4c4ba' },
  letters: { url: `${TTS}onnx/unicode_indexer.json`, size: 277676, sha: '9bf7346e43883a81f8645c81224f786d43c5b57f3641f6e7671a7d6c493cb24f' },
  style: { url: `${TTS}voice_styles/F3.json`, size: 290794, sha: '12f6ef2573baa2defa1128069cb59f203e3ab67c92af77b42df8a0e3a2f7c6ab' },
} satisfies Record<string, ModelFile>;

export const packFiles = (id: PackId): ModelFile[] => (id === 'voice' ? Object.values(VOICE_FILES) : asr(id));
export const packSize = (id: PackId) => packFiles(id).reduce((n, f) => n + f.size, 0);
export const packMB = (id: PackId) => Math.round(packSize(id) / 1e6);

// not "zubaani-…": the service worker deletes old caches that start with that
const CACHE = 'zb-voice-models-1';
const PIECE = 8 * 1024 * 1024;
const pieces = (f: ModelFile) => Math.ceil(f.size / PIECE);
const keyOf = (f: ModelFile, part: number | 'ok') => `/__voice-model/${f.sha}/${part}`;

export const storageAvailable = () => typeof caches !== 'undefined' && typeof WebAssembly !== 'undefined' && typeof Worker !== 'undefined' && !!globalThis.crypto?.subtle;

export async function packReady(id: PackId): Promise<boolean> {
  const c = await caches.open(CACHE);
  for (const f of packFiles(id)) if (!(await c.match(keyOf(f, 'ok')))) return false;
  return true;
}

/** A downloaded file, put together again. */
export async function readModel(f: ModelFile): Promise<Uint8Array<ArrayBuffer>> {
  const c = await caches.open(CACHE);
  const out = new Uint8Array(f.size);
  for (let i = 0; i < pieces(f); i++) {
    const r = await c.match(keyOf(f, i));
    const part = r && new Uint8Array(await r.arrayBuffer());
    if (!part || part.length !== Math.min(PIECE, f.size - i * PIECE)) {
      await c.delete(keyOf(f, 'ok')); // the browser has thrown part of it away
      throw new Error('missing');
    }
    out.set(part, i * PIECE);
  }
  return out;
}

async function fetchPiece(f: ModelFile, i: number, signal: AbortSignal, onBytes: (n: number) => void): Promise<Uint8Array<ArrayBuffer>> {
  const from = i * PIECE, size = Math.min(PIECE, f.size - from);
  const stall = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const alive = () => { clearTimeout(timer); timer = setTimeout(() => stall.abort(), 30000); };
  let got = 0;
  try {
    alive();
    const r = await fetch(f.url, { headers: { Range: `bytes=${from}-${from + size - 1}` }, signal: AbortSignal.any([signal, stall.signal]), credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (r.status !== 206 && !(r.status === 200 && size === f.size)) throw new Error(`status ${r.status}`);
    const out = new Uint8Array(size);
    const reader = r.body!.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      alive();
      if (got + value.length > size) throw new Error('too long');
      out.set(value, got);
      got += value.length;
      onBytes(value.length);
    }
    if (got !== size) throw new Error('cut short');
    return out;
  } catch (e) {
    onBytes(-got);
    throw e;
  } finally { clearTimeout(timer); }
}

export class CorruptDownload extends Error {}

/** Fetch whatever is still missing, then check every file. */
export async function downloadPack(id: PackId, signal: AbortSignal, onProgress: (bytes: number) => void): Promise<void> {
  const c = await caches.open(CACHE);
  let total = 0;
  const add = (n: number) => { total += n; onProgress(total); };
  for (const f of packFiles(id)) {
    if (await c.match(keyOf(f, 'ok'))) { add(f.size); continue; }
    if (isLocal(f)) {
      // inside the app: one read, no ranges, no retries
      const all = new Uint8Array(await (await fetch(f.url, { signal })).arrayBuffer());
      if (all.length !== f.size) throw new CorruptDownload();
      for (let i = 0; i < pieces(f); i++) await c.put(keyOf(f, i), new Response(all.subarray(i * PIECE, Math.min(f.size, (i + 1) * PIECE))));
      add(f.size);
    } else for (let i = 0; i < pieces(f); i++) {
      const size = Math.min(PIECE, f.size - i * PIECE);
      const have = await c.match(keyOf(f, i));
      if (have && (await have.blob()).size === size) { add(size); continue; }
      for (let attempt = 0; ; attempt++) {
        try {
          await c.put(keyOf(f, i), new Response(await fetchPiece(f, i, signal, add)));
          break;
        } catch (e) {
          if (signal.aborted || attempt >= 2 || (e as Error).name === 'QuotaExceededError') throw e;
          await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
        }
      }
    }
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await readModel(f)));
    if ([...digest].map((b) => b.toString(16).padStart(2, '0')).join('') !== f.sha) {
      await removeFiles([f]);
      throw new CorruptDownload();
    }
    await c.put(keyOf(f, 'ok'), new Response('ok'));
  }
}

async function removeFiles(files: ModelFile[]) {
  const c = await caches.open(CACHE);
  for (const f of files) {
    await c.delete(keyOf(f, 'ok')); // first, so a half-removed file never counts as ready
    for (let i = 0; i < pieces(f); i++) await c.delete(keyOf(f, i));
  }
}
export const removePack = (id: PackId) => removeFiles(packFiles(id));
