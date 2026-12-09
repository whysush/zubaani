// Who took money from whom. "Ramesh SE 120 le liya": the shop has it, he owes less.
// "Ramesh NE 120 le liya" or "… mujhSE": Ramesh has it, he owes more.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx, talk } from './helpers';
import { balanceOf } from '../src/core/ledger';
import { Lang } from '../src/core/lang/langs';

test('the reported sentence: "Ramesh से 120 रुपए ले लिया" takes 120 off what he owes', () => {
  const ctx = makeCtx();
  const r = talk(ctx, 'Ramesh से 120 रुपए ले लिया', '@c2', 'haan');
  assert.match(r.text[0], /Kaunse Ramesh/);
  assert.match(r.replies[1].en, /^Ramesh Verma, 604 — ₹120 paid\. Correct\?$/); // and "रुपए" is not an item
  assert.deepEqual(r.saved, ['c2:-120']);
  assert.equal(balanceOf(ctx.ledger, 'c2'), 0);
  assert.equal(balanceOf(ctx.ledger, 'c1'), 340);
});

// '-' he owes less, '+' he owes more, '0' nothing may be saved
const CASES: [Lang, '-' | '+' | '0', string][] = [
  ['hi', '-', 'Ramesh Verma से 120 रुपए ले लिया'],
  ['hi', '-', 'Ramesh Verma se 120 rupaye le liya'],
  ['hi', '-', 'Ramesh Verma ji se 120 le liye'],
  ['hi', '-', 'Ramesh Verma say 120 le liya'],
  ['hi', '-', 'Ramesh Verma se 120 liye'],
  ['hi', '-', 'Ramesh Verma se 120 le liya hai'],
  ['hi', '-', 'maine Ramesh Verma se 120 le liye'],
  ['hi', '-', 'Ramesh Verma se 120 leliya'],
  ['hi', '-', 'Ramesh Verma se 120 mil gaye'],
  ['hi', '-', 'Ramesh Verma se 120 mile'],
  ['hi', '-', 'Ramesh Verma se 120 wapas le liye'],
  ['hi', '-', 'Ramesh Verma se 120 vasool kiye'],
  ['hi', '-', 'Ramesh Verma se 120 cash liya'],
  ['hi', '-', 'kal Ramesh Verma se 120 le liye the'],
  ['hi', '-', 'रमेश वर्मा से 120 रुपये ले लिए'],
  ['hi', '-', 'रमेश वर्मा से 120 रुपये मिले'],
  ['hi', '-', '604 wale se 120 le liya'],
  ['en', '-', 'took 120 from Ramesh Verma'],
  ['en', '-', 'I took 120 from Ramesh Verma'],
  ['en', '-', 'received 120 from Ramesh Verma'],
  ['en', '-', 'got 120 from Ramesh Verma'],
  ['en', '-', 'collected 120 from Ramesh Verma'],
  ['hi', '+', 'Ramesh Verma ne 120 le liya'],
  ['hi', '+', 'Ramesh Verma ne mujhse 120 le liye'],
  ['hi', '+', 'Ramesh Verma ne dukaan se 120 ka saaman liya'],
  ['hi', '+', 'Ramesh Verma maaza le gaya'],
  ['hi', '+', 'Ramesh Verma ne maaza liya'],
  ['hi', '+', 'Ramesh Verma 120 le gaya'],
  ['hi', '+', 'Ramesh Verma ne mere se 120 udhaar liye'],
  ['hi', '+', 'रमेश वर्मा ने 120 रुपये ले लिए'],
  ['en', '+', 'Ramesh Verma took 120'],
  ['en', '+', 'Ramesh Verma took 120 from me'],
  ['en', '+', 'Ramesh Verma took 120 from the shop'],
  ['hi', '0', 'Ramesh Verma se 120 nahi liya'],
  ['hi', '0', 'Ramesh Verma se 120 lene hain'],
  ['hi', '0', 'Ramesh Verma se 120 abhi tak nahi mile'],
  ['en', '0', 'did not take 120 from Ramesh Verma'],
  ['en', '0', "haven't received 120 from Ramesh Verma"],
  ['bn', '-', 'রমেশ বর্মার থেকে ১২০ টাকা নিয়েছি'],
  ['bn', '-', 'রমেশ বর্মার কাছ থেকে ১২০ টাকা পেয়েছি'],
  ['mr', '-', 'रमेश वर्माकडून १२० रुपये घेतले'],
  ['mr', '-', 'रमेश वर्माकडून १२० रुपये मिळाले'],
  ['te', '-', 'రమేష్ వర్మ నుంచి 120 రూపాయలు తీసుకున్నాను'],
  ['te', '-', 'రమేష్ వర్మ దగ్గర 120 రూపాయలు తీసుకున్నాను'],
  ['ta', '-', 'ரமேஷ் வர்மாவிடம் 120 ரூபாய் வாங்கினேன்'],
  ['ta', '-', 'ரமேஷ் வர்மாவிடமிருந்து 120 ரூபாய் வாங்கினேன்'],
  ['gu', '-', 'રમેશ વર્મા પાસેથી 120 રૂપિયા લીધા'],
  ['ur', '-', 'رمیش ورما سے 120 روپے لے لیے'],
  ['kn', '-', 'ರಮೇಶ್ ವರ್ಮಾ ಅವರಿಂದ 120 ರೂಪಾಯಿ ತೆಗೆದುಕೊಂಡೆ'],
  ['kn', '-', 'ರಮೇಶ್ ವರ್ಮಾನಿಂದ 120 ರೂಪಾಯಿ ತಗೊಂಡೆ'],
  ['or', '-', 'ରମେଶ ବର୍ମାଙ୍କଠାରୁ 120 ଟଙ୍କା ନେଲି'],
  ['ml', '-', 'രമേശ് വർമ്മയിൽ നിന്ന് 120 രൂപ വാങ്ങി'],
  ['pa', '-', 'ਰਮੇਸ਼ ਵਰਮਾ ਤੋਂ 120 ਰੁਪਏ ਲੈ ਲਏ'],
  ['bn', '+', 'রমেশ বর্মা ১২০ টাকার জিনিস নিয়েছে'],
  ['mr', '+', 'रमेश वर्माने १२० रुपये घेतले'],
  ['te', '+', 'రమేష్ వర్మ 120 రూపాయలు తీసుకున్నాడు'],
  ['ta', '+', 'ரமேஷ் வர்மா 120 ரூபாய் வாங்கினார்'],
  ['gu', '+', 'રમેશ વર્માએ 120 રૂપિયા લીધા'],
  ['ur', '+', 'رمیش ورما نے 120 روپے لیے'],
  ['kn', '+', 'ರಮೇಶ್ ವರ್ಮಾ 120 ರೂಪಾಯಿ ತೆಗೆದುಕೊಂಡರು'],
  ['or', '+', 'ରମେଶ ବର୍ମା 120 ଟଙ୍କା ନେଲେ'],
  ['ml', '+', 'രമേശ് വർമ്മ 120 രൂപ എടുത്തു'],
  ['pa', '+', 'ਰਮੇਸ਼ ਵਰਮਾ ਨੇ 120 ਰੁਪਏ ਲੈ ਲਏ'],
];
for (const [l, want, s] of CASES) test(`${want} (${l}) ${s}`, () => {
  let r = talk(makeCtx(l), s);
  r = r.state.phase.k === 'pick_customer' ? talk(makeCtx(l), s, '@c2', 'haan') : r.state.phase.k === 'guess_customer' ? talk(makeCtx(l), s, 'haan', 'haan') : talk(makeCtx(l), s, 'haan');
  const n = s.includes('maaza') ? 20 : 120;
  assert.deepEqual(r.saved, want === '0' ? [] : [`c2:${want === '-' ? -n : n}`], r.text.join(' / '));
  const e = r.effects.find((x) => x.type === 'ledger');
  if (e?.type === 'ledger' && want === '-') assert.ok(e.entry.kind === 'payment' && !e.entry.removed && (!e.entry.item || e.entry.item === 'cash'), JSON.stringify(e.entry));
});

