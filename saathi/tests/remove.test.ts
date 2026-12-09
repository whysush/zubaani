// "hatado": taking money off what somebody owes. It must never add, and never touch anyone else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx, talk } from './helpers';
import { balanceOf } from '../src/core/ledger';
import { Lang } from '../src/core/lang/langs';

test('the reported bug: Ramesh owes 120, "ramesh ji ke khata say 120 hatado" leaves 0, not 240', () => {
  for (const s of ['ramesh ji ke khata say 120 hatado', 'Ramesh ji ke khate se 120 hata do', 'ramesh ji ke khata se 120 hatao']) {
    const ctx = makeCtx();
    const r = talk(ctx, s, '@c2', 'haan');
    assert.match(r.text[0], /Kaunse Ramesh/);
    assert.match(r.replies[1].en, /take off ₹120.*then owe ₹0/);
    assert.deepEqual(r.saved, ['c2:-120'], s);
    assert.equal(balanceOf(ctx.ledger, 'c2'), 0);
    assert.equal(balanceOf(ctx.ledger, 'c1'), 340, 'the other Ramesh changed');
  }
});

const SAY: [Lang, string][] = [
  ['hi', 'Ramesh Verma ke khate se 50 hatana hai'],
  ['hi', 'Ramesh Verma ke khaate se 50 kam karo'],
  ['hi', 'Ramesh Verma ke khate se 50 kam kardo'],
  ['hi', 'Ramesh Verma ke khate se 50 ghatao'],
  ['hi', 'Ramesh Verma ke khate se 50 ghatado'],
  ['hi', 'Ramesh Verma ke khate se 50 nikal do'],
  ['hi', 'Ramesh Verma ke khate se 50 nikaldo'],
  ['hi', 'Ramesh Verma ke khate se 50 mitado'],
  ['hi', 'Ramesh Verma ke khate se 50 kaat do'],
  ['hi', 'Ramesh Verma ke khate se 50 minus karo'],
  ['hi', 'Ramesh Verma ka 50 maaf kar do'],
  ['hi', 'Ramesh Verma ke 50 cancel karo'],
  ['hi', 'रमेश वर्मा के खाते से 50 हटा दो'],
  ['hi', 'रमेश वर्मा के खाते से 50 हटादो'],
  ['hi', 'रमेश वर्मा के खाते से 50 कम करो'],
  ['en', 'Remove 50 from Ramesh Verma'],
  ['en', "Remove 50 from Ramesh Verma's account"],
  ['en', 'deduct 50 from Ramesh Verma'],
  ['en', 'subtract 50 from Ramesh Verma account'],
  ['en', 'take 50 off Ramesh Verma account'],
  ['en', 'reduce Ramesh Verma balance by 50'],
  ['en', 'delete 50 from Ramesh Verma'],
  ['en', 'minus 50 for Ramesh Verma'],
  ['bn', 'রমেশ বর্মার খাতা থেকে ৫০ টাকা মুছে দাও'],
  ['bn', 'রমেশ বর্মার খাতা থেকে ৫০ টাকা কমাও'],
  ['mr', 'रमेश वर्माच्या खात्यातून ५० रुपये काढून टाका'],
  ['mr', 'रमेश वर्माच्या खात्यातून ५० रुपये कमी करा'],
  ['te', 'రమేష్ వర్మ ఖాతా నుంచి 50 రూపాయలు తీసెయ్యి'],
  ['te', 'రమేష్ వర్మ ఖాతాలో 50 రూపాయలు తగ్గించు'],
  ['ta', 'ரமேஷ் வர்மா கணக்கிலிருந்து 50 ரூபாய் நீக்கு'],
  ['ta', 'ரமேஷ் வர்மா கணக்கில் 50 ரூபாய் குறை'],
  ['gu', 'રમેશ વર્માના ખાતામાંથી 50 રૂપિયા કાઢી નાખો'],
  ['gu', 'રમેશ વર્માના ખાતામાંથી 50 રૂપિયા ઓછા કરો'],
  ['ur', 'رمیش ورما کے کھاتے سے 50 روپے ہٹا دو'],
  ['ur', 'رمیش ورما کے کھاتے سے 50 روپے کم کرو'],
  ['kn', 'ರಮೇಶ್ ವರ್ಮಾ ಖಾತೆಯಿಂದ 50 ರೂಪಾಯಿ ತೆಗೆಯಿರಿ'],
  ['kn', 'ರಮೇಶ್ ವರ್ಮಾ ಖಾತೆಯಿಂದ 50 ರೂಪಾಯಿ ಕಡಿಮೆ ಮಾಡಿ'],
  ['or', 'ରମେଶ ବର୍ମାଙ୍କ ଖାତାରୁ 50 ଟଙ୍କା ହଟାଅ'],
  ['or', 'ରମେଶ ବର୍ମାଙ୍କ ଖାତାରୁ 50 ଟଙ୍କା କମାଅ'],
  ['ml', 'രമേശ് വർമ്മയുടെ കണക്കിൽ നിന്ന് 50 രൂപ നീക്കൂ'],
  ['ml', 'രമേശ് വർമ്മയുടെ കണക്കിൽ നിന്ന് 50 രൂപ കുറയ്ക്കൂ'],
  ['pa', 'ਰਮੇਸ਼ ਵਰਮਾ ਦੇ ਖਾਤੇ ਵਿੱਚੋਂ 50 ਰੁਪਏ ਹਟਾ ਦਿਓ'],
  ['pa', 'ਰਮੇਸ਼ ਵਰਮਾ ਦੇ ਖਾਤੇ ਵਿੱਚੋਂ 50 ਰੁਪਏ ਘਟਾ ਦਿਓ'],
];
for (const [l, s] of SAY) test(`takes off 50 (${l}): ${s}`, () => {
  const ctx = makeCtx(l);
  // somebody else's newer entry: "remove" must not undo it
  ctx.ledger = [...ctx.ledger, { id: 'newest', ts: 9e12, customerId: 'c5', kind: 'credit', delta: 999, source: 'app' }];
  let r = talk(ctx, s);
  r = r.state.phase.k === 'pick_customer' ? talk(ctx, s, '@c2', 'haan') : talk(ctx, s, 'haan');
  assert.deepEqual(r.saved, ['c2:-50'], r.text.join(' / '));
  assert.ok(!r.effects.some((e) => e.type === 'reverse'));
  const e = r.effects.find((x) => x.type === 'ledger');
  assert.ok(e?.type === 'ledger' && e.entry.removed && !e.entry.item, JSON.stringify(e));
});

