// Accent- and script-tolerant matching of customers, suppliers and products.
import { Customer, LearnedWord, Product, Supplier } from './types';
import { apart, sounds } from './indianEnglish';
import { hasUrdu, norm, similarity, tokenize, toRoman } from './text';

const HONORIFICS = new Set(['ji', 'jee', 'wale', 'wala', 'wali', 'waale', 'waala', 'vale', 'vala',
  'bhai', 'bhaiya', 'bhaiyya', 'didi', 'aunty', 'auntie', 'uncle', 'sahab', 'saab', 'madam', 'bhabhi',
  'garu', 'gaaru', 'avaru', 'anna', 'akka', 'babu', 'dada', 'ben', 'saheb', 'paji'].map(norm));

const words = (name: string) => {
  const all = tokenize(name).map((t) => t.raw);
  const kept = all.filter((w) => !HONORIFICS.has(norm(w)));
  return kept.length ? kept : all.filter((w) => norm(w) !== 'ji'); // a customer may simply be called "Babu"
};

/**
 * Phonetic key for names. Folds the usual regional accent differences:
 * sh→s, w→v, z→j, ph→f, aspiration dropped (kh→k, bh→b...), long vowels
 * shortened, "ji"/"wale" removed. "Rames Varma" ≈ "Ramesh Verma".
 */
export function normalizeName(name: string): string {
  return words(name).map(phonetic).join(' ').trim();
}

export const phonetic = (w: string) =>
  w.replace(/ph/g, 'f')
    .replace(/sh/g, 's')
    .replace(/w/g, 'v')
    .replace(/z/g, 'j')
    .replace(/([kgcjtdpb])h/g, '$1')
    .replace(/aa+/g, 'a').replace(/ee+|ii+/g, 'i').replace(/oo+|uu+/g, 'u')
    .replace(/([a-z])\1+/g, '$1')
    .replace(/y$/, 'i');

// Some scripts cannot write every sound, so both sides are reduced to what they can:
//   ta  Tamil has one letter for k/g/h, one for t/d, one for p/b, one for s/ch/j
//   bn  Bengali and Odia write "v" as "b"
//   no  Gurmukhi, Gujarati and Devanagari leave out a silent "a" (ਸ਼ਰਮਾ = Sharma)
//   ur  Urdu leaves out short vowels, so only consonants are compared
export type Fold = 'ta' | 'bn' | 'no' | 'ur';
const FOLDS: Record<Fold, (w: string) => string> = {
  ta: (w) => phonetic(w.replace(/zh/g, 'l')).replace(/[cj]/g, 's').replace(/[gh]/g, 'k').replace(/d/g, 't').replace(/[bf]/g, 'p').replace(/([a-z])\1+/g, '$1'),
  bn: (w) => phonetic(w).replace(/v/g, 'b').replace(/([aeiou][^aeiou])a(?=[^aeiou][aeiou])/g, '$1'),
  no: (w) => phonetic(w).replace(/([aeiou][^aeiou])a(?=[^aeiou][aeiou])/g, '$1'),
  // a first "v" or "y" is a consonant (Vikas, Yusuf); inside a word the same letters are vowels
  ur: (w) => { const p = phonetic(w); return (/^[vy]/.test(p) ? p[0] : '') + p.slice(/^[vy]/.test(p) ? 1 : 0).replace(/[aeiouyvh]/g, '').replace(/q/g, 'k'); },
};
export function foldFor(s: string): Fold | null {
  if (/[\u0b80-\u0bff]/.test(s)) return 'ta';
  if (/[\u0980-\u09ff\u0b00-\u0b7f]/.test(s)) return 'bn';
  if (/[\u0600-\u06ff]/.test(s)) return 'ur';
  if (/[\u0900-\u0963\u0a00-\u0aff\u0c00-\u0d7f]/.test(s)) return 'no'; // the south writes the "a" that Hindi drops: ಬಲವಿಂದರ್ = Balwinder
  return null;
}
// In Urdu two equal letters in a row have an unwritten vowel between them (پپو = P-pp-u), so they stay two.
const urduSkeleton = (w: string) => FOLDS.ur(w.replace(/^o/, 'v').replace(/^i(?=[aeiou])/, 'y').replace(/([a-z])(?=\1)/g, '$1a'));
const foldName = (name: string, f: Fold) => words(name).map(f === 'ur' && hasUrdu(name) ? urduSkeleton : FOLDS[f]).join(' ').trim();

