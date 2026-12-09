// Minimal evaluator for Unicode CLDR "rule-based number format" spell-out rules.
// Gives correct number words for every supported language, in both directions:
// amounts are spoken with it, and the parser's vocabulary is built from it.
import { RBNF } from './rbnf-rules';

function apply(lang: string, set: string, n: number): string {
  const rules = RBNF[lang][set];
  let i = rules.length - 1;
  while (i > 0 && rules[i][0] > n) i--;
  const [base, body] = rules[i];
  const div = base > 0 ? 10 ** Math.floor(Math.log10(base) + 1e-9) : 1;
  const exact = n % div === 0;
  // [text|other]: text unless n is an exact multiple, in which case "other" (or nothing)
  const text = body.replace(/\[([^\]|]*)(?:\|([^\]]*))?\]/g, (_, a: string, b?: string) => (exact ? b ?? '' : a));
  return text.replace(/<(%*[\w-]*)<|>(%*[\w-]*)>|=(%+[\w-]+)=|=[#,0.]+=/g, (m, lt?: string, gt?: string, eq?: string) => {
    const name = (x: string | undefined) => (x ? x.replace(/^%+/, '') : set);
    if (m[0] === '<') return apply(lang, name(lt), Math.floor(n / div));
    if (m[0] === '>') return apply(lang, name(gt), n % div);
    return eq ? apply(lang, name(eq), n) : String(n);
  });
}

export const hasSpellout = (lang: string) => lang in RBNF;

/** Whole numbers 0 … 99,99,99,999 in words. */
export function spell(lang: string, n: number, form: 'numbering' | 'cardinal' = 'numbering'): string {
  return apply(lang, `spellout-${form}`, Math.round(Math.abs(n))).trim();
}
