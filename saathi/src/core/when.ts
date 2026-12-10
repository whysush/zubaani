// Relative dates and times in Hinglish: aaj, kal, parso, agle Somvaar,
// shaam 6 baje (tak), subah 9:30, "21 se 24 November tak".
import { norm, Token, toRoman } from './text';
import { classifyNumberToken, parseNumberAt } from './numbers';
import { calendarWords } from './lang/calendar';

const WEEKDAYS: [string[], number][] = [
  [['ravivaar', 'ravivar', 'itvaar', 'itvar', 'sunday'], 0],
  [['somvaar', 'somvar', 'monday'], 1],
  [['mangalvaar', 'mangalvar', 'mangal', 'tuesday'], 2],
  [['budhvaar', 'budhvar', 'budh', 'wednesday'], 3],
  [['guruvaar', 'guruvar', 'brihaspativaar', 'veervaar', 'thursday'], 4],
  [['shukravaar', 'shukravar', 'shukra', 'friday'], 5],
  [['shanivaar', 'shanivar', 'shani', 'saturday'], 6],
];
const WEEKDAY = new Map<string, number>();
for (const [words, d] of WEEKDAYS) for (const w of words) WEEKDAY.set(norm(w), d);

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MONTH = new Map<string, number>();
MONTHS.forEach((m, i) => { MONTH.set(norm(m), i); MONTH.set(norm(m.slice(0, 3)), i); });
MONTH.set('sept', 8);
for (const [local, en] of calendarWords('hi-IN')) {
  const k = norm(toRoman(local));
  if (MONTH.has(norm(en))) MONTH.set(k, MONTH.get(norm(en))!);
  else if (WEEKDAY.has(norm(en))) WEEKDAY.set(k, WEEKDAY.get(norm(en))!);
}

const PERIODS: Record<string, { label: string; hour: number; pm: boolean }> = {
  subah: { label: 'subah', hour: 9, pm: false }, subha: { label: 'subah', hour: 9, pm: false }, morning: { label: 'subah', hour: 9, pm: false },
  dopahar: { label: 'dopahar', hour: 14, pm: true }, dopehar: { label: 'dopahar', hour: 14, pm: true }, afternoon: { label: 'dopahar', hour: 14, pm: true },
  shaam: { label: 'shaam', hour: 18, pm: true }, sham: { label: 'shaam', hour: 18, pm: true }, evening: { label: 'shaam', hour: 18, pm: true },
  raat: { label: 'raat', hour: 21, pm: true }, rat: { label: 'raat', hour: 21, pm: true }, night: { label: 'raat', hour: 21, pm: true }, tonight: { label: 'raat', hour: 21, pm: true },
};
const PERIOD = new Map(Object.entries(PERIODS).map(([k, v]) => [norm(k), v]));
const DAY_WORDS: Record<string, number> = { aaj: 0, aj: 0, today: 0, kal: 1, tomorrow: 1, parso: 2, parson: 2 };
const DAY = new Map(Object.entries(DAY_WORDS).map(([k, v]) => [norm(k), v]));
const NEXT = new Set(['agle', 'agla', 'agli', 'next', 'aane', 'wale'].map(norm));
const TIME_MARK = new Set(['baje', 'bje', 'baj', 'bajkar', "o'clock", 'oclock', 'pm', 'am'].map(norm));
const UNTIL = new Set(['tak', 'by', 'until', 'till'].map(norm));

export interface When {
  at: number;            // epoch ms
  hasTime: boolean;
  until: boolean;        // "tak"
  label: string;         // Hinglish read-back: "aaj shaam 6 baje tak"
  labelEn: string;
  used: Set<number>;     // token indices consumed
}

export interface DateRange { from: number; to: number; label: string; used: Set<number> }

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

// ---- extra forms that are only understood in to-dos, where a number is never an amount ----
const MIN = 60000;
const SPAN = new Map<string, 'min' | 'hour' | 'day' | 'week' | 'month'>();
for (const [u, ws] of [['min', 'minute minutes min mins minat'], ['hour', 'hour hours hr hrs ghanta ghante ghanto'], ['day', 'day days din dino'], ['week', 'week weeks hafta hafte'], ['month', 'month months mahina mahine']] as const) {
  for (const w of ws.split(' ')) SPAN.set(norm(w), u);
}
const LATER = new Set(['baad', 'bad', 'mein', 'me', 'later', 'andar'].map(norm));
const NOT_HOUR = new Set('rupaye rupees rs kg kilo litre packet percent din day days ghante hours minute minutes'.split(' ').map(norm));

