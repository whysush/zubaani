// Run the built-in speech models on WAV files (16 kHz mono 16-bit), exactly as the app does.
// npx tsx saathi/scripts/asr.ts file.wav ...   (models in saathi/apk-models/)
import * as ort from 'onnxruntime-web';
import { readFileSync } from 'node:fs';
import { certainty, decode, MEL_BANDS, melFeatures, parseVocab, trimSilence } from '../src/voice/features';
import { prepare } from '../src/core/prepare';

const dir = new URL('../apk-models/', import.meta.url);
const vocabOf = (l: string) => parseVocab(readFileSync(new URL(`../src/voice/vocab/${l}.txt`, import.meta.url), 'utf8'));
const ears = await Promise.all(['hi', 'en'].map(async (l) => ({ l, vocab: vocabOf(l), session: await ort.InferenceSession.create(readFileSync(new URL(`asr-${l}.int8.onnx`, dir)), { executionProviders: ['wasm'] }) })));

export function readWav(path: string): Float32Array {
  const b = readFileSync(path);
  let o = 12;
  while (o < b.length && b.toString('ascii', o, o + 4) !== 'data') o += 8 + b.readUInt32LE(o + 4);
  const n = b.readUInt32LE(o + 4) / 2, out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = b.readInt16LE(o + 8 + i * 2) / 32768;
  return out;
}

export async function hear(pcm: Float32Array) {
  const { data, frames, valid } = melFeatures(pcm);
  const res = [];
  for (const { l, session, vocab } of ears) {
    const t0 = performance.now();
    const out = await session.run({ audio_signal: new ort.Tensor('float32', data, [1, MEL_BANDS, frames]), length: new ort.Tensor('int64', BigInt64Array.of(BigInt(valid)), [1]) });
    const s = out[session.outputNames[0]];
    res.push({ l, ms: Math.round(performance.now() - t0), sure: certainty(s.data as Float32Array, s.dims[2], vocab), text: decode(s.data as Float32Array, s.dims[2], vocab) });
  }
  return res;
}

if (process.argv[1]?.endsWith('asr.ts')) for (const f of process.argv.slice(2)) {
  const pcm = process.env.NOTRIM ? readWav(f) : trimSilence(readWav(f));
  const r = await hear(pcm);
  const best = r.reduce((a, b) => (b.sure > a.sure ? b : a));
  console.log(`${f.split('/').pop()} (${(pcm.length / 16000).toFixed(1)}s)`);
  for (const x of r) console.log(`  ${x.l} ${x.ms}ms sure=${x.sure.toFixed(2)} ${x.text}`);
  console.log(`  → ${prepare(best.text)}`);
}
