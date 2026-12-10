// Stock bought for the shop, and restocking suggestions from its own history.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx, talk, TestCtx } from './helpers';
import { restockInsights } from '../src/core/stock';
import { Purchase } from '../src/core/types';

const BOUGHT: [string, Partial<Purchase>][] = [
  ['Raju se 20 packet doodh liye 600 mein', { item: 'Doodh', qty: 20, unit: 'packet', cost: 600, supplierId: 's1' }],
  ['Amul wale se 10 kg cheeni aayi 450 ki', { item: 'Cheeni', qty: 10, unit: 'kg', cost: 450, supplierId: 's1' }],
  ['Bought 10 kg sugar for 450 from Raju', { item: 'Sugar', qty: 10, unit: 'kg', cost: 450, supplierId: 's1' }],
  ['stock aaya 5 cylinder', { item: 'Cylinder', qty: 5, cost: undefined, supplierId: undefined }],
  ['maal aaya 20 packet doodh 600 ka', { item: 'Doodh', qty: 20, cost: 600, supplierId: undefined }],
];
for (const [said, want] of BOUGHT) {
  test(`bought: ${said}`, () => {
    const c = makeCtx();
    const asked = talk(c, said);
    assert.match(asked.replies[0].en, /^Bought from .*Save it\? It won't go in any customer's khata\.$/);
    assert.equal(asked.effects.length, 0, 'saved before the yes');
    const t = talk(c, said, 'haan');
    const e = t.effects.find((x) => x.type === 'purchase');
    assert.ok(e?.type === 'purchase', JSON.stringify(t.effects));
    for (const [k, v] of Object.entries(want)) assert.deepEqual(e.purchase[k as keyof Purchase], v, k);
    assert.deepEqual(t.saved, [], 'a customer’s khata changed');
  });
}
test('customer sentences stay customer entries, and plans stay plans', () => {
  const kinds = (s: string) => talk(makeCtx(), s, 'haan').effects.map((e) => (e.type === 'ledger' ? `ledger:${e.entry.delta}` : e.type));
  assert.deepEqual(kinds('Ramesh Verma se 100 liye'), ['ledger:-100']);
  assert.deepEqual(kinds('Pappu ne 20 ka doodh liya'), ['ledger:20']);
  assert.deepEqual(kinds('Raju se 500 lene hain'), ['task']);
  assert.deepEqual(kinds('Amul se kal 10 doodh mangwana'), ['order']);
  assert.deepEqual(kinds('Raju ko call karna'), ['task']);
  assert.match(talk(makeCtx(), 'Raju se doodh liya').replies[0].en, /How much doodh came in/);
});
test('a purchase can be undone, and stays in the log as cancelled', () => {
  const c = makeCtx();
  talk(c, 'Raju se 20 packet doodh liye 600 mein', 'haan');
  const t = talk(c, 'Pichhli entry cancel karo');
  assert.match(t.replies[0].en, /Purchases: Doodh/);
});
test('a locked phone records no purchases and shows no suggestions', () => {
  const c = makeCtx('hi', true);
  for (const s of ['Raju se 20 packet doodh liye 600 mein', 'kya mangana hai']) {
    const t = talk(c, s, 'haan');
    assert.match(t.replies[0].en, /unlock/, s);
    assert.equal(t.effects.length, 0, s);
  }
});

// ---------------- restocking ----------------
const DAY = 86400000;
const NOW = new Date(2026, 10, 28, 10).getTime();
const buy = (item: string, daysAgo: number, qty = 20, more: Partial<Purchase> = {}): Purchase => ({ id: `${item}${daysAgo}`, at: NOW - daysAgo * DAY, item, qty, unit: 'packet', cost: 600, supplierId: 's1', source: 'app', ...more });
const goods = makeCtx();

test('a steady item that is due: the evidence, the usual amount, the supplier', () => {
  const [r] = restockInsights([buy('Doodh', 41), buy('Doodh', 31), buy('Doodh', 20), buy('milk', 10)], goods, NOW);
  assert.deepEqual([r.label, r.count, r.windowDays, r.everyDays, r.sinceDays, r.usualQty, r.unit, r.usualCost, r.supplierId, r.due, r.enough], ['Doodh', 4, 31, 10, 10, 20, 'packet', 600, 's1', true, true]);
  assert.deepEqual(r.gaps, [10, 11, 10]); // "milk" and "Doodh" are one item
});
test('no suggestion from fewer than 3 purchases, or from an irregular history', () => {
  const [few] = restockInsights([buy('Cheeni', 20), buy('Cheeni', 5)], goods, NOW);
  assert.deepEqual([few.enough, few.reason, few.due], [false, 'few', false]);
  const [odd] = restockInsights([buy('Atta', 60), buy('Atta', 58), buy('Atta', 20), buy('Atta', 19)], goods, NOW);
  assert.deepEqual([odd.enough, odd.reason, odd.due], [false, 'irregular', false]);
});
test('not due yet, and running out faster', () => {
  const [r] = restockInsights([buy('Doodh', 50), buy('Doodh', 40), buy('Doodh', 30), buy('Doodh', 24), buy('Doodh', 3)], goods, NOW);
  assert.equal(r.due, false);
  const [f] = restockInsights([buy('Cheeni', 40), buy('Cheeni', 30), buy('Cheeni', 20), buy('Cheeni', 15)], goods, NOW);
  assert.equal(f.trend, 'faster');
});
test('cancelled purchases and same-day purchases do not count twice', () => {
  const [r] = restockInsights([buy('Doodh', 30), buy('Doodh', 20), buy('Doodh', 20, 5, { id: 'same' }), buy('Doodh', 10), buy('Doodh', 1, 20, { id: 'x', cancelled: true })], goods, NOW);
  assert.deepEqual([r.gaps, r.sinceDays, r.count], [[10, 10], 10, 4]);
});
test('by voice: only due items, with no change to anything', () => {
  const c: TestCtx = makeCtx();
  c.purchases = [buy('Doodh', 41), buy('Doodh', 31), buy('Doodh', 20), buy('Doodh', 10), buy('Cheeni', 3)];
  const t = talk(c, 'kya mangana hai');
  assert.match(t.replies[0].en, /^Due now, going by past purchases, 1 in all: Doodh \(20 packet\)$/);
  assert.equal(t.effects.length, 0);
});
