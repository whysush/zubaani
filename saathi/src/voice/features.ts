// Sound → the numbers the speech models expect (80-band log-mel, as in NVIDIA NeMo),
// and the models' output → text.
const RATE = 16000, NFFT = 512, WIN = 400, HOP = 160, MELS = 80, BINS = NFFT / 2 + 1;
export const SAMPLE_RATE = RATE;
export const MEL_BANDS = MELS;

const toMel = (f: number) => (f >= 1000 ? 15 + Math.log(f / 1000) / (Math.log(6.4) / 27) : f / (200 / 3));
const toHz = (m: number) => (m >= 15 ? 1000 * Math.exp((Math.log(6.4) / 27) * (m - 15)) : (m * 200) / 3);

/** Triangular filters as [first bin, weights]. */
const FILTERS = (() => {
  const top = toMel(RATE / 2);
  const pts = Array.from({ length: MELS + 2 }, (_, i) => toHz((top * i) / (MELS + 1)));
  return Array.from({ length: MELS }, (_, m) => {
    const [lo, mid, hi] = pts.slice(m, m + 3);
    let first = -1;
    const w: number[] = [];
    for (let k = 0; k < BINS; k++) {
      const f = (k * RATE) / NFFT;
      const v = Math.max(0, Math.min((f - lo) / (mid - lo), (hi - f) / (hi - mid))) * (2 / (hi - lo));
      if (v > 0) { if (first < 0) first = k; w.push(v); }
    }
    return { first: Math.max(0, first), w: Float64Array.from(w) };
  });
})();
const WINDOW = Float64Array.from({ length: NFFT }, (_, i) => {
  const n = i - (NFFT - WIN) / 2;
  return n >= 0 && n < WIN ? 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / (WIN - 1)) : 0;
});
const COS = Float64Array.from({ length: NFFT / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / NFFT));
const SIN = Float64Array.from({ length: NFFT / 2 }, (_, i) => -Math.sin((2 * Math.PI * i) / NFFT));
const REV = Uint16Array.from({ length: NFFT }, (_, i) => { let r = 0; for (let b = 1, x = i; b < NFFT; b <<= 1, x >>= 1) r = (r << 1) | (x & 1); return r; });

function fft(re: Float64Array, im: Float64Array) {
  for (let i = 0; i < NFFT; i++) { const j = REV[i]; if (j > i) { const t = re[i]; re[i] = re[j]; re[j] = t; } }
  im.fill(0);
  for (let size = 2; size <= NFFT; size <<= 1) {
    const half = size >> 1, step = NFFT / size;
    for (let at = 0; at < NFFT; at += size) {
      for (let k = 0; k < half; k++) {
        const a = at + k, b = a + half, c = COS[k * step], s = SIN[k * step];
        const x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c;
        re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
      }
    }
  }
}

/** 16 kHz mono sound → [bands × frames], and how many of the frames hold sound. */
export function melFeatures(pcm: Float32Array): { data: Float32Array; frames: number; valid: number } {
  const frames = 1 + Math.floor(pcm.length / HOP), valid = Math.floor(pcm.length / HOP);
  const data = new Float32Array(MELS * frames);
  const logs = new Float64Array(MELS * frames);
  const re = new Float64Array(NFFT), im = new Float64Array(NFFT);
  for (let t = 0; t < frames; t++) {
    for (let i = 0; i < NFFT; i++) {
      const at = t * HOP + i - NFFT / 2;
      re[i] = at < 0 || at >= pcm.length ? 0 : (at ? pcm[at] - 0.97 * pcm[at - 1] : pcm[0]) * WINDOW[i];
    }
    fft(re, im);
    for (let m = 0; m < MELS; m++) {
      const { first, w } = FILTERS[m];
      let sum = 0;
      for (let k = 0; k < w.length; k++) { const b = first + k; sum += w[k] * (re[b] * re[b] + im[b] * im[b]); }
      logs[m * frames + t] = Math.log(sum + 2 ** -24);
    }
  }
  if (valid < 2) return { data, frames, valid };
  for (let m = 0; m < MELS; m++) {
    const at = m * frames;
    let mean = 0, sq = 0;
    for (let t = 0; t < valid; t++) mean += logs[at + t];
    mean /= valid;
    for (let t = 0; t < valid; t++) sq += (logs[at + t] - mean) ** 2;
    const sd = Math.sqrt(sq / (valid - 1)) + 1e-5;
    for (let t = 0; t < valid; t++) data[at + t] = (logs[at + t] - mean) / sd;
  }
  return { data, frames, valid };
}

