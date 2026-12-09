// Opening an account in one sentence, and never taking command words for a name.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx, talk, TestCtx } from './helpers';
import { Customer } from '../src/core/types';
import { Lang } from '../src/core/lang/langs';
import { balanceOf } from '../src/core/ledger';
import { matchCustomer } from '../src/core/match';
import { tidyFlat } from '../src/core/account';

function open(s: string, lang: Lang = 'hi', ctx: TestCtx = makeCtx(lang), ...answers: string[]) {
  const r = talk(ctx, s, ...(answers.length ? answers : ['haan']));
  const made = r.effects.flatMap((e) => (e.type === 'customer' ? [e.customer] : []));
  const c = made[0];
  return { r, ctx, made, c, owes: c && balanceOf(ctx.ledger, c.id), got: c && [c.name, c.flat, c.building, c.place, c.landmark] };
}

test('the two reported sentences', () => {
  for (const [s, building] of [
    ['a504 mishra ji open new khata with 300 rs added to their khata', undefined],
    ['a504 florence building mein mishra ji rehte hai unka naya khata kholo aur unke wale mein 300rs add karo khate mein', 'Florence Building'],
  ] as const) {
    const first = talk(makeCtx(), s);
    assert.match(first.replies[0].en, /^New account: Mishra ji — Flat A-504.*₹300 credit\. Correct\?$/);
    assert.deepEqual(first.effects, [], 'nothing is created before a yes');
    const o = open(s);
    assert.deepEqual(o.got, ['Mishra ji', 'A-504', building, undefined, undefined]);
    assert.equal(o.made.length, 1);
    assert.equal(o.owes, 300);
    // and from now on they are found by name, flat and building
    for (const x of ['Mishra ji ke 20 likho', 'A504 wale ke 20 likho', 'a-504 ke khate mein 20 likho', '504 wale ke 20 likho']) assert.deepEqual(talk(o.ctx, x, 'haan').saved, [`${o.c.id}:20`], x);
  }
});

const M = 'Mishra ji';
for (const [s, name, flat, building, place, landmark, owes] of [
  ['Mishra ji ka naya khata kholo', M], ['naya khata kholo Mishra ji ka', M], ['Mishra ji ka khata kholo', M], ['Mishra ji ka naya khaata khol do', M], ['Mishra ji ke naam ka naya khata banao', M],
  ['Mishra ji ka khata khol do aur 300 likh do', M, , , , , 300], ['Mishra ji ka naya khata kholo, 300 rupaye udhaar', M, , , , , 300],
  ['Mishra ji A-504 Florence building ka naya khata banao 300 udhaar ke saath', M, 'A-504', 'Florence Building', , , 300],
  ['A 504 Florence building mein Mishra ji ka naya khata kholo', M, 'A-504', 'Florence Building'],
  ['flat number 504 mein Mishra ji rehte hain unka khata kholo 250 rupaye ke saath', M, '504', , , , 250],
  ['flat B 12 Sai Residency Suresh Gupta naya khata', 'Suresh Gupta', 'B-12', 'Sai Residency'],
  ['a504 florence mein mishra ji rehte hai unka naya khata kholo', M, 'A-504', 'Florence'],
  ['naya customer Suresh Gupta flat 204 Sai Residency', 'Suresh Gupta', '204', 'Sai Residency'],
  ['Suresh Gupta ko add karo flat 204 mein rehte hain', 'Suresh Gupta', '204'],
  ['naya grahak jodo Mohan, Station Road pe rehta hai, Shiv Mandir ke paas', 'Mohan', , , 'Station Road', 'Shiv Mandir'],
  ['Lakshmi aunty ka naya khata kholo, Sector 12, 1500 rupaye', 'Lakshmi aunty', , , 'Sector 12', , 1500],
  ['open a new account for Mishra ji in A-504 Florence building with 300 rupees', M, 'A-504', 'Florence Building', , , 300],
  ['create new customer Suresh Gupta, flat 204, Sai Residency, near Shiv Mandir', 'Suresh Gupta', '204', 'Sai Residency', , 'Shiv Mandir'],
  ['add customer Mohan', 'Mohan'], ['new account for Mohan', 'Mohan'], ['add a new customer called Mohan Lal', 'Mohan Lal'],
  ['Mr Mishra lives in A504 Florence building, open his account and add 300', 'Mr Mishra', 'A-504', 'Florence Building', , , 300],
  ['add a new customer named Lakshmi who lives on Station Road', 'Lakshmi', , , 'Station Road'],
  ['A-504 Florence building wale Mishra ji ke 300 likho', M, 'A-504', 'Florence Building', , , 300],
  ['A504 Florence building mein Mishra ji rehte hain unke 300 likho', M, 'A-504', 'Florence Building', , , 300],
  ['मिश्रा जी का नया खाता खोलो और 300 रुपये लिखो', 'मिश्रा जी', , , , , 300],
  ['naya khata kholo Mishra ji ka 10.50 rupaye', M, , , , , 10.5],
] as [string, string, string?, string?, string?, string?, number?][]) test(`opens: ${s}`, () => {
  const o = open(s);
  assert.deepEqual(o.got, [name, flat, building, place, landmark], o.r.replies.map((x) => x.en).join(' / '));
  assert.equal(o.owes, owes ?? 0);
  assert.equal(o.made.length, 1);
});

