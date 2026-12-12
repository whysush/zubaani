// 2,000+ generated spoken sentences across every trade (see scripts/voice-corpus.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { corpus, run } from '../scripts/voice-corpus';

test('the voice corpus: every sentence ends in the right save, answer or question', () => {
  const cases = corpus();
  assert.ok(cases.length >= 2000, `only ${cases.length} cases`);
  const bad = cases.map((c) => run(c)).filter((r) => !r.ok);
  assert.equal(bad.length, 0, bad.slice(0, 5).map((r) => `[${r.c.trade}] ${r.why}\n${r.log.join('\n')}`).join('\n\n'));
});
