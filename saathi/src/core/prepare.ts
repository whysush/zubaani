// What every sentence goes through before it is understood, typed or spoken:
// Hindi letters become Hinglish (the way the screen shows it, and the way the engine
// reads best), and a few spoken spellings of payment apps become one word.
import { toHinglish } from './hinglish';
import { englishDigits, englishOf, mended, readOut } from './indianEnglish';
import { COMMON_NAMES, URDU_NAMES } from './commonNames';
import { plainly } from './phrases';
import { firstNames, tiffinSpelling, tiffinWords } from './tiffinWords';
import { heardWrong } from './heardWrong';
import { tidy } from './tidy';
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
const FIRST = new Set(COMMON_NAMES.map((n) => n.toLowerCase()));
const NOT_FIRST = /^(?:ka|ki|ke|ko|ne|se|par|pe|din|roz|aaj|kal|parso|raat|subah|shaam|sham|dopahar|lunch|dinner|veg|nonveg|jain|time|extra|ek|do|teen|aur|bhi|har|sabka|sabko|uska|unka|iska|mera|hamara|ghar|garam|thanda|accha|achha|poora|pura|baaki|kitna|kitne|wala|abhi|ab|phir|tak|hai|zyada|kam|naya|band|sirf|bas)$/i;
/** Speech services write "khana" as the surname Khan. It is a person only after a first name ("Farah Khan"), with ji,
 *  or when something is done to or by them ("Khan ko", "Khan ka lunch"). */
export function foodNotName(text: string, names: Named[] = []): string {
  const mine = new Set(names.flatMap((n) => [n.name, ...(n.aliases ?? [])]).filter((n) => /\bkhan\b/i.test(n)).map((n) => n.split(' ')[0].toLowerCase()));
  const others = new Set(names.map((n) => n.name.split(' ')[0].toLowerCase()).filter((n) => !mine.has(n)));
  // "Neha ka Khan band karo": what belongs to somebody, or is given to them, is food
  text = text.replace(/\b(ka|ki|ke|ko) khan\b(?! (?:ji|jee|sahab|saab|saheb|madam|bhai|uncle|aunty|didi|ko|ka|ki|ke|ne|aur)\b)/gi, '$1 khana');
  return text.replace(/(?:([\p{L}\p{M}]+) )?\bkhan\b(?! (?:ji|jee|sahab|saab|saheb|madam|bhai|uncle|aunty|didi|ko|ka|ki|ke|ne|se|aur)\b)(?= (?:[\p{L}\p{M}]+ )?(?:de|den[aei]|do|dijiye|dedo|bhej\w*|chahiy?e\w*|lag\w*|ban\w*|bhi|pak\w*|khat\w*|khay\w*|khila\w*|le|leg\w*|len[ai]|len|lete|leti|mat|band|shuru|chalu|start\w*|pahu\w*|deliver\w*|mil\w*|taiyar|tayyar|ready|pack)\b)/giu, (all, before?: string) => {
    if (before && !NOT_FIRST.test(before) && !others.has(before.toLowerCase()) && (mine.has(before.toLowerCase()) || FIRST.has(before.toLowerCase()))) return all;
    return `${before ? `${before} ` : ''}khana`;
  });
}

/** `lang` is the shop's language: Marathi is also written in Devanagari, and must reach the engine as it was said. */
export function prepare(said: string, names: Named[] = [], lang = 'hi'): string {
  if (lang !== 'mr' && /[\u0900-\u097f]/.test(said)) said = heardWrong(said, names);
  const text = hasIndic(said) ? unslip(oneSign(said), lang) : said;
  if (hasUrdu(text)) {
    const own = new Set(names.flatMap((n) => [n.name, ...(n.aliases ?? [])]).map((n) => n.split(' ')[0].toLowerCase()));
    return text.split(' ').map((w) => (own.has((URDU_NAMES[w] ?? '').toLowerCase()) ? URDU_NAMES[w] : w)).join(' ');
  }
  // खाना is food, not the surname Khan
  const meal = lang === 'mr' ? text : text.replace(/(^|[^\u0900-\u097f])खान([ाे])(?![\u0900-\u097f])/g, (_, a, v) => `${a}khan${v === 'ा' ? 'a' : 'e'}`);
  const known = lang === 'mr' ? { text, settled: false } : tiffinWords(meal);
  let t = lang === 'mr' ? text : toHinglish((known.settled ? undefined : englishOf(meal, names)) ?? mended(firstNames(known.text), names), names);
  if (lang !== 'mr') t = tidy(t, names);
  t = tiffinSpelling(t, names);
  for (const [re, to] of PHRASES) t = t.replace(re, to);
  // iPhone writes "veg khana dena hai" as "vej Khan dena hai": after a food or time word, and before "give / send / want", it is food
  t = foodNotName(t.replace(KHANA, '$1 khana'), names);
  t = lastWord(t.replace(/\s+/g, ' ').trim(), names);
  return hasIndic(t) ? t : plainly(englishDigits(readOut(t)), names);
}
