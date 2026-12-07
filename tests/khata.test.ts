// The khata beyond single entries: payment modes, history, the large-amount limit, how each
// entry was confirmed, UPI links, and exports that add up to the same balances as the app.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx, talk, TestCtx } from './helpers';
import { initialEngine, step } from '../src/core/engine';
import { balanceOf } from '../src/core/ledger';
import { historyOf, ledgerCsv, parsePeriod, statementRows, upiLink, validUpiId } from '../src/core/khata';
import { tokenize } from '../src/core/text';
import { LedgerEntry } from '../src/core/types';

const DAY = 86400000;
/** The demo shop, with a few more of Ramesh Verma's entries. Today is Saturday 28 November 2026, 10 am. */
function shop(): TestCtx {
  const c = makeCtx();
  const t = c.now!.getTime();
  const e = (id: string, days: number, delta: number, more: Partial<LedgerEntry> = {}): LedgerEntry => ({ id, ts: t - days * DAY, customerId: 'c2', kind: delta > 0 ? 'credit' : 'payment', delta, source: 'app', ...more });
  c.ledger = [...c.ledger, e('a', 2, 50, { item: 'Maaza' }), e('b', 9, 80), e('x', 3, 30), { ...e('rx', 3, -30), kind: 'reversal', reversesId: 'x' }, e('m', 40, -20)];
  return c;
}

const PAID: [string, string, string | undefined][] = [
  ['Ramesh Verma ne UPI se 100 diye', 'c2:-100', 'upi'],
  ['Ramesh Verma ne 100 diye GPay pe', 'c2:-100', 'upi'],
  ['Ramesh Verma ne phone pe se 50 diye', 'c2:-50', 'upi'],
  ['Sharma ji ne cash mein 200 diye', 'c3:-200', 'cash'],
  ['Ramesh Verma ne UPI se 100 bheje', 'c2:-100', 'upi'], // was read as credit
  ['Ramesh Verma ne 100 bhej diye', 'c2:-100', undefined],
  ['Ramesh Verma ne 100 transfer kiye', 'c2:-100', 'upi'],
  ['Ramesh Verma ne 100 diye', 'c2:-100', undefined],
];
for (const [said, want, mode] of PAID) {
  test(`paid: ${said}`, () => {
    const t = talk(shop(), said, 'haan');
    assert.deepEqual(t.saved, [want], t.replies[0].en);
    const e = t.effects.find((x) => x.type === 'ledger');
    assert.ok(e?.type === 'ledger');
    assert.equal(e.entry.mode, mode);
    if (mode) assert.match(t.replies[0].en, mode === 'upi' ? /UPI/ : /nakad|cash/i);
    assert.doesNotMatch(t.replies[0].en, /bheje|gpay|phone/i, 'a payment word shown as the item');
  });
}
test('"Ramesh ko 100 bheje" is the shop sending money: credit, with no item', () => {
  const t = talk(shop(), 'Ramesh Verma ko 100 bheje', 'haan');
  assert.deepEqual(t.saved, ['c2:100']);
  assert.doesNotMatch(t.replies[0].en, /bheje/);
});
test('payment words are left alone outside money', () => {
  assert.deepEqual(talk(shop(), 'online order karna hai kal', 'haan').effects.map((e) => e.type), ['task']);
  assert.deepEqual(talk(shop(), 'Pappu ke 50 likho', 'haan').saved, ['c5:50']);
});

test('every saved entry records the yes that saved it', () => {
  for (const via of ['typed', 'tap', 'mic'] as const) {
    const c = shop();
    let s = initialEngine('hi');
    s = step(s, { kind: 'text', text: 'Pappu ke 50 likho', source: 'app' }, c).state;
    const r = step(s, { kind: 'text', text: 'haan', source: 'app', via }, c);
    const e = r.effects[0];
    assert.ok(e.type === 'ledger' && e.entry.confirmed?.by === via && e.entry.confirmed.at > 0, via);
  }
});

