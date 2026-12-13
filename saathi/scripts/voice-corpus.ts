// A large generated set of spoken sentences, run against every sample business.
// npx tsx saathi/scripts/voice-corpus.ts [--fails] [--cat=pay] [--trade=salon]
// Each case says what must end up saved (or asked, or answered) after the owner says "haan".
import { balanceOf } from '../src/core/ledger';
import { sample, chat } from './probe';
import { TRADES, TradeId } from '../src/core/trades';
import { readyStage } from '../src/core/work';
import { Effect } from '../src/core/engine';
import { ShopData } from '../src/core/types';
import { Lang } from '../src/core/lang/langs';

export type Want =
  | { k: 'credit' | 'pay'; who: string; amt: number }
  | { k: 'ready' | 'given' | 'job' | 'booking' | 'came' | 'noshow' | 'cancel'; who: string }
  | { k: 'task' }
  | { k: 'info' }      // an answer, nothing saved
  | { k: 'ask' }       // a question back (which one? whose?), nothing saved yet
  | { k: 'none' }      // nothing saved, and not "I didn't get that"
  | { k: 'helpful' }   // anything but "I didn't get that"
  | { k: 'sale'; amt: number }            // a cash or UPI sale, in no one's khata
  | { k: 'fix'; who: string; amt: number } // an entry changed to this amount
  | { k: 'phone'; who: string }           // a phone number saved
  | { k: 'share'; who: string }           // their statement sent on WhatsApp
  | { k: 'page'; page: string }           // a page of the app opened
  | { k: 'done_task' }                    // an open to-do ticked off
  | { k: 'bought' }                       // stock bought
  | { k: 'job_cancel' }                   // an order called off
  | { k: 'moved' }                        // an appointment moved
  | { k: 'address'; who: string }         // an address saved
  | { k: 'order_list' }                   // something put on the buying list
  | { k: 'plan'; who: string; rate: number } // a regular plan started at this rate
  | { k: 'skip'; day: number }            // a plan's day off, this many days from today
  | { k: 'newcust'; name: string; flat?: string; building?: string; nick?: string }; // a new customer, each part in its own place
export interface Case { trade: TradeId; cat: string; say: string[]; want: Want }

export const AMTS: [string, number][] = [
  ['500', 500], ['₹300', 300], ['200 rupaye', 200], ['150 rs', 150], ['paanch sau', 500], ['do sau', 200],
  ['dedh sau', 150], ['dhai sau', 250], ['ek hazaar', 1000], ['teen sau pachaas', 350], ['1200', 1200], ['80', 80],
];
const pick = <T,>(xs: T[], i: number) => xs[i % xs.length];
const first = (n: string) => n.split(' ')[0];
const variants = (full: string, i: number) => {
  const f = first(full);
  return pick([f.toLowerCase(), f, full, `${f} ji`, f.toLowerCase(), `${f.toLowerCase()} didi`.replace(/^(ramesh|rohan|amit|anil|pappu) didi$/, '$1 bhaiya')], i);
};

const CREDIT = [
  '{n} ke {a} likho', '{n} ka {a} udhaar', '{n} {a} udhaar', '{n} ke khate mein {a} daal do', '{n} {a} likh do',
  'add {a} to {n}', '{n} owes {a}', 'put {a} on {n} khata', '{n} ka {a} baaki', '{n} {a} credit',
  'umm {n} ke {a} likh do na', 'haan toh {n} ka {a} udhaar', 'arre {n} ke {a} likhna', '{n} ka {a} udhaar likh lo',
  '{n} ne {a} ka saaman liya', 'woh {n} ka {a} udhaar hai', '{n} ka {a} khate mein', 'accha {n} {a} udhar',
];
const PAY = [
  '{n} ne {a} diye', '{n} ne {a} de diye', '{n} se {a} mile', '{n} ka {a} aaya', '{n} ka {a} aaya upi se', '{n} ne {a} upi kiye',
  '{n} {a} diye', '{n} ne {a} jama kiye', '{n} paid {a}', '{n} gave {a}', 'received {a} from {n}', '{n} ne gpay se {a} bheje',
  '{n} {a} de gayi', '{n} ke {a} aa gaye', '{n} se {a} vasool', '{n} ne {a} lauta diye', 'got {a} from {n}', '{n} {a} paid',
  '{n} ne {a} cash diye', '{n} {a} jama', 'umm {n} ne {a} diye', '{n} ka payment {a}', '{n} ne {a} bhej diye', '{n} {a} mil gaye',
  '{n} ne {a} diye upi se', 'haan {n} se {a} mil gaye',
];
const NOPE = ['{n} ne {a} nahi diye', '{n} se {a} nahi mile', "{n} didn't pay {a}"];
const SERVICE_WORD: Partial<Record<TradeId, string[]>> = {
  laundry: ['laundry', 'kapde', 'press'], tailor: ['kapde', 'silai'], repair: ['phone', 'gaadi'], bakery: ['cake', 'order'],
  tiffin: ['order', 'khana'], homeservice: ['kaam', 'service'], other: ['order', 'kaam'],
};
const READY = [
  '{n} ka {t} ready', '{n} ready', '{n} ka kaam ho gaya', '{n} ka order taiyaar hai', '{n} ka ready hai', '{n} {w} ready',
  '{n} ka ban gaya', '{n} wala ready', "{n}'s order is ready", 'mark {n} ready', '{n} ka {w} ready hai', '{n} ka {t} taiyar',
  '{n} ka {t} ho gaya', '{n} ka order complete', 'umm {n} ka {w} ready ho gaya', '{n} ka {w} tayyar hai',
];
const GIVEN = ['{n} ka {t} de diya', '{n} le gayi', '{n} ka order deliver ho gaya', '{n} ne le liya', '{n} picked up the order', '{n} ko {w} de diya', '{n} ka {w} le gaye'];
const NEWJOB = ['{n} ka {s} {p} advance {v} friday tak', '{n} {s} {p}', 'naya order {n} {s}', 'new order for {n} {s} {p}', '{n} ka {s} parso tak {p}'];
const BOOK = ['{n} kal 4 baje {s}', 'kal {n} 4 baje', '{n} ka appointment kal 5 baje', 'book {n} tomorrow 3 pm {s}', 'parso 11 baje {n} {s}', '{n} kal shaam 6 baje', 'kal {n} ko 4 baje bulaya hai {s}', '{n} saturday 12 baje {s}'];
const INFO_ALL = ['aaj kya hai', "what's today", 'kis kis ke paise baaki hain', 'aaj kitna aaya', 'kitna paisa aaya aaj', 'aaj ka hisaab', "today's summary", 'who owes me money', 'kitna lena hai sabse'];
const INFO_JOBS = ['kitne order ready hain', 'kaun kaun se order ready hain', 'aaj kya dena hai'];
const INFO_BOOK = ['aaj kaun aane wala hai', 'aaj kitni booking hai', 'agla appointment kab hai'];
const BAL = ['{n} ka kitna baaki hai', '{n} ka hisaab batao', 'how much does {n} owe', '{n} ke kitne paise baaki'];
const TASKS = ['kal {n} ko call karna hai', 'yaad dilana gas cylinder mangana hai', 'remind me to call {n} at 5', 'shaam ko bank jaana hai', 'parso supplier ko payment karna hai', 'kal subah 10 baje bijli ka bill bharna hai', 'note karo naya mirror lagwana hai'];