for (const [l, s, name] of [
  ['bn', 'মোহনের নতুন খাতা খোলো', 'মোহন'], ['mr', 'मोहन यांचे नवीन खाते उघडा', 'मोहन'], ['te', 'మోహన్ గారి కొత్త ఖాతా తెరువు', 'మోహన్'], ['ta', 'மோகன் புதிய கணக்கு திற', 'மோகன்'], ['gu', 'મોહનનું નવું ખાતું ખોલો', 'મોહન'],
  ['ur', 'موہن کا نیا کھاتہ کھولو', 'موہن'], ['kn', 'ಮೋಹನ್ ಹೊಸ ಖಾತೆ ತೆರೆಯಿರಿ', 'ಮೋಹನ್'], ['or', 'ମୋହନଙ୍କ ନୂଆ ଖାତା ଖୋଲ', 'ମୋହନ'], ['ml', 'മോഹന്റെ പുതിയ കണക്ക് തുറക്കൂ', 'മോഹൻ'], ['pa', 'ਮੋਹਨ ਦਾ ਨਵਾਂ ਖਾਤਾ ਖੋਲ੍ਹੋ', 'ਮੋਹਨ'],
] as [Lang, string, string][]) test(`opens (${l}): ${s}`, () => assert.equal(open(s, l).c?.name, name));

