// Repeat deliveries: adding, listing, pausing, stopping and ticking them by voice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx, talk, TestCtx } from './helpers';
import { billFor, dayKey, dayState, deliveredOn, deliveryGroups, dueOn, itemKey, ruleFallsOn, withDelivered, withStatus } from '../src/core/deliveries';
import { Subscription } from '../src/core/types';

const at = (y: number, m: number, d: number, h = 10) => new Date(y, m - 1, d, h).getTime();
const sub = (customerId: string, item: string, more: Partial<Subscription> = {}): Subscription =>
  ({ id: `s-${customerId}-${item}`, customerId, item, schedule: '', repeat: 'daily', start: at(2026, 11, 1), pauses: [], ...more });
/** The demo shop: Anil (c4) already gets milk. Today is Saturday 28 November 2026. */
const shop = (...subs: Subscription[]): TestCtx => { const c = makeCtx(); c.subscriptions = [...c.subscriptions, ...subs]; return c; };
const of = (c: TestCtx, who: string, item: string) => c.subscriptions.find((s) => s.customerId === who && itemKey(s.item, c) === itemKey(item, c) && !s.stopped);

const ADD: [string, string, string, Partial<Subscription>][] = [
  ['Sharma ji ko roz 2 litre doodh dena hai', 'c3', 'Doodh', { qty: 2, unit: 'litre', repeat: 'daily' }],
  ['Sharma ji ko roz doodh bhejna hai', 'c3', 'Doodh', { repeat: 'daily' }],
  ['Pappu ko har somvaar aur guruvaar 2 paani ke can dena hai', 'c5', 'Paani ka can', { qty: 2, repeat: 'weekly', days: [1, 4] }],
  ['Ramesh Verma ko har doosre din paani ka can chahiye', 'c2', 'Paani ka can', { repeat: 'daily', every: 2 }],
  ['Send 2 water cans to Sharma every Monday', 'c3', 'Paani ka can', { qty: 2, repeat: 'weekly', days: [1] }],
  ['Deliver milk to Pappu every day', 'c5', 'Doodh', { repeat: 'daily' }],
  ['604 ko roz 1 litre doodh lagao', 'c2', 'Doodh', { qty: 1, unit: 'litre', repeat: 'daily' }],
  ['Pappu ko roz akhbar dena hai', 'c5', 'Akhbar', { repeat: 'daily' }],
  ['शर्मा जी को रोज़ दो लीटर दूध देना है', 'c3', 'Doodh', { qty: 2, repeat: 'daily' }],
  ['Sharma ji ke ghar har mahine 5 kg chawal delivery karni hai', 'c3', 'Chawal', { qty: 5, unit: 'kg', repeat: 'monthly' }],
];
for (const [said, who, item, want] of ADD) {
  test(`add: ${said}`, () => {
    const c = shop();
    const t = talk(c, said);
    assert.equal(t.effects.length, 0, 'nothing before the yes');
    assert.match(t.replies[0].en, /Start this delivery\?$/, t.replies[0].en);
    const done = talk(c, said, 'haan');
    const s = of(c, who, item);
    assert.ok(s, JSON.stringify(c.subscriptions));
    for (const [k, v] of Object.entries(want)) assert.deepEqual(s[k as keyof Subscription], v, `${k}: ${JSON.stringify(s)}`);
    assert.deepEqual(done.saved, [], 'money was touched');
  });
}

test('the same item again changes the delivery instead of adding a second one', () => {
  const c = shop();
  const t = talk(c, 'Anil Mehta ko roz 2 litre doodh dena hai', 'haan');
  assert.match(t.replies[0].en, /change to 2 litre milk/);
  assert.equal(c.subscriptions.length, 1);
  assert.deepEqual([c.subscriptions[0].qty, c.subscriptions[0].item, c.subscriptions[0].change?.before?.schedule], [2, 'Milk', 'Every morning, 1 litre']);
});
test('two Rameshes: the app asks which one', () => {
  const c = shop();
  const t = talk(c, 'Ramesh ko roz doodh dena hai', 'Ramesh Verma', 'haan');
  assert.match(t.replies[0].en, /Which Ramesh/);
  assert.ok(of(c, 'c2', 'Doodh') && !of(c, 'c1', 'Doodh'));
});

