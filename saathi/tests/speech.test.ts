// What speech recognition writes: number words in every common spelling, English words
// in Hindi letters, and small spelling slips. All of these once went wrong.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx, talk } from './helpers';
import { HINDI_NATIVE } from '../src/core/nativeWords';
import { findNumbers, toHindiWords } from '../src/core/numbers';
import { tokenize } from '../src/core/text';
import { canonTokens } from '../src/core/lang/front';

test('every Hindi number from 0 to 99, in every common spelling', () => {
  HINDI_NATIVE.forEach((spellings, v) => {
    for (const w of new Set([...spellings.split('|'), toHindiWords(v)])) {
      for (const form of [w.normalize('NFC'), w.normalize('NFD')]) {
        assert.deepEqual(findNumbers(tokenize(`${form} रुपये`)).map((n) => n.value), [v], `${w} = ${v}`);
      }
    }
  });
});

const CASES: [string, string][] = [
  ['रमेश वर्मा के खाते में तेईस रुपये लिखो', 'c2:23'], // was read as 30
  ['रमेश वर्मा के खाते में दो सौ रुपये जोड़ दो', 'c2:200'],
  ['रमेश वर्मा के खाते में दो सौ रुपय जोड़ो', 'c2:200'],
  ['रमेश यादव के खाते में पैतालीस रुपय जोड़ो', 'c1:45'],
  ['सुनीता शर्मा के खाते में पच्चीस रुपये लिखो', 'c3:25'],
  ['पप्पू के खाते में एक सौ पच्चीस रुपये ऐड करो', 'c5:125'],
  ['पप्पू के अकाउंट में फिफ्टी रुपये ऐड कर दो', 'c5:50'],
  ['रमेश वर्मा को टू हंड्रेड रुपीज़ दिए', 'c2:200'],
  ['रमेश वर्मा के खाते से पचास रुपये रिमूव करो', 'c2:-50'],
  ['पप्पू ने सौ रुपये पे कर दिए', 'c5:-100'],
  ['रमेश वर्मा से सौ रुपये ले लिए', 'c2:-100'],
];
for (const [said, want] of CASES) {
  test(`heard: ${said}`, () => {
    const t = talk(makeCtx(), said, 'haan');
    assert.deepEqual(t.saved, [want], t.replies[0].en);
  });
}

test('"में" is never taken for an item', () => {
  assert.doesNotMatch(talk(makeCtx(), 'पप्पू के खाते में पचास रुपये लिखो').replies[0].en, /में/);
});
test('"बैलेंस" shows the balance', () => {
  assert.match(talk(makeCtx(), 'रमेश वर्मा का बैलेंस कितना है').replies[0].en, /Ramesh Verma.*₹/);
});

// A whole new sentence in the middle of a question: never the old person or direction.
const SWITCH: [string[], string[]][] = [
  [['Ramesh Verma ke 213 likho', 'nahi', 'Sharma ji ne 60 lauta diye', 'haan'], ['c3:-60']],
  [['Ramesh Verma ke 213 likho', 'nahi, Sharma ji ne 60 lauta diye', 'haan'], ['c3:-60']],
  [['Ramesh Verma ke 213 likho', 'Sharma ji ne 60 lauta diye', 'haan'], ['c3:-60']],
  [['Ramesh Verma ke 100 likho', 'nahi, Ramesh Verma ne 60 lauta diye', 'haan'], ['c2:-60']],
  [['Pappu ke khate mein likho', 'Sharma ji ne 60 lauta diye', 'haan'], ['c3:-60']],
  [['Ramesh ke 20 likho', 'Sharma ji ke 60 likho', 'haan'], ['c3:60']],
  [['Ramesh Verma ke 213 likho', 'nahi', 'रमेश यादव ने सौ रुपये लौटा दिए', 'haan'], ['c1:-100']],
  // ordinary answers still work
  [['Ramesh Verma ke 50 likho', 'nahi, 70', 'haan'], ['c2:70']],
  [['Ramesh Verma ke 50 likho', 'nahi, Ramesh Yadav', 'haan'], ['c1:50']],
  [['Ramesh Verma ke 50 likho', 'nahi', '70', 'haan'], ['c2:70']],
  [['Ramesh ke 20 likho', 'Ramesh Verma', 'haan'], ['c2:20']],
  [['Ramesh Verma ke 50 likho', 'haan 70', 'haan'], ['c2:70']],
];
for (const [lines, want] of SWITCH) {
  test(`new sentence or answer: ${lines.join(' / ')}`, () => {
    const t = talk(makeCtx(), ...lines);
    assert.deepEqual(t.saved, want, t.replies.map((r) => r.en).join(' / '));
  });
}

test('Hindi’s silent "a": किसको = kisko, भेजना = bhejna', () => {
  for (const [w, roman] of [['किसको', 'kisko'], ['भेजना', 'bhejnaa'], ['खरीदनी', 'khareednee'], ['कितना', 'kitnaa'], ['रमेश', 'ramesh'], ['कमल', 'kamal'], ['सामान', 'saamaan']]) {
    assert.equal(tokenize(w)[0].raw, roman, w);
  }
});

test('"supplier ko call karna" is a to-do', () => {
  for (const s of ['Kal subah 9 baje supplier ko call karna', 'supplier ko call karna', 'Call the supplier tomorrow']) {
    assert.deepEqual(talk(makeCtx(), s, 'haan').effects.map((e) => e.type), ['task'], s);
  }
});

test('misheard "rupees" is not an item', () => {
  for (const w of ['repes', 'repeas', 'repees', 'reppees', 'rupeez', 'rupees', 'repeates', 'repeats', 'repeatas']) {
    const t = talk(makeCtx('hi'), `add fifty ${w} for papu`, 'haan');
    assert.deepEqual(t.saved, ['c5:50'], w);
    assert.doesNotMatch(t.replies[0].en, /rep|rupee/i, w);
  }
});

test('everyday words for 150 and 250 in every Indian language', () => {
  const W: Record<string, [string, number][]> = {
    hi: [['डेढ़ सौ', 150], ['ढाई सौ', 250]], mr: [['दीडशे', 150], ['अडीचशे', 250]], gu: [['દોઢસો', 150], ['અઢીસો', 250]],
    bn: [['দেড়শো', 150], ['দেড়শ', 150], ['আড়াইশো', 250], ['সাড়ে তিনশো', 350]], pa: [['ਡੇਢ ਸੌ', 150], ['ਢਾਈ ਸੌ', 250]], ur: [['ڈیڑھ سو', 150], ['ڈھائی سو', 250]],
    or: [['ଦେଢ଼ଶହ', 150], ['ଅଢ଼େଇଶହ', 250]], te: [['నూటయాభై', 150], ['రెండువందల యాభై', 250]], ta: [['நூற்றைம்பது', 150], ['இருநூற்றைம்பது', 250]],
    kn: [['ನೂರೈವತ್ತು', 150], ['ಇನ್ನೂರೈವತ್ತು', 250]], ml: [['നൂറ്റമ്പത്', 150], ['ഇരുനൂറ്റമ്പത്', 250]],
  };
  for (const [l, ws] of Object.entries(W)) for (const [w, v] of ws) assert.deepEqual(findNumbers(canonTokens(w, l as 'hi')).map((x) => x.value), [v], `${l}: ${w}`);
  assert.deepEqual(talk(makeCtx('bn'), 'শর্মা দেড়শো টাকা দিয়েছে', 'হ্যাঁ').saved, ['c3:-150']);
});
