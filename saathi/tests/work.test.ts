// Orders and bookings by voice, for every trade (src/core/work.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialEngine, EngineState, Effect, Reply } from '../src/core/engine';
import { saathiStep, WorkCtx, dayOf, brief, clashes } from '../src/core/work';
import { applyOne, emptyShop } from '../src/store';
import { seedData } from '../src/core/seed';
import { ShopData } from '../src/core/types';
import { TradeId, detectTrade } from '../src/core/trades';

const NOW = new Date(2026, 11, 10, 9, 0); // Thursday 10 December 2026, 9 am

function shop(trade: TradeId): ShopData {
  const s = emptyShop({ ...seedData().settings, lang: 'en' });
  return { ...s, profile: { trade, setUp: true }, customers: [
    { id: 'riya', name: 'Riya Kapoor', aliases: ['Riya'], createdAt: 0 },
    { id: 'priya', name: 'Priya', aliases: [], createdAt: 0 },
    { id: 'meena', name: 'Meena', aliases: [], createdAt: 0 },
    { id: 'sharma', name: 'Sharma ji', aliases: [], createdAt: 0 },
  ] };
}

function chat(s: ShopData, ...lines: string[]) {
  let state: EngineState = initialEngine('en');
  const replies: Reply[] = [];
  const effects: Effect[] = [];
  for (const l of lines) {
    const ctx: WorkCtx = { ...s, locked: false, lockedBalance: false, preferred: 'en', now: NOW };
    const r = saathiStep(state, { kind: 'text', text: l, source: 'console', via: 'typed' }, ctx);
    for (const e of r.effects) s = applyOne(s, e);
    effects.push(...r.effects);
    state = r.state;
    replies.push(r.reply);
  }
  return { s, replies, effects, last: replies[replies.length - 1], state };
}

test('tailor: a new order with price, advance and due date is read back, then saved on yes', () => {
  const r = chat(shop('tailor'), 'Riya ka blouse 450 advance 200 Monday tak');
  assert.equal(r.last.tone, 'confirm');
  assert.match(r.last.en, /Riya Kapoor.*Blouse.*₹450.*advance ₹200.*Ready by Mon/);
  assert.equal(r.effects.length, 0, 'nothing is saved before yes');
  const y = chat(shop('tailor'), 'Riya ka blouse 450 advance 200 Monday tak', 'haan');
  const job = y.s.jobs![0];
  assert.equal(job.customerId, 'riya');
  assert.equal(job.price, 450);
  assert.equal(job.advance, 200);
  assert.equal(new Date(job.dueAt!).getDay(), 1);
  assert.equal(y.s.income![0].amount, 200, 'the advance is money in');
});

test('laundry: "12 kapde press" counts pieces and prices them from the price list', () => {
  const r = chat(shop('laundry'), 'Sharma ji ke 12 kapde press kal shaam tak', 'haan');
  const job = r.s.jobs![0];
  assert.equal(job.qty, 12);
  assert.equal(job.price, 120);
  assert.equal(job.customerId, 'sharma');
  assert.ok(job.hasTime);
});

test('ready, then handed over with the balance paid in cash', () => {
  let r = chat(shop('tailor'), 'Riya ka blouse 450 advance 200 Monday tak', 'haan');
  // no money moves, so it is saved at once (with Undo), never a second question
  r = chat(r.s, 'Riya ka blouse ready');
  assert.match(r.last.en, /Ready\./);
  assert.ok(r.last.savedIds?.length, 'can be undone');
  assert.equal(r.s.jobs![0].stages[r.s.jobs![0].stage], 'Ready');
  assert.ok(r.last.chips?.some((c) => c.value.startsWith('#wa:')), 'offers the WhatsApp message');
  r = chat(r.s, 'Riya ka blouse de diya');
  assert.match(r.last.en, /handed over.*₹250 to take/);
  r = chat(r.s, 'Riya ka blouse de diya', 'cash');
  assert.equal(r.s.jobs![0].status, 'done');
  assert.equal(r.s.income!.reduce((t, x) => t + x.amount, 0), 450);
});

