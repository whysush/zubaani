// From the speech model's scores to several readings of a sentence, instead of only the likeliest sound at each
// moment. A reading is better when its words follow each other the way people talk to a business app ("gave", not
// "game", after a name and before an amount), and when it names one of the shop's own people. The word lists are
// small (src/voice/lm, made by scripts/voicebench/lm.ts) and everything runs on the device.
import type { Vocab } from './features';

/** For each moment, the pieces worth considering: [piece, log score, piece, log score, …], the best first. */
export type Lattice = number[][];
const NEAR = 8, MOST = 10;
export function latticeOf(scores: Float32Array, size: number): Lattice {
  const out: Lattice = [];
  for (let at = 0; at + size <= scores.length; at += size) {
    const near: [number, number][] = [];
    for (let k = 0; k < size; k++) if (scores[at + k] > -NEAR) near.push([k, scores[at + k]]);
    if (!near.length) { let b = 0; for (let k = 1; k < size; k++) if (scores[at + k] > scores[at + b]) b = k; near.push([b, scores[at + b]]); }
    out.push(near.sort((x, y) => y[1] - x[1]).slice(0, MOST).flatMap(([k, s]) => [k, Math.round(s * 100) / 100]));
  }
  return out;
}

/** The languages with a word list of their own. */
export const reread = (lang: string) => lang === 'hi' || lang === 'en';

/** Word sequences and how likely they are (natural logs). `#` is a number word, `@` a person. */
export interface WordModel { numbers: string[]; uni: Record<string, number>; bi: Record<string, number>; tri: Record<string, number> }
/** Spelling differences that say nothing: हज़ार and हजार, पाँच and पांच. */
export const plain = (w: string) => w.normalize('NFD').replace(/[़‌‍]/g, '').replace(/ँ/g, 'ं').normalize('NFC').toLowerCase();

const BACK = -0.9;
export const TUNE = { word: 0.35, bonus: 0.8, unknown: -8, person: -1.5, common: -4.5, number: -2.2, more: -0.8, beam: 24 };

export interface Reading { text: string; /** of the sound alone */ sound: number; /** with the words counted */ score: number; /** when each word begins, from 0 to 1 */ at: number[] }
interface Beam { text: string; done: number; lm: number; a: string; b: string; last: number; blank: number; piece: number; at: number[] }
const add = (a: number, b: number) => (a === -Infinity ? b : b === -Infinity ? a : a > b ? a + Math.log1p(Math.exp(b - a)) : b + Math.log1p(Math.exp(a - b)));

/**
 * `person` says how surely a word is the name of someone here: 2 one of the shop's people, 1 a common name, 0 neither.
 */
