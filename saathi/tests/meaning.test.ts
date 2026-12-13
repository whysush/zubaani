// What a whole Hindi sentence means, not only its words: wishes, corrections, part payments, talk that is no entry.
import test from 'node:test';
import assert from 'node:assert/strict';
import { run, Want } from '../scripts/voice-corpus';
import { shopOf } from '../scripts/voicebench/gen';
import { toDeva } from '../scripts/voicebench/words';
import { TradeId } from '../src/core/trades';

const check = (title: string, rows: [string, (who: string) => Want][], trade: TradeId = 'tailor') => test(title, () => {
  const s = shopOf(trade, 700, 'hi'), c = s.customers[0], n = toDeva(c.name.split(' ')[0]);
  for (const [say, want] of rows) {
    const r = run({ trade, cat: 'meaning', say: [say.replace('{n}', n)], want: want(c.name) }, s, 'hi');
    assert.ok(r.ok, r.log.join('\n'));
  }
});
const credit = (amt: number) => (who: string): Want => ({ k: 'credit', who, amt }), pay = (amt: number) => (who: string): Want => ({ k: 'pay', who, amt });
const none = (): Want => ({ k: 'none' }), task = (): Want => ({ k: 'task' }), info = (): Want => ({ k: 'info' }), bought = (): Want => ({ k: 'bought' }), ask = (): Want => ({ k: 'ask' });

check('a wish, a thing called off and plain talk save nothing', [
  ['अगर {n} पाँच सौ दे देता तो अच्छा होता', none], ['{n} के दो सौ लिखो अरे छोड़ो रहने दो', none],
  ['आज मौसम बहुत अच्छा है', none], ['चलो बाद में बात करते हैं', none], ['{n} की बुकिंग मत करना', none],
]);
check('corrected in the same breath: the last amount counts', [['{n} ने तीन सौ दिए नहीं नहीं साढ़े तीन सौ दिए', pay(350)]]);
check('money that came back is a payment, whatever else is said of credit', [
  ['{n} से पचास रुपये वापस मिले उधारी के', pay(50)], ['{n} बोल रहा था नहीं दूँगा पर सात सौ दे गया', pay(700)],
]);
check('goods taken, part of it paid: the rest is owed', [['{n} ने आठ सौ का सामान लिया तीन सौ दे गया बाकी लिख लो', credit(500)]]);
check('what is counted is not money', [['{n} पाँच अंडे और दो ब्रेड ले गई एक सौ दस हुए उधार', credit(110)]]);
check('only promised, or still to be collected: a to-do', [['{n} ने बोला ढाई सौ परसों पक्का दूँगा', task], ['{n} से आठ सौ की वसूली करनी है बुधवार को', task]]);
check('"साथ" is together, not sixty', [['{n} ने तीन महीने की फीस एक साथ दी डेढ़ हज़ार', pay(1500)]]);
check('bought for the shop', [['अठारह सौ का चावल आया गोदाम के लिए पेमेंट कर दिया', bought]]);
check('the day asked in other words', [['कल का शेड्यूल क्या है', info], ['अभी अगला कस्टमर किस टाइम पर है', info]]);
check('the same question in a shop without bookings', [['कल का शेड्यूल क्या है', info]], 'repair');
check('not said who gave and who owes: it asks', [['वो {n} वाले डेढ़ सौ डाल दो', ask], ['{n} का नोट कर लो', ask]]);
check('credit paid off, cleared or put right', [
  ['{n} दो सौ अस्सी का उधार निपटा गया', pay(280)], ['{n} का बिल तेरह सौ था हज़ार दिए उसने तीन सौ मैंने माफ कर दिए', pay(1000)],
]);
check('work on a count of things is not money', [['{n} के दो सौ कार्ड छापने हैं बुधवार तक', task]]);
check('she did not come is still a missed appointment', [['{n} नहीं आई', (who) => ({ k: 'noshow', who })]], 'salon');
