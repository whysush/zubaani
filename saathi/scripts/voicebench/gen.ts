// The spoken test set: every case is a different sentence, for a shop with its own customers.
// npx tsx saathi/scripts/voicebench/gen.ts out.jsonl
import { writeFileSync } from 'node:fs';
import { AMTS, Case, corpus, DEV_AMTS, DEV_NAME, run, Want } from '../voice-corpus';
import { sample } from '../probe';
import { TRADES, TradeId } from '../../src/core/trades';
import { ShopData } from '../../src/core/types';
import { Lang } from '../../src/core/lang/langs';
import { spell } from '../../src/core/lang/rbnf';
import { BLIND_EN, BLIND_HI, BLIND_R } from './blind';
import { LAST_EN, LAST_HI, LAST_R } from './last';
import { HELD_EN, HELD_HI, HELD_R } from './held';
import { isEnglish, missing, nameIn, NAMES, SURNAMES, toDeva } from './words';

export interface VCase { id: string; lang: string; trade: TradeId; seed: number; set: 'known' | 'fresh' | 'held'; cat: string; say: string[]; speak: string[]; want: Want; voice: string; spk: number; rate: number; noise: string; take: number }

/** Random, but the same every time. */
export function rng(seed: number) { let a = (seed * 2654435761) >>> 0 || 1; return () => { a ^= a << 13; a >>>= 0; a ^= a >>> 17; a ^= a << 5; a >>>= 0; return a / 4294967296; }; }
const pick = <T,>(r: () => number, xs: T[]) => xs[Math.floor(r() * xs.length)];
const shuffle = <T,>(r: () => number, xs: T[]) => { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const URDU_OK = NAMES.filter(([, d]) => nameIn('ur', d));

/** The sample shop with other customers. First names within one shop are all different. */
export function shopOf(trade: TradeId, seed: number, lang = 'hi'): ShopData {
  const s = sample(trade);
  if (seed < 0) return s;
  const r = rng(seed * 101 + TRADES.findIndex((t) => t.id === trade) + 7);
  const ppl = shuffle(r, lang === 'ur' ? URDU_OK : NAMES), last = shuffle(r, SURNAMES);
  return { ...s, customers: s.customers.map((c, i) => ({ ...c, name: `${ppl[i][0]} ${last[i][0]}`, aliases: [] })) };
}
/**
 * Where more than one answer is right. "Mamta baad mein denge 340", "will give 720 next week": credit, or a to-do to
 * collect it. "kal dopahar Aarti ke ghar jaana hai": a to-do, or a visit in her name.
 */
export function wantsOf(c: VCase): Want[] {
  const t = c.say.join(' ');
  if (c.cat === 'credit' && /\b(?:will (?:pay|give)|baad mein (?:denge|degi|dega))\b/i.test(t)) return [c.want, { k: 'task' }];
  const who = shopOf(c.trade, c.seed, c.lang).customers.find((x) => t.includes(x.name.split(' ')[0]))?.name;
  if (c.cat === 'task' && who && /\b(?:ghar jaana|milna|meet)\b/i.test(t)) return [c.want, { k: 'booking', who }];
  return [c.want];
}
export const devaOf = (full: string) => NAMES.find(([n]) => n === full.split(' ')[0])![1];

const REAL_AMTS = [20, 25, 30, 35, 40, 45, 50, 60, 65, 70, 75, 80, 85, 90, 95, 100, 110, 120, 125, 130, 140, 150, 160, 175, 180, 190, 200, 210, 220, 240, 250, 260, 275, 280, 300, 320, 340, 350, 375, 380, 400, 420, 450, 475, 480, 500, 520, 550, 575, 600, 640, 650, 700, 720, 750, 780, 800, 850, 900, 950, 999, 1000, 1050, 1100, 1200, 1250, 1300, 1400, 1500, 1600, 1750, 1800, 2000, 2200, 2400, 2500, 2750, 3000, 3200, 3500, 4000, 4500, 5000, 6000, 7500, 8000, 10000, 12000];
const WORD_AMTS: [string, number][] = [['dedh sau', 150], ['dhai sau', 250], ['sadhe teen sau', 350], ['dedh hazaar', 1500], ['dhai hazaar', 2500], ['sadhe paanch sau', 550], ['do hazaar', 2000], ['teen hazaar paanch sau', 3500], ['ek hazaar do sau', 1200], ['sau', 100], ['do sau', 200], ['paanch sau pachaas', 550]].map(([a, b]) => [String(a), Number(b)]);
const amtHi = (r: () => number): [string, number] => { if (r() < 0.25) return pick(r, WORD_AMTS); const n = pick(r, REAL_AMTS); return [pick(r, [`${n}`, `${n}`, `${n} rupaye`]), n]; };

// ---- fresh sentences: written for this test, never used to tune the app
const F: Record<string, string[]> = {
  credit: ['{n} ne {a} ka saaman liya hai udhaar likh dena', '{n} ke hisaab mein {a} jod do', '{n} baad mein dega {a} likh lo', 'aaj {n} ne {a} ka udhaar kiya', '{a} {n} ke naam pe chadha do', '{n} ko {a} ka maal diya udhaar pe', 'zara {n} ke {a} note kar lo', '{n} {a} udhaar le gaya', '{n} ka {a} aur likho', '{n} ke khaate mein {a} ka doodh likho', '{n} ke naam {a} udhaar daalo', '{n} ka {a} baaki rakh lo', 'likh lo {n} ka {a} udhaar', '{n} ko {a} udhaar diya hai', '{n} ne {a} ka udhaar liya', 'dekho {n} ke khaate mein {a} likhna hai', '{n} {a} ka saaman le gaya kal dega'],
  pay: ['{n} ne abhi {a} wapas kiye', '{n} ke {a} mil gaye hain', '{n} ne phonepe se {a} bheje hain', '{n} {a} dekar gaya hai', '{n} ka {a} online aaya hai', '{n} ne {a} chuka diye', '{a} aaye {n} se cash mein', '{n} ne aaj {a} bhare', '{n} ne udhaar ke {a} diye', '{n} se {a} le liye', '{n} ne {a} ka payment kiya', '{n} ka {a} jama karo', '{n} ne paytm se {a} bheje', '{n} ne mujhe {a} diye hain', '{n} ne {a} cash mein diye', '{n} se {a} aaye hain abhi'],
  balance: ['{n} se kitna lena hai', '{n} ka hisaab kya hai', '{n} ka kitna udhaar hai', 'batao {n} pe kitna baaki hai', '{n} ke upar kitna udhaar hai', '{n} ka khata kholo', '{n} ka total kitna hai', '{n} ne kitna dena hai', '{n} ka hisaab dikhao', '{n} ka udhaar batao'],
  task: ['kal subah {n} ko phone karne ki yaad dilana', '{n} ke ghar saaman bhejna hai shaam ko', 'kal {n} se milna hai', 'yaad dilana {n} ko message karna hai', 'parso {n} ko bulana hai', 'shaam 6 baje {n} ko call karna hai', 'kal dopahar {n} ke ghar jaana hai', '{n} ko kal bill bhejna hai yaad dilana'],
  booking: ['{n} ke liye kal {h} baje ka time rakh do', '{n} ko parso {h} baje bula lo', '{n} ka appointment shukravar ko {h} baje laga do', '{n} kal {h} baje aayegi', 'kal {h} baje {n} ka appointment likho', '{n} ki booking kal {h} baje karo', '{n} shanivar ko {h} baje aayenge', 'kal {h} baje {n} ko time do'],
  ready: ['{n} ka order ban kar taiyaar hai', '{n} ka saaman taiyaar ho gaya', '{n} ka order ready kar diya', '{n} wala order ban gaya', '{n} ka kaam khatam ho gaya', '{n} ka order taiyaar ho gaya hai'],
  newcust: ['naya grahak jodo {n} flat number {f}', '{n} naam ka naya customer banao ghar number {f}', 'naya khata kholo {n} ke naam se', 'naya customer {n} flat {f}', '{n} ka naya khata banao'],
  address: ['{n} ka address flat {f} hai', '{n} ka ghar number {f} hai'],
  sale: ['aaj {a} ki sale hui', '{a} ka cash aaya aaj', 'abhi {a} ki bikri hui', '{a} ka saaman bech diya cash mein', 'aaj ki kamai {a} hai', 'counter pe {a} aaye'],
  info: ['aaj ka kaam kya kya hai', 'aaj kitne paise aaye', 'sabse zyada udhaar kiska hai', 'mujhe kitne paise lene hain', 'kis kis ne paise dene hain', 'aaj kitna kamaya', 'udhaar kitna ho gaya total', 'aaj ka hisaab kitab batao', 'kal ka kya kaam hai', 'dukaan ka haal batao', 'kitne logon ka udhaar hai', 'total kitna lena hai', 'aaj ki kamai kitni hai', 'is hafte kitna aaya'],
};
const E: Record<string, string[]> = {
  credit: ['add {a} rupees to {n} account', '{n} took goods for {a} on credit', '{n} will pay {a} later', 'put {a} rupees in {n} account', 'write {a} for {n}', '{n} owes me {a} rupees', 'add {a} credit for {n}', 'note {a} rupees for {n}', '{n} bought {a} on credit', 'give {n} a credit of {a}', 'charge {a} to {n}', '{n} has to pay {a} more'],
  pay: ['{n} paid {a} rupees', '{n} gave me {a}', 'I got {a} from {n}', 'received {a} rupees from {n}', '{n} has paid {a} today', '{n} cleared {a} rupees', '{n} returned {a}', '{n} paid {a} in cash', '{n} sent {a} on gpay', 'payment of {a} from {n}', 'collected {a} from {n}', '{n} just paid {a}'],
  balance: ['how much does {n} owe', "what is {n}'s balance", 'how much is pending from {n}', "show {n}'s account", 'how much should I collect from {n}', 'tell me the balance of {n}', 'what does {n} owe me'],
  task: ['remind me to call {n} tomorrow', 'remind me to call {n} at 6', 'I have to meet {n} tomorrow morning', 'remind me to send the bill to {n}', 'call {n} in the evening'],
  booking: ['book {n} for tomorrow at {h}', 'appointment for {n} tomorrow at {h} pm', '{n} is coming tomorrow at {h}', 'schedule {n} on friday at {h} pm', 'book an appointment for {n} on saturday at {h}'],
  ready: ["{n}'s order is ready", 'order for {n} is ready', 'mark the order of {n} as ready', '{n} order is done'],
  newcust: ['add a new customer {n} flat {f}', 'new customer {n} flat number {f}', 'create a new account for {n}'],
  sale: ['I sold goods for {a} today', 'sale of {a} rupees', 'cash sale of {a}', 'earned {a} rupees today', 'today I made {a}'],
  info: ['what do I have today', 'how much money came in today', 'who has not paid yet', 'who owes me the most', 'total pending amount', 'what is my schedule for today', 'how much did I earn this week', 'show me the pending payments', 'what is left to do today'],
};

// ---- the other languages. {n} is the name, {a} an amount in digits or words.
type Reg = Partial<Record<'credit' | 'pay' | 'balance' | 'settle' | 'remind' | 'order', string[]>> & { v: (n: string) => boolean };
const endsVowel = (n: string) => !/[ক-হક-હ]$/.test(n);
const R: Record<string, Reg> = {
  bn: { v: endsVowel,
    credit: ['{g} খাতায় {a} টাকা লেখো', '{g} নামে {a} টাকা লেখো', '{g} খাতায় {a} টাকা বাকি লেখো', '{n} {a} টাকার জিনিস বাকিতে নিয়েছে', '{g} খাতায় {a} টাকা যোগ করো', '{g} {a} টাকা বাকি লিখে রাখো'],
    pay: ['{n} {a} টাকা দিয়েছে', '{n} আজ {a} টাকা দিয়েছে', '{g} {a} টাকা জমা করো', '{n} {a} টাকা দিল', '{n} {a} টাকা শোধ করেছে'],
    balance: ['{g} কত বাকি', '{g} কত টাকা বাকি আছে', '{g} হিসাব দেখাও', '{g} খাতা দেখাও'], settle: ['{g} খাতা ক্লিয়ার করো'],
    remind: ['কাল সকালে {n}কে ফোন করতে মনে করিয়ে দিও', 'কাল {n}কে ফোন মনে করিয়ে দিও'], order: ['অর্ডার লিস্টে {q} প্যাকেট বিস্কুট যোগ করো', 'অর্ডার লিস্টে {q} কিলো চিনি লেখো'] },
  mr: { v: () => true,
    credit: ['{n}च्या खात्यात {a} रुपये लिहा', '{n}च्या नावावर {a} रुपये लिहा', '{n}चे {a} रुपये उधार लिहा', '{n}ने {a} रुपयांचे सामान उधार घेतले', '{n}च्या खात्यात {a} रुपये टाका', '{n}ला {a} रुपये उधार दिले'],
    pay: ['{n}ने {a} रुपये दिले', '{n}ने आज {a} रुपये दिले', '{n}चे {a} रुपये जमा करा', '{n}ने {a} रुपये परत केले', '{n}कडून {a} रुपये मिळाले'],
    balance: ['{n}ची किती बाकी आहे', '{n}चे किती पैसे बाकी आहेत', '{n}चा हिशोब दाखवा', '{n}कडून किती घ्यायचे आहेत'], settle: ['{n}चे खाते क्लिअर करा'],
    remind: ['उद्या सकाळी {n}ला फोन करायची आठवण करा', 'उद्या {n}ला फोन करायचा आहे आठवण करा'], order: ['ऑर्डर लिस्टमध्ये {q} पॅकेट बिस्किट टाका', 'ऑर्डर लिस्टमध्ये {q} किलो साखर लिहा'] },
  te: { v: () => true,
    credit: ['{n} ఖాతాలో {a} రూపాయలు రాయి', '{n} గారి ఖాతాలో {a} రూపాయలు రాయండి', '{n} పేరు మీద {a} రూపాయలు రాయి', '{n} {a} రూపాయలు అప్పు తీసుకున్నారు', '{n} ఖాతాలో {a} రూపాయలు అప్పు రాయి', '{n} కి {a} రూపాయలు అప్పు ఇచ్చాను'],
    pay: ['{n} {a} రూపాయలు ఇచ్చారు', '{n} గారు {a} రూపాయలు ఇచ్చారు', '{n} ఈరోజు {a} రూపాయలు కట్టారు', '{n} {a} రూపాయలు చెల్లించారు', '{n} {a} రూపాయలు జమ చేశారు'],
    balance: ['{n} బాకీ ఎంత', '{n} గారి బాకీ ఎంత', '{n} ఎంత ఇవ్వాలి', '{n} ఖాతా చూపించు'], settle: ['{n} ఖాతా క్లియర్ చేయి'],
    remind: ['రేపు ఉదయం {n} కి ఫోన్ చేయాలని గుర్తు చెయ్యి', 'రేపు {n} కి ఫోన్ గుర్తు చెయ్యి'], order: ['ఆర్డర్ లిస్ట్‌లో {q} ప్యాకెట్లు బిస్కెట్ రాయి', 'ఆర్డర్ లిస్ట్‌లో {q} కిలోలు చక్కెర రాయి'] },
  ta: { v: () => true,
    credit: ['{n} கணக்கில் {a} ரூபாய் எழுது', '{n} பெயரில் {a} ரூபாய் எழுது', '{n} கணக்கில் {a} ரூபாய் கடன் எழுது', '{n} {a} ரூபாய் கடன் வாங்கினார்', '{n} கணக்கில் {a} ரூபாய் சேர்'],
    pay: ['{n} {a} ரூபாய் கொடுத்தார்', '{n} இன்று {a} ரூபாய் கொடுத்தார்', '{n} {a} ரூபாய் கட்டினார்', '{n} {a} ரூபாய் கொடுத்துவிட்டார்', '{n} {a} ரூபாய் தந்தார்'],
    balance: ['{n} பாக்கி எவ்வளவு', '{n} எவ்வளவு தரணும்', '{n} கணக்கு காட்டு', '{n} எவ்வளவு பாக்கி'], settle: ['{n} கணக்கு கிளியர் பண்ணு'],
    remind: ['நாளை காலை {n} போன் நினைவூட்டு', 'நாளை {n} க்கு போன் பண்ண நினைவூட்டு'], order: ['ஆர்டர் லிஸ்டில் {q} பாக்கெட் பிஸ்கட் சேர்', 'ஆர்டர் லிஸ்டில் {q} கிலோ சர்க்கரை சேர்'] },
  gu: { v: () => true,
    credit: ['{n}ના ખાતામાં {a} રૂપિયા લખો', '{n}ના નામે {a} રૂપિયા લખો', '{n}ના {a} રૂપિયા ઉધાર લખો', '{n} {a} રૂપિયાનો સામાન ઉધાર લઈ ગયા', '{n}ના ખાતામાં {a} રૂપિયા ઉમેરો'],
    pay: ['{n}એ {a} રૂપિયા આપ્યા', '{n}એ આજે {a} રૂપિયા આપ્યા', '{n}ના {a} રૂપિયા જમા કરો', '{n}એ {a} રૂપિયા ચૂકવ્યા', '{n} {a} રૂપિયા આપી ગયા'],
    balance: ['{n}ના કેટલા બાકી છે', '{n}નો હિસાબ બતાવો', '{n}ના કેટલા રૂપિયા બાકી છે', '{n}નું ખાતું બતાવો'], settle: ['{n}નું ખાતું ક્લિયર કરો'],
    remind: ['કાલે સવારે {n}ને ફોન કરવાનું યાદ કરાવજો', 'કાલે {n}ને ફોન યાદ કરાવજો'], order: ['ઓર્ડર લિસ્ટમાં {q} પેકેટ બિસ્કિટ ઉમેરો', 'ઓર્ડર લિસ્ટમાં {q} કિલો ખાંડ લખો'] },
  kn: { v: () => true,
    credit: ['{n} ಖಾತೆಗೆ {a} ರೂಪಾಯಿ ಬರೆಯಿರಿ', '{n} ಹೆಸರಿಗೆ {a} ರೂಪಾಯಿ ಬರೆಯಿರಿ', '{n} ಖಾತೆಗೆ {a} ರೂಪಾಯಿ ಸಾಲ ಬರೆಯಿರಿ', '{n} ಖಾತೆಗೆ {a} ರೂಪಾಯಿ ಸೇರಿಸಿ', '{n} {a} ರೂಪಾಯಿ ಸಾಲ ತೆಗೆದುಕೊಂಡರು'],
    pay: ['{n} {a} ರೂಪಾಯಿ ಕೊಟ್ಟರು', '{n} ಇವತ್ತು {a} ರೂಪಾಯಿ ಕೊಟ್ಟರು', '{n} {a} ರೂಪಾಯಿ ಕಟ್ಟಿದರು', '{n} {a} ರೂಪಾಯಿ ಪಾವತಿ ಮಾಡಿದರು'],
    balance: ['{n} ಬಾಕಿ ಎಷ್ಟು', '{n} ಎಷ್ಟು ಕೊಡಬೇಕು', '{n} ಖಾತೆ ತೋರಿಸಿ', '{n} ಲೆಕ್ಕ ತೋರಿಸಿ'], settle: ['{n} ಖಾತೆ ಕ್ಲಿಯರ್ ಮಾಡಿ'],
    remind: ['ನಾಳೆ ಬೆಳಿಗ್ಗೆ {n} ಫೋನ್ ನೆನಪಿಸಿ', 'ನಾಳೆ {n} ಗೆ ಫೋನ್ ಮಾಡಲು ನೆನಪಿಸಿ'], order: ['ಆರ್ಡರ್ ಲಿಸ್ಟ್‌ಗೆ {q} ಪ್ಯಾಕೆಟ್ ಬಿಸ್ಕೆಟ್ ಸೇರಿಸಿ', 'ಆರ್ಡರ್ ಲಿಸ್ಟ್‌ಗೆ {q} ಕಿಲೋ ಸಕ್ಕರೆ ಸೇರಿಸಿ'] },
  ml: { v: () => true,
    credit: ['{g} കണക്കിൽ {a} രൂപ എഴുതൂ', '{g} പേരിൽ {a} രൂപ എഴുതൂ', '{g} കണക്കിൽ {a} രൂപ കടം എഴുതൂ', '{g} കണക്കിൽ {a} രൂപ ചേർക്കൂ', '{n} {a} രൂപ കടം വാങ്ങി'],
    pay: ['{n} {a} രൂപ തന്നു', '{n} ഇന്ന് {a} രൂപ തന്നു', '{n} {a} രൂപ അടച്ചു', '{n} {a} രൂപ തിരിച്ചു തന്നു'],
    balance: ['{g} ബാക്കി എത്ര', '{n} എത്ര തരണം', '{g} കണക്ക് കാണിക്കൂ', '{g} ബാക്കി എത്രയാണ്'], settle: ['{g} കണക്ക് ക്ലിയർ ചെയ്യൂ'],
    remind: ['നാളെ രാവിലെ {n} ഫോൺ ഓർമ്മിപ്പിക്കൂ', 'നാളെ {n} ഫോൺ ചെയ്യാൻ ഓർമ്മിപ്പിക്കൂ'], order: ['ഓർഡർ ലിസ്റ്റിൽ {q} പാക്കറ്റ് ബിസ്കറ്റ് ചേർക്കൂ', 'ഓർഡർ ലിസ്റ്റിൽ {q} കിലോ പഞ്ചസാര ചേർക്കൂ'] },
  ur: { v: () => true,
    credit: ['{n} کے کھاتے میں {a} روپے لکھو', '{n} کے نام {a} روپے لکھو', '{n} کا {a} روپے ادھار لکھو', '{n} نے {a} روپے کا سامان ادھار لیا', '{n} کے کھاتے میں {a} روپے ڈالو'],
    pay: ['{n} نے {a} روپے دیے', '{n} نے آج {a} روپے دیے', '{n} کے {a} روپے جمع کرو', '{n} سے {a} روپے ملے', '{n} نے {a} روپے واپس کیے'],
    balance: ['{n} کا کتنا باقی ہے', '{n} کا حساب دکھاؤ', '{n} سے کتنا لینا ہے', '{n} کا کتنا ادھار ہے'], settle: ['{n} کا کھاتہ کلیئر کرو'],
    remind: ['کل صبح {n} کو فون کرنا یاد دلانا', 'کل {n} کو فون یاد دلانا'], order: ['آرڈر لسٹ میں {q} پیکٹ بسکٹ لکھو', 'آرڈر لسٹ میں {q} کلو چینی لکھو'] },
};
const genitive = (l: string, n: string) => (l === 'bn' ? n + (/[ক-হ]$/.test(n) ? 'ের' : 'র') : l === 'ml' ? (/ൻ$/.test(n) ? n.replace(/ൻ$/, 'ന്റെ') : /[ൽർ]$/.test(n) ? n.replace(/ൽ$/, 'ലിന്റെ').replace(/ർ$/, 'റിന്റെ') : /്$/.test(n) ? n.replace(/്$/, 'ിന്റെ') : n + 'യുടെ') : n);

// ---- voices
export const VOICES: Record<string, [string, number[]][]> = {
  hi: [['hi_IN-pratham-medium', [0]], ['hi_IN-priyamvada-medium', [0]], ['hi_IN-rohan-medium', [0]]],
  // speakers from India: Hindi, Telugu, Kannada, Tamil and other first languages
  en: [['en_US-l2arctic-medium', [2, 9, 10, 19]], ['en_US-arctic-medium', [3, 12, 13, 15, 17]]],
  te: [['te_IN-maya-medium', [0]], ['te_IN-padmavathi-medium', [0]], ['te_IN-venkatesh-medium', [0]]],
  ml: [['ml_IN-arjun-medium', [0]], ['ml_IN-meera-medium', [0]]],
  ur: [['ur_PK-aegis_female-medium', [0]], ['ur_PK-fasih-medium', [0]]],
  bn: [['bn_BD-google-medium', Array.from({ length: 16 }, (_, i) => i)]],
  mr: [['mr_IN-google-medium', Array.from({ length: 9 }, (_, i) => i)]],
  ta: [['ta_IN-google-medium', Array.from({ length: 40 }, (_, i) => i)]],
  gu: [['gu_IN-google-medium', Array.from({ length: 35 }, (_, i) => i)]],
  kn: [['kn_IN-google-medium', Array.from({ length: 40 }, (_, i) => i)]],
};
export const NOISES = ['clean', 'clean', 'clean', 'clean', 'room', 'room', 'shop20', 'shop15', 'shop10', 'fan', 'quiet', 'phone']; // how it was recorded

/** With `held`: the held-out phrasings only. */
export function generate(seeds = 24, set: false | 'held' | 'blind' | 'last' = false): VCase[] {
  const last = set === 'last', held = last ? 'blind' : set; // the last set is the size of the blind one
  const out: VCase[] = [], seen = new Set<string>();
  const r = rng(last ? 45 : held === 'blind' ? 44 : held ? 43 : 42);
  const add = (lang: string, set: VCase['set'], trade: TradeId, seed: number, cat: string, say: string[], want: Want, speak: string[]) => {
    const key = lang + '|' + speak.join('|');
    if (seen.has(key)) return;
    seen.add(key);
    const [voice, spks] = pick(r, VOICES[lang]);
    out.push({ id: `${last ? 'z' : held === 'blind' ? 'b' : held ? 'x' : ''}${lang}${String(out.length).padStart(5, '0')}`, lang, trade, seed, set, cat, say, speak, want, voice, spk: pick(r, spks), rate: Number((0.85 + r() * 0.35).toFixed(2)), noise: pick(r, NOISES), take: out.length });
  };
  const names = new Set([...NAMES, ...SURNAMES].map(([n]) => n.toLowerCase()).concat('joginder', 'zoravar', 'pappu', 'sai', 'residency', 'gpay', 'phonepe', 'upi'));
  const speakIt = (lang: string, say: string[]) => (lang === 'en' ? say : say.map(toDeva));

  // 1. everything the app is meant to understand, in other shops
  const base = [...AMTS], devBase = [...DEV_AMTS], devNames = { ...DEV_NAME };
  for (const [n, d] of NAMES) DEV_NAME[n] = d;
  const trades = TRADES.map((t) => t.id);
  for (let seed = 0; seed < (held ? 0 : seeds); seed++) {
    const ra = rng(seed + 1000);
    AMTS.splice(0, AMTS.length, ...base.map(() => amtHi(ra)));
    DEV_AMTS.splice(0, DEV_AMTS.length, ...devBase.map(() => { const n = pick(ra, REAL_AMTS); return [`${n}${ra() < 0.5 ? ' रुपये' : ''}`, n] as [string, number]; }));
    const cases = corpus((t) => shopOf(t, seed)).filter((c) => trades.indexOf(c.trade) % 4 === seed % 4 && !c.cat.startsWith('hard-') && !c.say.some((x) => /\/-|\b\d+k\b/.test(x)));
    for (const c of cases as Case[]) {
      const lang = c.say.every((x) => isEnglish(x, names)) ? 'en' : 'hi';
      add(lang, 'known', c.trade, seed, c.cat, c.say, c.want, speakIt(lang, c.say));
    }
  }
  AMTS.splice(0, AMTS.length, ...base); DEV_AMTS.splice(0, DEV_AMTS.length, ...devBase);
  for (const k of Object.keys(DEV_NAME)) if (!(k in devNames)) delete DEV_NAME[k];

  // 2. fresh sentences, Hindi and English
  const fresh = (lang: 'hi' | 'en', T: Record<string, string[]>, count: number) => {
    const all = Object.entries(T).flatMap(([k, xs]) => xs.map((x) => [k, x] as const));
    const start = out.length;
    for (let k = 0, tries = 0; out.length - start < count && tries < count * 6; k++, tries++) {
      const [cat, tpl] = all[k % all.length];
      const seed = 100 + (k % 60);
      const need = cat === 'booking' ? 'bookings' : cat === 'ready' ? 'jobs' : undefined;
      const ok = TRADES.filter((t) => !need || t.modules.includes(need as never)).map((t) => t.id);
      const trade = pick(r, ok), s = shopOf(trade, seed);
      const jobs = (s.jobs ?? []).filter((j) => j.status === 'open' && j.stage < j.stages.length - 2);
      const id = cat === 'ready' ? jobs.length ? pick(r, jobs).customerId : undefined : pick(r, s.customers).id;
      if (!id) continue;
      const c = s.customers.find((x) => x.id === id)!;
      const extra = NAMES.filter(([n]) => !s.customers.some((x) => x.name.startsWith(n)));
      const n = cat === 'newcust' ? pick(r, extra)[0] : r() < 0.25 ? c.name : c.name.split(' ')[0];
      const [a, amt] = lang === 'en' ? ((x) => [String(x), x] as [string, number])(pick(r, REAL_AMTS)) : amtHi(r);
      const f = String(pick(r, [101, 102, 204, 302, 305, 401, 404, 503, 607, 702, 804, 1203])), h = pick(r, ['3', '4', '5', '6', '11', '12']);
      const say = tpl.replace('{n}', n).replace('{a}', a).replace('{f}', f).replace('{h}', h);
      const want: Want = cat === 'credit' || cat === 'pay' ? { k: cat, who: c.name, amt } : cat === 'balance' || cat === 'info' ? { k: 'info' } : cat === 'task' ? { k: 'task' }
        : cat === 'booking' ? { k: 'booking', who: c.name } : cat === 'ready' ? { k: 'ready', who: c.name } : cat === 'newcust' ? { k: 'newcust', name: n, flat: tpl.includes('{f}') ? f : undefined }
        : cat === 'address' ? { k: 'address', who: c.name } : { k: 'sale', amt };
      add(lang, held ? 'held' : 'fresh', trade, seed, cat, [say], want, speakIt(lang, [say]));
    }
  };
  fresh('hi', last ? LAST_HI : held === 'blind' ? BLIND_HI : held ? HELD_HI : F, held === 'blind' ? 1200 : held ? 1800 : 5600);
  fresh('en', last ? LAST_EN : held === 'blind' ? BLIND_EN : held ? HELD_EN : E, held === 'blind' ? 700 : held ? 900 : 2600);

  // 3. the other languages (a kirana shop: the khata is what they cover)
  for (const [lang, T] of Object.entries(last ? LAST_R : held === 'blind' ? BLIND_R : held ? HELD_R : R)) {
    const all = Object.entries(T).filter(([k]) => k !== 'v').flatMap(([k, xs]) => (xs as string[]).flatMap((x) => (k === 'settle' || k === 'order' ? [[k, x]] : [[k, x], [k, x]]) as [string, string][]));
    const start = out.length;
    for (let k = 0, tries = 0; out.length - start < (held === 'blind' ? 90 : held ? 150 : 720) && tries < 9000; k++, tries++) {
      const [cat, tpl] = all[k % all.length], seed = 200 + (k % 70), s = shopOf('kirana', seed, lang);
      const c = cat === 'settle' ? s.customers.find((x) => s.ledger.filter((e) => e.customerId === x.id).reduce((q, e) => q + e.delta, 0) > 0)! : pick(r, s.customers);
      const n = nameIn(lang, devaOf(c.name)); if (!n) continue;
      const v = pick(r, REAL_AMTS), q = pick(r, [2, 5, 10, 12, 15, 20]);
      const say = tpl.replace('{g}', genitive(lang, n)).replace('{n}', n).replace('{a}', spell(lang, v)).replace('{q}', spell(lang, q));
      const owed = s.ledger.filter((e) => e.customerId === c.id).reduce((x, e) => x + e.delta, 0);
      const want: Want = cat === 'credit' || cat === 'pay' ? { k: cat, who: c.name, amt: v } : cat === 'balance' ? { k: 'info' } : cat === 'settle' ? { k: 'pay', who: c.name, amt: owed } : cat === 'remind' ? { k: 'task' } : { k: 'order_list' };
      add(lang, held ? 'held' : 'fresh', 'kirana', seed, cat, [say], want, [say]);
    }
  }
  return out;
}

if (process.argv[1]?.endsWith('gen.ts')) {
  const cases = generate(24, (process.argv[3] as 'held' | 'blind' | 'last' | undefined) ?? false);
  writeFileSync(process.argv[2], cases.map((c) => JSON.stringify(c)).join('\n') + '\n');
  const n = new Map<string, number>();
  for (const c of cases) { const k = `${c.lang} ${c.set}`; n.set(k, (n.get(k) ?? 0) + 1); }
  console.log(Object.fromEntries(n), 'TOTAL', cases.length, 'recordings', cases.reduce((x, c) => x + c.speak.length, 0));
  if (missing.size) console.log('no pronunciation for:', [...missing].sort((a, b) => b[1] - a[1]).map(([w, k]) => `${w}:${k}`).join(' '));
  // the same cases as text: what the app does when every word is heard perfectly
  const fails = new Map<string, { n: number; ok: number; eg: string[] }>();
  for (const c of cases) {
    const x = run({ trade: c.trade, cat: c.cat, say: c.say, want: c.want }, shopOf(c.trade, c.seed, c.lang), c.lang === 'en' ? 'hi' : (c.lang as Lang));
    const k = `${c.lang}/${c.set}/${c.cat}`, f = fails.get(k) ?? { n: 0, ok: 0, eg: [] };
    f.n++; f.ok += +x.ok; if (!x.ok && f.eg.length < 60) f.eg.push(`${c.trade}: ${c.say.join(' | ')}  [${x.why}] → ${x.log[x.log.length - 1].split('\n')[1]?.trim().slice(0, 130)}`);
    fails.set(k, f);
  }
  let ok = 0; for (const [, f] of fails) ok += f.ok;
  console.log(`AS TEXT ${ok}/${cases.length} (${((100 * ok) / cases.length).toFixed(1)}%)`);
  for (const [k, f] of [...fails].filter(([, f]) => f.ok < f.n)) console.log(`${k} ${f.ok}/${f.n}`);
  writeFileSync(process.argv[2] + '.textfails', [...fails].flatMap(([k, f]) => f.eg.map((e) => `${k}\t${e}`)).join('\n'));
}
