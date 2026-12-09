// Festival forecasting: which festivals are coming, and what a kirana shop usually needs more of.
//
// Dates: Government of India, Department of Personnel and Training, "Holidays to be observed in
// Central Government Offices", O.M. F.No.12/2/2023-JCA dated 03.07.2025 (for 2026) and 16.07.2026
// (for 2027), Annexure I (gazetted) and Annexure II (restricted). Only festivals that change what
// a grocery sells are kept. Id, Muharram and Milad-un-Nabi depend on the moon being sighted (O.M.
// para 5.1), so they are marked tentative and may move by a day.
//
// Nothing here creates an order. A suggestion is only ever added to the order list by a tap.
import type { LedgerEntry, OrderItem, Purchase } from './types';
import { normalizeName } from './match';

export type Region = 'all' | 'north' | 'south' | 'east' | 'west';
export const REGIONS: Region[] = ['all', 'north', 'south', 'east', 'west'];

export interface Festival {
  key: string;            // the same festival in every year ("diwali")
  name: string;
  date: string;           // YYYY-MM-DD, India time
  tentative?: boolean;    // depends on the moon: may move by a day
  regions: Region[];      // where it is widely kept ('all' = across India)
  source: string;
}

const OM26 = 'DoPT O.M. 03.07.2025, holidays 2026';
const OM27 = 'DoPT O.M. 16.07.2026, holidays 2027';
const A1 = 'Annexure I', A2 = 'Annexure II';

const ROWS: [string, string, string, Region[], string, boolean?][] = [
  // key, name, date, regions, source, tentative
  ['christmas', 'Christmas', '2026-12-25', ['all'], `${OM26}, ${A1}`],
  ['newyear', "New Year's Day", '2027-01-01', ['all'], `${OM27}, ${A2}`],
  ['sankranti', 'Makar Sankranti / Magha Bihu', '2027-01-14', ['north', 'west', 'east'], `${OM27}, ${A2}`],
  ['pongal', 'Pongal', '2027-01-15', ['south'], `${OM27}, ${A2}`],
  ['basant', 'Basant Panchami', '2027-02-11', ['north', 'east'], `${OM27}, ${A2}`],
  ['shivratri', 'Maha Shivratri', '2027-03-06', ['all'], `${OM27}, ${A2}`],
  ['eid_fitr', 'Id-ul-Fitr', '2027-03-10', ['all'], `${OM27}, ${A1}`, true],
  ['holi', 'Holi', '2027-03-23', ['north', 'west', 'east'], `${OM27}, ${A1}`],
  ['ugadi', 'Ugadi / Gudi Padwa / Navratri begins', '2027-04-07', ['west', 'south', 'north'], `${OM27}, ${A2}`],
  ['vaisakhi', 'Vaisakhi / Vishu / Tamil New Year', '2027-04-14', ['north', 'south'], `${OM27}, ${A2}`],
  ['bihu', 'Bahag Bihu / Poila Boishakh', '2027-04-15', ['east'], `${OM27}, ${A2}`],
  ['eid_zuha', 'Id-ul-Zuha (Bakrid)', '2027-05-17', ['all'], `${OM27}, ${A1}`, true],
  ['muharram', 'Muharram', '2027-06-16', ['all'], `${OM27}, ${A1}`, true],
  ['rakhi', 'Raksha Bandhan', '2027-08-17', ['north', 'west', 'east'], `${OM27}, ${A2}`],
  ['janmashtami', 'Janmashtami', '2027-08-25', ['all'], `${OM27}, ${A1}`],
  ['ganesh', 'Ganesh Chaturthi', '2027-09-04', ['west', 'south'], `${OM27}, ${A2}`],
  ['onam', 'Onam', '2027-09-12', ['south'], `${OM27}, ${A2}`],
  ['durga', 'Durga Puja (Saptami)', '2027-10-06', ['east'], `${OM27}, ${A2}`],
  ['dussehra', 'Dussehra', '2027-10-09', ['all'], `${OM27}, ${A1}`],
  ['karwa', 'Karwa Chauth', '2027-10-18', ['north'], `${OM27}, ${A2}`],
  ['diwali', 'Diwali', '2027-10-29', ['all'], `${OM27}, ${A1}`],
  ['bhaidooj', 'Bhai Dooj', '2027-10-31', ['north', 'west'], `${OM27}, ${A2}`],
  ['chhath', 'Chhath Puja', '2027-11-04', ['east', 'north'], `${OM27}, ${A2}`],
  ['christmas', 'Christmas', '2027-12-25', ['all'], `${OM27}, ${A1}`],
  // last year's dates: only used to look at the shop's own records from then
  ['holi', 'Holi', '2026-03-04', ['north', 'west', 'east'], `${OM26}, ${A1}`],
  ['eid_fitr', 'Id-ul-Fitr', '2026-03-21', ['all'], `${OM26}, ${A1}`, true],
  ['ugadi', 'Ugadi / Gudi Padwa / Navratri begins', '2026-03-19', ['west', 'south', 'north'], `${OM26}, ${A2}`],
  ['eid_zuha', 'Id-ul-Zuha (Bakrid)', '2026-05-27', ['all'], `${OM26}, ${A1}`, true],
  ['rakhi', 'Raksha Bandhan', '2026-08-28', ['north', 'west', 'east'], `${OM26}, ${A2}`],
  ['onam', 'Onam', '2026-08-26', ['south'], `${OM26}, ${A2}`],
  ['janmashtami', 'Janmashtami', '2026-09-04', ['all'], `${OM26}, ${A1}`],
  ['ganesh', 'Ganesh Chaturthi', '2026-09-14', ['west', 'south'], `${OM26}, ${A2}`],
  ['durga', 'Durga Puja (Saptami)', '2026-10-18', ['east'], `${OM26}, ${A2}`],
  ['dussehra', 'Dussehra', '2026-10-20', ['all'], `${OM26}, ${A1}`],
  ['karwa', 'Karwa Chauth', '2026-10-29', ['north'], `${OM26}, ${A2}`],
  ['diwali', 'Diwali', '2026-11-08', ['all'], `${OM26}, ${A1}`],
  ['bhaidooj', 'Bhai Dooj', '2026-11-11', ['north', 'west'], `${OM26}, ${A2}`],
  ['chhath', 'Chhath Puja', '2026-11-15', ['east', 'north'], `${OM26}, ${A2}`],
  ['sankranti', 'Makar Sankranti / Magha Bihu', '2026-01-14', ['north', 'west', 'east'], `${OM26}, ${A2}`],
  ['pongal', 'Pongal', '2026-01-14', ['south'], `${OM26}, ${A2}`],
  ['shivratri', 'Maha Shivratri', '2026-02-15', ['all'], `${OM26}, ${A2}`],
  ['basant', 'Basant Panchami', '2026-01-23', ['north', 'east'], `${OM26}, ${A2}`],
  ['vaisakhi', 'Vaisakhi / Vishu / Tamil New Year', '2026-04-14', ['north', 'south'], `${OM26}, ${A2}`],
  ['bihu', 'Bahag Bihu / Poila Boishakh', '2026-04-15', ['east'], `${OM26}, ${A2}`],
  ['muharram', 'Muharram', '2026-06-26', ['all'], `${OM26}, ${A1}`, true],
  ['newyear', "New Year's Day", '2026-01-01', ['all'], `${OM26}, ${A2}`],
];

