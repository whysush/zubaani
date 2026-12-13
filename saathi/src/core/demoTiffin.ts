// The sample tiffin business: Annapurna Tiffin Services. Every date counts from "now". The past four weeks were
// delivered with the same function the app uses, so each meal has its own line in the khata and the dues add up.
import { dueOn } from './deliveries';
import { EXAMPLE_MENU } from './menu';
import { seedData } from './seed';
import { addDays, applyMeal, DAY, itemFor, Meal } from './tiffin';
import { Customer, LedgerEntry, ShopData, Subscription, Task } from './types';

// Made-up people at made-up addresses. No Indian mobile starts with 5, so the WhatsApp buttons can never reach a
// stranger from the sample: without a usable number they open WhatsApp and let the owner choose the contact.
const PEOPLE: (Pick<Customer, 'id' | 'name'> & Partial<Customer>)[] = [
  { id: 't1', name: 'Neha Sharma', flat: '204', building: 'Shanti Apartments', place: 'Tulsi Lane', landmark: 'Opposite Anand Medical', phone: '+91 55501 00101', diet: 'nonveg', vegDays: [2, 4, 6], prefs: ['less spicy'] },
  { id: 't2', name: 'Rohit Verma', flat: 'C-9', building: 'Green View', place: 'Station Road', landmark: 'Behind City Library', phone: '+91 55501 00102', diet: 'nonveg' },
  { id: 't3', name: 'Priya Nair', flat: '501', building: 'Lake Residency', place: 'Lakeside Road', landmark: 'Near Boat Club gate', phone: '+91 55501 00103', diet: 'jain' },
  { id: 't4', name: 'Amit Kulkarni', aliases: ['Kulkarni ji'], flat: '110', building: 'Shanti Apartments', place: 'Tulsi Lane', landmark: 'Opposite Anand Medical', phone: '+91 55501 00104', diet: 'veg', prefs: ['extra roti'] },
  { id: 't5', name: 'Sunita Patil', aliases: ['Patil madam'], building: 'Sunrise Office Park', place: 'Market Road', landmark: 'Leave at reception', phone: '+91 55501 00105', diet: 'veg', fastDays: [4], fastFood: 'fasting', prefs: ['no rice'] },
  { id: 't6', name: 'Farah Khan', flat: '3', building: 'Rose Villa', place: 'Garden Lane', landmark: 'Next to Little Stars School', phone: '+91 55501 00106', diet: 'nonveg', prefs: ['peanut allergy'] },
  { id: 't7', name: 'Vikram Rao', aliases: ['Rao ji'], flat: 'A-7', building: 'Green View', place: 'Station Road', landmark: 'Behind City Library', phone: '+91 55501 00107', diet: 'veg', prefs: ['less oil'] },
];
/** A sample opened before its customers had contact details gets them now. What the owner has filled in stays. */
export const withContacts = (d: ShopData): ShopData => ({ ...d, profile: d.profile && !d.profile.menu ? { ...d.profile, menu: EXAMPLE_MENU } : d.profile, customers: d.customers.map((c) => {
  const p = PEOPLE.find((x) => x.id === c.id && x.name === c.name);
  if (!p || c.phone || c.place || c.landmark) return c;
  return { ...c, place: p.place, landmark: p.landmark, phone: p.phone, building: c.building === 'State Bank, MG Road' ? p.building : c.building, aliases: c.aliases.length ? c.aliases : p.aliases ?? [] };
}) });
// who, meal, price, then: Monday to Friday only
const PLANS: [string, Meal, number, boolean?][] = [['t1', 'lunch', 100], ['t2', 'lunch', 100], ['t3', 'lunch', 100], ['t3', 'dinner', 110], ['t4', 'dinner', 110], ['t5', 'lunch', 90, true], ['t6', 'lunch', 100], ['t7', 'lunch', 100], ['t7', 'dinner', 110]];
const PAID: [string, number, number, 'upi' | 'cash'][] = [['t1', 14, 1400, 'upi'], ['t2', 12, 1000, 'cash'], ['t3', 10, 3500, 'upi'], ['t4', 13, 1390, 'upi'], ['t5', 8, 1000, 'cash'], ['t6', 5, 2500, 'upi'], ['t7', 2, 5000, 'upi'], ['t2', 1, 600, 'upi']];

export function tiffinDemo(settings: ShopData['settings'], now = Date.now()): ShopData {
  const from = addDays(now, -27), day = (n: number) => addDays(now, n);
  const customers: Customer[] = PEOPLE.map((p) => ({ aliases: [], ...p, createdAt: from }));
  const subscriptions: Subscription[] = PLANS.map(([customerId, meal, rate, week], i) => ({
    id: `p${i + 1}`, customerId, meal, item: itemFor(meal), schedule: '', repeat: week ? 'weekly' : 'daily', days: week ? [1, 2, 3, 4, 5] : undefined, qty: 1, start: from, rate, terms: week ? 'weekly' : 'monthly', createdAt: from, source: 'app',
    pauses: customerId === 't6' ? [{ id: 'z1', from: day(-1), to: day(2) - 1, source: 'app' }] : customerId === 't1' ? [{ id: 'z2', from: day(-12), to: day(-9) - 1, source: 'app' }] : [],
    until: customerId === 't7' ? day(3) : undefined,
  }));
  let s: ShopData = { ...seedData(now), customers, ledger: [], subscriptions, products: [], suppliers: [], tasks: [] };
  for (let d = from; d < day(0); d = addDays(d, 1)) for (const p of subscriptions) if (dueOn(p, d)) {
    if (p.id === 'p5' && d === day(-1)) continue; // nobody marked Amit's dinner yesterday: it waits in the backlog
    const missed = p.id === 'p2' && d === day(-6); // one lunch Rohit did not get, and was not charged for
    s = applyMeal(s, { subId: p.id, day: d, to: missed ? 'skipped' : 'done', id: `h${p.id}${d}`, at: d + (p.meal === 'dinner' ? 20 : 13) * 3600000, source: 'app' });
  }
  const pay: LedgerEntry[] = PAID.map(([customerId, ago, amount, mode], i) => ({ id: `y${i}`, ts: day(-ago) + 18 * 3600000, customerId, kind: 'payment', delta: -amount, mode, source: 'app' }));
  pay.push({ id: 'y9', ts: Math.min(now, day(0) + 9 * 3600000), customerId: 't3', kind: 'payment', delta: -800, mode: 'upi', source: 'app' });
  const tasks: Task[] = [
    { id: 'k1', kind: 'reminder', text: 'Send next week’s menu on WhatsApp', dueAt: day(0) + 18 * 3600000, hasTime: true, createdAt: now - DAY, status: 'open', source: 'app' },
    { id: 'k2', kind: 'reminder', text: 'Ask Vikram about renewing the plan', customerId: 't7', dueAt: day(1) + 11 * 3600000, hasTime: true, createdAt: now - DAY, status: 'open', source: 'app' },
    { id: 'k3', kind: 'reminder', text: 'Check with Farah that lunch starts again', customerId: 't6', dueAt: day(1) + 17 * 3600000, hasTime: true, createdAt: now - DAY, status: 'open', source: 'app' },
  ];
  return {
    ...s, ledger: [...s.ledger, ...pay].sort((a, b) => a.ts - b.ts), jobs: [], bookings: [], income: [], tasks,
    profile: { trade: 'tiffin', name: 'Annapurna Tiffin Services', setUp: true, services: [{ name: 'Lunch tiffin', price: 100 }, { name: 'Dinner tiffin', price: 110 }], menu: EXAMPLE_MENU }, settings,
  };
}
