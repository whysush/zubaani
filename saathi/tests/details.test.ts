// A new customer is saved, then asked for the place, a nickname and the phone, each skippable.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx, talk } from './helpers';

const last = (ctx: ReturnType<typeof makeCtx>) => ctx.customers.at(-1)!;

test('after a new customer is saved: place, then nickname, then phone', () => {
  const ctx = makeCtx('en');
  const r = talk(ctx, 'Kavita ko 200 udhaar', 'yes', 'yes', 'B-12 Lotus building', 'Kavvu', '98765 43210');
  assert.match(r.replies[2].en, /^Done\. Where does Kavita live\?/);
  assert.match(r.replies[3].en, /Any other name people use for Kavita\?/);
  assert.match(r.replies[4].en, /Kavita's phone number\?/);
  assert.match(r.replies[5].en, /Kavita's details are saved/);
  const c = last(ctx);
  assert.deepEqual([c.name, c.aliases, c.flat, c.building, c.phone], ['Kavita', ['Kavvu'], 'B-12', 'Lotus Building', '9876543210']);
  assert.deepEqual(r.saved.length, 1, 'the money is saved once, before the questions');
  assert.equal(r.state.phase.k, 'idle');
});

test('each step can be skipped; "bas" ends them; cancelling never undoes the save', () => {
  let ctx = makeCtx('hi');
  let r = talk(ctx, 'naya khata Suresh', 'haan', 'aage', 'bas');
  assert.equal(r.state.phase.k, 'idle');
  assert.deepEqual(last(ctx).aliases, []);
  assert.equal(last(ctx).name, 'Suresh');
  ctx = makeCtx('en');
  r = talk(ctx, 'Kavita ko 200 udhaar', 'yes', 'yes', 'chhodo');
  assert.match(r.replies[3].en, /details are saved/);
  assert.equal(r.saved.length, 1);
  ctx = makeCtx('en');
  r = talk(ctx, 'Kavita ko 200 udhaar', 'yes', 'yes', '+skip', '+skip', '+skip');
  assert.equal(r.state.phase.k, 'idle');
});

test('a nickname already used by someone else is never taken from them; it is shared only on yes', () => {
  let ctx = makeCtx('en');
  let r = talk(ctx, 'Kavita ko 200 udhaar', 'yes', 'yes', '+skip', 'Pappu');
  assert.match(r.replies[4].en, /“Pappu” is already Pappu\. Use it for Kavita too\?/);
  ctx = makeCtx('en');
  talk(ctx, 'Kavita ko 200 udhaar', 'yes', 'yes', '+skip', 'Pappu', 'no');
  assert.deepEqual(last(ctx).aliases, []);
  assert.ok(ctx.customers.find((c) => c.id === 'c5')!.name === 'Pappu', 'Pappu keeps his name');
  ctx = makeCtx('en');
  talk(ctx, 'Kavita ko 200 udhaar', 'yes', 'yes', '+skip', 'Pappu', 'yes');
  assert.deepEqual(last(ctx).aliases, ['Pappu']);
});

test('"his name is Guddu" keeps only the name; a flat number is a place, not money', () => {
  const ctx = makeCtx('hi');
  const r = talk(ctx, 'Kavita ko 200 udhaar', 'haan', 'haan', '302', 'uska naam Guddu hai');
  assert.deepEqual([last(ctx).aliases, last(ctx).flat], [['Guddu'], '302']);
  assert.equal(r.saved.length, 1, '302 was not taken as an amount');
});

test('a wrong phone number is asked again; a new sentence is handled instead of being stored', () => {
  let ctx = makeCtx('en');
  let r = talk(ctx, 'Kavita ko 200 udhaar', 'yes', 'yes', '+skip', '+skip', '12345');
  assert.match(r.replies[5].en, /10 digits/);
  assert.equal(last(ctx).phone, undefined);
  ctx = makeCtx('en');
  r = talk(ctx, 'Kavita ko 200 udhaar', 'yes', 'yes', 'Pappu ko 50 udhaar', 'yes');
  assert.deepEqual(r.saved.map((x) => x.split(':')[1]), ['200', '50']);
  assert.deepEqual(last(ctx).aliases, []);
});

test('"haan" is not a customer name; a name taken for the item is dropped once it is the customer', () => {
  const ctx = makeCtx('en');
  const r = talk(ctx, 'Kavita 200 udhaar', 'yes', 'Kavita', 'yes');
  assert.match(r.replies[1].en, /Whose account\?/);
  assert.ok(!ctx.customers.some((c) => c.name === 'Yes'));
  assert.equal(r.replies[3].en, 'Kavita — ₹200 credit. Correct?');
});

test('a locked phone (a helper at the counter) saves the customer without the questions', () => {
  const ctx = makeCtx('en', true);
  const r = talk(ctx, 'Kavita ko 200 udhaar', 'yes', 'yes');
  assert.equal(r.replies[2].en, 'Done.');
  assert.equal(r.state.phase.k, 'idle');
});