test('handed over and put on khata: the balance becomes a khata entry', () => {
  let r = chat(shop('repair'), 'Ramesh ka phone screen 1500 kal shaam tak', 'haan');
  assert.equal(r.s.customers.find((c) => c.id === r.s.jobs![0].customerId)?.name, 'Ramesh', 'a new name becomes a customer');
  r = chat(r.s, 'Ramesh ka phone de diya', 'khata');
  assert.equal(r.s.ledger.length, 1);
  assert.equal(r.s.ledger[0].delta, 1500);
  assert.equal(r.s.ledger[0].kind, 'credit');
});

test('"de diye" with an amount is still a khata payment, not a handover', () => {
  let r = chat(shop('tailor'), 'Riya ka blouse 450 Friday tak', 'haan');
  r = chat(r.s, 'Riya ne 200 de diye');
  assert.notEqual(r.state.work?.d.k, 'settle');
});

test('salon: a booking with a time, the service price, and a clash warning', () => {
  let r = chat(shop('salon'), 'Priya kal 4 baje facial');
  assert.match(r.last.en, /Facial for Priya, tomorrow, 4:00 pm\. ₹800/);
  r = chat(shop('salon'), 'Priya kal 4 baje facial', 'haan');
  assert.equal(r.s.bookings![0].minutes, 60);
  r = chat(r.s, 'Meena kal 4:30 baje haircut');
  assert.match(r.last.en, /Note: Priya is booked at 4:00 pm/);
});

