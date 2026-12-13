// Prices come from the owner's meal plans. Nobody is asked what each meal costs, or when they will pay.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chat, sample } from '../scripts/probe';
import { EXAMPLE_MENU, menuOf, menuRates } from '../src/core/menu';

const b = sample('tiffin');
const rates = (...q: string[]) => { const r = chat(b, q), c = r.s.customers.find((x) => /soma/i.test(x.name)); return Object.fromEntries(r.s.subscriptions.filter((x) => x.customerId === c?.id).map((x) => [x.meal, x.rate])); };
const form = (diet: string, meals: string, ...more: string[]) => ['naya customer', 'Soma', diet, 'nahi', meals, 'har din', 'kal se', 'Flat 302 Sai Residency', '9876543210', ...more];

test('the form never asks for a price or how they pay when a meal plan fits', () => {
  for (const diet of ['veg', 'non veg', 'jain']) { const r = chat(b, form(diet, 'teeno')); for (const o of r.out) assert.doesNotMatch(o.en, /price|cost|\bpay/i); assert.equal(r.state.intake!.at, 'check', diet); }
});
test('the price is that of the plan for this food and these meals', () => {
  assert.deepEqual(rates(...form('veg', 'breakfast lunch dinner', 'haan')), { breakfast: 45, lunch: 95, dinner: 100 });
  assert.deepEqual(rates(...form('non veg', 'breakfast lunch dinner', 'haan')), { breakfast: 65, lunch: 130, dinner: 145 });
  assert.deepEqual(rates(...form('non veg', 'lunch', 'haan')), { lunch: 140 });
  assert.deepEqual(rates(...form('jain', 'lunch aur dinner', 'haan')), { lunch: 95, dinner: 105 });
  assert.deepEqual(rates(...form('veg', 'breakfast aur dinner', 'haan')), { breakfast: 50, dinner: 110 }, 'no such plan: meal by meal');
});
test('each meal said with its own price keeps it', () => {
  const want = { breakfast: 50, lunch: 100, dinner: 120 };
  for (const q of ['breakfast 50 lunch 100 dinner 120', 'breakfast 50 rupaye, lunch 100 rupaye aur dinner 120 rupaye', '50 ka breakfast 100 ka lunch 120 ka dinner', 'breakfast pachaas lunch sau dinner ek sau bees', 'ब्रेकफास्ट पचास लंच सौ डिनर एक सौ बीस', 'breakfast ka 50, lunch ka 100 aur dinner ka 120'])
    assert.deepEqual(rates(...form('veg', 'teeno', q, 'haan')), want, q);
  assert.deepEqual(rates(...form('veg', 'teeno', 'lunch 80', 'haan')), { breakfast: 45, lunch: 80, dinner: 100 });
  assert.deepEqual(rates(...form('veg', 'lunch dinner', 'lunch ka 90 kar do', 'haan')), { lunch: 90, dinner: 105 });
  assert.deepEqual(chat(b, ['soma ko roz lunch 80 dinner 90 chahiye']).state.intake!.d.rates, { lunch: 80, dinner: 90 });
  assert.deepEqual(chat(b, ['soma ko roz lunch aur dinner chahiye 100 rupaye']).state.intake!.d.rates, { lunch: 100, dinner: 100 });
});
test('a meal that no plan has is asked about once, and its price cannot be left out', () => {
  const s = { ...b, profile: { ...b.profile!, menu: EXAMPLE_MENU.filter((p) => p.diet === 'veg') } }, r = chat(s, form('non veg', 'lunch aur dinner'));
  assert.equal(r.state.intake!.at, 'price'); assert.equal(chat(s, [...form('non veg', 'lunch aur dinner'), '#in:skip']).state.intake!.at, 'price');
  const x = chat(s, [...form('non veg', 'lunch aur dinner'), 'lunch 150 dinner 160']); assert.equal(x.state.intake!.at, 'check'); assert.deepEqual(x.state.intake!.d.rates, { lunch: 150, dinner: 160 });
});
test('a changed mind about food or meals changes the price too', () => {
  assert.deepEqual(rates(...form('veg', 'lunch', '#in:go:diet', 'non veg', 'haan')), { lunch: 140 });
});
test('a book from before there were plans keeps its own prices', () => {
  const p = { trade: 'tiffin' as const, setUp: true, services: [{ name: 'Lunch tiffin', price: 85 }, { name: 'Dinner tiffin', price: 95 }] };
  assert.deepEqual(menuRates(p, 'nonveg', ['lunch', 'dinner']).rates, { lunch: 85, dinner: 95 }); assert.deepEqual(menuOf({ ...p, menu: [] }), []);
});