interface Extra { date?: Date; exact?: Date; hour?: number; minute?: number; ampm?: 'am' | 'pm'; used: Set<number> }
function parseExtra(tokens: Token[], now: Date): Extra {
  const x: Extra = { used: new Set() };
  const use = (from: number, to: number) => { for (let k = from; k < to; k++) x.used.add(k); };
  const today = startOfDay(now);
  const plus = (days: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + days);
  const on = (y: number, m: number, d: number) => (validDay(y, m, d) ? new Date(y, m, d) : undefined);
  const raw = (i: number) => tokens[i]?.raw ?? '';
  for (let i = 0; i < tokens.length; i++) {
    if (x.used.has(i)) continue;
    const n = tokens[i].n;
    // "in 2 hours", "half an hour later", "2 ghante baad", "teen din mein"
    let j = i, amount: number | undefined;
    const lead = ['in', 'after', 'within'].includes(raw(i));
    if (lead) j++;
    if (['half', 'aadha', 'aadhe'].includes(raw(j))) { amount = 0.5; j++; if (['a', 'an'].includes(raw(j))) j++; }
    else if (['a', 'an'].includes(raw(j))) { amount = 1; j++; }
    else if (tokens[j]) { const s = parseNumberAt(tokens, j); if (s) { amount = s.value; j = s.end; } }
    const unit = tokens[j] && SPAN.get(tokens[j].n);
    if (amount !== undefined && unit && amount > 0 && amount <= 1000) {
      let k = j + 1;
      if (raw(k) === 'ke') k++;
      const tail = !!tokens[k] && LATER.has(tokens[k].n);
      const fromNow = raw(k) === 'from' && raw(k + 1) === 'now';
      if (lead || tail || fromNow) {
        if (unit === 'min' || unit === 'hour') x.exact = new Date(now.getTime() + amount * (unit === 'hour' ? 60 : 1) * MIN);
        else if (unit === 'month') x.date = new Date(today.getFullYear(), today.getMonth() + Math.round(amount), today.getDate());
        else x.date = plus(Math.round(amount * (unit === 'week' ? 7 : 1)));
        use(i, tail ? k + 1 : fromNow ? k + 2 : j + 1);
        continue;
      }
    }
    // "next week", "agle mahine", "weekend", "end of the month", "mahine ke end mein"
    if (NEXT.has(n) && n !== 'vale' && n !== 'wale' && tokens[i + 1]) {
      const u = SPAN.get(tokens[i + 1].n);
      if (u === 'week') { x.date = plus(7); use(i, i + 2); continue; }
      if (u === 'month') { x.date = new Date(today.getFullYear(), today.getMonth() + 1, Math.min(today.getDate(), 28)); use(i, i + 2); continue; }
    }
    if (raw(i) === 'weekend') { x.date = plus((6 - today.getDay() + 7) % 7 || 7); use(i, i + 1); continue; }
    const monthEnd = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    if (['month', 'mahine'].includes(raw(i)) && (raw(i + 1) === 'end' || (raw(i + 1) === 'ke' && ['end', 'aakhir', 'akhir'].includes(raw(i + 2))))) { x.date = monthEnd; use(i, i + (raw(i + 1) === 'end' ? 2 : 3)); continue; }
    if (raw(i) === 'end' && raw(i + 1) === 'of') {
      const k = ['the', 'this'].includes(raw(i + 2)) ? i + 3 : i + 2;
      if (raw(k) === 'month') { x.date = monthEnd; use(i, k + 1); continue; }
    }
    // "5 December", "December 5th", "5 tareekh", "on the 5th"
    const day = (k: number) => { const m = raw(k).match(/^(\d{1,2})(st|nd|rd|th)?$/); return m ? { d: +m[1], ordinal: !!m[2] } : null; };
    const d1 = day(i);
    const soon = (m: number, d: number) => { const t = on(today.getFullYear(), m, d); return t && t < today ? on(today.getFullYear() + 1, m, d) : t; };
    const ofMonth = raw(i + 1) === 'of' ? i + 2 : i + 1;
    if (d1 && tokens[ofMonth] && MONTH.has(tokens[ofMonth].n) && raw(ofMonth) !== 'mar') {
      const t = soon(MONTH.get(tokens[ofMonth].n)!, d1.d);
      if (t) { x.date = t; use(i, ofMonth + 1); continue; }
    }
    const d2 = day(i + 1);
    if (MONTH.has(n) && d2 && !['mar', 'may', 'jan'].includes(raw(i))) {
      const t = soon(MONTH.get(n)!, d2.d);
      if (t) { x.date = t; use(i, i + 2); continue; }
    }
    if (d1 && (d1.ordinal || ['tareekh', 'tarikh', 'taarikh', 'tarik', 'tareek', 'taareek', 'taarik', 'tariq', 'date'].includes(raw(i + 1)))) {
      const t = d1.d >= today.getDate() ? on(today.getFullYear(), today.getMonth(), d1.d) : undefined;
      const later = t ?? on(today.getFullYear(), today.getMonth() + 1, d1.d) ?? on(today.getFullYear(), today.getMonth() + 2, d1.d);
      if (later) { x.date = later; use(i, i + (d1.ordinal ? 1 : 2)); continue; }
    }
    // "half past 5", "quarter to 6", "at 5", "noon"
    const past = { half: 30, quarter: 15 }[raw(i)];
    if (past && ['past', 'to'].includes(raw(i + 1)) && /^\d{1,2}$/.test(raw(i + 2)) && +raw(i + 2) <= 12) {
      const h = +raw(i + 2);
      x.hour = raw(i + 1) === 'past' ? h : h === 1 ? 12 : h - 1;
      x.minute = raw(i + 1) === 'past' ? past : 60 - past;
      use(i, i + 3); continue;
    }
    const at = raw(i + 1);
    if (['at', 'by', 'before', 'around'].includes(raw(i)) && /^\d{1,2}$/.test(at) && +at >= 1 && +at <= 12 && !(tokens[i + 2] && (NOT_HOUR.has(tokens[i + 2].n) || MONTH.has(tokens[i + 2].n) || TIME_MARK.has(tokens[i + 2].n)))) {
      x.hour = +at; x.minute = 0; use(i, i + 2);
      if (raw(i + 2) === 'o' && raw(i + 3) === 'clock') use(i + 2, i + 4);
      continue;
    }
    if (raw(i) === 'noon') { x.hour = 12; x.minute = 0; x.ampm = 'pm'; use(i, i + 1); }
    if (raw(i) === 'midnight') { x.exact = plus(1); use(i, i + 1); }
  }
  return x;
}

