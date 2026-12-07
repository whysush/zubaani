// What the shop teaches: nicknames by voice, and how a nickname shows in a read-back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx, talk } from './helpers';

const TEACH: [string, string, string][] = [
  ['Pappu ko Golu bhi kehte hain', 'c5', 'Golu'],
  ['Golu matlab Pappu', 'c5', 'Golu'],
  ['Pappu ka doosra naam Golu hai', 'c5', 'Golu'],
  ["Pappu's nickname is Golu", 'c5', 'Golu'],
  ['पप्पू को गोलू भी कहते हैं', 'c5', 'गोलू'],
  ['Golu matlab Ramesh Verma', 'c2', 'Golu'],
  ['Anil Mehta ko Doodhwale Uncle bulate hain', 'c4', 'Doodhwale Uncle'],
];
for (const [said, who, alias] of TEACH) {
  test(`teach: ${said}`, () => {
    const c = makeCtx();
    const asked = talk(c, said);
    assert.match(asked.replies[0].en, new RegExp(`Remember "${alias}" as another name`));
    assert.equal(asked.effects.length, 0, 'saved before the yes');
    talk(c, said, 'haan');
    assert.ok(c.customers.find((x) => x.id === who)!.aliases.includes(alias), JSON.stringify(c.customers.find((x) => x.id === who)));
  });
}
test('a taught nickname finds the customer, and the read-back says which nickname', () => {
  const c = makeCtx();
  talk(c, 'Pappu ko Golu bhi kehte hain', 'haan');
  const t = talk(c, 'Golu ke 50 likho', 'haan');
  assert.match(t.replies[0].en, /^Pappu, “Golu” — ₹50 credit/);
  assert.deepEqual(t.saved, ['c5:50']);
  assert.doesNotMatch(talk(c, 'Pappu ke 50 likho').replies[0].en, /Golu/); // only when the nickname was said
});
test('one nickname never names two people, and "Ramesh" asks which', () => {
  const c = makeCtx();
  const t = talk(c, 'Sharma ji ko Verma ji bhi kehte hain', 'haan');
  assert.match(t.replies[0].en, /already Ramesh Verma's name/);
  assert.equal(t.effects.length, 0);
  assert.match(talk(c, 'Ramesh ko Ramu bulate hain').replies[0].en, /Which Ramesh/);
  assert.deepEqual(talk(c, 'Ramesh ko Ramu bulate hain', 'Ramesh Yadav', 'haan').effects.map((e) => e.type), ['alias']);
  assert.match(talk(c, 'Pappu ko Pappu bhi kehte hain').replies[0].en, /already called "Pappu"/);
});
test('not nicknames', () => {
  for (const s of ['Call Raju tomorrow', 'iska matlab kya hai', 'Pappu ko 50 de do', 'Pappu ko kal call karna']) {
    assert.ok(talk(makeCtx(), s, 'haan').effects.every((e) => e.type !== 'alias'), s);
  }
  assert.match(talk(makeCtx(), 'Golu matlab Mohan').replies[0].en, /didn't get/); // nobody called Mohan
});
test('a locked phone cannot teach nicknames', () => {
  const c = makeCtx('hi', true);
  const t = talk(c, 'Pappu ko Golu bhi kehte hain', 'haan');
  assert.match(t.replies[0].en, /unlock/);
  assert.equal(t.effects.length, 0);
});
