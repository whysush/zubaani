// To-dos: all kinds of sentences, and above all that a plan is never recorded as money.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx, talk, TestCtx } from './helpers';
import { initialEngine, step } from '../src/core/engine';
import { Lang } from '../src/core/lang/langs';
import { nextDue } from '../src/core/todo';
import { Task } from '../src/core/types';

const NOW = new Date(2026, 10, 28, 10, 0); // Saturday 28 November 2026, 10:00
const stamp = (t?: number) => (t === undefined ? '-' : new Date(t).toString().slice(4, 21));
function add(text: string, lang: Lang = 'hi') {
  const r = talk(makeCtx(lang), text, 'haan');
  const e = r.effects.find((x) => x.type === 'task');
  return { task: e?.type === 'task' ? e.task : undefined, r };
}

// [sentence, text of the to-do, when ("-" = none, date only = no time), extra]
const CASES: [string, string, string, Partial<Task>?][] = [
  // English
  ['call the electrician tomorrow at 5', 'Call the electrician', 'Nov 29 2026 17:00'],
  ['remind me in 2 hours to call Raju', 'Call Raju', 'Nov 28 2026 12:00'],
  ['remind me to check the fridge in half an hour', 'Check the fridge', 'Nov 28 2026 10:30'],
  ["don't forget to lock the shop", 'Lock the shop', '-'],
  ['I need to renew the licence by 5 December', 'Renew the licence', 'Dec 05 2026'],
  ['meeting with the bank on December 10th at 4pm', 'Meeting with the bank', 'Dec 10 2026 16:00'],
  ['pay the rent on the 5th', 'Pay the rent', 'Dec 05 2026'],
  ['clean the fridge', 'Clean the fridge', '-'],
  ['please clean the store room this evening', 'Clean the store room', 'Nov 28 2026 18:00'],
  ['every Monday order rice', 'Order rice', 'Nov 30 2026', { repeat: 'weekly' }],
  ['water the plants every day at 7 am', 'Water the plants', 'Nov 29 2026 07:00', { repeat: 'daily' }],
  ['pay the electricity bill every month on the 10th', 'Pay the electricity bill', 'Dec 10 2026', { repeat: 'monthly' }],
  ['urgent: fix the freezer', 'Fix the freezer', '-', { urgent: true }],
  ['add call the plumber to my to-do list', 'Call the plumber', '-'],
  ['new task: buy a new weighing scale', 'Buy a new weighing scale', '-'],
  ['todo: file the taxes next week', 'File the taxes', 'Dec 05 2026'],
  ['we should paint the shutter next month', 'Paint the shutter', 'Dec 28 2026'],
  ['visit the wholesale market day after tomorrow', 'Visit the wholesale market', 'Nov 30 2026'],
  ['the gas cylinder will arrive on Friday', 'The gas cylinder will arrive', 'Dec 04 2026'],
  ['stock check at half past 5', 'Stock check', 'Nov 28 2026 17:30'],
  ['buy milk tomorrow', 'Buy milk', 'Nov 29 2026'],
  ['count the cash at the end of the month', 'Count the cash', 'Nov 30 2026'],
  ['can you remind me to take the medicine at noon', 'Take the medicine', 'Nov 28 2026 12:00'],
  // Hinglish
  ['bijli ka bill bharna hai', 'Bijli ka bill bharna hai', '-'],
  ['dukaan saaf karo', 'Dukaan saaf karo', '-'],
  ['2 ghante baad Raju ko call karna hai', 'Raju ko call karna hai', 'Nov 28 2026 12:00'],
  ['teen din baad bank jana hai', 'Bank jana hai', 'Dec 01 2026'],
  ['roz subah 8 baje dukaan kholna hai', 'Dukaan kholna hai', 'Nov 29 2026 08:00', { repeat: 'daily' }],
  ['har somvaar ko stock check karna hai', 'Stock check karna hai', 'Nov 30 2026', { repeat: 'weekly' }],
  ['5 tareekh ko kiraya dena hai', 'Kiraya dena hai', 'Dec 05 2026'],
  ['tax file karna hai 31 March tak', 'Tax file karna hai', 'Mar 31 2027'],
  ['to do list mein gas cylinder add karo', 'Gas cylinder', '-'],
  ['parso shaam ko mistri aayega', 'Mistri aayega', 'Nov 30 2026 18:00'],
  ['doodh garam karo', 'Doodh garam karo', '-'],
  ['kal subah 9 baje bank', 'Bank', 'Nov 29 2026 09:00'],
  // money words in a plan
  ['kal Ramesh Yadav se 500 lene hain', 'Ramesh Yadav se 500 lene hain', 'Nov 29 2026', { customerId: 'c1' }],
  ['Pappu kal 500 dega', 'Pappu 500 dega', 'Nov 29 2026', { customerId: 'c5' }],
  ['Ramesh Verma will pay 500 on Friday', 'Ramesh Verma will pay 500', 'Dec 04 2026', { customerId: 'c2' }],
  ['collect 500 from Pappu tomorrow', 'Collect 500 from Pappu', 'Nov 29 2026', { customerId: 'c5' }],
  ['pay the electricity bill 1200 tomorrow', 'Pay the electricity bill 1200', 'Nov 29 2026'],
  ['Pappu ko 200 wapas dene hain', 'Pappu ko 200 wapas dene hain', '-', { customerId: 'c5' }],
  ['Anil Mehta ko phone karo', 'Anil Mehta ko phone karo', '-', { customerId: 'c4' }],
];
for (const [text, want, when, extra] of CASES) {
  test(`to-do: ${text}`, () => {
    const { task, r } = add(text);
    assert.deepEqual(r.saved, [], 'money was saved');
    assert.ok(task, `${r.state.phase.k}: ${r.text.join(' / ')}`);
    assert.equal(task.text, want);
    const got = task.dueAt === undefined ? '-' : task.hasTime ? stamp(task.dueAt) : stamp(task.dueAt).slice(0, 11);
    assert.equal(got, when);
    for (const [k, v] of Object.entries(extra ?? {})) assert.equal(task[k as keyof Task], v, k);
  });
}

