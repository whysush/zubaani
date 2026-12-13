// The tiffin business end to end: one sentence, one yes, and the count, the delivery list and the dues all agree.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chat, NOW, sample } from '../scripts/probe';
import { addDays, applyMeal, backlogOf, boardOf, countOf, earnedIn, mealsBetween, monthOf, overdue, pendingDues } from '../src/core/tiffin';
import { balanceOf } from '../src/core/ledger';
import { applyOne } from '../src/store';
import { dietOn } from '../src/core/diet';
import { ShopData } from '../src/core/types';
import { withContacts } from '../src/core/demoTiffin';
import { TRADES } from '../src/core/trades';
import { waNumber } from '../src/statement';

const at = (n: number) => addDays(+NOW, n); // NOW is Thursday 10 December 2026, 11 am
const base = () => sample('tiffin');
const count = (s: ShopData, n: number) => { const b = boardOf(s, at(n)); return [countOf(b, 'lunch'), countOf(b, 'dinner')]; };
const id = (s: ShopData, name: string) => s.customers.find((c) => c.name.startsWith(name))!.id;
const owes = (s: ShopData, name: string) => balanceOf(s.ledger, id(s, name));
const last = (r: ReturnType<typeof chat>) => r.out[r.out.length - 1];

test('the sample book adds up: every delivered meal has one charge at its own price', () => {
  const s = base(), done = s.subscriptions.flatMap((x) => (x.done ?? []).map(() => x.rate!));
  assert.ok(done.length > 150);
  assert.equal(s.ledger.filter((e) => e.key?.startsWith('meal:')).reduce((n, e) => n + e.delta, 0), done.reduce((a, b) => a + b, 0));
  assert.ok(!s.customers.some((c) => /rahul/i.test(c.name)), 'Rahul is the new customer of the demo');
});

test('the count: how many, and for whom; the question changes nothing', () => {
  for (const q of ['Aaj kitne tiffin prepare karne hain aur kis-kis ke?', 'Aaj kitne lunch aur dinner banane hain?', 'आज कितने टिफिन बनाने हैं', 'How many meals do I need to make today?']) {
    const r = chat(base(), [q]);
    assert.match(last(r).en, /^Today: 8 tiffins: 5 lunches and 3 dinners/, q);
    assert.match(last(r).rows!.find((x) => x.label === 'Lunch')!.to, /Neha, Priya, Rohit, Sunita, Vikram/);
    assert.equal(last(r).effects.length, 0);
  }
});

test('a pause: the card shows before and after, nothing moves until the yes, and it ends by itself', () => {
  const say = 'Neha kal se paanch din ke liye bahar ja rahi hai. Uska tiffin pause kar do.';
  const asked = chat(base(), [say]);
  assert.equal(last(asked).tone, 'confirm');
  assert.deepEqual(last(asked).rows![0], { label: 'Lunch to cook, tomorrow', from: '5', to: '4' });
  assert.deepEqual(count(asked.s, 1), [5, 3]);
  const { s } = chat(base(), [say, 'haan']);
  assert.deepEqual([0, 1, 5, 6].map((n) => boardOf(s, at(n)).meals[0].rows.some((r) => r.customer.name === 'Neha Sharma')), [true, false, false, true]);
  assert.deepEqual(chat(base(), [say, 'nahi']).s.subscriptions, base().subscriptions);
});

test('dates are asked for, never guessed', () => {
  assert.equal(last(chat(base(), ['Neha ka tiffin pause kar do'])).tone, 'ask');
  assert.equal(last(chat(base(), ['Neha ka tiffin kal se pause karo'])).tone, 'ask');
  assert.equal(last(chat(base(), ['Neha ka tiffin band kar do'])).tone, 'ask');
  assert.deepEqual(count(chat(base(), ['Neha ka tiffin pause kar do', 'kal se 3 din', 'haan']).s, 3), [4, 3]); // Sunday: Sunita has no plan that day, Neha is off, Farah is back
});

test('a new customer with a plan: from Monday, at the price said; meal and price are asked when missing', () => {
  const { s } = chat(base(), ['Rahul ko Monday se monthly lunch subscription de do, 100 rupees per meal.', 'bas', 'haan']);
  const p = s.subscriptions.find((x) => x.customerId === id(s, 'Rahul'))!;
  assert.deepEqual([p.meal, p.rate, p.terms, new Date(p.start!).getDate()], ['lunch', 100, 'monthly', 14]);
  assert.equal(last(chat(base(), ['Rahul ko tiffin lagana hai'])).tone, 'ask');
  const month = chat(base(), ['Start a monthly dinner plan for Rahul at 2600 from Monday', 'save', 'yes']);
  assert.equal(month.s.subscriptions.find((x) => x.customerId === id(month.s, 'Rahul'))!.rate, 87); // 2,600 a month over 30 meals
});

