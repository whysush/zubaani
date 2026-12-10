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

export function prepare(text: string, names: Named[] = []): string {
  let t = toHinglish(text, names);
  for (const [re, to] of PHRASES) t = t.replace(re, to);
  return t.replace(/\s+/g, ' ').trim();
}
