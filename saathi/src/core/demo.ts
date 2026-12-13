// Sample books, one per trade, so the app can be tried in any trade in one tap.
// Every date is counted from "now", so the sample always has something for today.
import { Booking, Customer, Income, Job, LedgerEntry, ShopData, Subscription, Task } from './types';
import { seedData } from './seed';
import { tiffinDemo } from './demoTiffin';
import { bookingCfg, jobCfg, planCfg, TradeId, tradeOf } from './trades';

const DAY = 86400000;
const NAMES: Record<TradeId, string> = {
  kirana: 'Gupta General Store', salon: 'Riya Beauty Parlour', tiffin: 'Annapurna Tiffin Services', laundry: 'Sai Laundry & Dry Clean',
  tailor: 'Sundar Tailors', tuition: 'Bright Future Classes', dairy: 'Krishna Dairy', repair: 'Ali Mobile Repair',
  bakery: "Meera's Home Bakery", homeservice: 'Raju Electricals', fitness: 'Fit Zone Gym', other: 'My Business',
};
/** The names of the samples this app no longer opens. */
export const OTHER_SAMPLES = Object.entries(NAMES).filter(([t]) => t !== 'tiffin' && t !== 'other').map(([, n]) => n);
const PEOPLE = [
  ['Priya Sharma', 'Priya'], ['Meena Iyer', 'Meena'], ['Anjali Verma', 'Anjali'], ['Neha Gupta', 'Neha'], ['Sunita Patil', 'Sunita'],
  ['Rohan Mehta', 'Rohan'], ['Amit Kulkarni', 'Amit'], ['Farah Khan', 'Farah'], ['Kavita Reddy', 'Kavita'], ['Ramesh Yadav', 'Ramesh'],
] as const;

