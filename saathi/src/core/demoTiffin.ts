// The sample tiffin business: Annapurna Tiffin Services. Every date counts from "now". The past four weeks were
// delivered with the same function the app uses, so each meal has its own line in the khata and the dues add up.
import { dueOn } from './deliveries';
import { seedData } from './seed';
import { addDays, applyMeal, DAY, itemFor, Meal } from './tiffin';
import { Customer, LedgerEntry, ShopData, Subscription, Task } from './types';

const PEOPLE: [id: string, name: string, address: string, flat: string, eats: Partial<Customer>][] = [
  ['t1', 'Neha Sharma', 'Shanti Apartments', '204', { diet: 'nonveg', vegDays: [2, 4, 6], prefs: ['less spicy'] }], ['t2', 'Rohit Verma', 'Green View', 'C-9', { diet: 'nonveg' }], ['t3', 'Priya Nair', 'Lake Residency', '501', { diet: 'jain' }],
  ['t4', 'Amit Kulkarni', 'Shanti Apartments', '110', { diet: 'veg', prefs: ['extra roti'] }], ['t5', 'Sunita Patil', 'State Bank, MG Road', '', { diet: 'veg', fastDays: [4], fastFood: 'fasting', prefs: ['no rice'] }], ['t6', 'Farah Khan', 'Rose Villa', '3', { diet: 'nonveg', prefs: ['peanut allergy'] }], ['t7', 'Vikram Rao', 'Green View', 'A-7', { diet: 'veg' }],
];
// who, meal, price, then: Monday to Friday only
const PLANS: [string, Meal, number, boolean?][] = [['t1', 'lunch', 100], ['t2', 'lunch', 100], ['t3', 'lunch', 100], ['t3', 'dinner', 110], ['t4', 'dinner', 110], ['t5', 'lunch', 90, true], ['t6', 'lunch', 100], ['t7', 'lunch', 100], ['t7', 'dinner', 110]];
const PAID: [string, number, number, 'upi' | 'cash'][] = [['t1', 14, 1400, 'upi'], ['t2', 12, 1000, 'cash'], ['t3', 10, 3500, 'upi'], ['t4', 13, 1390, 'upi'], ['t5', 8, 1000, 'cash'], ['t6', 5, 2500, 'upi'], ['t7', 2, 5000, 'upi'], ['t2', 1, 600, 'upi']];

export function tiffinDemo(settings: ShopData['settings'], now = Date.now()): ShopData {
  const from = addDays(now, -27), day = (n: number) => addDays(now, n);
  const customers: Customer[] = PEOPLE.map(([id, name, building, flat, eats]) => ({ id, name, aliases: [], building, flat: flat || undefined, ...eats, createdAt: from }));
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
    { id: 'k2', kind: 'reminder', text: 'Ask Vikram about renewing the plan', dueAt: day(1) + 11 * 3600000, hasTime: true, createdAt: now - DAY, status: 'open', source: 'app' },
  ];
  return {
    ...s, ledger: [...s.ledger, ...pay].sort((a, b) => a.ts - b.ts), jobs: [], bookings: [], income: [], tasks,
    profile: { trade: 'tiffin', name: 'Annapurna Tiffin Services', setUp: true, services: [{ name: 'Lunch tiffin', price: 100 }, { name: 'Dinner tiffin', price: 110 }] }, settings,
  };
}