export interface Vocab { pieces: string[]; blank: number }
export function parseVocab(text: string): Vocab {
  const pieces: string[] = [];
  for (const line of text.split('\n')) {
    const at = line.lastIndexOf(' ');
    if (at > 0) pieces[Number(line.slice(at + 1))] = line.slice(0, at);
  }
  const blank = pieces.findIndex((p) => p === '<blk>' || p === '<blank>');
  return { pieces, blank: blank < 0 ? pieces.length : blank };
}

/**
 * How sure the model is: the average score of the pieces it wrote (0 is certain). A model that
 * hears another language still writes something, but is far less sure of it.
 */
export function certainty(scores: Float32Array, size: number, vocab: Vocab): number {
  let sum = 0, n = 0;
  for (let at = 0; at + size <= scores.length; at += size) {
    let best = 0;
    for (let k = 1; k < size; k++) if (scores[at + k] > scores[at + best]) best = k;
    if (best !== vocab.blank) { sum += scores[at + best]; n++; }
  }
  return n ? sum / n : -Infinity;
}

/** The most likely piece for each moment, without repeats and blanks. */
export function decode(scores: Float32Array, size: number, vocab: Vocab): string {
  let out = '', prev = -1;
  for (let at = 0; at + size <= scores.length; at += size) {
    let best = 0;
    for (let k = 1; k < size; k++) if (scores[at + k] > scores[at + best]) best = k;
    if (best !== prev && best !== vocab.blank) out += vocab.pieces[best] ?? '';
    prev = best;
  }
  return out.replace(/<unk>/g, '').replace(/▁/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Only the speech, with a little room either side: the silence before the first word and the
 * pause that ended the sentence cost the model time and add nothing.
 */
export function trimSilence(pcm: Float32Array, margin = 0.3): Float32Array {
  const step = RATE / 50; // 20 ms
  const n = Math.floor(pcm.length / step);
  if (n < 10) return pcm;
  const db = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let k = i * step; k < (i + 1) * step; k++) sum += pcm[k] * pcm[k];
    db[i] = 10 * Math.log10(sum / step + 1e-10);
  }
  const loud = Math.max(...db), floor = Math.max(loud - 35, -55);
  let a = 0, b = n - 1;
  while (a < n && db[a] < floor) a++;
  while (b > a && db[b] < floor) b--;
  if (a >= b) return pcm;
  const pad = Math.round(margin * 50);
  return pcm.subarray(Math.max(0, a - pad) * step, Math.min(n, b + 1 + pad) * step);
}

const LEAD = 0.4, GAP = 0.2;
/**
 * The speech models often write nothing for the first word of a sentence, however clearly it is said, and that
 * word is usually the customer's name. With something spoken just before it, they hear it. So the beginning is
 * played twice, and what the model wrote for the first time is left out (`cut`).
 * Measured on 100 sentences per language, first word heard: Gujarati 56 to 90, Marathi 58 to 89, Kannada 60 to 92.
 */
export function withRunUp(pcm: Float32Array, margin = 0.3): { pcm: Float32Array; cut: number } {
  const lead = Math.min(pcm.length, Math.round((margin + LEAD) * RATE)), from = lead + GAP * RATE;
  const out = new Float32Array(from + pcm.length);
  out.set(pcm.subarray(0, lead));
  out.set(pcm, from);
  return { pcm: out, cut: from / out.length };
}
/** The model's scores without the run-up. */
export const afterRunUp = (scores: Float32Array, size: number, cut: number): Float32Array =>
  scores.subarray(Math.floor((scores.length / size) * cut) * size);

/** What one model heard, and how sure it is. */
export interface Heard { text: string; sure: number; /** which model, and its scores, to read again with the shop's own words (guesses.ts) */ lang?: string; lattice?: number[][] }