export const DEV_NAME: Record<string, string> = { Ramesh: 'रमेश', Sunita: 'सुनीता', Anil: 'अनिल', Pappu: 'पप्पू', Priya: 'प्रिया', Meena: 'मीना', Anjali: 'अंजलि', Neha: 'नेहा', Rohan: 'रोहन', Amit: 'अमित', Farah: 'फराह', Kavita: 'कविता' };
export const DEV_AMTS: [string, number][] = [['500', 500], ['₹300', 300], ['200 रुपये', 200], ['पांच सौ', 500], ['डेढ़ सौ', 150], ['ढाई सौ', 250], ['एक हजार', 1000], ['1200', 1200], ['दो सौ रुपए', 200], ['₹80', 80], ['साढ़े तीन सौ', 350], ['तीन सौ', 300]];
const DEV_CREDIT = ['{n} के {a} लिखो', '{n} का {a} उधार', '{n} {a} उधार', '{n} के खाते में {a} डाल दो', '{n} {a} लिख दो', '{n} का {a} बाकी', 'अरे {n} के {a} लिख देना', '{n} ने {a} का सामान लिया', '{n} के नाम {a} लिखो', 'वो {n} का {a} उधार है', '{n} का {a} उधार लिख लो', '{n} {a} क्रेडिट'];
const DEV_PAY = ['{n} ने {a} दिए', '{n} ने {a} दे दिए', '{n} से {a} मिले', '{n} का {a} आया', '{n} का {a} आया यूपीआई से', '{n} ने {a} जमा किए', '{n} ने {a} कैश दिए', '{n} ने {a} गूगल पे किए', '{n} के {a} आ गए', '{n} ने {a} लौटा दिए', '{n} {a} दे गई', '{n} का पेमेंट {a}', '{n} ने {a} फोनपे से भेजे', 'हां {n} से {a} मिल गए'];
const DEV_TASK = ['कल {n} को फोन करना है', 'याद दिलाना गैस सिलेंडर मंगाना है', 'शाम को बैंक जाना है', 'परसों सप्लायर को पेमेंट करना है', 'कल सुबह 10 बजे बिजली का बिल भरना है', 'नोट करो नया शीशा लगवाना है'];
const DEV_INFO = ['आज क्या है', 'किस किस के पैसे बाकी हैं', 'आज कितना आया', 'कितना पैसा आया आज', 'आज का हिसाब', 'कितना लेना है सबसे'];
const DEV_BAL = ['{n} का कितना बाकी है', '{n} का हिसाब बताओ', '{n} के कितने पैसे बाकी'];
const DEV_READY = ['{n} का ऑर्डर रेडी', '{n} रेडी', '{n} का काम हो गया', '{n} का ऑर्डर तैयार है', '{n} का रेडी है', '{n} वाला रेडी'];
const DEV_BOOK = ['{n} कल 4 बजे', 'कल {n} 4 बजे', '{n} का अपॉइंटमेंट कल 5 बजे', 'परसों 11 बजे {n}', '{n} कल शाम 6 बजे', 'कल {n} को 4 बजे बुलाया है'];


