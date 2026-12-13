// Everyday things a shopkeeper says that the main engines do not cover on their own:
// help, thanks, a customer's phone number, "remind Sunita" (WhatsApp), "total udhaar",
// "Pappu ka pura paisa aa gaya", "Sunita ka 200 nahi 300 tha", cash sales, the day's or
// month's takings, opening a page, ticking off a to-do, and money for a supplier.
// Each one either answers here, shows a card that saves only on a yes, or rewrites the
// sentence into one the engine already handles. Anything else returns null, unchanged.
import { markNames } from './phrases';
import { Customer, Income, LedgerEntry, Source, Supplier, Task } from './types';
import { Effect, EngineState, Page, Reply, Result, step } from './engine';
import type { WorkCtx, WorkPending } from './work';
import { done, ask, say, yesNo, workStep } from './work';
import { findCustomerByName, shopTokens } from './interpret';
import { findNumbers, formatINR, NumberSpan } from './numbers';
import { balanceOf, newId, reversedIds, reversalFor } from './ledger';
import { norm, Token } from './text';
import { isOn } from './trades';

const W = (s: string) => new Set(s.split(/\s+/).filter(Boolean).map(norm));
const DAY = 86400000;

const HELP = /^(?:help|madad|help karo|madad karo|(?:tum|aap|ap|tu) (?:kya kya|kya) kar (?:sakte|sakti|sakta) (?:ho|hain|hai)|kya kya kar sakte ho|what can you do|what do you do|how does (?:this|it) work|kaise (?:use|istemal) (?:karu|karun|karen|kare)|(?:kya|kaise) bolu|kya bol sakte hain)\b/;
const THANKS = /^(?:(?:theek|thik|achha|accha|ok|okay|chalo|haan)(?: hai)? )*(?:thank you|thanks|thank u|thanku|thnx|shukriya|dhanyavaad|dhanyawad|dhanyavad|bahut (?:badhiya|accha|achha)|great|nice|good job|very good|badhiya|shabash)(?: (?:ji|bhai|saathi|sathi|zubaani|yaar|so much|very much))*$/;
const HELLO = /^(?:hi|hello|hey|helo|namaste|namaskar|ram ram|jai shri krishna|salaam|good (?:morning|afternoon|evening)|kya haal hai|kaise ho|kaisi ho|how are you|suprabhat)(?: (?:kaise ho|kaise hain|kaisi ho|aap|kya haal hai|how are you|ji|bhai|saathi|sathi|zubaani|yaar|dost))*$/;