test('the large-amount limit is the shop’s own, and cannot be skipped by voice, typing or the form', () => {
  const c = shop();
  c.settings = { ...c.settings, bigAmount: 500 };
  assert.match(talk(c, 'Pappu ke 600 likho', 'haan').replies[1].en, /large amount/);
  assert.deepEqual(talk(c, 'Pappu ke 600 likho', 'haan').saved, []);
  assert.deepEqual(talk(c, 'Pappu ke 600 likho', 'haan', 'haan').saved, ['c5:600']);
  assert.deepEqual(talk(c, 'Pappu ke 400 likho', 'haan').saved, ['c5:400']);
  // the form on a customer's page goes through the same read-back
  let s = initialEngine('hi');
  let r = step(s, { kind: 'form', customerId: 'c5', type: 'record_payment', amount: 900, mode: 'upi', source: 'app', lang: 'hi' }, c);
  assert.match(r.reply.en, /₹900 paid — UPI/);
  s = r.state;
  r = step(s, { kind: 'text', text: 'haan', source: 'app', via: 'tap' }, c);
  assert.equal(r.effects.length, 0);
  assert.match(r.reply.en, /large amount/);
  r = step(r.state, { kind: 'text', text: 'haan', source: 'app', via: 'tap' }, c);
  assert.ok(r.effects[0].type === 'ledger' && r.effects[0].entry.mode === 'upi' && r.effects[0].entry.delta === -900);
  // without a limit set, it is ₹2,000
  const d = shop();
  assert.deepEqual(talk(d, 'Pappu ke 1500 likho', 'haan').saved, ['c5:1500']);
  assert.match(talk(d, 'Pappu ke 2000 likho', 'haan').replies[1].en, /large amount/);
});

test('history in a period adds up, and leaves out reversed entries', () => {
  const c = shop();
  const week = talk(c, 'Ramesh Verma ki is hafte ki entries').replies[0].en;
  assert.match(week, /this week: 26 Nov \+₹50 Maaza\. Credit ₹50, paid ₹0\. Owes ₹230 now\./);
  assert.doesNotMatch(week, /₹30/);
  assert.match(talk(c, 'Ramesh Verma ne is mahine kitna liya').replies[0].en, /this month: .*Credit ₹130, paid ₹0/);
  assert.match(talk(c, 'Ramesh Verma ka pichle mahine ka hisaab dikhao').replies[0].en, /last month: 19 Oct −₹20\. Credit ₹0, paid ₹20/);
  assert.match(talk(c, 'Ramesh Verma ki history').replies[0].en, /last 3 entries/);
  assert.match(talk(c, 'Ramesh Verma ki aaj ki entries').replies[0].en, /today: no entries\. Owes ₹230 now/);
  assert.match(talk(c, 'Ramesh Verma ka kitna baaki hai').replies[0].en, /owes ₹230/); // a balance question stays one
  const h = historyOf(c.ledger, 'c2', null, 100);
  assert.equal(h.balance, balanceOf(c.ledger, 'c2'));
  assert.equal(120 + h.credit - h.paid, h.balance); // opening balance + what happened since
  for (const s of ['Ramesh Verma ki is hafte ki entries', 'Ramesh Verma ne is mahine kitna liya']) assert.equal(talk(c, s).effects.length, 0);
});
test('periods', () => {
  const now = new Date(2026, 10, 28, 10); // a Saturday
  const p = (s: string) => parsePeriod(tokenize(s), now)?.period;
  const day = (ts: number) => new Date(ts).toDateString();
  assert.deepEqual([day(p('is hafte')!.from), day(p('is hafte')!.to)], ['Mon Nov 23 2026', 'Sat Nov 28 2026']);
  assert.deepEqual([day(p('pichle hafte')!.from), day(p('pichle hafte')!.to)], ['Mon Nov 16 2026', 'Sun Nov 22 2026']);
  assert.deepEqual([day(p('last month')!.from), day(p('last month')!.to)], ['Thu Oct 01 2026', 'Sat Oct 31 2026']);
  assert.equal(day(p('kal')!.from), 'Fri Nov 27 2026');
  assert.equal(day(p('last 7 days')!.from), 'Sun Nov 22 2026');
  assert.equal(day(p('December')!.from), 'Mon Dec 01 2025'); // the last December, not the next
  assert.equal(p('kuch nahi'), undefined);
});

