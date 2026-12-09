// Telling people apart: same names, same flats, places as names, and finding them by search.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx, talk, TestCtx } from './helpers';
import { Customer } from '../src/core/types';
import { Lang } from '../src/core/lang/langs';
import { matchesSearch, searchText } from '../src/core/search';
import { seedData } from '../src/core/seed';
import { msg } from '../src/core/lang/messages';

const person = (id: string, name: string, rest: Partial<Customer> = {}): Customer => ({ id, name, aliases: [], createdAt: 0, ...rest });
function ctxWith(people: Customer[], lang: Lang = 'hi'): TestCtx { const c = makeCtx(lang); c.customers = people; return c; }
const TWINS = [
  person('a', 'Ramesh Yadav', { flat: '204', building: 'Sai Residency', landmark: 'Shiv Mandir' }),
  person('b', 'Ramesh Yadav', { flat: '204', building: 'Green Park', place: 'Station Road' }),
  person('v', 'Ramesh Verma', { flat: 'A-604', building: 'Sai Residency' }),
];
const ids = (r: ReturnType<typeof talk>) => (r.replies.at(-1)!.chips ?? []).map((c) => c.value);

for (const s of ['Ramesh ji ke 50 likho', 'Ramesh ji ne 100 diye', 'Ramesh ji ka kitna baaki hai', 'Ramesh ji ka khata clear karo', 'Ramesh bhai ko doodh bhejna', 'Ramesh ji ko hisaab WhatsApp karo', 'Add 50 for Ramesh', 'Ramesh paid 100']) {
  test(`"${s}": asks which Ramesh, and a yes is not an answer`, () => {
    const r = talk(makeCtx(), s, 'haan', 'Ramesh ji', 'theek hai');
    assert.deepEqual(r.replies.map((x) => x.chips?.map((c) => c.value).join()), Array(4).fill('@c1,@c2'));
    assert.deepEqual(r.effects, []);
    assert.equal(r.state.phase.k, 'pick_customer');
    assert.match(r.replies[0].speech!, /Ramesh Yadav, Kirana Gali; Ramesh Verma, 604/); // read out too
  });
}
const RAMESH: [Lang, string][] = [
  ['bn', 'রমেশ বাবুর খাতায় ৫০ টাকা লেখো'], ['mr', 'रमेश जींच्या खात्यात ५० रुपये लिहा'], ['te', 'రమేష్ గారి ఖాతాలో 50 రూపాయలు రాయి'],
  ['ta', 'ரமேஷ் கணக்கில் 50 ரூபாய் எழுது'], ['gu', 'રમેશભાઈના ખાતામાં 50 રૂપિયા લખો'], ['ur', 'رمیش صاحب کے کھاتے میں 50 روپے لکھو'],
  ['kn', 'ರಮೇಶ್ ಖಾತೆಗೆ 50 ರೂಪಾಯಿ ಬರೆಯಿರಿ'], ['or', 'ରମେଶଙ୍କ ଖାତାରେ 50 ଟଙ୍କା ଲେଖ'], ['ml', 'രമേശിന്റെ കണക്കിൽ 50 രൂപ എഴുതൂ'], ['pa', 'ਰਮੇਸ਼ ਜੀ ਦੇ ਖਾਤੇ ਵਿੱਚ 50 ਰੁਪਏ ਲਿਖੋ'],
];
for (const [l, s] of RAMESH) test(`${l}: "Ramesh" asks which one`, () => assert.deepEqual(ids(talk(makeCtx(l), s)), ['@c1', '@c2']));

