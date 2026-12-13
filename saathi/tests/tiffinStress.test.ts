// Sentences that once put the wrong person, amount, day or meal on the card (stress test of 13 December 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chat, NOW, sample } from '../scripts/probe';
import { addDays, boardOf, dayStart } from '../src/core/tiffin';
import { pausedOn } from '../src/core/deliveries';
import { balanceOf } from '../src/core/ledger';
import { ShopData } from '../src/core/types';

const id = (s: ShopData, n: string) => s.customers.find((c) => c.name.startsWith(n))!.id;
const before = sample('tiffin');
const run = (...l: string[]) => chat(sample('tiffin'), l);
const last = (r: ReturnType<typeof run>) => r.out[r.out.length - 1];
const paid = (r: ReturnType<typeof run>, n: string) => balanceOf(before.ledger, id(before, n)) - balanceOf(r.s.ledger, id(r.s, n));
const off = (s: ShopData, n: string, day: number) => s.subscriptions.filter((x) => x.customerId === id(s, n) && pausedOn(x, addDays(+NOW, day) + 1)).map((x) => x.meal);
const delivered = (s: ShopData) => boardOf(s, +NOW).meals.flatMap((g) => g.rows).filter((r) => r.status === 'done').map((r) => r.customer.name.split(' ')[0]).sort();

