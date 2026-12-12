// Text utilities: Devanagari → Roman transliteration, tokenising, light
// spelling normalisation, language detection.
//
// Wispr Flow usually types Roman Hinglish ("Sharma ji ne dedh sau diye"),
// the browser fallback often returns Devanagari ("शर्मा जी ने डेढ़ सौ दिए").
// Everything downstream works on one normalised Roman form.

import { nativeWord } from './nativeWords';

const VOWELS: Record<string, string> = {
  'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo', 'ऋ': 'ri',
  'ऍ': 'e', 'ऎ': 'e', 'ए': 'e', 'ऐ': 'ai', 'ऑ': 'o', 'ऒ': 'o', 'ओ': 'o', 'औ': 'au', 'ॲ': 'a',
};
const MATRAS: Record<string, string> = {
  'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'ृ': 'ri',
  'ॅ': 'e', 'ॆ': 'e', 'े': 'e', 'ै': 'ai', 'ॉ': 'o', 'ॊ': 'o', 'ो': 'o', 'ौ': 'au', '\u0957': 'au',
};
const CONSONANTS: Record<string, string> = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n',
  'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
  'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n', '\u0929': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm',
  'य': 'y', '\u095f': 'y', 'र': 'r', '\u0931': 'r', 'ल': 'l', 'ळ': 'l', '\u0934': 'zh',
  'व': 'v', 'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h',
};
const NUKTA: Record<string, string> = {
  'क': 'q', 'ख': 'kh', 'ग': 'g', 'ज': 'z', 'ड': 'r', 'ढ': 'rh', 'फ': 'f', 'य': 'y', 'स': 'sh',
};
const VIRAMA = '्';
const NUKTA_SIGN = '़';

// Letters that do not sit at the same offset as their Devanagari counterpart.
const ODD: Record<string, string> = {
  'ৎ': 'त्', 'ৰ': 'र', 'ৱ': 'व',                                  // Bengali / Assamese
  'ੰ': 'ं', 'ੱ': '', 'ੲ': 'इ', 'ੳ': 'उ',                             // Gurmukhi tippi, addak
  'ୱ': 'व', 'ୟ': 'य', 'ஃ': '',                                     // Odia, Tamil
  'ൺ': 'ण्', 'ൻ': 'न्', 'ർ': 'र्', 'ൽ': 'ल्', 'ൾ': 'ळ्', 'ൿ': 'क्',      // Malayalam chillu
};

// Urdu does not write short vowels; match.ts compares consonant skeletons instead.
const URDU: Record<string, string> = {
  'ا': 'a', 'آ': 'aa', 'أ': 'a', 'ب': 'b', 'پ': 'p', 'ت': 't', 'ٹ': 't', 'ث': 's', 'ج': 'j', 'چ': 'ch', 'ح': 'h', 'خ': 'kh',
  'د': 'd', 'ڈ': 'd', 'ذ': 'z', 'ر': 'r', 'ڑ': 'r', 'ز': 'z', 'ژ': 'zh', 'س': 's', 'ش': 'sh', 'ص': 's', 'ض': 'z',
  'ط': 't', 'ظ': 'z', 'ع': 'a', 'غ': 'gh', 'ف': 'f', 'ق': 'q', 'ک': 'k', 'ك': 'k', 'گ': 'g', 'ل': 'l', 'م': 'm',
  'ن': 'n', 'ں': 'n', 'و': 'o', 'ؤ': 'o', 'ہ': 'h', 'ۃ': 'h', 'ه': 'h', 'ھ': 'h', 'ی': 'i', 'ي': 'i', 'ئ': 'y', 'ے': 'e',
};

const isDevanagari = (ch: string | undefined) =>
  !!ch && ch >= 'ऀ' && ch <= 'ॿ' && ch !== '।' && ch !== '॥';

export const hasDevanagari = (s: string) => /[ऀ-ॣ]/.test(s);
export const hasUrdu = (s: string) => /[\u0600-\u06ff]/.test(s);
export const hasIndic = (s: string) => /[ऀ-ॣ\u0980-\u0d7f\u0600-\u06ff]/.test(s);

/** Digits of every Indian script and Urdu → 0-9. */
export function asciiDigits(s: string): string {
  return s.replace(/[\u0660-\u0669\u06f0-\u06f9]|[\u0966-\u096f\u09e6-\u09ef\u0a66-\u0a6f\u0ae6-\u0aef\u0b66-\u0b6f\u0be6-\u0bef\u0c66-\u0c6f\u0ce6-\u0cef\u0d66-\u0d6f]/g,
    (c) => String(c.charCodeAt(0) < 0x700 ? c.charCodeAt(0) & 0xf : (c.charCodeAt(0) & 0x7f) - 0x66));
}

