// Hinglish for the screen: a Hindi transcript (Devanagari, as the speech models write it)
// shown in Roman letters, the way shopkeepers type it. English words written in Hindi letters
// become English again, and the shop's own names keep the shop's spelling.
// Understanding never uses this: the engine reads the original transcript.
import { normalizeName } from './match';
import { nativeWord } from './nativeWords';
import { dropSilentA, hasDevanagari, toRoman } from './text';

type Named = { name: string; aliases?: string[] };

/** Natural Roman spelling: long vowels kept readable, the silent "a" dropped (किसको = kisko). */
const COMMON = new Map(Object.entries({ men: 'mein', me: 'mein', mem: 'mein', nahin: 'nahi', naheen: 'nahi', rupay: 'rupaye', rupe: 'rupaye', rupye: 'rupaye', die: 'diye', lie: 'liye', kie: 'kiye', gae: 'gaye', main: 'main' }));
function romanWord(w: string): string {
  const r = dropSilentA(toRoman(w).toLowerCase())
    .replace(/ee$/, 'i').replace(/aa$/, 'a').replace(/oo$/, 'u')  // "paanee" → "paani", "denaa" → "dena", "shuroo" → "shuru"
    .replace(/^jor(?=$|[aeiou]|d)/, 'jod');                       // जोड़ → "jod", as it is usually typed
  return COMMON.get(r) ?? r;
}

/**
 * "रमेश वर्मा के खाते में दो सौ रुपये जोड़ दो" → "Ramesh Verma ke khaate mein do sau rupaye jod do".
 * Text without Devanagari is returned as it is.
 */
export function toHinglish(text: string, names: Named[] = []): string {
  if (!hasDevanagari(text)) return text;
  // the shop's names, by how they sound, in the spelling the shop uses
  const known = new Map<string, string>();
  // by sound: vowels vary most between scripts (वर्मा = varma = Verma)
  const sound = (x: string) => { const n = normalizeName(x); return n.charAt(0) + n.slice(1).replace(/[aeiou]+/g, ''); };
  for (const n of names) for (const full of [n.name, ...(n.aliases ?? [])]) for (const part of full.split(/\s+/)) {
    if (part.length > 2 && !/^\d/.test(part) && sound(part).length > 1) known.set(sound(part), part);
  }
  return text.split(/(\s+)/).map((w) => {
    if (!hasDevanagari(w) || /^\s+$/.test(w)) return w;
    const [, lead, core, tail] = w.match(/^([^ऀ-ॿ]*)([ऀ-ॿ]+)(.*)$/) ?? [, '', w, ''];
    const english = nativeWord(core);
    if (english && !/^\d/.test(english)) return lead + english + tail;
    const roman = romanWord(core);
    // only words long enough to be names: "के" must stay "ke"
    const name = roman.length > 2 && sound(roman).length > 1 ? known.get(sound(roman)) : undefined;
    return lead + (name ?? roman) + tail;
  }).join('').replace(/[।]/g, '.');
}

/** Whether Hindi transcripts are shown in Roman letters (the default) or Devanagari. */
export const romanHindi = (s: { lang: string; script?: 'roman' | 'devanagari' }) => s.lang === 'hi' && s.script !== 'devanagari';