const water = () => shop(sub('c3', 'Paani ka can', { qty: 2, repeat: 'weekly', days: [1, 4] }), sub('c5', 'Water can', { repeat: 'daily' }), sub('c2', 'Doodh', { qty: 1, unit: 'litre', every: 2, start: at(2026, 11, 27) }));
const LIST: [string, RegExp, RegExp][] = [
  ['Paani ka can kisko dena hai', /^2 to deliver: .*(Sharma.*Pappu|Pappu.*Sharma)/, /Anil|Verma/],
  ['Doodh kisko dena hai', /^2 to deliver: .*(Anil.*Verma|Verma.*Anil)/, /Pappu|Sharma/],
  ['Aaj paani ka can kisko dena hai', /^1 to deliver: .*Pappu/, /Sharma/], // Sharma: Mondays and Thursdays
  ['Aaj doodh kisko dena hai', /^1 to deliver: .*Anil/, /Verma/],         // Verma: every 2 days, next tomorrow
  ['Kal doodh kisko dena hai', /^2 to deliver/, /Pappu/],
  ['Who gets milk', /^2 to deliver/, /Pappu/],
  ['Aaj kisko delivery deni hai', /^2 to deliver/, /Sharma|Verma/],
  ['दूध किसको देना है', /^2 to deliver/, /Pappu/],
  ['Repeat deliveries dikhao', /^4 to deliver/, /nobody/],
];
for (const [said, yes, no] of LIST) {
  test(`list: ${said}`, () => {
    const t = talk(water(), said);
    assert.match(t.replies[0].en, yes); assert.doesNotMatch(t.replies[0].en, no);
    assert.equal(t.replies[0].openDeliveries, true);
    assert.equal(t.effects.length, 0);
  });
}

test('delivered: one customer, then everyone due today; no money', () => {
  const c = water();
  const now = c.now!.getTime();
  const one = talk(c, 'Anil ki doodh ki delivery ho gayi', 'haan');
  assert.match(one.replies[0].en, /Delivered today: Anil.*milk.*No money/);
  assert.ok(deliveredOn(of(c, 'c4', 'doodh')!, now));
  const all = talk(c, 'Aaj ki sab delivery ho gayi', 'haan');
  assert.match(all.replies[0].en, /Pappu/);
  assert.ok(deliveredOn(of(c, 'c5', 'water can')!, now));
  assert.ok(!deliveredOn(of(c, 'c3', 'water can')!, now), 'Sharma is not due today');
  assert.deepEqual([...one.saved, ...all.saved], []);
});
test('"doodh pahuncha diya" is a delivery too', () => {
  const c = water();
  assert.match(talk(c, 'Anil Mehta ko doodh pahuncha diya').replies[0].en, /Delivered today/);
});

test('stop, pause and start again', () => {
  const c = water();
  assert.match(talk(c, 'Pappu ki paani ke can ki delivery band karo', 'haan').replies[0].en, /stop water can for good/);
  assert.equal(of(c, 'c5', 'water can'), undefined);
  assert.match(talk(c, 'Anil ka doodh hamesha ke liye band karo').replies[0].en, /for good/);
  assert.match(talk(c, 'Anil ka doodh 1 se 5 December tak band karo', 'haan').replies[0].en, /pause milk/);
  assert.ok(!dueOn(of(c, 'c4', 'doodh')!, at(2026, 12, 3)) && dueOn(of(c, 'c4', 'doodh')!, at(2026, 12, 6)));
  assert.match(talk(c, 'Anil ka doodh phir se shuru karo', 'haan').replies[0].en, /start milk again/);
  assert.ok(dueOn(of(c, 'c4', 'doodh')!, at(2026, 12, 3)));
});
test('a customer with two deliveries: the app asks which, and only changes that one', () => {
  const c = shop(sub('c4', 'Paani ka can'));
  const t = talk(c, 'Anil ki delivery band karo', 'doodh', 'haan');
  assert.equal(t.replies[0].chips?.length, 2);
  assert.equal(of(c, 'c4', 'doodh'), undefined);
  assert.ok(of(c, 'c4', 'paani ka can'));
  const p = shop(sub('c4', 'Paani ka can'));
  talk(p, 'Anil ka paani ka can 1 se 5 December tak band karo', 'haan');
  assert.equal(of(p, 'c4', 'paani ka can')!.pauses.length, 1);
  assert.equal(of(p, 'c4', 'doodh')!.pauses.length, 0);
});