const NATIVE: [Lang, string, string, string?][] = [
  ['hi', 'कल बिजली का बिल भरना है', 'बिजली का बिल भरना है', 'Nov 29 2026'],
  ['bn', 'কাল বিদ্যুৎ বিল দিতে হবে', 'বিদ্যুৎ বিল দিতে হবে', 'Nov 29 2026'],
  ['mr', 'उद्या वीज बिल भरायचे आहे', 'वीज बिल भरायचे आहे', 'Nov 29 2026'],
  ['te', 'రేపు కరెంట్ బిల్లు కట్టాలి', 'కరెంట్ బిల్లు కట్టాలి', 'Nov 29 2026'],
  ['ta', 'நாளை கரண்ட் பில் கட்டணும்', 'கரண்ட் பில் கட்டணும்', 'Nov 29 2026'],
  ['gu', 'કાલે લાઇટ બિલ ભરવાનું છે', 'લાઇટ બિલ ભરવાનું છે', 'Nov 29 2026'],
  ['ur', 'کل بجلی کا بل بھرنا ہے', 'بجلی کا بل بھرنا ہے', 'Nov 29 2026'],
  ['kn', 'ನಾಳೆ ಕರೆಂಟ್ ಬಿಲ್ ಕಟ್ಟಬೇಕು', 'ಕರೆಂಟ್ ಬಿಲ್ ಕಟ್ಟಬೇಕು', 'Nov 29 2026'],
  ['or', 'କାଲି ବିଜୁଳି ବିଲ ଦେବାକୁ ହେବ', 'ବିଜୁଳି ବିଲ ଦେବାକୁ ହେବ', 'Nov 29 2026'],
  ['ml', 'നാളെ കറന്റ് ബിൽ അടയ്ക്കണം', 'കറന്റ് ബിൽ അടയ്ക്കണം', 'Nov 29 2026'],
  ['pa', 'ਭਲਕੇ ਬਿਜਲੀ ਦਾ ਬਿੱਲ ਭਰਨਾ ਹੈ', 'ਬਿਜਲੀ ਦਾ ਬਿੱਲ ਭਰਨਾ ਹੈ', 'Nov 29 2026'],
];
for (const [l, text, want, when] of NATIVE) test(`to-do (${l}): ${text}`, () => {
  const { task, r } = add(text, l);
  assert.equal(task?.text, want, r.text.join(' / '));
  assert.equal(stamp(task!.dueAt).slice(0, 11), when);
});

