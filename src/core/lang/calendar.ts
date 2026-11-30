// Month and weekday names in any language, from the built-in Intl data.
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

/** [local name, English name] pairs. */
export function calendarWords(locale: string): [string, string][] {
  const out: [string, string][] = [];
  const add = (opts: Intl.DateTimeFormatOptions, type: string, d: Date, en: string) => {
    const part = new Intl.DateTimeFormat(locale, opts).formatToParts(d).find((p) => p.type === type);
    if (part) out.push([part.value, en]);
  };
  MONTHS.forEach((m, i) => {
    const d = new Date(2026, i, 15);
    add({ month: 'long' }, 'month', d, m);
    add({ day: 'numeric', month: 'long' }, 'month', d, m);
  });
  DAYS.forEach((w, i) => add({ weekday: 'long' }, 'weekday', new Date(2026, 1, 1 + i), w)); // 1 Feb 2026 is a Sunday
  return out;
}