test('the choice shows each full address', () => {
  const r = talk(ctxWith(TWINS), 'Ramesh Yadav ke 50 likho');
  assert.deepEqual(r.replies[0].chips!.map((c) => [c.label, c.sub]), [['Ramesh Yadav', 'Flat 204, Sai Residency, Shiv Mandir'], ['Ramesh Yadav', 'Flat 204, Green Park, Station Road']]);
});
test('same full name: the read-back says which one, for every kind of task', () => {
  for (const s of ['Ramesh Yadav ke 50 likho', 'Ramesh Yadav ne 50 diye', 'Ramesh Yadav ka khata clear karo', 'Ramesh Yadav ka kitna baaki hai', 'Ramesh Yadav ko hisaab WhatsApp karo', 'Ramesh Yadav ko doodh bhejna']) {
    const ctx = ctxWith(TWINS);
    ctx.ledger = [{ id: 'l', ts: 0, customerId: 'b', kind: 'credit', delta: 80, source: 'app' }];
    assert.match(talk(ctx, s, '@b').text[1], /Green Park/, s);
  }
});
for (const [answer, id] of [['Green Park', 'b'], ['Green Park wale', 'b'], ['Station Road wale', 'b'], ['Shiv Mandir ke paas wale', 'a'], ['green', 'b'], ['ग्रीन पार्क', 'b'], ['గ్రీన్ పార్క్', 'b']]) {
  test(`same full name, answered "${answer}"`, () => assert.deepEqual(talk(ctxWith(TWINS), 'Ramesh Yadav ke 50 likho', answer, 'haan').saved, [`${id}:50`]));
}
test('the place can be said straight away, and does not become the item', () => {
  for (const [s, id] of [['Green Park wale Ramesh ke 50 likho', 'b'], ['Ramesh Green Park ke 50 likho', 'b'], ['Shiv Mandir ke paas wale Ramesh ke 50 likho', 'a']]) {
    const r = talk(ctxWith(TWINS), s, 'haan');
    assert.deepEqual(r.saved, [`${id}:50`], s + ' / ' + r.text.join(' / '));
    const e = r.effects.find((x) => x.type === 'ledger');
    assert.equal(e?.type === 'ledger' && e.entry.item, undefined, s);
  }
});
test('a place that fits two of them still asks, but only between those two', () => {
  assert.deepEqual(ids(talk(ctxWith(TWINS), 'Sai Residency wale Ramesh ke 50 likho')), ['@a', '@v']);
  assert.deepEqual(ids(talk(ctxWith(TWINS), 'Ramesh ke 50 likho', 'Sai Residency wale')), ['@a', '@v']);
  assert.deepEqual(talk(ctxWith(TWINS), 'Ramesh ke 50 likho', 'Sai Residency wale', 'Verma', 'haan').saved, ['v:50']);
});
test('the same flat number in two buildings asks; the building settles it', () => {
  assert.deepEqual(ids(talk(ctxWith(TWINS), '204 wale ke 50 likho')), ['@a', '@b']);
  assert.deepEqual(talk(ctxWith(TWINS), '204 wale ke 50 likho', 'Green Park', 'haan').saved, ['b:50']);
  assert.deepEqual(talk(ctxWith(TWINS), 'Green Park 204 wale ke 50 likho', 'haan').saved, ['b:50']);
});
test('a flat like "A-604" is found by its number; "flat 12" works; wings are told apart by asking', () => {
  assert.deepEqual(talk(ctxWith(TWINS), '604 wale ke 50 likho', 'haan').saved, ['v:50']);
  const c = [person('x', 'Meena', { flat: '12' }), person('y', 'Kavita', { flat: 'A-301' }), person('z', 'Geeta', { flat: 'B-301' })];
  assert.deepEqual(talk(ctxWith(c), 'flat 12 ke 50 likho', 'haan').saved, ['x:50']);
  assert.deepEqual(ids(talk(ctxWith(c), '301 wale ke 50 likho')), ['@y', '@z']);
});
test('only a place: suggests who lives there, and never picks on its own', () => {
  const one = talk(ctxWith(TWINS), 'Green Park wale ke 50 likho');
  assert.equal(one.state.phase.k, 'guess_customer');
  assert.match(one.text[0], /Ramesh Yadav.*Green Park/);
  assert.deepEqual(ids(talk(ctxWith(TWINS), 'Sai Residency wale ke 50 likho')), ['@a', '@v']);
});
test('a building named after a person is not that person', () => {
  const c = [person('y', 'Ramesh Yadav', { building: 'Verma Tower' }), person('v', 'Ramesh Verma', { flat: '604' }), person('s', 'Sunita Sharma')];
  for (const s of ['Verma Tower wale Ramesh ke 50 likho', 'Ramesh Verma Tower wale ke 50 likho']) assert.deepEqual(talk(ctxWith(c), s, 'haan').saved, ['y:50'], s);
  assert.deepEqual(talk(ctxWith(c), 'Ramesh Verma ke 50 likho', 'haan').saved, ['v:50']);
  const d = [person('r', 'Ramesh Yadav', { landmark: 'Sharma Sweets' }), person('s', 'Sunita Sharma')];
  assert.deepEqual(talk(ctxWith(d), 'Sharma Sweets wale Ramesh ke 50 likho', 'haan').saved, ['r:50']);
  assert.deepEqual(talk(ctxWith(d), 'Sharma ji ke 50 likho', 'haan').saved, ['s:50']);
});
test('a number inside an address is not the amount, and an amount is not an address', () => {
  const c = [person('p', 'Ramesh Yadav', { place: 'Sector 12' }), person('q', 'Ramesh Verma', { place: 'Sector 14' })];
  assert.deepEqual(talk(ctxWith(c), 'Sector 12 wale Ramesh ke 50 likho', 'haan').saved, ['p:50']);
  assert.deepEqual(talk(ctxWith(c), 'Sector 14 wale Ramesh ne 12 rupaye diye', 'haan').saved, ['q:-12']);
  assert.deepEqual(talk(ctxWith(c), 'Ramesh Verma ke 12 rupaye likho', 'haan').saved, ['q:12']);
});
test('items that resemble an address keep being items', () => {
  const c = [person('p', 'Pappu', { landmark: 'Doodh Dairy' }), person('m', 'Meena')];
  const r = talk(ctxWith(c), 'Meena ke khaate mein doodh likho', 'haan');
  assert.deepEqual(r.saved, ['m:33']);
  assert.match(r.text[0], /Doodh/);
});
test('"Sharma ji" is only used as a name while there is one Sharma', () => {
  const ctx = makeCtx();
  assert.match(talk(ctx, 'Sharma ji ke 50 likho').text[0], /^Sharma ji —/);
  ctx.customers = [...ctx.customers, person('n', 'Raj Sharma')];
  const r = talk(ctx, 'Sharma ji ke 50 likho', '@c3');
  assert.equal(r.state.phase.k, 'confirm');
  assert.match(r.text[1], /^Sunita Sharma, 302 —/);
});