// A plan with a customer and an amount, in every language: must never touch the accounts.
for (const [l, s] of [
  ['hi', 'पप्पू से कल 500 रुपये लेने हैं'], ['hi', 'पप्पू कल 500 रुपये देगा'], ['bn', 'পাপ্পু কাল ৫০০ টাকা দেবে'], ['mr', 'पप्पू उद्या ५०० रुपये देणार'], ['te', 'పప్పు రేపు 500 రూపాయలు ఇస్తాడు'],
  ['ta', 'பப்பு நாளை 500 ரூபாய் கொடுப்பார்'], ['gu', 'પપ્પુ કાલે 500 રૂપિયા આપશે'], ['ur', 'پپو کل ۵۰۰ روپے دے گا'], ['kn', 'ಪಪ್ಪು ನಾಳೆ 500 ರೂಪಾಯಿ ಕೊಡುತ್ತಾನೆ'],
  ['or', 'ପପୁ କାଲି 500 ଟଙ୍କା ଦେବେ'], ['or', 'ପପୁ କାଲି 500 ଟଙ୍କା ଦେବ'], ['ml', 'പപ്പു നാളെ 500 രൂപ തരും'], ['pa', 'ਪੱਪੂ ਭਲਕੇ ੫੦੦ ਰੁਪਏ ਦੇਵੇਗਾ'],
] as [Lang, string][]) test(`plan, not money (${l}): ${s}`, () => {
  const r = talk(makeCtx(l), s, 'haan', 'haan');
  assert.deepEqual(r.saved, [], r.text.join(' / '));
  assert.ok(r.effects.some((e) => e.type === 'task'), r.text.join(' / '));
});

// And the other way round: things that HAVE happened must still be entries.
for (const [s, saved] of [
  ['Pappu ke 50 likho', 'c5:50'], ['Pappu ne 50 diye', 'c5:-50'], ['kal Pappu ne 50 diye the', 'c5:-50'], ['Pappu paid 50 today', 'c5:-50'], ['Add 50 for Pappu', 'c5:50'],
  ['Pappu ke khaate mein 50 likhna hai', 'c5:50'], ['aaj Pappu ke 50', 'c5:50'], ['Pappu maaza le gaya', 'c5:20'], ['Pappu ko do maaza', 'c5:40'], ['Pappu ka 50 udhaar hai', 'c5:50'],
  ['Pappu took 2 maaza', 'c5:40'], ['Pappu ko 50 rupaye de diye', 'c5:50'], ['Pappu ke 50 rupaye jama ho gaye', 'c5:-50'], ['note Pappu credit 50', 'c5:50'],
]) test(`still an entry: ${s}`, () => {
  const ctx = makeCtx();
  ctx.tasks = [{ id: 't', kind: 'reminder', text: 'Call Pappu about maaza', createdAt: 0, status: 'open', source: 'app' }];
  const r = talk(ctx, s, 'haan');
  assert.deepEqual(r.saved, [saved], r.text.join(' / '));
});

// Names and goods that end like a future tense must still be charged.
for (const [l, name, sentence, delta] of [
  ['gu', 'Ramesh Shah', 'રમેશે ૫૦ રૂપિયાનું તેલ લીધું', 50], ['gu', 'Ganesh Shah', 'ગણેશે ૫૦ રૂપિયા આપ્યા', -50], ['gu', 'Ramesh Shah', 'રમેશે ૫૦', 50],
  ['mr', 'Patel', 'पटेल ५० रुपये', 50], ['mr', 'Patel', 'पटेल यांनी ५० रुपये दिले', -50], ['mr', 'Pappu', 'पप्पू तेल ५० रुपये', 50],
  ['ur', 'Durga', 'درگا ۵۰ روپے', 50], ['ur', 'Durga', 'درگا نے ۵۰ روپے دیے', -50],
  ['or', 'Yadav', 'ଯାଦବ ୫୦ ଟଙ୍କା', 50], ['or', 'Yadav', 'ଯାଦବ ୫୦ ଟଙ୍କା ଦେଲେ', -50],
  ['ml', 'Pappu', 'പപ്പു 50 രൂപ പണം തന്നു', -50], ['te', 'Geeta', 'గీత 50 రూపాయలు ఇచ్చింది', -50], ['ta', 'Paswan', 'பாஸ்வான் 50 ரூபாய் கொடுத்தார்', -50],
  ['hi', 'Meena', 'मीना ने 50 रुपये दिए', -50], ['hi', 'Durga', 'Durga ke 50', 50], ['en', 'Will Smith', 'Will Smith paid 50', -50],
] as [Lang, string, string, number][]) test(`name, not future (${l}): ${sentence}`, () => {
  const ctx = makeCtx(l);
  ctx.customers = [{ id: 'n', name, aliases: [], createdAt: 0 }];
  let r = talk(ctx, sentence, 'haan');
  if (!r.saved.length) r = talk(ctx, sentence, 'haan', 'haan'); // Urdu first asks "did you mean …?"
  assert.deepEqual(r.saved, [`n:${delta}`], r.text.join(' / '));
});

test('two customers with one name: a to-do asks which one too', () => {
  const r = talk(makeCtx(), 'Ramesh ji ko call karna hai', 'Kirana Gali wale', 'haan');
  assert.match(r.text[0], /Kaunse Ramesh/);
  const t = r.effects.find((e) => e.type === 'task');
  assert.equal(t?.type === 'task' && t.task.customerId, 'c1');
});