export function demoShop(trade: TradeId, settings: ShopData['settings'], now = Date.now()): ShopData {
  if (trade === 'tiffin') return tiffinDemo(settings, now);
  const t0 = tradeOf(trade);
  // a business with no trade of its own still gets every part, in plain words
  const t = { ...t0, job: t0.modules.includes('jobs') ? jobCfg(t0) : undefined, booking: t0.modules.includes('bookings') ? bookingCfg(t0) : undefined, plan: t0.modules.includes('plans') ? planCfg(t0) : undefined };
  const base: ShopData = trade === 'kirana' || trade === 'dairy' ? seedData(now) : { ...seedData(now), customers: [], ledger: [], subscriptions: [], products: [] };
  const at = (d: number, h = 0, m = 0) => { const x = new Date(now + d * DAY); x.setHours(h, m, 0, 0); return x.getTime(); };
  const customers: Customer[] = base.customers.length ? base.customers : PEOPLE.map(([name, nick], i) => ({ id: `d${i}`, name, aliases: [nick], createdAt: now - 60 * DAY, phone: undefined }));
  const cid = (i: number) => customers[i % customers.length].id;
  const ledger: LedgerEntry[] = [...base.ledger];
  const jobs: Job[] = [];
  const bookings: Booking[] = [];
  const income: Income[] = [];
  const subscriptions: Subscription[] = [...base.subscriptions];
  const tasks: Task[] = [];
  const svc = t.services;
  let n = 0;
  const id = (p: string) => `${p}${++n}`;

  if (t.job) {
    const last = t.job.stages.length - 1;
    const sample: [number, number, number, number | undefined, number][] = [ // customer, stage, due (days), advance, days since taken
      [0, last - 1, 0, 200, 3], [1, 1, 1, undefined, 1], [2, 0, 3, 100, 0], [3, last - 1, -2, undefined, 6], [4, 1, 0, undefined, 2],
    ];
    sample.forEach(([c, stage, due0, adv, ago0], i) => {
      let due = due0, ago = ago0;
      const s = svc[i % Math.max(1, svc.length)] ?? { name: t.job!.one, price: 500 };
      const own = ({
        laundry: [['12 kapde press', 120], ['8 kapde wash and iron', 240], ['2 saree dry clean', 500], ['15 kapde press', 150], ['1 blanket', 300]],
      } as Record<string, [string, number][]>)[trade]?.[i];
      const price = own ? own[1] : s.price || 500;
      const food = trade === 'bakery';
      if (food && (i === 3 || i === 0)) { due = 0; ago = 0; } // food is not left ready for days
      const taken = at(-ago, 10);
      jobs.push({
        id: id('j'), customerId: cid(c), title: own ? own[0] : s.name, price, advance: adv ? Math.min(adv, price / 2) : adv,
        dueAt: at(due, 18), hasTime: true, stages: t.job!.stages, stage, status: 'open', createdAt: taken, source: 'app',
        log: Array.from({ length: stage + 1 }, (_, k) => ({ stage: k, at: k === stage && stage === last - 1 ? at(-Math.max(0, ago - 1), 12) : taken + k * 3600000 })),
      });
      if (adv) income.push({ id: id('i'), at: taken, amount: adv, what: `Advance: ${s.name}`, customerId: cid(c), mode: 'cash', source: 'app' });
    });
  }
  if (t.booking) {
    const list = svc.filter((s) => s.minutes) .length ? svc.filter((s) => s.minutes) : [{ name: t.booking.one, price: 0, minutes: t.booking.minutes }];
    const slots: [number, number, number, number, Booking['status']][] = [ // day, hour, minute, customer, status
      [0, 10, 0, 1, 'done'], [0, 12, 30, 2, 'booked'], [0, 16, 0, 0, 'booked'], [0, 18, 0, 3, 'booked'], [1, 11, 0, 4, 'booked'], [1, 17, 30, 5, 'booked'], [2, 15, 0, 6, 'booked'],
    ];
    slots.forEach(([d, h, m, c, status], i) => {
      const s = list[i % list.length];
      bookings.push({ id: id('b'), customerId: cid(c), service: s.name, at: at(d, h, m), minutes: s.minutes ?? t.booking!.minutes, price: s.price || undefined, status, createdAt: now - DAY, source: 'app', paid: status === 'done' ? 'paid' : undefined });
      if (status === 'done' && s.price) income.push({ id: id('i'), at: at(d, h, m + 30), amount: s.price, what: s.name, customerId: cid(c), mode: 'upi', source: 'app' });
    });
    // a regular who has stopped coming: three visits about 4 weeks apart, the last one 2 months ago
    [-120, -92, -63].forEach((d) => bookings.push({ id: id('b'), customerId: cid(7), service: list[0].name, at: at(d, 11), minutes: list[0].minutes ?? 30, price: list[0].price || undefined, status: 'done', createdAt: now + d * DAY, source: 'app', paid: 'paid' }));
  }
  if (t.plan && trade !== 'kirana' && trade !== 'dairy') {
    const monthly = t.plan.unit === 'month';
    const rate = svc[0]?.price ?? 100;
    [0, 1, 2, 5, 8].forEach((c, i) => subscriptions.push({
      id: id('sub'), customerId: cid(c), item: svc[0]?.name ?? t.plan!.one, schedule: '', repeat: monthly ? 'monthly' : 'daily', qty: 1, unit: monthly ? undefined : undefined,
      start: monthly ? at(-40 + i, 0) : at(-20, 0), rate, pauses: i === 2 ? [{ id: id('p'), from: at(0), to: at(1), source: 'app' }] : [], createdAt: now - 40 * DAY, source: 'app',
    }));
  }
  if (trade === 'dairy') {
    subscriptions.push(
      { id: id('sub'), customerId: 'c2', item: 'Doodh', schedule: '', repeat: 'daily', qty: 1, unit: 'litre', start: at(-30), rate: 60, pauses: [], createdAt: now - 30 * DAY, source: 'app' },
      { id: id('sub'), customerId: 'c3', item: 'Akhbaar', schedule: '', repeat: 'daily', qty: 1, start: at(-30), rate: 8, pauses: [], createdAt: now - 30 * DAY, source: 'app' },
    );
  }
  // the last six days' takings, so the week has a shape
  const typical = Math.max(300, (svc[0]?.price ?? 300) * (trade === 'laundry' ? 8 : 3));
  [0.6, 1.1, 0.8, 1.4, 0.5, 1.2].forEach((f, i) => {
    const d = -(6 - i);
    const amt = Math.round((typical * f) / 10) * 10;
    income.push({ id: id('i'), at: at(d, 11), amount: Math.round(amt * 0.6 / 10) * 10, what: svc[0]?.name ?? 'Sale', customerId: cid(i + 1), mode: 'upi', source: 'app' });
    income.push({ id: id('i'), at: at(d, 17), amount: Math.round(amt * 0.4 / 10) * 10, what: svc[1]?.name ?? svc[0]?.name ?? 'Sale', customerId: cid(i + 3), mode: 'cash', source: 'app' });
  });
  // khata: a few people who owe, one of them for a long time
  if (trade !== 'kirana' && trade !== 'dairy') {
    [[2, 650, 45], [4, 1200, 12], [6, 300, 4]].forEach(([c, amt, ago]) => ledger.push({ id: id('e'), ts: now - ago * DAY, customerId: cid(c), kind: 'credit', delta: amt, item: svc[0]?.name, source: 'app' }));
    ledger.push({ id: id('e'), ts: at(0, 9, 30), customerId: cid(4), kind: 'payment', delta: -500, mode: 'upi', source: 'app' });
  }
  tasks.push(
    { id: id('t'), kind: 'reminder', text: 'Send payment reminders on WhatsApp', dueAt: at(0, 17), hasTime: true, createdAt: now - DAY, status: 'open', source: 'app' },
    { id: id('t'), kind: 'reminder', text: `Call ${customers[4].name.split(' ')[0]} back`, customerId: cid(4), dueAt: at(1, 11), hasTime: true, createdAt: now - DAY, status: 'open', source: 'app' },
  );
  return {
    ...base, customers, ledger, jobs, bookings, income, subscriptions, tasks: [...base.tasks, ...tasks],
    profile: { trade, name: NAMES[trade], setUp: true }, settings,
  };
}