const saves = (want: string[], ...s: string[]) => { for (const x of s) { const r = talk(makeCtx(), x, 'haan'); assert.deepEqual(r.saved, want, `${x}: ${r.text.join(' / ')}`); } };
test('one small word decides', () => {
  saves(['c5:-50'], 'Pappu se 50 liye', 'Pappu ji se 50 liye', 'Pappu bhai ke paas se 50 liye', 'mujhe Pappu se 50 mile', 'aaj Pappu se 50 liye', 'Pappu se aaj subah 50 liye', 'hamne Pappu se 50 le liye', 'Pappu se UPI 50 mile', 'I got 50 from Pappu today');
  saves(['c5:50'], 'Pappu ne 50 liye', 'Pappu ne mujh se 50 liye', 'Pappu ne humse 50 liye', 'Pappu ne hamare paas se 50 liye', 'Pappu dukaan se 50 ka saaman le gaya', 'mujhse Pappu ne 50 liye', 'Pappu took 50 from my shop', 'Pappu took 50 from us');
});
test('other uses of "se" change nothing', () => {
  saves(['c5:50'], 'subah se Pappu ke 50 likho', 'kal se Pappu ke khaate mein 50 likho', 'Pappu ke 50 likho', 'Pappu ne subah se 50 liye');
  saves(['c5:-50'], 'Pappu ne UPI se 50 diye', 'Pappu ne gpay se 50 diye', 'Pappu ne bank se 50 bhej diye aur jama karo'.replace(' bhej diye aur', ''));
});
test('unclear: asks "add, or take it off?", and a yes is not an answer', () => {
  for (const s of ['Pappu se 50', 'Pappu se 50 likho', 'Pappu se 50 udhaar liya', 'Pappu se maaza le liya', 'Pappu se 50 le lo', 'Pappu ne Pappu se 50 xyz']) {
    const r = talk(makeCtx(), s, 'haan', 'haan');
    assert.deepEqual(r.saved, [], `${s}: ${r.text.join(' / ')}`);
  }
  const r = talk(makeCtx(), 'Ramesh Verma se 50 le lo');
  assert.equal(r.state.phase.k, 'ask_direction');
  assert.match(r.replies[0].en, /₹50/);
  assert.match(talk(makeCtx(), 'Ramesh Verma se maaza le liya').replies[0].en, /₹20/);
});
test('it has not happened: nothing is saved', () => {
  for (const s of ['Pappu se 50 nahi liye', 'Pappu ne 50 nahi diye', 'Pappu se 50 nahi mile', 'abhi tak Pappu se 50 nahi mile', 'Pappu did not pay 50', "Pappu hasn't paid 50", "I didn't take 50 from Pappu", 'पप्पू ने 50 रुपये नहीं दिए', 'Pappu se 50 lene hain', 'Pappu se kal 50 lunga', 'I will take 50 from Pappu tomorrow', 'take 50 from Pappu tomorrow']) {
    const r = talk(makeCtx(), s, 'haan', 'haan');
    assert.deepEqual(r.saved, [], `${s}: ${r.text.join(' / ')}`);
  }
});
test('two people with one name: asks, then changes only the chosen one', () => {
  for (const [pick, id] of [['@c1', 'c1'], ['Kirana Gali wale', 'c1'], ['604', 'c2'], ['Verma', 'c2']]) {
    assert.deepEqual(talk(makeCtx(), 'Ramesh ji se 100 le liye', pick, 'haan').saved, [`${id}:-100`], pick);
  }
  assert.deepEqual(talk(makeCtx(), 'Ramesh ji se 100 le liye', 'haan', 'haan').saved, []);
  assert.deepEqual(talk(makeCtx(), 'Kirana Gali wale Ramesh se 100 le liye', 'haan').saved, ['c1:-100']);
});
test('two customers in two parts keep their own direction', () => {
  const r = talk(makeCtx(), 'Sharma ji se 100 le liye aur Pappu ke 50 likho', 'haan', 'haan');
  assert.deepEqual(r.saved, ['c3:-100', 'c5:50'], r.text.join(' / '));
  assert.deepEqual(talk(makeCtx(), 'Pappu ne Sharma ji se 50 liye', 'haan').saved, []); // between two customers: one at a time
});
test('a new customer, correcting the amount, and large amounts', () => {
  const ctx = makeCtx();
  const r = talk(ctx, 'Mohan se 50 le liye', 'haan', 'haan');
  assert.match(r.saved[0] ?? '', /:-50$/, r.text.join(' / '));
  assert.equal(ctx.customers.at(-1)!.name, 'Mohan');
  assert.deepEqual(talk(makeCtx(), 'Ramesh Verma se 120 le liye', 'nahi, 100', 'haan').saved, ['c2:-100']);
  assert.deepEqual(talk(makeCtx(), 'Ramesh Verma se 120 le liye', 'theek nahi hai').saved, []);
  assert.deepEqual(talk(makeCtx(), 'Anil Mehta se 5000 le liye', 'haan').saved, []);
});
test('"poore paise le liye" settles the balance, after asking', () => {
  const r = talk(makeCtx(), 'Ramesh Verma se poore paise le liye', 'haan');
  assert.match(r.replies[0].en, /owes ₹120\. Paid in full\?/);
  assert.deepEqual(r.saved, ['c2:-120']);
});
