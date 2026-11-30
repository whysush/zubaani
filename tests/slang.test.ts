// How people really talk about paying back: "lauta diye", "wapis kardiye", "chuka diya", "pura", "aadha".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx, talk } from './helpers';
import { Lang } from '../src/core/lang/langs';

// Ramesh Verma owes 120. The number is the change to what he owes; 0 = nothing may be saved.
const CASES: [Lang, number, string][] = [
['hi',-50,'Ramesh Verma ne 50 lauta diye'],['hi',-50,'Ramesh Verma ne 50 lautadiye'],['hi',-50,'Ramesh Verma ne 50 rupay lauta diya'],['hi',-50,'Ramesh Verma 50 lauta gaya'],['hi',-50,'Ramesh Verma ne 50 wapis kardiye'],['hi',-50,'Ramesh Verma ne 50 wapas kar diye'],['hi',-50,'Ramesh Verma ne 50 vapas kardiya'],['hi',-50,'Ramesh Verma ne 50 wapis de diye'],['hi',-50,'Ramesh Verma ne 50 chuka diye'],['hi',-50,'Ramesh Verma ne 50 chukadiya'],['hi',-50,'Ramesh Verma ne udhari ke 50 chuka diya'],['hi',-50,'Ramesh Verma ne 50 ada kar diye'],['hi',-50,'Ramesh Verma ne 50 utaar diye'],['hi',-50,'Ramesh Verma ne 50 dediye'],['hi',-50,'Ramesh Verma ne 50 gpay kardiye'],['hi',-50,'Ramesh Verma ne 50 ka udhaar bhar diya'],['hi',-50,'Ramesh Verma ne mujhe 50 lauta diye'],['hi',-50,'Ramesh Verma ne 50 de diye hain wapis'],['hi',-50,'रमेश वर्मा ने 50 लौटा दिए'],['hi',-50,'रमेश वर्मा ने 50 रुपये वापस कर दिए'],['hi',-50,'रमेश वर्मा ने 50 रुपये चुका दिए'],['en',-50,'Ramesh Verma returned 50'],['en',-50,'Ramesh Verma paid back 50'],['en',-50,'Ramesh Verma gave back 50'],
['hi',-120,'Ramesh Verma ne pura udhari chuka diya'],['hi',-120,'Ramesh Verma ne poora paisa lauta diya'],['hi',-120,'Ramesh Verma ne sara udhaar wapis kardiya'],['hi',-120,'Ramesh Verma ne udhari chuka diya'],['hi',-120,'Ramesh Verma ne sab paise de diye'],['hi',-120,'Ramesh Verma ka pura hisaab ho gaya'],['hi',-120,'रमेश वर्मा ने पूरा उधार चुका दिया'],['en',-120,'Ramesh Verma paid everything'],['en',-120,'Ramesh Verma paid the full amount'],['en',-120,'Ramesh Verma cleared his dues'],
['hi',-60,'Ramesh Verma ne aadha chuka diya'],['hi',-60,'Ramesh Verma ne half paisa lauta diya'],['hi',-60,'Ramesh Verma ne aadhe paise wapis kardiye'],['hi',-60,'Ramesh Verma ne aadha udhaar de diya'],['hi',-60,'रमेश वर्मा ने आधा उधार चुका दिया'],['en',-60,'Ramesh Verma paid half'],['en',-60,'Ramesh Verma returned half the money'],['hi',-60,'Ramesh Verma ka aadha udhaar maaf kardo'],['hi',-50,'Ramesh Verma ne aadhe paise yaani 50 diye'],
['hi',50,'maine Ramesh Verma ko 50 lauta diye'],['hi',50,'maine Ramesh Verma ko 50 wapis kardiye'],['hi',50,'humne Ramesh Verma ko 50 wapas diye'],['en',50,'I returned 50 to Ramesh Verma'],['en',50,'I paid back 50 to Ramesh Verma'],
['hi',0,'Ramesh Verma ne 50 nahi lautaye'],['hi',0,'Ramesh Verma ne abhi tak udhari nahi chukayi'],['hi',0,'Ramesh Verma 50 lauta dega'],['hi',0,'Ramesh Verma kal udhari chukayega'],['en',0,'Ramesh Verma will return 50 tomorrow'],['en',0,"Ramesh Verma hasn't returned 50"],
];
for (const [l, want, s] of CASES) test(`${want} (${l}) ${s}`, () => {
  const r = talk(makeCtx(l), s, 'haan');
  assert.deepEqual(r.saved, want ? [`c2:${want}`] : [], r.replies.map((x) => x.en).join(' / '));
  const e = r.effects.find((x) => x.type === 'ledger');
  if (e?.type === 'ledger') assert.ok(!e.entry.item || ['gpay', 'yaani'].includes(e.entry.item), `a verb became the item: ${e.entry.item}`);
});