const PHONE_WORDS = W('number no phone mobile contact whatsapp nambar namber');
const NUMBER_WORDS = W('number nambar namber numbar contact');
const ASK_WORDS = W('kya batao bolo dikhao what whats tell show kitna');
const SEND = /\b(?:bhejo|bhej do|bhejdo|bhej de|bhejna hai|bhej dijiye|send|whatsapp karo|whatsapp kar do|message karo|message kar do|msg karo|sms karo)\b/;
const REMIND = /\b(?:reminder|yaad dila(?:o|do|na|dijiye)?|remind|tagada|tagaada|message|msg|whatsapp|hisaab|hisab|statement|bill)\b/;
const FOR_ME = /\b(?:mujhe|muje|me|remind me|yaad dilana|kal|parso|baje|tomorrow|tonight|subah|shaam|sham)\b/;
const EVERYONE = /\b(?:sab|sabko|sab ko|sabhi|sabhi ko|saare|sare|everyone|everybody|all)\b/;
const TOTAL = /\b(?:total|kul|sab mila(?:ke|kar)|saara|sara|overall|poora|pura)\b.*\b(?:udhaar|udhar|baaki|baki|lena|lene|owed|outstanding|due|market mein)\b|\b(?:udhaar|udhar|baaki|khata|khate)\b.*\b(?:list|suchi|sab)\b|^(?:khata|udhaar|udhar|baaki) (?:dikhao|batao|kholo)$|\bhow much (?:is )?(?:owed|outstanding|due) (?:to me|in total)?\b|\btotal (?:udhaar|udhar|credit|outstanding|dues)\b/;
const ALL_WORDS = /\b(?:pura|poora|pure|poore|sara|saara|sare|saare|full|all|everything|clear|cleared|settle|settled|saaf|chukta|chuka|khatam)\b/;
const PAID_WORDS = /\b(?:aa gaya|aa gaye|aagaya|mil gaya|mil gaye|de diya|de diye|diya|diye|chuka diya|chukaya|clear ho gaya|clear kar diya|clear karo|saaf ho gaya|saaf karo|settle ho gaya|settle karo|settled|paid|cleared|mark)\b/;
const MONEY_WORDS = /\b(?:paisa|paise|hisaab|hisab|khata|account|payment|udhaar|udhar|baaki|dues|balance)\b/;
const SALE = /\b(?:bikri|bikri hui|sale|sales|sold|becha|bechi|beche|bech diya|galla|gallah|galle|counter|nagad bikri|cash sale|dhanda|dhandha|kamai|kamaai|income)\b/;
/** money earned without a sale or a customer: "aaj 1000 rupay kamaye", "made 1500 today", "aaj 1000 aaye" */
const EARNED = /\b(?:kamaye|kamaya|kamayi|kamaaye|kamaaya|kamaayi|kamaae|kamae|kamaai|kamaee|kamaai hui|kamai hui|kama liye|kama liya|earned|earn|made|aamdani|amdani)\b|\b(?:aaj|today)\b.*\b(?:aaye|aaya|aayi|aa gaye|aa gaya|mile|mila|came in)\b/;
const QUESTION = /\b(?:kitna|kitni|kitne|how much|how many|what|kya|batao|bolo|dikhao|show|total|hua|hui|huye)\b/;
const UPI = /\b(?:upi|gpay|phonepe|paytm|online|qr|scan|google pay|bhim)\b/;
const PERIOD: [RegExp, 'today' | 'yesterday' | 'week' | 'month' | 'lastmonth'][] = [
  [/\b(?:pichle|pichhle|last|previous) (?:mahine|mahina|month)\b/, 'lastmonth'],
  [/\b(?:is|iss|this|yeh|ye) (?:mahine|mahina|month)\b|\bmahine (?:ka|bhar)\b|\bmonthly\b/, 'month'],
  [/\b(?:is|iss|this) (?:hafte|hafta|week)\b|\bhafte (?:ka|bhar)\b|\bweekly\b/, 'week'],
  [/\b(?:kal|yesterday)\b/, 'yesterday'],
  [/\b(?:aaj|today|abhi tak)\b/, 'today'],
];
const SUMMARY = /\b(?:hisaab|hisab|summary|report|collection|kamai|kamaai|bikri|sale|sales|sold|income|takings|total|kitna aaya|kitne aaye|paise aaye|kya hua)\b/;

const PAGES: [RegExp, Page][] = [
  [/\b(?:settings?|setting|seting|sett?ings)\b/, 'settings'],
  [/\b(?:to-?do|todo|kaam ki list|kaam|task|tasks|reminders?)\b/, 'todo'],
  [/\b(?:collect|wasooli|wasuli|vasooli|tagada)\b/, 'collect'],
  [/\b(?:paise|paisa|money|hisaab|hisab|kamai|income|galla)\b/, 'money'],
  [/\b(?:customers?|grahak|log|people|khate|khata list|contacts?)\b/, 'people'],
  [/\b(?:stock|maal|inventory|restock)\b/, 'stock'],
  [/\b(?:orders?|jobs?)\b/, 'jobs'],
  [/\b(?:bookings?|appointments?)\b/, 'bookings'],
  [/\b(?:plans?|deliver(?:y|ies)|tiffin|doodh wale)\b/, 'plans'],
  [/\b(?:today|aaj|home|ghar|main screen|shuru)\b/, 'today'],
];
const OPEN = /\b(?:kholo|khol do|kholdo|khol|dikhao|dikha do|open|show|le chalo|jao|chalo|go to|go back|wapas jao|par jao|pe jao)\b/;