export const FESTIVALS: Festival[] = ROWS.map(([key, name, date, regions, source, tentative]) => ({ key, name, date, regions, source, ...(tentative ? { tentative } : {}) }))
  .sort((a, b) => a.date.localeCompare(b.date));

/** What a shop usually stocks up on. The shopkeeper can change any of these (Settings → festivals). */
export const DEFAULT_ITEMS: Record<string, string[]> = {
  christmas: ['Cake', 'Chocolate', 'Biscuits', 'Candles'],
  newyear: ['Cold drink', 'Chips', 'Cake'],
  sankranti: ['Til', 'Gud', 'Peanuts', 'Poha'],
  pongal: ['Rice', 'Gud', 'Moong dal', 'Ghee', 'Cashew'],
  basant: ['Besan', 'Kesar', 'Yellow sweets'],
  shivratri: ['Milk', 'Sabudana', 'Fruits', 'Makhana'],
  eid_fitr: ['Sevaiyan', 'Dates', 'Dry fruits', 'Milk', 'Sugar'],
  holi: ['Colours', 'Maida', 'Sugar', 'Ghee', 'Milk', 'Cold drink'],
  ugadi: ['Gud', 'Sabudana', 'Kuttu atta', 'Sendha namak'],
  vaisakhi: ['Atta', 'Ghee', 'Sugar'],
  bihu: ['Rice', 'Gud', 'Til', 'Coconut'],
  eid_zuha: ['Rice', 'Oil', 'Spices', 'Sevaiyan', 'Dry fruits'],
  muharram: ['Milk', 'Sugar', 'Rice'],
  rakhi: ['Sweets', 'Chocolate', 'Dry fruits'],
  janmashtami: ['Makhana', 'Milk', 'Butter', 'Sabudana'],
  ganesh: ['Coconut', 'Gud', 'Rice flour', 'Ghee', 'Agarbatti'],
  onam: ['Rice', 'Coconut oil', 'Banana chips', 'Gud'],
  durga: ['Rice', 'Oil', 'Sweets', 'Agarbatti'],
  dussehra: ['Sweets', 'Dry fruits', 'Oil'],
  karwa: ['Dry fruits', 'Sweets', 'Mathri'],
  diwali: ['Dry fruits', 'Sweets', 'Ghee', 'Oil', 'Diya', 'Candles', 'Sugar'],
  bhaidooj: ['Sweets', 'Dry fruits'],
  chhath: ['Atta', 'Gud', 'Ghee', 'Fruits', 'Sugarcane'],
};

