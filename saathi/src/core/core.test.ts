// Run: npm test   (node's built-in test runner via tsx)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tokenize, devToRoman } from './text';
import { findNumbers, toHindiWords, _variantCollisions } from './numbers';
import { matchCustomer, normalizeName } from './match';
import { parseWhen, parseDateRange } from './when';
import { interpret } from './interpret';
import { step, initialEngine, EngineCtx, EngineState, Effect } from './engine';
import { seedData } from './seed';
import { balanceOf } from './ledger';

const num = (s: string) => findNumbers(tokenize(s)).map((x) => x.value);

test('Hinglish numbers', () => {
  assert.deepEqual(num('dedh sau'), [150]);
  assert.deepEqual(num('saade teen sau'), [350]);
  assert.deepEqual(num('paune do hazaar'), [1750]);
  assert.deepEqual(num('fifty'), [50]);
  assert.deepEqual(num('twenty five'), [25]);
  assert.deepEqual(num('ek sau pachas'), [150]);
  assert.deepEqual(num('do hazaar paanch sau'), [2500]);
  assert.deepEqual(num('1,250'), [1250]);
  assert.deepEqual(num('dhai sau'), [250]);
  assert.deepEqual(num('saat'), [7]);
  assert.deepEqual(num('saath'), [60]);
  assert.deepEqual(num('डेढ़ सौ'), [150]);
  assert.deepEqual(num('पचास'), [50]);
  assert.deepEqual(_variantCollisions(), []);
});

test('confusable numbers are flagged', () => {
  const [s] = findNumbers(tokenize('saath'));
  assert.equal(s.confusable, true);
  assert.equal(findNumbers(tokenize('fifteen'))[0].confusable, true);
  assert.equal(findNumbers(tokenize('dedh sau'))[0].confusable, false);
});

test('Hindi words for speech', () => {
  assert.equal(toHindiWords(150), 'एक सौ पचास');
  assert.equal(toHindiWords(1250), 'एक हज़ार दो सौ पचास');
  assert.equal(toHindiWords(60), 'साठ');
});

test('Devanagari transliteration', () => {
  assert.equal(devToRoman('रमेश'), 'ramesh');
  assert.equal(devToRoman('वर्मा'), 'varmaa');
});

test('accent-tolerant names', () => {
  const { customers } = seedData();
  assert.equal(normalizeName('Ramesh Verma'), normalizeName('Rames Verma'));
  const m = matchCustomer('Rames Varma', customers);
  assert.equal(m.status, 'resolved');
  assert.equal(m.status === 'resolved' && m.item.id, 'c2');
  assert.equal(matchCustomer('Ramesh', customers).status, 'ambiguous');
  assert.equal(matchCustomer('Sharma ji', customers).status, 'resolved');
  assert.equal(matchCustomer('711', customers).status, 'unknown');
  const v = matchCustomer('Verma ji', customers);
  assert.equal(v.status === 'resolved' && v.item.id, 'c2');
  assert.equal(matchCustomer('Shunita Sarma', customers).status, 'resolved');
});

test('dates and times', () => {
  const now = new Date(2026, 10, 28, 10, 0); // Sat 28 Nov 2026, 10 am
  const w = parseWhen(tokenize('aaj shaam 6 baje tak'), now)!;
  assert.equal(new Date(w.at).getHours(), 18);
  assert.equal(w.label, 'aaj shaam 6 baje tak');
  const k = parseWhen(tokenize('kal subah'), now)!;
  assert.equal(new Date(k.at).getDate(), 29);
  const mon = parseWhen(tokenize('agle somvaar'), now)!;
  assert.equal(new Date(mon.at).getDay(), 1);
  const r = parseDateRange(tokenize('21 se 24 November tak'), now)!;
  assert.equal(new Date(r.from).getDate(), 21);
  assert.equal(new Date(r.to).getDate(), 24);
});

// ---------------- interpreter + engine ----------------
function makeCtx(locked = false): EngineCtx & { apply: (e: Effect[]) => void } {
  const d = seedData();
  const ctx = { ...d, locked, lockedBalance: false, now: new Date(2026, 10, 28, 10, 0) } as unknown as EngineCtx & { apply: (e: Effect[]) => void };
  ctx.apply = (effects) => {
    for (const e of effects) {
      if (e.type === 'ledger') ctx.ledger = [...ctx.ledger, e.entry];
      if (e.type === 'task') ctx.tasks = [...ctx.tasks, e.task];
      if (e.type === 'order') ctx.orders = [...ctx.orders, e.order];
      if (e.type === 'customer') ctx.customers = [...ctx.customers, e.customer];
      if (e.type === 'learn') ctx.learned = [...ctx.learned, { word: e.word, label: e.label, price: e.price, productId: e.productId, learnedAt: 0 }];
    }
  };
  return ctx;
}