const DONE_WORDS = /\b(?:ho gaya|ho gayi|ho gaye|hogaya|kar diya|kar di|kar liya|done|finished|complete|completed|khatam|nipat gaya)\b/;
const TASK_WORDS = /\b(?:kaam|task|to-?do|todo|reminder|wala|wali|wale)\b/;
const TASK_STOP = W('ka ki ke ko ne se mein me par pe aur hai ho gaya gayi gaye kar diya di liya done wala wali wale kaam task todo reminder the a to is mark as finished complete completed khatam');

interface Seen { text: string; toks: Token[]; nums: NumberSpan[]; customer?: Customer; mention?: string; many?: boolean; guess?: boolean }

function look(text: string, ctx: WorkCtx): Seen {
  const toks = shopTokens(text, ctx, 'hi');
  const hit = findCustomerByName(toks, new Set(), ctx.customers);
  const customer = hit?.match.status === 'resolved' ? hit.match.item : undefined;
  const many = hit?.match.status === 'ambiguous' || hit?.match.status === 'guess';
  const guess = hit?.match.status === 'guess';
  const nums = findNumbers(toks).filter((x) => !(x.text.trim().toLowerCase() === 'do' && x.start > 0 && !/^(?:ke|ka|ki|ko|ne|se|me|mein|rs|₹)$/.test(toks[x.start - 1]?.n ?? ''))).filter((x) => !/^(?:baje|baja|am|pm|tareekh|tarikh|tareek|tarik|date|minute|min|ghante|ghanta|din|kilo|kg|litre|packet)$/.test(toks[x.end]?.n ?? ''));
  return { nums, text: ` ${text.toLowerCase().replace(/[?!.,।]/g, ' ').replace(/\s+/g, ' ').trim()} `, toks, customer, mention: hit?.match.mention, many, guess };
}

const who = (c: Customer) => c.callName ?? c.name;
const live = (ledger: LedgerEntry[]) => { const gone = reversedIds(ledger); return ledger.filter((e) => e.kind !== 'reversal' && !gone.has(e.id)); };
const confirmCard = (state: EngineState, en: string, hi: string, effects: Effect[], okEn: string, okHi: string, savedIds: string[]): Result => {
  const lang = state.lang;
  const card = say(lang, 'confirm', en, hi, { chips: yesNo(lang) });
  const w: WorkPending = { at: 'confirm', d: { k: 'effects', effects, ok: say(lang, 'ok', okEn, okHi), savedIds }, card };
  return ask(state, w);
};
/** Hand a rewritten sentence to the engines (never back to this module). */
function rewrite(state: EngineState, text: string, ctx: WorkCtx, source: Source, extra: Partial<Reply> = {}, khataOnly = false): Result {
  const input = { kind: 'text' as const, text: markNames(text, ctx.customers), source, via: 'mic' as const };
  const r = (khataOnly ? null : workStep({ ...state, work: undefined }, input, ctx)) ?? step({ ...state, work: undefined }, input, ctx);
  return { ...r, reply: { ...r.reply, ...extra } };
}

function supplierIn(toks: Token[], suppliers: Supplier[]): Supplier | undefined {
  const words = new Set(toks.map((t) => t.n));
  return suppliers.find((s) => [s.name, ...s.aliases].some((n) => { const k = norm(n.split(/\s+/)[0] ?? ''); return k.length > 1 && words.has(k); }));
}

function range(kind: 'today' | 'yesterday' | 'week' | 'month' | 'lastmonth', now: number): { from: number; to: number; en: string; hi: string } {
  const d = new Date(now); d.setHours(0, 0, 0, 0);
  const start = d.getTime();
  if (kind === 'today') return { from: start, to: start + DAY, en: 'Today', hi: 'Aaj' };
  if (kind === 'yesterday') return { from: start - DAY, to: start, en: 'Yesterday', hi: 'Kal' };
  if (kind === 'week') { const back = (d.getDay() + 6) % 7; return { from: start - back * DAY, to: start + DAY, en: 'This week', hi: 'Is hafte' }; }
  const m = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  if (kind === 'month') return { from: m, to: start + DAY, en: 'This month', hi: 'Is mahine' };
  return { from: new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime(), to: m, en: 'Last month', hi: 'Pichhle mahine' };
}

