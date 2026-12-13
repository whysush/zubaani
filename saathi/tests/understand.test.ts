// Sentences the rules once got wrong, and what is made of Gemini's answers (no internet needed: the answers are written here).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chat, NOW, sample } from '../scripts/probe';
import { mostSensible } from '../src/core/sense';
import { Act, parseUnderstood, promptFor, sentencesOf, toSentences } from '../src/core/understand';

const en = (say: string) => chat(sample('tiffin'), [say]).out[0].en;
const via = (a: Act) => en(sentencesOf(a, NOW)![0]);

test('sentences that were misread', () => {
  for (const [say, want] of [
    ['Neha Sharma ka tiffin pause karo 15 December se 20 December tak', /Pause Neha Sharma's lunch: Tue, 15 Dec – Sun, 20 Dec/], // 20 was taken as a price
    ['Neha pandrah se bees tak nahi hai', /Pause Neha Sharma's lunch: Tue, 15 Dec – Sun, 20 Dec/],
    ['Amit ko roti thodi zyada dena aur pyaaz bilkul nahi', /no onion, extra roti/], ['Neha ko zyada mirch mat dena', /less spicy/],
    ['Farah ke chaar sau rupay udhaar likh lo, party ka khana tha', /Farah Khan, 3 — ₹400 credit/],
    ['sab ko lunch mil gaya bas Rohit reh gaya', /^Neha, Priya, Sunita and Vikram: lunch delivered/],
    ['Amit wants to skip dinner this Wednesday and Thursday', /Wed, 16 Dec – Thu, 17 Dec/],
    ['kaun kaun paise nahi de raha', /7 people owe/], ['Bees tareekh ko hum chhutti par hain, kuch nahi banega', /Kitchen closed Sun, 20 Dec/],
    ['Amit ke yahan mehmaan aa rahe hain, kal dinner teen log ka bhejna', /2 extra dinners tomorrow/],
  ] as [string, RegExp][]) assert.match(en(say), want, say);
});
test('khana is food, Khan is a person', () => {
  assert.match(en('Neha ko aaj veg khan dena hai'), /Neha/); assert.doesNotMatch(en('Neha ko aaj veg khan dena hai'), /Farah/);
  assert.match(en('raat ka khan Priya ko nahi pahuncha'), /^Priya: dinner not delivered/);
  assert.match(en('Khan ne khane ke do hazaar diye'), /Farah Khan paid ₹2,000/);
  assert.match(en('Farah Khan ka khana kal se shuru karna hai'), /Start Farah's lunch again/);
});
test('every kind of answer becomes a sentence the rules read in the same way', () => {
  const n = ['Neha Sharma'], a = ['Amit Kulkarni'];
  for (const [act, want] of [
    [{ type: 'pause', names: n, from: '2026-12-11', to: '2026-12-15' }, /Pause Neha Sharma's lunch: Fri, 11 Dec – Tue, 15 Dec/], [{ type: 'pause', names: n, from: '2026-12-25', to: '2026-12-25' }, /Fri, 25 Dec\?/],
    [{ type: 'pause', names: n, from: '2026-12-29', to: '2027-01-03' }, /Tue, 29 Dec – Sun, 3 Jan/], [{ type: 'pause', names: n }, /Neha/],
    [{ type: 'resume', names: ['Farah Khan'], from: '2026-12-12' }, /Start Farah's lunch again from Sat, 12 Dec/], [{ type: 'end_plan', names: ['Priya Nair'], meals: ['dinner'] }, /End Priya Nair's dinner plan/],
    [{ type: 'switch_meal', names: a, meals: ['lunch'], from: '2026-12-14' }, /only lunch from Mon, 14 Dec/], [{ type: 'renew', names: ['Vikram Rao'] }, /Renew Vikram Rao's lunch and dinner/],
    [{ type: 'extra_meals', names: a, meals: ['dinner'], qty: 2, from: '2026-12-11' }, /2 extra dinners tomorrow/], [{ type: 'weekly_off', names: ['Sunita Patil'], weekdays: ['Wednesday'] }, /Mon, Tue, Thu, Fri/],
    [{ type: 'price', names: n, meals: ['lunch'], amount: 120 }, /₹100 → ₹120/], [{ type: 'delivered', everyone: true, except: ['Rohit Verma'], meals: ['lunch'] }, /^Neha, Priya, Sunita and Vikram: lunch delivered/],
    [{ type: 'missed', names: ['Priya Nair'], meals: ['dinner'] }, /Priya: dinner not delivered/], [{ type: 'ready', meals: ['lunch'] }, /lunch ready/], [{ type: 'kitchen_closed', from: '2026-12-20', to: '2026-12-22' }, /Kitchen closed Sun, 20 Dec – Tue, 22 Dec/],
    [{ type: 'payment', names: n, amount: 500, mode: 'upi' }, /Neha Sharma paid ₹500 by UPI/], [{ type: 'charge', names: ['Farah Khan'], amount: 400, text: 'party ka khana' }, /₹400 credit/],
    [{ type: 'dues' }, /7 people owe/], [{ type: 'count', from: '2026-12-11' }, /^Tomorrow: 8 tiffins/], [{ type: 'preference', names: n, text: 'no onion' }, /no onion/],
  ] as [Act, RegExp][]) assert.match(via(act), want, JSON.stringify(act));
});
test('an answer that does not fit falls back on the words; a yes is never made up', () => {
  const u = (actions: Act[], transcript = 'jo bola') => toSentences({ transcript, actions }, NOW);
  assert.deepEqual(u([{ type: 'payment', names: ['Neha Sharma'] }]), ['jo bola']); // no amount
  assert.deepEqual(u([{ type: 'pause', names: ['Neha Sharma'], from: '2026-02-31' }]), ['jo bola']);
  assert.deepEqual(u([{ type: 'pause', names: ['Neha Sharma'], from: '2026-12-15', to: '2026-12-12' }]), ['jo bola']);
  assert.deepEqual(toSentences({ transcript: 'nahi 5 din', actions: [{ type: 'pause', names: ['Neha Sharma'] }] }, NOW, true), ['nahi 5 din']);
  assert.equal(parseUnderstood('{"transcript":5}'), null); assert.equal(parseUnderstood('oops'), null);
  assert.equal(parseUnderstood('{"transcript":"a","actions":[{"type":"drop_everything"}]}')!.actions.length, 0);
});
test('only names and plans are sent: no phone, address or money', () => {
  const p = promptFor(sample('tiffin'), NOW);
  for (const c of sample('tiffin').customers) { assert.ok(p.includes(c.name)); for (const x of [c.phone, c.building, c.place, c.landmark]) assert.ok(!p.includes(x!), x); }
});
test('somebody new is found anywhere in the sentence, and Khan before "dena" is food', () => {
  for (const food of ['khana', 'Khan']) for (const name of ['soma', 'Deepak', 'Om Prakash', 'bunty']) for (const t of ['kal se X ko har din K dena hai', 'kal se X ka K chalu karo', 'X kal se K legi', 'har din X ko K dena hai kal se', 'ek naya customer hai X usko kal se K dena hai']) {
    const say = t.replace('X', name).replace('K', food);
    const r = chat(sample('tiffin'), [say]); assert.match(r.out[0].en, /veg, non-veg or Jain/, say); assert.equal(r.state.intake!.d.name!.toLowerCase(), name.toLowerCase(), say);
  }
  assert.match(en('kal se time ko har din khana dena hai'), /^Who is this tiffin for/);
  assert.match(chat(sample('tiffin'), ['kal se time ko har din khana dena hai', 'Soma']).out[1].en, /^Soma: veg/);
});
test('a late swap of the name by the recogniser loses against what it showed before', () => {
  const ctx = { ...sample('tiffin'), locked: false, lockedBalance: false, preferred: 'hi' as const, now: NOW };
  assert.match(mostSensible([{ text: 'kal se time ko har din khana dena hai', sure: 0 }, { text: 'kal se soma ko har din Khan dena hai', sure: -0.08 }], ctx)[0].text, /soma/);
});
test('"har din chahiye khana" is every day, in a sentence and in the form', () => {
  const all = [0, 1, 2, 3, 4, 5, 6], draft = (...q: string[]) => chat(sample('tiffin'), q).state.intake!;
  for (const q of ['har din chahiye khana soma ko', 'soma ko roz khana chahiye', 'soma ko everyday khana chahiye', 'soma ko saato din khana chahiye', 'Soma ko kal se har din tiffin do']) assert.deepEqual(draft(q).d.days, all, q);
  const x = draft('naya customer', 'Soma', 'veg', 'nahi koi upvaas nahi', 'lunch', 'har din chahiye khana');
  assert.deepEqual([x.d.days, x.d.fastDays, x.at], [all, [], 'start']);
  const y = draft('naya customer', 'Soma', 'har din chahiye khana'); // said early: kept, and the open question stays
  assert.deepEqual([y.d.days, y.at], [all, 'diet']);
  assert.match(sentencesOf({ type: 'new_plan', names: ['Soma'], meals: ['lunch'], weekdays: ['Monday', 'Wednesday'] }, NOW)![0], /sirf somvaar aur budhvaar lunch/);
});
