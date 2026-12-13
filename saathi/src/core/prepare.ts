// What every sentence goes through before it is understood, typed or spoken:
// Hindi letters become Hinglish (the way the screen shows it, and the way the engine
// reads best), and a few spoken spellings of payment apps become one word.
import { toHinglish } from './hinglish';
import { englishDigits, englishOf, mended, readOut } from './indianEnglish';
import { URDU_NAMES } from './commonNames';
import { plainly } from './phrases';
import { unslip } from './lang/slips';
import { hasIndic, hasUrdu, oneSign } from './text';

type Named = { name: string; aliases?: string[] };

const PHRASES: [RegExp, string][] = [
  // the English model writes these as two words
  [/\bto\s+(day|morrow|night)\b/gi, 'to$1'],
  [/\b([ap])\s+m\b/gi, '$1m'],
  [/\bgoogle\s*(?:pe|pay|p)\b/gi, 'gpay'],
  [/\bg\s+pay\b/gi, 'gpay'],
  [/\bphone\s*(?:pe|pay)\b/gi, 'phonepe'],
  [/\bpay\s*tm\b/gi, 'paytm'],
  [/\bu\s*p\s*i\b/gi, 'upi'],
  // "together" and "with" are written like sixty
  [/\bek saath\b(?! (?:sau|hazaar|hazar|rup))/gi, 'ikatthe'],
  [/\bke saath(?= (?:ek|do|teen|chaar|paanch|chhah|saat|aath|nau|das|bees|pachaas|pachas|sau|dedh|dhai|sava|paune|saadhe|\d+) ?)(?! sau| hazaar)/gi, 'ke sang'],
];

// "Ramesh ke, nahi nahi, Kavita ke 1000": the owner changed their mind half-way. When a
// known name follows the "nahi", only what comes after it counts. "Kavita ne 500 nahi diye"
// is untouched: no name follows.
const SELF_FIX = /^(.*?)[\s,.]+(?:nahi|nahin|nai|no|matlab|sorry|i mean)(?:[\s,.]+(?:nahi|nahin|nai|no))*[\s,.]+(.+)$/i;
function lastWord(text: string, names: Named[]): string {
  const known = new Set(names.flatMap((n) => [n.name, ...(n.aliases ?? [])]).flatMap((x) => x.toLowerCase().split(/\s+/)).filter((w) => w.length > 2));
  const m = SELF_FIX.exec(text);
  if (!m) return text;
  const before = m[1].toLowerCase().split(/[\s,.]+/), after = m[2].toLowerCase().split(/[\s,.]+/);
  return before.some((w) => known.has(w)) && known.has(after[0]) ? m[2] : text;
}

const KHANA = /\b(veg|vej|veggie|vegetarian|jain|upva?as ka|vrat ka|ghar ka|lunch ka|dinner ka|din ka|rat ka|raat ka|ko|se|roz|aaj|kal|subah|shaam|sham|raat|extra) khan(?= (?:de|den[aei]|do|dijiye|bhej\w*|chahiy?e\w*|lag\w*|ban\w*|khat\w*|khay\w*|le|leg\w*|lena|len|lete|leti|nahi|nahin|mat|band|shuru|chalu|pahu\w*|deliver\w*|hai)\b)/gi;
/** `lang` is the shop's language: Marathi is also written in Devanagari, and must reach the engine as it was said. */
export function prepare(said: string, names: Named[] = [], lang = 'hi'): string {
  const text = hasIndic(said) ? unslip(oneSign(said), lang) : said;
  if (hasUrdu(text)) {
    const own = new Set(names.flatMap((n) => [n.name, ...(n.aliases ?? [])]).map((n) => n.split(' ')[0].toLowerCase()));
    return text.split(' ').map((w) => (own.has((URDU_NAMES[w] ?? '').toLowerCase()) ? URDU_NAMES[w] : w)).join(' ');
  }
  // खाना is food, not the surname Khan
  const meal = lang === 'mr' ? text : text.replace(/(^|[^\u0900-\u097f])खान([ाे])(?![\u0900-\u097f])/g, (_, a, v) => `${a}khan${v === 'ा' ? 'a' : 'e'}`);
  let t = lang === 'mr' ? text : toHinglish(englishOf(meal, names) ?? mended(meal, names), names);
  for (const [re, to] of PHRASES) t = t.replace(re, to);
  // iPhone writes "veg khana dena hai" as "vej Khan dena hai": after a food or time word, and before "give / send / want", it is food
  t = t.replace(KHANA, '$1 khana');
  t = lastWord(t.replace(/\s+/g, ' ').trim(), names);
  return hasIndic(t) ? t : plainly(englishDigits(readOut(t)), names);
}