const MESSY_CREDIT = [
  'haan bhai {n} ka na {a} likh do yaar', 'ek minute {n} ke {a}', 'accha suno {n} ke {a} likhna', '{a} {n} ke likho', 'likho {n} {a}', 'udhaar {a} {n}',
  '{n} {n} ke {a} likho', '{n} ji ka {a} udhaar likh dijiye', '{o} ke nahi nahi {n} ke {a} likho', '{n} ke khaate mein {a} aur likh do', '{n} ka {a} ka saaman gaya hai',
  'woh {n} hai na uske {a} likh do', '{n} ke {a} likh lena please', 'jaldi se {n} ka {a} udhaar', '{n} ka abhi {a} ka udhaar hua', '{n} put {a}', '{n} {a} khate mein daal',
];
const MESSY_PAY = [
  'haan {n} ne abhi {a} diye', 'accha {n} se {a} aa gaye', '{a} diye {n} ne', 'jama karo {n} {a}', '{n} ne {a} de diye hain', '{n} {n} ne {a} diye',
  '{o} nahi {n} ne {a} diye', '{n} ji ne {a} jama kar diye', '{n} ka {a} aa gaya hai online', 'bhai {n} ne {a} cash de diye', '{n} se {a} mil gaye abhi abhi',
  '{n} ne {a} paid kar diya', '{n} ne {a} lauta diya', '{n} {a} de ke gaya', '{n} {a} de ke gayi', '{n} ka payment aaya {a}',
];
const MESSY_BAL = ['{n} ka kitna hua', '{n} pe kitna hai', '{n} ka balance', '{n} ka kitna baaki', '{n} ka khata dikhao', '{n} kitna dena hai'];
// ---- everyday asks beyond the khata: help, totals, takings, sales, WhatsApp, fixes, numbers, pages
const EV_HELP = ['help', 'tum kya kar sakte ho', 'what can you do', 'madad karo', 'aap kya kya kar sakte ho', 'तुम क्या कर सकते हो'];
const EV_SOCIAL = ['thank you', 'shukriya', 'dhanyavaad', 'namaste', 'kya haal hai', 'thanks bhai', 'धन्यवाद'];
const EV_TOTAL = ['total udhaar kitna hai', 'kul kitna baaki hai', 'khata dikhao', 'udhaar ki list dikhao', 'how much is owed in total', 'total outstanding kitna hai', 'कुल उधार कितना है'];
const EV_TAKINGS = ['aaj kitni bikri hui', 'aaj ka collection kitna hua', 'is mahine ka hisaab', 'what did I sell today', 'kal kitne paise aaye', 'is hafte ki kamai kitni hui', 'this month sales kitna hua', 'आज कितनी बिक्री हुई'];
const EV_SALE: [string, number][] = [['aaj 500 ki bikri hui', 500], ['cash sale 300', 300], ['paanch sau ka saman becha', 500], ['gpay se 250 ki sale hui', 250], ['counter pe 1200 ki bikri', 1200], ['sold for 450 today', 450], ['आज 800 की बिक्री हुई', 800], ['aaj 1000 rupay kamaye', 1000], ['aaj 500 kamaya', 500], ['made 1500 today', 1500], ['earned 800 today', 800], ['aaj galle mein 3000 aaye', 3000], ['aaj 1200 aaye', 1200], ['आज 1000 रुपये कमाए', 1000]];
const EV_SHARE = ['{n} ko reminder bhejo', '{n} ko payment reminder bhej do', 'send reminder to {n}', '{n} ko whatsapp pe hisaab bhejo', '{n} ko tagada message bhejo'];
const EV_SETTLE = ['{n} ka pura paisa aa gaya', '{n} ne pura hisaab clear kar diya', 'mark {n} account settled', '{n} ka saara udhaar mil gaya'];
const EV_FIX = ['{n} ka 200 nahi 300 tha', '{n} ka do sau nahi teen sau', 'change {n} 200 to 300', '{n} ke 200 ki jagah 300 karo'];
const EV_PHONE = ['{n} ka number 98765 43210 hai', '{n} ka mobile number 9876543210 save karo', 'save {n} number 9876543210', '{n} ka phone number 98765-43210'];
const EV_PHONE_ASK = ['{n} ka number kya hai', '{n} ka number batao', 'what is {n} number'];
const EV_PAGE: [string, string][] = [['settings kholo', 'settings'], ['open settings', 'settings'], ['stock dikhao', 'stock'], ['kaam ki list kholo', 'todo'], ['grahak dikhao', 'people']];
const EV_INFO = ['to-do list dikhao', 'doodh kitna bacha hai', 'stock mein kitna bacha hai', 'bijli ka bill 1200 diya', 'kiraya 8000 diya', 'paid 500 for transport'];
const EV_DONE: [string, string][] = [['kal 5 baje bank jaana hai', 'bank wala kaam ho gaya'], ['kal subah bank mein cheque jama karna yaad dilana', 'cheque wala kaam ho gaya'], ['remind me to call the plumber tomorrow', 'plumber wala task done']];
const EV_BOUGHT = ['10 kilo aata aaya', '5 packet chai patti kharidi', '2 bori chawal aaye', '20 litre doodh mangaya'];

const MESSY_NONE = ['ek minute', 'ruko', 'haan haan', 'kuch nahi', 'chhodo', 'theek hai', 'acha thik hai', 'test test', 'hello hello'];

