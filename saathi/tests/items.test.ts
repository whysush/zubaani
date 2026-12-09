// One credit, with what it was for: "100 ka doodh aur 100 ki bread" is one ₹200 entry with two lines.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { interpret } from '../src/core/interpret';
import { step, initialEngine } from '../src/core/engine';
import { makeCtx, talk } from './helpers';

const entries = (r: ReturnType<typeof talk>) => r.effects.flatMap((e) => (e.type === 'ledger' ? [e.entry] : []));

test('items said with the credit become one entry with lines, never two entries', () => {
  const ctx = makeCtx('hi');
  for (const [said, total, lines] of [
    ['Pappu ke khate mein 100 ka doodh aur 100 ki bread', 200, [['Doodh', 100], ['Bread', 100]]],
    ['Pappu 100 doodh 100 bread', 200, [['Doodh', 100], ['Bread', 100]]],
    ['Pappu doodh 100, bread 50', 150, [['Doodh', 100], ['Bread', 50]]],
    ['Pappu ko 2 kilo atta 120 aur 30 ka sabun', 150, [['2 Kilo Atta', 120], ['Sabun', 30]]],
  ] as const) {
    const a = interpret(said, ctx, 'hi').actions;
    assert.equal(a.length, 1, said);
    assert.equal(a[0].amount.value, total, said);
    assert.deepEqual(a[0].lines!.map((l) => [l.name, l.amount]), lines, said);
  }
  // two customers are still two entries
  assert.equal(interpret('Pappu ko 100 udhaar aur Anil ko 50 udhaar', ctx, 'hi').actions.length, 2);
  // one item is just the item
  assert.equal(interpret('Pappu ko 100 ka doodh', ctx, 'hi').actions[0].lines, undefined);
});

test('the card shows the breakdown; the saved entry keeps it and its total', () => {
  const r = talk(makeCtx('en'), 'Pappu ke khate mein 100 ka doodh aur 100 ki bread', 'yes');
  assert.equal(r.replies[0].en, 'Pappu — ₹200 credit — Doodh ₹100 + Bread ₹100. Correct?');
  const [e] = entries(r);
  assert.equal(e.delta, 200);
  assert.deepEqual(e.items, [{ name: 'Doodh', amount: 100 }, { name: 'Bread', amount: 100 }]);
  assert.equal(e.item, 'Doodh, Bread');
});

test('items that add to less than the total: the rest is shown as not itemised, never given a name', () => {
  const r = talk(makeCtx('en'), 'Pappu ko 200 udhaar, 100 doodh aur 50 bread', 'yes');
  assert.match(r.replies[0].en, /— ₹200 credit — Doodh ₹100 \+ Bread ₹50 \+ ₹50 other, not itemised\./);
  const [e] = entries(r);
  assert.equal(e.delta, 200);
  assert.deepEqual(e.items!.map((l) => l.name), ['Doodh', 'Bread']);
});

test('items that add to more than the total: asked which is right, then read back', () => {
  let r = talk(makeCtx('en'), 'Pappu ko 200 udhaar, 150 doodh aur 100 bread', '₹250', 'yes');
  assert.match(r.replies[0].en, /^The items add up to ₹250, but you said ₹200\. Which is right\?/);
  assert.equal(entries(r)[0].delta, 250);
  assert.equal(entries(r)[0].items!.length, 2);
  // the smaller one: the items cannot all be in it, so they are dropped, not squeezed
  r = talk(makeCtx('en'), 'Pappu ko 200 udhaar, 150 doodh aur 100 bread', '₹200', 'yes');
  assert.equal(entries(r)[0].delta, 200);
  assert.equal(entries(r)[0].items, undefined);
});

test('a plain credit asks what it was for on the card; a plain yes saves the total as it is', () => {
  let r = talk(makeCtx('en'), 'Pappu ko 200 udhaar', 'yes');
  assert.match(r.replies[0].hint!, /100 doodh, 100 bread/);
  assert.equal(r.replies[0].speech!.includes('100 doodh'), false, 'the hint is not read aloud');
  assert.equal(entries(r)[0].items, undefined);
  r = talk(makeCtx('en'), 'Pappu ko 200 udhaar', '100 doodh, 100 bread', 'yes');
  assert.equal(r.replies[1].en, 'Pappu — ₹200 credit — Doodh ₹100 + Bread ₹100. Correct?');
  assert.deepEqual(entries(r)[0].items!.map((l) => l.amount), [100, 100]);
  r = talk(makeCtx('en'), 'Pappu ko 200 udhaar', '100 ka doodh', 'yes');
  assert.match(r.replies[1].en, /Doodh ₹100 \+ ₹100 other, not itemised/);
  assert.equal(entries(r)[0].delta, 200);
  // more than the card: the amount goes up and is read back before anything is saved
  r = talk(makeCtx('en'), 'Pappu ko 200 udhaar', '150 doodh aur 100 bread');
  assert.match(r.replies[1].en, /₹250 credit/);
  assert.equal(entries(r).length, 0);
});

test('answers that are not items still work on the card', () => {
  let r = talk(makeCtx('en'), 'Pappu ko 200 udhaar', 'nahi 300', 'yes');
  assert.equal(entries(r)[0].delta, 300);
  r = talk(makeCtx('en'), 'Pappu ko 200 udhaar', 'Anil ko 50 udhaar', 'yes');
  assert.deepEqual(entries(r).map((e) => [e.customerId, e.delta]), [['c4', 50]]);
  r = talk(makeCtx('en'), 'Pappu ko 200 udhaar', 'aur 100', 'yes');
  assert.equal(entries(r)[0].delta, 300);
});

test('the typed form passes its item lines through the same read-back', () => {
  const ctx = makeCtx('en');
  let s = initialEngine('en');
  const r1 = step(s, { kind: 'form', customerId: 'c5', type: 'add_credit', amount: 200, lines: [{ name: 'Doodh', amount: 120 }], source: 'app', lang: 'en' }, ctx);
  assert.match(r1.reply.en, /Doodh ₹120 \+ ₹80 other, not itemised/);
  s = r1.state;
  const r2 = step(s, { kind: 'text', text: 'yes', source: 'app', via: 'tap' }, ctx);
  const e = r2.effects.find((x) => x.type === 'ledger');
  assert.ok(e?.type === 'ledger' && e.entry.delta === 200 && e.entry.items?.[0].name === 'Doodh');
});