test('payments: the reason is read back and saved, spoken or typed', () => {
  const item = (r: ReturnType<typeof talk>) => { const e = r.effects.find((x) => x.type === 'ledger'); return e?.type === 'ledger' ? e.entry.item : 'none'; };
  const r = talk(makeCtx(), 'Pappu ne 100 rupaye doodh ke diye', 'haan');
  assert.match(r.text[0], /₹100 jama — Doodh/);
  assert.equal(item(r), 'Doodh');
  assert.equal(item(talk(makeCtx(), 'Pappu ne 100 rupaye diye', 'haan')), undefined);
  for (const l of ['hi', 'en', 'bn', 'mr', 'te', 'ta', 'gu', 'ur', 'kn', 'or', 'ml', 'pa'] as Lang[]) {
    assert.match(msg(l, 'paid', { who: 'A', amt: '₹5', item: ' — UPI' }), /₹5 .* — UPI/, l);
  }
});

test('search finds everything shown in a row', () => {
  const people = [...seedData().customers, ...TWINS, person('t', 'రమేష్', { building: 'గ్రీన్ పార్క్' })];
  const words = (l: Lang) => ({ flat: msg(l, 'flat'), building: msg(l, 'building'), area: msg(l, 'area'), landmark: msg(l, 'landmark') });
  const find = (q: string, l: Lang = 'hi') => people.filter((c) => matchesSearch(searchText(c, words(l)), q)).map((c) => c.id);
  const withFlat = people.filter((c) => c.flat).map((c) => c.id);
  assert.deepEqual(find('flat'), withFlat);
  assert.deepEqual(find('Flat '), withFlat);
  assert.deepEqual(find('ఫ్లాట్', 'te'), withFlat);
  assert.deepEqual(find('flat', 'te'), withFlat);
  assert.deepEqual(find('flat 604'), ['c2', 'v']);
  assert.deepEqual(find('604 flat'), ['c2', 'v']);
  assert.deepEqual(find('kirana gali'), ['c1']);
  assert.deepEqual(find('sai'), ['a', 'v']);
  assert.deepEqual(find('green'), ['b', 't']);
  assert.deepEqual(find('shiv mandir'), ['a']);
  assert.deepEqual(find('ramesh green'), ['b', 't']);
  assert.deepEqual(find('landmark'), ['a']);
  assert.deepEqual(find('zzz'), []);
  assert.equal(find('').length, people.length);
});