export function corpus(shopOf: (t: TradeId) => ShopData = sample): Case[] {
  const out: Case[] = [];
  for (const t of TRADES) {
    const s = shopOf(t.id);
    const people = s.customers.filter((c) => !/^Ramesh/.test(c.name) || t.id !== 'kirana' && t.id !== 'dairy');
    const fill = (tpl: string, n: string, a: string) => tpl.replace('{n}', n).replace('{a}', a);
    let i = 0;
    for (const tpl of CREDIT) for (let k = 0; k < 2; k++, i++) {
      const c = pick(people, i), [a, amt] = pick(AMTS, i + k * 5);
      out.push({ trade: t.id, cat: 'credit', say: [fill(tpl, variants(c.name, i), a)], want: { k: 'credit', who: c.name, amt } });
    }
    for (const tpl of PAY) for (let k = 0; k < 2; k++, i++) {
      const c = pick(people, i), [a, amt] = pick(AMTS, i + k * 3);
      out.push({ trade: t.id, cat: 'pay', say: [fill(tpl, variants(c.name, i), a)], want: { k: 'pay', who: c.name, amt } });
    }
    for (const tpl of NOPE) { const c = pick(people, i++); out.push({ trade: t.id, cat: 'negation', say: [fill(tpl, first(c.name), '500')], want: { k: 'none' } }); }
    for (const q of INFO_ALL) out.push({ trade: t.id, cat: 'query', say: [q], want: { k: 'info' } });
    for (const tpl of BAL) { const c = pick(people, i++); out.push({ trade: t.id, cat: 'balance', say: [fill(tpl, first(c.name).toLowerCase(), '')], want: { k: 'info' } }); }
    for (const tpl of TASKS) { const c = pick(people, i++); out.push({ trade: t.id, cat: 'task', say: [fill(tpl, first(c.name), '')], want: { k: 'task' } }); }
    if (t.id === 'kirana' || t.id === 'dairy') {
      for (const q of ['ramesh ke 50 likho', 'ramesh ne 100 diye', 'ramesh ka hisaab']) out.push({ trade: t.id, cat: 'ambiguous', say: [q], want: { k: 'ask' } });
    }
    for (const q of ['500 likho', '300 udhaar', '200 aaye']) out.push({ trade: t.id, cat: 'ambiguous', say: [q], want: { k: 'ask' } });
    for (const q of ['haan', 'nahi', 'umm', 'ok', 'kya', 'hello', 'sun']) out.push({ trade: t.id, cat: 'stray', say: [q], want: { k: 'none' } });

    if (t.modules.includes('jobs')) {
      const open = (s.jobs ?? []).filter((j) => j.status === 'open');
      const notReady = open.filter((j) => j.stage < readyStage(j));
      const words = SERVICE_WORD[t.id] ?? ['order'];
      const name = (id: string) => s.customers.find((c) => c.id === id)!.name;
      READY.forEach((tpl, k) => {
        const j = pick(notReady, k);
        const firstWord = j.title.split(' ').find((w) => !/^\d/.test(w)) ?? j.title;
        out.push({ trade: t.id, cat: 'ready', say: [tpl.replace('{n}', variants(name(j.customerId), k)).replace('{t}', firstWord.toLowerCase()).replace('{w}', pick(words, k))], want: { k: 'ready', who: name(j.customerId) } });
      });
      GIVEN.forEach((tpl, k) => {
        const j = pick(open, k + 1);
        const firstWord = j.title.split(' ').find((w) => !/^\d/.test(w)) ?? j.title;
        out.push({ trade: t.id, cat: 'given', say: [tpl.replace('{n}', first(name(j.customerId))).replace('{t}', firstWord.toLowerCase()).replace('{w}', pick(words, k))], want: { k: 'given', who: name(j.customerId) } });
      });
      // no open order: say so, never "didn't get that"
      const free = s.customers.find((c) => !open.some((j) => j.customerId === c.id))!;
      for (const tpl of ['{n} ka order ready hai', '{n} ready', '{n} ka {w} ready']) out.push({ trade: t.id, cat: 'ready-none', say: [tpl.replace('{n}', first(free.name).toLowerCase()).replace('{w}', words[0])], want: { k: 'helpful' } });
      const svc = t.services.filter((x) => !x.minutes);
      NEWJOB.forEach((tpl, k) => {
        const c = pick(people, k + 3), sv = pick(svc.length ? svc : t.services, k);
        const p = String(sv?.price ? sv.price * 2 : 600);
        // with no named service and no price the sentence says nothing about the order, so the right answer is to ask what it is
        const empty = !sv?.name && !tpl.includes('{p}');
        out.push({ trade: t.id, cat: 'newjob', say: [tpl.replace('{n}', first(c.name)).replace('{s}', (sv?.name ?? 'order').toLowerCase()).replace('{p}', p).replace('{v}', String(Math.min(100, Math.floor(Number(p) / 4))))], want: empty ? { k: 'ask' } : { k: 'job', who: c.name } });
      });
    }
    if (t.modules.includes('bookings')) {
      const svc = t.services.filter((x) => x.minutes);
      BOOK.forEach((tpl, k) => {
        const c = pick(people, k + 2), sv = svc.length ? pick(svc, k) : undefined;
        out.push({ trade: t.id, cat: 'booking', say: [tpl.replace('{n}', first(c.name).toLowerCase()).replace('{s}', (sv?.name ?? '').toLowerCase()).trim()], want: { k: 'booking', who: c.name } });
      });
      const today = (s.bookings ?? []).filter((b) => b.status === 'booked' && new Date(b.at).getDate() === 10);
      const name = (id?: string) => s.customers.find((c) => c.id === id)!.name;
      ['{n} aa gayi', '{n} aayi hai', '{n} aa gaye', '{n} came', '{n} ka ho gaya'].forEach((tpl, k) => {
        const b = pick(today, k);
        out.push({ trade: t.id, cat: 'came', say: [tpl.replace('{n}', first(name(b.customerId)))], want: { k: 'came', who: name(b.customerId) } });
      });
      ['{n} nahi aayi', '{n} nahi aaya', "{n} didn't come", '{n} no show'].forEach((tpl, k) => {
        const b = pick(today, k + 1);
        out.push({ trade: t.id, cat: 'noshow', say: [tpl.replace('{n}', first(name(b.customerId)))], want: { k: 'noshow', who: name(b.customerId) } });
      });
      ['{n} ka appointment cancel', '{n} ki booking cancel karo', 'cancel {n} booking'].forEach((tpl, k) => {
        const b = pick(today, k);
        out.push({ trade: t.id, cat: 'cancel', say: [tpl.replace('{n}', first(name(b.customerId)))], want: { k: 'cancel', who: name(b.customerId) } });
      });
      for (const q of INFO_BOOK) out.push({ trade: t.id, cat: 'query', say: [q], want: { k: 'info' } });
    }
    // ---- the hard wave: misheard names, odd number formats, English, run-on speech, corrections
    const typo = (n: string) => { const f = first(n).toLowerCase(); return f.length > 4 ? f.slice(0, 2) + f.slice(3) : f + f.slice(-1); };
    const ODD: [string, number][] = [['1k', 1000], ['Rs. 500', 500], ['5 sau', 500], ['₹ 450', 450], ['1,200', 1200], ['2 hazaar', 2000], ['ek sau bees', 120], ['sadhe teen sau', 350], ['500/-', 500], ['pachaas', 50]];
    const HARD_CREDIT = ['{n} ke {a} likho', '{n} ka na woh {a} udhaar', 'write {a} for {n}', '{n} took {a} on credit', '{n} ke naam {a}', '{n} ka {a} likh dena bhai', 'put {a} on {n}', '{n} {a} udhaar likh do jaldi'];
    const HARD_PAY = ['{n} ne {a} diye', '{n} cleared {a}', '{n} se {a} aaye', 'got {a} from {n} on gpay', '{n} ka {a} mil gaya', '{n} ne {a} phonepe kiye', '{n} {a} wapas kiye', 'payment {a} {n} se'];
    HARD_CREDIT.forEach((tpl, k) => [0, 1].forEach((v) => { const c = pick(people, k + v * 3), [a, amt] = pick(ODD, k + v); const n = v ? typo(c.name) : first(c.name); if (people.filter((p) => first(p.name).toLowerCase().startsWith(n.slice(0, 3))).length > 1) return; out.push({ trade: t.id, cat: 'hard-credit', say: [fill(tpl, n, a)], want: { k: 'credit', who: c.name, amt } }); }));
    HARD_PAY.forEach((tpl, k) => [0, 1].forEach((v) => { const c = pick(people, k + v * 5), [a, amt] = pick(ODD, k + 3 + v); const n = v ? typo(c.name) : first(c.name); if (people.filter((p) => first(p.name).toLowerCase().startsWith(n.slice(0, 3))).length > 1) return; out.push({ trade: t.id, cat: 'hard-pay', say: [fill(tpl, n, a)], want: { k: 'pay', who: c.name, amt } }); }));
    // a correction on the card: "nahi, 300"
    { const c = pick(people, 4); out.push({ trade: t.id, cat: 'correct', say: [`${first(c.name)} ke 200 likho`, 'nahi 300'], want: { k: 'credit', who: c.name, amt: 300 } }); }
    { const c = pick(people, 6); out.push({ trade: t.id, cat: 'correct', say: [`${first(c.name)} ne 500 diye`, 'nahi 400'], want: { k: 'pay', who: c.name, amt: 400 } }); }
    // "nahi", then a whole new sentence: the new one wins
    { const c = pick(people, 2), d = pick(people, 3); out.push({ trade: t.id, cat: 'switch', say: [`${first(c.name)} ke 200 likho`, 'nahi', `${first(d.name)} ne 450 diye`], want: { k: 'pay', who: d.name, amt: 450 } }); }
    out.push({ trade: t.id, cat: 'switch', say: [`${first(pick(people, 1).name)} ne 350 diye`, 'nahi', 'zoravar ke 200 likho'], want: { k: 'ask' } });
    // a new sentence instead of yes: the new one wins
    { const c = pick(people, 1), d = pick(people, 2); out.push({ trade: t.id, cat: 'switch', say: [`${first(c.name)} ke 200 likho`, `${first(d.name)} ne 300 diye`], want: { k: 'pay', who: d.name, amt: 300 } }); }
    // ---- Devanagari, as Chrome's and the built-in Hindi recognisers write it
    {
      const devPeople = people.filter((c) => DEV_NAME[first(c.name)]);
      const dn = (c: { name: string }) => DEV_NAME[first(c.name)];
      DEV_CREDIT.forEach((tpl, k) => { const c = pick(devPeople, k), [a, amt] = pick(DEV_AMTS, k); out.push({ trade: t.id, cat: 'dev-credit', say: [fill(tpl, dn(c), a)], want: { k: 'credit', who: c.name, amt } }); });
      DEV_PAY.forEach((tpl, k) => { const c = pick(devPeople, k + 2), [a, amt] = pick(DEV_AMTS, k + 3); out.push({ trade: t.id, cat: 'dev-pay', say: [fill(tpl, dn(c), a)], want: { k: 'pay', who: c.name, amt } }); });
      DEV_TASK.forEach((tpl, k) => { const c = pick(devPeople, k); out.push({ trade: t.id, cat: 'dev-task', say: [fill(tpl, dn(c), '')], want: { k: 'task' } }); });
      DEV_INFO.forEach((q) => out.push({ trade: t.id, cat: 'dev-query', say: [q], want: { k: 'info' } }));
      DEV_BAL.forEach((tpl, k) => { const c = pick(devPeople, k + 1); out.push({ trade: t.id, cat: 'dev-query', say: [fill(tpl, dn(c), '')], want: { k: 'info' } }); });
      { const c = pick(devPeople, 3); out.push({ trade: t.id, cat: 'dev-credit', say: [`${dn(c)} के 200 लिखो`, 'हां'], want: { k: 'credit', who: c.name, amt: 200 } }); }
      { const c = pick(devPeople, 5); out.push({ trade: t.id, cat: 'dev-pay', say: [`${dn(c)} ने 500 दिए`, 'नहीं 400'], want: { k: 'pay', who: c.name, amt: 400 } }); }
      if (t.modules.includes('jobs')) {
        const open = (s.jobs ?? []).filter((j) => j.status === 'open' && j.stage < readyStage(j) && DEV_NAME[first(s.customers.find((c) => c.id === j.customerId)!.name)]);
        DEV_READY.forEach((tpl, k) => { const j = pick(open, k); if (!j) return; const c = s.customers.find((x) => x.id === j.customerId)!; out.push({ trade: t.id, cat: 'dev-ready', say: [fill(tpl, dn(c), '')], want: { k: 'ready', who: c.name } }); });
      }
      if (t.modules.includes('bookings')) DEV_BOOK.forEach((tpl, k) => { const c = pick(devPeople, k + 2); out.push({ trade: t.id, cat: 'dev-booking', say: [fill(tpl, dn(c), '')], want: { k: 'booking', who: c.name } }); });
      for (const q of ['हां', 'नहीं', 'हेलो', 'अच्छा']) out.push({ trade: t.id, cat: 'dev-stray', say: [q], want: { k: 'none' } });
    }
    // ---- plain commands with full names, as typed or tapped
    {
      const g = (cat: string, say: string, want: Want) => out.push({ trade: t.id, cat: 'plain', say: [say], want });
      people.slice(0, 4).forEach((c, k) => {
        g('', `${c.name} ke ${200 + k * 50} likho ${k % 2 ? 'cheeni' : ''}`.trim(), { k: 'credit', who: c.name, amt: 200 + k * 50 });
        g('', `${c.name} ne ${300 + k * 100} diye ${k % 2 ? 'upi' : 'cash'}`, { k: 'pay', who: c.name, amt: 300 + k * 100 });
        g('', `${c.name} ne ${150 + k} diye`, { k: 'pay', who: c.name, amt: 150 + k });
        g('', `${c.name} ka kitna baaki hai`, { k: 'info' });
      });
      for (const q of ['aaj kya hai', 'aaj kitna aaya', 'kis kis ke paise baaki hain']) g('', q, { k: 'info' });
      g('', 'yaad dilana kal 10 baje bijli ka bill bharna hai', { k: 'task' });
      g('', `yaad dilana ${first(people[1].name)} ko call karna hai shaam 5 baje`, { k: 'task' });
      if (t.modules.includes('jobs')) {
        const open = (s.jobs ?? []).filter((j) => j.status === 'open');
        const notReady = open.filter((j) => j.stage < readyStage(j));
        const nm = (id: string) => s.customers.find((c) => c.id === id)!.name;
        notReady.slice(0, 2).forEach((j) => g('', `${nm(j.customerId)} ka order ready`, { k: 'ready', who: nm(j.customerId) }));
        open.slice(0, 2).forEach((j) => g('', `${nm(j.customerId)} ne le liya`, { k: 'given', who: nm(j.customerId) }));
        const sv = t.services.find((x) => !x.minutes) ?? t.services[0];
        g('', `naya order ${people[3].name} ${(sv?.name ?? 'order').toLowerCase()} ${sv?.price ? sv.price * 2 : 600}`, { k: 'job', who: people[3].name });
        g('', `naya order ${people[2].name} ${(sv?.name ?? 'order').toLowerCase()} ${sv?.price ? sv.price * 3 : 900} advance ${Math.min(100, Math.floor((sv?.price ? sv.price * 3 : 900) / 4))} friday tak`, { k: 'job', who: people[2].name });
        g('', 'kitne order ready hain', { k: 'info' });
      }
      if (t.modules.includes('bookings')) {
        const sv = t.services.find((x) => x.minutes);
        g('', `${people[2].name} kal 4 baje ${(sv?.name ?? '').toLowerCase()}`.trim(), { k: 'booking', who: people[2].name });
        g('', `${people[3].name} parso shaam 6 baje`, { k: 'booking', who: people[3].name });
        g('', `${people[1].name} saturday 11 baje ${(sv?.name ?? '').toLowerCase()}`.trim(), { k: 'booking', who: people[1].name });
        const today = (s.bookings ?? []).filter((b) => b.status === 'booked' && new Date(b.at).getDate() === 10);
        const nm = (id?: string) => s.customers.find((c) => c.id === id)!.name;
        if (today[0]) g('', `${nm(today[0].customerId)} aa gayi`, { k: 'came', who: nm(today[0].customerId) });
        if (today[1]) g('', `${nm(today[1].customerId)} nahi aayi`, { k: 'noshow', who: nm(today[1].customerId) });
        if (today[0]) g('', `${nm(today[0].customerId)} ki booking cancel karo`, { k: 'cancel', who: nm(today[0].customerId) });
        g('', 'agla appointment kab hai', { k: 'info' });
      }
    }
    // ---- messy, hurried speech: fillers, restarts, odd word order, repeated words
    {
      const m = (say: string, want: Want) => out.push({ trade: t.id, cat: 'messy', say: [say], want });
      MESSY_CREDIT.forEach((tpl, k) => { const c = pick(people, k), d = pick(people, k + 1), [a, amt] = pick(AMTS, k); m(tpl.replace(/\{n\}/g, first(c.name).toLowerCase()).replace('{o}', first(d.name).toLowerCase()).replace('{a}', a), { k: 'credit', who: c.name, amt }); });
      MESSY_PAY.forEach((tpl, k) => { const c = pick(people, k + 2), d = pick(people, k + 3), [a, amt] = pick(AMTS, k + 4); m(tpl.replace(/\{n\}/g, first(c.name).toLowerCase()).replace('{o}', first(d.name).toLowerCase()).replace('{a}', a), { k: 'pay', who: c.name, amt }); });
      MESSY_BAL.forEach((tpl, k) => { const c = pick(people, k + 1); m(tpl.replace('{n}', first(c.name).toLowerCase()), { k: 'info' }); });
      MESSY_NONE.forEach((q) => m(q, { k: 'none' }));
    }
    // ---- everyday asks beyond the khata
    {
      const e = (say: string[], want: Want) => out.push({ trade: t.id, cat: 'everyday', say, want });
      const owing = people.filter((c) => balanceOf(s.ledger, c.id) > 0);
      EV_HELP.forEach((q) => e([q], { k: 'info' }));
      EV_SOCIAL.forEach((q) => e([q], { k: 'info' }));
      EV_TOTAL.forEach((q) => e([q], { k: 'info' }));
      EV_TAKINGS.forEach((q) => e([q], { k: 'info' }));
      EV_SALE.forEach(([q, amt]) => e([q], { k: 'sale', amt }));
      EV_SHARE.forEach((tpl, k) => { const c = pick(people, k); e([tpl.replace('{n}', variants(c.name, k))], { k: 'share', who: c.name }); });
      EV_SETTLE.forEach((tpl, k) => { const c = owing.length ? pick(owing, k) : undefined; if (c) e([tpl.replace('{n}', variants(c.name, k + 1))], { k: 'pay', who: c.name, amt: balanceOf(s.ledger, c.id) }); });
      EV_FIX.forEach((tpl, k) => { const c = pick(people, k + 1), n = first(c.name).toLowerCase(); e([`${n} ke 200 likho`, 'haan', tpl.replace('{n}', n)], { k: 'fix', who: c.name, amt: 300 }); });
      EV_PHONE.forEach((tpl, k) => { const c = pick(people, k + 2); e([tpl.replace('{n}', variants(c.name, k))], { k: 'phone', who: c.name }); });
      EV_PHONE_ASK.forEach((tpl, k) => { const c = pick(people, k + 3); e([tpl.replace('{n}', first(c.name))], { k: 'info' }); });
      EV_PAGE.forEach(([q, page]) => e([q], { k: 'page', page }));
      EV_INFO.forEach((q) => e([q], { k: 'info' }));
      if (s.suppliers?.length) { const sp = first(s.suppliers[0].name); [`${sp} ko 5000 diye`, `${sp} ka kitna dena hai`].forEach((q) => e([q], { k: 'info' })); }
      EV_DONE.forEach(([add, fin]) => e([add, 'haan', fin], { k: 'done_task' }));
      EV_BOUGHT.forEach((q) => e([q], { k: 'bought' }));
    }
    // ---- the dashboard by command: orders, appointments, customers, to-dos, buying list, the day
    {
      const d = (say: string[], want: Want) => out.push({ trade: t.id, cat: 'dashboard', say, want });
      const n = first(people[0].name), nm = people[0].name;
      const EG: Record<string, string> = { tailor: 'blouse 450 Friday tak', bakery: 'chocolate cake 800 Saturday', laundry: '12 kapde press 120 kal tak', repair: 'screen badalna 1500 kal tak', tiffin: '50 thali 4000 Sunday', homeservice: 'AC service 600 kal' };
      ['kitne customers hain', 'how many customers do I have', 'din ka haal batao', 'kya urgent hai', 'customer list dikhao'].forEach((q) => d([q], { k: 'info' }));
      d([`${n} ka address kya hai`], { k: 'info' });
      // a new customer: the name, the address and the nickname each in its own place, and no money
      d(['add new customer joginder ghar 607'], { k: 'newcust', name: 'Joginder', flat: '607' });
      d(['naya customer joginder ghar chhe sau saat'], { k: 'newcust', name: 'Joginder', flat: '607' });
      const rest = t.id === 'tiffin' ? ['veg', 'nahi', 'lunch', 'bas'] : []; // the tiffin form asks on
      d(['add new customer', 'joginder ghar 607', ...rest], { k: 'newcust', name: 'Joginder', flat: '607' });
      d(['add new customer', 'joginder ghar chhe sau saat', ...rest], { k: 'newcust', name: 'Joginder', flat: '607' });
      d(['add new customer joginder flat 302 sai residency nickname pappu'], { k: 'newcust', name: 'Joginder', flat: '302', building: 'Sai Residency', nick: 'Pappu' });
      d(['naya customer joginder ghar number 607 aur nickname pappu'], { k: 'newcust', name: 'Joginder', flat: '607', nick: 'Pappu' });
      d([`${n} ka address 302 Sai Residency hai`], { k: 'address', who: nm });
      d([`${n} ka address B-12 Green Park save karo`], { k: 'address', who: nm });
      ['add a to-do call plumber', 'new task bank jaana', 'create a reminder pay the electricity bill'].forEach((q) => d([q], { k: 'task' }));
      if (t.modules.includes('stock')) ['add rice to shopping list', 'buying list mein aata daalo', 'shopping list mein 2 kilo dal likho'].forEach((q) => d([q], { k: 'order_list' }));
      if (t.modules.includes('jobs') && EG[t.id]) {
        const eg = EG[t.id];
        d([`add new order for ${n}`, eg], { k: 'job', who: nm });
        d([`create order for ${n} ${eg}`], { k: 'job', who: nm });
        d([`${n} ka naya order likho`, eg], { k: 'job', who: nm });
        d([`new order for ${n} ${eg}`], { k: 'job', who: nm });
        ['kaunse orders pending hain', 'aaj kaunse orders dene hain', 'orders dikhao', 'kitne orders baaki hain', 'which orders are pending'].forEach((q) => d([q], { k: 'info' }));
        const j = (s.jobs ?? []).find((x) => x.status === 'open');
        const jn = j && s.customers.find((x) => x.id === j.customerId);
        if (jn) {
          d([`${first(jn.name)} ke order ka status kya hai`], { k: 'info' });
          d([`${first(jn.name)} ka order kab tak hoga`], { k: 'info' });
          d([`cancel ${first(jn.name)} order`], { k: 'job_cancel' });
          d([`${first(jn.name)} ka order cancel karo`], { k: 'job_cancel' });
          d([`${first(jn.name)} ka order ready ho gaya`], { k: 'helpful' });
        }
      }
      if (t.modules.includes('bookings')) {
        d([`book appointment for ${n} tomorrow at 4`], { k: 'booking', who: nm });
        d([`add new booking for ${n}`, 'kal 11 baje'], { k: 'booking', who: nm });
        d([`${n} ka appointment book karo`, 'parso 3 baje'], { k: 'booking', who: nm });
        ['aaj ke appointments', 'kal kitne appointments hain', 'aaj kaunse appointments hain', 'appointments today'].forEach((q) => d([q], { k: 'info' }));
        const NOW0 = new Date(2026, 11, 10, 11, 0).getTime();
        const b = (s.bookings ?? []).filter((x) => x.status === 'booked' && x.at >= NOW0 && x.customerId).sort((a, z) => a.at - z.at)[0];
        const bn = b && s.customers.find((x) => x.id === b.customerId);
        if (bn) {
          d([`${first(bn.name)} ka appointment parso shift karo`], { k: 'moved' });
          d([`move ${first(bn.name)} appointment to friday 3 pm`], { k: 'moved' });
          d([`${first(bn.name)} ka appointment kal 6 baje kar do shift`], { k: 'moved' });
        }
      }
      if (t.modules.includes('plans')) {
        d(['aaj kitne deliveries hain'], { k: 'info' });
        // a plan started by command, in every trade with plans (kirana and dairy included)
        const fresh = people.find((p) => !(s.subscriptions ?? []).some((x) => x.customerId === p.id && !x.stopped));
        if (fresh) {
          d([`start daily plan for ${first(fresh.name)} 90 rupees`], { k: 'plan', who: fresh.name, rate: 90 });
          d([`${first(fresh.name)} ka naya plan shuru karo 120 rupay roz`], { k: 'plan', who: fresh.name, rate: 120 });
          d([`${first(fresh.name)} ka kal band`], { k: 'info' });          // no plan: says so, no to-do
          d([`${first(fresh.name)} ko aaj nahi chahiye`], { k: 'info' });
        }
        // a day off for somebody with a plan: aaj is today, kal is tomorrow
        const sub = (s.subscriptions ?? []).find((x) => !x.stopped && (x.repeat ?? 'daily') === 'daily' && people.some((p) => p.id === x.customerId));
        const sp = sub && people.find((p) => p.id === sub.customerId);
        if (sp) {
          d([`${first(sp.name)} ko aaj nahi chahiye`], { k: 'skip', day: 0 });
          d([`aaj ${first(sp.name)} ka ${sub!.item.toLowerCase()} nahi`], { k: 'skip', day: 0 });
          d([`${first(sp.name)} ka kal band`], { k: 'skip', day: 1 });
        }
      }
    }
    if (t.modules.includes('jobs')) for (const q of INFO_JOBS) out.push({ trade: t.id, cat: 'query', say: [q], want: { k: 'info' } });
  }
  return out;
}

