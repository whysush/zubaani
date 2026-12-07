// Collecting money: how long each customer has owed, the day's summary, reminders and the UPI QR code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import jsQR from 'jsqr';
import { makeCtx, talk, TestCtx } from './helpers';
import { collectionList, daySummary, owingSince } from '../src/core/collect';
import { balances } from '../src/core/ledger';
import { upiLink } from '../src/core/khata';
import { makeQr } from '../src/qr';
import { waNumber } from '../src/statement';
import { LedgerEntry } from '../src/core/types';

const DAY = 86400000;
const NOW = new Date(2026, 10, 28, 18).getTime();
const e = (id: string, days: number, delta: number, more: Partial<LedgerEntry> = {}): LedgerEntry =>
  ({ id, ts: NOW - days * DAY, customerId: 'x', kind: delta > 0 ? 'credit' : 'payment', delta, source: 'app', ...more });

test('owed since: payments clear the oldest credits first', () => {
  assert.equal(owingSince([e('a', 40, 100), e('b', 20, 50), e('p', 10, -100)], 'x'), NOW - 20 * DAY);
  assert.equal(owingSince([e('a', 40, 100), e('b', 20, 50), e('p', 10, -60)], 'x'), NOW - 40 * DAY); // only part of the first
  assert.equal(owingSince([e('a', 40, 100), e('p', 10, -100)], 'x'), null);
  assert.equal(owingSince([e('p', 50, -30), e('a', 40, 20), e('b', 5, 40)], 'x'), NOW - 5 * DAY); // paid in advance
  assert.equal(owingSince([e('a', 40, 100), e('p', 30, -100), { ...e('r', 29, 100), kind: 'reversal', reversesId: 'p' }], 'x'), NOW - 40 * DAY); // the payment was reversed
});

function shop(): TestCtx {
  const c = makeCtx();
  const t = NOW;
  c.now = new Date(NOW);
  const at = (h: number) => t - h * 3600e3;
  c.ledger = [
    ...c.ledger.map((x) => ({ ...x, ts: NOW - 45 * DAY })),
    { id: 'today1', ts: at(3), customerId: 'c5', kind: 'credit', delta: 50, source: 'app' },
    { id: 'today2', ts: at(2), customerId: 'c2', kind: 'payment', delta: -40, mode: 'upi', source: 'app' },
    { id: 'today3', ts: at(1), customerId: 'c3', kind: 'payment', delta: -60, mode: 'cash', source: 'app' },
    { id: 'today4', ts: at(1), customerId: 'c3', kind: 'payment', delta: -10, removed: true, source: 'app' }, // taken off: not money in
    { id: 'today5', ts: at(1), customerId: 'c1', kind: 'credit', delta: 999, source: 'app' },
    { id: 'rv5', ts: at(0.5), customerId: 'c1', kind: 'reversal', delta: -999, reversesId: 'today5', source: 'app' },
    { id: 'old', ts: NOW - DAY, customerId: 'c4', kind: 'payment', delta: -100, mode: 'upi', source: 'app' },
  ];
  return c;
}

test('the day: credit given, money in by mode, and what is still owed', () => {
  const c = shop();
  const s = daySummary(c, NOW, NOW);
  assert.deepEqual([s.credit, s.creditCount, s.collected, s.collectedCount], [50, 1, 100, 2]);
  assert.deepEqual(s.byMode, { cash: 60, upi: 40, card: 0, other: 0, unsaid: 0 });
  const owed = [...balances(c.ledger).values()].filter((v) => v > 0);
  assert.deepEqual([s.toCollect, s.owingCount], [owed.reduce((a, b) => a + b, 0), owed.length]);
  assert.equal(s.over30, 4);
  const y = daySummary(c, NOW - DAY, NOW);
  assert.deepEqual([y.credit, y.collected, y.byMode.upi], [0, 100, 100]);
});
test('the collection list: the longest owed first, then the most', () => {
  const list = collectionList(shop(), NOW);
  assert.deepEqual(list.map((x) => x.customer.id), ['c4', 'c3', 'c1', 'c2', 'c5']);
  assert.deepEqual(list.map((x) => x.days), [45, 45, 45, 45, 0]);
});

test('by voice: the day and the collection list, never saving anything', () => {
  const c = shop();
  const day = talk(c, 'aaj ka hisaab');
  assert.match(day.replies[0].en, /^Today: credit ₹50, entries: 1\. Collected ₹100: UPI ₹40, cash ₹60\. To collect: ₹2,110, people: 5\./);
  assert.match(talk(c, "today's summary").replies[0].en, /^Today: credit ₹50/);
  assert.match(talk(c, 'kal ka hisaab').replies[0].en, /^Yesterday: credit ₹0, entries: 0\. Collected ₹100: UPI ₹100\./);
  const col = talk(c, 'vasooli list');
  assert.match(col.replies[0].en, /^5 people owe ₹2,110\. Owed longest: Anil Mehta, 607 ₹1,150, owed 45 days/);
  assert.equal(col.replies[0].openCollect, true);
  for (const s of ['kisse kitna lena hai', 'who owes me', 'sabse zyada udhaar kiska hai']) assert.match(talk(c, s).replies[0].en, /people owe/, s);
  assert.equal([...day.effects, ...col.effects].length, 0);
  // the older to-do question is still about to-dos
  assert.doesNotMatch(talk(c, 'Who do I have to collect money from').replies[0].en, /people owe/);
});
test('a locked phone shows neither the day nor who owes', () => {
  const c = shop(); c.locked = true;
  for (const s of ['aaj ka hisaab', 'vasooli list']) assert.match(talk(c, s).replies[0].en, /unlock/, s);
});

test('WhatsApp numbers', () => {
  assert.equal(waNumber('98765 43210'), '919876543210');
  assert.equal(waNumber('+91-98765-43210'), '919876543210');
  assert.equal(waNumber('09876543210'), '919876543210');
  assert.equal(waNumber('+44 7700 900123'), '447700900123');
  for (const bad of ['', '12345', '5876543210', 'abc', undefined]) assert.equal(waNumber(bad), null, String(bad));
});

test('the UPI QR code reads back as exactly the payment link', () => {
  for (const [amount, payee] of [[150, 'Gupta Kirana'], [1234.5, "Ram & Sons's Store"], [99999, 'राम किराना']] as const) {
    const link = upiLink('gupta.store@okicici', payee, amount, 'Gupta khata');
    const q = makeQr(link);
    const scale = 6, w = q.size * scale;
    const px = new Uint8ClampedArray(w * w * 4).fill(255);
    for (const m of q.path.matchAll(/M(\d+) (\d+)h(\d+)/g)) {
      const [x, y, run] = [Number(m[1]), Number(m[2]), Number(m[3])];
      for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < run * scale; dx++) {
        const i = ((y * scale + dy) * w + x * scale + dx) * 4;
        px[i] = px[i + 1] = px[i + 2] = 0;
      }
    }
    assert.equal(jsQR(px, w, w)?.data, link, `${amount} ${payee}`);
  }
});
