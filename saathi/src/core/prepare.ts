// What every sentence goes through before it is understood, typed or spoken:
// Hindi letters become Hinglish (the way the screen shows it, and the way the engine
// reads best), and a few spoken spellings of payment apps become one word.
import { toHinglish } from './hinglish';

type Named = { name: string; aliases?: string[] };

const PHRASES: [RegExp, string][] = [
  [/\bgoogle\s*(?:pe|pay|p)\b/gi, 'gpay'],
  [/\bg\s+pay\b/gi, 'gpay'],
  [/\bphone\s*(?:pe|pay)\b/gi, 'phonepe'],
  [/\bpay\s*tm\b/gi, 'paytm'],
  [/\bu\s*p\s*i\b/gi, 'upi'],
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

export function prepare(text: string, names: Named[] = []): string {
  let t = toHinglish(text, names);
  for (const [re, to] of PHRASES) t = t.replace(re, to);
  t = lastWord(t.replace(/\s+/g, ' ').trim(), names);
  return t;
}