const orders = (s: string) => talk(makeCtx(), s, 'haan').effects.flatMap((e) => (e.type === 'order' ? [[e.order.qty, e.order.unit, e.order.item.toLowerCase()].filter(Boolean).join(' ')] : []));
test('shopping', () => {
  assert.deepEqual(orders('buy milk, eggs and bread'), ['milk', 'eggs', 'bread']);
  assert.deepEqual(orders('need 5 kg rice'), ['5 kg rice']);
  assert.deepEqual(orders('rice is out of stock'), ['rice']);
  assert.deepEqual(orders('buy 10 packet biscuit and 2 kg sugar'), ['10 packet biscuit', '2 kg sugar']);
  assert.deepEqual(orders('chawal kharidna hai'), ['chawal']);
  assert.deepEqual(orders('cheeni khatam ho gayi'), ['cheeni']);
});

function withTodos(): TestCtx {
  const ctx = makeCtx();
  const t = (id: string, text: string, rest: Partial<Task> = {}): Task => ({ id, kind: 'reminder', text, createdAt: 0, status: 'open', source: 'app', ...rest });
  ctx.tasks = [
    t('a', 'Call the electrician', { dueAt: new Date(2026, 10, 28, 17).getTime(), hasTime: true }), t('b', 'Pay the electricity bill', { dueAt: new Date(2026, 10, 29).getTime() }),
    t('c', 'Call Raju'), t('d', 'Doodh', { kind: 'delivery', item: 'Doodh', customerId: 'c5' }),
  ];
  ctx.orders = [{ id: 'o', item: 'Basmati rice', createdAt: 0, status: 'open', source: 'app' }];
  return ctx;
}
const change = (s: string, ...more: string[]) => { const r = talk(withTodos(), s, ...more, 'haan'); return { c: r.effects.flatMap((e) => (e.type === 'todo' ? [{ id: e.id, ...e.change }] : [])), r }; };
for (const [s, id] of [
  ['electrician ko call kar liya', 'a'], ['call Raju done', 'c'], ['mark pay the electricity bill as done', 'b'], ['I finished calling Raju', 'c'], ['bijli, electricity bill ho gaya', 'b'],
  ['Pappu ka doodh bhej diya', 'd'], ['basmati rice done', 'o'],
]) test(`done: ${s}`, () => { const { c, r } = change(s); assert.deepEqual(c, [{ id, status: 'done' }], r.text.join(' / ')); assert.deepEqual(r.saved, []); });
for (const [s, id] of [['delete call Raju', 'c'], ['remove the electricity bill from my list', 'b'], ['Raju wala kaam hata do', 'c']]) {
  test(`remove: ${s}`, () => { const { c, r } = change(s); assert.deepEqual(c, [{ id, status: 'cancelled' }], r.text.join(' / ')); });
}
test('move', () => {
  const m = change('move call Raju to Friday');
  assert.deepEqual(m.c.map((x) => [x.id, stamp(x.dueAt).slice(0, 11), x.hasTime]), [['c', 'Dec 04 2026', false]], m.r.text.join(' / '));
  const n = change('electricity bill postpone karo', 'parso shaam 5 baje');
  assert.deepEqual(n.c.map((x) => [x.id, stamp(x.dueAt)]), [['b', 'Nov 30 2026 17:00']], n.r.text.join(' / '));
});
test('several fit: asks which, and changes nothing on a yes', () => {
  const ctx = withTodos();
  ctx.tasks = [...ctx.tasks, { ...ctx.tasks[2], id: 'e', text: 'Call Raju' }];
  const r = talk(ctx, 'call Raju done', 'haan');
  assert.deepEqual(r.replies[0].chips?.map((c) => c.value), ['#c', '#e']);
  assert.deepEqual(r.effects, []);
  assert.deepEqual(talk(ctx, 'call Raju done', '#e', 'haan').effects.map((e) => e.type === 'todo' && e.id), ['e']);
});
test('a to-do is only changed after a yes', () => {
  for (const no of ['nahi', 'no', 'theek nahi hai']) assert.deepEqual(talk(withTodos(), 'call Raju done', no).effects, []);
});
test('reading out the list', () => {
  for (const s of ['what do I have to do today', 'aaj kya kaam hai', 'show my to-do list', "what's pending", 'what is on my list', 'kaam dikhao']) {
    const r = talk(withTodos(), s);
    assert.equal(r.replies[0].openTodos, true, `${s}: ${r.text[0]}`);
    assert.match(r.text[0], /Call the electrician/, s);
  }
  assert.ok(!talk(withTodos(), 'what do I have to do today').text[0].includes('Raju'));
  for (const [l, s] of [['te', 'ఈరోజు పని ఏమిటి చూపించు'], ['ta', 'வேலை காட்டு'], ['bn', 'আজ কী কাজ'], ['hi', 'आज क्या काम है']] as [Lang, string][]) {
    const ctx = withTodos(); ctx.preferred = l;
    assert.equal(talk(ctx, s).replies[0].openTodos, true, s);
  }
});
test('a locked phone can add a to-do, but not read or change the list', () => {
  for (const s of ['what do I have to do today', 'call Raju done', 'delete call Raju', 'move call Raju to Friday']) {
    const ctx = withTodos(); ctx.locked = true;
    const r = talk(ctx, s, 'haan');
    assert.deepEqual(r.effects, [], s);
    assert.ok(!/electrician|Raju/.test(r.text[0]), r.text[0]);
  }
  const ctx = withTodos(); ctx.locked = true;
  assert.equal(talk(ctx, 'bank jana hai', 'haan').effects.length, 1);
});
test('correcting the time before saving', () => {
  const r = talk(makeCtx(), 'call the bank tomorrow at 5', 'no, at 6', 'yes');
  const t = r.effects.find((e) => e.type === 'task');
  assert.equal(t?.type === 'task' && new Date(t.task.dueAt!).getHours(), 18, r.text.join(' / '));
});
test('anything not understood can be saved as a to-do with one tap', () => {
  const r = talk(makeCtx(), 'kuch bhi bolo yaar', '+todo');
  assert.deepEqual(r.replies[0].chips?.map((c) => c.value), ['+todo']);
  const t = r.effects.find((e) => e.type === 'task');
  assert.equal(t?.type === 'task' && t.task.text, 'Kuch bhi bolo yaar');
  assert.deepEqual(talk(makeCtx(), '+todo').effects, []);
});
test('the to-do box: saves every sentence at once, and never money', () => {
  for (const s of ['Pappu ke 50 likho', 'Pappu ne 500 diye', 'Ramesh Yadav ka khata clear karo', 'haan', 'xyz', '??', '🙂', 'ৰমেশ', '拉梅什', 'constructor', 'pichhli entry cancel karo', 'fix door', 'kal bank', '604', 'a'.repeat(500)]) {
    const ctx = makeCtx();
    const r = step(initialEngine(), { kind: 'todo', text: s, source: 'app' }, ctx);
    assert.ok(r.effects.every((e) => e.type === 'task' || e.type === 'order'), s);
    assert.equal(r.effects.length, 1, `${s}: ${r.reply.text}`);
    assert.ok(r.reply.savedIds?.length, 'can be undone');
  }
  const empty = step(initialEngine(), { kind: 'todo', text: '   ', source: 'app' }, makeCtx());
  assert.deepEqual(empty.effects, []);
});
test('repeating to-dos: next date', () => {
  const at = (y: number, m: number, d: number, h = 9) => new Date(y, m, d, h).getTime();
  const now = NOW.getTime();
  assert.equal(stamp(nextDue(at(2026, 10, 28), 'daily', now)), 'Nov 29 2026 09:00');
  assert.equal(stamp(nextDue(at(2026, 10, 1), 'daily', now)), 'Nov 29 2026 09:00'); // weeks late: not a pile of old ones
  assert.equal(stamp(nextDue(at(2026, 10, 23), 'weekly', now)), 'Nov 30 2026 09:00');
  assert.equal(stamp(nextDue(at(2026, 0, 31), 'monthly', new Date(2026, 1, 1).getTime())), 'Feb 28 2026 09:00');
  assert.equal(stamp(nextDue(at(2026, 0, 31), 'monthly', new Date(2026, 2, 1).getTime())), 'Mar 31 2026 09:00');
});
test('English is always available next to the spoken language, with the same amounts', () => {
  for (const [l, s] of [['te', 'శర్మ ఖాతాలో 50 రూపాయలు రాయి'], ['hi', 'Pappu ke 10.75 rupaye likho'], ['bn', 'শর্মা ৫০ টাকা দিয়েছে']] as [Lang, string][]) {
    const r = talk(makeCtx(l), s, 'hmm hmm');
    for (const x of r.replies) {
      assert.match(x.en, /^[\x00-\x7f₹—–…‘’“”]+$/, x.en);
      assert.deepEqual(x.en.match(/₹[\d.,]*\d/g), x.text.match(/₹[\d.,]*\d/g));
    }
  }
});