export function parseWhen(tokens: Token[], now: Date = new Date(), inTodo = false): When | null {
  const used = new Set<number>();
  const extra = inTodo ? parseExtra(tokens, now) : null;
  // (assigned inside callbacks, so declared with casts to stop TS narrowing them to null)
  let dayOffset = null as number | null;
  let weekday = null as number | null;
  let period = null as { label: string; hour: number; pm: boolean } | null;
  let hour = null as number | null, minute = 0, ampm = null as 'am' | 'pm' | null;
  let until = false;

  if (extra) {
    extra.used.forEach((i) => used.add(i));
    if (extra.exact) {
      const at = extra.exact;
      const day = Math.round((startOfDay(at).getTime() - startOfDay(now).getTime()) / 86400000);
      const clock = `${((at.getHours() + 11) % 12) + 1}:${String(at.getMinutes()).padStart(2, '0')}`;
      return { at: at.getTime(), hasTime: true, until: false, used, label: `${['aaj', 'kal', 'parso'][day] ?? ''} ${clock} baje`.trim(), labelEn: `${['today', 'tomorrow', 'day after tomorrow'][day] ?? ''} ${clock} ${at.getHours() >= 12 ? 'pm' : 'am'}`.trim() };
    }
    if (extra.hour !== undefined) { hour = extra.hour; minute = extra.minute ?? 0; ampm = extra.ampm ?? null; }
  }
  tokens.forEach((t, i) => {
    if (extra?.used.has(i)) return;
    if (DAY.has(t.n)) {
      dayOffset = DAY.get(t.n)!; used.add(i);
      if (t.raw === 'tomorrow' && tokens[i - 1]?.raw === 'after' && tokens[i - 2]?.raw === 'day') { dayOffset = 2; used.add(i - 1); used.add(i - 2); if (tokens[i - 3]?.raw === 'the') used.add(i - 3); }
    }
    else if (WEEKDAY.has(t.n)) { weekday = WEEKDAY.get(t.n)!; used.add(i); if (i > 0 && NEXT.has(tokens[i - 1].n)) used.add(i - 1); }
    else if (PERIOD.has(t.n)) { period = PERIOD.get(t.n)!; used.add(i); }
    else if (UNTIL.has(t.n) && used.size) { until = true; used.add(i); }
    const next = tokens[i + 1], prev = tokens[i - 1];
    const marked = !!next && TIME_MARK.has(next.n);
    // "6:30" is a time on its own; "6.30" only before "baje", because "12.50 rupaye" is money
    const hm = t.raw.match(/^(\d{1,2})([:.])(\d{2})$/);
    if (hm && (hm[2] === ':' || marked) && +hm[1] <= 23 && +hm[3] <= 59) {
      hour = +hm[1]; minute = +hm[3]; used.add(i);
      if (marked) { used.add(i + 1); if (next.n === 'pm' || next.n === 'am') ampm = next.n; }
      return;
    }
    const num = marked ? classifyNumberToken(t.n) : null;
    if (num?.kind === 'frac' && (num.v === 1.5 || num.v === 2.5)) { // dedh baje, dhai baje
      hour = Math.floor(num.v); minute = 30; used.add(i); used.add(i + 1);
    } else if (num?.kind === 'base' && Number.isInteger(num.v) && num.v >= 1 && num.v <= 23) {
      hour = num.v; minute = 0; used.add(i); used.add(i + 1);
      if (next.n === 'pm' || next.n === 'am') ampm = next.n as 'am' | 'pm';
      const mod = prev ? classifyNumberToken(prev.n) : null; // saade 6 = 6:30, sava 6 = 6:15, paune 6 = 5:45
      if (mod?.kind === 'mod') {
        used.add(i - 1);
        if (mod.v < 0) { hour = hour === 1 ? 12 : hour - 1; minute = 45; } else minute = mod.v * 60;
      }
    }
  });
  // "tak" right after the time
  tokens.forEach((t, i) => { if (UNTIL.has(t.n) && i > 0 && used.has(i - 1)) { until = true; used.add(i); } });

  if (dayOffset === null && weekday === null && period === null && hour === null && !extra?.date) return null;

  const base = startOfDay(now);
  let date = new Date(base);
  let dayLabel = '', dayLabelEn = '';
  if (extra?.date) {
    date = new Date(extra.date);
    dayLabel = dayLabelEn = `${date.getDate()} ${MONTHS[date.getMonth()].slice(0, 3).replace(/^./, (c) => c.toUpperCase())}`;
  } else if (dayOffset !== null) {
    date.setDate(base.getDate() + dayOffset);
    dayLabel = ['aaj', 'kal', 'parso'][dayOffset];
    dayLabelEn = ['today', 'tomorrow', 'day after tomorrow'][dayOffset];
  } else if (weekday !== null) {
    let diff = (weekday - base.getDay() + 7) % 7;
    if (diff === 0) diff = 7;
    date.setDate(base.getDate() + diff);
    const names = ['Ravivaar', 'Somvaar', 'Mangalvaar', 'Budhvaar', 'Guruvaar', 'Shukravaar', 'Shanivaar'];
    const en = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    dayLabel = names[weekday]; dayLabelEn = en[weekday];
  }

  let h: number | null = hour;
  if (h !== null) {
    const p = period as { label: string; pm: boolean } | null;
    if (ampm === 'pm' && h < 12) h += 12;
    else if (ampm === 'am' && h === 12) h = 0;
    else if (!ampm && p?.label === 'raat' && (h === 12 || h < 5)) h = h === 12 ? 24 : h + 24; // after midnight
    else if (!ampm && p && p.pm && h < (p.label === 'dopahar' ? 11 : 12)) h += 12;
    else if (!ampm && !p && h >= 1 && h <= 7) h += 12; // "6 baje" at a shop means 6 pm
  } else if (period) h = (period as { hour: number }).hour;

  if (h !== null) date.setHours(h, minute, 0, 0);
  // a bare time that has already passed today means tomorrow
  if (!extra?.date && dayOffset === null && weekday === null && h !== null && date.getTime() < now.getTime()) {
    date.setDate(date.getDate() + 1); dayLabel = 'kal'; dayLabelEn = 'tomorrow';
  }
  if (!dayLabel) { dayLabel = 'aaj'; dayLabelEn = 'today'; }

  const periodLabel = (period as { label: string } | null)?.label ?? (h !== null ? periodOf(h) : '');
  const timeStr = hour !== null ? `${((h! + 11) % 12) + 1}${minute ? ':' + String(minute).padStart(2, '0') : ''} baje` : '';
  const label = [dayLabel, periodLabel, timeStr, until ? 'tak' : ''].filter(Boolean).join(' ');
  const timeEn = hour !== null ? `${((h! + 11) % 12) + 1}${minute ? ':' + String(minute).padStart(2, '0') : ''} ${h! % 24 >= 12 ? 'pm' : 'am'}` : (period ? (period as { label: string }).label : '');
  const labelEn = [until ? 'by' : '', dayLabelEn, timeEn].filter(Boolean).join(' ');
  return { at: date.getTime(), hasTime: h !== null, until, label, labelEn, used };
}

