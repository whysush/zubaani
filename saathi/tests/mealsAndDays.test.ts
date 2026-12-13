// The answers to "Which meals?" and "On which days?", and the same words in a whole sentence, the way Chrome's Hindi and
// English recognisers write them: in Hindi letters, misspelt, or as another word that sounds the same.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chat, sample } from '../scripts/probe';
import { prepare } from '../src/core/prepare';
import { mostSensible } from '../src/core/sense';

const b = sample('tiffin'), FORM = ['naya customer', 'Soma', 'veg', 'nahi'];
const noted = (...q: string[]) => { const d = chat(b, q).state.intake?.d; return `${['breakfast', 'lunch', 'dinner'].filter((m) => d?.meals?.includes(m as never)).join()}|${[...(d?.days ?? [])].sort().join('')}`; };
const ALL = '0123456';

const MEALS: [string, string][] = [
  ['breakfast,lunch,dinner', 'ब्रेकफास्ट लंच डिनर|ब्रेकफास्ट लंच और डिनर|ब्रेकफ़ास्ट, लंच, डिनर|breakfast lunch dinner|Breakfast, lunch and dinner|break fast lunch dinner|breakfast launch dinner|breakfast lunch diner|तीनों|teeno|teeno time|तीनों टाइम|तीनों समय का खाना|all three|all meals|sab|सब|सभी|teen time|3 time|तीन टाइम|subah dopahar raat|सुबह दोपहर शाम|सुबह दोपहर और रात|नाश्ता लंच डिनर|नाश्ता दोपहर का खाना रात का खाना|subah ka nashta dopahar ka khana aur raat ka khana|ब्रेकफास्ट लांच डिनर|brake fast lunch dinner|breakfast lunch dinner teeno chahiye|ब्रेकफास्ट लंच डिनर तीनों चाहिए|brkfast lanch dinar|breakfast lunch tina|teenon|poore din ka'],
  ['lunch', 'लंच|लांच|लन्च|launch|lunch|Lunch.|lanch|लंच चाहिए|sirf lunch|दोपहर|दोपहर का|दोपहर का खाना|dopahar|only lunch|branch|lunj|लंच का|punch'],
  ['dinner', 'डिनर|दिनर|diner|dinner|Dinner.|thinner|रात|रात का|रात का खाना|raat|raat ko|रात को|शाम|shaam ka|sham|winner|डिनर चाहिए|deen er|dinar|inner'],
  ['breakfast', 'ब्रेकफास्ट|ब्रेकफ़ास्ट|break fast|breakfast|नाश्ता|नास्ता|nashta|subah|सुबह का|सुबह का नाश्ता|brake fast|breakfirst|brekfast'],
  ['lunch,dinner', 'लंच और डिनर|lunch aur dinner|दोनों|dono|dono time|दोनों टाइम|दो टाइम|do time|lunch or dinner|launch and dinner|lunch diner|दोपहर और रात|दिन और रात|din aur raat|lunch dinner|लंच डिनर दोनों|subah shaam nahi lunch aur dinner'],
];
test('which meals: every spelling a recogniser writes', () => { for (const [want, list] of MEALS) for (const x of list.split('|')) assert.equal(noted(...FORM, x), `${want}|`, x); });

const EVERY = 'har din|हर दिन|हर दीन|हरदीन|हरदिन|hardin|Hardin|har deen|her din|hard in|Harding|har dean|हर दिन चाहिए|हर दिन खाना चाहिए|हर दिन चाहिए खाना|हर रोज|हर रोज़|रोज|रोज़|रोजाना|रोज़ाना|roj|rose|roz roz|daily|डेली|everyday|every day|एवरीडे|एवरी डे|सातों दिन|सात दिन|saaton din|पूरा हफ्ता|पूरे हफ्ते|पूरे सप्ताह|all days|all seven days|सब दिन|सभी दिन|saare din|monday to sunday|सोमवार से रविवार|मंडे टू संडे|har din ka|haan har din|har din bhejna hai|har din dena hai|roz dena hai|हर एक दिन|प्रतिदिन|pratidin|hare din|har tin|हार दिन|हर दिन का|sab din|puri week|whole week|रोज का|no off|koi chhutti nahi|all|sab|सब|Ardeen|हर दिन हर दिन';
test('which days: every spelling of "har din"', () => { for (const x of EVERY.split('|')) assert.equal(noted(...FORM, 'lunch', x), `lunch|${ALL}`, x); });
test('which days: named days, ranges and all but one', () => { for (const [x, w] of [['monday to friday', '1,2,3,4,5'], ['सोमवार से शुक्रवार', '1,2,3,4,5'], ['मंडे टू फ्राइडे', '1,2,3,4,5'], ['संडे छोड़कर', '1,2,3,4,5,6'], ['sunday chhod ke har din', '1,2,3,4,5,6'], ['रविवार को छोड़कर हर दिन', '1,2,3,4,5,6'], ['har din sunday nahi', '1,2,3,4,5,6'], ['monday wednesday friday', '1,3,5'], ['sirf monday', '1'], ['somvaar se shanivaar', '1,2,3,4,5,6']]) assert.equal(noted(...FORM, 'lunch', x), `lunch|${w.replace(/,/g, '')}`, x); });