test('command words and pronouns never become a customer', () => {
  for (const s of ['unke khate mein 300 likho', 'uske khaate mein 50 add karo', 'unka 50 likho', 'iske 50 likho', 'is bande ke 50 likho', 'add 50 to his account', 'add 300 to their khata', 'her account add 50', 'please wala khata mein 50 likho', 'open khata mein 50 likho', 'उनके खाते में 300 लिखो', 'uske 50 hatado', 'usne 50 diye', 'unse 50 liye']) {
    const r = talk(makeCtx(), s, 'haan', 'haan');
    assert.deepEqual(r.effects, [], `${s}: ${r.replies.map((x) => x.en).join(' / ')}`);
  }
});
test('an unknown "Mishra ji" keeps the name', () => {
  for (const s of ['Mishra ji ke khaate mein 300rs add karo', 'Mishra ji ke 300 likho', 'Mishra ji ne 300 diye']) {
    const o = open(s, 'hi', makeCtx(), 'haan', 'haan');
    assert.equal(o.c?.name, 'Mishra ji', s);
    assert.equal(Math.abs(o.owes!), 300);
  }
});
test('no name: asks for it, and a yes is not a name', () => {
  for (const s of ['naya khata kholo', 'naye customer ke 50 likho', 'open a new account']) {
    const r = talk(makeCtx(), s, 'haan', 'nahi');
    assert.equal(r.state.phase.k, 'ask_name', s);
    assert.deepEqual(r.effects, []);
  }
  const o = open('naye customer ke 50 likho', 'hi', makeCtx(), 'Mishra ji, A-504 Florence building', 'haan');
  assert.deepEqual([...o.got!.slice(0, 3), o.owes], [M, 'A-504', 'Florence Building', 50]);
});
test('"no" never creates anything, and corrections are read back', () => {
  const s = 'Mishra ji ka naya khata kholo A-504 mein 300 rupaye';
  for (const no of ['nahi', 'theek nahi hai', 'haan galat hai', 'chhodo', 'Verma ji']) assert.ok(!talk(makeCtx(), s, no).effects.length, no);
  assert.equal(open(s, 'hi', makeCtx(), 'nahi, 500', 'haan').owes, 500);
  assert.equal(open(s, 'hi', makeCtx(), 'nahi', 'naam', 'Mehra ji', 'haan').c?.name, 'Mehra ji');
  const o = open(s, 'hi', makeCtx(), 'nahi', 'pata', 'B-201, Florence building', 'haan');
  assert.deepEqual([o.got!.slice(0, 3), o.owes], [[M, 'B-201', 'Florence Building'], 300]);
});
test('several possible amounts: asks; large amounts need two yeses', () => {
  const r = talk(makeCtx(), 'Mishra ji ka naya khata kholo 300 rupaye ya 500 rupaye', 'haan');
  assert.equal(r.state.phase.k, 'pick_amount');
  assert.deepEqual(r.effects, []);
  const big = 'Mishra ji ka naya khata kholo 5000 rupaye';
  assert.deepEqual(talk(makeCtx(), big, 'haan').effects, []);
  const o = open(big, 'hi', makeCtx(), 'haan', 'haan');
  assert.deepEqual([o.made.length, o.owes], [1, 5000]);
});
test('money paid in advance is not a debt', () => {
  const o = open('Mishra ji ka naya khata kholo 300 rupaye jama ke saath');
  assert.equal(o.owes, -300);
  assert.match(o.r.replies[0].en, /₹300 payment/);
});

test('already in the book: asks first, and a yes is not an answer', () => {
  const s = 'Pappu ka naya khata kholo 300 rupaye';
  const r = talk(makeCtx(), s, 'haan', 'haan');
  assert.equal(r.state.phase.k, 'account_exists');
  assert.deepEqual(r.effects, []);
  assert.deepEqual(r.replies[0].chips?.map((c) => c.value), ['@c5', '+new']);
  const same = talk(makeCtx(), s, '@c5', 'haan');
  assert.deepEqual(same.saved, ['c5:300']);
  assert.ok(!same.effects.some((e) => e.type === 'customer'));
  assert.deepEqual(talk(makeCtx(), s, '@c5', 'nahi').saved, []);
  // a second Pappu needs an address, so that the two can be told apart
  const two = open(s, 'hi', makeCtx(), '+new', 'A-101 Florence building', 'haan');
  assert.deepEqual([two.got!.slice(0, 3), two.owes, balanceOf(two.ctx.ledger, 'c5')], [['Pappu', 'A-101', 'Florence Building'], 300, 0]);
  assert.deepEqual(talk(makeCtx(), 'Ramesh ji ka naya khata kholo').replies[0].chips?.map((c) => c.value), ['@c1', '@c2', '+new']);
});
test('the same name at another address is somebody else', () => {
  const ctx = makeCtx();
  ctx.customers = [...ctx.customers, { id: 'm1', name: M, flat: 'A-504', building: 'Florence Building', aliases: [], createdAt: 0 } as Customer];
  const o = open('Mishra ji B-201 Florence building naya khata kholo 50 rupaye', 'hi', ctx);
  assert.deepEqual([o.got!.slice(0, 2), o.owes, balanceOf(ctx.ledger, 'm1')], [[M, 'B-201'], 50, 0]);
  assert.equal(talk(ctx, 'Mishra ji ke 20 likho').state.phase.k, 'pick_customer');
  assert.deepEqual(talk(ctx, 'Mishra ji ke 20 likho', 'A504', 'haan').saved, ['m1:20']);
  assert.equal(talk(ctx, 'a504 florence building mein mishra ji rehte hai unka naya khata kholo').state.phase.k, 'account_exists');
});
test('A-504 is never B-504', () => {
  const people = [{ id: 'a', name: 'Asha', flat: 'A-504', aliases: [], createdAt: 0 }, { id: 'b', name: 'Bina', flat: 'B504', aliases: [], createdAt: 0 }];
  const id = (s: string, list: Customer[] = people) => { const m = matchCustomer(s, list); return m.status === 'resolved' ? m.item.id : m.status; };
  assert.deepEqual(['A504', 'a-504', 'b-504', 'B504', 'C504', '504'].map((s) => id(s)), ['a', 'a', 'b', 'b', 'unknown', 'ambiguous']);
  assert.equal(id('A504', [{ ...people[0], flat: '504' }]), 'guess'); // saved without its letter: ask
  assert.deepEqual(['a504', 'A-504', 'a 504', '504', '12b'].map(tidyFlat), ['A-504', 'A-504', 'A-504', '504', '12B']);
});

