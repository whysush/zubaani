import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FESTIVALS, DEFAULT_ITEMS, festivalForecast, upcoming, istDate, previous, MIN_BEFORE } from '../src/core/festivals';
import type { Purchase } from '../src/core/types';

const at = (d: string) => Date.parse(`${d}T10:00:00+05:30`);

test('the calendar: real dates with a source, moon-sighted ones marked tentative, every festival has items', () => {
  for (const f of FESTIVALS) {
    assert.match(f.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(!Number.isNaN(Date.parse(f.date)), f.date);
    assert.match(f.source, /^DoPT O\.M\. /, f.name);
    assert.ok(DEFAULT_ITEMS[f.key]?.length, `${f.key} has items`);
  }
  for (const k of ['eid_fitr', 'eid_zuha', 'muharram']) assert.ok(FESTIVALS.filter((f) => f.key === k).every((f) => f.tentative), k);
  assert.ok(FESTIVALS.filter((f) => f.key === 'diwali').every((f) => !f.tentative));
  assert.deepEqual(FESTIVALS.filter((f) => f.key === 'diwali').map((f) => f.date), ['2026-11-08', '2027-10-29']);
  const ids = FESTIVALS.map((f) => `${f.key}@${f.date}`);
  assert.equal(new Set(ids).size, ids.length, 'no festival twice');
});

test('India time decides the day; regions filter what is shown', () => {
  assert.equal(istDate(Date.parse('2026-12-09T19:00:00Z')), '2026-12-10'); // 00:30 in India
  const dec = at('2026-12-10');
  assert.deepEqual(upcoming(dec, 'all', 30).map((f) => f.key), ['christmas', 'newyear']);
  const jan = at('2027-01-05');
  assert.deepEqual(upcoming(jan, 'south', 14).map((f) => f.key), ['pongal']);
  assert.deepEqual(upcoming(jan, 'north', 14).map((f) => f.key), ['sankranti']);
  assert.equal(previous(FESTIVALS.find((f) => f.date === '2027-10-29')!)!.date, '2026-11-08');
});

test('without enough history every suggestion is labelled general seasonal', () => {
  const f = festivalForecast({ purchases: [] }, at('2027-10-15'));
  const diwali = f.find((x) => x.key === 'diwali')!;
  assert.equal(diwali.daysLeft, 14);
  assert.ok(diwali.suggestions.length > 0);
  assert.ok(diwali.suggestions.every((s) => s.basis === 'seasonal'));
});

test("the shop's own records count only above the threshold", () => {
  const buy = (item: string, d: string): Purchase => ({ id: `${item}${d}`, at: at(d), item, source: 'app' });
  const purchases: Purchase[] = [
    // dry fruits: 4 times in the 3 weeks before Diwali 2026, once at another time
    buy('Dry fruits', '2026-10-20'), buy('Dry fruits', '2026-10-27'), buy('Dry fruits', '2026-11-02'), buy('Dry fruits', '2026-11-06'), buy('Dry fruits', '2027-03-01'),
    // ghee: only 2 before Diwali, under the threshold
    buy('Ghee', '2026-10-25'), buy('Ghee', '2026-11-05'),
    // sugar: often all year, so not special at Diwali
    ...Array.from({ length: 40 }, (_, i) => buy('Sugar', new Date(at('2026-06-01') + i * 9 * 86400e3).toISOString().slice(0, 10))),
  ];
  const d = festivalForecast({ purchases }, at('2027-10-15')).find((x) => x.key === 'diwali')!;
  const by = Object.fromEntries(d.suggestions.map((s) => [s.item, s]));
  assert.equal(by['Dry fruits'].basis, 'history');
  assert.equal(by['Dry fruits'].before, 4);
  assert.ok(by['Dry fruits'].before! >= MIN_BEFORE);
  assert.equal(by['Ghee'].basis, 'seasonal');
  assert.equal(by['Sugar'].basis, 'seasonal');
  assert.equal(d.suggestions[0].item, 'Dry fruits', 'history first');
});

test('dismissed and snoozed festivals are not shown again; the shop list replaces the default; nothing is ordered', () => {
  const now = at('2027-10-15');
  const id = 'diwali@2027-10-29';
  assert.ok(!festivalForecast({}, now, { dismissed: [id] }).some((f) => f.id === id));
  assert.ok(!festivalForecast({}, now, { snoozed: { [id]: now + 86400e3 } }).some((f) => f.id === id));
  assert.ok(festivalForecast({}, now, { snoozed: { [id]: now - 1 } }).some((f) => f.id === id));
  const own = festivalForecast({}, now, { items: { diwali: ['Kaju', 'Rangoli'] } }).find((f) => f.id === id)!;
  assert.deepEqual(own.suggestions.map((s) => s.item), ['Kaju', 'Rangoli']);
  const orders = [{ id: 'o', item: 'kaju', createdAt: now, status: 'open' as const, source: 'app' as const }];
  const withList = festivalForecast({ orders }, now, { items: { diwali: ['Kaju', 'Rangoli'] } }).find((f) => f.id === id)!;
  assert.deepEqual(withList.onList, ['Kaju']);
  assert.equal(orders.length, 1, 'the forecast never adds orders');
});