test('delivered: charged once, only when a meal is due, and undone with its charge', () => {
  const r = chat(base(), ['Neha aur Priya ka lunch deliver ho gaya', 'haan']);
  assert.equal(owes(r.s, 'Neha'), owes(base(), 'Neha') + 100);
  assert.match(last(chat(r.s, ['Neha ka lunch deliver ho gaya'])).en, /already marked delivered/);
  assert.match(last(chat(base(), ['Farah ka tiffin deliver ho gaya'])).en, /Farah is off today. Nothing changed/);
  const p = r.s.subscriptions.find((x) => x.customerId === id(r.s, 'Neha'))!, undo = applyMeal(r.s, { subId: p.id, day: at(0), to: 'pending', id: 'x', at: +NOW, source: 'app' });
  assert.equal(owes(undo, 'Neha'), owes(base(), 'Neha'));
  const charge = r.s.ledger.find((e) => e.customerId === p.customerId && e.key?.includes('2026-12-10'))!;
  const back = applyOne(r.s, { type: 'reverse', target: { kind: 'ledger', id: charge.id, desc: '' }, source: 'app' });
  assert.equal(boardOf(back, at(0)).done, 1); // Priya's only: taking back the charge takes back the delivery
});

test('missed is not charged; "everyone except" marks the rest', () => {
  const miss = chat(base(), ['Priya ka dinner nahi pahuncha', 'haan']).s;
  assert.equal(owes(miss, 'Priya'), owes(base(), 'Priya'));
  assert.equal(boardOf(miss, at(0)).meals[1].missed, 1);
  const all = boardOf(chat(base(), ['sabka dinner deliver ho gaya Amit ko chhod kar', 'haan']).s, at(0)).meals[1];
  assert.deepEqual([all.done, all.left], [2, 1]);
});

test('one meal for another: lunch ends the day before dinner starts', () => {
  const { s } = chat(base(), ['Rohit agle hafte se sirf dinner lega, lunch band kar do', 'haan']);
  const meals = (n: number) => boardOf(s, at(n)).meals.flatMap((g) => g.rows).filter((r) => r.customer.name === 'Rohit Verma').map((r) => r.meal);
  assert.deepEqual([meals(3), meals(4)], [['lunch'], ['dinner']]);
});

test('one meal of two, one day: Priya keeps her dinner', () => {
  const { s } = chat(base(), ['Priya ko kal lunch nahi chahiye', 'haan']);
  assert.deepEqual([count(s, 1), count(s, 2)], [[4, 3], [5, 3]]);
});

test('money: paid, paid ahead, earned and pending agree with the khata', () => {
  assert.equal(owes(chat(base(), ['Neha ne 500 diye', 'haan']).s, 'Neha'), owes(base(), 'Neha') - 500);
  assert.equal(owes(chat(base(), ['Neha ne 5000 diye', 'haan']).s, 'Neha'), owes(base(), 'Neha') - 5000);
  const s = chat(base(), ['Neha ka lunch deliver ho gaya', 'haan']).s, r = last(chat(s, ['Aaj kitna kamaaya aur kitna payment pending hai?']));
  assert.match(r.en, /^Today: ₹100 earned, ₹800 received/);
  assert.equal(r.rows!.find((x) => x.label === 'Still to collect')!.to.split(' ')[0].replace(/[₹,]/g, ''), String(pendingDues(s).total));
});

test('a new price does not rewrite the meals already delivered', () => {
  const s = chat(base(), ['Neha ka rate 120 kar do', 'haan']).s, mine = (x: ShopData) => x.subscriptions.filter((p) => p.customerId === id(x, 'Neha'));
  assert.equal(mine(s)[0].rate, 120);
  assert.equal(monthOf(mine(s), s.ledger, +NOW).worth, monthOf(mine(base()), base().ledger, +NOW).worth);
  assert.equal(earnedIn(s as never, { from: at(-5), to: +NOW }).worth, earnedIn(base() as never, { from: at(-5), to: +NOW }).worth);
});