/**
 * Any Indian script → Roman. The Unicode blocks from Bengali to Malayalam are laid
 * out in parallel with Devanagari, so each letter is first moved to its Devanagari
 * counterpart. Northern scripts drop the final "a" (रमेश = ramesh); southern ones
 * say it, and mark its absence (రమ = rama, రమేష్ = ramesh).
 */
export function toRoman(input: string): string {
  const src = asciiDigits(input).normalize('NFC').replace(/[\u200b-\u200d\ufeff]/g, '');
  let out = '';
  for (const run of src.match(/[\u0600-\u06ff]+|[\u0b80-\u0bff\u0c00-\u0d7f]+|[^\u0600-\u06ff\u0b80-\u0bff\u0c00-\u0d7f]+/g) ?? []) {
    const c = run.charCodeAt(0);
    if (c >= 0x600 && c <= 0x6ff) out += [...run].map((ch) => URDU[ch] ?? (ch === '۔' || ch === '؟' ? '.' : ch === '،' ? ',' : '')).join('');
    else out += brahmicToRoman(run, c >= 0xb80 && c <= 0xd7f);
  }
  return out;
}

function brahmicToRoman(run: string, keepFinalA: boolean): string {
  let s = '';
  for (const ch of run) {
    const c = ch.charCodeAt(0);
    if (ch in ODD) s += ODD[ch];
    else if (c >= 0x980 && c <= 0xd7f) s += String.fromCharCode(0x900 + (c & 0x7f));
    else s += ch;
  }
  s = s.normalize('NFC');
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (CONSONANTS[ch]) {
      let r = CONSONANTS[ch];
      if (s[i + 1] === NUKTA_SIGN) { r = NUKTA[ch] ?? r; i++; }
      const next = s[i + 1];
      if (next && MATRAS[next]) { out += r + MATRAS[next]; i++; }
      else if (next === VIRAMA) { out += r; i++; }
      else out += r + (keepFinalA || isDevanagari(next) ? 'a' : '');
    } else if (VOWELS[ch]) out += VOWELS[ch];
    else if (ch === 'ं' || ch === 'ँ') out += 'n';
    else if (ch === 'ः') out += 'h';
    else if (ch === '।' || ch === '॥') out += '.';
    else if (MATRAS[ch]) out += MATRAS[ch];
    else if (!isDevanagari(ch)) out += ch;
  }
  return out;
}

export const devToRoman = toRoman;

/**
 * Light spelling normalisation for keyword matching: long vowels shortened,
 * doubled consonants collapsed, a trailing "h" after a vowel dropped.
 * khaate/khate, diye/diyee, barah/bara all collapse together.
 * Aspiration is KEPT, so saat (7) and saath (60) stay different.
 */
export function norm(token: string): string {
  return token
    .toLowerCase()
    .replace(/aa+/g, 'a')
    .replace(/ee+|ii+/g, 'i')
    .replace(/oo+|uu+/g, 'u')
    .replace(/([bcdfgjklmnpqrstvwxyz])\1+/g, '$1')
    .replace(/([aeiou])h$/, '$1');
}

export interface Token {
  raw: string;    // lower-cased Roman form
  n: string;      // norm(raw)
  i: number;      // index
  src: string;    // the word exactly as it was written or dictated
  word?: boolean; // a number that was spoken as words ("ఐదు"), not digits
  orig?: string;  // the full written word, when src has had a case ending removed
}

export const token = (raw: string, src: string, i: number, word?: boolean): Token => ({ raw, n: norm(raw), i, src, word });

/** Split into written words, with amounts, currency marks and units separated. */
export function splitWords(text: string): string[] {
  const s = asciiDigits(text).normalize('NFC')
    .replace(/(\d),(?=\d)/g, '$1')           // 1,25,000 → 125000
    .replace(/(?<![\p{L}\p{N}])([A-Za-z]{1,2})-(?=\d{1,4}(?![\p{L}\p{N}]))/gu, '$1')  // flat A-504 → A504
    .replace(/₹\s*/g, ' ₹ ')
    .replace(/\brs\.?\s*(?=\d)/gi, ' rs ')
    .replace(/(\d)(rs|rupees?|rupaye|baje|kg|ltr)\b/gi, '$1 $2')
    .replace(/(\d)\s*(am|pm)\b/gi, '$1 $2')
    .replace(/(\d)(?=[\u0600-\u065f\u066e-\u06ef\u0900-\u0d7f])/g, '$1 ')  // 50రూపాయలు → 50 రూపాయలు
    .replace(/[।॥۔؟،]/g, ' ');
  return (s.match(/[\p{L}\p{M}\p{N}\u200c\u200d₹:.]+/gu) ?? [])
    .map((p) => p.replace(/^[.:]+|[.:]+$/g, '')).filter(Boolean);
}

