// What Chrome's recogniser really wrote for spoken sentences (13 December 2026), and the card it must give.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chat, NOW, sample } from '../scripts/probe';
import { toSentences } from '../src/core/understand';

const en = (q: string) => chat(sample('tiffin'), [q]).out[0];
const card = (pairs: [string, RegExp][]) => { for (const [q, want] of pairs) assert.match(en(q).en, want, q); };

test('amounts: times, years and half hundreds are money', () => card([
  ['विक्रम से साढे 300 मिले', /Vikram.*₹350 paid/], ['नेहा ने साडे 300 ना कर दिए', /Neha.*₹350 by cash/], ['रोहित ने 3:30 सौ पर कर दिया', /Rohit.*₹350 paid/], ['विक्रम के खाते में 3:30 सौ लिखो', /Vikram.*₹350 credit/], ['1 मिनट प्रिया नायर ने 15 साल फोन पर किए प्लीज', /Priya.*₹1,500/],
  ['1 मिनट विक्रम राम ने 12:50 पेटीएम कर दिया ठीक है', /Vikram.*₹1,250/], ['अरे विक्रम राव ने 300 पचास फोन पर किया', /Vikram.*₹350/], ['अच्छा सुनो नेहा ने यूपीआई से पांच सऊदी लिया', /Neha.*₹500/], ['Neha ji ne 1005 sau pay kiya', /Neha.*₹1,500/], ['Priya ne two fifty diye', /Priya.*₹250/],
]));
test('payment apps and cash', () => card([
  ['भैया अमित ने 350 फोन पर किया', /Amit.*₹350.*UPI/], ['नेहा ने 500 गूगल पर किया', /Neha.*₹500.*UPI/], ['विक्रम ने 500 ना कर दिए', /Vikram.*₹500 by cash/], ['प्रिया ने 1250 ऑनलाइन भेजें', /Priya.*₹1,250.*UPI/],
]));
test('names: Rao ji is not Ram ji, "Priya ka" is not Priyanka, and "baarah" is not Farah', () => card([
  ['राम जी ने 15 साल पेटीएम कर दिया यार', /Vikram.*₹1,500/], ['प्रियंका टिफिन सैटरडे को कैंसिल करो', /Pause Priya Nair.*Sat, 12 Dec/], ['विक्रम राम को कल टिफिन नहीं चाहिए', /Pause Vikram Rao/], ['सुरेश ने बारह सौ पचास दिए', /No customer called 'Suresh'/],
]));
test('words around the sentence change nothing', () => card([
  ['likh lo Rohit bhai se 110 aaye yaar', /Rohit.*₹110 paid/], ['ek minute neha didi ne 1000 phonepe kiye', /Neha.*₹1,000 paid/], ['likh lo Neha ke 500', /Neha.*₹500 credit/], ['Rohit ko kal aur saturday tiffin nahi chahiye', /Fri, 11 Dec – Sat, 12 Dec/], ['Neha ko aaj kal dono din khana nahi chahiye', /Thu, 10 Dec – Fri, 11 Dec/],
]));
test('a question, a promise or an "if" saves nothing, whoever sorted it', () => {
  for (const q of ['Rao ji ne 500 diye kya', 'kya Rao ji ne Rs 500 diye', 'agar Kulkarni ji 720 rupees de to bata dena', 'Amit ne 350 kab diye', 'Rohit ne 350 dene ka bola hai', 'Amit se 1250 lena baaki hai']) assert.notEqual(en(q).tone, 'confirm', q);
  assert.deepEqual(toSentences({ transcript: 'Rao ji ne 500 diye kya?', actions: [{ type: 'payment', names: ['Vikram Rao'], amount: 500 }] }, NOW), ['Rao ji ne 500 diye kya?']);
  assert.deepEqual(toSentences({ transcript: 'Vikram ko dopahar ka khana mila kya?', actions: [{ type: 'delivered', names: ['Vikram Rao'], meals: ['lunch'] }] }, NOW), ['Vikram ko dopahar ka khana mila kya?']);
});