test('salon: she came, paid; she did not come; cancelled', () => {
  let s = shop('salon');
  s = { ...s, bookings: [
    { id: 'b1', customerId: 'priya', service: 'Facial', at: +new Date(2026, 11, 10, 11, 0), minutes: 60, price: 800, status: 'booked', createdAt: 0, source: 'app' },
    { id: 'b2', customerId: 'meena', service: 'Haircut', at: +new Date(2026, 11, 10, 8, 0), minutes: 30, price: 300, status: 'booked', createdAt: 0, source: 'app' },
  ] };
  let r = chat(s, 'Priya aa gayi');
  assert.match(r.last.en, /Priya's Facial done\. ₹800 to take/);
  r = chat(s, 'Priya aa gayi', 'upi');
  assert.equal(r.s.bookings![0].status, 'done');
  assert.equal(r.s.income![0].mode, 'upi');
  r = chat(r.s, 'Meena nahi aayi', 'haan');
  assert.equal(r.s.bookings![1].status, 'no_show');
});

test('khata sentences still go to the khata engine', () => {
  const r = chat(shop('salon'), 'Priya ka 800 baaki likh do', 'haan');
  assert.equal(r.s.ledger.length, 1);
  assert.equal(r.s.ledger[0].delta, 800);
  assert.equal(r.s.bookings?.length ?? 0, 0);
});

test('a to-do with a time is not a booking', () => {
  const r = chat(shop('salon'), 'kal 4 baje Priya ko call karna hai');
  assert.equal(r.state.work, undefined);
});

test('no name: it asks whose it is', () => {
  let r = chat(shop('bakery'), '1 kg chocolate cake Saturday 900');
  assert.match(r.last.en, /Whose/);
  r = chat(shop('bakery'), '1 kg chocolate cake Saturday 900', 'Meena', 'haan');
  assert.equal(r.s.jobs![0].customerId, 'meena');
  assert.equal(r.s.jobs![0].price, 900);
});

test('one card saves once, even if yes comes twice', () => {
  const r = chat(shop('salon'), 'Priya kal 4 baje facial', 'haan', 'haan');
  assert.equal(r.s.bookings!.length, 1);
});

test('the day: bookings, ready orders, money in, and a brief', () => {
  let r = chat(shop('tailor'), 'Riya ka blouse 450 advance 200 Monday tak', 'haan', 'Riya ka blouse ready', 'haan');
  const day = dayOf(r.s, +NOW);
  assert.equal(day.readyJobs.length, 1);
  assert.equal(day.inToday, 200);
  assert.match(brief(r.s as never, 'en', +NOW).en, /1 ready to hand over/);
  r = chat(r.s, 'aaj kya hai');
  assert.match(r.last.en, /1 ready to hand over/);
});

test('clashes only count bookings that are still on', () => {
  const at = +new Date(2026, 11, 10, 16, 0);
  assert.equal(clashes([{ id: 'x', service: 'a', at, minutes: 60, status: 'cancelled', createdAt: 0, source: 'app' }], at + 30 * 60000, 30).length, 0);
  assert.equal(clashes([{ id: 'x', service: 'a', at, minutes: 60, status: 'booked', createdAt: 0, source: 'app' }], at + 30 * 60000, 30).length, 1);
  assert.equal(clashes([{ id: 'x', service: 'a', at, minutes: 60, status: 'booked', createdAt: 0, source: 'app' }], at + 60 * 60000, 30).length, 0);
});

test('the trade from one sentence', () => {
  assert.equal(detectTrade('Main ladies parlour chalati hoon'), 'salon');
  assert.equal(detectTrade('I run a tiffin service'), 'tiffin');
  assert.equal(detectTrade('mera dry clean aur press ka kaam hai'), 'laundry');
  assert.equal(detectTrade('I teach maths tuition classes'), 'tuition');
  assert.equal(detectTrade('mobile repair shop'), 'repair');
  assert.equal(detectTrade('hello'), null);
});

test('undo puts an order back to the stage it was at', async () => {
  let r = chat(shop('laundry'), 'Sharma ji ke 12 kapde press kal shaam tak', 'haan', 'Sharma ji ke kapde ready', 'haan');
  const change = r.effects.find((e) => e.type === 'job_stage') as Extract<Effect, { type: 'job_stage' }>;
  const s = applyOne(r.s, { type: 'reverse', target: { kind: 'job_stage', id: change.change, desc: '' }, source: 'app' });
  assert.equal(s.jobs![0].stage, 0);
});

// ---------------------------------------------------------------- every trade, every example

import { demoShop } from '../src/core/demo';
import { TRADES } from '../src/core/trades';

test('every "Try these" sentence of every trade is understood on its sample book, and a yes saves it', () => {
  for (const t of TRADES) {
    const base = demoShop(t.id, { ...seedData().settings, lang: 'en' }, +NOW);
    for (const e of t.examples) {
      const first = chat(base, e).last;
      assert.notEqual(first.tone, 'error', `${t.id}: "${e}" → ${first.en}`);
      assert.doesNotMatch(first.en, /didn't get|No customer called/, `${t.id}: "${e}" → ${first.en}`);
      if (first.tone === 'confirm') {
        const answer = first.chips?.some((c) => c.value === 'cash') ? 'cash' : 'haan';
        const r = chat(base, e, answer);
        assert.ok(r.effects.length > 0, `${t.id}: "${e}" saved nothing after ${answer}`);
      }
    }
  }
});

/** Day plans billed at the month's end: any trade but tiffin, whose meals are charged as they are delivered. */
const dayPlans = () => {
  const b = demoShop('other', { ...seedData().settings, lang: 'en' }, +NOW), day = (n: number) => new Date(+NOW + n * 86400000).setHours(0, 0, 0, 0);
  return { ...b, subscriptions: [0, 1, 2, 5, 8].map((c, i) => ({ id: `s${i}`, customerId: `d${c}`, item: 'Lunch tiffin', schedule: '', repeat: 'daily' as const, qty: 1, start: day(-20), rate: 90, pauses: i === 2 ? [{ id: 'p', from: day(0), to: day(1), source: 'app' as const }] : [], createdAt: day(-40), source: 'app' as const })) };
};
test('plans: a daily tiffin bills every day except skipped ones, and one month is billed only once', () => {
  const base = dayPlans();
  let r = chat(base, 'Neha roz lunch tiffin 90 rupay', 'haan');
  const sub = r.s.subscriptions.find((s) => s.customerId === 'd3')!;
  assert.equal(sub.rate, 90);
  assert.equal(sub.repeat, 'daily');
  // Priya: skip tomorrow, then the month's bill counts 10 days (1 to 10 December), none skipped yet
  r = chat(r.s, 'Priya kal tiffin nahi lenge', 'haan');
  const p = r.s.subscriptions.find((s) => s.customerId === 'd0')!;
  assert.equal(p.pauses.length, 1);
  assert.equal(new Date(p.pauses[0].from).getDate(), 11);
  r = chat(r.s, 'Priya ka mahine ka bill');
  assert.match(r.last.en, /10 × ₹90 = ₹900/);
  r = chat(r.s, 'Priya ka mahine ka bill', 'haan');
  assert.equal(r.s.ledger.filter((e) => e.customerId === 'd0' && e.delta === 900).length, 1);
  r = chat(r.s, 'Priya ka mahine ka bill');
  assert.match(r.last.en, /already in the khata/);
});

test('plans: a skipped day is not charged', () => {
  const base = dayPlans();
  // Anjali's sample plan is paused today and tomorrow: 9 of 10 days so far
  const r = chat(base, 'Anjali ka mahine ka bill');
  assert.match(r.last.en, /9 × ₹90 = ₹810 \(1 day skipped/);
});

test('plans: a monthly fee is billed once a month; "3 din nahi" is three days from tomorrow', () => {
  let r = chat(demoShop('tuition', { ...seedData().settings, lang: 'en' }, +NOW), 'Neha ki fees 1500 har mahine', 'haan');
  assert.equal(r.s.subscriptions.find((s) => s.customerId === 'd3')!.repeat, 'monthly');
  r = chat(r.s, 'Neha ki fees ka bill');
  assert.match(r.last.en, /₹1,500/);
  r = chat(demoShop('kirana', { ...seedData().settings, lang: 'en' }, +NOW), 'Mehta ji 3 din doodh nahi');
  assert.match(r.last.en, /Fri, 11 Dec – Sun, 13 Dec/);
});

test('"doodh mat dena" pauses the delivery; it is never a credit', () => {
  const r = chat(demoShop('kirana', { ...seedData().settings, lang: 'en' }, +NOW), 'Mehta ji kal doodh mat dena', 'haan');
  assert.equal(r.s.ledger.length, demoShop('kirana', { ...seedData().settings, lang: 'en' }, +NOW).ledger.length);
  assert.ok(r.effects.some((e) => e.type === 'pause'));
});

test('"Saturday 900 advance 300": 900 is the price, not 9 o\'clock', () => {
  const r = chat(shop('bakery'), 'Meena ka 1 kg chocolate cake Saturday 900 advance 300', 'haan');
  assert.equal(r.s.jobs![0].price, 900);
  assert.equal(r.s.jobs![0].advance, 300);
  assert.equal(r.s.jobs![0].hasTime, false);
});

test('a name that fits two customers is asked about before anything is saved', () => {
  const s = { ...shop('laundry'), customers: [...shop('laundry').customers, { id: 'rs', name: 'Riya Sharma', aliases: [], createdAt: 0 }] };
  const r = chat(s, 'Sharma ji ke 12 kapde press kal shaam tak', 'haan');
  assert.equal(r.s.jobs?.length ?? 0, 0);
  assert.equal(r.last.en, 'Which one?');
});

test('who owes: the list, with the total', () => {
  const r = chat(demoShop('salon', { ...seedData().settings, lang: 'en' }, +NOW), 'kis kis ke paise baaki hain');
  assert.match(r.last.en, /3 people owe ₹1,650/);
  assert.ok(r.last.openCollect);
});

// ---------------------------------------------------------------- onboarding: suggestions and features

import { suggest, featuresOf, examplesFor, FEATURES } from '../src/core/trades';

const onOf = (d: string) => suggest(d).suggestions.filter((s) => s.on).map((s) => s.feature).sort();

test('suggestions come from the owner\'s own words, each with a reason', () => {
  assert.deepEqual(onOf('Tiffin service. 30 customers take lunch daily, I bill them monthly.'), ['brief', 'jobs', 'khata', 'money', 'plans', 'todo']);
  const salon = suggest('Ladies beauty parlour. Regular clients come by appointment.');
  assert.equal(salon.trade, 'salon');
  assert.ok(salon.suggestions.find((s) => s.feature === 'bookings')!.on);
  assert.match(salon.suggestions.find((s) => s.feature === 'bookings')!.reason, /appointment|clients|salon|parlour/i);
  assert.equal(salon.suggestions.find((s) => s.feature === 'jobs')!.on, false);
  assert.ok(onOf('Maths tuition at home. 20 students, monthly fees.').includes('plans'));
  assert.ok(onOf('Kirana shop. Many customers buy on udhaar. I buy stock from 3 suppliers.').includes('stock'));
  assert.ok(onOf('Tailoring shop. Blouses and suits, I take an advance.').includes('jobs'));
  // nothing written: the everyday basics, and khata (most small businesses give credit)
  assert.deepEqual(onOf(''), ['brief', 'khata', 'money', 'todo']);
  for (const s of suggest('a photo studio').suggestions) assert.ok(s.reason.length > 5);
  assert.equal(FEATURES.length, 8);
});

test('a part that is switched off is not understood as such: the sentence goes to the to-do list instead', () => {
  const s = { ...shop('salon'), profile: { trade: 'salon' as const, setUp: true, features: featuresOf({ trade: 'salon' }).filter((f) => f !== 'bookings') } };
  const r = chat(s, 'Priya kal 4 baje facial');
  assert.notEqual(r.state.work?.d.k, 'booking');
});

test('a general business (no trade) gets orders, appointments and plans in plain words once they are on', () => {
  const s = { ...shop('other'), profile: { trade: 'other' as const, setUp: true, features: ['money', 'todo', 'brief', 'khata', 'jobs', 'bookings', 'plans'] as never } };
  let r = chat(s, 'Meena ka order 1200 Friday tak advance 500', 'haan');
  assert.equal(r.s.jobs![0].price, 1200);
  assert.deepEqual(r.s.jobs![0].stages, ['Received', 'In progress', 'Ready', 'Delivered']);
  r = chat(s, 'Priya kal 4 baje appointment', 'haan');
  assert.equal(r.s.bookings!.length, 1);
  r = chat(s, 'Priya roz tiffin 90 rupay', 'haan');
  assert.equal(r.s.subscriptions.find((x) => x.customerId === 'priya')?.rate, 90);
});

test('the owner\'s own order stages are used for new orders', () => {
  const s = { ...shop('other'), profile: { trade: 'other' as const, setUp: true, features: ['jobs'] as never, stages: ['Booked', 'Printing', 'Ready', 'Collected'] } };
  const r = chat(s, 'Meena ka order 1200 Friday tak', 'haan');
  assert.deepEqual(r.s.jobs![0].stages, ['Booked', 'Printing', 'Ready', 'Collected']);
});

test('every general example is understood on the sample book with every part on', () => {
  const base = demoShop('other', { ...seedData().settings, lang: 'en' }, +NOW);
  const s = { ...base, profile: { ...base.profile!, features: FEATURES.map((f) => f.id) } };
  for (const e of examplesFor(s.profile)) {
    const first = chat(s, e).last;
    assert.notEqual(first.tone, 'error', `"${e}" → ${first.en}`);
  }
});

test('a new client\'s name is found before the time, whatever its case (speech is often all lower case)', () => {
  const s = { ...emptyShop({ ...seedData().settings, lang: 'en' }), profile: { trade: 'salon' as const, setUp: true, features: ['bookings'] as never } };
  for (const t of ['Priya kal 4 baje facial', 'priya kal 4 baje facial', 'kal 4 baje priya ka facial']) {
    const r = chat(s, t, 'haan');
    assert.equal(r.s.customers[0]?.name, 'Priya', t);
    assert.equal(r.s.bookings![0].service, 'Facial', t);
  }
  assert.match(chat(s, 'facial kal 4 baje').last.en, /Whose facial/);
});