const ctxOwing = (n: number) => { const c = makeCtx(); c.ledger = [{ id: 'o', ts: 1, customerId: 'c5', kind: 'credit', delta: n, source: 'app' }]; return c; };
test('half is exact to the paisa, follows the customer, and is never ₹0.50', () => {
  assert.deepEqual(talk(ctxOwing(75), 'Pappu ne aadha chuka diya', 'haan').saved, ['c5:-37.5']);
  assert.match(talk(ctxOwing(75), 'Pappu ne aadha chuka diya').replies[0].en, /₹37\.50 paid/);
  assert.deepEqual(talk(makeCtx(), 'Ramesh Verma ne aadha chuka diya', 'nahi, Sharma ji', 'haan').saved, ['c3:-280']);
  assert.deepEqual(talk(makeCtx(), 'Ramesh Verma ne aadha chuka diya', 'nahi, 50', 'haan').saved, ['c2:-50']);
  assert.deepEqual(talk(makeCtx(), 'Pappu ne aadha chuka diya', 'haan').saved, []); // owes nothing
  assert.deepEqual(talk(makeCtx(), 'Ramesh ji ne aadha chuka diya', 'haan').saved, []);
  assert.deepEqual(talk(makeCtx(), 'Ramesh ji ne aadha chuka diya', '@c1', 'haan').saved, ['c1:-170']);
});
test('if the balance changes before the yes, half is worked out and read again', () => {
  const ctx = ctxOwing(100);
  const r = talk(ctx, 'Pappu ne aadha chuka diya', () => { ctx.ledger = [...ctx.ledger, { id: 'x', ts: 2, customerId: 'c5', kind: 'credit', delta: 100, source: 'app' }]; }, 'haan');
  assert.deepEqual(r.saved, []);
  assert.match(r.replies[1].en, /₹100 paid/);
});
test('half and full are refused on a locked phone, without showing the balance', () => {
  for (const s of ['Ramesh Verma ne aadha chuka diya', 'Ramesh Verma ne pura udhari chuka diya']) {
    const r = talk(makeCtx('hi', true), s, 'haan');
    assert.deepEqual(r.saved, []);
    assert.ok(!/60|120/.test(r.replies[0].en + r.replies[0].text), s);
    const ctx = makeCtx();
    assert.deepEqual(talk(ctx, s, () => { ctx.locked = true; }, 'haan').saved, [], s);
  }
});
test('"aadha kilo" is a weight, "pura packet" a thing', () => {
  for (const s of ['Pappu ke khaate mein aadha kilo cheeni 30 likho', 'Pappu ke khaate mein pura packet biscuit 30 likho', 'add half kg sugar 30 for Pappu']) assert.deepEqual(talk(makeCtx(), s, 'haan').saved, ['c5:30'], s);
  for (const s of ['Pappu ke 50 likho', 'Pappu ne 50 liye', 'Pappu ko 50 de diye', 'Pappu ke khaate mein 50 bhar do', 'Pappu ko 50 dediye']) assert.ok(!talk(makeCtx(), s, 'haan').saved.some((x) => x.includes('-')), s);
});
test('"no" and "theek nahi hai" never save a repayment', () => {
  for (const s of ['Ramesh Verma ne aadha chuka diya', 'Ramesh Verma ne pura paisa lauta diya', 'Ramesh Verma ne 50 wapis kardiye']) for (const no of ['nahi', 'theek nahi hai', 'haan galat hai']) assert.deepEqual(talk(makeCtx(), s, no).saved, [], `${s} / ${no}`);
});
test('goods brought back come off at their price, after asking', () => {
  const r = talk(makeCtx(), 'Ramesh Verma ne maaza wapis kardiya', 'haan');
  assert.match(r.replies[0].en, /take off ₹20 — Maaza/);
  assert.deepEqual(r.saved, ['c2:-20']);
});