test('food, days of the week, renewing, extra meals, the kitchen closed', () => {
  assert.deepEqual(chat(base(), ['Neha ko pyaaz lahsun mat dena', 'haan']).s.customers[0].prefs, ['less spicy', 'no onion', 'no garlic']);
  assert.deepEqual(chat(base(), ['Sunita ko har budhvaar lunch nahi chahiye', 'haan']).s.subscriptions.find((x) => x.id === 'p6')!.days, [1, 2, 4, 5]);
  const v = chat(base(), ['Vikram ka plan renew kar do', 'haan']).s.subscriptions.filter((x) => x.customerId === 't7');
  assert.ok(v.every((x) => x.until! > at(30)));
  const x = chat(base(), ['Neha ko aaj 2 extra lunch bhejna hai', 'haan']).s;
  assert.deepEqual([count(x, 0)[0], count(x, 1)[0]], [7, 5]);
  assert.deepEqual(count(chat(base(), ['kal sabki chhutti hai', 'haan']).s, 1), [0, 0]);
});

test('a card can be corrected in a few words', () => {
  const r = chat(base(), ['Rohit ka lunch pause karo kal se 3 din', 'nahi 5 din', 'haan']);
  const p = r.s.subscriptions.find((x) => x.id === 'p2')!;
  assert.equal(mealsBetween({ ...p, pauses: [] }, p.pauses[0].from, p.pauses[0].to), 5);
  const d = chat(base(), ['Rahul ko lunch lagao', 'bas', 'nahi dinner', 'price 120', 'haan']);
  const q = d.s.subscriptions.find((x) => x.customerId === id(d.s, 'Rahul'))!;
  assert.deepEqual([q.meal, q.rate], ['dinner', 120]);
});

test('who paid, who has not, and two in all', () => {
  assert.match(last(chat(base(), ['aaj kisne paise diye'])).en, /^₹800 received today/);
  assert.match(last(chat(base(), ['kisne payment nahi kiya'])).en, /^7 people owe/);
  assert.equal(count(chat(base(), ['Priya wants 2 lunches tomorrow', 'yes']).s, 1)[0], 6);
});

test('what is not about meals still works: udhaar, reminders, undo', () => {
  assert.equal(owes(chat(base(), ['Neha ko 200 udhaar likho', 'haan']).s, 'Neha'), owes(base(), 'Neha') + 200);
  assert.equal(chat(base(), ['kal 11 baje menu bhejna yaad dilana', 'haan']).s.tasks.length, base().tasks.length + 1);
  const s = chat(base(), ['Neha kal se 3 din nahi hai', 'haan']).s;
  assert.equal(s.subscriptions[0].pauses.length, base().subscriptions[0].pauses.length + 1);
});

test('the guided new customer: every answer fills its own field, and the kitchen follows what the customer eats', () => {
  const r = chat(base(), ['naya customer', 'Rahul Mehta', 'non veg', 'Tuesday aur Saturday ko veg, Thursday ko upvaas', 'us din tiffin nahi', 'lunch aur dinner', 'Monday to Friday', 'Monday se', '100', 'Flat 302 Sai Residency', '98765 43210', 'haan']);
  const c = r.s.customers.find((x) => x.name === 'Rahul Mehta')!, p = r.s.subscriptions.filter((x) => x.customerId === c.id);
  assert.deepEqual([c.diet, c.vegDays, c.fastDays, c.fastFood], ['nonveg', [2, 6], [4], 'none']);
  assert.deepEqual([c.flat, c.building, c.phone], ['302', 'Sai Residency', '9876543210']);
  assert.deepEqual(p.map((x) => [x.meal, x.rate, [...x.days!].sort(), new Date(x.start!).getDate()]), [['lunch', 100, [1, 2, 3, 5], 14], ['dinner', 100, [1, 2, 3, 5], 14]]);
  assert.equal(dietOn(c, at(5)), 'veg'); // Tuesday
  assert.equal(dietOn(c, at(4)), 'nonveg');
});

test('the form: nothing is saved before the yes; a field can be opened again; a tap and a word are the same', () => {
  const r = chat(base(), ['#in:start', 'Rahul Mehta', '#in:set:{"diet":"veg"}', 'nahi', '#in:set:{"meals":["lunch"]}', '#in:check']);
  assert.equal(last(r).tone, 'confirm');
  assert.equal(r.s.customers.length, base().customers.length);
  const again = chat(base(), ['#in:start', 'Rahul Mehta', 'veg', 'nahi', 'lunch', '#in:check', '#in:go:address', 'B-12 Green Park', 'haan']);
  assert.equal(again.s.customers.find((x) => x.name === 'Rahul Mehta')!.flat, 'B-12');
  const no = chat(base(), ['naya customer Rahul Mehta', 'veg', 'cancel']);
  assert.equal(no.s.customers.length, base().customers.length);
});

