// The flexible to-do list: repeats, tags, filters, edits by voice, and collecting money.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx, talk, TestCtx } from './helpers';
import { initialEngine, step } from '../src/core/engine';
import { Lang, LANGS } from '../src/core/lang/langs';
import { repeatText } from '../src/core/lang/format';
import { categoryOf, nextDue, parseRepeat, takeTags } from '../src/core/todo';
import { tokenize } from '../src/core/text';
import { Task } from '../src/core/types';

const stamp = (t?: number) => (t === undefined ? '-' : new Date(t).toString().slice(0, 21)); // "Mon Nov 30 2026 07:00"
const add = (s: string, lang: Lang = 'hi') => { const r = talk(makeCtx(lang), s, 'haan'); const e = r.effects.find((x) => x.type === 'task'); return { t: e?.type === 'task' ? e.task : undefined, r }; };

// now is Saturday 28 November 2026, 10:00
for (const [s, text, repeat, every, days, due] of [
  ['check stock every 2 days', 'Check stock', 'daily', 2, undefined, 'Sat Nov 28'],
  ['har 2 din mein fridge saaf karna hai', 'Fridge saaf karna hai', 'daily', 2, undefined, 'Sat Nov 28'],
  ['har teen hafte mein hisaab check karna hai', 'Hisaab check karna hai', 'weekly', 3, undefined, 'Sat Nov 28'],
  ['every other day call Raju', 'Call Raju', 'daily', 2, undefined, 'Sat Nov 28'],
  ['order rice every 2 weeks', 'Order rice', 'weekly', 2, undefined, 'Sat Nov 28'],
  ['pay tax every 3 months', 'Pay tax', 'monthly', 3, undefined, 'Sat Nov 28'],
  ['water the plants every Monday and Thursday at 7 am', 'Water the plants', 'weekly', undefined, [1, 4], 'Mon Nov 30 2026 07:00'],
  ['water the plants every Monday, Wednesday and Friday', 'Water the plants', 'weekly', undefined, [1, 3, 5], 'Mon Nov 30'],
  ['har somvaar aur guruvaar ko stock check karna hai', 'Stock check karna hai', 'weekly', undefined, [1, 4], 'Mon Nov 30'],
  ['open early on weekdays at 7 am', 'Open early', 'weekly', undefined, [1, 2, 3, 4, 5], 'Mon Nov 30 2026 07:00'],
  ['clean the store every weekend', 'Clean the store', 'weekly', undefined, [0, 6], 'Sat Nov 28'],
  ['open the shop every Monday to Saturday at 9 am', 'Open the shop', 'weekly', undefined, [1, 2, 3, 4, 5, 6], 'Mon Nov 30 2026 09:00'],
  ['open the shop every day except Sunday at 11 am', 'Open the shop', 'weekly', undefined, [1, 2, 3, 4, 5, 6], 'Sat Nov 28 2026 11:00'],
  ['call the bank every Saturday at 9 am', 'Call the bank', 'weekly', undefined, [6], 'Sat Dec 05 2026 09:00'], // 9:00 today has passed
] as [string, string, string, number | undefined, number[] | undefined, string][]) test(`repeat: ${s}`, () => {
  const { t, r } = add(s);
  assert.ok(t, r.text.join(' / '));
  assert.deepEqual([t.text, t.repeat, t.every, t.days], [text, repeat, every, days]);
  assert.ok(stamp(t.dueAt).startsWith(due), stamp(t.dueAt));
  assert.deepEqual(r.saved, []);
});
for (const [l, s] of [['bn', 'প্রতি ২ দিনে ফ্রিজ পরিষ্কার করতে হবে'], ['mr', 'दर २ दिवसांनी फ्रिज साफ करायचा आहे'], ['te', 'ప్రతి 2 రోజులకు ఫ్రిజ్ శుభ్రం చేయాలి'], ['ta', 'ஒவ்வொரு 2 நாட்களுக்கு ஃப்ரிட்ஜ் சுத்தம் செய்யணும்'], ['gu', 'દર ૨ દિવસે ફ્રિજ સાફ કરવાનું છે'],
  ['ur', 'ہر ۲ دن فریج صاف کرنا ہے'], ['kn', 'ಪ್ರತಿ 2 ದಿನಗಳಿಗೆ ಫ್ರಿಜ್ ಸ್ವಚ್ಛ ಮಾಡಬೇಕು'], ['or', 'ପ୍ରତି 2 ଦିନରେ ଫ୍ରିଜ ସଫା କରିବାକୁ ହେବ'], ['ml', 'ഓരോ 2 ദിവസത്തിൽ ഫ്രിഡ്ജ് വൃത്തിയാക്കണം'], ['pa', 'ਹਰ 2 ਦਿਨ ਫਰਿੱਜ ਸਾਫ਼ ਕਰਨਾ ਹੈ']] as [Lang, string][]) {
  test(`every 2 days (${l})`, () => { const { t, r } = add(s, l); assert.deepEqual([t?.repeat, t?.every], ['daily', 2], r.text.join(' / ')); });
}
test('next dates', () => {
  const at = (m: number, d: number, h = 8) => new Date(2026, m, d, h).getTime(), now = new Date(2026, 10, 28, 10).getTime();
  const n = (from: number, rule: Parameters<typeof nextDue>[1], when = now) => stamp(nextDue(from, rule, when));
  assert.equal(n(at(10, 28), { repeat: 'daily', every: 2 }), 'Mon Nov 30 2026 08:00');
  assert.equal(n(at(10, 20), { repeat: 'daily', every: 3 }), 'Sun Nov 29 2026 08:00'); // late, but still on its 3-day beat
  assert.equal(n(at(10, 26), { repeat: 'weekly', days: [1, 4] }), 'Mon Nov 30 2026 08:00');
  assert.equal(n(at(10, 30), { repeat: 'weekly', days: [1, 4] }, at(10, 30, 9)), 'Thu Dec 03 2026 08:00');
  assert.equal(n(at(10, 23), { repeat: 'weekly', every: 2, days: [1, 4] }, at(10, 23, 9)), 'Thu Nov 26 2026 08:00');
  assert.equal(n(at(10, 26), { repeat: 'weekly', every: 2, days: [1, 4] }), 'Mon Dec 07 2026 08:00');
  assert.equal(n(at(0, 31), { repeat: 'monthly', every: 3 }, at(1, 1)), 'Thu Apr 30 2026 08:00');
  for (const rule of [{ repeat: 'weekly', days: [] }, { repeat: 'daily', every: 0 }, { repeat: 'daily', every: -3 }, { repeat: 'weekly', days: [9] }, { repeat: 'daily', every: 1.5 }] as Parameters<typeof nextDue>[1][]) {
    assert.ok(Number.isFinite(nextDue(at(10, 28), rule, now)));
  }
});
test('odd endings never crash', () => { for (const s of ['every', 'har', 'every 2', 'every Monday and', 'on', 'every other', 'except Sunday', 'every Monday to', 'every 999999 days', 'every 0 days']) parseRepeat(tokenize(s)); });
test('repeats are described in every language', () => {
  for (const { code } of LANGS) for (const r of [{ repeat: 'daily', every: 2 }, { repeat: 'weekly', every: 3, days: [1, 4] }, { repeat: 'monthly' }] as Parameters<typeof repeatText>[1][]) {
    const x = repeatText(code, r);
    assert.ok(x && !/undefined|\{/.test(x), `${code}: ${x}`);
    if (r.every) assert.ok(x.includes(String(r.every)), x);
  }
});

test('tags', () => {
  const { t } = add('call Raju tomorrow #Supplier #घर');
  assert.deepEqual([t?.text, t?.tags], ['Call Raju', ['supplier', 'घर']]);
  assert.deepEqual(takeTags('room #12 and C# code'), { text: 'room and C# code', tags: ['12'] });
  assert.equal(add('fix the door').t?.tags, undefined);
});

test('money to collect is remembered only when it really is the customer who must pay', () => {
  const collect = (s: string) => { const { t, r } = add(s); assert.deepEqual(r.saved, [], s); return t?.collect; };
  for (const s of ['kal Pappu se 500 lene hain', 'collect 500 from Pappu tomorrow', 'Pappu kal 500 dega', 'Pappu will pay 500 on Friday', 'पप्पू से कल 500 रुपये लेने हैं']) assert.equal(collect(s), 500, s);
  for (const s of ['Pappu ko 500 dene hain', 'Pappu ko 200 wapas dene hain', 'pay 500 to Raju tomorrow', 'call Pappu at 5', 'Pappu se 5 baje milna hai', 'Pappu se 2 kilo aaloo lene hain', 'pay the electricity bill 1200', 'Pappu se milna hai']) assert.equal(collect(s), undefined, s);
});

function ctxWith(): TestCtx {
  const ctx = makeCtx();
  const t = (id: string, text: string, rest: Partial<Task> = {}): Task => ({ id, kind: 'reminder', text, createdAt: 0, status: 'open', source: 'app', ...rest });
  ctx.tasks = [
    t('r', 'Call Raju'), t('m', 'Pappu se 500 lene hain', { customerId: 'c5', collect: 500 }), t('d', 'Doodh', { kind: 'delivery', customerId: 'c3' }),
    t('l', 'Fix the door', { dueAt: new Date(2026, 10, 20).getTime() }), t('x', 'Clean the fridge', { status: 'done', doneAt: 5 }),
  ];
  ctx.ledger = [...ctx.ledger, { id: 'owe', ts: 1, customerId: 'c5', kind: 'credit', delta: 800, source: 'app' }];
  return ctx;
}
const ask = (s: string) => talk(ctxWith(), s).replies[0];
test('asking for part of the list', () => {
  for (const [s, yes, no] of [
    ['show overdue tasks', 'Fix the door', 'Raju'], ['what calls do I have to make', 'Call Raju', 'door'], ['kisko call karna hai', 'Call Raju', 'door'], ['what deliveries are pending', 'Doodh', 'Raju'],
    ['who do I have to collect money from', 'Pappu', 'Raju'], ['kisse paise lene hain', 'Pappu', 'Raju'], ['Pappu ke kaam dikhao', 'Pappu', 'Raju'], ['show tasks for Pappu', 'Pappu', 'Raju'],
  ]) { const r = ask(s); assert.ok(r.openTodos && r.en.includes(yes) && !r.en.includes(no), `${s}: ${r.en}`); }
  assert.match(ask('Pappu ka khata dikhao').en, /owes/); // accounts are still accounts
});

const change = (s: string, ...more: string[]) => { const r = talk(ctxWith(), s, ...more); assert.deepEqual(r.saved, [], s); return { c: r.effects.flatMap((e) => (e.type === 'todo' ? [[e.id, e.change]] : e.type === 'clear_done' ? ['clear'] : [e.type])), r }; };
test('editing by voice, always after a yes', () => {
  for (const [s, want] of [
    ['rename call Raju to visit Raju', ['r', { text: 'Visit Raju' }]], ['change call Raju to call Raju about rice', ['r', { text: 'Call Raju about rice' }]],
    ['add a note to call Raju: ask about the rice price', ['r', { notes: 'Ask about the rice price' }]], ['make call Raju urgent', ['r', { urgent: true }]],
    ['mark call Raju as not urgent', ['r', { urgent: false }]], ['call Raju ko zaroori banao', ['r', { urgent: true }]], ['reopen clean the fridge', ['x', { status: 'open' }]], ['undo clean the fridge done', ['x', { status: 'open' }]],
  ] as [string, unknown][]) {
    assert.deepEqual(change(s, 'haan').c, [want], s);
    assert.deepEqual(change(s, 'nahi').c, [], s);
    assert.deepEqual(change(s, 'theek nahi hai').c, [], s);
  }
  assert.deepEqual(change('clear completed tasks', 'haan').c, ['clear']);
  assert.equal(change('mark all done', 'haan').c.length, 4);
  assert.equal(change('sab kaam ho gaye', 'nahi').c.length, 0);
});
test('"undo call Raju done" never removes an open to-do', () => {
  for (const s of ['undo call Raju done', 'reopen call Raju', 'call Raju nahi hua']) assert.deepEqual(change(s, 'haan', 'haan').c, [], s);
});
test('moving and snoozing', () => {
  const due = (s: string) => { const c = change(s, 'haan').c[0] as [string, { dueAt: number }]; return [c?.[0], stamp(c?.[1].dueAt)]; };
  assert.deepEqual(due('snooze call Raju for 1 hour'), ['r', 'Sat Nov 28 2026 11:00']);
  assert.deepEqual(due('snooze call Raju for 30 minutes'), ['r', 'Sat Nov 28 2026 10:30']);
  assert.deepEqual(due('snooze call Raju'), ['r', 'Sat Nov 28 2026 11:00']);
  assert.deepEqual(due('call Raju ka time 6 baje karo'), ['r', 'Sat Nov 28 2026 18:00']);
  assert.equal(due('change call Raju to Friday')[1].slice(0, 10), 'Fri Dec 04');
});
test('a locked phone cannot read, edit, clear or finish to-dos', () => {
  for (const s of ['show overdue tasks', 'kisse paise lene hain', 'rename call Raju to visit Raju', 'make call Raju urgent', 'mark all done', 'clear completed tasks', 'reopen clean the fridge', 'snooze call Raju', 'Pappu ke kaam dikhao']) {
    const ctx = ctxWith(); ctx.locked = true;
    const r = talk(ctx, s, 'haan');
    assert.deepEqual(r.effects, [], s);
    assert.ok(!/Raju|Pappu|door|fridge/i.test(r.replies[0].text), `${s}: ${r.replies[0].text}`);
  }
});
test('entries are never mistaken for list commands', () => {
  for (const [s, want] of [['Pappu ke 50 likho', 'c5:50'], ['Pappu se 500 le liye', 'c5:-500'], ['Pappu ke khate se 50 hatado', 'c5:-50'], ['Pappu ne 500 diye', 'c5:-500'], ['Pappu ko 2 maaza', 'c5:40']]) {
    assert.deepEqual(talk(ctxWith(), s, 'haan').saved, [want], s);
  }
});

function pay(...answers: string[]) {
  const ctx = ctxWith();
  let r = step(initialEngine(), { kind: 'form', customerId: 'c5', type: 'record_payment', amount: 500, source: 'app', lang: 'en', todoId: 'm' }, ctx);
  const first = r;
  const effects = [...r.effects];
  for (const a of answers) { r = step(r.state, { kind: 'text', text: a, source: 'app' }, ctx); ctx.apply(r.effects); effects.push(...r.effects); }
  return { first, money: effects.flatMap((e) => (e.type === 'ledger' ? [`${e.entry.customerId}:${e.entry.delta}`] : [])), ticked: effects.flatMap((e) => (e.type === 'todo' ? [e.id] : [])) };
}
test('"Record payment" saves nothing until a yes, then ticks the to-do', () => {
  const p = pay();
  assert.match(p.first.reply.en, /Pappu — ₹500 paid\. Correct\?/);
  assert.deepEqual([p.money, p.ticked], [[], []]);
  assert.deepEqual([pay('haan').money, pay('haan').ticked], [['c5:-500'], ['m']]);
  assert.deepEqual([pay('nahi').money, pay('nahi').ticked], [[], []]);
});
test('part of the money, or another customer: saved as corrected, and the to-do stays open', () => {
  assert.deepEqual([pay('nahi, 300', 'haan').money, pay('nahi, 300', 'haan').ticked], [['c5:-300'], []]);
  const q = pay('nahi, Sharma ji', 'haan');
  assert.deepEqual([q.money, q.ticked], [['c3:-500'], []]);
});
test('kinds', () => {
  const k = (text: string, rest: Partial<Task> = {}) => categoryOf({ kind: 'reminder', text, ...rest });
  assert.deepEqual([k('Call Raju'), k('Raju ko phone karna hai'), k('రాజుకి ఫోన్ చేయాలి'), k('x', { collect: 5 }), k('Doodh', { kind: 'delivery' }), k('Fix door'), k('Recall the stock')], ['calls', 'calls', 'calls', 'money', 'deliveries', 'other', 'other']);
});