test('not paid, a question, a plan or a guess is never carded as paid', () => {
  for (const q of ['Vikram ne 500 nahi diye abhi tak', 'Neha has not paid 1000 yet', 'क्या प्रिया ने 500 दिए?', 'Priya ne 300 diye kya?', 'did Neha pay 500?', 'Rohit 700 dene wala hai', 'Neha se 500 lena hai', 'maine socha Priya ne 500 diye']) {
    const r = run(q); assert.notEqual(last(r).tone, 'confirm', q); assert.equal(last(r).effects.length, 0, q);
  }
  const promise = run('Rohit bola 500 dega next week'); assert.equal(last(promise).tone, 'confirm'); assert.equal(last(promise).effects.length, 0);
});
test('two payments in one sentence, "sau" heard as "so", the day, cash, and a refund', () => {
  const two = run('Neha ne 300 aur Vikram ne 200 diye', 'haan'); assert.deepEqual([paid(two, 'Neha'), paid(two, 'Vikram')], [300, 200]);
  assert.equal(paid(run('rohit ne char so bees diye', 'haan'), 'Rohit'), 420);
  const kal = run('kal Neha ne 600 diye the', 'haan').s.ledger.filter((e) => e.delta === -600 && e.customerId === id(before, 'Neha')).pop()!; assert.equal(dayStart(kal.ts), addDays(+NOW, -1));
  assert.equal(run('Rohit se 700 mile cash', 'haan').s.ledger.find((e) => e.delta === -700)!.mode, 'cash');
  assert.equal(paid(run('gave back 100 to Farah', 'haan'), 'Farah'), -100);
});
test('a correction changes the waiting card', () => {
  assert.equal(paid(run('Neha ne 200 diye', '200 nahi 300', 'haan'), 'Neha'), 300);
  assert.match(last(run('Neha ko kal 2 lunch', 'nahi 3')).en, /3 in all/);
  assert.match(last(run('Rohit ko aaj 2 lunch', 'Rohit nahi Vikram ko')).en, /^Vikram Rao/);
  assert.match(last(run('Vikram ne 400 diye cash', 'cash nahi upi')).en, /400 by UPI/);
});
test('another surname is another person, and an unknown name never undoes a payment', () => {
  for (const q of ['Neha Gupta ne 500 diye', 'Priya Menon ka lunch cancel kal', 'Neha Kapoor ka lunch deliver ho gaya']) { assert.equal(last(run(q)).tone, 'ask', q); assert.match(last(run(q)).en, /not in your book/, q); }
  for (const q of ['Ramesh ka kal ka lunch cancel karo', 'sab cancel karo', 'delete everything']) assert.notEqual(last(run(q)).tone, 'confirm', q);
  assert.equal(last(run('Rohit Varma ka kal lunch nahi chahiye')).tone, 'confirm'); // a spelling of Verma
});
test('खाना is food, not Farah Khan; exceptions and flat numbers count', () => {
  const r = run('कल रोहित को खाना नहीं चाहिए', 'haan').s; assert.deepEqual(off(r, 'Rohit', 1), ['lunch']); assert.equal(r.subscriptions.find((x) => x.customerId === id(r, 'Farah'))!.pauses.length, 1);
  assert.deepEqual(delivered(run('204 ka lunch deliver ho gaya', 'haan').s), ['Neha']);
  assert.deepEqual(delivered(run('lunch sabko mil gaya siwaye Rohit ke', 'haan').s), ['Neha', 'Priya', 'Sunita', 'Vikram']);
});
test('only the meal that was said stops, on the days that were said', () => {
  const a = run('Priya ka sirf dinner band karo is hafte', 'haan').s; assert.deepEqual(off(a, 'Priya', 1), ['dinner']); assert.ok(!a.subscriptions.some((x) => x.stopped));
  assert.deepEqual(off(run('Priya ko kal dopahar ka nahi chahiye, raat ka chahiye', 'haan').s, 'Priya', 1), ['lunch']);
  const c = run('Neha ka tiffin barah se atharah tarikh tak band', 'haan').s; assert.deepEqual([1, 2, 8, 9].map((d) => off(c, 'Neha', d).length), [0, 1, 1, 0]);
  const d = run('neha kal nahi legi lanch aur parson bhi nahi', 'haan').s; assert.deepEqual([1, 2, 3].map((x) => off(d, 'Neha', x).length), [1, 1, 0]);
  const e = run('Farah ka tiffin ab 14 tarikh se shuru hoga', 'haan').s; assert.deepEqual([3, 4].map((x) => off(e, 'Farah', x).length), [1, 0]);
  assert.deepEqual(off(run('Amit ka aaj raat ka khana rehne do', 'haan').s, 'Amit', 0), ['dinner']);
});
test('not yet, and "will deliver", mark nothing', () => {
  for (const q of ['Vikram ko 1 baje deliver karunga', 'Neha ka lunch deliver karna hai', 'Vikram ka tiffin abhi nikla nahi', 'Priya ka lunch ready nahi hua abhi', 'Neha ka lunch deliver nahi hua hai abhi tak']) assert.equal(last(run(q)).tone, 'info', q);
});
test('a count of meals is not money, and two facts are both saved', () => {
  const n = run('Rohit ko 2 tiffin', 'haan'); assert.equal(paid(n, 'Rohit'), 0); assert.ok(n.s.subscriptions.some((x) => x.once && x.customerId === id(n.s, 'Rohit')));
  const b = run('Neha ka lunch deliver ho gaya aur usne 500 diye', 'haan'); assert.deepEqual(delivered(b.s), ['Neha']); assert.equal(paid(b, 'Neha'), 400); // 500 in, 100 for the lunch
});
test('what someone eats: what changed is saved, one day is only a to-do', () => {
  const eats = (q: string, n: string) => { const s = run(q, 'haan').s; return s.customers.find((c) => c.id === id(s, n))!; };
  assert.equal(eats('Rohit ne nonveg chhod diya, ab sirf veg', 'Rohit').diet, 'veg');
  assert.deepEqual(eats('Vikram sunday ko nonveg leta hai baaki din veg', 'Vikram').vegDays, [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(eats('Neha ko ab teekha chalega, less spicy hata do', 'Neha').prefs, []);
  assert.equal(eats('Rohit ko aaj veg bhejna, sirf aaj', 'Rohit').diet, 'nonveg');
});
test('questions about a time that is over are answered for that time', () => {
  assert.match(last(run('kal kitna paisa aaya')).en, /^Yesterday.*₹600 received/);
  assert.match(last(run('pichhle mahine ki kamai')).en, /^Last month.*₹7,290 received/);
  assert.match(last(run('Priya aur Amit dono ka milake kitna baaki')).en, /₹2,840 due in all/);
});