function periodOf(h: number) {
  if (h < 12) return 'subah';
  if (h < 16) return 'dopahar';
  if (h < 20) return 'shaam';
  return 'raat';
}

const MONEY = new Set(['rupaye', 'rupay', 'rupe', 'rupee', 'rupees', 'rupiya', 'rs'].map(norm));
const validDay = (y: number, m: number, d: number) => d >= 1 && new Date(y, m, d).getMonth() === ((m % 12) + 12) % 12;

/** "21 se 24 November tak", "28 November se 2 December", "21 to 24 nov" */
export function parseDateRange(tokens: Token[], now: Date = new Date()): DateRange | null {
  for (let i = 0; i < tokens.length; i++) {
    if (!/^\d{1,2}$/.test(tokens[i].raw)) continue;
    const d1 = +tokens[i].raw;
    let j = i + 1;
    let m1: number | null = null;
    if (tokens[j] && MONTH.has(tokens[j].n)) { m1 = MONTH.get(tokens[j].n)!; j++; }
    if (!tokens[j] || !['se', 'to', 'from', 'till', '-'].includes(tokens[j].n)) continue;
    j++;
    if (!tokens[j] || !/^\d{1,2}$/.test(tokens[j].raw)) continue;
    const d2 = +tokens[j].raw; j++;
    let m2: number | null = null;
    if (tokens[j] && MONTH.has(tokens[j].n)) { m2 = MONTH.get(tokens[j].n)!; j++; }
    const until = !!tokens[j] && UNTIL.has(tokens[j].n);
    // "50 se 60 rupaye" is not a date: dates need a month or "tak"
    if ((m1 === null && m2 === null && !until) || (tokens[j] && MONEY.has(tokens[j].n))) continue;

    let year = now.getFullYear();
    let month1: number, month2: number;
    if (m1 === null && m2 === null) {
      month1 = now.getMonth();
      if (d1 < now.getDate() && d2 < now.getDate()) month1++;      // already over: next month
      month2 = d2 < d1 ? month1 + 1 : month1;
    } else {
      month2 = m2 ?? (d2 < d1 ? m1! + 1 : m1!);
      month1 = m1 ?? (d2 < d1 ? month2 - 1 : month2);
      if (month1 < now.getMonth() - 6) { year++; }
      if (month2 < month1) month2 += 12;                           // 30 December to 2 January
    }
    if (!validDay(year, month1, d1) || !validDay(year, month2, d2)) continue;
    const from = new Date(year, month1, d1);
    const to = new Date(year, month2, d2, 23, 59);
    const used = new Set<number>();
    for (let k = i; k < j; k++) used.add(k);
    if (until) used.add(j);
    const fmt = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3).replace(/^./, (c) => c.toUpperCase())}`;
    return { from: from.getTime(), to: to.getTime(), label: `${fmt(from)}–${fmt(to)}`, used };
  }
  return null;
}