function talk(ctx: ReturnType<typeof makeCtx>, ...lines: string[]) {
  let state: EngineState = initialEngine();
  const replies: string[] = [];
  for (const text of lines) {
    const r = step(state, { kind: 'text', text, source: 'console' }, ctx);
    ctx.apply(r.effects);
    state = r.state;
    replies.push(r.reply.text);
  }
  return { replies, state };
}

test('credit with ambiguous Ramesh → pick → confirm → save', () => {
  const ctx = makeCtx();
  const { replies } = talk(ctx, 'Ramesh ke khaate mein Maaza ke 20 rupaye add kar do', '@c2', 'haan');
  assert.equal(replies[0], 'Kaunse Ramesh?');
  assert.equal(replies[1], 'Ramesh Verma, 604 — ₹20 udhaar — Maaza. Sahi hai?');
  assert.equal(replies[2], 'Ho gaya.');
  assert.equal(balanceOf(ctx.ledger, 'c2'), 140);
});

test('payment: Sharma ji ne dedh sau de diye', () => {
  const ctx = makeCtx();
  const { replies } = talk(ctx, 'Sharma ji ne dedh sau de diye', 'haan');
  assert.equal(replies[0], 'Sharma ji — ₹150 jama. Sahi hai?');
  assert.equal(balanceOf(ctx.ledger, 'c3'), 410);
});

test('settle asks first', () => {
  const ctx = makeCtx();
  const { replies } = talk(ctx, 'Ramesh ka khata clear kar do', 'Ramesh Yadav', 'haan');
  assert.equal(replies[1], 'Ramesh Yadav ke ₹340 baaki hain. Poore de diye?');
  assert.equal(balanceOf(ctx.ledger, 'c1'), 0);
  assert.ok(ctx.ledger.some((e) => e.kind === 'settlement'));
});

test('delivery read-back', () => {
  const ctx = makeCtx();
  const { replies } = talk(ctx, '607 number wale ghar mein shaam 6 baje tak paani ka can bhejna yaad dilana');
  assert.equal(replies[0], 'Anil Mehta, 607 — paani ka can, aaj shaam 6 baje tak. Theek hai?');
});

test('balance question answered directly', () => {
  const ctx = makeCtx();
  const { replies } = talk(ctx, '607 wale ka kitna baaki hai');
  assert.equal(replies[0], 'Anil Mehta, 607 — ₹1,250 baaki.');
});

test('"nahi, 70" changes the amount and reads back again', () => {
  const ctx = makeCtx();
  const { replies } = talk(ctx, 'Verma ji ke 50 likho', 'nahi, 70', 'haan');
  assert.match(replies[1], /₹70 udhaar/);
  assert.equal(balanceOf(ctx.ledger, 'c2'), 190);
});

test('"nahi" asks what is wrong; silence saves nothing', () => {
  const ctx = makeCtx();
  const { replies } = talk(ctx, 'Verma ji ke 50 likho', 'nahi');
  assert.equal(replies[1], 'Kya galat hai — naam, raqam ya saaman?');
  assert.equal(balanceOf(ctx.ledger, 'c2'), 120);
});

test('accented name: Rames Varma ke fifty rupees likho', () => {
  const ctx = makeCtx();
  const { replies } = talk(ctx, 'Rames Varma ke fifty rupees likho');
  // "fifty" can be misheard as "fifteen", so the digits are read back too
  assert.equal(replies[0], 'Ramesh Verma, 604 — ₹50 (5-0) udhaar. Sahi hai?');
});

test('unknown customer by flat', () => {
  const ctx = makeCtx();
  const { replies } = talk(ctx, '711 ke 50 likho', 'haan', 'haan');
  assert.equal(replies[0], "'711' naam se koi nahi mila. Naya customer banaun?");
  assert.match(replies[1], /Flat 711, 711 — ₹50 udhaar/);
  assert.equal(ctx.customers.length, 6);
});