/** One word (in any script) reduced the way script `f` would write it. */
export const foldWord = (w: string, f: Fold) => tokenize(w).map((t) => (f === 'ur' && hasUrdu(w) ? urduSkeleton : FOLDS[f])(t.raw)).join('');

export type MatchResult<T> =
  | { status: 'resolved'; item: T; score: number; mention: string }
  | { status: 'ambiguous'; options: T[]; score: number; mention: string }
  | { status: 'guess'; item: T; score: number; mention: string }
  | { status: 'unknown'; mention: string; score: number };

export const RESOLVE_AT = 0.85;
export const GUESS_AT = 0.7;

interface Named { name: string; aliases: string[] }
interface Entry { key: string; item: number; part: boolean; script: Fold | null }
interface Index { std: Entry[]; folds: Partial<Record<Fold, Entry[]>>; scripts: Set<Fold>; memo: Map<string, { item: number; score: number }[]> }

// The index is built once per customer list (lists are never changed in place).
const indexes = new WeakMap<readonly Named[], Index>();

function buildEntries(items: readonly Named[], keyOf: (s: string) => string, min = 3): Entry[] {
  const out: Entry[] = [];
  items.forEach((c, item) => {
    const seen = new Set<string>();
    for (const n of [c.name, ...c.aliases]) {
      const key = keyOf(n);
      const script = foldFor(n);
      if (!key) continue;
      if (!seen.has(key)) { seen.add(key); out.push({ key, item, part: false, script }); }
      // a one-word mention may be just the first or last name
      if (key.includes(' ')) for (const p of key.split(' ')) if (p.length >= min && !seen.has(p)) { seen.add(p); out.push({ key: p, item, part: true, script }); }
    }
  });
  return out;
}

function indexOf(items: readonly Named[]): Index {
  let ix = indexes.get(items);
  if (!ix) {
    const std = buildEntries(items, normalizeName);
    ix = { std, folds: {}, scripts: new Set(std.map((e) => e.script).filter((x): x is Fold => !!x)), memo: new Map() };
    indexes.set(items, ix);
  }
  return ix;
}

/** Every item scoring at least GUESS_AT, best first. */
function rank(mention: string, items: readonly Named[]): { item: number; score: number }[] {
  const ix = indexOf(items);
  const hit = ix.memo.get(mention);
  if (hit) return hit;
  const best = new Map<number, number>();
  const scan = (entries: Entry[], key: string, weight: number, only?: Fold) => {
    if (!key) return;
    const single = !key.includes(' ');
    for (const e of entries) {
      if ((e.part && !single) || (only && e.script !== only)) continue;
      const max = Math.max(key.length, e.key.length);
      if (Math.abs(key.length - e.key.length) > max * (1 - GUESS_AT) + 1e-9) continue; // cannot reach GUESS_AT
      const s = (key === e.key ? 1 : similarity(key, e.key)) * weight;
      if (s >= GUESS_AT && s > (best.get(e.item) ?? 0)) best.set(e.item, s);
    }
  };
  scan(ix.std, normalizeName(mention), 1);
  const own = foldFor(mention);
  for (const f of new Set<Fold>([...(own ? [own] : []), ...ix.scripts])) {
    const entries = (ix.folds[f] ??= buildEntries(items, (s) => foldName(s, f), f === 'ur' ? 2 : 3));
    const key = foldName(mention, f);
    const only = f === own ? undefined : f;
    if (f !== 'ur') { scan(entries, key, 0.97, only); continue; }
    // consonants only: must be identical, and short ones are never more than a guess
    if (key.length < 2) continue;
    const single = !key.includes(' ');
    for (const e of entries) {
      if (e.key !== key || (e.part && !single) || (only && e.script !== only)) continue;
      const s = key.replace(' ', '').length >= 3 ? 0.9 : 0.75;
      if (s > (best.get(e.item) ?? 0)) best.set(e.item, s);
    }
  }
  const out = [...best].map(([item, score]) => ({ item, score })).sort((a, b) => b.score - a.score || a.item - b.item);
  if (ix.memo.size > 500) ix.memo.clear();
  ix.memo.set(mention, out);
  return out;
}

/** Best match score (0 if below GUESS_AT). */
export const bestScore = (mention: string, items: readonly Named[]): number => rank(mention, items)[0]?.score ?? 0;

