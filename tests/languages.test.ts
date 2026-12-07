// The same shop situations in every language, checked down to the money that is saved.
// Seed data: c3 = Sunita Sharma (owes 560), c5 = Pappu (owes 0), c4 = Anil Mehta, flat 607.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCtx, talk } from './helpers';
import { findNumbers } from '../src/core/numbers';
import { asciiDigits } from '../src/core/text';
import { canonTokens, compilePack, detectLang, nkey } from '../src/core/lang/front';
import { Lang, LANGS } from '../src/core/lang/langs';
import { examples, msg, ORDER, ROWS } from '../src/core/lang/messages';
import { PackLang, PACKS } from '../src/core/lang/packs';
import { spell } from '../src/core/lang/rbnf';
import { matchCustomer } from '../src/core/match';
import { seedData } from '../src/core/seed';

interface Case { credit: string; words150: string; paid: string; balance: string; settle: string; order: string; remind: string; deliver: string; yes: string[]; no: string[]; fix70: string; undo: string; names: [string, string][]; flat: string }
const C: Record<PackLang, Case> = {
  bn: { credit: 'শর্মার খাতায় ৫০ টাকা লেখো', words150: 'শর্মার খাতায় একশো পঞ্চাশ টাকা লেখো', paid: 'শর্মা ৫০ টাকা দিয়েছে', balance: 'শর্মার কত বাকি', settle: 'শর্মার খাতা ক্লিয়ার করো', order: 'অর্ডার লিস্টে ১০ প্যাকেট বিস্কুট যোগ করো', remind: 'কাল সকালে সাপ্লায়ারকে ফোন মনে করিয়ে দিও', deliver: 'শর্মাকে সন্ধ্যা ৬টায় দুধ পাঠাও', yes: ['হ্যাঁ', 'ঠিক আছে'], no: ['না', 'ঠিক নয়', 'ভুল', 'ঠিক নেই'], fix70: 'না, ৭০', undo: 'শেষ এন্ট্রি বাতিল করো', names: [['রমেশ বর্মা', 'c2'], ['পাপ্পু', 'c5'], ['অনিল', 'c4'], ['যাদব', 'c1']], flat: '৬০৭ নম্বরের খাতায় ৫০ টাকা লেখো' },
  mr: { credit: 'शर्माच्या खात्यात ५० रुपये लिहा', words150: 'शर्माच्या खात्यात दीडशे रुपये लिहा', paid: 'शर्माने ५० रुपये दिले', balance: 'शर्माची किती बाकी आहे', settle: 'शर्माचे खाते क्लिअर करा', order: 'ऑर्डर लिस्टमध्ये १० पॅकेट बिस्किट टाका', remind: 'उद्या सकाळी सप्लायरला फोन आठवण करा', deliver: 'शर्माला संध्याकाळी ६ वाजता दूध पाठवा', yes: ['हो', 'बरोबर आहे', 'होय'], no: ['नाही', 'बरोबर नाही', 'चूक', 'ठीक नाही'], fix70: 'नाही, ७०', undo: 'शेवटची नोंद रद्द करा', names: [['रमेश वर्मा', 'c2'], ['पप्पू', 'c5'], ['अनिल', 'c4']], flat: '६०७ नंबरच्या खात्यात ५० रुपये लिहा' },
  te: { credit: 'శర్మ ఖాతాలో 50 రూపాయలు రాయి', words150: 'శర్మ ఖాతాలో నూట యాభై రూపాయలు రాయి', paid: 'శర్మ గారు 50 రూపాయలు ఇచ్చారు', balance: 'శర్మ గారి బాకీ ఎంత', settle: 'శర్మ ఖాతా క్లియర్ చేయి', order: 'ఆర్డర్ లిస్ట్‌లో 10 ప్యాకెట్లు బిస్కెట్ రాయి', remind: 'రేపు ఉదయం సప్లయర్ ఫోన్ గుర్తు చెయ్యి', deliver: 'శర్మకి సాయంత్రం 6 గంటలకు పాలు పంపు', yes: ['అవును', 'సరే', 'హా'], no: ['కాదు', 'సరి కాదు', 'తప్పు', 'వద్దు'], fix70: 'కాదు, 70', undo: 'చివరి ఎంట్రీ రద్దు చేయి', names: [['రమేష్ వర్మ', 'c2'], ['పప్పు', 'c5'], ['అనిల్', 'c4'], ['రమేష్ యాదవ్', 'c1']], flat: '607 నంబర్ ఖాతాలో 50 రూపాయలు రాయి' },
  ta: { credit: 'ஷர்மா கணக்கில் 50 ரூபாய் எழுது', words150: 'ஷர்மா கணக்கில் நூற்று ஐம்பது ரூபாய் எழுது', paid: 'ஷர்மா 50 ரூபாய் கொடுத்தார்', balance: 'ஷர்மா பாக்கி எவ்வளவு', settle: 'ஷர்மா கணக்கு கிளியர் பண்ணு', order: 'ஆர்டர் லிஸ்டில் 10 பாக்கெட் பிஸ்கட் சேர்', remind: 'நாளை காலை சப்ளையர் போன் நினைவூட்டு', deliver: 'ஷர்மாவுக்கு மாலை 6 மணிக்கு பால் அனுப்பு', yes: ['ஆமா', 'சரி', 'ஆம்'], no: ['இல்லை', 'சரியில்லை', 'தப்பு', 'சரி இல்லை'], fix70: 'இல்லை, 70', undo: 'கடைசி பதிவு ரத்து', names: [['ரமேஷ் வர்மா', 'c2'], ['பப்பு', 'c5'], ['அனில்', 'c4']], flat: '607 நம்பர் கணக்கில் 50 ரூபாய் எழுது' },
  gu: { credit: 'શર્માના ખાતામાં ૫૦ રૂપિયા લખો', words150: 'શર્માના ખાતામાં દોઢસો રૂપિયા લખો', paid: 'શર્માએ ૫૦ રૂપિયા આપ્યા', balance: 'શર્માના કેટલા બાકી છે', settle: 'શર્માનું ખાતું ક્લિયર કરો', order: 'ઓર્ડર લિસ્ટમાં 10 પેકેટ બિસ્કિટ ઉમેરો', remind: 'કાલે સવારે સપ્લાયર ફોન યાદ કરાવજો', deliver: 'શર્માને સાંજે 6 વાગ્યે દૂધ મોકલો', yes: ['હા', 'બરાબર છે'], no: ['ના', 'બરાબર નથી', 'ખોટું'], fix70: 'ના, ૭૦', undo: 'છેલ્લી એન્ટ્રી રદ કરો', names: [['રમેશ વર્મા', 'c2'], ['પપ્પુ', 'c5'], ['અનિલ', 'c4']], flat: '607 નંબર ખાતામાં 50 રૂપિયા લખો' },
  ur: { credit: 'پپو کے کھاتے میں ۵۰ روپے لکھو', words150: 'شرما کے کھاتے میں ڈیڑھ سو روپے لکھو', paid: 'شرما نے ۵۰ روپے دیے', balance: 'شرما کا کتنا باقی ہے', settle: 'شرما کا کھاتہ کلیئر کرو', order: 'آرڈر لسٹ میں 10 پیکٹ بسکٹ لکھو', remind: 'کل صبح سپلائر کو فون یاد دلانا', deliver: 'شرما کو شام 6 بجے دودھ بھیجو', yes: ['ہاں', 'ٹھیک ہے', 'جی ہاں'], no: ['نہیں', 'ٹھیک نہیں', 'غلط', 'ٹھیک نہیں ہے'], fix70: 'نہیں، ۷۰', undo: 'پچھلی انٹری منسوخ کرو', names: [['رمیش ورما', 'c2'], ['سنیتا', 'c3']], flat: '607 نمبر کے کھاتے میں 50 روپے لکھو' },
  kn: { credit: 'ಶರ್ಮಾ ಖಾತೆಗೆ 50 ರೂಪಾಯಿ ಬರೆಯಿರಿ', words150: 'ಶರ್ಮಾ ಖಾತೆಗೆ ನೂರ ಐವತ್ತು ರೂಪಾಯಿ ಬರೆಯಿರಿ', paid: 'ಶರ್ಮಾ 50 ರೂಪಾಯಿ ಕೊಟ್ಟರು', balance: 'ಶರ್ಮಾ ಬಾಕಿ ಎಷ್ಟು', settle: 'ಶರ್ಮಾ ಖಾತೆ ಕ್ಲಿಯರ್ ಮಾಡಿ', order: 'ಆರ್ಡರ್ ಲಿಸ್ಟ್‌ಗೆ 10 ಪ್ಯಾಕೆಟ್ ಬಿಸ್ಕೆಟ್ ಸೇರಿಸಿ', remind: 'ನಾಳೆ ಬೆಳಿಗ್ಗೆ ಸಪ್ಲೈಯರ್ ಫೋನ್ ನೆನಪಿಸಿ', deliver: 'ಶರ್ಮಾಗೆ ಸಂಜೆ 6 ಗಂಟೆಗೆ ಹಾಲು ಕಳುಹಿಸಿ', yes: ['ಹೌದು', 'ಸರಿ'], no: ['ಇಲ್ಲ', 'ಸರಿ ಇಲ್ಲ', 'ತಪ್ಪು', 'ಸರಿಯಿಲ್ಲ'], fix70: 'ಇಲ್ಲ, 70', undo: 'ಕೊನೆಯ ಎಂಟ್ರಿ ರದ್ದು ಮಾಡಿ', names: [['ರಮೇಶ್ ವರ್ಮಾ', 'c2'], ['ಪಪ್ಪು', 'c5'], ['ಅನಿಲ್', 'c4']], flat: '607 ನಂಬರ್ ಖಾತೆಗೆ 50 ರೂಪಾಯಿ ಬರೆಯಿರಿ' },
  or: { credit: 'ଶର୍ମାଙ୍କ ଖାତାରେ ୫୦ ଟଙ୍କା ଲେଖ', words150: 'ଶର୍ମାଙ୍କ ଖାତାରେ ଶହେ ପଚାଶ ଟଙ୍କା ଲେଖ', paid: 'ଶର୍ମା ୫୦ ଟଙ୍କା ଦେଲେ', balance: 'ଶର୍ମାଙ୍କର କେତେ ବାକି', settle: 'ଶର୍ମାଙ୍କ ଖାତା କ୍ଲିୟର କର', order: 'ଅର୍ଡର ଲିଷ୍ଟରେ 10 ପ୍ୟାକେଟ ବିସ୍କୁଟ ଯୋଡ଼', remind: 'କାଲି ସକାଳେ ସପ୍ଲାୟର ଫୋନ ମନେ ପକାଅ', deliver: 'ଶର୍ମାଙ୍କୁ ସନ୍ଧ୍ୟା 6 ଟାରେ କ୍ଷୀର ପଠାଅ', yes: ['ହଁ', 'ଠିକ ଅଛି'], no: ['ନା', 'ଠିକ ନୁହେଁ', 'ଭୁଲ'], fix70: 'ନା, ୭୦', undo: 'ଶେଷ ଏଣ୍ଟ୍ରି ବାତିଲ କର', names: [['ରମେଶ ବର୍ମା', 'c2'], ['ପପୁ', 'c5'], ['ଅନିଲ', 'c4']], flat: '607 ନମ୍ବର ଖାତାରେ 50 ଟଙ୍କା ଲେଖ' },
  ml: { credit: 'ശർമ്മയുടെ കണക്കിൽ 50 രൂപ എഴുതൂ', words150: 'ശർമ്മയുടെ കണക്കിൽ നൂറ്റിഅൻപത് രൂപ എഴുതൂ', paid: 'ശർമ്മ 50 രൂപ തന്നു', balance: 'ശർമ്മയുടെ ബാക്കി എത്ര', settle: 'ശർമ്മയുടെ കണക്ക് ക്ലിയർ ചെയ്യൂ', order: 'ഓർഡർ ലിസ്റ്റിൽ 10 പാക്കറ്റ് ബിസ്കറ്റ് ചേർക്കൂ', remind: 'നാളെ രാവിലെ സപ്ലയർ ഫോൺ ഓർമ്മിപ്പിക്കൂ', deliver: 'ശർമ്മയ്ക്ക് വൈകുന്നേരം 6 മണിക്ക് പാൽ അയക്കൂ', yes: ['അതെ', 'ശരി', 'ശരിയാണ്'], no: ['അല്ല', 'ശരിയല്ല', 'തെറ്റ്', 'വേണ്ട'], fix70: 'അല്ല, 70', undo: 'അവസാന എൻട്രി റദ്ദാക്കൂ', names: [['രമേശ് വർമ്മ', 'c2'], ['പപ്പു', 'c5'], ['അനിൽ', 'c4']], flat: '607 നമ്പർ കണക്കിൽ 50 രൂപ എഴുതൂ' },
  pa: { credit: 'ਸ਼ਰਮਾ ਦੇ ਖਾਤੇ ਵਿੱਚ ੫੦ ਰੁਪਏ ਲਿਖੋ', words150: 'ਸ਼ਰਮਾ ਦੇ ਖਾਤੇ ਵਿੱਚ ਡੇਢ ਸੌ ਰੁਪਏ ਲਿਖੋ', paid: 'ਸ਼ਰਮਾ ਨੇ ੫੦ ਰੁਪਏ ਦਿੱਤੇ', balance: 'ਸ਼ਰਮਾ ਦਾ ਕਿੰਨਾ ਬਾਕੀ ਹੈ', settle: 'ਸ਼ਰਮਾ ਦਾ ਖਾਤਾ ਕਲੀਅਰ ਕਰੋ', order: 'ਆਰਡਰ ਲਿਸਟ ਵਿੱਚ 10 ਪੈਕਟ ਬਿਸਕੁਟ ਪਾ ਦਿਓ', remind: 'ਭਲਕੇ ਸਵੇਰੇ ਸਪਲਾਇਰ ਨੂੰ ਫੋਨ ਯਾਦ ਕਰਾਉਣਾ', deliver: 'ਸ਼ਰਮਾ ਨੂੰ ਸ਼ਾਮ 6 ਵਜੇ ਦੁੱਧ ਭੇਜੋ', yes: ['ਹਾਂ', 'ਠੀਕ ਹੈ', 'ਹਾਂ ਜੀ'], no: ['ਨਹੀਂ', 'ਠੀਕ ਨਹੀਂ', 'ਗਲਤ', 'ਠੀਕ ਨਹੀਂ ਹੈ'], fix70: 'ਨਹੀਂ, ੭੦', undo: 'ਪਿਛਲੀ ਐਂਟਰੀ ਰੱਦ ਕਰੋ', names: [['ਰਮੇਸ਼ ਵਰਮਾ', 'c2'], ['ਪੱਪੂ', 'c5'], ['ਅਨਿਲ', 'c4']], flat: '607 ਨੰਬਰ ਦੇ ਖਾਤੇ ਵਿੱਚ 50 ਰੁਪਏ ਲਿਖੋ' },
};
const packs = Object.keys(PACKS) as PackLang[];
const type = (l: Lang, s: string) => talk(makeCtx(l), s);

