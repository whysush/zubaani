// Loads the word lists for guesses.ts when they are first needed. They are part of the app: nothing is downloaded.
import type { Guess } from '../core/sense';
import type { WordModel } from './beam';
import { Heard, parseVocab } from './features';
import { guessesFrom, Words } from './guesses';

const VOCABS = import.meta.glob(['./vocab/hi.txt', './vocab/en.txt'], { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>;
const MODELS = import.meta.glob('./lm/*.json', { import: 'default' }) as Record<string, () => Promise<WordModel>>;
const loaded = new Map<string, Promise<Words>>();
export function wordsOf(lang: string): Promise<Words> {
  let w = loaded.get(lang);
  if (!w) {
    w = Promise.all([VOCABS[`./vocab/${lang}.txt`](), MODELS[`./lm/${lang}.json`]()]).then(([v, model]) => ({ vocab: parseVocab(v), model }));
    w.catch(() => loaded.delete(lang));
    loaded.set(lang, w);
  }
  return w;
}

/** The same for the app: loads the word lists first, and falls back on what was written if they cannot be had. */
export async function readAgain(heard: readonly Heard[], people: readonly { name: string; aliases?: string[] }[]): Promise<Guess[]> {
  const langs = [...new Set(heard.filter((h) => h.lattice).map((h) => h.lang!))];
  try {
    const words = Object.fromEntries(await Promise.all(langs.map(async (l) => [l, await wordsOf(l)] as const)));
    return guessesFrom(heard, words, people);
  } catch { return heard.map(({ text, sure }) => ({ text, sure })); }
}
