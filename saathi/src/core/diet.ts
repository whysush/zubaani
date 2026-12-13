// What a person eats, and on which days that changes: veg, non-veg, Jain; "veg on Tuesday and Saturday"; upvaas.
// An upvaas day is either no tiffin at all (the plan leaves the day out) or fasting food (cooked apart, still counted).
import { Customer, Subscription } from './types';

export type Diet = NonNullable<Customer['diet']>;
export type DayDiet = Diet | 'fast';
export const DIET_NAME: Record<DayDiet, string> = { veg: 'Veg', nonveg: 'Non-veg', jain: 'Jain', fast: 'Upvaas food' };
export const WEEK = [1, 2, 3, 4, 5, 6, 0];
export const DAY_NAME = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
type Eats = Pick<Customer, 'diet' | 'vegDays' | 'fastDays' | 'fastFood'>;

/** What goes into this person's tiffin on that day. */
export function dietOn(c: Eats, at: number): DayDiet | undefined {
  const d = new Date(at).getDay();
  if (c.fastDays?.includes(d) && c.fastFood === 'fasting') return 'fast';
  if (c.diet === 'nonveg' && c.vegDays?.includes(d)) return 'veg';
  return c.diet;
}
/** Days with no tiffin because of the fast. */
export const fastOff = (c: Eats) => (c.fastFood === 'none' ? c.fastDays ?? [] : []);
/** A plan's days with the fasting days left out. `undefined` is every day. */
export function daysFor(days: number[] | undefined, c: Eats): number[] | undefined {
  const off = fastOff(c);
  return off.length ? (days?.length ? days : [0, 1, 2, 3, 4, 5, 6]).filter((d) => !off.includes(d)) : days;
}
/** A running plan after the fasting days changed: days the old fast had taken out come back. */
export const onDays = (s: Subscription, c: Eats, old: Eats = {}): Partial<Subscription> => { const d = daysFor(s.repeat === 'weekly' ? [...new Set([...(s.days ?? []), ...fastOff(old)])] : undefined, c); return d && d.length < 7 ? { repeat: 'weekly', days: d, every: undefined } : { repeat: 'daily', days: undefined }; };
export const dayList = (d?: number[]) => WEEK.filter((x) => d?.includes(x)).map((x) => DAY_NAME[x]).join(', ');
/** "Non-veg, veg on Tue, Sat; upvaas Thu (no tiffin)". */
export function dietText(c: Eats): string {
  return [c.diet ? DIET_NAME[c.diet] : '', c.diet === 'nonveg' && c.vegDays?.length ? `veg on ${dayList(c.vegDays)}` : '', c.fastDays?.length ? `upvaas ${dayList(c.fastDays)}${c.fastFood ? ` (${c.fastFood === 'fasting' ? 'fasting food' : 'no tiffin'})` : ''}` : ''].filter(Boolean).join(' · ');
}
/** "3 veg · 1 non-veg · 1 Jain", for the people who have said what they eat. */
export function dietSplit(rows: { customer: Eats; qty: number }[], at: number): string {
  const n = new Map<DayDiet, number>();
  for (const r of rows) { const k = dietOn(r.customer, at); if (k) n.set(k, (n.get(k) ?? 0) + r.qty); }
  return (['veg', 'nonveg', 'jain', 'fast'] as DayDiet[]).filter((k) => n.has(k)).map((k) => `${n.get(k)} ${k === 'jain' ? 'Jain' : DIET_NAME[k].toLowerCase()}`).join(' · ');
}