// Money sentences must stay money sentences, even for customers with a delivery.
const MONEY: [string, string[]][] = [
  ['Anil Mehta ko doodh diya', ['c4:33']],
  ['Anil Mehta ke khate mein 2 litre doodh likho', ['c4:66']],
  ['Anil Mehta ne doodh ke 100 rupaye diye', ['c4:-100']],
  ['Anil Mehta se 100 le liya', ['c4:-100']],
  ['Anil Mehta ke khate mein roz ke doodh ke 100 likho', ['c4:100']],
  ['Pappu ko 50 udhaar diye', ['c5:50']],
  ['Anil Mehta ke khate se 100 hatao', ['c4:-100']],
];
for (const [said, want] of MONEY) {
  test(`still money: ${said}`, () => {
    const c = water();
    const t = talk(c, said, 'haan');
    assert.deepEqual(t.saved, want, t.replies[0].en);
    assert.ok(t.effects.every((e) => e.type !== 'subscription'));
  });
}
const NOT_REPEAT: [string, string][] = [
  ['Roz subah 8 baje dukaan kholna hai', 'task'], ['Roz Sharma ji ko call karna hai', 'task'], ['Every Monday call Pappu', 'task'],
  ['Roz Pappu se paise lene hain', 'task'], ['Roz subah 6 baje Sharma ji ko doodh bhejna yaad dilana', 'task'],
  ['Roz shaam 6 baje Sharma ji ko doodh bhejna', 'task'], ['Sharma ji ko kal doodh bhejna hai', 'task'],
];
for (const [said, kind] of NOT_REPEAT) {
  test(`not a repeat delivery: ${said}`, () => {
    const t = talk(water(), said, 'haan');
    assert.deepEqual(t.effects.map((e) => e.type), [kind], t.replies[0].en);
  });
}
test('"delivery nahi hui" marks the day skipped: never delivered, never money', () => {
  const c = water();
  const t = talk(c, 'Anil ki doodh ki delivery nahi hui', 'haan');
  assert.ok(t.effects.every((e) => e.type !== 'ledger'), JSON.stringify(t.effects));
  const s = of(c, 'c4', 'doodh')!;
  assert.ok(!deliveredOn(s, c.now!.getTime()) && s.skipped?.includes(dayKey(c.now!.getTime())));
});

test('a locked phone can add a delivery, but never shows, changes, ticks or stops one', () => {
  const locked = () => { const c = water(); c.locked = true; return c; };
  for (const s of ['Doodh kisko dena hai', 'Anil ki doodh ki delivery ho gayi', 'Anil ki delivery band karo', 'Anil ka doodh phir se shuru karo', 'Anil Mehta ko roz 5 litre doodh dena hai']) {
    const t = talk(locked(), s, 'haan');
    assert.equal(t.effects.length, 0, s);
    assert.match(t.replies[0].en, /unlock/, s);
  }
  assert.equal(talk(locked(), 'Sharma ji ko roz doodh dena hai', 'haan').effects.length, 1);
});

test('in the shop’s own language', () => {
  const said: Record<string, string> = {
    bn: 'শর্মাকে রোজ ২ লিটার দুধ পাঠাও', mr: 'शर्मांना रोज २ लिटर दूध पाठवा', te: 'శర్మకి రోజూ 2 లీటర్ల పాలు పంపించు', ta: 'ஷர்மாவுக்கு தினமும் 2 லிட்டர் பால் அனுப்பு',
    gu: 'શર્માને રોજ ૨ લિટર દૂધ મોકલો', ur: 'شرما کو روز ۲ لیٹر دودھ بھیجو', kn: 'ಶರ್ಮಾಗೆ ಪ್ರತಿದಿನ 2 ಲೀಟರ್ ಹಾಲು ಕಳುಹಿಸಿ', or: 'ଶର୍ମାଙ୍କୁ ପ୍ରତିଦିନ ୨ ଲିଟର କ୍ଷୀର ପଠାଅ',
    ml: 'ശർമ്മയ്ക്ക് ദിവസവും 2 ലിറ്റർ പാൽ അയക്കൂ', pa: 'ਸ਼ਰਮਾ ਨੂੰ ਰੋਜ਼ ੨ ਲੀਟਰ ਦੁੱਧ ਭੇਜੋ',
  };
  for (const [lang, s] of Object.entries(said)) {
    const c = makeCtx(lang as 'bn');
    const t = talk(c, s);
    assert.match(t.replies[0].en, /2 litre .*every day.*Start this delivery/, `${lang}: ${t.replies[0].en}`);
  }
});

test('when each rule falls due', () => {
  const start = at(2026, 1, 31, 23);
  assert.ok(ruleFallsOn({ repeat: 'monthly' }, start, at(2026, 2, 28, 1)) && !ruleFallsOn({ repeat: 'monthly' }, start, at(2026, 3, 30)) && ruleFallsOn({ repeat: 'monthly' }, start, at(2026, 3, 31)));
  assert.ok(ruleFallsOn({ repeat: 'daily', every: 2 }, start, at(2026, 2, 2, 1)) && !ruleFallsOn({ repeat: 'daily', every: 2 }, start, at(2026, 2, 1)));
  assert.ok(!ruleFallsOn({ repeat: 'daily' }, start, at(2026, 1, 30)), 'before the first day');
  const mon = at(2026, 11, 2); // a Monday
  assert.ok(ruleFallsOn({ repeat: 'weekly', every: 2, days: [0, 1] }, mon, at(2026, 11, 8)), 'the Sunday of the first week');
  assert.ok(!ruleFallsOn({ repeat: 'weekly', every: 2, days: [0, 1] }, mon, at(2026, 11, 9)));
  assert.ok(ruleFallsOn({ repeat: 'weekly' }, mon, at(2026, 11, 16)) && !ruleFallsOn({ repeat: 'weekly' }, mon, at(2026, 11, 17)));
});
test('ticking and unticking a day; old entries count as daily; same items are grouped', () => {
  const c = water(), now = c.now!.getTime();
  let s = withDelivered(withDelivered(c.subscriptions[0], now), now);
  assert.deepEqual(s.done, [dayKey(now)]);
  s = withDelivered(s, now, false);
  assert.deepEqual(s.done, []);
  for (let i = 0; i < 500; i++) s = withDelivered(s, now + i * 86400000);
  assert.equal(s.done!.length, 400); // more than a year, so that any month can still be billed
  assert.ok(dueOn(c.subscriptions[0], now), 'old entry');
  const groups = deliveryGroups(c, now);
  assert.deepEqual(groups.map((g) => [g.label, g.rows.length, g.due]), [['Doodh', 2, 1], ['Paani ka can', 2, 1]]);
});