export function matchByName<T extends Named>(mention: string, items: T[]): MatchResult<T> {
  const scored = rank(mention, items);
  const top = scored[0];
  if (!top) { const near = nearest(mention, items); return near ? { status: 'guess', item: near, score: GUESS_AT, mention } : { status: 'unknown', mention, score: 0 }; }
  const sure = top.score >= RESOLVE_AT;
  const tied = scored.filter((s) => top.score - s.score < 0.05 && (!sure || s.score >= RESOLVE_AT));
  if (tied.length > 1) return { status: 'ambiguous', options: tied.slice(0, 6).map((s) => items[s.item]), score: top.score, mention };
  return { status: sure ? 'resolved' : 'guess', item: items[top.item], score: top.score, mention };
}

/** A name heard badly ("Phennki" for Pinky): the one person it can be, if every other name is clearly further away. Always asked about. */
function nearest<T extends Named>(mention: string, items: T[]): T | undefined {
  const said = sounds(toRoman(words(mention)[0] ?? ''));
  if (said.length < 4 || /\d/.test(mention)) return undefined;
  let a = 9, b = 9, item: T | undefined;
  for (const x of items) {
    const d = Math.min(...[x.name, ...x.aliases].map((n) => apart(said, sounds(toRoman(n.split(' ')[0])))));
    if (d < a) { b = a; a = d; item = x; } else if (d < b) b = d;
  }
  return a <= 0.15 * said.length && b - a >= 0.4 ? item : undefined;
}

/** Flat numbers must match exactly. */
export function matchFlat(flat: string, customers: Customer[]): MatchResult<Customer> {
  // "204" fits both A-204 and B-204, and then the app asks which one
  const plain = (s: string | undefined) => (s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const want = plain(flat);
  const lettered = /[A-Z]/.test(want);
  // "A504" is never B-504; a customer saved as plain "504" is only a suggestion
  const hits = customers.filter((c) => plain(c.flat) === want || (!lettered && c.flat?.match(/\d+$/)?.[0] === flat));
  if (!hits.length && lettered) {
    const loose = customers.filter((c) => plain(c.flat) === want.replace(/^[A-Z]+/, ''));
    if (loose.length === 1) return { status: 'guess', item: loose[0], score: GUESS_AT, mention: flat.toUpperCase() };
  }
  if (hits.length === 1) return { status: 'resolved', item: hits[0], score: 1, mention: flat };
  if (hits.length > 1) return { status: 'ambiguous', options: hits.slice(0, 6), score: 1, mention: flat };
  return { status: 'unknown', mention: flat, score: 0 };
}

export function matchCustomer(mention: string, customers: Customer[]): MatchResult<Customer> {
  const digits = tokenize(mention).find((t) => /^(?:\d{2,5}|[a-z]{1,2}\d{1,4})$/.test(t.raw));
  if (digits) return matchFlat(digits.raw, customers);
  return matchByName(mention, customers);
}

export function matchSupplier(mention: string, suppliers: Supplier[]) {
  return matchByName(mention, suppliers);
}

// ---------- products ----------
export interface ProductHit {
  label: string;
  price?: number;
  productId?: string;
  learned?: boolean;
  spoken?: string;   // the words actually used ("Maaza"), shown in read-backs
}

/** Exact (normalised) phrase lookup for a product or learned word. */
export function lookupProduct(phrase: string, products: Product[], learned: LearnedWord[]): ProductHit | null {
  const key = phraseKey(phrase);
  if (!key) return null;
  for (const l of learned) if (phraseKey(l.word) === key) {
    const p = products.find((x) => x.id === l.productId);
    return { label: p?.name ?? l.label, price: l.price ?? p?.price, productId: l.productId, learned: true };
  }
  for (const p of products) {
    if ([p.name, ...p.aliases].some((a) => phraseKey(a) === key)) return { label: p.name, price: p.price, productId: p.id };
  }
  // fuzzy, for longer words only (so "can" does not match "coke")
  if (key.length >= 5) {
    for (const p of products) {
      if ([p.name, ...p.aliases].some((a) => similarity(phraseKey(a), key) >= 0.85)) return { label: p.name, price: p.price, productId: p.id };
    }
  }
  return null;
}

const phraseKey = (s: string) => tokenize(s).map((t) => t.n).join(' ');