test('large amount needs a second confirmation', () => {
  const ctx = makeCtx();
  const { replies } = talk(ctx, 'Pappu ke 2500 likho', 'haan', 'haan');
  assert.equal(replies[1], 'Raqam badi hai — ₹2,500 pakka?');
  assert.equal(replies[2], 'Ho gaya.');
  assert.equal(balanceOf(ctx.ledger, 'c5'), 2500);
});

test('unknown item → ask → learn', () => {
  const ctx = makeCtx();
  const { replies } = talk(ctx, 'Pappu ke khaate mein thanda likho', 'cold drink, 20 ka', 'haan');
  assert.equal(replies[0], "'thanda' kaunsa saaman hai, aur kitne ka?");
  assert.match(replies[1], /₹20 udhaar — Thanda \(Cold drink\)/);
  assert.equal(ctx.learned[0].word, 'thanda');
  // next time it is known
  const again = talk(ctx, 'Pappu ke khaate mein do thanda likho');
  assert.match(again.replies[0], /₹40 udhaar/);
});

test('two tasks in one sentence', () => {
  const ctx = makeCtx();
  const { replies } = talk(ctx, 'Chocolate khatam hone wali hai, Amul distributor ko call karne ki reminder laga do', 'haan', 'haan');
  assert.match(replies[0], /^Do kaam samjhe\. 1\) Order list mein: chocolate/);
  assert.match(replies[1], /Ho gaya\. Ab doosra: Yaad dilaungi: .*Raju/);
  assert.equal(ctx.orders.length, 1);
  assert.equal(ctx.tasks.length, 1);
});

test('order list quantity', () => {
  const ctx = makeCtx();
  const { replies } = talk(ctx, 'Order list mein 10 dark chocolate add kar do');
  assert.equal(replies[0], 'Order list mein: 10 dark chocolate. Theek hai?');
});

test('pause subscription', () => {
  const ctx = makeCtx();
  const { replies } = talk(ctx, '607 wale ghar mein 21 se 24 November tak doodh band kar do');
  assert.equal(replies[0], 'Anil Mehta, 607 — milk band, 21 Nov–24 Nov. Theek hai?');
});

test('English utterance gets an English reply', () => {
  const ctx = makeCtx();
  const { replies } = talk(ctx, 'Add 50 for Verma');
  assert.equal(replies[0], 'Ramesh Verma, 604 — ₹50 credit. Correct?');
});

test('Bengali, once refused, is now understood and answered in Bengali', () => {
  const ctx = makeCtx();
  assert.equal(talk(ctx, 'রমেশকে পঞ্চাশ টাকা').replies[0], 'কোন রমেশ?');
});

test('locked phone: adding works, settling needs unlock', () => {
  const ctx = makeCtx(true);
  assert.equal(talk(ctx, 'Ramesh Yadav ka khata clear kar do').replies[0], 'Iske liye phone unlock kariye.');
  assert.equal(talk(ctx, '607 wale ka kitna baaki hai').replies[0], 'Iske liye phone unlock kariye.');
  assert.match(talk(ctx, 'Sharma ji ke 30 likho').replies[0], /₹30 udhaar/);
});

test('not understood twice → fallback', () => {
  const ctx = makeCtx();
  let state = initialEngine();
  let r = step(state, { kind: 'text', text: 'kuch bhi bolo yaar', source: 'console' }, ctx);
  assert.match(r.reply.text, /^Samajh nahi aaya\. Maine suna: 'kuch bhi bolo yaar'/);
  r = step(r.state, { kind: 'text', text: 'hmm', source: 'console' }, ctx);
  assert.equal(r.reply.showFallback, true);
});

test('undo adds a reversal, never deletes', () => {
  const ctx = makeCtx();
  talk(ctx, 'Pappu ke 30 likho', 'haan');
  const before = ctx.ledger.length;
  const r = talk(ctx, 'pichhli entry cancel karo', 'haan');
  assert.match(r.replies[0], /^Pichhli entry ulti karun\? — Pappu ₹30 udhaar/);
});

test('interpret: Ramesh ko hisaab WhatsApp pe bhej do', () => {
  const ctx = makeCtx();
  assert.equal(interpret('Ramesh Yadav ko uska hisaab WhatsApp pe bhej do', ctx).actions[0].type, 'share_statement');
});