test('UPI links: only with the shop’s UPI ID, after a yes, and never changing the khata', () => {
  const c = shop();
  assert.match(talk(c, 'Ramesh Verma ko UPI link bhejo').replies[0].en, /First add your UPI ID/);
  c.settings = { ...c.settings, upiId: 'gupta.store@okicici', shopName: 'Gupta Kirana' };
  const before = JSON.stringify(c.ledger);
  const no = talk(c, 'Ramesh Verma ko UPI link bhejo', 'nahi');
  assert.match(no.replies[0].en, /Send Ramesh Verma a UPI link for ₹230 on WhatsApp\? The khata does not change/);
  assert.equal(no.replies.some((r) => r.shareText), false);
  const yes = talk(c, 'Ramesh Verma ko UPI link bhejo', 'haan');
  assert.match(yes.replies[1].shareText!, /upi:\/\/pay\?pa=gupta\.store@okicici&pn=Gupta%20Kirana&am=230\.00&cu=INR/);
  assert.equal(JSON.stringify(c.ledger), before);
  assert.equal(yes.effects.length, 0);
  assert.match(talk(c, 'Sharma ji ko 300 ka UPI link bhejo', 'haan').replies[1].shareText!, /am=300\.00/);
  assert.match(talk(c, 'Pappu ko UPI link bhejo').replies[0].en, /owes nothing/);
  assert.deepEqual(talk(c, 'Ramesh Verma ne UPI se 100 bheje', 'haan').saved, ['c2:-100']); // paying is not a link
});
test('UPI IDs and links', () => {
  for (const ok of ['shop@okicici', 'a.b-c_9@ybl', '9876543210@paytm']) assert.ok(validUpiId(ok), ok);
  for (const bad of ['shop', '@okicici', 'shop@', 'sh op@ybl', 'shop@ok icici', 'a@b&am=1']) assert.ok(!validUpiId(bad), bad);
  assert.equal(upiLink('shop@ybl', "Ram & Sons's", 10.5, 'note'), 'upi://pay?pa=shop@ybl&pn=Ram%20%26%20Sons%27s&am=10.50&cu=INR&tn=note');
});

test('a locked phone shows no history and prepares no link', () => {
  const c = shop();
  c.locked = true;
  c.settings = { ...c.settings, upiId: 'shop@ybl' };
  for (const s of ['Ramesh Verma ki is hafte ki entries', 'Ramesh Verma ki history', 'Ramesh Verma ko UPI link bhejo']) {
    const t = talk(c, s, 'haan');
    assert.match(t.replies[0].en, /unlock/, s);
    assert.ok(!t.replies.some((r) => r.shareText || r.navigate), s);
  }
});

test('the spreadsheet export adds up to the app’s balances, in any period', () => {
  const c = shop();
  const total = (csv: string) => Number(csv.trim().split('\r\n').at(-1)!.split(',')[1]);
  const all = c.customers.reduce((s, x) => s + balanceOf(c.ledger, x.id), 0);
  assert.equal(total(ledgerCsv(c)), all);
  const cut = c.now!.getTime() - 5 * DAY;
  const csv = ledgerCsv(c, { to: cut, customerId: 'c2' });
  assert.equal(total(csv), balanceOf(c.ledger.filter((e) => e.ts <= cut), 'c2'));
  assert.ok(csv.startsWith('﻿Date,Customer'));
  assert.match(ledgerCsv(c), /Reversal/);
  // a name that looks like a formula is never run by a spreadsheet
  c.customers = [...c.customers, { id: 'z', name: '=HYPERLINK("http://x","y")', aliases: [], createdAt: 0 }];
  c.ledger = [...c.ledger, { id: 'z1', ts: 1, customerId: 'z', kind: 'credit', delta: 5, source: 'app', item: '+cmd, "quoted"' }];
  const evil = ledgerCsv(c, { customerId: 'z' });
  assert.match(evil, /"'=HYPERLINK\(""http:\/\/x"",""y""\)"/);
  assert.match(evil, /"'\+cmd, ""quoted"""/);
});
test('a statement for a period starts from the balance before it', () => {
  const c = shop();
  const from = c.now!.getTime() - 5 * DAY;
  const s = statementRows(c, c.customers.find((x) => x.id === 'c2')!, { from });
  assert.equal(s.before, 120 - 20 + 80); // opening, the payment 40 days ago, the credit 9 days ago
  assert.equal(s.closing, balanceOf(c.ledger, 'c2'));
  assert.deepEqual(s.rows.map((e) => e.id), ['a']);
});