/** Money in, sales and credit for a period, from the same records as the Money page. */
function takings(state: EngineState, ctx: WorkCtx, kind: Parameters<typeof range>[0], now: number): Result {
  const lang = state.lang;
  const r = range(kind, now);
  const inRange = (at: number) => at >= r.from && at < r.to;
  const entries = live(ctx.ledger).filter((e) => inRange(e.ts));
  const paid = entries.filter((e) => e.delta < 0 && !e.removed).reduce((s, e) => s - e.delta, 0);
  const given = entries.filter((e) => e.kind === 'credit' && e.delta > 0).reduce((s, e) => s + e.delta, 0);
  const inc = (ctx.income ?? []).filter((x) => !x.cancelled && inRange(x.at));
  const sales = inc.reduce((s, x) => s + x.amount, 0);
  const upi = inc.filter((x) => x.mode === 'upi' || x.mode === 'card').reduce((s, x) => s + x.amount, 0)
    + entries.filter((e) => e.delta < 0 && !e.removed && (e.mode === 'upi' || e.mode === 'card')).reduce((s, e) => s - e.delta, 0);
  const total = paid + sales;
  const owed = [...new Set(ctx.customers.map((c) => c.id))].reduce((s, id) => s + Math.max(0, balanceOf(ctx.ledger, id)), 0);
  if (!total && !given) {
    return done(state, say(lang, 'info', `${r.en}: nothing recorded yet. ${formatINR(owed)} is still to collect.`, `${r.hi}: abhi kuch record nahi hua. ${formatINR(owed)} lena baaki hai.`, { openPage: 'money' }));
  }
  const en = `${r.en}: ${formatINR(total)} came in (${formatINR(total - upi)} cash, ${formatINR(upi)} UPI)${sales ? `, sales ${formatINR(sales)}` : ''}${paid ? `, khata payments ${formatINR(paid)}` : ''}. Credit given ${formatINR(given)}. Still to collect: ${formatINR(owed)}.`;
  const hi = `${r.hi}: ${formatINR(total)} aaye (${formatINR(total - upi)} cash, ${formatINR(upi)} UPI)${sales ? `, bikri ${formatINR(sales)}` : ''}${paid ? `, khaate se ${formatINR(paid)}` : ''}. Udhaar diya ${formatINR(given)}. Lena baaki: ${formatINR(owed)}.`;
  return done(state, say(lang, 'info', en, hi, { openPage: 'money' }));
}

function helpReply(state: EngineState, ctx: WorkCtx): Result {
  const lang = state.lang;
  const first = ctx.customers[0]?.name.split(' ')[0] ?? 'Ramesh';
  const lines: [string, string][] = [
    [`Udhaar: "${first} ke 200 likho"`, `Udhaar: "${first} ke 200 likho"`],
    [`Payment: "${first} ne 500 diye", "${first} ne GPay se 300 bheje"`, `Payment: "${first} ne 500 diye", "${first} ne GPay se 300 bheje"`],
    [`Balance: "${first} ka kitna baaki hai", "kaun kaun ka paisa baaki hai"`, `Balance: "${first} ka kitna baaki hai", "kaun kaun ka paisa baaki hai"`],
    [`WhatsApp reminder: "${first} ko reminder bhejo"`, `WhatsApp reminder: "${first} ko reminder bhejo"`],
    [`To-do: "kal 10 baje bank jaana yaad dilana"`, `Kaam: "kal 10 baje bank jaana yaad dilana"`],
    [`Sales: "aaj 500 ki bikri hui", "aaj ka hisaab"`, `Bikri: "aaj 500 ki bikri hui", "aaj ka hisaab"`],
    [`Fix a mistake: "galti ho gayi", "${first} ka 200 nahi 300 tha"`, `Galti theek: "galti ho gayi", "${first} ka 200 nahi 300 tha"`],
  ];
  if (isOn(ctx.profile, 'jobs')) lines.splice(4, 0, [`Orders: "${first} ka blouse 450, Friday tak", "${first} ka order ready"`, `Order: "${first} ka blouse 450, Friday tak", "${first} ka order ready"`]);
  if (isOn(ctx.profile, 'bookings')) lines.splice(4, 0, [`Bookings: "${first} kal 4 baje facial"`, `Booking: "${first} kal 4 baje facial"`]);
  const tips = lines.map((l) => (lang === 'hi' ? l[1] : l[0]));
  return done(state, say(lang, 'info', 'I keep your khata and your day. Every change is saved only when you say yes.', 'Main aapka khata aur din ka kaam sambhalta hoon. Har badlaav haan kehne par hi save hota hai.', {
    tips,
    speech: lang === 'hi' ? 'Main udhaar, payment, balance, reminder, kaam aur bikri sambhal sakta hoon. Screen par misaal dekhiye.' : 'I can handle credit, payments, balances, reminders, to-dos and sales. See the examples on screen.',
  }));
}