/** Everyday Hindi words whose letter-by-letter spelling is not the usual Roman one. */
const DEV_WORDS = new Map(Object.entries({ men: 'mein', me: 'mein', rupay: 'rupaye', rupey: 'rupaye', rupye: 'rupaye', aid: 'add', ed: 'add', aidd: 'add', edd: 'add' }));
// Hindi does not say the "a" between two syllables: किसको is "kisko", not "kisako"
const CONS = '(?:chh|kh|gh|ch|jh|th|dh|ph|bh|sh|rh|[b-df-hj-np-tv-z])';
const SILENT_A = new RegExp(`(?<=[aeiou]${CONS})a(?=${CONS}[aeiou])`, 'g');
export const dropSilentA = (w: string) => w.replace(SILENT_A, '');
const devWord = (w: string) => DEV_WORDS.get(w) ?? w.replace(/^jor(?=$|o|n|i|d|e|k|a)/, 'jod'); // जोड़ो, जोड़ दो, जोड़ना

export function tokenize(text: string): Token[] {
  const out: Token[] = [];
  for (const src of splitWords(text)) {
    const indic = hasIndic(src);
    for (const part0 of ((indic && nativeWord(src)) || (indic ? toRoman(src) : src)).toLowerCase().split(/[^a-z0-9₹:.]+/)) {
      if (!part0) continue;
      // "rupees" as English speech recognition often hears it: never an item
      const raw = !indic && /^r[eu]p+(?:e|i|ea|ie|ey)+(?:t(?:e|a)?)?[sz]$/.test(part0) ? 'rupees' : indic ? devWord(/[\u0900-\u097f]/.test(src) && !nativeWord(src) ? dropSilentA(part0) : part0) : part0;
      // chat spelling: "kardiye" = "kar diye", "lautadiya" = "lauta diya"; "wapis", "vapas" = "wapas"
      const joined = raw.match(/^(kar|de|lautaa?|chukaa?|wapas|wapis|bhar|utaa?r|niptaa?)(diye|diya|diyaa|die|dia|di)$/);
      for (const part of joined ? joined.slice(1) : [raw]) {
        out.push(token(/^[wv]aa?p[aie]s$/.test(part) ? 'wapas' : part, out.length && joined && part === joined[2] ? '' : src, out.length));
      }
    }
  }
  return joinSpoken(out);
}

const MULT_AFTER = new Set(['sau', 'so', 'sao', 'hazar', 'hajar', 'hazaar', 'hajaar']);
const UNIT_AFTER = new Set(['kilo', 'kg', 'litre', 'liter', 'ltr', 'kilogram']);
/** Spoken spellings that need the next word: "der sau" is 150 (not "late"), "pav kilo" is a quarter kilo. */
function joinSpoken(out: Token[]): Token[] {
  return out.map((t, i) => {
    const next = out[i + 1]?.n ?? '';
    if ((t.n === 'der' || t.n === 'deer') && MULT_AFTER.has(next)) return { ...t, raw: 'dedh', n: norm('dedh') };
    if ((t.n === 'pav' || t.n === 'pao' || t.n === 'pav') && UNIT_AFTER.has(next)) return { ...t, raw: '0.25', n: '0.25' };
    return t;
  });
}

export function normSet(words: string[]): Set<string> {
  return new Set(words.flatMap((w) => w.split(' ')).map(norm));
}

export const titleCase = (s: string) =>
  s.replace(/\b([a-z])/g, (m) => m.toUpperCase());

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

export function similarity(a: string, b: string): number {
  const m = Math.max(a.length, b.length);
  return m === 0 ? 1 : 1 - levenshtein(a, b) / m;
}

// Vowel signs of the Indian scripts, and the letters that are vowels already. A speech model sometimes writes two
// signs on one letter ("লেিখে", "दिएे"); no such spelling exists, and the first is nearly always the right one.
const SIGN = '[\\u093e-\\u094c\\u09be-\\u09cc\\u0a3e-\\u0a4c\\u0abe-\\u0acc\\u0b3e-\\u0b4c\\u0bbe-\\u0bcc\\u0c3e-\\u0c4c\\u0cbe-\\u0ccc\\u0d3e-\\u0d4c]';
const TWO_SIGNS = new RegExp(`(${SIGN})${SIGN}+`, 'g');
const VOWEL_SIGN = new RegExp(`([अ-औঅ-ঔਅ-ਔઅ-ઔଅ-ଔஅ-ஔఅ-ఔಅ-ಔഅ-ഔ])(?:${SIGN}|[\\u094d\\u09cd\\u0acd\\u0bcd\\u0c4d\\u0ccd\\u0d4d])+`, 'g');
const LOST_SIGN = new RegExp(`(^|\\s)${SIGN}+`, 'g');
export const oneSign = (s: string) => s.normalize('NFC').replace(TWO_SIGNS, '$1').replace(VOWEL_SIGN, '$1').replace(LOST_SIGN, '$1');