test('what they eat is not part of the name, and Jain can be a surname', () => {
  const name = (q: string) => { const x = chat(base(), [q, 'lunch', 'bas', 'haan']).s.customers; return x[x.length - 1]; };
  assert.equal(name('naya customer Kavita Joshi jain hai').name, 'Kavita Joshi');
  const r = chat(base(), ['naya customer Rahul Jain', 'non veg', 'nahi', 'lunch', 'bas', 'haan']).s.customers.slice(-1)[0];
  assert.deepEqual([r.name, r.diet], ['Rahul Jain', 'nonveg']);
  const t = chat(base(), ['Rahul ko lunch lagao, woh non veg khata hai par Tuesday ko veg', 'bas', 'haan']).s;
  assert.equal(new Date(t.subscriptions.slice(-1)[0].start!).getDate(), 11); // the veg day is not the first day
});

test('stages: cooking, ready, on the way; only delivered is charged', () => {
  const go = chat(base(), ['lunch ban raha hai', 'haan', 'lunch taiyar hai', 'haan', 'lunch nikal gaya', 'haan']).s, lunch = boardOf(go, at(0)).meals[0];
  assert.ok(lunch.rows.every((r) => r.status === 'out'));
  assert.equal(pendingDues(go).total, pendingDues(base()).total);
  const s = chat(go, ['sabka lunch deliver ho gaya', 'haan']).s;
  assert.ok(boardOf(s, at(0)).meals[0].rows.every((r) => r.status === 'done'));
  assert.equal(pendingDues(s).total, pendingDues(base()).total + 490);
});

test('backlog: an unmarked meal waits until it is marked, and charges its own day', () => {
  const late = backlogOf(base(), +NOW);
  assert.deepEqual(late.map((r) => [r.customer.name, r.meal]), [['Amit Kulkarni', 'dinner']]);
  const s = applyMeal(base(), { subId: late[0].sub.id, day: late[0].day, to: 'done', id: 'b', at: +NOW, source: 'app' });
  assert.equal(backlogOf(s, +NOW).length, 0);
  assert.equal(owes(s, 'Amit'), owes(base(), 'Amit') + 110);
});

test('late payments follow the terms of the plan', () => {
  const list = overdue(base(), +NOW);
  assert.equal(list.reduce((n, x) => n + x.owes, 0), pendingDues(base()).total);
  assert.ok(list.some((x) => x.late && x.customer.name === 'Sunita Patil'), 'weekly, and older than a week');
  assert.ok(list.every((x, i) => !i || Number(list[i - 1].late) >= Number(x.late)), 'the late ones come first');
});

test('the last card can be corrected before the yes', () => {
  const both = chat(base(), ['Rahul ko lunch lagao', 'bas', 'dinner bhi', 'haan']).s;
  assert.deepEqual(both.subscriptions.filter((x) => x.customerId === id(both, 'Rahul')).map((x) => x.meal), ['lunch', 'dinner']);
  assert.equal(chat(base(), ['Rahul ko lunch lagao', 'bas', 'nahi', 'haan']).s.customers.length, base().customers.length);
});

test('the sample is only about customers: full contacts, numbers that reach nobody, no shop errands', () => {
  const s = base();
  for (const c of s.customers) {
    assert.ok(c.phone && c.building && c.place && c.landmark, c.name);
    assert.equal(waNumber(c.phone), null, `${c.name}: a sample number must never open a stranger's chat`);
  }
  assert.equal(new Set(s.customers.map((c) => c.phone)).size, s.customers.length);
  for (const t of TRADES) assert.ok(!sample(t.id).tasks.some((x) => /electric|supplier|bill\b/i.test(x.text)), t.id);
});

test('a sample saved earlier gets the contacts, and keeps what was filled in', () => {
  const old = { ...base(), customers: base().customers.map((c) => ({ ...c, phone: c.id === 't2' ? '9876543210' : undefined, place: undefined, landmark: undefined })) };
  const now = withContacts(old).customers;
  assert.equal(now[0].phone, base().customers[0].phone);
  assert.deepEqual([now[1].phone, now[1].place], ['9876543210', undefined]);
});

test('"khana" written as the surname Khan is food, and a real Khan is still a person', () => {
  for (const q of ['vaani ko kal se vej Khan dena hai', 'Vaani ko kal se veg khana dena hai', 'vaani ko kal se Khan dena hai']) {
    const r = chat(base(), [q, 'lunch', 'bas', 'bas']);
    assert.match(r.out[0].en, /Vaani/, q); assert.ok(!r.out.some((o) => /Farah/.test(o.en)), q);
  }
  for (const q of ['Farah Khan ko kal se veg khana dena hai', 'Farah Khan non veg khati hai', 'Khan ka lunch deliver ho gaya', 'Khan ko kal lunch nahi chahiye']) assert.match(chat(base(), [q]).out[0].en, /Farah/, q);
});
