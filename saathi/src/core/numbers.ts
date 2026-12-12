// Mixed Hindi / English / digit number parsing, and amounts → Hindi words.
//   dedh sau = 150, saade teen sau = 350, paune do hazaar = 1750,
//   fifty = 50, "ek sau pachas" = 150, "1,250" = 1250, "2k" = 2000
import { HINDI_ROMAN } from './nativeWords';
import { norm, Token } from './text';

const ENGLISH: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fourty: 40,
  fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

const MULTIPLIERS: Record<string, number> = {
  sau: 100, sao: 100, hundred: 100,
  hazaar: 1000, hazar: 1000, hajar: 1000, hajaar: 1000, thousand: 1000,
  lakh: 100000, lac: 100000, lakhs: 100000, laakh: 100000,
  crore: 10000000, crores: 10000000, karod: 10000000, karor: 10000000, caror: 10000000,
};
/** Modifiers applied to the next base: saade 3 = 3.5, paune 2 = 1.75, sava 1 = 1.25 */
const MODIFIERS: Record<string, number> = {
  saade: 0.5, sade: 0.5, saadhe: 0.5, sadhe: 0.5, saarhe: 0.5, sarhe: 0.5,
  paune: -0.25, pone: -0.25, paone: -0.25,
  sava: 0.25, sawa: 0.25, savaa: 0.25,
};
/** Standalone fractions. */
const FRACTIONS: Record<string, number> = {
  dedh: 1.5, derh: 1.5, dedth: 1.5, dhai: 2.5, dhaai: 2.5, adhai: 2.5, dhaee: 2.5,
  aadha: 0.5, adha: 0.5, aadhaa: 0.5,
};

/** Pairs that speech-to-text mixes up: we always read these back with digits. */
const CONFUSABLE_WORDS = new Set(
  ['saat', 'sat', 'saath', 'sath', 'thirteen', 'thirty', 'fourteen', 'forty', 'fifteen', 'fifty',
   'sixteen', 'sixty', 'seventeen', 'seventy', 'eighteen', 'eighty', 'nineteen', 'ninety'].map(norm),
);

const WORD_VALUE = new Map<string, number>();
HINDI_ROMAN.forEach((variants, value) => {
  for (const v of variants.split('|')) WORD_VALUE.set(norm(v), value);
});
WORD_VALUE.set(norm('sau'), 100);
for (const [w, v] of Object.entries(ENGLISH)) WORD_VALUE.set(norm(w), v);

const norms = <T>(o: Record<string, T>) => new Map(Object.entries(o).map(([k, v]) => [norm(k), v]));
const MULT = norms(MULTIPLIERS);
const MOD = norms(MODIFIERS);
const FRAC = norms(FRACTIONS);

type NumTok =
  | { kind: 'base'; v: number; english?: boolean }
  | { kind: 'mult'; v: number }
  | { kind: 'mod'; v: number }
  | { kind: 'frac'; v: number };

export function classifyNumberToken(n: string): NumTok | null {
  const digits = n.match(/^(\d+(?:\.\d+)?)(k)?$/);
  if (digits) return { kind: 'base', v: parseFloat(digits[1]) * (digits[2] ? 1000 : 1) };
  if (MULT.has(n)) return { kind: 'mult', v: MULT.get(n)! };
  if (MOD.has(n)) return { kind: 'mod', v: MOD.get(n)! };
  if (FRAC.has(n)) return { kind: 'frac', v: FRAC.get(n)! };
  if (WORD_VALUE.has(n)) {
    const v = WORD_VALUE.get(n)!;
    return { kind: 'base', v, english: Object.values(ENGLISH).includes(v) && n in ENGLISH_NORM };
  }
  return null;
}
const ENGLISH_NORM: Record<string, true> = Object.fromEntries(Object.keys(ENGLISH).map((k) => [norm(k), true]));

export interface NumberSpan {
  value: number;
  start: number; // token index, inclusive
  end: number;   // exclusive
  confusable: boolean;
  hasWords: boolean;      // contained number words (not only digits)
  hasMultiplier: boolean;
  text: string;
}

