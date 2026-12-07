// The labelled sentences (tests/eval/sentences.json): no wrong entry, and every critical one as labelled.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate } from '../scripts/evaluation';

const r = evaluate();
test('no wrong entry is saved, and nothing before a yes', () => {
  const bad = r.outcomes.filter((o) => o.silentError || o.savedBeforeYes);
  assert.deepEqual(bad.map((o) => `${o.s.id}: ${o.s.text} → ${o.saved.join(' ')}`), []);
});
test('every critical sentence is handled exactly as labelled (a release blocker)', () => {
  const bad = r.outcomes.filter((o) => o.s.critical && (!o.intentOk || !o.amountOk || o.customerOk === false));
  assert.deepEqual(bad.map((o) => `${o.s.id}: ${o.s.text}`), []);
});
test('the whole set stays above the targets of the evaluation plan', () => {
  const o = r.outcomes;
  const share = (xs: typeof o, f: (x: (typeof o)[number]) => boolean) => xs.filter(f).length / xs.length;
  assert.ok(share(o, (x) => x.intentOk) >= 0.95, 'intent');
  assert.ok(share(o.filter((x) => x.s.amount !== 0), (x) => x.amountOk) >= 0.98, 'amount');
  assert.ok(share(o.filter((x) => x.customerOk !== null), (x) => !!x.customerOk) >= 0.97, 'customer');
});
