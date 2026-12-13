// The app's own ears on every recording: the same models, sound features, trimming and choice between
// Hindi and English as src/voice. Writes what was heard; carries on where it stopped.
// npx tsx hear.mts cases.jsonl wavdir asrdir heard.jsonl [workers]
import { fork } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { afterRunUp, certainty, decode, MEL_BANDS, melFeatures, parseVocab, trimSilence, withRunUp } from '../../src/voice/features';

const [cases, wavs, models, out, n = '10'] = process.argv.slice(2);
const readWav = (p: string) => { const b = readFileSync(p); const x = new Float32Array((b.length - 44) / 2); for (let i = 0; i < x.length; i++) x[i] = b.readInt16LE(44 + i * 2) / 32768; return x; };

if (process.send) {
  const ort = createRequire(process.env.BENCH + '/package.json')('onnxruntime-node');
  const ears = new Map<string, any>();
  const ear = async (l: string) => {
    if (!ears.has(l) && l !== 'hi' && l !== 'en') { for (const e of ears.values()) await e.s.release(); ears.clear(); } // one language at a time
    if (!ears.has(l)) ears.set(l, { vocab: parseVocab(readFileSync(new URL(`../../src/voice/vocab/${l}.txt`, import.meta.url), 'utf8')), s: await ort.InferenceSession.create(`${models}/${l}.onnx`, { intraOpNumThreads: 1, interOpNumThreads: 1, enableCpuMemArena: false }) });
    return ears.get(l);
  };
  process.on('message', async (job: { key: string; lang: string }) => {
    const sound = trimSilence(readWav(`${wavs}/${job.key}.wav`));
    const { pcm, cut } = process.env.PLAIN ? { pcm: sound, cut: 0 } : withRunUp(sound); // PLAIN=1: as it was before the run-up
    const { data, frames, valid } = melFeatures(pcm);
    const r: Record<string, [string, number]> = {};
    if (valid >= 20) for (const l of job.lang === 'hi' || job.lang === 'en' ? ['en', 'hi'] : [job.lang]) {
      const { s, vocab } = await ear(l);
      const o = (await s.run({ audio_signal: new ort.Tensor('float32', data, [1, MEL_BANDS, frames]), length: new ort.Tensor('int64', BigInt64Array.of(BigInt(valid)), [1]) }))[s.outputNames[0]];
      const size = o.dims[2], scores = afterRunUp(o.data, size, cut);
      r[l] = [decode(scores, size, vocab), Number(certainty(scores, size, vocab).toFixed(3))];
      if (process.env.ALL) { // everything the model thought possible, for trying out decoders: [piece, score, piece, score, …] per moment
        const t: number[][] = [];
        for (let at = 0; at + size <= scores.length; at += size) {
          const near = Array.from({ length: size }, (_, k) => k).filter((k) => scores[at + k] > -9).sort((x, y) => scores[at + y] - scores[at + x]).slice(0, 12);
          t.push(near.flatMap((k) => [k, Math.round(scores[at + k] * 100) / 100]));
        }
        (r[l] as unknown[]).push(t);
      }
    }
    process.send!({ key: job.key, r });
  });
} else {
  const done = new Set(existsSync(out) ? readFileSync(out, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).key) : []);
  const jobs = readFileSync(cases, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).flatMap((c) => c.speak.map((_: string, k: number) => ({ key: `${c.id}_${k}`, lang: c.lang }))).filter((j) => !done.has(j.key) && existsSync(`${wavs}/${j.key}.wav`));
  jobs.sort((a, b) => (a.lang < b.lang ? -1 : 1));
  let at = 0, got = 0; const t0 = Date.now(); let buf: string[] = [];
  console.log(`${jobs.length} recordings to hear`);
  for (let w = 0; w < Number(n); w++) {
    const p = fork(fileURLToPath(import.meta.url), process.argv.slice(2), { execArgv: process.execArgv });
    const next = () => (at < jobs.length ? p.send(jobs[at++]) : p.kill());
    p.on('message', (m) => {
      buf.push(JSON.stringify(m)); got++;
      if (buf.length >= 100 || got === jobs.length) { appendFileSync(out, buf.join('\n') + '\n'); buf = []; }
      if (got % 4000 === 0 || got === jobs.length) console.log(`${got}/${jobs.length} ${((Date.now() - t0) / got).toFixed(0)} ms each`);
      next();
    });
    next();
  }
}
