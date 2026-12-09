// Amounts and dates, written and spoken in each language.
import { digitsInHindi, paise, toHindiWords } from '../numbers';
import type { When } from '../when';
import type { Recur } from '../types';
import { Lang, langInfo } from './langs';
import { msg, spoken } from './messages';
import { hasSpellout, spell } from './rbnf';

const words = (lang: Lang, n: number) => (lang === 'hi' ? toHindiWords(n) : hasSpellout(lang) ? spell(lang, n) : n.toLocaleString('en-IN'));

/** "एक सौ पचास रुपये"; confusable numbers are followed by their digits. */
export function amountSpeech(lang: Lang, value: number, confusable = false): string {
  const v = paise(Math.abs(value));
  const rupees = Math.floor(v), p = Math.round((v - rupees) * 100);
  let s = `${words(lang, rupees)} ${spoken(lang, 'rupees')}`;
  if (p) s += ` ${words(lang, p)} ${spoken(lang, 'paise')}`;
  if (confusable && !p) s += `, ${lang === 'hi' ? `यानी ${digitsInHindi(v)}` : String(v).split('').map((d) => words(lang, +d)).join('-')}`;
  return s;
}

const startOfDay = (t: number) => new Date(t).setHours(0, 0, 0, 0);

/** A date as seen from `now`: "today 6:00 pm", "tomorrow", "Mon, 30 Nov". Safe to show on any later day. */
export function formatDue(lang: Lang, at: number, hasTime: boolean, now = Date.now()): string {
  const days = Math.round((startOfDay(at) - startOfDay(now)) / 86400000);
  const locale = langInfo(lang).bcp47 === 'hi-IN' ? 'en-IN' : langInfo(lang).bcp47;
  const day = days >= 0 && days <= 2 ? msg(lang, ['today', 'tomorrow', 'dayAfter'][days])
    : new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short' }).format(at);
  return hasTime ? `${day}, ${new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(at)}` : day;
}

export function whenLabel(lang: Lang, w: When, now?: number): string {
  if (lang === 'hi') return w.label;
  if (lang === 'en') return w.labelEn;
  const t = formatDue(lang, w.at, w.hasTime, now);
  return w.until ? msg(lang, 'until', { t }) : t;
}

export function rangeLabel(lang: Lang, r: { from: number; to: number; label: string }): string {
  if (lang === 'hi' || lang === 'en') return r.label;
  const f = new Intl.DateTimeFormat(langInfo(lang).bcp47, { day: 'numeric', month: 'short' });
  return `${f.format(r.from)}–${f.format(r.to)}`;
}

/** "Every day", "Every 2 weeks", "Every week: Mon, Thu". */
export function repeatText(lang: Lang, r: Recur): string {
  if (!r.repeat) return '';
  const n = r.every ?? 1;
  const base = n > 1 ? msg(lang, { daily: 'nDays', weekly: 'nWeeks', monthly: 'nMonths' }[r.repeat], { n }) : msg(lang, { daily: 'daily1', weekly: 'weekly1', monthly: 'monthly1' }[r.repeat]);
  return r.repeat === 'weekly' && r.days?.length ? `${base}: ${r.days.map((d) => dayName(lang, d)).join(', ')}` : base;
}
export const dayName = (lang: Lang, day: number) =>
  new Intl.DateTimeFormat(lang === 'hi' ? 'en-IN' : langInfo(lang).bcp47, { weekday: 'short' }).format(new Date(2026, 1, 1 + day)); // 1 Feb 2026 is a Sunday
