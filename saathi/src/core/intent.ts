// What kind of sentence is this? The rules know exactly what to do with the sentences they know, but owners say the
// same thing in a thousand ways ("Raju's phone is repaired", "420 ka saaman bika nakad mein"). So a very small model
// (one number per word, pair of words and word part; trained by scripts/voicebench/intent.ts, runs on the device in
// well under a millisecond) says which kind it is, and the rules get the same facts in words they know. Who, how much
// and when are always taken from what was said, and nothing is saved without a yes, as ever.
import model from './lang/intent.json';
import { bestScore, phonetic } from './match';
import { COMMON_NAMES } from './commonNames';
import { withoutCounts } from './meaning';
import { findNumbers } from './numbers';
import { hasIndic, tokenize } from './text';

type Named = { name: string; aliases?: string[] };
export const KINDS = ['other', 'credit', 'pay', 'balance', 'task', 'booking', 'ready', 'newcust', 'address', 'sale', 'today', 'earned', 'owed'] as const;
export type Kind = (typeof KINDS)[number];
export const SIZE = 8192;

const COMMON = new Set((COMMON_NAMES as readonly string[]).map((n) => n.toLowerCase()));
const own = (w: string, names: readonly Named[]) => w.length > 2 && bestScore(w.replace(/['’]s$/i, ''), names as never) >= 0.85;
const NUM = /^(?:₹|rs\.?)?\d[\d,]*$/i;
/** Amounts said in Hindi words become figures: "ek sau pachaas" → 150. A lone "do" is usually "give", a lone "ek" is "a". */
export function figures(text: string): string {
  if (hasIndic(text) || /['’]/.test(text)) return text;
  const toks = tokenize(text), out: string[] = []; let i = 0, last = '';
  for (const x of findNumbers(toks)) {
    const one = x.end === x.start + 1;
    if (one && (toks[x.start].raw === 'ek' || (toks[x.start].raw === 'do' && toks[x.end]?.raw !== 'baje'))) continue;
    for (; i < x.start; i++) if (toks[i].src && toks[i].src !== last) out.push(last = toks[i].src);
    if (x.start >= i) {
      // "saadhe chaar baje" is half past four
      const part = x.value % 1, clock = /^baj/.test(toks[x.end]?.raw ?? '') && part;
      out.push(clock ? `${Math.floor(x.value)}:${String(Math.round(part * 60)).padStart(2, '0')}` : String(x.value)); i = x.end; last = '';
    }
  }
  for (; i < toks.length; i++) if (toks[i].src && toks[i].src !== last) out.push(last = toks[i].src);
  return out.join(' ');
}
/** The words, with every person as @ and every number as #: what the sentence is about does not depend on them. */
export function shape(text: string, names: readonly Named[]): string[] {
  const out: string[] = [];
  for (const raw of figures(text).replace(/[,;.?!।،"“”]/g, ' ').split(/\s+/).filter(Boolean)) {
    const w = raw.replace(/['’]s$/i, '');
    const t = NUM.test(w) ? '#' : /^[A-Z]/.test(w) && (own(w, names) || COMMON.has(w.toLowerCase())) ? '@' : /^[^\x00-\x7f]/.test(w) && own(w, names) ? '@' : w.toLowerCase();
    if (!(t === '@' && out[out.length - 1] === '@')) out.push(t);
    if (/['’]s$/i.test(raw)) out.push('s');
  }
  return out;
}
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) % SIZE; };
export function features(words: readonly string[]): number[] {
  const f = new Set<number>(), w = ['<', ...words, '>'];
  for (let i = 0; i < w.length; i++) {
    f.add(hash(`w${w[i]}`));
    if (i) f.add(hash(`b${w[i - 1]} ${w[i]}`));
    if (i > 1) f.add(hash(`s${w[i - 2]} ${w[i]}`));
    if (w[i].length > 3) for (let k = 0; k + 4 <= w[i].length + 1; k++) f.add(hash(`c${`${w[i]}_`.slice(k, k + 4)}`));
  }
  return [...f];
}
const W = (() => {
  const b = atob((model as { w: string }).w), n = new Int8Array(b.length);
  for (let i = 0; i < b.length; i++) n[i] = (b.charCodeAt(i) << 24) >> 24;
  return n;
})();
/** The likeliest kind and how likely it is. */
export function kindOf(words: readonly string[]): { kind: Kind; p: number } {
  const f = features(words), k = KINDS.length, z = new Float64Array(k), norm = 1 / Math.sqrt(f.length);
  if (W.length < SIZE * k) return { kind: 'other', p: 0 };
  for (const i of f) for (let c = 0; c < k; c++) z[c] += W[i * k + c];
  let top = 0, sum = 0; const scale = (model as { scale: number }).scale * norm;
  for (let c = 0; c < k; c++) if (z[c] > z[top]) top = c;
  for (let c = 0; c < k; c++) sum += Math.exp((z[c] - z[top]) * scale);
  return { kind: KINDS[top], p: 1 / sum };
}

/** Hindi letters do not show a short "a": गुरप्रीत may be read as gurpreet or gurapreet, कमला as kamla or kamala. */
const soundOf = (w: string) => phonetic(w.toLowerCase()).replace(/(?<=[^aeiou])a(?=[^aeiou])/g, '');
const SOUNDS = new Map<string, string>();
for (const n of COMMON_NAMES as readonly string[]) { const k = soundOf(n); if (n.length > 3 && !SOUNDS.has(k)) SOUNDS.set(k, n); }
const NOT_NAMES = /^(?:nay[ai]|naye|nai|new|khaat?[ae]|khata|flat|number|nambar|customers?|grahak|add|kar\w*|do|dijiye|wal[aei]|rah\w*|hai|hain|from|who|lives?|open|account|page|list|please|name|naam|aaj|today|first|time|aaya|aayi|aaye|joined|has|have|jod\w*|banao|bana\w*|likh\w*|kholo|khol|mein|with)$/i;
/** A first name people have, as it is usually spelled: "gurapreet" → Gurpreet. */
export function commonName(word: string): string | undefined {
  const w = word.replace(/['’]s$/i, '');
  if (w.length < 3 || NOT_NAMES.test(w)) return undefined;
  if (COMMON.has(w.toLowerCase())) return w[0].toUpperCase() + w.slice(1).toLowerCase();
  return w.length > 3 ? SOUNDS.get(soundOf(w)) : undefined;
}

const DAY = /\b(?:kal|parso|parson|aaj|tomorrow|today|day after tomorrow|(?:next )?(?:mon|tues|wednes|thurs|fri|satur|sun)day|som(?:vaa?r)|mangal(?:vaa?r)|budh(?:vaa?r)|guru(?:vaa?r)|shukra?(?:vaa?r)|shani(?:vaa?r)|ravi(?:vaa?r)|itvaa?r)\b/i;
const PART = /\b(?:subah|savere|dopahar|shaam|raat|morning|afternoon|evening|night|am|pm)\b/i;
const HOUR = /\b(\d{1,2})(?:[:.](\d\d))?\s*(?:baje|bajay|o\s?'?\s?clock|am|pm)\b|\b(?:at|by|around)\s+(\d{1,2})\b/i;
const isOwn = (names: readonly Named[]) => (w: string) => /^(?:[A-Z]|[^\x00-\x7f])/.test(w) && own(w, names);
/** The person: the words of one name, as they were said. */
export function nameIn(words: readonly string[], names: readonly Named[]): { who: string; first: number; last: number } {
  const is = isOwn(names);
  const first = words.findIndex(is); let last = first;
  while (last + 1 < words.length && !/['’]s$/i.test(words[last]) && is(words[last + 1])) last++;
  const who = first < 0 ? '' : words.slice(first, last + 1).join(' ').replace(/['’]s$/i, '');
  return { who, first, last };
}
/** The same facts in words the rules know, or nothing if a fact is missing or not clear. */
export function plainly(kind: Kind, text: string, names: readonly Named[], english: boolean): string | undefined {
  const t = figures(text).replace(/[;.?!।،"“”]/g, ' ').replace(/(\d),(?=\d{2,3}\b)/g, '$1').replace(/\s+/g, ' ').trim(), words = t.split(' ');
  const { who, first, last } = nameIn(words, names), is = isOwn(names);
  const others = words.some((w, i) => (i < first || i > last) && is(w) && who && !who.toLowerCase().includes(w.toLowerCase().replace(/['’]s$/i, '')));
  const nums = [...(kind === 'credit' || kind === 'pay' ? withoutCounts(t) : t).matchAll(/(?:₹|\brs\.? ?)?\b(\d+)\b/gi)].map((m) => m[1]);
  const one = nums.length === 1 ? nums[0] : undefined;
  const e = english;
  switch (kind) {
    case 'credit': return who && one && !others ? (e ? `${who} took goods for ${one} on credit` : `${who} ke khaate mein ${one} udhaar likho`) : undefined;
    case 'pay': return who && one && !others ? (e ? `${who} paid ${one}` : `${who} ne ${one} diye`) : undefined;
    case 'balance': return who && !nums.length && !others ? (e ? `how much does ${who} owe` : `${who} ka hisaab kitna hai`) : undefined;
    case 'ready': return who && !others ? (e ? `${who}'s order is ready` : `${who} ka order ready`) : undefined;
    case 'sale': return one && !who ? (e ? `cash sale of ${one} today` : `aaj ${one} ki bikri hui`) : undefined;
    case 'address': return who && one && !others ? (e ? `${who}'s address is flat ${one}` : `${who} ka address flat ${one} hai`) : undefined;
    case 'booking': {
      const h = HOUR.exec(t), n = h ? h[1] ?? h[3] : one, day = DAY.exec(t)?.[0];
      if (!who || !n || +n < 1 || +n > 12 || !day || others) return undefined;
      const part = PART.exec(t)?.[0] ?? '';
      return e ? `book appointment for ${who} ${day} at ${n}${h?.[2] ? `:${h[2]}` : ''} ${part}`.trim() : `${who} ka appointment ${day} ${/^(?:am|pm)$/i.test(part) ? '' : `${part} `}${n}${h?.[2] ? `:${h[2]}` : ''} baje`;
    }
    case 'newcust': {
      if (nums.length > 1 || (one && one.length > 4)) return undefined;
      const name = words.map(commonName).find(Boolean) ?? who;
      return name ? `${e ? 'add new customer' : 'naya customer'} ${name}${one ? ` flat ${one}` : ''}` : undefined;
    }
    case 'task': return e ? `remind me ${/^(?:to|i|that)\b/i.test(t) ? t : `to ${t}`}` : `yaad dilana ${t}`;
    case 'today': return /\b(?:kal|tomorrow)\b/i.test(t) ? (e ? "tomorrow's bookings" : 'kal ki booking batao') : e ? 'what do I have today' : 'aaj kya hai';
    case 'earned': return /\b(?:week|hafte|haft[ae])\b/i.test(t) ? (e ? 'total collection this week' : 'is hafte kitni kamai hui') : /\b(?:month|mahine|maheen[ae])\b/i.test(t) ? (e ? 'total collection this month' : 'is mahine kitni kamai hui') : /\b(?:kal|yesterday)\b/i.test(t) ? 'kal kitni kamai hui' : e ? 'total collection today' : 'aaj kitna kamaya';
    case 'owed': return e ? 'who owes me money' : 'kis kis ke paise baaki hain';
    default: return undefined;
  }
}