/** "Sunita ka 200 nahi 300 tha": change her latest ₹200 entry to ₹300. */
function fixAmount(state: EngineState, s: Seen, ctx: WorkCtx, source: Source, now: number): Result | null {
  if (!s.customer || s.nums.length !== 2) return null;
  const [a, b] = s.nums;
  const between = s.toks.slice(a.end, b.start).map((x) => x.n).join(' ');
  const after = s.toks.slice(b.end).map((x) => x.n).join(' ');
  const before = s.toks.slice(0, a.start).map((x) => x.n).join(' ');
  const plain = /^(?:nahi|nahin|nai|not|na|no)(?: (?:balki|but|bas|sirf))?$/.test(between);
  const swap = /^(?:ko|se|to)$/.test(between) && /\b(?:change|badlo|badal|correct|theek)\b/.test(`${before} ${after}`);
  const should = /^(?:should be|(?:ki|ke) jaga?h?|instead of)$/.test(between);
  if (!plain && !swap && !should) return null;
  const [from, to] = [a.value, b.value];
  if (!(from > 0) || !(to > 0) || from === to) return null;
  const lang = state.lang;
  const c = s.customer;
  const old = live(ctx.ledger).filter((e) => e.customerId === c.id && Math.abs(e.delta) === from && (e.kind === 'credit' || e.kind === 'payment')).sort((a, b) => b.ts - a.ts)[0];
  if (!old) return done(state, say(lang, 'info', `I couldn't find a ${formatINR(from)} entry for ${who(c)}. Nothing changed.`, `${who(c)} ki ${formatINR(from)} wali entry nahi mili. Kuch nahi badla.`));
  const sign = old.delta > 0 ? 1 : -1;
  const fresh: LedgerEntry = { ...old, id: newId('e'), delta: sign * to, reversesId: undefined, key: undefined, items: undefined, confirmed: { by: 'mic', at: now }, source };
  const back = reversalFor(old, source);
  const kindEn = old.delta > 0 ? 'credit' : 'payment';
  const kindHi = old.delta > 0 ? 'udhaar' : 'payment';
  const date = new Date(old.ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  return confirmCard(state,
    `${who(c)}: change the ${formatINR(from)} ${kindEn} of ${date} to ${formatINR(to)}?`,
    `${who(c)}: ${date} ka ${formatINR(from)} ${kindHi} badal kar ${formatINR(to)} karun?`,
    [{ type: 'ledger', entry: back }, { type: 'ledger', entry: fresh }],
    `Changed to ${formatINR(to)}.`, `${formatINR(to)} kar diya.`, [back.id, fresh.id]);
}

export function extraStep(state: EngineState, raw: string, ctx: WorkCtx, source: Source): Result | null {
  const lang = state.lang;
  const now = ctx.now?.getTime() ?? Date.now();
  const s = look(raw, ctx);
  const t = s.text.trim();
  if (!t) return null;
  const words = t.split(' ').length;
  const amount = s.nums[0]?.value;

  // small talk and help
  if (HELP.test(t) && words <= 8) return helpReply(state, ctx);
  if (THANKS.test(t)) return done(state, say(lang, 'info', "You're welcome. I'm here whenever you need me.", 'Koi baat nahi. Jab zarurat ho, main yahin hoon.'));
  if (HELLO.test(t)) return done(state, say(lang, 'info', 'Namaste! Tell me what happened, or say "help" to hear what I can do.', 'Namaste! Bataiye kya hua, ya "help" boliye.'));

  // a customer's phone number: save one, or say it
  if (s.customer && [...s.toks].some((x) => PHONE_WORDS.has(x.n))) {
    const digits = s.text.replace(/(\d)[\s-]+(?=\d)/g, '$1').match(/(?:\+?91)?(\d{10})\b/);
    const c = s.customer;
    if (digits) {
      const phone = digits[1];
      return confirmCard(state, `Save ${who(c)}'s number: ${phone.slice(0, 5)} ${phone.slice(5)}?`, `${who(c)} ka number save karun: ${phone.slice(0, 5)} ${phone.slice(5)}?`,
        [{ type: 'customer_info', customerId: c.id, change: { phone } }], `Saved ${who(c)}'s number.`, `${who(c)} ka number save ho gaya.`, []);
    }
    if (!amount && s.toks.some((x) => NUMBER_WORDS.has(x.n)) && s.toks.some((x) => ASK_WORDS.has(x.n)) && !ctx.locked) {
      if (c.phone) return done(state, say(lang, 'info', `${who(c)}: ${c.phone}.`, `${who(c)} ka number: ${c.phone}.`, { navigate: c.id }));
      return done(state, say(lang, 'info', `No number saved for ${who(c)}. Say "${c.name.split(' ')[0]} ka number" and then the 10 digits.`, `${who(c)} ka number save nahi hai. Boliye "${c.name.split(' ')[0]} ka number" aur phir 10 ankon ka number.`));
    }
  }

  // "Sunita ka 200 nahi 300 tha"
  const fix = fixAmount(state, s, ctx, source, now);
  if (fix) return fix;

  // WhatsApp reminders: to one customer, or to everyone who owes
  if (SEND.test(s.text) && REMIND.test(s.text) && !FOR_ME.test(s.text) && !amount) {
    if (s.customer && !ctx.locked) return step({ ...state, work: undefined }, { kind: 'action', action: 'share_statement', customerId: s.customer.id, source, lang }, ctx);
    if (!s.customer && !s.many && EVERYONE.test(s.text)) return rewrite(state, 'kaun kaun ka paisa baaki hai', ctx, source, { openPage: 'collect' });
  }

  // "total udhaar kitna hai", "khata dikhao", "udhaar ki list"
  if (!s.customer && !s.many && !amount && (TOTAL.test(s.text) || TOTAL.test(t))) return rewrite(state, 'kaun kaun ka paisa baaki hai', ctx, source, { openPage: 'collect' });

  // "Pappu ka pura paisa aa gaya", "mark Pappu's account settled", "Anil ka hisaab clear karo"
  if ((s.customer || s.many) && s.mention && !amount && ALL_WORDS.test(s.text) && PAID_WORDS.test(s.text) && (MONEY_WORDS.test(s.text) || /\b(?:settled|clear|cleared|saaf)\b/.test(s.text))) {
    return rewrite(state, `${s.mention} ne pura hisaab chuka diya`, ctx, source, {}, true);
  }

  // supplier money: there are no supplier accounts, so say so plainly
  const sup = !s.customer && !s.many && !/\b(?:naya|nayi|new|add|create)\b.*\b(?:customer|grahak|client|khata|account)\b/.test(s.text) ? supplierIn(s.toks, ctx.suppliers ?? []) : undefined;
  if (sup && !/\b(?:maal|mal|saman|samaan|stock|kharida|kharide|mangaya|mangwaya|kal|parso|baje|karna|karni|karne|yaad|remind|phone|call|milna|jaana|jana|lana|tomorrow|wala|wali|kaam)\b/.test(s.text) && (amount || /\b(?:dena|dene|owe|udhaar|udhar|baaki|kitna)\b/.test(s.text))) {
    return done({ ...state, missed: raw }, say(lang, 'info', `Zubaani keeps accounts for customers, not suppliers, so nothing is saved for ${sup.name}. Save it as a to-do?`, `Zubaani grahakon ka khata rakhta hai, supplier ka nahi, isliye ${sup.name} ke liye kuch save nahi hua. Kaam ki list mein daal doon?`, {
      chips: [{ label: lang === 'hi' ? 'Save as a to-do (Kaam mein daalein)' : 'Save as a to-do', value: '+todo', kind: 'neutral' }],
    }));
  }

  // cash sales and earnings: "aaj 500 ki bikri hui", "cash sale 300", "aaj 1000 rupay kamaye"
  const sold = SALE.test(s.text);
  if (amount && (sold || EARNED.test(s.text)) && !s.customer && !s.many && !/\b(?:kitna|kitni|kitne|how much|what)\b/.test(s.text) && !/\b(?:yaad|remind|kal tak|baje)\b/.test(s.text)) {
    const value = amount;
    if (value > 0 && value <= 10000000) {
      const mode = UPI.test(s.text) ? 'upi' : 'cash';
      const day = /\b(?:kal|yesterday)\b/.test(s.text) ? now - DAY : now;
      const inc: Income = { id: newId('i'), at: day, amount: value, what: sold ? 'Sale' : 'Earnings', mode, source };
      const how = mode === 'upi' ? 'UPI' : 'cash';
      const [en, hi] = sold ? ['Sale', 'Bikri'] : ['Money in', 'Kamai'];
      return confirmCard(state, `${en}: ${formatINR(value)}, ${how}, ${day !== now ? 'yesterday' : 'today'}. Save it?`, `${hi}: ${formatINR(value)}, ${how}, ${day !== now ? 'kal' : 'aaj'}. Save karun?`,
        [{ type: 'income', income: inc }], `Saved: ${formatINR(value)} ${sold ? 'sale' : 'earned'} ${day !== now ? 'yesterday' : 'today'}.`, `Save ho gaya: ${day !== now ? 'kal' : 'aaj'} ${formatINR(value)} ki ${sold ? 'bikri' : 'kamai'}.`, [inc.id]);
    }
  }

  // "aaj kitni bikri hui", "is mahine ka hisaab", "what did I sell today", "kal kitna collection hua"
  if (!s.customer && !s.many && !amount && !ctx.locked && (SUMMARY.test(s.text) || /\bwhat did i (?:sell|make|earn)\b/.test(s.text))) {
    const p = PERIOD.find(([rx]) => rx.test(s.text))?.[1];
    const asks = QUESTION.test(s.text) || /^(?:aaj|kal|is mahine|is hafte|this month|this week|today)(?: ka| ki)? (?:hisaab|hisab|summary|report|collection|bikri|sale|sales|kamai)$/.test(t);
    if (p && asks && !(p === 'today' && /\b(?:hisaab|hisab|summary|report)\b/.test(s.text) && !SALE.test(s.text))) return takings(state, ctx, p, now);
  }

  // "10 kilo aata aaya": stock bought, said without the word "stock"
  if (!s.customer && (!s.many || s.guess) && / \d+(?:\.\d+)? (?:kilo|kg|kilos|litre|liter|ltr|packet|packets|bori|bora|peti|dabba|dabbe|carton|cartoon|box|crate|bag|bags|dozen|darjan|quintal) /.test(s.text) && / (?:aaya|aaye|aayi|aa gaya|aa gaye|aa gayi|aya|kharida|kharide|kharidi|mangaya|mangwaya|mangwaye|liya|liye|arrived|bought|came) /.test(s.text) && !/ stock | maal | mal /.test(s.text)) {
    return rewrite(state, t.replace(/ (aaya|aaye|aayi|aa gaya|aa gaye|aa gayi|aya|kharida|kharide|kharidi|mangaya|mangwaya|mangwaye|liya|liye|arrived|bought|came)\b/, ' stock $1'), ctx, source);
  }

  // "doodh kitna bacha hai": stock on the shelf is not counted
  if (!s.customer && !s.many && !amount && /\b(?:bacha|bachi|bache|baki hai stock|left in stock|stock mein kitna|stock kitna|kitna stock|how much .* left|in stock)\b/.test(s.text)) {
    return done(state, say(lang, 'info', "I don't count what is on the shelf. I keep what you bought and when, and tell you when it is usually time to restock. Opening Stock.", 'Main shelf par bacha maal nahi ginta. Kya kab kharida, woh yaad rakhta hoon aur batata hoon kab dobara mangana hota hai. Stock khol raha hoon.', { openPage: 'stock' }));
  }

  // shop expenses: "bijli ka bill 1200 diya", "kiraya 8000 diya", "paid 500 for transport"
  if (amount && !s.customer && /\b(?:bijli|light bill|electricity|kiraya|kiraaya|rent|salary|tankhwah|pagaar|pagar|staff|naukar|transport|bhada|bhaada|petrol|diesel|chai paani|kharcha|kharche|expense|expenses|gas cylinder|internet|recharge|tax)\b/.test(s.text) && !/\b(?:yaad|remind|karna|dena hai|bharna hai|kal|baje)\b/.test(s.text)) {
    return done({ ...state, missed: raw }, say(lang, 'info', `Zubaani doesn't keep shop expenses yet, so nothing is saved. Save it as a to-do instead?`, `Zubaani abhi dukaan ka kharcha nahi rakhta, isliye kuch save nahi hua. Kaam ki list mein daal doon?`, {
      chips: [{ label: lang === 'hi' ? 'Save as a to-do (Kaam mein daalein)' : 'Save as a to-do', value: '+todo', kind: 'neutral' }],
    }));
  }

  // "doodh wala kaam ho gaya": tick off the open to-do it is about
  if (DONE_WORDS.test(s.text) && TASK_WORDS.test(s.text) && !amount) {
    const said = new Set(s.toks.map((x) => x.n).filter((x) => x.length > 2 && !TASK_STOP.has(x)));
    const open = (ctx.tasks ?? []).filter((x: Task) => x.status === 'open');
    const scored = open.map((x) => { const has = new Set(x.text.toLowerCase().split(/\W+/).map(norm)); return { x, n: [...said].filter((w) => has.has(w)).length }; })
      .filter((y) => y.n > 0).sort((a, b) => b.n - a.n);
    if (scored.length && (scored.length === 1 || scored[0].n > scored[1].n)) {
      const task = scored[0].x;
      return confirmCard(state, `Mark as done: ${task.text}?`, `Ho gaya mark karun: ${task.text}?`,
        [{ type: 'todo', list: 'task', id: task.id, change: { status: 'done' } }], `Done: ${task.text}.`, `Ho gaya: ${task.text}.`, []);
    }
  }

  // "settings kholo", "to-do list dikhao", "go to today"
  if (OPEN.test(s.text) && !s.customer && !s.many && !amount && words <= 6) {
    const page = PAGES.find(([rx]) => rx.test(s.text))?.[1];
    if (page && !(page === 'collect' && ctx.locked)) {
      const name: Record<Page, [string, string]> = { stock: ['Stock', 'Stock'], settings: ['Settings', 'Settings'], todo: ['To-do list', 'Kaam ki list'], collect: ['To collect', 'Wasooli'], money: ['Money', 'Paise'], people: ['Customers', 'Grahak'], jobs: ['Orders', 'Orders'], bookings: ['Bookings', 'Bookings'], plans: ['Plans', 'Plans'], today: ['Today', 'Aaj'] };
      return done(state, say(lang, 'info', `Opening ${name[page][0]}.`, `${name[page][1]} khol raha hoon.`, { openPage: page }));
    }
  }
  return null;
}
