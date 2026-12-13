// Runs the speech models away from the page, so the app never freezes. Nothing is sent anywhere.
import * as ort from 'onnxruntime-web/wasm';
import mjsUrl from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { afterRunUp, certainty, decode, Heard, MEL_BANDS, melFeatures, parseVocab, SAMPLE_RATE, Vocab, withRunUp } from './features';
import { packFiles, readModel, VOICE_FILES } from './modelStore';
import { Lang } from '../core/lang/langs';
import { latticeOf, reread } from './beam';
import { letterIds } from './voiceText';

ort.env.wasm.wasmPaths = { mjs: new URL(mjsUrl, self.location.href).href, wasm: new URL(wasmUrl, self.location.href).href };
// several threads need the headers that sw.js and server.mjs add; without them it is one
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)) : 1;

export type Job = { id: number } & (
  | { do: 'load'; models: { lang: Lang; vocab: string }[] }
  | { do: 'hear'; pcm: Float32Array }
  | { do: 'loadVoice' }
  | { do: 'say'; text: string; lang: 'hi' | 'en' });

const open = async (f: Parameters<typeof readModel>[0]) => ort.InferenceSession.create(await readModel(f), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
const floats = (data: Float32Array, dims: number[]) => new ort.Tensor('float32', data, dims);
const ones = (n: number) => floats(new Float32Array(n).fill(1), [1, 1, n]);

let ears: { lang: Lang; session: ort.InferenceSession; vocab: Vocab }[] = [];
async function hear(sound: Float32Array): Promise<Heard[]> {
  if (!ears.length) throw new Error('not loaded');
  const { pcm, cut } = withRunUp(sound);
  const { data, frames, valid } = melFeatures(pcm);
  if (sound.length < SAMPLE_RATE / 5) return [];
  // Hindi and English: both models listen, and the app decides which one makes sense (core/sense.ts)
  const out: Heard[] = [];
  for (const { lang, session, vocab } of ears) {
    const r = await session.run({
      audio_signal: floats(data, [1, MEL_BANDS, frames]),
      length: new ort.Tensor('int64', BigInt64Array.of(BigInt(valid)), [1]),
    });
    const size = r[session.outputNames[0]].dims[2], scores = afterRunUp(r[session.outputNames[0]].data as Float32Array, size, cut);
    out.push({ text: decode(scores, size, vocab), sure: certainty(scores, size, vocab), lang, lattice: reread(lang) ? latticeOf(scores, size) : undefined });
  }
  return out.filter((x) => x.text).sort((x, y) => y.sure - x.sure);
}

// Supertonic's own steps: how long → what it sounds like → refine from noise → sound
const RATE = 44100, CHUNK = 512 * 6, LATENT = 24 * 6, STEPS = 8; // fewer steps blur "terah" (13) into "tere"
type Voice = Record<'duration' | 'encoder' | 'estimator' | 'vocoder', ort.InferenceSession> & { letters: number[]; ttl: ort.Tensor; dp: ort.Tensor };
let voice: Voice | null = null;
async function loadVoice() {
  if (voice) return;
  const json = async (f: Parameters<typeof readModel>[0]) => JSON.parse(new TextDecoder().decode(await readModel(f)));
  const style = await json(VOICE_FILES.style);
  const tensor = (s: { data: unknown[]; dims: number[] }) => floats(Float32Array.from(s.data.flat(3) as number[]), s.dims);
  voice = {
    duration: await open(VOICE_FILES.duration), encoder: await open(VOICE_FILES.encoder),
    estimator: await open(VOICE_FILES.estimator), vocoder: await open(VOICE_FILES.vocoder),
    letters: await json(VOICE_FILES.letters), ttl: tensor(style.style_ttl), dp: tensor(style.style_dp),
  };
}
async function say(text: string, lang: 'hi' | 'en'): Promise<Float32Array> {
  if (!voice) throw new Error('not loaded');
  const v = voice;
  const run = async (s: ort.InferenceSession, feeds: Record<string, ort.Tensor>) => (await s.run(feeds))[s.outputNames[0]];
  const ids = letterIds(text, lang, v.letters);
  const text_ids = new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]);
  const text_mask = ones(ids.length);
  const seconds = Math.min(20, Number((await run(v.duration, { text_ids, style_dp: v.dp, text_mask })).data[0]));
  const text_emb = await run(v.encoder, { text_ids, style_ttl: v.ttl, text_mask });
  const samples = Math.floor(seconds * RATE), T = Math.ceil(samples / CHUNK);
  const noise = new Float32Array(LATENT * T);
  for (let i = 0; i < noise.length; i++) noise[i] = Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
  let x: ort.Tensor = floats(noise, [1, LATENT, T]);
  for (let step = 0; step < STEPS; step++) {
    x = await run(v.estimator, {
      noisy_latent: x, text_emb, style_ttl: v.ttl, text_mask, latent_mask: ones(T),
      current_step: floats(Float32Array.of(step), [1]), total_step: floats(Float32Array.of(STEPS), [1]),
    });
  }
  return (await run(v.vocoder, { latent: x })).data.slice(0, samples) as Float32Array;
}

async function work(job: Job): Promise<Heard[] | Float32Array | null> {
  if (job.do === 'hear') return hear(job.pcm);
  if (job.do === 'say') return say(job.text, job.lang);
  if (job.do === 'loadVoice') await loadVoice();
  if (job.do === 'load') {
    const next: typeof ears = [];
    for (const m of job.models) next.push({ lang: m.lang, session: await open(packFiles(m.lang)[0]), vocab: parseVocab(m.vocab) });
    ears = next;
  }
  return null;
}

// one job at a time
let line: Promise<unknown> = Promise.resolve();
self.onmessage = (e: MessageEvent<Job>) => {
  const job = e.data;
  line = line.then(() => work(job)).then(
    (result) => self.postMessage({ id: job.id, result }),
    (err) => self.postMessage({ id: job.id, error: String((err as Error)?.message ?? err) }));
};