const short = (x: string) => x.replace('breakfast', 'b').replace('lunch', 'l').replace('dinner', 'd').replace(/,/g, '');
test('refused meals, meals with days, and answers that are neither', () => { for (const [x, w] of [['breakfast nahi, lunch aur dinner','ld|'],
  ['ब्रेकफास्ट नहीं लंच और डिनर','ld|'],
  ['lunch aur dinner, breakfast nahi','ld|'],
  ['sirf dinner, lunch nahi','d|'],
  ['dinner nahi sirf lunch','l|'],
  ['breakfast nahi chahiye','ld|'],
  ['teeno chahiye breakfast lunch dinner','bld|'],
  ['har din lunch aur dinner','ld|0123456'],
  ['हर दिन लंच डिनर','ld|0123456'],
  ['लंच हर दिन','l|0123456'],
  ['har din teeno time','bld|0123456'],
  ['हर दिन तीनों टाइम खाना चाहिए','bld|0123456'],
  ['lunch roz','l|0123456'],
  ['monday to friday lunch','l|12345'],
  ['har din chahiye khana','|0123456'],
  ['nahi, lunch','l|'],
  ['breakfast chhod ke sab','ld|'],
  ['all meals except breakfast','ld|'],
  ['raat ka khana har din','d|0123456'],
  ['subah ka nashta aur raat ka khana','bd|'],
  ['kal se lunch','l|'],
  ['hello','|'],
  ['pata nahi','|'],
  ['garam khana','|']]) assert.equal(short(noted(...FORM, x)), w, x); });
test('days after the meals', () => { for (const [x, w] of [['sunday nahi','l|123456'],
  ['sunday chhutti','l|0'],
  ['teen din','l|'],
  ['monday','l|1'],
  ['kal se har din','l|0123456'],
  ['dinner bhi har din','d|0123456'],
  ['weekend','l|06'],
  ['hello','l|'],
  ['monday se saturday','l|123456']]) assert.equal(short(noted(...FORM, 'lunch', x)), w, x); });
test('a whole sentence about somebody new', () => { for (const [x, w] of [['soma ko har din breakfast lunch dinner chahiye','bld|0123456'],
  ['सोमा को हर दिन ब्रेकफास्ट लंच डिनर चाहिए','bld|0123456'],
  ['सोमा ब्रेकफास्ट लंच डिनर हर दिन','bld|0123456'],
  ['कल से सोमा को हर दिन खाना देना है','|0123456'],
  ['soma ko hardin khana chahiye','|0123456'],
  ['soma ko her din lunch chahiye','l|0123456'],
  ['soma ko harding lunch dena hai','l|0123456'],
  ['सोमा को डेली लंच चाहिए','l|0123456'],
  ['सोमा को हर रोज लंच और डिनर','ld|0123456'],
  ['soma ko break fast launch dinner chahiye','bld|'],
  ['soma ko har roj lunch chahiye','l|0123456'],
  ['सोमा को एवरी डे लंच चाहिए','l|0123456'],
  ['soma ko teeno time khana chahiye har din','bld|0123456'],
  ['सोमा को तीनों टाइम खाना चाहिए','bld|'],
  ['soma ko subah dopahar raat khana chahiye','bld|'],
  ['सोमा को सुबह दोपहर शाम खाना चाहिए','bld|'],
  ['सोमा को सोमवार से शुक्रवार लंच चाहिए','l|12345']]) assert.equal(short(noted(x)), w, x); });

test('meals as Gemini wrote them from short, noisy clips', () => {
  for (const [x, w] of [['make fast lunch dinner', 'bld|'], ['baaki past lunch dinner', 'bld|'], ['Break-fast nahi. Lunch aur dinner.', 'ld|'], ['Dena', 'd|'], ['Do log.', 'ld|'], ['teeno tai', 'bld|']]) assert.equal(short(noted(...FORM, x)), w, x);
});
test('new names in Hindi letters stay names', () => {
  for (const [hi, en] of [['सोमा', 'Soma'], ['सीमा', 'Seema'], ['टीना', 'Tina'], ['लता', 'Lata'], ['उषा', 'Usha'], ['मदन', 'Madan'], ['सुमित', 'Sumit'], ['माला', 'Mala']]) assert.match(prepare(`${hi} को हर दिन लंच चाहिए`, b.customers), new RegExp(`^${en} ko har din lunch`), hi);
});
test('the corrections stay out of other sentences', () => {
  assert.equal(prepare('hardeen ko lunch do', [{ name: 'Hardeen Singh' }]), 'hardeen ko lunch do');
  for (const q of ['winner kaun hai', 'punch lao', 'rose lana hai', 'app launch karo']) assert.equal(prepare(q, b.customers), q);
});
test('of several transcripts, the one that answers the open question is taken', () => {
  const ctx = { ...b, locked: false, lockedBalance: false, preferred: 'hi' as const, now: new Date(2026, 11, 10, 11) }, at = chat(b, [...FORM, 'lunch']).state;
  assert.equal(mostSensible([{ text: 'hello there', sure: 0 }, { text: 'har din', sure: -0.2 }], ctx, at)[0].text, 'har din');
});