export interface FestivalSettings {
  region?: Region;
  items?: Record<string, string[]>;   // the shopkeeper's own list per festival
  dismissed?: string[];               // "diwali@2027-10-29": not shown again for that year
  snoozed?: Record<string, number>;   // until when
}

/** India time, as a date: "2026-12-10". */
export function istDate(ms: number): string {
  return new Date(ms + 5.5 * 3600e3).toISOString().slice(0, 10);
}
const dayMs = 86400e3;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / dayMs);

export const festivalId = (f: Festival) => `${f.key}@${f.date}`;
export const itemsFor = (key: string, s: FestivalSettings = {}) => s.items?.[key] ?? DEFAULT_ITEMS[key] ?? [];

/** Festivals in the next `days` days for this region, soonest first. */
export function upcoming(now: number, region: Region = 'all', days = 30): (Festival & { daysLeft: number })[] {
  const today = istDate(now);
  return FESTIVALS
    .map((f) => ({ ...f, daysLeft: daysBetween(today, f.date) }))
    .filter((f) => f.daysLeft >= 0 && f.daysLeft <= days && (region === 'all' || f.regions.includes('all') || f.regions.includes(region)));
}

/** The same festival's date last time, if it is in the calendar. */
export function previous(f: Festival): Festival | undefined {
  return FESTIVALS.filter((x) => x.key === f.key && x.date < f.date).at(-1);
}

export interface Suggestion {
  item: string;
  basis: 'history' | 'seasonal';
  before?: number;   // history: how many times it was bought/sold in the weeks before last time
  usual?: number;    // history: how many times in the same number of weeks, usually
}
export interface Forecast extends Festival { id: string; daysLeft: number; suggestions: Suggestion[]; onList: string[] }

/** Records needed before the shop's own history is trusted over the general list. */
export const MIN_BEFORE = 3;
export const MIN_RATIO = 1.5;
const WINDOW_DAYS = 21;

interface History { purchases?: Purchase[]; ledger?: LedgerEntry[]; orders?: OrderItem[] }

/** Every time an item was bought for the shop, put on the order list, or written in a khata. */
function sightings(h: History): { key: string; at: number }[] {
  const out: { key: string; at: number }[] = [];
  for (const p of h.purchases ?? []) if (!p.cancelled) out.push({ key: normalizeName(p.item), at: p.at });
  for (const o of h.orders ?? []) if (o.status !== 'cancelled') out.push({ key: normalizeName(o.item), at: o.createdAt });
  for (const e of h.ledger ?? []) {
    if (e.kind !== 'credit') continue;
    for (const l of e.items ?? []) out.push({ key: normalizeName(l.name), at: e.ts });
    if (!e.items && e.item) for (const w of e.item.split(/,\s*/)) out.push({ key: normalizeName(w), at: e.ts });
  }
  return out;
}
const sameItem = (a: string, b: string) => a === b || a.split(' ').includes(b) || b.split(' ').includes(a);

/**
 * What to stock for each festival coming up. An item counts as "from your shop's history" only
 * when it was seen at least MIN_BEFORE times in the 3 weeks before the festival last time, and at
 * least MIN_RATIO times as often as usual. Otherwise it is a general seasonal suggestion, and is
 * labelled so.
 */
export function festivalForecast(h: History, now: number, s: FestivalSettings = {}, days = 30): Forecast[] {
  const seen = sightings(h);
  const open = (h.orders ?? []).filter((o) => o.status === 'open').map((o) => normalizeName(o.item));
  return upcoming(now, s.region ?? 'all', days)
    .filter((f) => !s.dismissed?.includes(festivalId(f)) && !((s.snoozed?.[festivalId(f)] ?? 0) > now))
    .map((f) => {
      const last = previous(f);
      const suggestions = itemsFor(f.key, s).map((item): Suggestion => {
        if (!last) return { item, basis: 'seasonal' };
        const key = normalizeName(item);
        const end = Date.parse(last.date) + dayMs, start = end - WINDOW_DAYS * dayMs;
        const mine = seen.filter((x) => sameItem(x.key, key));
        const before = mine.filter((x) => x.at >= start && x.at < end).length;
        // the usual rate: every other day on record, scaled to 3 weeks
        const others = mine.filter((x) => x.at < start || x.at >= end);
        const span = seen.length ? Math.max(WINDOW_DAYS, (now - Math.min(...seen.map((x) => x.at))) / dayMs - WINDOW_DAYS) : WINDOW_DAYS;
        const usual = Math.round((others.length / span) * WINDOW_DAYS * 10) / 10;
        if (before >= MIN_BEFORE && before >= MIN_RATIO * Math.max(usual, 1)) return { item, basis: 'history', before, usual };
        return { item, basis: 'seasonal' };
      }).sort((a, b) => (a.basis === b.basis ? 0 : a.basis === 'history' ? -1 : 1));
      return { ...f, id: festivalId(f), suggestions, onList: suggestions.filter((x) => open.some((o) => sameItem(o, normalizeName(x.item)))).map((x) => x.item) };
    });
}