export function readings(lattice: Lattice, vocab: Vocab, model: WordModel, person: (w: string) => 0 | 1 | 2, most = 4): Reading[] {
  const T = TUNE, numbers = new Set(model.numbers), known = new Map<string, 0 | 1 | 2>();
  const who = (w: string) => { let k = known.get(w); if (k === undefined) known.set(w, (k = w.length > 1 ? person(w) : 0)); return k; };
  const after = (a: string, b: string, w: string): number => model.tri[`${a} ${b} ${w}`] ?? (model.bi[`${b} ${w}`] !== undefined ? BACK + model.bi[`${b} ${w}`] : model.uni[w] !== undefined ? 2 * BACK + model.uni[w] : T.unknown);
  const memo = new Map<string, [number, string]>();
  /** The score of a finished word, and what it counts as. */
  const word = (a: string, b: string, raw: string): [number, string] => {
    const key = `${a} ${b} ${raw}`, seen = memo.get(key);
    if (seen) return seen;
    const w = plain(raw);
    let best: [number, string] = [Math.max(T.unknown, after(a, b, w)), model.uni[w] !== undefined ? w : '?'];
    if (numbers.has(w)) { const n = b === '#' ? T.more : after(a, b, '#') + T.number; if (n > best[0]) best = [n, '#']; }
    const p = who(raw);
    if (p) { const n = b === '@' ? T.more + (p === 2 ? 0 : -2) : after(a, b, '@') + (p === 2 ? T.person : T.common); if (n > best[0]) best = [n, '@']; }
    memo.set(key, best);
    return best;
  };
  const total = (x: Beam) => add(x.last, x.blank) + x.lm;
  let beams = new Map<string, Beam>([['', { text: '', done: 0, lm: 0, a: '<s>', b: '<s>', last: -Infinity, blank: 0, piece: -1, at: [] }]]);
  for (let t = 0; t < lattice.length; t++) {
    const near = lattice[t];
    const next = new Map<string, Beam>();
    const get = (from: Beam, text: string, piece: number, make: () => Partial<Beam>) => {
      let x = next.get(text);
      if (!x) next.set(text, (x = { ...from, text, piece, last: -Infinity, blank: -Infinity, ...make() }));
      return x;
    };
    const same = () => ({});
    for (const x of beams.values()) {
      const all = add(x.last, x.blank);
      for (let i = 0; i < near.length; i += 2) {
        const k = near[i], s = near[i + 1];
        if (k === vocab.blank) { const y = get(x, x.text, x.piece, same); y.blank = add(y.blank, all + s); continue; }
        const piece = vocab.pieces[k];
        if (!piece || piece === '<unk>') continue;
        if (k === x.piece) { const y = get(x, x.text, x.piece, same); y.last = add(y.last, x.last + s); }
        const from = k === x.piece ? x.blank : all;
        if (from === -Infinity) continue;
        const y = get(x, x.text + piece, k, () => {
          const w = x.text.slice(x.done);
          if (!x.text) return { at: [t / lattice.length] };
          if (piece[0] !== '▁') return {};
          const raw = w.replace(/▁/g, '');
          if (!raw) return { done: x.text.length, at: [...x.at.slice(0, -1), t / lattice.length] };
          const [n, as] = word(x.a, x.b, raw);
          return { done: x.text.length, at: [...x.at, t / lattice.length], lm: x.lm + T.word * n + T.bonus, a: x.b === as && (as === '#' || as === '@') ? x.a : x.b, b: as };
        });
        y.last = add(y.last, from + s);
      }
    }
    beams = new Map([...next.values()].sort((x, y) => total(y) - total(x)).slice(0, T.beam).map((x) => [x.text, x]));
  }
  const out = new Map<string, Reading>();
  for (const x of beams.values()) {
    const raw = x.text.slice(x.done).replace(/▁/g, '');
    let { lm, a, b } = x;
    if (raw) { const [n, as] = word(a, b, raw); lm += T.word * n + T.bonus; if (!(b === as && (as === '#' || as === '@'))) a = b; b = as; }
    lm += T.word * Math.max(after(a, b, '</s>'), -6);
    const text = x.text.replace(/▁/g, ' ').replace(/\s+/g, ' ').trim(), sound = add(x.last, x.blank);
    const had = out.get(text);
    if (!had || had.score < sound + lm) out.set(text, { text, sound, score: sound + lm, at: x.at });
  }
  return [...out.values()].sort((x, y) => y.score - x.score).slice(0, most);
}

/**
 * An English sentence with an Indian name: the English model writes the words well and the name badly ("webia handed
 * me 500"), the Hindi model the other way round. They heard the same sound, so the name is taken from the one and
 * put in the same place in the other. Nothing to do if the sentence already names someone here.
 */
export function withName(english: Reading, hindi: readonly Reading[], person: (w: string) => 0 | 1 | 2, numbers: ReadonlySet<string>): Reading | undefined {
  const en = english.text.split(' ');
  if (en.length !== english.at.length || en.some((w) => person(w) === 2)) return undefined;
  // a new customer is nobody the shop knows yet: then any common name will do
  const fresh = /\b(?:new|customers?|client|account for)\b/.test(english.text);
  for (const h of hindi) {
    const hi = h.text.split(' ');
    if (hi.length !== h.at.length) continue;
    const named = (w: string) => person(w) === 2 || (fresh && person(w) === 1);
    const i = hi.findIndex(named);
    if (i < 0) continue;
    let j = i; while (j + 1 < hi.length && named(hi[j + 1])) j++;
    const from = h.at[i], to = h.at[j + 1] ?? 1;
    const under = en.map((w, k) => { const a = english.at[k], b = english.at[k + 1] ?? Math.min(1, a + 0.15); return !numbers.has(w) && Math.min(b, to) - Math.max(a, from) > 0.5 * (b - a); });
    const a = under.indexOf(true), b = under.lastIndexOf(true), name = hi.slice(i, j + 1);
    const start = a < 0 ? Math.max(0, english.at.findIndex((t) => t >= from - 0.02)) : a, end = a < 0 ? start : b + 1;
    const at = [...english.at.slice(0, start), ...h.at.slice(i, j + 1), ...english.at.slice(end)];
    return { ...english, text: [...en.slice(0, start), ...name, ...en.slice(end)].join(' '), at };
  }
  return undefined;
}
