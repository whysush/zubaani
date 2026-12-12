// Hinglish for the screen: a Hindi transcript (Devanagari, as the speech models write it)
// shown in Roman letters, the way shopkeepers type it. English words written in Hindi letters
// become English again, and the shop's own names keep the shop's spelling.
// Understanding never uses this: the engine reads the original transcript.
import { normalizeName } from './match';
import { nativeWord } from './nativeWords';
import { dropSilentA, hasDevanagari, levenshtein, toRoman } from './text';

type Named = { name: string; aliases?: string[] };

/** Natural Roman spelling: long vowels kept readable, the silent "a" dropped (किसको = kisko). */
const COMMON = new Map(Object.entries({ men: 'mein', me: 'mein', mem: 'mein', nahin: 'nahi', naheen: 'nahi', nahim: 'nahi', rupay: 'rupaye', rupe: 'rupaye', rupye: 'rupaye', rupae: 'rupaye', rupaa: 'rupaye', die: 'diye', lie: 'liye', kie: 'kiye', gae: 'gaye', gai: 'gayi', ai: 'aayi', ae: 'aaye', main: 'main',
  achchha: 'accha', achchhaa: 'accha', achha: 'accha', han: 'haan', haam: 'haan', hm: 'hmm', thik: 'theek', bakee: 'baaki', baki: 'baaki', bakaya: 'baaki', udhar: 'udhaar', likho: 'likho', vala: 'wala', vali: 'wali', vale: 'wale', vaala: 'wala', vaali: 'wali', vaale: 'wale', vo: 'woh', vah: 'woh', ve: 'woh', yah: 'yeh', ye: 'yeh',
  kal: 'kal', aaj: 'aaj', parson: 'parso', sham: 'shaam', subah: 'subah', baje: 'baje', taiyar: 'taiyaar', tayyar: 'taiyaar', mangvana: 'mangwana', lagvana: 'lagwana', bhejo: 'bhejo', sau: 'sau', hajar: 'hazaar', hajaar: 'hazaar', jama: 'jama', dedh: 'dedh', dhai: 'dhai', sadhe: 'saadhe',
  // as the offline model writes them
  nanbar: 'number', stetas: 'status', stetes: 'status', pedikyor: 'pedicure', tagaada: 'tagada', nambar: 'number', graahak: 'grahak', taaim: 'time', phiks: 'fix', fiks: 'fix', shipht: 'shift', shift: 'shift', edres: 'address', aidres: 'address', aai: 'aayi', aae: 'aaye', bhaai: 'bhai', saamaan: 'saaman', vaapas: 'wapas', dikhaao: 'dikhao', bataao: 'batao', lautaae: 'lautaye', chukaae: 'chukaye', sev: 'save', chaahie: 'chahiye', naagad: 'nagad', naagat: 'nagad', nagat: 'nagad',
  roopye: 'rupaye', roopae: 'rupaye', roopay: 'rupaye', roopaye: 'rupaye', dhaai: 'dhai', deedi: 'didi', deejie: 'dijiye', deejiye: 'dijiye', dijie: 'dijiye', kaail: 'call', kail: 'call', kaise: 'kaise', paay: 'pay', kleeiyar: 'clear', kliyar: 'clear', phrom: 'from', phor: 'for', klaas: 'class', plaan: 'plan', lanch: 'lunch', thaali: 'thali', paarsal: 'parcel', trening: 'training', choklet: 'chocolate', mesej: 'message', maisej: 'message', mesaij: 'message', dilaana: 'dilana', rakhana: 'rakhna', bulaaya: 'bulaya', ped: 'paid', maark: 'mark', baink: 'bank', kapre: 'kapde', mahinaa: 'mahina', maheene: 'mahine', poora: 'poora', poorn: 'poora', pooa: 'poora', poov: 'poora', sinh: 'singh' }));
/** Hindi words that are never a customer's name, however they sound. */
const NEVER_NAME = new Set(['mein', 'nahi', 'hai', 'hain', 'haan', 'naam', 'kaam', 'kal', 'aaj', 'sau', 'ne', 'ko', 'ka', 'ke', 'ki', 'se', 'diye', 'diya', 'liye', 'liya', 'mile', 'mila', 'aaya', 'aaye', 'gaye', 'gaya', 'wala', 'wali', 'wale', 'accha', 'baaki', 'udhaar', 'likho', 'likh', 'jama', 'kitna', 'kitne', 'kaun', 'kya', 'kab', 'shaam', 'subah', 'baje', 'karna', 'jaana', 'dena', 'lena', 'saman', 'saaman', 'paise', 'rupaye', 'hisaab', 'khaate', 'khata', 'kar', 'karo', 'kal', 'kaha', 'sab', 'aur', 'par']);
function romanWord(w: string): string {
  const r = dropSilentA(toRoman(w).toLowerCase())
    .replace(/rh/g, 'dh')                                          // ढ़: "saadhe", "dedh", "padhai", as people type it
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
  // the same sound is not enough: the spelling must be close too (मीना = Meena, but "mein" is not)
  const nameFor = (roman: string) => {
    if (roman.length < 3 || NEVER_NAME.has(roman) || sound(roman).length < 2) return undefined;
    const part = known.get(sound(roman));
    if (!part) return undefined;
    const a = normalizeName(roman), b = normalizeName(part);
    return a[0] === b[0] && levenshtein(a, b) <= Math.max(1, Math.floor(b.length / 3)) ? part : undefined;
  };
  return text.split(/(\s+)/).map((w) => {
    if (!hasDevanagari(w) || /^\s+$/.test(w)) return w;
    const [, lead, core, tail] = w.match(/^([^ऀ-ॿ]*)([ऀ-ॿ]+)(.*)$/) ?? [, '', w, ''];
    const english = nativeWord(core);
    if (english && !/^\d/.test(english)) return lead + english + tail;
    const roman = core === 'आ' ? 'aa' : romanWord(core);
    // only words long enough to be names: "के" must stay "ke"
    const name = nameFor(roman);
    return lead + (name ?? roman) + tail;
  }).join('').replace(/[।]/g, '.');
}

/** Whether Hindi transcripts are shown in Roman letters (the default) or Devanagari. */
export const romanHindi = (s: { lang: string; script?: 'roman' | 'devanagari' }) => s.lang === 'hi' && s.script !== 'devanagari';