/** Parse the longest number phrase starting at tokens[start]. */
export function parseNumberAt(tokens: Token[], start: number): NumberSpan | null {
  let total = 0, cur = 0, mod = 0;
  let i = start, lastEnd = start, lastKind: string | null = null;
  let lastTens = false; // the word just read was twenty, thirty … ninety
  let confusable = false, hasWords = false, hasMultiplier = false, any = false;
  while (i < tokens.length) {
    // a surname such as "Das", marked by phrases.ts, is not ten
    const t = /^[a-z]+\u200d$/i.test(tokens[i].src) ? null : classifyNumberToken(tokens[i].n);
    if (!t) break;
    if (t.kind === 'mod') {
      if (mod !== 0) break;
      mod = t.v; lastKind = 'mod'; i++; continue;
    }
    if (t.kind === 'base' || t.kind === 'frac') {
      if (any && lastKind !== 'mult') {
        // English compounds: "twenty five", "one hundred twenty five" (never "₹120, 5")
        const tens = cur % 100;
        const canCompound = t.kind === 'base' && t.v > 0 && t.v < 10 && tens >= 20 && tens % 10 === 0 && lastTens && (cur < 100 || !!t.english); // Hindi has a word for each: "ek sau bees do kilo" is 120 and 2
        if (!canCompound) break;
      }
      cur += t.v + mod;
      mod = 0;
    } else {
      // multiplier
      if (cur === 0) cur = 1 + mod;
      mod = 0;
      if (t.v === 100) cur *= 100;
      else { total += cur * t.v; cur = 0; }
      hasMultiplier = true;
    }
    if (tokens[i].word || !/^\d/.test(tokens[i].n)) hasWords = true;
    if (CONFUSABLE_WORDS.has(tokens[i].n)) confusable = true;
    lastTens = t.kind === 'base' && t.v >= 20 && t.v < 100 && t.v % 10 === 0;
    any = true; lastKind = t.kind; i++; lastEnd = i;
  }
  if (!any) return null;
  const value = Math.round((total + cur) * 100) / 100;
  return {
    value, start, end: lastEnd, confusable, hasWords, hasMultiplier,
    text: tokens.slice(start, lastEnd).map((t) => t.src).filter(Boolean).join(' '),
  };
}

/** Find all number phrases, skipping token indices in `skip`. */
export function findNumbers(tokens: Token[], skip: Set<number> = new Set()): NumberSpan[] {
  const out: NumberSpan[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (skip.has(i)) continue;
    const span = parseNumberAt(tokens, i);
    if (span) {
      // trim if the span runs into skipped tokens
      let end = span.end;
      for (let j = span.start; j < span.end; j++) if (skip.has(j)) { end = j; break; }
      const fixed = end === span.end ? span : parseNumberAt(tokens.slice(0, end), i);
      if (fixed) { out.push(fixed); i = fixed.end - 1; }
    }
  }
  return out;
}

/** Convenience: parse a whole phrase like "paune do hazaar" → 1750. */
export function parseAmountText(text: string, tokenizer: (s: string) => Token[]): number | null {
  const toks = tokenizer(text);
  const spans = findNumbers(toks);
  return spans.length ? spans[0].value : null;
}

// ---------- Output: amount → Hindi words (Devanagari, for text-to-speech) ----------

const HINDI_DEV = (
  'शून्य एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस ' +
  'इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस ' +
  'इकतालीस बयालीस तैंतालीस चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ ' +
  'इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी अस्सी ' +
  'इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे'
).split(' ');

export function toHindiWords(n: number): string {
  n = Math.round(Math.abs(n));
  if (n < 100) return HINDI_DEV[n];
  const parts: string[] = [];
  const crore = Math.floor(n / 10000000); n %= 10000000;
  const lakh = Math.floor(n / 100000); n %= 100000;
  const thousand = Math.floor(n / 1000); n %= 1000;
  const hundred = Math.floor(n / 100); n %= 100;
  if (crore) parts.push(toHindiWords(crore), 'करोड़');
  if (lakh) parts.push(HINDI_DEV[lakh], 'लाख');
  if (thousand) parts.push(HINDI_DEV[thousand], 'हज़ार');
  if (hundred) parts.push(HINDI_DEV[hundred], 'सौ');
  if (n) parts.push(HINDI_DEV[n]);
  return parts.join(' ');
}

const DIGIT_DEV = 'शून्य एक दो तीन चार पाँच छह सात आठ नौ'.split(' ');
/** "60" → "छह-शून्य", used when reading back confusable numbers. */
export function digitsInHindi(n: number): string {
  return String(Math.round(n)).split('').map((d) => DIGIT_DEV[+d]).join('-');
}

/** Round to whole paise, so 0.1 + 0.2 never shows up in an account. */
export const paise = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** ₹1,250 or ₹10.75: what is shown is always exactly what is saved. */
export function formatINR(n: number): string {
  const v = paise(n);
  const s = Math.abs(v).toLocaleString('en-IN', Number.isInteger(v) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (v < 0 ? '−' : '') + '₹' + s;
}

/** Exposed for tests: every normalised variant must map to one value only. */
export function _variantCollisions(): string[] {
  const seen = new Map<string, number>();
  const bad: string[] = [];
  HINDI_ROMAN.forEach((variants, value) => {
    for (const v of variants.split('|')) {
      const k = norm(v);
      if (seen.has(k) && seen.get(k) !== value) bad.push(`${v}: ${seen.get(k)} vs ${value}`);
      seen.set(k, value);
    }
  });
  return bad;
}

const EN_ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const EN_TENS = '  twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
export function toEnglishWords(n: number): string {
  if (n < 20) return EN_ONES[n];
  if (n < 100) return EN_TENS[Math.floor(n / 10)] + (n % 10 ? ` ${EN_ONES[n % 10]}` : '');
  for (const [size, word] of [[1e7, 'crore'], [1e5, 'lakh'], [1000, 'thousand'], [100, 'hundred']] as const) {
    if (n >= size) return `${toEnglishWords(Math.floor(n / size))} ${word}${n % size ? ` ${toEnglishWords(n % size)}` : ''}`;
  }
  return String(n);
}
