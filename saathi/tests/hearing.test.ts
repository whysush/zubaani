// What the offline models write for a sentence, and what the app must read in it. Every line here was really
// written by the Hindi or the English model for a recording.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { englishDigits, englishOf, readOut } from '../src/core/indianEnglish';
import { prepare } from '../src/core/prepare';
import { mostSensible, tidied } from '../src/core/sense';
import { chat, NOW, sample } from '../scripts/probe';

const people = ['Kamala Shah', 'Naveen Reddy', 'Harpreet Kaur', 'Pankaj Yadav', 'Tulsi Chauhan', 'Divya Kulkarni'].map((name) => ({ name }));

test('Indian English written in Hindi letters becomes English', () => {
  const t = (s: string) => prepare(s, people).toLowerCase();
  assert.match(t('पंकस हस गिवन फाइव हंडरेड त्ेंटी'), /pankaj .*520/);
  assert.match(t('प्लीज़ ऐट टू हन्ड्रेड टू द अकाउंड ऑफ़ दिव्या कुलकर्णी'), /add 200 to the account of divya kulkarni/);
  assert.match(t('हाउ मच मनी डस कमला हैव टू गिव'), /how much money does kamala have to give/);
});

test('a Hindi sentence is never turned into English', () => {
  for (const s of ['रमेश का हिसाब', 'कमला ने दस हजार गूगल पे किए', 'कस्टमर लिस्ट दिखाओ', 'बीस लीटर दूध मंगाया', 'तुलसी को ढाई सौ का उधार दे दिया']) assert.equal(englishOf(s, people), undefined, s);
});

test('amounts said in English become digits, numbers read out stay whole', () => {
  assert.equal(englishDigits('got one thousand two hundred and fifty rupees'), 'got 1250 rupees');
  assert.equal(englishDigits('one shirt'), 'one shirt');
  assert.equal(readOut('Kamala ka number nau aath saat chhah paanch chaar teen do ek shunya hai'), 'Kamala ka number 9876543210 hai');
});

test('Hindi words heard a little wrong', () => {
  assert.match(prepare('हर प्रीत को पाच सो का उद्धार दे दिया', people), /^Harpreet ko paanch sau ka udhaar de/);
  assert.match(prepare('नवीन रेदी कल चार बजे', people), /^Naveen Reddy kal/); // a surname, not "ready"
  assert.match(prepare('किस किस के पैसे बाकी हैं', people), /^kis kis/);
});

test('of two transcripts, the one that makes sense in this shop wins', () => {
  const shop = sample('salon'), who = shop.customers[0].name.split(' ')[0];
  const ctx = { ...shop, locked: false, lockedBalance: false, preferred: 'hi' as const, now: NOW };
  const [best] = mostSensible([{ text: 'kopoobilti neks', sure: -0.15 }, { text: `${who} has paid five hundred`, sure: -0.3 }].map((g) => tidied(g, ctx)), ctx);
  assert.match(best.text, /paid 500/);
});

test('a reminder word that sounds like a number stays a word, and "will give" is not "gave"', () => {
  const s = sample('kirana');
  for (const [l, t] of [['mr', 'उद्या सकाळी दूध आणायची आठवण करा'], ['ta', 'பப்பு நாளை 500 ரூபாய் கொடுப்பார்']] as const) {
    const { out } = chat(s, [t], l);
    assert.ok(!out[0].effects.length && !/₹58|paid/.test(out[0].en), out[0].en);
  }
});

test('ways of saying "paid" are never credit, and half-hundreds are never dropped', () => {
  const s = sample('salon'), who = s.customers[0].name.split(' ')[0];
  const says = (t: string) => chat(s, [t]).out[0].en;
  for (const t of [`${who} settled 2000`, `${who} handed me 2000`, `${who} came and paid 2000`, `${who} ka 2000 aa chuka hai`, `mujhe ${who} se 2000 mil gaye`]) assert.match(says(t), /₹2,000 paid/, t);
  assert.match(says(`${who} sadhe paanch sau rupaye jama kar gaye`), /₹550 paid/);
  for (const t of [`I gave ${who} 900 on credit`, `${who} bought things for 900 on credit`, `${who} ka khata 900 se badha do`]) assert.match(says(t), /₹900 credit/, t);
});
