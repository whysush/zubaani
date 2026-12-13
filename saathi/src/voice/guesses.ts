// What the app's own models may have heard, read with the shop's names and the words people use here.
// The benchmark (scripts/voicebench) runs this same code.
import type { Guess } from '../core/sense';
import { toRoman } from '../core/text';
import { Reading, readings, withName, WordModel } from './beam';
import type { Heard, Vocab } from './features';
import { personIn } from './people';

export interface Words { vocab: Vocab; model: WordModel }
const PER_MODEL = 6, AS_WRITTEN = 0.05, NAMED = 0.1;

export function guessesFrom(heard: readonly Heard[], words: Readonly<Record<string, Words>>, people: readonly { name: string; aliases?: string[] }[]): Guess[] {
  const out: Guess[] = [], person = personIn(people), by: Record<string, { read: Reading[]; sure: (r: Reading) => number }> = {};
  for (const { text, sure, lang, lattice } of heard) {
    const w = lang ? words[lang] : undefined, read = w && lattice ? readings(lattice, w.vocab, w.model, person, PER_MODEL) : [];
    if (!read.length) { if (text) out.push({ text, sure }); continue; }
    // what was written letter by letter stays in the running, a little behind
    if (text && !read.some((r) => r.text === text)) out.push({ text, sure: sure - AS_WRITTEN });
    const letters = Math.max(4, text.replace(/ /g, '').length / 2), how = (r: Reading) => sure + (r.score - read[0].score) / letters;
    by[lang!] = { read, sure: how };
    for (const r of read) if (r.text) out.push({ text: r.text, sure: how(r) });
  }
  if (by.en && by.hi) {
    const numbers = new Set(words.en.model.numbers);
    for (const r of by.en.read.slice(0, 2)) {
      const y = withName(r, by.hi.read, person, numbers);
      if (y) out.push({ text: y.text.replace(/[^ -~]+/g, toRoman), sure: by.en.sure(r) + NAMED });
    }
  }
  return out;
}
