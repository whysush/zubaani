// Sentences said in other words than the rules know, and hearing again with the shop's own names.
import test from 'node:test';
import assert from 'node:assert/strict';
import { initialEngine } from '../src/core/engine';
import { saathiStep } from '../src/core/work';
import { prepare } from '../src/core/prepare';
import { englishDigits } from '../src/core/indianEnglish';
import { commonName } from '../src/core/intent';
import { latticeOf, readings, withName, WordModel } from '../src/voice/beam';
import { personIn } from '../src/voice/people';
import { shopOf } from '../scripts/voicebench/gen';
import { NOW } from '../scripts/probe';

const shop = shopOf('salon', 401, 'hi');
const ctx = { ...shop, locked: false, lockedBalance: false, now: NOW, preferred: 'hi' } as never;
const who = shop.customers.find((c) => shop.customers.filter((x) => x.name.split(' ')[0] === c.name.split(' ')[0]).length === 1)!;
const name = who.name.split(' ')[0];
const say = (text: string) => saathiStep(initialEngine('en'), { kind: 'text', text: prepare(text, [...shop.customers, ...shop.suppliers], 'hi'), source: 'console', via: 'mic' } as never, ctx);
const saved = (text: string) => { const r = say(text); assert.equal(r.effects.length, 0, 'nothing is saved before a yes'); return saathiStep(r.state, { kind: 'text', text: 'haan', source: 'console', via: 'mic' } as never, ctx).effects; };

test('money not paid is never written as paid', () => {
  for (const s of [`${name} took things for 240 no payment`, `${name} taken 1300 rupees goods payment not done`, `fan repair charge 240 rupees still to come from ${name}`]) {
    const e = saved(s).find((x) => x.type === 'ledger');
    assert.ok(e && e.type === 'ledger' && e.entry.kind === 'credit', s);
  }
});

test('a flat number is never money', () => {
  for (const s of [`put flat number 302 for ${name}`, `${name} moved house now flat number 101`]) assert.ok(!saved(s).some((x) => x.type === 'ledger' || x.type === 'income'), s);
});

test('a sale, earnings and dues in other words', () => {
  const sale = saved('cash received 250 for a small job').find((x) => x.type === 'income');
  assert.ok(sale && sale.type === 'income' && !sale.income.customerId);
  assert.match(say("today's earnings please").reply.en, /came in|Collected|earned/i);
  assert.match(say('names of people who have to pay me').reply.en, /owe/);
});

test('what the rules already know is not changed', () => {
  assert.match(say(`${name} ko 500 udhaar`).reply.en, /₹500/);
  assert.equal(say(`${name} ko 500 udhaar`).reply.tone, 'confirm');
});

test('a common name gets its usual spelling, an ordinary word is no name', () => {
  assert.equal(commonName('gurapreet'), 'Gurpreet');
  assert.equal(commonName('naya'), undefined);
  assert.equal(commonName('customer'), undefined);
});

test('amounts the English model writes another way', () => {
  assert.equal(englishDigits('i got say twenty five cash'), 'i got 75 cash');
  assert.equal(englishDigits('two thousand seven hundred and fifty'), '2750');
  assert.equal(englishDigits('too hundred from him'), '200 from him');
});

// a model with few pieces: scores as it would give them
const pieces = ['▁rames', '▁ramesh', '▁gave', '▁game', '▁five', '▁hundred'];
const vocab = { pieces: [...pieces, '<b>'], blank: 6 } as never;
const scores = (moments: Record<number, number>[]) => { const out = new Float32Array(moments.length * 7).fill(-20); moments.forEach((m, t) => { for (const [k, v] of Object.entries(m)) out[t * 7 + +k] = v; }); return out; };
const model: WordModel = { numbers: ['five', 'hundred'], uni: { gave: -3, '#': -2, '@': -2, '</s>': -2 }, bi: { '<s> @': -0.5, '@ gave': -0.5, 'gave #': -0.3, '# </s>': -0.3 }, tri: {} };

test('the sentence people would say wins over a slightly clearer wrong word', () => {
  const l = latticeOf(scores([{ 0: -0.5, 1: -0.9 }, { 6: -0.01 }, { 3: -0.6, 2: -0.8 }, { 6: -0.01 }, { 4: -0.1 }, { 5: -0.1 }]), 7);
  const r = readings(l, vocab, model, personIn([{ name: 'Ramesh' }]));
  assert.match(r[0].text, /gave five hundred$/);
  assert.equal(r[0].at.length, 4);
});

test('the name is taken from the Hindi model, the words from the English one', () => {
  const en = { text: 'webia handed me five hundred', sound: 0, score: 0, at: [0, 0.3, 0.45, 0.6, 0.8] }, hi = { text: 'दिव्या हैंडेड मी', sound: 0, score: 0, at: [0, 0.3, 0.5] };
  const person = personIn([{ name: 'Divya' }]);
  assert.equal(withName(en, [hi], person, new Set(['five', 'hundred']))?.text, 'दिव्या handed me five hundred');
  assert.equal(withName({ ...en, text: 'Divya handed me five hundred' }, [hi], person, new Set(['five'])), undefined);
});