// ---------------- skipped days and monthly bills ----------------
const billed = () => shop(sub('c3', 'Doodh', { qty: 2, unit: 'litre', rate: 30, done: ['2026-11-02', '2026-11-03', '2026-11-27', '2026-10-31'], skipped: ['2026-11-04'] }));
test('skip: by voice and by the day, with every change logged', () => {
  const c = billed(), now = c.now!.getTime();
  assert.match(talk(c, 'Sharma ji ko aaj doodh nahi diya').replies[0].en, /Not delivered today: Sharma ji, 2 litre doodh\?/);
  talk(c, 'Sharma ji ki delivery skip karo', 'haan');
  let s = of(c, 'c3', 'doodh')!;
  assert.equal(dayState(s, now), 'skipped');
  s = withStatus(withStatus(s, now, 'done'), now, 'pending');
  assert.equal(dayState(s, now), 'pending');
  assert.deepEqual(s.log!.slice(-3).map((l) => l.to), ['skipped', 'done', 'pending']);
  assert.ok(!s.skipped!.includes(dayKey(now)) && !s.done!.includes(dayKey(now)));
});
test('bills count only the days delivered, at the delivery’s rate, after a yes', () => {
  const c = billed();
  const asked = talk(c, 'Sharma ji ka is mahine ka doodh ka bill banao');
  assert.match(asked.replies[0].en, /Sharma ji: Doodh, November 2026: 3 × 2 litre × ₹30 = ₹180\. Add it to the khata\?/);
  assert.equal(asked.effects.length, 0);
  const t = talk(c, 'Sharma ji ka is mahine ka doodh ka bill banao', 'haan');
  assert.deepEqual(t.saved, ['c3:180']);
  assert.match(talk(c, 'Sharma ji ka is mahine ka bill banao').replies[0].en, /already in the khata/); // never twice
  assert.match(talk(c, 'Sharma ji ka October ka bill banao').replies[0].en, /October 2026: 1 × 2 litre × ₹30 = ₹60/);
  const b = billFor(of(c, 'c3', 'doodh')!, '2026-11', c)!;
  assert.deepEqual([b.days, b.units, b.amount], [['2026-11-02', '2026-11-03', '2026-11-27'], 6, 180]);
});
test('a reversed bill can be billed again; a bill with no rate or no deliveries is refused', () => {
  const c = billed();
  const t = talk(c, 'Sharma ji ka is mahine ka bill banao', 'haan');
  const id = (t.effects.find((e) => e.type === 'ledger') as { entry: { id: string } }).entry.id;
  c.ledger = [...c.ledger, { id: 'rv', ts: Date.now(), customerId: 'c3', kind: 'reversal', delta: -180, reversesId: id, source: 'app' }];
  assert.deepEqual(talk(c, 'Sharma ji ka is mahine ka bill banao', 'haan').saved, ['c3:180']);
  const d = shop(sub('c5', 'Akhbar', { done: ['2026-11-02'] }));
  assert.match(talk(d, 'Pappu ka akhbar ka bill banao').replies[0].en, /no rate for Pappu's akhbar/);
  const e = shop(sub('c5', 'Doodh', { rate: 30 }));
  assert.match(talk(e, 'Pappu ka is mahine ka bill banao').replies[0].en, /no doodh was delivered in November 2026/);
  // without its own rate, the product's price is used (Doodh: ₹33)
  assert.equal(billFor(sub('c5', 'Doodh', { done: ['2026-11-02'] }), '2026-11', makeCtx())!.amount, 33);
});
test('a locked phone cannot skip or bill', () => {
  const c = billed(); c.locked = true;
  for (const s of ['Sharma ji ki delivery skip karo', 'Sharma ji ka is mahine ka bill banao']) assert.equal(talk(c, s, 'haan').effects.length, 0, s);
});