for (const l of packs) {
  const c = C[l];
  const who = l === 'ur' ? 'c5' : 'c3';
  // pick the customer if the script makes the name ambiguous, then confirm
  const save = (s: string, id = 'c3') => { const r = talk(makeCtx(l), s); return r.state.phase.k === 'confirm' ? talk(makeCtx(l), s, c.yes[0]) : talk(makeCtx(l), s, r.state.phase.k === 'guess_customer' ? c.yes[0] : '@' + id, c.yes[0]); };

  test(`${l}: credit`, () => assert.deepEqual(save(c.credit, who).saved, [`${who}:50`]));
  test(`${l}: credit with the amount in words`, () => assert.deepEqual(save(c.words150).saved, ['c3:150']));
  test(`${l}: payment`, () => assert.deepEqual(save(c.paid).saved, ['c3:-50']));
  test(`${l}: balance`, () => assert.match(type(l, c.balance).text[0], /₹560/));
  test(`${l}: settle`, () => assert.deepEqual(save(c.settle).saved, ['c3:-560']));
  test(`${l}: flat number`, () => assert.deepEqual(save(c.flat, 'c4').saved, ['c4:50']));
  test(`${l}: order list`, () => {
    const o = save(c.order).effects.find((e) => e.type === 'order');
    assert.ok(o && o.type === 'order' && o.order.qty === 10 && o.order.item.length > 2, JSON.stringify(o));
  });
  test(`${l}: reminder for tomorrow morning, in the shopkeeper's own words`, () => {
    const t = save(c.remind).effects.find((e) => e.type === 'task');
    assert.ok(t && t.type === 'task' && t.task.kind === 'reminder' && t.task.dueAt, JSON.stringify(t));
    assert.equal(new Date(t.task.dueAt!).toString().slice(4, 21), 'Nov 29 2026 09:00');
    assert.ok(LANGS.find((x) => x.code === l)!.script!.test(t.task.text), t.task.text);
  });
  test(`${l}: delivery at 6 pm`, () => {
    const t = save(c.deliver).effects.find((e) => e.type === 'task');
    assert.ok(t && t.type === 'task' && t.task.kind === 'delivery', JSON.stringify(t));
    assert.equal(new Date(t.task.dueAt!).getHours(), 18);
  });
  test(`${l}: undo`, () => {
    const ctx = makeCtx(l);
    const base = l === 'ur' ? 'Pappu ke 50 likho' : c.credit;
    talk(ctx, base, c.yes[0]);
    assert.ok(talk(ctx, c.undo, c.yes[0]).effects.some((e) => e.type === 'reverse'));
  });
  test(`${l}: every yes saves, every no does not`, () => {
    for (const y of c.yes) assert.deepEqual(talk(makeCtx(l), c.flat, y).saved, ['c4:50'], y);
    for (const n of c.no) assert.deepEqual(talk(makeCtx(l), c.flat, n).saved, [], n);
    for (const y of c.yes) for (const n of c.no) {
      assert.deepEqual(talk(makeCtx(l), c.flat, `${y} ${n}`).saved, [], `${y} ${n}`);
      assert.deepEqual(talk(makeCtx(l), c.flat, `${n} ${y}`).saved, [], `${n} ${y}`);
    }
    assert.deepEqual(talk(makeCtx(l), c.flat, 'haan').saved, ['c4:50'], 'the ✓ button');
    assert.deepEqual(talk(makeCtx(l), c.flat, 'nahi').saved, [], 'the ✗ button');
  });
  test(`${l}: "no, 70" changes the amount`, () => assert.deepEqual(talk(makeCtx(l), c.flat, c.fix70, c.yes[0]).saved, ['c4:70']));
  test(`${l}: correction buttons work`, () => {
    assert.equal(talk(makeCtx(l), c.flat, c.no[0], 'raqam').state.phase.k, 'ask_amount');
    assert.equal(talk(makeCtx(l), c.flat, c.no[0], 'naam').state.phase.k, 'ask_customer');
    assert.equal(talk(makeCtx(l), c.flat, c.no[0], 'saaman').state.phase.k, 'ask_item');
    assert.equal(talk(makeCtx(l), c.flat, c.no[0], 'chhodo').state.phase.k, 'idle');
    assert.equal(talk(makeCtx(l), c.flat, c.no[0], msg(l, 'wAmount')).state.phase.k, 'ask_amount');
    assert.equal(talk(makeCtx(l), c.flat, c.no[0], msg(l, 'wCancel')).state.phase.k, 'idle');
  });
  test(`${l}: understood whatever language the app is set to, and answered in ${l}`, () => {
    for (const pref of ['hi', 'en', l] as Lang[]) {
      if (l === 'mr' && pref !== 'mr' && detectLang(c.flat, pref).lang !== 'mr') assert.fail('Marathi not detected');
      const r = talk(makeCtx(pref), c.flat);
      assert.equal(r.replies[0].lang, l);
      assert.equal(r.state.phase.k, 'confirm');
    }
  });
  test(`${l}: customer names in this script find the right person`, () => {
    for (const [n, id] of c.names) {
      const m = matchCustomer(n, seedData().customers);
      const ids = m.status === 'resolved' || m.status === 'guess' ? [m.item.id] : m.status === 'ambiguous' ? m.options.map((o) => o.id) : [];
      assert.ok(ids.includes(id), `${n} → ${m.status} ${ids}`);
    }
  });
  test(`${l}: the examples shown to the user really work`, () => {
    for (const e of examples(l)) assert.notEqual(type(l, e).replies[0].tone, 'error', e);
  });
  test(`${l}: number words, checked against Unicode CLDR`, () => {
    const value = (n: number) => findNumbers(canonTokens(spell(l, n), l)).map((x) => x.value);
    const bad: string[] = [];
    // "নয়" alone is also "is not", so as an answer it must never become ₹9; "নয় টাকা" is ₹9
    if (l === 'bn') assert.deepEqual(findNumbers(canonTokens('নয় টাকা', l)).map((x) => x.value), [9]);
    for (let n = 1; n <= 9999; n++) { if (l === 'bn' && n === 9) continue; const v = value(n); if (v.length !== 1 || v[0] !== n) bad.push(`${n} "${spell(l, n)}" → ${v}`); }
    for (const n of [10000, 10500, 25000, 99999, 100000, 125000, 250750, 999999, 1000000, 10000000, 12500000]) {
      const v = value(n); if (v.length !== 1 || v[0] !== n) bad.push(`${n} "${spell(l, n)}" → ${v}`);
    }
    assert.equal(bad.length, 0, `${bad.length} wrong, e.g. ${bad.slice(0, 6).join(' | ')}`);
  });
  test(`${l}: hand-written number variants never contradict CLDR`, () => {
    const cldr = new Map<string, number>();
    for (const f of ['numbering', 'cardinal'] as const) for (let n = 0; n <= 9999; n++) cldr.set(nkey(spell(l, n, f)).replace(/\s/g, ''), n);
    for (const [w, n] of Object.entries(PACKS[l].alt ?? {})) {
      const known = cldr.get(nkey(w).replace(/\s/g, ''));
      assert.ok(known === undefined || known === n, `${w}: ${n} vs CLDR ${known}`);
    }
  });
  test(`${l}: no word has two meanings in the pack`, () => {
    const seen = new Map<string, string>(); const clash: string[] = [];
    for (const line of PACKS[l].words.trim().split('\n')) {
      const [canon, list] = line.split(' = ');
      assert.ok(list, line);
      for (const w of list.split(',').map((x) => x.trim())) {
        if (seen.has(nkey(w)) && seen.get(nkey(w)) !== canon) clash.push(`${w}: ${seen.get(nkey(w))} / ${canon}`);
        seen.set(nkey(w), canon);
      }
    }
    assert.deepEqual(clash, []);
    assert.ok(compilePack(l).native.size > 100);
  });
}

