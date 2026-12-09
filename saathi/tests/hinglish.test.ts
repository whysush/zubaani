// Round 3, feature 1: Hinglish by default, and Hindi numbers and quantities.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx, talk } from './helpers';
import { findNumbers } from '../src/core/numbers';
import { tokenize } from '../src/core/text';
import { romanHindi, toHinglish } from '../src/core/hinglish';
import { parseShop } from '../src/store';
import { seedData } from '../src/core/seed';

const n = (s: string) => findNumbers(tokenize(s)).map((x) => x.value);
test('the number table of the brief, and spelling variants', () => {
  const table: [string, number][] = [['do sau rupaye', 200], ['sawa sau', 125], ['dedh sau', 150], ['der sau', 150], ['derh sau', 150], ['dhai sau', 250], ['dhaai sau', 250],
    ['saade teen sau', 350], ['sade teen sau', 350], ['paune do sau', 175], ['ek hazaar paanch sau', 1500], ['५०० रुपये', 500], ['डेढ़ सौ', 150]];
  for (const [s, v] of table) assert.deepEqual(n(s), [v], s);
  assert.deepEqual(n('der ho gayi'), [], '"der" alone is "late", not a number');
});
test('quantities: kilo, dedh kilo, dhai kilo, aadha kilo, pav kilo', () => {
  const qty = (s: string) => { const t = talk(makeCtx(), s); const d = 'd' in t.state.phase ? t.state.phase.d : undefined; return [d?.p.qty, d?.p.unit]; };
  assert.deepEqual(qty('Pappu ke paanch kilo chawal likho'), [5, 'kilo']);
  assert.deepEqual(qty('Pappu ke dedh kilo cheeni likho'), [1.5, 'kilo']);
  assert.deepEqual(qty('Pappu ke dhai kilo atta likho'), [2.5, 'kilo']);
  assert.deepEqual(qty('Pappu ke aadha kilo cheeni likho'), [0.5, 'kilo']);
  assert.deepEqual(qty('Pappu ke pav kilo cheeni likho'), [0.25, 'kilo']);
});
test('full Hinglish sentences', () => {
  assert.deepEqual(talk(makeCtx(), 'Sharma ji ne paanch sau de diye', 'haan').saved, ['c3:-500']);
  assert.deepEqual(talk(makeCtx(), 'Pappu ke khate mein dedh sau rupaye add karo', 'haan').saved, ['c5:150']);
  const m = talk(makeCtx(), 'Aaj ka Maggi ka stock kam hai', 'haan');
  assert.deepEqual(m.effects.map((e) => e.type), ['order'], 'a low stock is for the order list');
});

const names = () => { const c = makeCtx(); return [...c.customers, ...c.products.map((p) => ({ name: p.name, aliases: p.aliases }))]; };
test('Hindi transcripts are shown in Roman Hinglish, English words as English, names as the shop spells them', () => {
  assert.equal(toHinglish('रमेश वर्मा के खाते में दो सौ रुपये जोड़ दो', names()), 'Ramesh Verma ke khaate mein do sau rupaye jod do');
  assert.equal(toHinglish('पप्पू के अकाउंट में फिफ्टी रुपये ऐड कर दो', names()), 'Pappu ke account mein fifty rupaye add kar do');
  assert.equal(toHinglish('शर्मा जी ने पाँच सौ दे दिए', names()), 'Sharma ji ne paanch sau de diye');
  assert.equal(toHinglish('पानी का कैन किसको देना है', names()), 'paani ka can kisko dena hai');
  assert.equal(toHinglish('Ramesh Verma ke 50 likho', names()), 'Ramesh Verma ke 50 likho', 'Roman text is left alone');
  // understanding still reads the original: the same entry either way
  assert.deepEqual(talk(makeCtx(), 'रमेश वर्मा के खाते में दो सौ रुपये जोड़ दो', 'haan').saved, talk(makeCtx(), toHinglish('रमेश वर्मा के खाते में दो सौ रुपये जोड़ दो', names()), 'haan').saved);
});
test('Hinglish is the default; an explicit choice of Devanagari is kept', () => {
  const old = seedData(); delete (old.settings as { script?: string }).script;
  const s = parseShop(JSON.stringify(old))!.settings;
  assert.equal(romanHindi(s), true, 'existing data without a choice: Hinglish');
  assert.equal(romanHindi(parseShop(JSON.stringify({ ...old, settings: { ...old.settings, script: 'devanagari' } }))!.settings), false);
  assert.equal(romanHindi({ lang: 'en' }), false);
});
test('short replies in context: ruko, mat karo, rehne do cancel; aur 100 adds to the card', () => {
  for (const no of ['ruko', 'mat karo', 'rehne do', 'cancel', 'chhodo']) {
    const t = talk(makeCtx(), 'Pappu ke 50 likho', no);
    assert.deepEqual(t.saved, [], no); assert.match(t.replies[1].en, /nothing saved/, no);
  }
  for (const yes of ['haan', 'ha ji', 'theek hai', 'haan ji']) assert.deepEqual(talk(makeCtx(), 'Pappu ke 50 likho', yes).saved, ['c5:50'], yes);
  const more = talk(makeCtx(), 'Pappu ke 50 likho', 'aur 100', 'haan');
  assert.match(more.replies[1].en, /₹150/); assert.deepEqual(more.saved, ['c5:150']);
});