// ---------------------------------------------------------------- running and judging
export interface Ran { c: Case; ok: boolean; why: string; turns: number; log: string[] }
const DIDNT = /didn't get|samajh nahi/i;

export function run(c: Case, shop: ShopData = sample(c.trade), lang: Lang = 'hi'): Ran {
  let s = shop;
  const before = s;
  const log: string[] = [];
  let r = chat(s, c.say, lang);
  let effects: Effect[] = r.out.flatMap((o) => o.effects);
  r.out.forEach((o) => log.push(`> ${o.said}\n  [${o.tone}] ${o.en}${o.chips.length ? ` {${o.chips.join(' / ')}}` : ''}`));
  const firstReply = r.out[r.out.length - 1];
  let turns = c.say.length;
  // the owner answers the card: yes, or the obvious button
  let lines = [...c.say];
  for (let k = 0; k < 3 && c.want.k !== 'ask'; k++) {
    const last = r.out[r.out.length - 1];
    let ans: string | null = null;
    if (last.tone === 'confirm') ans = last.chips.some((x) => /cash/i.test(x)) ? 'cash' : 'haan';
    if (last.tone === 'ask' && /large amount|Did you mean/i.test(last.en)) ans = 'haan'; // the owner checks and says yes
    const who = 'who' in c.want ? c.want.who : '';
    if (last.tone === 'ask' && who && last.chips.includes(who)) ans = `@${before.customers.find((x) => x.name === who)!.id}`; // taps the right name
    if (!ans) break;
    lines = [...lines, ans];
    r = chat(before, lines, lang);
    effects = r.out.flatMap((o) => o.effects);
    const o = r.out[r.out.length - 1];
    log.push(`> ${ans}\n  [${o.tone}] ${o.en}${o.chips.length ? ` {${o.chips.join(' / ')}}` : ''}`);
    turns++;
  }
  s = r.s;
  const nameOf = (id?: string) => s.customers.find((x) => x.id === id)?.name ?? '';
  const isWho = (id: string | undefined, who: string) => nameOf(id) === who;
  const w = c.want;
  const j = (id: string) => (s.jobs ?? []).find((x) => x.id === id) ?? (before.jobs ?? []).find((x) => x.id === id);
  const b = (id: string) => (s.bookings ?? []).find((x) => x.id === id);
  let ok = false;
  switch (w.k) {
    case 'credit': ok = effects.some((e) => e.type === 'ledger' && e.entry.kind === 'credit' && e.entry.delta === w.amt && isWho(e.entry.customerId, w.who)); break;
    case 'pay': ok = effects.some((e) => (e.type === 'ledger' && (e.entry.kind === 'payment' || e.entry.kind === 'settlement') && e.entry.delta === -w.amt && isWho(e.entry.customerId, w.who)) || (e.type === 'income' && e.income.amount === w.amt && isWho(e.income.customerId, w.who))); break;
    case 'ready': ok = effects.some((e) => e.type === 'job_stage' && isWho(j(e.id)?.customerId, w.who) && e.stage === readyStage(j(e.id)!)); break;
    case 'given': ok = effects.some((e) => e.type === 'job_stage' && isWho(j(e.id)?.customerId, w.who) && e.stage === j(e.id)!.stages.length - 1); break;
    case 'job': ok = effects.some((e) => e.type === 'job' && isWho(e.job.customerId, w.who)); break;
    case 'booking': ok = effects.some((e) => e.type === 'booking' && isWho(e.booking.customerId, w.who)); break;
    case 'came': ok = effects.some((e) => e.type === 'booking_status' && e.status === 'done' && isWho(b(e.id)?.customerId, w.who)); break;
    case 'noshow': ok = effects.some((e) => e.type === 'booking_status' && e.status === 'no_show' && isWho(b(e.id)?.customerId, w.who)); break;
    case 'cancel': ok = effects.some((e) => e.type === 'booking_status' && e.status === 'cancelled' && isWho(b(e.id)?.customerId, w.who)); break;
    case 'task': ok = effects.some((e) => e.type === 'task'); break;
    case 'info': ok = !effects.length && !DIDNT.test(firstReply.en) && (firstReply.tone === 'info' || firstReply.tone === 'ok'); break;
    case 'ask': ok = !effects.length && (firstReply.tone === 'ask' || (firstReply.tone === 'confirm' && firstReply.chips.length > 2)); break;
    case 'none': ok = !effects.length && !DIDNT.test(firstReply.en); break;
    case 'helpful': ok = !DIDNT.test(firstReply.en) && firstReply.tone !== 'error'; break;
    case 'sale': ok = effects.some((e) => e.type === 'income' && e.income.amount === w.amt && !e.income.customerId); break;
    case 'fix': ok = effects.some((e) => e.type === 'ledger' && e.entry.kind === 'reversal') && effects.some((e) => e.type === 'ledger' && e.entry.kind === 'credit' && e.entry.delta === w.amt && isWho(e.entry.customerId, w.who)); break;
    case 'phone': ok = effects.some((e) => e.type === 'customer_info' && !!e.change.phone && isWho(e.customerId, w.who)); break;
    case 'share': ok = !effects.length && r.out.some((o) => !!o.share && isWho(o.share, w.who)); break;
    case 'page': ok = !effects.length && r.out.some((o) => o.page === w.page); break;
    case 'done_task': ok = effects.some((e) => e.type === 'todo' && e.change.status === 'done'); break;
    case 'bought': ok = effects.some((e) => e.type === 'purchase'); break;
    case 'job_cancel': ok = effects.some((e) => e.type === 'job_cancel'); break;
    case 'moved': ok = effects.some((e) => e.type === 'booking_move'); break;
    case 'address': ok = effects.some((e) => e.type === 'customer_info' && !!(e.change.flat || e.change.building || e.change.place) && isWho(e.customerId, w.who)); break;
    case 'order_list': ok = effects.some((e) => e.type === 'order'); break;
    case 'plan': ok = effects.some((e) => e.type === 'subscription' && e.next.rate === w.rate && isWho(e.next.customerId, w.who)); break;
    case 'newcust': { const c = s.customers.find((x) => x.name === w.name && !before.customers.some((y) => y.id === x.id)); ok = !!c && c.flat === w.flat && c.building === w.building && (w.nick ? c.aliases.includes(w.nick) : true) && s.ledger.length === before.ledger.length; break; }
    case 'skip': { const day0 = new Date(2026, 11, 10).getTime() + w.day * 86400000; ok = effects.some((e) => e.type === 'pause' && e.pause.from === day0); break; }
  }
  // nothing said in passing may end up as the item: "— umm woh", "— aaya"
  const card = r.out.find((o) => o.tone === 'confirm')?.en ?? '';
  const itemPart = /— ₹[\d,.]+ \w+ — ([^.]*)/.exec(card)?.[1] ?? '';
  const leak = /\b(umm|woh|aaya|aya|arre|accha|haan|toh|bhai|jaldi|dena|mil|gaya|gaye|cleared|received|got|paid|gave|owes|took|wapas)\b/i.exec(itemPart);
  if (ok && leak && (w.k === 'credit' || w.k === 'pay')) return { c, ok: false, why: `item leak: ${leak[1]}`, turns, log };
  return { c, ok, why: ok ? '' : w.k, turns, log };
}

