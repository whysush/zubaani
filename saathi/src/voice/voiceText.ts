// Text for the natural voice: numbers as words (it garbles digits), no symbols it would
// stumble over, and one number per letter.
import { digitsInHindi, toEnglishWords, toHindiWords } from '../core/numbers';

function numbersAsWords(text: string, lang: 'hi' | 'en'): string {
  const words = lang === 'hi' ? toHindiWords : toEnglishWords;
  const say = (d: string) => {
    const [whole, part] = d.replace(/,/g, '').split('.');
    const n = Number(whole);
    const digits = (x: string) => (lang === 'hi' ? digitsInHindi(Number(x)) : [...x].map((c) => toEnglishWords(Number(c))).join(' '));
    return (n < 1e9 ? words(n) : whole) + (part ? ` ${lang === 'hi' ? 'दशमलव' : 'point'} ${digits(part)}` : '');
  };
  return text
    .replace(/₹\s*(\d[\d,]*(?:\.\d+)?)/g, (_, d: string) => `${say(d)} ${lang === 'hi' ? 'रुपये' : d === '1' ? 'rupee' : 'rupees'}`)
    .replace(/\d[\d,]*(?:\.\d+)?/g, (d) => ` ${say(d.replace(/,$/, ''))}${d.endsWith(',') ? ',' : ' '}`);
}

export function voiceText(text: string, lang: 'hi' | 'en'): string {
  const t = numbersAsWords(text, lang).normalize('NFKD')
    .replace(/[\u{1f300}-\u{1faff}☀-➿]/gu, '')
    .replace(/[–‑—]/g, '-').replace(/[“”"«»]/g, '').replace(/[‘’´`]/g, "'")
    .replace(/[_[\]|/#→←\\()]/g, ' ')
    .replace(/…/g, '.')
    .replace(/ ([,.!?;:'])/g, '$1').replace(/\s+/g, ' ').trim();
  return `<${lang}>${/[.!?;:,'।]$/.test(t) ? t : `${t}.`}</${lang}>`;
}

/** Letters the voice does not know are left out. */
export const letterIds = (text: string, lang: 'hi' | 'en', letters: number[]): number[] =>
  Array.from(voiceText(text, lang), (ch) => letters[ch.codePointAt(0)!] ?? -1).filter((id) => id >= 0);