for (const s of ['Pappu ke 50 likho', 'Pappu ke khate mein 50 add karo', 'Pappu ke khaate mein 50 daal do', 'Add 50 for Pappu', 'put 50 on Pappu', 'Pappu ke 50', 'Pappu ka 50 udhaar', 'Pappu ko 50 de do', 'Pappu ke khaate mein 50 jod do']) {
  test(`still adds: ${s}`, () => assert.deepEqual(talk(makeCtx(), s, 'haan').saved, ['c5:50']));
}
test('payments stay payments', () => {
  for (const s of ['Pappu ne 50 diye', 'Pappu ke 50 jama karo', 'Pappu paid 50']) {
    const r = talk(makeCtx(), s, 'haan');
    assert.deepEqual(r.saved, ['c5:-50'], s);
    assert.ok(r.effects.every((e) => e.type !== 'ledger' || !e.entry.removed));
  }
});
test('"do not remove" and "remove 120 and write 100" save nothing', () => {
  for (const s of ['Ramesh Verma ke khate se 120 mat hatao', 'Ramesh Verma ke 120 nahi hatana', "don't remove 120 from Ramesh Verma", 'do not remove 120 from Ramesh Verma', 'Ramesh Verma ke 120 hatake 100 likho', 'Ramesh Verma ke khate se 120 hatado 100 likho']) {
    assert.deepEqual(talk(makeCtx(), s, 'haan', 'haan').saved, [], s);
  }
});
test('"theek nahi hai" does not take anything off', () => {
  for (const no of ['nahi', 'theek nahi hai', 'galat hai', 'Verma ji', 'haan galat hai']) assert.deepEqual(talk(makeCtx(), 'Ramesh Verma ke 50 hatado', no).saved, [], no);
});
test('never more than they owe', () => {
  const r = talk(makeCtx(), 'Ramesh Verma ke khate se 500 hatado', 'haan', '500', '100', 'haan');
  assert.match(r.replies[0].en, /owes only ₹120/);
  assert.match(r.replies[2].en, /owes only ₹120/);
  assert.deepEqual(r.saved, ['c2:-100']);
  assert.deepEqual(talk(makeCtx(), 'Pappu ke khate se 50 hatado', 'haan').saved, []); // owes nothing
});
test('corrections: amount, customer, and "all of it"', () => {
  assert.deepEqual(talk(makeCtx(), 'Ramesh Verma ke 50 hatado', 'nahi, 70', 'haan').saved, ['c2:-70']);
  assert.deepEqual(talk(makeCtx(), 'Ramesh Verma ke 50 hatado', 'nahi, Sharma ji', 'haan').saved, ['c3:-50']);
  assert.deepEqual(talk(makeCtx(), 'Ramesh Verma ka poora udhaar hatado', 'haan').saved, ['c2:-120']);
  assert.deepEqual(talk(makeCtx(), 'Ramesh Verma ka poora udhaar hatado', 'nahi, Sharma ji', 'haan').saved, ['c3:-560']);
  assert.deepEqual(talk(makeCtx(), 'Ramesh Verma ka khata hatado', '30', 'haan').saved, ['c2:-30']);
});
test('if the balance changes before the yes, the new result is read out again', () => {
  const ctx = makeCtx();
  const r = talk(ctx, 'Ramesh Verma ke 50 hatado', () => { ctx.ledger = [...ctx.ledger, { id: 'x', ts: 1, customerId: 'c2', kind: 'credit', delta: 10, source: 'app' }]; }, 'haan');
  assert.deepEqual(r.saved, []);
  assert.match(r.replies[1].en, /then owe ₹80/);
});
test('while an addition is waiting: "hatado" drops it, "nahi, hatana hai" turns it round (and asks)', () => {
  assert.deepEqual(talk(makeCtx(), 'Ramesh Verma ke 50 likho', 'hatado', 'haan').saved, []);
  const r = talk(makeCtx(), 'Ramesh Verma ke 50 likho', 'nahi, hatana hai', 'haan');
  assert.match(r.replies[1].en, /take off ₹50/);
  assert.deepEqual(r.saved, ['c2:-50']);
});
test('an unknown instruction asks "add or take off?" and a yes is not an answer', () => {
  for (const s of ['Ramesh Verma ke khate mein 50 xyzdo', 'Ramesh Verma ke 50 xyzkaro', 'zap 50 from Ramesh Verma']) {
    const r = talk(makeCtx(), s, 'haan', 'haan');
    assert.equal(r.state.phase.k, 'ask_direction', `${s}: ${r.text.join(' / ')}`);
    assert.deepEqual(r.saved, []);
    assert.deepEqual(talk(makeCtx(), s, '+off', 'haan').saved, ['c2:-50'], s);
    assert.deepEqual(talk(makeCtx(), s, '+add', 'haan').saved, ['c2:50'], s);
    assert.deepEqual(talk(makeCtx(), s, 'hatao', 'haan').saved, ['c2:-50'], s);
    assert.deepEqual(talk(makeCtx(), s, 'mat hatao', 'haan').saved, [], s);
  }
});
test('"khate se 50" with no verb comes out of the account; a plan stays a to-do', () => {
  assert.deepEqual(talk(makeCtx(), 'Ramesh Verma ke khate se 50', 'haan').saved, ['c2:-50']);
  const r = talk(makeCtx(), 'kal Ramesh Verma ke khate se 50 lene hain', 'haan');
  assert.deepEqual(r.saved, []);
  assert.ok(r.effects.some((e) => e.type === 'task'));
});
test('somebody who is not in the book is not created by a removal', () => {
  const r = talk(makeCtx(), 'Mohan ke khate se 50 hatado', 'haan');
  assert.deepEqual(r.effects, []);
  assert.equal(r.state.phase.k, 'ask_customer');
});
test('a locked phone cannot take money off, not even after the question', () => {
  const locked = makeCtx('hi', true);
  const a = talk(locked, 'Ramesh Verma ke 50 hatado', 'haan');
  assert.deepEqual(a.saved, []);
  assert.ok(!a.text[0].includes('₹70'));
  const ctx = makeCtx();
  assert.deepEqual(talk(ctx, 'Ramesh Verma ke 50 hatado', () => { ctx.locked = true; }, 'haan').saved, []);
  const c2 = makeCtx('hi', true);
  assert.deepEqual(talk(c2, 'Ramesh Verma ke 50 xyzdo', '+off', 'haan').saved, []);
});
test('"hatado" alone or "pichhli entry hatado" still offers to undo the last entry', () => {
  for (const s of ['hatado', 'hata do', 'pichhli entry hatado', 'last entry hata do']) {
    const ctx = makeCtx();
    talk(ctx, 'Pappu ke 30 likho', 'haan');
    assert.ok(talk(ctx, s, 'haan').effects.some((e) => e.type === 'reverse'), s);
  }
});
test('words that only look similar are not removals', () => {
  assert.deepEqual(talk(makeCtx(), 'Pappu ke khaate mein katori 50 likho', 'haan').saved, ['c5:50']);
  assert.ok(talk(makeCtx(), 'dukaan ka kaam karo', 'haan').effects.every((e) => e.type !== 'ledger'));
});