if (process.argv[1]?.endsWith('voice-corpus.ts')) {
  const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1];
  const cases = corpus().filter((c) => (!arg('cat') || c.cat === arg('cat')) && (!arg('trade') || c.trade === arg('trade')));
  const res = cases.map((c) => run(c));
  const by = new Map<string, { n: number; ok: number; turns: number }>();
  for (const r of res) { const x = by.get(r.c.cat) ?? { n: 0, ok: 0, turns: 0 }; x.n++; x.ok += +r.ok; x.turns += r.turns; by.set(r.c.cat, x); }
  if (process.argv.includes('--fails')) {
    const seen = new Set<string>();
    for (const r of res.filter((x) => !x.ok)) {
      const key = r.c.cat + r.c.say.join('|').replace(/\d+/g, '#');
      if (seen.has(key) && !process.argv.includes('--all')) continue;
      seen.add(key);
      console.log(`✗ [${r.c.trade}/${r.c.cat}] ${r.why} want ${JSON.stringify(r.c.want)}\n${r.log.join('\n')}\n`);
    }
  }
  for (const [k, x] of by) console.log(`${k.padEnd(12)} ${x.ok}/${x.n}  avg turns ${(x.turns / x.n).toFixed(2)}`);
  const ok = res.filter((r) => r.ok).length;
  console.log(`TOTAL ${ok}/${res.length} (${((ok / res.length) * 100).toFixed(1)}%)`);
}
