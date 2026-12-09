// Bugs found in the first version, plus close relatives of each (so some lines passed before).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx, talk } from './helpers';
import { tokenize } from '../src/core/text';
import { parseDateRange, parseWhen } from '../src/core/when';
import { findNumbers, formatINR } from '../src/core/numbers';
import { balanceOf } from '../src/core/ledger';
import { amountSpeech } from '../src/core/lang/format';

const now = new Date(2026, 10, 28, 10, 0);

for (const answer of ['theek nahi hai', 'haan galat hai', 'haan 70', 'Verma ji', 'Sharma ji', 'haan nahi', 'sahi nahi hai', 'not ok', 'not correct', 'ok wrong', 'ji nahi', 'yes but 70', 'haan Verma ji']) {
  test(`"${answer}" does not save the pending entry`, () => {
    assert.deepEqual(talk(makeCtx(), 'Pappu ke 50 likho', answer).saved, []);
  });
}
for (const answer of ['haan', 'haan ji', 'ji haan', 'theek hai', 'haan sahi hai', 'yes', 'ok', 'bilkul sahi', 'हाँ', 'जी हाँ', 'ठीक है', 'haan kar do']) {
  test(`"${answer}" saves`, () => assert.deepEqual(talk(makeCtx(), 'Pappu ke 50 likho', answer).saved, ['c5:50']));
}

test('"haan 70" reads the new amount back, then saves it', () => {
  assert.deepEqual(talk(makeCtx(), 'Pappu ke 50 likho', 'haan 70', 'haan').saved, ['c5:70']);
});
test('"nahi, 604 wale" changes the customer, not the amount', () => {
  assert.deepEqual(talk(makeCtx(), 'Pappu ke 50 likho', 'nahi, 604 wale', 'haan').saved, ['c2:50']);
});
test('a name in answer to "new customer?" does not create a customer', () => {
  const r = talk(makeCtx(), 'Mohan ke 50 likho', 'Sharma ji', 'haan');
  assert.deepEqual(r.saved, ['c3:50']);
  assert.ok(!r.effects.some((e) => e.type === 'customer'));
});
test('settling: changing the customer also changes the amount', () => {
  assert.deepEqual(talk(makeCtx(), 'Ramesh Yadav ka khata clear kar do', 'nahi, Sharma ji', 'haan').saved, ['c3:-560']);
});
test('settling: asks again if the balance changed meanwhile', () => {
  const ctx = makeCtx();
  const r = talk(ctx, 'Ramesh Yadav ka khata clear kar do', () => {
    ctx.ledger = [...ctx.ledger, { id: 'x', ts: 1, customerId: 'c1', kind: 'credit', delta: 60, source: 'app' }];
  }, 'haan', 'haan');
  assert.match(r.text[1], /₹400/);
  assert.equal(balanceOf(ctx.ledger, 'c1'), 0);
});
test('locking the phone cancels a pending settlement, share or undo', () => {
  const ctx = makeCtx();
  const r = talk(ctx, 'Ramesh Yadav ka khata clear kar do', () => { ctx.locked = true; }, 'haan');
  assert.deepEqual(r.saved, []);
  assert.equal(r.text[1], 'Iske liye phone unlock kariye.');
});
test('large amounts still need two yeses, also after a correction', () => {
  assert.deepEqual(talk(makeCtx(), 'Pappu ke 50 likho', 'nahi, 5000', 'haan').saved, []);
  assert.deepEqual(talk(makeCtx(), 'Pappu ke 2500 likho', 'haan', 'nahi, 3000', 'haan').saved, []);
  assert.deepEqual(talk(makeCtx(), 'Pappu ke 2500 likho', 'haan', 'haan').saved, ['c5:2500']);
});
test('paise: shown, spoken and saved identically', () => {
  const r = talk(makeCtx(), 'Pappu ke 10.75 rupaye likho', 'haan');
  assert.match(r.text[0], /₹10\.75/);
  assert.deepEqual(r.saved, ['c5:10.75']);
  assert.equal(formatINR(10.5), '₹10.50');
  assert.equal(formatINR(-50), '−₹50');
  assert.match(amountSpeech('hi', 10.75), /दस रुपये पचहत्तर पैसे/);
});
test('balances do not drift: 0.1 + 0.2 = 0.3', () => {
  const e = (id: string, delta: number) => ({ id, ts: 0, customerId: 'a', kind: 'credit' as const, delta, source: 'app' as const });
  assert.equal(balanceOf([e('1', 0.1), e('2', 0.2)], 'a'), 0.3);
});
test('zero and absurd amounts are never saved', () => {
  assert.deepEqual(talk(makeCtx(), 'Pappu ke 0 rupaye likho', 'haan', 'haan').saved, []);
  assert.deepEqual(talk(makeCtx(), 'Pappu ke 99999999999999 rupaye likho', 'haan', 'haan').saved, []);
});
test('a quantity of zero never becomes a ₹0 entry', () => {
  const r = talk(makeCtx(), 'Pappu ke khaate mein 0 maaza likho', 'haan', 'haan');
  assert.ok(!r.text.some((t) => t.includes('₹0')));
  assert.ok(!r.saved.includes('c5:0'));
});
test('crore is understood', () => {
  assert.deepEqual(findNumbers(tokenize('do crore')).map((x) => x.value), [20000000]);
  assert.deepEqual(findNumbers(tokenize('ek crore do lakh paanch sau')).map((x) => x.value), [10200500]);
});
test('"ko … de diye" is money the shop gave; "ne … de diye" is a payment', () => {
  assert.deepEqual(talk(makeCtx(), 'Pappu ko 50 rupaye de diye', 'haan').saved, ['c5:50']);
  assert.deepEqual(talk(makeCtx(), 'Pappu ne 50 rupaye de diye', 'haan').saved, ['c5:-50']);
  assert.deepEqual(talk(makeCtx(), 'Pappu ne mujhko 50 rupaye diye', 'haan').saved, ['c5:-50']);
});
test('two customers in one entry: asks for one at a time', () => {
  const r = talk(makeCtx(), 'Pappu aur Sharma ji ke 50 likho', 'haan');
  assert.deepEqual(r.saved, []);
  assert.match(r.text[0], /Ek baar mein ek customer/);
});
test('flat and name together', () => {
  const same = talk(makeCtx(), '604 wale Ramesh Verma ke 50 likho');
  assert.equal(same.text[0], 'Ramesh Verma, 604 — ₹50 udhaar. Sahi hai?');
  assert.match(talk(makeCtx(), '604 wale Pappu ke 50 likho').text[0], /Do naam sune/);
});
test('"500 ka udhaar Pappu" is ₹500, not flat 500', () => {
  assert.match(talk(makeCtx(), '500 ka udhaar Pappu likho').text[0], /^Pappu — ₹500 udhaar/);
});
test('the second task survives when the first needs no answer', () => {
  assert.deepEqual(talk(makeCtx(), 'Pappu ka khata clear kar do aur Sharma ji ke 30 likho', 'haan').saved, ['c3:30']);
});
test('unknown item without a price: asks the price instead of looping', () => {
  const r = talk(makeCtx(), 'Pappu ke khaate mein thanda likho', 'chocolate', '20', 'haan');
  assert.equal(r.text[1], 'Kitne rupaye likhun?');
  assert.deepEqual(r.saved, ['c5:20']);
});
test('order list without an item: asks once', () => {
  const r = talk(makeCtx(), 'order list mein add karo', 'chocolate', 'haan');
  assert.ok(r.effects.some((e) => e.type === 'order' && e.order.item.toLowerCase() === 'chocolate'));
});
test('pausing without dates: the follow-up answer is used', () => {
  const r = talk(makeCtx(), '607 wale ka doodh band kar do', '21 se 24 November tak', 'haan');
  assert.ok(r.effects.some((e) => e.type === 'pause'));
});
test('sending goods is a delivery, not a debt', () => {
  const r = talk(makeCtx(), 'Sharma ji ko doodh bhejna', 'haan');
  assert.deepEqual(r.saved, []);
  assert.ok(r.effects.some((e) => e.type === 'task' && e.task.kind === 'delivery'));
});
test('English names an unknown customer', () => {
  assert.match(talk(makeCtx(), 'Mohan paid 50').text[0], /No customer called 'Mohan'/);
  assert.match(talk(makeCtx(), 'Add 50 for Mohan').text[0], /No customer called 'Mohan'/);
});