test('every message exists in every language with its placeholders', () => {
  for (const line of ROWS.trim().split('\n')) {
    const [key, ...cells] = line.split(' | ');
    assert.equal(cells.length, ORDER.length, key);
    const want = (cells[0].match(/\{\w+\}/g) ?? []).sort().join();
    cells.forEach((c, i) => {
      assert.ok(c.trim(), `${key}/${ORDER[i]} is empty`);
      assert.equal((c.match(/\{\w+\}/g) ?? []).sort().join(), want, `${key}/${ORDER[i]}`);
      const script = LANGS.find((l) => l.code === ORDER[i])!.script;
      if (i > 1 && !/WhatsApp|^ex/.test(key)) assert.ok(script!.test(c) || key === 'tasks', `${key}/${ORDER[i]} not in its script: ${c}`);
    });
  }
});
test('digits of every script', () => {
  for (const s of ['०१२३४५६७८९', '০১২৩৪৫৬৭৮৯', '੦੧੨੩੪੫੬੭੮੯', '૦૧૨૩૪૫૬૭૮૯', '୦୧୨୩୪୫୬୭୮୯', '௦௧௨௩௪௫௬௭௮௯', '౦౧౨౩౪౫౬౭౮౯', '೦೧೨೩೪೫೬೭೮೯', '൦൧൨൩൪൫൬൭൮൯', '۰۱۲۳۴۵۶۷۸۹', '٠١٢٣٤٥٦٧٨٩']) assert.equal(asciiDigits(s), '0123456789');
});
test('Roman spelling works in the shop\'s own language', () => {
  for (const [l, s, saved] of [
    ['te', 'Pappu khatalo 50 rupayalu rayi', 'c5:50'], ['te', 'Pappu 50 rupayalu icchadu', 'c5:-50'],
    ['ta', 'Pappu kanakkula 50 rubai ezhudhu', 'c5:50'], ['ta', 'Pappu 50 rubai kuduthar', 'c5:-50'],
    ['kn', 'Pappu khatege 50 rupayi bari', 'c5:50'], ['ml', 'Pappu 50 roopa thannu', 'c5:-50'],
    ['bn', 'Pappu 50 taka diyeche', 'c5:-50'], ['mr', 'Pappu chya khatyat 50 rupaye liha', 'c5:50'],
    ['gu', 'Pappu na khatama 50 rupiya lakho', 'c5:50'], ['pa', 'Pappu de khate vich 50 rupaiye likh deo', 'c5:50'],
  ] as [Lang, string, string][]) assert.deepEqual(talk(makeCtx(l), s, 'haan').saved, [saved], `${l}: ${s}`);
});
test('Hinglish and English still work when the app is set to another language', () => {
  for (const l of packs) {
    assert.deepEqual(talk(makeCtx(l), 'Pappu ke 50 likho', 'haan').saved, ['c5:50'], l);
    assert.deepEqual(talk(makeCtx(l), 'Pappu ne dedh sau de diye', 'haan').saved, ['c5:-150'], l);
    assert.deepEqual(talk(makeCtx(l), 'Add 50 for Pappu', 'yes').saved, ['c5:50'], l);
  }
});
test('who gave the money is never confused', () => {
  for (const [l, s, saved] of [
    ['te', 'పప్పుకి 50 రూపాయలు ఇచ్చాను', 'c5:50'], ['ta', 'பப்புவுக்கு 50 ரூபாய் கொடுத்தேன்', 'c5:50'], ['kn', 'ಪಪ್ಪುಗೆ 50 ರೂಪಾಯಿ ಕೊಟ್ಟೆ', 'c5:50'],
    ['ml', 'പപ്പുവിന് 50 രൂപ കൊടുത്തു', 'c5:50'], ['bn', 'পাপ্পুকে ৫০ টাকা দিয়েছি', 'c5:50'], ['mr', 'पप्पूला ५० रुपये दिले', 'c5:50'],
    ['gu', 'પપ્પુને ૫૦ રૂપિયા આપ્યા', 'c5:50'], ['pa', 'ਪੱਪੂ ਨੂੰ ੫੦ ਰੁਪਏ ਦਿੱਤੇ', 'c5:50'], ['or', 'ପପୁକୁ ୫୦ ଟଙ୍କା ଦେଲି', 'c5:50'],
    ['hi', 'पप्पू को 50 रुपये दिए', 'c5:50'], ['hi', 'पप्पू ने 50 रुपये दिए', 'c5:-50'],
  ] as [Lang, string, string][]) assert.deepEqual(talk(makeCtx(l), s, 'haan').saved, [saved], `${l}: ${s}`);
});
test('new customers can be created with a name in any script', () => {
  for (const [l, s, name] of [['te', 'మోహన్ ఖాతాలో 50 రూపాయలు రాయి', 'మోహన్'], ['bn', 'মোহনের খাতায় ৫০ টাকা লেখো', 'মোহন'], ['ta', 'மோகன் கணக்கில் 50 ரூபாய் எழுது', 'மோகன்'], ['mr', 'मोहनच्या खात्यात ५० रुपये लिहा', 'मोहन'], ['gu', 'મોહનના ખાતામાં 50 રૂપિયા લખો', 'મોહન']] as [Lang, string, string][]) {
    const ctx = makeCtx(l);
    const r = talk(ctx, s, 'haan', 'haan');
    const c = r.effects.find((e) => e.type === 'customer');
    assert.equal(c?.type === 'customer' && c.customer.name, name, r.text.join(' / '));
    assert.equal(r.saved[0]?.split(':')[1], '50');
    // … and found again when the name is typed in Roman letters
    assert.match(talk(ctx, 'Mohan ke 20 likho').text[0], /₹20/);
  }
});
test('"மணிக்கு" is o\'clock after a number and a person otherwise', () => {
  const ctx = makeCtx('ta');
  ctx.customers = [...ctx.customers, { id: 'c9', name: 'Mani', aliases: [], createdAt: 0 }];
  assert.deepEqual(talk(ctx, 'மணிக்கு 50 ரூபாய் கடன் எழுது', 'சரி').saved, ['c9:50']);
});
test('scripts without a pack are refused politely', () => {
  for (const s of ['ৰমেশৰ ৫০ টকা', '拉梅什 50', 'රමේෂ් 50']) assert.equal(talk(makeCtx(), s).replies[0].tone, 'error', s);
});

test('no two messages share a name (the second would replace the first)', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../src/core/lang/messages.ts', import.meta.url), 'utf8');
  const rows = src.slice(src.indexOf('const ROWS'), src.indexOf('`;', src.indexOf('const ROWS')));
  const keys = rows.split('\n').slice(1).filter((l) => l.includes(' | ')).map((l) => l.split(' | ')[0]);
  assert.deepEqual(keys.filter((k, i) => keys.indexOf(k) !== i), []);
});