test('two people in one sentence stay separate', () => {
  for (const s of ['Mishra ji ka naya khata kholo aur unke 300 likho aur Pappu ke 50 likho', 'Pappu ke 50 likho aur Mishra ji ka naya khata kholo 300 rupaye']) {
    const o = open(s, 'hi', makeCtx(), 'haan', 'haan');
    assert.deepEqual([o.made.map((c) => c.name), o.owes, balanceOf(o.ctx.ledger, 'c5')], [[M], 300, 50], `${s}: ${o.r.text.join(' / ')}`);
  }
  const two = open('Mishra ji ka naya khata kholo 300 rupaye aur Gupta ji ka naya khata kholo 200 rupaye', 'hi', makeCtx(), 'haan', 'haan');
  assert.deepEqual(two.made.map((c) => [c.name, balanceOf(two.ctx.ledger, c.id)]), [[M, 300], ['Gupta ji', 200]]);
});
test('known customers: "khata kholo" shows the account, and an address is not a new account', () => {
  assert.match(talk(makeCtx(), '607 wale ka khata kholo').replies[0].en, /₹1,250/);
  const r = talk(makeCtx(), 'Sharma ji ka khata kholo');
  assert.equal(r.replies[0].navigate, 'c3');
  assert.deepEqual(talk(makeCtx(), 'Ramesh jo Kirana Gali mein rehta hai uske 50 likho', 'haan').saved, ['c1:50']);
  assert.deepEqual(talk(makeCtx(), 'Pappu ka khata kholo aur 50 likho', 'haan').saved, ['c5:50']);
});
test('not an account: refusals, bank accounts, plans and shop errands', () => {
  for (const s of ['Mishra ji ka naya khata mat kholo', 'do not open a new account for Mohan', 'Mishra ji ka khata kal kholna hai', 'remind me to open a new account for Mohan', 'open a new bank account', 'bank mein naya khata kholna hai', 'dukaan kholo', 'buy a new fridge', 'Mohan Station Road pe rehta hai', 'new stock check karo']) {
    const r = talk(makeCtx(), s, 'haan', 'haan');
    assert.ok(r.effects.every((e) => e.type === 'task' || e.type === 'order'), `${s}: ${r.replies.map((x) => x.en).join(' / ')}`);
  }
});
test('"saath" is 60 in an amount, and "with" after "ke"', () => {
  assert.equal(open('Mishra ji ka naya khata kholo 300 udhaar ke saath').owes, 300);
  assert.deepEqual(talk(makeCtx(), 'Pappu ke saath rupaye likho', 'haan').saved, ['c5:60']);
});
test('a locked phone can open an account, but shows no balance', () => {
  const o = open('Mishra ji ka naya khata kholo 300 rupaye', 'hi', makeCtx('hi', true));
  assert.deepEqual([o.c?.name, o.owes], [M, 300]);
  const r = talk(makeCtx('hi', true), 'Sharma ji ka naya khata kholo', '@c3');
  assert.ok(!r.replies.some((x) => /560/.test(x.text + x.en)));
});
test('odd input never crashes', () => {
  for (const s of ['naya khata', 'new account for', 'a504', 'A-504 naya khata kholo', 'naya khata kholo 300', 'flat naya khata', 'naya customer near', 'building naya khata kholo', 'naya khata kholo ke paas', 'new customer ,,, ,', 'named new customer', 'a504 b504 c504 naya khata kholo', 'naya khata kholo ' + 'x '.repeat(400)]) talk(makeCtx(), s, 'haan', 'haan');
});