const days = (s: string) => { const r = parseDateRange(tokenize(s), now); return r && [r.from, r.to].map((t) => new Date(t).toDateString().slice(4)); };
test('date ranges', () => {
  assert.equal(days('50 se 60 rupaye'), null);
  assert.equal(days('10 se 20 rupaye'), null);
  assert.equal(days('31 se 45 november'), null);
  assert.equal(days('30 feb se 31 feb'), null);
  assert.deepEqual(days('28 se 3 tak'), ['Nov 28 2026', 'Dec 03 2026']);
  assert.deepEqual(days('5 se 8 tak'), ['Dec 05 2026', 'Dec 08 2026']);
  assert.deepEqual(days('28 november se 2 december'), ['Nov 28 2026', 'Dec 02 2026']);
  assert.deepEqual(days('30 december se 2 january'), ['Dec 30 2026', 'Jan 02 2027']);
  assert.deepEqual(days('5 se 8 january'), ['Jan 05 2027', 'Jan 08 2027']);
});
const at = (s: string) => { const w = parseWhen(tokenize(s), now); return w && new Date(w.at).toString().slice(4, 21); };
test('times', () => {
  assert.equal(at('12.50 rupaye'), null);
  assert.equal(at('25:99 baje'), null);
  assert.equal(at('saat baje'), 'Nov 28 2026 19:00');
  assert.equal(at('raat 12 baje'), 'Nov 29 2026 00:00');
  assert.equal(at('saade 6 baje'), 'Nov 28 2026 18:30');
  assert.equal(at('paune 6 baje'), 'Nov 28 2026 17:45');
  assert.equal(at('dhai baje'), 'Nov 28 2026 14:30');
  assert.equal(at('kal subah 9:30 baje'), 'Nov 29 2026 09:30');
  assert.equal(at('kal 9.30 baje subah'), 'Nov 29 2026 09:30');
});

test('being asked again never hides what a yes would save', () => {
  const r = talk(makeCtx(), 'Pappu ke 50 likho', 'hmm hmm', '', 'haan');
  assert.match(r.text[1], /^Haan ya nahi boliye\. Pappu — ₹50 udhaar/);
  assert.match(r.text[2], /Pappu — ₹50 udhaar/);
  assert.equal(r.replies[2].chips?.length, 2);
  assert.deepEqual(r.saved, ['c5:50']);
});
