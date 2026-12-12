// Rule-based interpreter: one sentence, in any supported language → structured actions.
// Other languages are first rewritten into canonical Hinglish tokens (lang/front.ts).
// No LLM is needed. Customers, amounts and dates are matched by code
// (match.ts, numbers.ts, when.ts), never invented.
import { Recur, Customer, LearnedWord, OrderItem, Product, Supplier, Task, Subscription, PaymentMode, Purchase } from './types';
import { hasIndic, norm, Token, titleCase, toRoman, dropSilentA } from './text';
import { canonTokens, detectLang } from './lang/front';
import { Lang } from './lang/langs';
import { PackLang, PACKS } from './lang/packs';
import { findNumbers, NumberSpan } from './numbers';
import { bestScore, lookupProduct, matchByName, matchCustomer, MatchResult, matchFlat, ProductHit, GUESS_AT, RESOLVE_AT } from './match';
import { narrowByPlace, NEAR, placeHits } from './place';
import { accountTrigger, hasAddress, isFlatCode, NewAccount, NOT_A_NAME, parseAccount, refusesAccount } from './account';
import { halfWords, paidBack, shopGave, didNotHappen, fromAccount, gotMoney, shopTook, Source, sourceOf, looksLikeOrder, namesLastEntry, offWords, refuses, replaces, saysAdd, saysAll } from './direction';
import { asksForList, findTodos, firstOn, ListFilter, listFilter, parseEdit, takeTags, TodoEdit, wantsAllDone, wantsClearDone, wantsReopen, firstVerb, hasActionWord, isAhead, isExplicitEntry, isExplicitTodo, listChange, OpenItem, parseRepeat, Repeat, startsWithBuy, startsWithVerb, todoText, urgentWords } from './todo';
import { parsePeriod, paymentMode, Period } from './khata';
import { deliveryIntent, DELIVERY_WORDS, isActive } from './deliveries';
import { parseDateRange, parseWhen, When, DateRange } from './when';

export type { Lang };

export type IntentType =
  | 'add_credit' | 'record_payment' | 'settle_balance' | 'get_balance' | 'share_statement'
  | 'add_to_order_list' | 'add_reminder' | 'add_delivery' | 'pause_subscription' | 'undo_last'
  | 'remove_amount' | 'list_tasks' | 'complete_task' | 'cancel_task' | 'move_task'
  | 'get_history' | 'send_upi' | 'add_alias' | 'add_purchase' | 'list_restock' | 'day_summary' | 'list_collect'
  | 'add_sub' | 'list_subs' | 'sub_done' | 'sub_skip' | 'sub_bill' | 'stop_sub' | 'resume_sub'
  | 'open_account' | 'edit_task' | 'reopen_task' | 'all_done' | 'clear_done';

export type CustomerRef = MatchResult<Customer> | { status: 'none' };

export interface AmountRef {
  value?: number;
  options?: number[];     // disagreement → ask "₹15 ya ₹50?"
  confusable?: boolean;   // saat/saath, fifteen/fifty → read back with digits
  words?: string;         // as spoken
}

export interface Parsed {
  type: IntentType;
  customer: CustomerRef;
  amount: AmountRef;
  qty?: number;
  item?: ProductHit;          // matched product / learned word
  itemText?: string;          // leftover words when no product matched ("thanda", "dark chocolate")
  when?: When;
  range?: DateRange;
  supplier?: Supplier;
  text?: string;              // to-do text
  repeat?: Repeat;
  recur?: Recur;              // the full rule (every 2 weeks, on Mon and Thu)
  tags?: string[];
  collect?: number;           // this plan is to collect money from the customer
  filter?: ListFilter;
  edit?: TodoEdit['change'];
  urgent?: boolean;
  targets?: OpenItem[];       // the to-do to complete, remove or move (several: ask which)
  unit?: string;
  items?: { item: string; qty?: number; unit?: string }[]; // "buy milk, eggs and bread"
  lines?: Line[];             // what one credit was for: "100 ka doodh aur 100 ki bread"
  total?: number;             // the total said with those lines ("200 udhaar: 100 doodh, 100 bread"), if any
  view?: boolean;             // "khata dikhao"
  half?: boolean;             // "aadha chuka diya": half of what they owe
  all?: boolean;              // "poora hata do": everything they owe
  unsure?: boolean;           // add or take off? The app must ask
  account?: NewAccount;       // open_account: name and address
  paid?: boolean;             // open_account: the amount was paid in, not given on credit
  mode?: PaymentMode;         // cash, UPI, card: how money was paid in
  period?: Period;            // get_history: which days
  clash?: string[];           // two different customers were named → ask for one at a time
  heard: string;
}

export interface Interpretation {
  heard: string;
  lang: Lang;
  otherLanguage: boolean;
  actions: Parsed[];          // empty → not understood
}

export interface Ctx {
  customers: Customer[];
  suppliers: Supplier[];
  products: Product[];
  learned: LearnedWord[];
  now?: Date;
  preferred?: Lang;           // the shop's own language (Settings)
  tasks?: Task[];             // open to-dos can be completed, moved or removed by voice
  orders?: OrderItem[];
  subscriptions?: Subscription[]; // repeat deliveries
  purchases?: Purchase[];         // stock bought
}

// ---------------- vocabulary ----------------
const W = (s: string) => s.split(/\s+/).filter(Boolean).map(norm);
const set = (s: string) => new Set(W(s));

const STOP = set(`
  bheje bheja bheji bhejdiye bhejdiya
  ke ka ki ko ne se mein me main mai par pe pr aur bhi to toh hai hain he tha thi the ho hua hui gaya gayi gaye gai
  kar karo kardo karna karni karne karke kiya kiye ki kijiye kariye karein karen karde krdo kr
  do de dena dedo diya diye die dia dijiye dete lo le lena liya liye lia le gaye le gayi
  likho likh likhna likhlo likhdo likhiye add jodo jod jama jma baaki baki bacha bache bachi udhaar udhar udhari credit
  khata khaata khaate khate khatey khatte hisaab hisab hissab account
  bhej bhejo bhejna bhejdo bhejiye bhejde bhejni send
  dikhao dikha dikhana batao bata bataiye show tell kitna kitne kitni kya kaun kaunsa kaunse
  wale wala waale wali vale vala ghar flat number no house makaan
  rupaye rupay rupe rupee rupees rupiya rs paise paisa ₹ inr bucks
  aaj kal parso subah sham shaam raat dopahar baje tak abhi jaldi today tomorrow
  yaad dilana dilao dila dilaana dilaiye reminder remind laga lagao lagado set
  order list orderlist mangana mangwana mangwa manga mangao khatam khatm hone wali wala stock
  call phone fon karna karne baat
  supplier distributor dealer agency
  band pause stop ruk roko rok mat nahi nahin chahiye
  undo cancel hata hatao mita galti galat pichhli pichla last entry ulta wapas
  clear settle saaf chukta poora pura poore pure full barabar
  whatsapp watsapp statement bill
  roz daily har
  please plz pls zara jara bhai bhaiya ji jee sab haan han ok okay theek thik sahi
  buy purchase order restock need needs some more out low running run over finished we kharidna kharidni kharid kharido lana laana lani aana leke kam
  din ghante ghanta minute minutes hour hours day days week weeks month months hafte mahine baad later every each next
  todo task kaam list note remember forget don t i you it that this urgent zaroori turant asap
  rupae rupaiye rupya rupaya maine mainne mene humne hamne mujhse humse hamse mere hamare li lie leliya leliye lelia lelie leli
  mil mila mile mili milgaye milgaya vasool vasul wasool wasul took taken got received collected recovered did didn haven hasn not aaye aagaye
  half aadha aadhe aadhi lauta lota lautaa lautaye lautaya lautayi wapas chuka chukaya chukaye chukayi chukta ada utar utara utare nipta niptaya bhar bhara bhare returned repaid back paisa pese
  udhari karz karza raqam rakam dues due money amount everything cleared sara saara saare sare saari yaani yani haven hadn
  say sey s off balance minus less maaf maf
  naam raqam chhodo mujhe mujhko humko hamko crore karod
  the a an to for of from in on at by and is are was were my me please paid pay gave give get send what how much many
  packet pkt packets kg kilo litre liter ltr bottle botal piece pcs dabba box pack
  saaman saman samaan item cheez
  aadha adha
  aaya aya aayi ayi aai mili cleared settled jaldi
  umm um hmm hm uh uhh woh wo accha acha achha arre arey matlab bas yaar owes owe owed
`);

NOT_A_NAME.forEach((w) => STOP.add(w)); // "unke khate mein 300" has no customer called "Unke"

const MONEY_AFTER = set('rupaye rupay rupe rupee rupees rupiya rupae rupaiye rupya rupaya rs bucks inr');
const UNITS = set('packet pkt packets kg kilo litre liter ltr bottle botal piece pcs dabba box pack dozen darjan');
const POSSESSIVE = set('ke ka ki ko ne se say');
const FLAT_AFTER = set('wale wala waale wali vale vala number no flat ghar');
const FLAT_BEFORE = set('flat ghar house makaan');
const FLAT_NAMED = set('flat house makaan');

// intent phrases are matched against " " + normalised tokens + " "
const P = (...phrases: string[]) => phrases.map((p) => ' ' + W(p).join(' ') + ' ');

const RX = {
  undo: P('undo', 'galti se', 'galti ho', 'wapas lo', 'cancel kar', 'cancel karo', 'hata do', 'hatao', 'mita do', 'pichhli entry', 'pichla entry', 'last entry', 'ulta kar', 'ulta karo'),
  pause: P('band', 'pause', 'stop', 'mat bhejna', 'mat bhejo', 'nahi chahiye', 'nahi bhejna', 'roko', 'rok do'),
  share: P('whatsapp', 'watsapp', 'statement', 'hisaab bhej', 'hisab bhej', 'hisaab bhejo', 'bill bhej', 'send hisaab', 'send the statement'),
  delivery: P('bhejna', 'bhej dena', 'bhejo', 'bhej do', 'deliver', 'delivery', 'pahuchana', 'pahunchana', 'pahucha do', 'de aana', 'de ana', 'chhod aana', 'send'),
  reminder: P('yaad dila', 'yaad dilana', 'yaad dilao', 'yad dila', 'yaad rakhna', 'reminder', 'remind'),
  order: P('order list', 'order mein', 'list mein', 'mangana', 'mangwana', 'mangwa', 'manga lo', 'khatam', 'khatm', 'stock khatam', 'order kar', 'add to order', 'to the order list'),
  buy: P('kharidna', 'kharidni', 'kharid lo', 'kharido', 'lana hai', 'laana hai', 'lani hai', 'le aana', 'leke aana', 'out of stock', 'running out', 'running low', 'run out', 'is finished', 'are finished', 'is over', 'we need more', 'stock kam'),
  taken: P('le gaye', 'le gayi', 'le gaya', 'liya', 'liye', 'took', 'taken', 'bought'),
  settle: P('clear', 'settle', 'saaf kar', 'chukta', 'poora hisaab', 'pura hisab', 'hisaab barabar', 'full payment', 'khata band', 'nil kar'),
  balance: P('hisaab batao', 'hisaab bata do', 'hisaab bolo', 'hisaab kya hai', 'kitna hua', 'kitna', 'kitne', 'kitni', 'how much', 'balance', 'baaki hai', 'baaki hain', 'baki hai', 'kya baaki', 'bacha hai', 'dikhao', 'dikha do', 'show', 'owe'),
  view: P('dikhao', 'dikha do', 'show', 'khol', 'kholo', 'open'),
  payment: P('ne bheje', 'ne bheja', 'ne bheji', 'ne bhej diye', 'ne bhej diya', 'ne transfer kiye', 'ne transfer kiya', 'ne transfer kar diye', 'ne send kiye', 'ne diye', 'ne de diye', 'ne diya', 'ne die', 'ne de die', 'de gaye', 'de gayi', 'de gai', 'de gaya', 'de diye', 'jama', 'paid', 'pay kiya', 'pay kar diya', 'mil gaye', 'mile', 'received', 'gave', 'chukaye', 'lautaye', 'wapas kiye', 'wapas diye', 'payment'),
  credit: P('likho', 'likh do', 'likh lo', 'likhna', 'likh', 'add', 'jodo', 'jod do', 'udhaar', 'udhar', 'credit', 'khaate mein', 'khate mein', 'khate me', 'khaate me', 'khata mein', 'le gaye', 'le gayi', 'le gaya', 'liya', 'liye', 'daal do', 'dal do', 'chadha do', 'chadhao', 'put'),
};

const has = (nt: string, list: string[]) => list.some((p) => nt.includes(p));

// ---------------- main ----------------
/** One part of a credit: "Doodh ₹100". */
export interface Line { name: string; amount: number }
const TOTAL_WORDS = set('total kul milake milakar sab sabka');
const AND_WORDS = set('aur and or tatha');

/**
 * What one credit was for. "100 ka doodh aur 100 ki bread", "doodh 100, bread 50",
 * "200 udhaar: 100 doodh, 100 bread". A number before a unit ("2 kilo atta 120") is part
 * of the item. Nothing is made up: a number with no item next to it is the total, and
 * words with no number are not a line.
 */
export function linesOf(toks: Token[], skip: Set<number> = new Set()): { lines: Line[]; total?: number } | undefined {
  const all = findNumbers(toks, skip);
  const isQty = (x: NumberSpan) => !!toks[x.end] && UNITS.has(toks[x.end].n);
  const spans = all.filter((x) => !isQty(x) && !(x.start > 0 && FLAT_BEFORE.has(toks[x.start - 1].n)) && !(toks[x.end] && FLAT_AFTER.has(toks[x.end].n) && toks[x.end].n !== 'no'));
  if (spans.length < 2) return undefined;
  const isNum = new Set(spans.flatMap((x) => Array.from({ length: x.end - x.start }, (_, k) => x.start + k)));
  // a quantity like "2 kilo" stays with its item
  const qty = new Set(all.filter(isQty).flatMap((x) => Array.from({ length: x.end - x.start + 1 }, (_, k) => x.start + k)));
  const wordAt = (i: number) => !skip.has(i) && !isNum.has(i) && (qty.has(i) || (!STOP.has(toks[i].n) && !TOTAL_WORDS.has(toks[i].n) && /\p{L}/u.test(toks[i].src || toks[i].raw)));
  const said = (from: number, to: number) => toks.slice(from, to).filter((t) => wordAt(t.i)).map((t) => (hasIndic(t.src) ? t.src : t.raw)).join(' ');
  const lines: Line[] = [];
  let total: number | undefined;
  const add = (sp: NumberSpan, words: string) => {
    const saysTotal = toks.slice(Math.max(0, sp.start - 2), sp.end + 2).some((t) => TOTAL_WORDS.has(t.n));
    if (!words || saysTotal) { if (total === undefined && !lines.length) total = sp.value; else lines.push({ name: '', amount: sp.value }); return; }
    lines.push({ name: titleCase(words), amount: sp.value });
  };
  // parts joined by "aur" / "and" / a comma: one amount and its item in each
  const cuts = [-1, ...toks.flatMap((t) => (AND_WORDS.has(t.n) ? [t.i] : [])), toks.length];
  for (let k = 0; k + 1 < cuts.length; k++) {
    const from = cuts[k] + 1, to = cuts[k + 1];
    const inPart = spans.filter((x) => x.start >= from && x.end <= to);
    if (inPart.length === 1) { add(inPart[0], said(from, to)); continue; }
    if (!inPart.length) continue;
    // "100 doodh 100 bread" or "doodh 100 bread 50": the order of the first item and amount decides
    const firstWord = toks.slice(from, to).findIndex((t) => wordAt(t.i) && !qty.has(t.i));
    const numberFirst = firstWord === -1 || from + firstWord > inPart[0].start;
    inPart.forEach((sp, j) => add(sp, numberFirst ? said(sp.end, inPart[j + 1]?.start ?? to) : said(j ? inPart[j - 1].end : from, sp.start)));
  }
  // a number left without an item is never turned into one
  if (lines.some((l) => !l.name || !(l.amount > 0))) return undefined;
  if (lines.length < 2 && !(lines.length === 1 && total !== undefined)) return undefined;
  return { lines, total };
}

export function interpret(text: string, ctx: Ctx, hint?: Lang): Interpretation {
  const heard = text.trim();
  const { lang, unsupported } = detectLang(heard, ctx.preferred, hint);
  if (!heard || unsupported) return { heard, lang, otherLanguage: unsupported, actions: [] };

  const opened = openAccounts(heard, ctx, lang);
  if (opened) return { heard, lang, otherLanguage: false, actions: opened };

  const bought = creditWithLines(heard, ctx, lang);
  if (bought) return { heard, lang, otherLanguage: false, actions: [bought] };

  // Two tasks in one sentence? Split, and keep the split only if every part stands on its own.
  const parts = heard.split(splitter(lang)).map((s) => s.trim()).filter(Boolean);
  if (parts.length > 1) {
    const each = parts.map((p) => interpretOne(p, ctx, lang));
    // "buy milk, eggs and bread" is one shopping list, not three tasks
    const whole = interpretOne(heard, ctx, lang);
    if (whole?.type === 'add_to_order_list' && each[0]?.type === 'add_to_order_list' && each.slice(1).every((a) => !a || isBareItem(a))) {
      const items = parts.map((p) => interpretOne(p, ctx, lang, 'add_to_order_list'));
      if (items.every((a) => a && (a.item || a.itemText))) {
        return { heard, lang, otherLanguage: false, actions: [{ ...items[0]!, heard, items: items.map((a) => ({ item: (a!.item?.spoken ?? a!.itemText)!, qty: a!.qty, unit: a!.unit })) }] };
      }
    }
    // "Monday aur Thursday ko 2 can" is one repeat delivery
    if (whole?.type === 'add_sub' && isComplete(whole) && each.some((a) => a?.type !== 'add_sub')) return { heard, lang, otherLanguage: false, actions: [whole] };
    // one to-do that merely contains "and" or a comma stays one to-do
    const oneTodo = whole?.type === 'add_reminder' && each.some((a) => !a || !isComplete(a));
    if (!oneTodo && each.every((a) => a && isComplete(a))) return { heard, lang, otherLanguage: false, actions: each as Parsed[] };
  }
  const one = interpretOne(heard, ctx, lang);
  // "A-504 Florence building wale Mishra ji ke 300 likho": nobody like that yet, but the name and address are there
  if (one?.type === 'add_credit' && (one.customer.status === 'unknown' || one.customer.status === 'none')) {
    const { account } = parseAccount(segments(heard, ctx, lang), isStop);
    if (account.name && (account.flat || account.building)) return { heard, lang, otherLanguage: false, actions: [accountAction([heard], ctx, lang)] };
  }
  return { heard, lang, otherLanguage: false, actions: one ? [one] : [] };
}

/** "Pappu ke khate mein 100 ka doodh aur 100 ki bread": one credit with two lines, not two entries. */
function creditWithLines(heard: string, ctx: Ctx, lang: Lang): Parsed | undefined {
  // a spoken credit with its items is short; long or odd text is not worth the extra passes
  if (heard.length > 240 || heard.split(splitter(lang)).length > 8) return undefined;
  const one = interpretOne(heard.replace(/[,;+]/g, ' aur '), ctx, lang);
  if (one?.type !== 'add_credit' || one.half || one.all) return undefined;
  const toks = shopTokens(heard.replace(/[,;+]/g, ' aur '), ctx, lang);
  // the customer's own words are not an item
  const who = one.customer.status === 'resolved' || one.customer.status === 'guess' ? one.customer.item : undefined;
  const names = new Set(who ? [who.name, ...who.aliases, who.flat ?? ''].flatMap((x) => x.split(/\s+/)).map((x) => norm(x.toLowerCase())).filter(Boolean) : []);
  const mention = 'mention' in one.customer ? one.customer.mention : '';
  mention.split(/\s+/).forEach((x) => x && names.add(norm(toRoman(x).toLowerCase())));
  const skip = new Set(toks.filter((t) => names.has(t.n) || (who?.flat && t.raw === who.flat.toLowerCase())).map((t) => t.i));
  // two customers in one sentence are two entries
  const parts = heard.split(splitter(lang)).map((x) => interpretOne(x, ctx, lang));
  const ids = new Set(parts.flatMap((a) => (a && (a.customer.status === 'resolved' || a.customer.status === 'guess') ? [a.customer.item.id] : [])));
  if (ids.size > 1 || parts.some((a) => a?.customer.status === 'ambiguous')) return undefined;
  const found = linesOf(toks, skip);
  if (!found) return undefined;
  const sum = found.lines.reduce((x, l) => x + Math.round(l.amount * 100), 0) / 100;
  return { ...one, heard, lines: found.lines, total: found.total, amount: { value: found.total ?? sum }, item: undefined, itemText: undefined, qty: undefined, unit: undefined };
}

const SUPPLIER = norm('supplier'); // never a name or an item, but "supplier ko call karna" is a to-do
const isStop = (n: string) => STOP.has(n);
const segments = (text: string, ctx: Ctx, lang: Lang) => text.split(splitter(lang)).filter((x) => x?.trim()).map((x) => shopTokens(x, ctx, lang));

function accountAction(parts: string[], ctx: Ctx, lang: Lang): Parsed {
  const { account, amounts, paid } = parseAccount(parts.flatMap((x) => segments(x, ctx, lang)), isStop);
  const values = [...new Set(amounts.map((x) => x.value))];
  const amount: AmountRef = values.length > 1 ? { options: values } : values.length ? { value: values[0], confusable: amounts.some((x) => x.confusable) } : {};
  return { type: 'open_account', customer: { status: 'none' }, amount, account, paid: paid || undefined, heard: parts.join(', ') };
}

/**
 * "Mishra ji ka naya khata kholo aur unke 300 likho aur Pappu ke 50 likho":
 * the first two parts are one new account; Pappu's entry stays his own.
 */
function openAccounts(heard: string, ctx: Ctx, lang: Lang): Parsed[] | null {
  const tokens = shopTokens(heard, ctx, lang);
  const t = accountTrigger(tokens);
  if (!t) return null;
  const now = ctx.now ?? new Date();
  const nt = ' ' + tokens.map((x) => x.n).join(' ') + ' ';
  const known = findCustomerByName(tokens, new Set(), ctx.customers);
  const isKnown = (!!known && known.match.score >= RESOLVE_AT) || !!findFlat(tokens, new Set());
  if (!t.fresh) {
    // "Pappu ka khata kholo" shows his account; "Ramesh jo … mein rehta hai" is about a customer we know
    if (isKnown) return null;
    const parsed = parseAccount(segments(heard, ctx, lang), isStop);
    if (!parsed.account.name) return null;
    // living somewhere is not a reason to open an account: there must be an entry or an instruction to add
    if (!t.open && !(saysAdd(tokens) || tokens.some((x) => x.n === norm('udhaar')))) return null;
  }
  if (refusesAccount(tokens)) return [];
  // planned for later, or asked for as a to-do
  if (isExplicitTodo(nt) || has(nt, RX.reminder) || parseWhen(tokens.filter((x) => !isFlatCode(x.raw)).map((x, i) => ({ ...x, i })), now)) return null;

  const parts = heard.split(splitter(lang)).map((x) => x?.trim()).filter(Boolean);
  const out: (Parsed | string[])[] = [];
  let group: string[] | null = null, name = '', triggered = false;
  for (const part of parts) {
    const toks = shopTokens(part, ctx, lang);
    const starts = accountTrigger(toks);
    const own = starts?.fresh || starts?.open ? parseAccount([toks], isStop).account.name ?? '' : '';
    const entry = !starts ? interpretOne(part, ctx, lang) : null;
    const c = entry?.customer;
    const another = !!entry && isComplete(entry) && !!c && ['add_credit', 'record_payment', 'remove_amount'].includes(entry.type) &&
      (((c.status === 'resolved' || c.status === 'ambiguous') && c.score >= RESOLVE_AT) || (c.status === 'unknown' && !!name && !sameName(c.mention, name)));
    if (entry && another) { out.push(entry); continue; }
    if (!group || (triggered && own && name && !sameName(own, name))) { group = []; out.push(group); name = ''; triggered = false; }
    group.push(part);
    name ||= own || (parseAccount([toks], isStop).account.name ?? '');
    triggered ||= !!(starts?.fresh || starts?.open);
  }
  return out.map((x) => (Array.isArray(x) ? accountAction(x, ctx, lang) : x));
}
const sameName = (a: string, b: string) => matchByName(a, [{ name: b, aliases: [] }]).status === 'resolved';

const splitters = new Map<Lang, RegExp>();
function splitter(lang: Lang): RegExp {
  let re = splitters.get(lang);
  if (!re) {
    const own = lang in PACKS ? (PACKS[lang as PackLang].words.match(/^aur = (.*)$/m)?.[1] ?? '').split(', ').filter(Boolean) : [];
    const joiners = ['aur', 'and', 'phir', 'then', 'uske baad', 'or fir', 'fir', 'और', 'फिर', ...own].join('|');
    re = new RegExp(`(?<!\\d),(?!\\d)|[;।۔،]|\\.(?!\\d)(?=\\s|$)|\\s+(?:${joiners})\\s+`, 'i');
    splitters.set(lang, re);
  }
  return re;
}

/** Tokens in canonical form, with names recognised against this shop's people. */
export const shopTokens = (text: string, ctx: Pick<Ctx, 'customers' | 'suppliers'>, lang: Lang): Token[] =>
  canonTokens(text, lang, (w) => Math.max(bestScore(w, ctx.customers), bestScore(w, ctx.suppliers)));

/** How a word is shown back: in its own script if it has one. */
const shown = (t: Token) => (t.src && !hasIndic(t.src) ? t.raw : t.src);
const showAll = (ts: Token[]) => ts.map(shown).filter(Boolean).join(' ');

const isBareItem = (p: Parsed) => (p.type === 'add_credit' && p.customer.status === 'none') || p.type === 'add_to_order_list';

function isComplete(p: Parsed): boolean {
  switch (p.type) {
    case 'add_credit': return p.customer.status !== 'none' && (p.amount.value !== undefined || !!p.item || !!p.itemText);
    case 'record_payment': return p.customer.status !== 'none' && p.amount.value !== undefined;
    case 'remove_amount': return p.customer.status !== 'none' && (p.amount.value !== undefined || !!p.item || !!p.all);
    case 'add_to_order_list': return !!(p.item || p.itemText);
    case 'add_reminder': return !!p.text && p.text.split(' ').length >= 2;
    case 'add_delivery': return p.customer.status !== 'none' && !!(p.item || p.itemText);
    case 'open_account': case 'edit_task': case 'reopen_task': case 'all_done': case 'clear_done':
    case 'list_subs': case 'sub_done': case 'get_history': case 'send_upi': case 'list_restock': case 'day_summary': case 'list_collect': return true;
    case 'add_purchase': return !!(p.item || p.itemText);
    case 'add_sub': return p.customer.status !== 'none' && !!(p.item || p.itemText);
    case 'list_tasks': case 'complete_task': case 'cancel_task': case 'move_task': case 'undo_last': return true;
    default: return p.customer.status !== 'none';
  }
}

export function interpretOne(text: string, ctx: Ctx, lang: Lang = 'hi', force?: IntentType): Parsed | null {
  const now = ctx.now ?? new Date();
  const nick = force ? null : nicknameTaught(text, ctx);
  if (nick) return { type: 'add_alias', customer: nick.customer, amount: {}, text: nick.alias, heard: text };
  const tokens = shopTokens(text, ctx, lang);
  if (!tokens.length) return null;
  const nt = ' ' + tokens.map((t) => t.n).join(' ') + ' ';
  const used = new Set<number>();

  // 1. dates and times
  const range = parseDateRange(tokens, now);
  if (range) range.used.forEach((i) => used.add(i));
  const when = range ? null : parseWhen(tokens, now);
  if (when) when.used.forEach((i) => used.add(i));

  // 1b. the same for a to-do, where "2 ghante baad", "at 5" and "5 December" are dates too
  const repeat = parseRepeat(tokens);
  // "every 2 days" and "Monday and Thursday" belong to the repeat, not to the date
  const later = parseWhen(repeat ? tokens.map((t, i) => (repeat.used.has(i) ? { ...t, n: '', raw: '' } : t)) : tokens, now, true);
  const urgent = urgentWords(tokens);
  const off = offWords(tokens);
  off.forEach((i) => used.add(i)); // never part of a name or an item
  const half = halfWords(tokens);
  half.forEach((i) => used.add(i)); // never ₹0.50
  const dates = new Set([...(later?.used ?? []), ...(repeat?.used ?? [])]);

  // 2. products (longest phrase first, checked on all tokens incl. "ka")
  const productSpans = findProducts(tokens, ctx, used);
  productSpans.forEach((s) => { for (let i = s.start; i < s.end; i++) used.add(i); });

  // 3. flat-number customers ("607 wale", "604 ke", "flat 302")
  let customer: CustomerRef = { status: 'none' };
  const flat = findFlat(tokens, used);
  if (flat) {
    const m = matchFlat(tokens[flat.i].raw, ctx.customers);
    // "500 ka udhaar Pappu": nobody lives at 500 and Pappu is named, so 500 is the amount
    const named = !flat.sure && m.status === 'unknown' ? findCustomerByName(tokens, used, ctx.customers) : null;
    if (!named || named.match.score < RESOLVE_AT) {
      customer = m;
      used.add(flat.i);
      for (let k = flat.i + 1; k < Math.min(tokens.length, flat.i + 3); k++) if (FLAT_AFTER.has(tokens[k].n)) used.add(k); else break;
      if (flat.i > 0 && FLAT_BEFORE.has(tokens[flat.i - 1].n)) used.add(flat.i - 1);
    }
  }

  // 3b. places ("Kirana Gali wale Ramesh"). A number inside one ("Sector 12") is not an amount.
  const hits = placeHits(tokens.filter((t, i) => !used.has(i) && t.src && !t.word && !STOP.has(t.n))
    .map((t) => ({ text: hasIndic(t.src) ? t.src : t.raw, raw: t.raw, i: t.i })), ctx.customers);
  const placeWords = new Set([...hits.values()].flatMap((h) => [...h.full]));
  placeWords.forEach((i) => { if (/^\d/.test(tokens[i].raw)) used.add(i); });

  // 4. numbers (amounts / quantities)
  const spans = findNumbers(tokens, used);
  let qty: number | undefined, unit: string | undefined;
  const money: NumberSpan[] = [];
  for (const s of spans) {
    const next = tokens[s.end], prev = tokens[s.start - 1];
    const moneyMark = (next && MONEY_AFTER.has(next.n)) || (prev && (prev.raw === '₹' || prev.n === 'rs'));
    const unitAfter = !!next && (UNITS.has(next.n) || productSpans.some((p) => p.start === s.end));
    const smallBareWord = s.hasWords && !s.hasMultiplier && s.value < 10 && !moneyMark;
    if (unitAfter && !moneyMark) { qty = validQty(s.value); if (next && UNITS.has(next.n)) unit = next.raw; }
    else if (!smallBareWord) money.push(s);
    for (let i = s.start; i < s.end; i++) used.add(i);
    if (moneyMark && next && MONEY_AFTER.has(next.n)) used.add(s.end);
  }

  // 5. intent (a name counts as a customer here, but is only claimed in step 7)
  const byName = findCustomerByName(tokens, used, ctx.customers);
  // who the money came from decides between "he owes more" and "he owes less"
  const who = new Set<number>([
    ...(byName && byName.match.score >= RESOLVE_AT ? byName.idx : []),
    ...(flat && customer.status !== 'none' ? [flat.i] : []),
    ...placeWords,
  ]);
  const source = sourceOf(tokens, nt, who, dates);
  const hasCustomer = customer.status !== 'none' || (!!byName && byName.match.score >= RESOLVE_AT) || placeWords.size > 0;
  const side = new Set([...dates, ...urgent]);
  const open: OpenItem[] = [
    ...(ctx.tasks ?? []).filter((t) => t.status === 'open').map((t): OpenItem => ({ list: 'task', id: t.id, title: [ctx.customers.find((c) => c.id === t.customerId)?.name, t.text].filter(Boolean).join(' ') })),
    ...(ctx.orders ?? []).filter((o) => o.status === 'open').map((o): OpenItem => ({ list: 'order', id: o.id, title: o.item })),
  ];
  const named = byName && byName.match.score >= RESOLVE_AT ? idsOf(byName.match).map((c) => c.id) : customer.status === 'resolved' ? [customer.item.id] : [];
  const subs = (ctx.subscriptions ?? []).filter(isActive);
  const hour = !!later?.hasTime && tokens.some((t, i) => later.used.has(i) && (/^\d/.test(t.raw) || ['baje', 'am', 'pm'].includes(t.n)));
  const deliveryType = force ? null : deliveryIntent(tokens, nt, {
    hasCustomer, hasProduct: productSpans.length > 0, hasMoney: money.some((m) => !dates.has(m.start)), hasUnit: !!unit, repeats: !!repeat,
    clock: hour, reminder: has(nt, RX.reminder) || isExplicitTodo(nt), hasRange: range !== null, dated: !!later || !!when,
    content: tokens.some((t, i) => !side.has(i) && !used.has(i) && !who.has(i) && !!t.src && !STOP.has(t.n) && !DELIVERY_WORDS.has(t.n) && !/^[\d₹]/.test(t.raw)),
    exists: named.length ? subs.some((x) => named.includes(x.customerId)) : !hasCustomer && subs.length > 0,
  });
  // "Ramesh ki is hafte ki entries", "Ramesh ne pichle mahine kitna liya": a question, never an entry
  const khataType = force || deliveryType ? null : khataQuestion(nt, tokens, hasCustomer, money.length > 0, now);
  // "Raju se 20 packet doodh liye 600 mein", "stock aaya 10 kg cheeni": stock bought, never a customer's khata
  const stockType = force || deliveryType || khataType ? null : stockSentence(nt, tokens, used, ctx, hasCustomer, isAhead(text, lang), productSpans.length > 0 || !!unit);
  // "what do I have to deliver today" also counts the deliveries on the to-do list
  const special = force || deliveryType || khataType || stockType ? null : specialTodo(text, nt, tokens, ctx, lang, open, named, money.length > 0); // "do" in "what do I have" is not the Hindi two
  if (special) return { customer: { status: 'none' }, amount: {}, when: later ?? undefined, heard: text, ...special };
  const verb = firstVerb(tokens, side);
  const onlyToday = dates.size > 0 && [...dates].every((i) => ['aj', 'today', 'abhi'].includes(tokens[i]?.n ?? ''));
  const type = force ?? deliveryType ?? khataType?.type ?? stockType?.type ?? detectIntent(nt, {
    hasCustomer, guessed: !!byName && byName.match.status === 'guess', hasMoney: money.length > 0, hasProduct: productSpans.length > 0, hasRange: range !== null,
    numbersLeft: findNumbers(tokens, dates).length > 0, onlyToday,
    half: half.size > 0, source, off: off.size > 0, dated: dates.size > 0, ahead: isAhead(text, lang), verb, tokens,
    content: tokens.some((t, i) => !side.has(i) && !off.has(i) && !!t.src && (!STOP.has(t.n) || t.n === SUPPLIER) && !/^[\d₹]/.test(t.raw)),
    change: () => { const c = listChange(nt, tokens); return c && findTodos(tokens, c === 'move_task' ? side : dates, open).length ? c : null; },
  });
  if (!type) return null;
  if (type === 'list_tasks') return { type, customer: { status: 'none' }, amount: {}, when: later ?? undefined, heard: text };
  if (type === 'complete_task' || type === 'cancel_task' || type === 'move_task') {
    return { type, customer: { status: 'none' }, amount: {}, when: later ?? undefined, targets: findTodos(tokens, type === 'move_task' ? side : dates, open), heard: text };
  }

  // stock: "5 cylinder" is how many; "600 mein", "₹600", "for 600" is what it cost
  if (type === 'add_purchase' && qty === undefined) {
    const n = money.find((m) => { const next = tokens[m.end], prev = tokens[m.start - 1]; return !!next && !/^[\d₹]/.test(next.raw) && !MONEY_AFTER.has(next.n) && !['mein', 'me', 'ka', 'ki', 'ke'].includes(next.n) && prev?.raw !== '₹' && prev?.n !== 'for' && prev?.n !== 'rs'; });
    if (n) { qty = validQty(n.value); money.splice(money.indexOf(n), 1); }
  }
  // order list: the first number is a quantity, not money
  if (type === 'add_to_order_list' && qty === undefined && money.length) { qty = validQty(money[0].value); money.length = 0; }

  // how it was paid: never part of a name or an item
  const pm = ['record_payment', 'settle_balance', 'open_account', 'add_credit'].includes(type) ? paymentMode(tokens) : null;
  pm?.idx.forEach((i) => used.add(i));
  if (khataType?.idx) khataType.idx.forEach((i) => used.add(i));

  // 6. supplier
  let supplier: Supplier | undefined = stockType?.supplier;
  stockType?.idx.forEach((i) => used.add(i));
  if (type === 'add_reminder' || type === 'add_to_order_list') {
    for (const ng of ngrams(tokens, used, 3)) {
      const m = matchByName(ng.text, ctx.suppliers);
      if (m.status === 'resolved') { supplier = m.item; ng.idx.forEach((i) => used.add(i)); break; }
    }
  }

  // 7. customer by name
  const flatCustomer = customer.status !== 'none';
  const needsCustomer = !['add_to_order_list', 'undo_last', 'add_reminder', 'list_subs', 'add_purchase', 'list_restock', 'day_summary', 'list_collect'].includes(type) && !(type === 'sub_done' && !hasCustomer);
  if (deliveryType) dates.forEach((i) => used.add(i));
  if (deliveryType === 'sub_bill') parsePeriod(tokens, now)?.idx.forEach((i) => used.add(i));
  let clash: string[] | undefined;
  // a name inside a place ("Verma Tower wale Ramesh") is not the customer, if another name is said
  const outside = needsCustomer && placeWords.size ? findCustomerByName(tokens, new Set([...used, ...placeWords]), ctx.customers) : null;
  const outsideFits = outside && outside.match.score >= RESOLVE_AT && idsOf(outside.match).some((c) => hits.get(c.id)?.full.size);
  const found = outsideFits ? outside : findCustomerByName(tokens, used, ctx.customers);
  /** Use the place to choose among same-name customers; its words are then not an item. */
  const usePlace = (m: MatchResult<Customer>): MatchResult<Customer> => {
    const options = idsOf(m);
    if ((!needsCustomer && type !== 'add_reminder') || !options.length) return m;
    const left = narrowByPlace(options, hits);
    const several = options.length > 1;
    if (left.length < options.length || !several) {
      left.forEach((c) => (several ? hits.get(c.id)?.idx : hits.get(c.id)?.full)?.forEach((i) => used.add(i)));
    }
    if (hits.size) tokens.forEach((t, i) => { if (NEAR.has(t.n) && (used.has(i - 1) || (i > 1 && used.has(i - 2)))) used.add(i); });
    if (left.length === options.length) return m;
    return left.length === 1 ? { status: 'resolved', item: left[0], score: 1, mention: m.mention } : { status: 'ambiguous', options: left, score: 1, mention: m.mention };
  };
  if (customer.status === 'none') {
    if (found) {
      found.idx.forEach((i) => used.add(i));
      customer = usePlace(found.match);
      const other = needsCustomer ? findCustomerByName(tokens, used, ctx.customers) : null;
      if (other && other.match.score >= RESOLVE_AT) {
        const a = idsOf(customer), b = idsOf(other.match);
        const both = b.filter((c) => a.includes(c));
        if (both.length === 1) customer = { status: 'resolved', item: both[0], score: 1, mention: found.match.mention }; // "Ramesh, Verma ji wale"
        else if (!both.length && found.match.score >= RESOLVE_AT) clash = [found.match.mention, other.match.mention];
        other.idx.forEach((i) => used.add(i));
      }
    } else if (needsCustomer && placeWords.size) {
      // only a place was said ("Kirana Gali wale ke 50"): suggest who lives there, and ask
      const there = narrowByPlace(ctx.customers.filter((c) => hits.get(c.id)?.full.size), hits);
      const mention = showAll(tokens.filter((t) => placeWords.has(t.i)));
      placeWords.forEach((i) => used.add(i));
      customer = there.length === 1 ? { status: 'guess', item: there[0], score: GUESS_AT, mention }
        : { status: 'ambiguous', options: there.slice(0, 6), score: GUESS_AT, mention };
    } else if (needsCustomer) {
      const mention = possessiveMention(tokens, used) ?? (type === 'record_payment' || type === 'add_credit' || type === 'remove_amount' ? plainMention(tokens, used, type) : null);
      if (mention) { customer = { status: 'unknown', mention: mention.text, score: 0 }; mention.idx.forEach((i) => used.add(i)); }
    }
  } else if (customer.status !== 'unknown') {
    customer = usePlace(customer); // the same flat number in two buildings
  }
  if (found && found.match.score >= RESOLVE_AT && flatCustomer && customer.status !== 'unknown' && customer.status !== 'none') {
    // "604 wale Ramesh Verma": the flat and the name must agree
    const both = idsOf(customer).filter((c) => idsOf(found.match).includes(c));
    if (both.length) {
      found.idx.forEach((i) => used.add(i));
      if (both.length === 1) customer = { status: 'resolved', item: both[0], score: 1, mention: customer.mention };
    }
    else if (needsCustomer) { clash = [customer.mention, found.match.mention]; found.idx.forEach((i) => used.add(i)); }
  }

  // 8. amount
  const amount: AmountRef = {};
  const values = [...new Set(money.map((m) => m.value))];
  if (values.length === 1) {
    amount.value = values[0];
    amount.confusable = money.some((m) => m.confusable);
    amount.words = money[0].text;
  } else if (values.length > 1) amount.options = values;

  // 9. item: matched product, else leftover content words
  const item = productSpans[0]?.hit;
  const left = tokens.filter((t, i) => !used.has(i) && !STOP.has(t.n) && !/^\d/.test(t.raw) && t.raw !== '₹' && !(deliveryType && DELIVERY_WORDS.has(t.n)));
  const itemText = !item && left.length ? showAll(left) || undefined : undefined;

  const parsed: Parsed = { type, customer, amount, qty, unit, item, itemText, when: when ?? undefined, range: range ?? undefined, supplier, clash, heard: text };
  if ((type === 'record_payment' || type === 'remove_amount') && half.size && !values.length && !item) parsed.half = true;
  if (type === 'remove_amount') parsed.all = (values.length === 0 && !item && saysAll(tokens)) || undefined;
  const shared = source === 'customer' || (source === 'unclear' && !saysAdd(tokens)); // "Ramesh se …" is never simply "add"
  if (type === 'add_credit' && shared) parsed.unsure = true;
  else if (type === 'add_credit' && source !== 'shop' && !saysAdd(tokens) && money.length) {
    // An unknown instruction must not quietly mean "add": "Ramesh ke khate … 50 xyzdo", "xyz 50 from Ramesh"
    const last = left[left.length - 1];
    const ends = !!last && last.i > Math.max(...money.map((m) => m.start)) && tokens.slice(last.i + 1).every((t) => STOP.has(t.n));
    const account = / (khata|khate|acount) /.test(nt);
    // in another language a verb we do not know may well be "paid": the last word, after the amount, when nothing says credit
    const foreign = lang !== 'hi' && lang !== 'en' && ends && hasIndic(last.src) && !has(nt, RX.credit);
    parsed.unsure = (!!last && !item && (looksLikeOrder(last.raw) || (ends && account) || foreign)) || / from /.test(nt) || undefined;
    if (parsed.unsure && last && !item) parsed.itemText = showAll(left.slice(0, ends || looksLikeOrder(last.raw) ? -1 : undefined)) || undefined;
  }
  if (type === 'get_balance') parsed.view = has(nt, RX.view);
  if (pm && (type === 'record_payment' || type === 'settle_balance')) parsed.mode = pm.mode;
  if (type === 'get_history') parsed.period = khataType?.period;
  if (type === 'sub_bill' || type === 'day_summary') parsed.period = parsePeriod(tokens, now)?.period;
  if (type === 'add_reminder' || type === 'add_delivery' || deliveryType) {
    parsed.when = later ?? parsed.when;
    parsed.repeat = repeat?.repeat;
    parsed.recur = repeat ? { repeat: repeat.repeat, every: repeat.every, days: repeat.days } : undefined;
    if (repeat?.days) {
      const d = later?.hasTime ? new Date(later.at) : undefined;
      const at = firstOn(repeat.days, now, d && d.getHours() * 3600000 + d.getMinutes() * 60000);
      const day = new Date(at);
      const name = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][day.getDay()];
      const clock = d ? ` ${((day.getHours() + 11) % 12) + 1}${day.getMinutes() ? ':' + String(day.getMinutes()).padStart(2, '0') : ''} ${day.getHours() >= 12 ? 'pm' : 'am'}` : '';
      parsed.when = { at, hasTime: !!d, until: false, label: name + clock, labelEn: name + clock, used: new Set() };
    }
    if (parsed.repeat && !parsed.when && !deliveryType) parsed.when = { at: new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(), hasTime: false, until: false, label: 'aaj', labelEn: 'today', used: new Set() };
  }
  if (type === 'add_reminder') {
    parsed.urgent = urgent.size > 0 || undefined;
    const drop = new Set([...urgent, ...tokens.flatMap((t, i) => (REMIND.has(t.n) ? [i] : []))]);
    const tagged = takeTags(text);
    parsed.tags = tagged.tags.length ? tagged.tags : undefined;
    parsed.text = takeTags(todoText(text, tokens, drop, dates)).text || tagged.text || text;
    // "kal Pappu se 500 lene hain", "Pappu will pay 500": ticking it can record the payment
    const owed = findNumbers(tokens, new Set([...dates, ...(flat && customer.status !== 'none' ? [flat.i] : [])])).filter((x) => x.value >= 1 && !(tokens[x.end] && UNITS.has(tokens[x.end].n)));
    const pays = /\b(?:will pay|dega|degi|denge)\b|देगा|देगी|देंगे/i.test(text) && !/ (?:ko|to) /.test(nt);
    if (owed.length === 1 && !productSpans.length && !/ (?:wapas|return|refund|dene|dena) /.test(nt) && owed[0].value <= 1e7 &&
      (pays || (source === 'customer' && (tokens.some((t) => MONEY_AFTER.has(t.n)) || /₹|\b(?:lene|lena|collect|take|get|recover|vasool\w*|paise)\b|लेने|लेना|वसूल/i.test(text))))) parsed.collect = owed[0].value;
    // a to-do is linked to a customer only if the name is clear (two Rameshes: the app asks)
    const c = parsed.customer;
    if (c.status !== 'resolved' && !(c.status === 'ambiguous' && c.score >= RESOLVE_AT)) parsed.customer = { status: 'none' };
  }
  return parsed;
}
const REMIND = set('yaad dila dilana dilao dilaana dilaiye rakhna dilaa');
const validQty = (n: number) => (n > 0 && n < 100000 ? n : undefined);
const idsOf = (m: MatchResult<Customer> | { status: 'none' }): Customer[] =>
  m.status === 'resolved' || m.status === 'guess' ? [m.item] : m.status === 'ambiguous' ? m.options : [];

const BOUGHT = / (?:liye|liya|li|kharida|kharide|kharidi|mangaya|mangwaya|aaya|aya|aaye|aye|aayi|ayi|aai|ai|bought|purchased|got|received) /;
const STOCK = / (?:stock|maal|mal|purchase|purchased|bought) /;
const DAY_SUM = / (?:aj|kal|today|yesterday|todays|din|din bhar|pure din) (?:ka|ki|ke|s)? ?(?:hisab|hisaab|summary|sumary|kamai|galla|gala|collection|colection|report|total|sales|sale)(?: | (?:batao|dikhao|bolo|kya hai|kitna hai))|(?:kitna aya|kitna aaya|kitni vasuli|kitna collection|kitna udhar diya|kitna udhaar diya) (?:aj|today)|(?:aj|today) (?:kitna aya|kitna aaya|kitni vasuli|kitna collection|kitna udhar diya|kitna udhaar diya)|^ (?:how was today|day sumary|daily sumary|today sumary|sumary of today|todays sumary) /;
const COLLECT = / (?:vasuli|vasooli|vasoli|wasuli|recovery) (?:list|dikhao|batao|karni|karna|kiski|kis)|^ (?:vasuli|vasooli|wasuli) $| kis(?:se|e|ka|ke|ki) kitna (?:lena|lene|baki|baaki|udhar|udhaar)| (?:sabka|sab ka) (?:baki|baaki|udhar|udhaar)| sabse (?:zyada|jyada|purana) (?:udhar|udhaar|baki|baaki)| who owes (?:me|the most|money|us)| (?:udhar|udhaar|baki|baaki) (?:list|wale|walo ki list)/;
const RESTOCK = / (?:restock|reorder|kya mangana|kya mangwana|kya mangwana hai|kya lana|kya khatam|stock kab|kab mangana|what to order|what should i order|what to buy|stock suggestion|stock suggestions) /;
/** Stock bought (from a supplier, or "stock aaya"), or a question about what to restock. */
function stockSentence(nt: string, tokens: Token[], used: Set<number>, ctx: Ctx, hasCustomer: boolean, ahead: boolean, goods: boolean): { type: IntentType; supplier?: Supplier; idx: number[] } | null {
  if (RESTOCK.test(nt) && !hasCustomer) return { type: 'list_restock', idx: [] };
  if (!hasCustomer && DAY_SUM.test(nt) && !has(nt, RX.reminder)) return { type: 'day_summary', idx: [] };
  if (!hasCustomer && COLLECT.test(nt) && !has(nt, RX.reminder) && !isExplicitTodo(nt)) return { type: 'list_collect', idx: [] };
  if (ahead || has(nt, RX.reminder) || isExplicitTodo(nt) || !BOUGHT.test(nt)) return null;
  let supplier: Supplier | undefined, idx: number[] = [];
  for (const ng of ngrams(tokens, used, 3)) {
    const m = matchByName(ng.text, ctx.suppliers);
    if (m.status === 'resolved') { supplier = m.item; idx = ng.idx; break; }
  }
  // a customer named in the sentence makes it about their khata, unless it says "stock" or "maal"
  if (!supplier && !STOCK.test(nt)) return null;
  if (hasCustomer && !supplier && !STOCK.test(nt)) return null;
  // a customer and a supplier are both called Raju: "got 400 from Raju" names no goods, so it is the customer's money
  if (hasCustomer && !STOCK.test(nt) && (/ ne /.test(nt) || (!goods && !/ saman /.test(nt)))) return null;
  const words = tokens.flatMap((t, i) => (/^(?:stock|maal|mal|purchase|purchased|bought|liye|liya|li|kharida|kharide|kharidi|mangaya|mangwaya|aaya|aya|aaye|aye|aayi|ayi|aai|ai|got|received|mein|me|ka|ke|ki|se|from|for|wale|wala)$/.test(t.n) ? [i] : []));
  return { type: 'add_purchase', supplier, idx: [...idx, ...words] };
}

const HISTORY = / (?:entries|entry|entriyan|entriya|history|transactions|transaction|len den|lena dena|lenden|kya kya) /;
const ASKS = / (?:kitna|kitne|kitni|kya|how much|what|dikhao|dikha|batao|bata|show|tell) /;
const TOOK = / (?:liya|liye|li|diya|diye|di|kharida|kharide|took|paid|bought|spent|gave|lauta|lautaye|chukaya) /;
const UPI_WORD = / (?:upi|gpay|phonepe|paytm|bhim) /;
const LINK = / (?:link|request|qr) /;
const SEND = / (?:bhejo|bhej|bhejna|bhejdo|send|share|do|dedo|de) /;
const DONE_PAST = / (?:diye|diya|die|dia|bheje|bheja|bheji|kiye|kiya|paid|sent|received|mile|mila|aaye|aya|aaya) /;
/** Questions about the khata that are not entries: history in a period, and a UPI payment link. */
function khataQuestion(nt: string, tokens: Token[], hasCustomer: boolean, hasMoney: boolean, now: Date): { type: IntentType; period?: Period; idx?: number[] } | null {
  if (!hasCustomer || has(nt, RX.reminder) || isExplicitTodo(nt)) return null;
  if (UPI_WORD.test(nt) && (LINK.test(nt) || SEND.test(nt)) && !DONE_PAST.test(nt)) {
    return { type: 'send_upi', idx: tokens.flatMap((t, i) => (/^(?:upi|gpay|phonepe|paytm|bhim|link|request|qr|payment|pay)$/.test(t.n) ? [i] : [])) };
  }
  if (hasMoney) return null;
  const p = parsePeriod(tokens, now);
  if (HISTORY.test(nt) || (p && ASKS.test(nt) && (TOOK.test(nt) || / (?:hisab|hisaab|khata) /.test(nt)))) {
    return { type: 'get_history', period: p?.period, idx: [...(p?.idx ?? []), ...tokens.flatMap((t, i) => (/^(?:entries|entry|entriyan|entriya|history|transactions?)$/.test(t.n) ? [i] : []))] };
  }
  return null;
}

const CALLED = new Set(['kehte', 'kahte', 'kehta', 'bolte', 'bulate', 'pukarte', 'kahiye', 'bulao', 'call']);
const MEANS = new Set(['matlab', 'yaani', 'yani', 'means', 'mtlb']);
const FILLER = new Set(['bhi', 'log', 'sab', 'hum', 'ham', 'is', 'hai', 'hain', 'he', 'h', 'ka', 'ki', 'ke', 'the', 'naam', 'nickname', 'doosra', 'dusra', 'also', 'name']);
/**
 * Teaching a nickname: "Pappu ko Golu bhi kehte hain", "Golu matlab Pappu",
 * "Pappu ka doosra naam Golu hai", "Pappu's nickname is Golu". The name must be a customer;
 * the nickname is whatever words are left, as they were said.
 */
function nicknameTaught(text: string, ctx: Ctx): { customer: CustomerRef; alias: string } | null {
  const said = text.trim().replace(/[.!?।]+$/, '').split(/\s+/);
  const r = said.map((w) => norm((hasIndic(w) ? dropSilentA(toRoman(w)) : w).toLowerCase().replace(/['’]s$/, '').replace(/[^a-z0-9]/g, '')));
  const clean = (ws: string[], from: number[]) => ws.filter((_, i) => !FILLER.has(r[from[i]])).map((w) => w.replace(/['’]s$/, '')).join(' ').replace(/^["“'‘]|["”'’]$/g, '').trim();
  const idx = (a: number, b: number) => Array.from({ length: Math.max(0, b - a) }, (_, k) => a + k);
  let name: number[] = [], alias: number[] = [];
  const called = r.findIndex((w) => CALLED.has(w)), ko = r.lastIndexOf('ko', called);
  const means = r.findIndex((w) => MEANS.has(w));
  const nickAt = r.findIndex((w, i) => w === 'nickname' || ((w === 'dusra' || w === 'dosra') && r[i + 1] === 'nam') || (w === 'nam' && r[i + 1] === 'bhi'));
  if (called > 1 && ko > 0 && ko < called - 1 && r[0] !== 'call') { name = idx(0, ko); alias = idx(ko + 1, called); }
  else if (means > 0 && means < r.length - 1) { alias = idx(0, means); name = idx(means + 1, r.length); }
  else if (nickAt > 0) {
    const after = r[nickAt] === 'nickname' || r[nickAt] === 'nam' ? nickAt + 1 : nickAt + 2;
    name = idx(0, nickAt); alias = idx(after, r.length);
  } else return null;
  const who = clean(name.map((i) => said[i]), name), nick = clean(alias.map((i) => said[i]), alias);
  if (!who || !nick || nick.length > 30 || /\d/.test(nick) || nick.split(' ').length > 3) return null;
  const m = matchCustomer(who, ctx.customers);
  if (m.status === 'unknown') return null;
  return { customer: m, alias: nick.split(' ').map((w) => (hasIndic(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ') };
}

/** Commands about the to-do list that need more than one keyword. */
function specialTodo(text: string, nt: string, tokens: Token[], ctx: Ctx, lang: Lang, open: OpenItem[], named: string[], hasNumber: boolean): (Pick<Parsed, 'type'> & Partial<Parsed>) | null {
  if (wantsClearDone(tokens)) return { type: 'clear_done' };
  if (wantsAllDone(tokens)) return { type: 'all_done' };
  if (/ snoz(?:e)? | snuz(?:e)? /.test(nt)) {
    // "snooze call Raju for 1 hour"; without a time it means one hour
    const toks = tokens.map((t) => (t.raw === 'for' ? { ...t, raw: 'in', n: 'in' } : t));
    const now = ctx.now ?? new Date();
    const hour = new Date(now.getTime() + 3600000);
    const clock = `${((hour.getHours() + 11) % 12) + 1}:${String(hour.getMinutes()).padStart(2, '0')}`;
    const when = parseWhen(toks, now, true) ?? { at: hour.getTime(), hasTime: true, until: false, label: `${clock} baje`, labelEn: `${clock} ${hour.getHours() >= 12 ? 'pm' : 'am'}`, used: new Set<number>() };
    const targets = findTodos(tokens, when.used, open.filter((o) => o.list === 'task'));
    if (targets.length) return { type: 'move_task', targets, when };
  }
  const filter = hasNumber ? null : listFilter(nt, named);
  if (filter) return { type: 'list_tasks', filter };
  if (wantsReopen(nt) && !hasNumber) {
    const done = (ctx.tasks ?? []).filter((t) => t.status === 'done').sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0)).slice(0, 100).map((t): OpenItem => ({ list: 'task', id: t.id, title: t.text }));
    const targets = findTodos(tokens, new Set(), done);
    if (targets.length) return { type: 'reopen_task', targets };
    if (findTodos(tokens, new Set(), open).length) return { type: 'list_tasks' }; // it is still open: show it, never remove it
  }
  const edit = parseEdit(text);
  if (edit && open.length) {
    const targets = findTodos(shopTokens(edit.about, ctx, lang), new Set(), open.filter((o) => o.list === 'task'));
    // "change call Raju to Friday" is a new date, not a new name
    const date = edit.change.text ? shopTokens(edit.change.text, ctx, lang) : null;
    const when = date && parseWhen(date, ctx.now ?? new Date(), true);
    if (targets.length) return when && date!.every((t, i) => when.used.has(i)) ? { type: 'move_task', targets, when } : { type: 'edit_task', targets, edit: edit.change };
  }
  return null;
}

interface Signs {
  hasCustomer: boolean; hasMoney: boolean; hasProduct: boolean; hasRange: boolean;
  guessed?: boolean;          // a name that sounds like a customer, not sure enough to count as one
  half: boolean;
  source: Source;             // who the money or goods came from
  off: boolean;               // "hatado", "kam karo", "remove" …
  numbersLeft: boolean;       // a number that is not part of a date
  dated: boolean;             // a date, a time or "every day"
  onlyToday?: boolean;        // the only date said is "aaj"
  ahead: boolean;             // it still has to happen
  content: boolean;           // there are words that say what it is about
  verb: Token | undefined; tokens: Token[];
  change: () => 'complete_task' | 'cancel_task' | 'move_task' | null;
}

function detectIntent(nt: string, s: Signs): IntentType | null {
  const { hasCustomer, hasMoney, hasProduct } = s;
  const entry = isExplicitEntry(nt);
  const reminder = has(nt, RX.reminder);
  const buying = startsWithBuy(s.verb) || has(nt, RX.buy) || (/ nid /.test(nt) && !/ nid to /.test(nt)) || (/ chahiye /.test(nt) && !hasCustomer && !s.ahead && !has(nt, RX.pause));

  // the to-do list itself
  if (asksForList(nt) && !(hasCustomer && has(nt, RX.balance))) return 'list_tasks';
  if (!hasMoney || !s.numbersLeft) { const c = s.change(); if (c && !reminder) return c; }
  if (isExplicitTodo(nt) && !(entry && hasMoney && hasCustomer) && s.content) return 'add_reminder';
  // "mujhe kal Ramesh ko paise ke liye phone karna hai": the call is what must be remembered
  if (!hasMoney && / (?:fon|fone|phone|call|cal|mesage|message|bat) (?:karna|karni|karne) /.test(nt)) return 'add_reminder';
  // "parso supplier ko payment karna hai", "bijli ka bill bharna hai": a payment still to make is a to-do
  if (/ (?:payment|pement|bill|emi|rent|kiraya|fees) (?:karna|karni|karne|dena|deni|dene|bharna|bharni|jama karna) /.test(nt) && !/ (?:ne|se) /.test(nt)) return 'add_reminder';

  // "Ramesh ke khate se 120 hatado": take it off what Ramesh owes. Never an addition,
  // and never "undo the last entry", which may be somebody else's.
  const out = fromAccount(nt);
  if (s.off && !namesLastEntry(nt) && !s.hasRange && (hasCustomer || hasMoney || out)) {
    if (refuses(s.tokens) || saysAdd(s.tokens) || / jama /.test(nt)) return null; // "mat hatao", or add AND remove at once
    return 'remove_amount';
  }
  if (replaces(s.tokens)) return null;
  if (out && !s.off && hasMoney && !saysAdd(s.tokens) && !has(nt, RX.payment) && !has(nt, RX.balance) && !/ (diye|diya|die|dia) /.test(nt)) return s.ahead ? 'add_reminder' : 'remove_amount';
  if (has(nt, RX.undo) || (s.off && !s.content)) return 'undo_last';
  if (has(nt, RX.pause) && (s.hasRange || / (dud|milk|dudh) /.test(nt))) return 'pause_subscription';
  if (has(nt, RX.share) || (/ hisab /.test(nt) && has(nt, RX.delivery) && !hasProduct)) return 'share_statement';
  // "Ramesh ke ghar saaman bhejna hai shaam ko": no item to bill, so it is something to remember
  if (has(nt, RX.delivery) && !hasMoney && !hasProduct && s.dated && / (?:saman|parcel|parsal) /.test(nt)) return 'add_reminder';
  if (has(nt, RX.delivery) && (hasCustomer || / ghar /.test(nt)) && (hasProduct || (!hasMoney && !reminder && !has(nt, RX.order)))) return 'add_delivery';
  // "Pappu ka khata kholo" shows his account
  if (hasCustomer && !hasMoney && / (?:khata|khate|acount) /.test(nt) && / (?:kholo|khol|kholdo|kholna|open) /.test(nt) && !s.dated && !reminder) return 'get_balance';
  // "Ramesh ka hisaab": his account
  if (hasCustomer && !hasMoney && / (?:hisab|khata) (?:batao|bolo|dikhao|kya hai|kitna hai)? ?$/.test(nt) && !s.dated && !reminder && !has(nt, RX.share)) return 'get_balance';
  if (reminder) return 'add_reminder';
  if (has(nt, RX.order)) return 'add_to_order_list';
  // things to buy go on the order list, unless there is a date to remember
  // "aaj Maggi ka stock kam hai" is for the order list: "today" is not a date to be reminded on
  if (buying && !hasCustomer && !entry) return s.dated && !s.onlyToday ? 'add_reminder' : 'add_to_order_list';

  const got = gotMoney(s.tokens, nt);
  const back = paidBack(s.tokens, nt);
  const debt = / (?:udhar|udhari|paisa|paise|pese|raqam|rakam|hisab|khata|dues|amount|money|due|balance|karz|karza) /.test(nt);
  if (hasCustomer && back && !hasMoney && didNotHappen(s.tokens)) return null; // "udhari nahi chukayi"
  if ((hasCustomer || (s.guessed && hasMoney)) && !s.ahead && !saysAdd(s.tokens) && !s.off && !didNotHappen(s.tokens) && !reminder) {
    if (hasMoney && shopGave(s.tokens, nt) && (back || / (?:diye|diya|die|dia) /.test(nt))) return 'add_credit';
    const gave = back || has(nt, RX.payment) || / (?:diye|diya|die|dia|paid|gave) /.test(nt);
    if (!shopGave(s.tokens, nt) && !hasMoney && gave && s.half && !hasProduct) return 'record_payment';
    if (!shopGave(s.tokens, nt) && !hasMoney && !hasProduct && ((gave && saysAll(s.tokens)) || (back && debt && !/ (?:paisa|paise|money) /.test(nt)) || (saysAll(s.tokens) && debt && / ho gaya /.test(nt)))) return 'settle_balance';
    // goods brought back come off at their price
    if (back && !hasMoney && hasProduct && / (?:wapas|lauta|returned) /.test(nt)) return 'remove_amount';
    if (back && !shopGave(s.tokens, nt) && s.source !== 'shop') return 'record_payment';
  }
  if (hasMoney && didNotHappen(s.tokens) && !saysAdd(s.tokens) && !has(nt, RX.balance) && !s.ahead) return null; // "120 nahi liya"
  // "Ramesh ne mujhse 120 liye", "took 120 from the shop": the customer took it
  if (s.source === 'shop' && got && (hasMoney || hasProduct)) return 'add_credit';
  // "Ramesh se 120 le liya", "took 120 from Ramesh": the shop received it
  if ((s.source === 'customer' && got) || (shopTook(s.tokens) && s.source !== 'unclear' && !/ ko /.test(nt))) {
    if (saysAdd(s.tokens) || / (udhar|credit) /.test(nt) || (hasProduct && !hasMoney)) return 'add_credit'; // unclear: the app asks
    if (!hasMoney && saysAll(s.tokens)) return 'settle_balance';
    return 'record_payment';
  }

  // Not done yet, so it is a to-do and never an entry: "kal Ramesh se 500 lene hain", "will pay 500".
  // Goods already taken or money already paid are never a plan.
  const happened = entry || has(nt, RX.payment) || has(nt, RX.taken);
  if (s.ahead && !happened) return 'add_reminder';
  if (startsWithVerb(s.verb, hasMoney && hasCustomer) && !happened && s.tokens.length > 1) return 'add_reminder';

  if (has(nt, RX.settle) && (hasCustomer || !/ saf /.test(nt) || / (khata|hisab) /.test(nt))) return 'settle_balance';
  // "Ramesh ko 50 de diye": the shop gave him money, so he owes more
  if (hasMoney && / ko /.test(nt) && !/ (ne|muje|mujhe|mujhko|humko|hamko|wapas|jama) /.test(nt) && / (diye|diya|die|dia) /.test(nt) && !has(nt, RX.balance)) return 'add_credit';
  // "Ramesh ne UPI se 100 bheje": Ramesh sent the money ("Ramesh ko 100 bheje" is the shop sending it)
  if (hasMoney && / ne /.test(nt) && !/ ko /.test(nt) && / (?:bheje|bheja|bheji|bhejdiye|bhejdiya) /.test(nt) && !s.ahead) return 'record_payment';
  // "X ne <amount> diye" — the verb usually comes after the amount
  const gavePayment = / ne /.test(nt) && / (diye|diya|die|dia|de|diyo) /.test(nt) && !has(nt, RX.credit);
  // "Anjali ka 200 aaya", "Neha ke 500 aa gaye", "Kavita 500 diye": money came in from her. Said in a hurry,
  // without "ne" or "se"; "ko" ("Kavita ko 500 diye") is the shop giving, and stays a credit.
  if ((hasCustomer || s.guessed) && hasMoney && !s.ahead && !has(nt, RX.credit) && !/ (?:ko|to) /.test(nt) && !shopGave(s.tokens, nt) && !didNotHappen(s.tokens) &&
    (/ (?:aaya|aya|aaye|aye|aayi|ayi|agaye|aagaye|aagaya|aagayi|diye|diya|die|dia|diyi|mila|mili|cleared|settled|clear) /.test(nt) || / (?:a|aa|mil) ga(?:ye|ya|yi|i) /.test(nt) || / (?:de|deke|dekar) (?:ke |kar )?ga(?:ye|ya|yi|i) /.test(nt)) && !has(nt, RX.balance)) return 'record_payment';
  // "Ramesh ke 500 baaki hain" says how much: something to write, not a question
  if (hasMoney && hasCustomer && !s.ahead && / baki /.test(nt) && !/ (?:kitn[aei]|kya|how|dikhao|batao|show|total|kul) /.test(nt)) return 'add_credit';
  if (has(nt, RX.balance) && !has(nt, RX.payment) && !gavePayment) return 'get_balance';
  if (has(nt, RX.payment) || gavePayment) return 'record_payment';
  if (has(nt, RX.credit)) return 'add_credit';

  // anything else that says what to do, or when
  const about = s.content || hasCustomer;
  if (!s.numbersLeft && about && s.tokens.length > 1) {
    if (hasActionWord(s.tokens) && !(hasProduct && hasCustomer)) return 'add_reminder';
    if (s.dated && !(hasProduct && hasCustomer)) return 'add_reminder';
  }
  // "Ramesh ke 50" — a name/flat with an amount and no verb is a credit entry
  if (hasMoney || hasProduct) return 'add_credit';
  return null;
}

interface ProductSpan { start: number; end: number; hit: ProductHit }
function findProducts(tokens: Token[], ctx: Ctx, used: Set<number>): ProductSpan[] {
  const out: ProductSpan[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (used.has(i)) continue;
    for (let len = Math.min(4, tokens.length - i); len >= 1; len--) {
      const slice = tokens.slice(i, i + len);
      if (slice.some((t) => /^\d/.test(t.raw))) continue;
      if (len === 1 && STOP.has(slice[0].n)) continue;
      const hit = lookupProduct(slice.map((t) => t.raw).join(' '), ctx.products, ctx.learned);
      if (hit) {
        out.push({ start: i, end: i + len, hit: { ...hit, spoken: titleCase(showAll(slice)) } });
        i += len - 1;
        break;
      }
    }
  }
  return out;
}

function findFlat(tokens: Token[], used: Set<number>): { i: number; sure: boolean } | null {
  const firstContent = tokens.findIndex((t, i) => !used.has(i) && !STOP.has(t.n));
  for (let i = 0; i < tokens.length; i++) {
    if (used.has(i) || tokens[i].word) continue;
    const next = tokens[i + 1], prev = tokens[i - 1];
    // "A504 wale", "a504 ke khate mein"
    if (isFlatCode(tokens[i].raw) && ((prev && FLAT_BEFORE.has(prev.n)) || (next && (FLAT_AFTER.has(next.n) || POSSESSIVE.has(next.n))))) return { i, sure: true };
    if (!/^\d{1,5}$/.test(tokens[i].raw)) continue;
    // short numbers only right after "flat" or "house" ("flat 12 ke 50 likho")
    if (prev && FLAT_NAMED.has(prev.n) && !(next && (MONEY_AFTER.has(next.n) || UNITS.has(next.n)))) return { i, sure: true };
    if (!/^\d{3,4}$/.test(tokens[i].raw)) continue;
    if ((next && FLAT_AFTER.has(next.n)) || (prev && FLAT_BEFORE.has(prev.n))) return { i, sure: true };
    if (i === firstContent && next && POSSESSIVE.has(next.n)) return { i, sure: false };
  }
  return null;
}

interface Gram { text: string; idx: number[] }
function ngrams(tokens: Token[], used: Set<number>, maxLen: number): Gram[] {
  // contiguous chunks of usable words, then every sub-span (longest first)
  const chunks: number[][] = [];
  let cur: number[] = [];
  tokens.forEach((t, i) => {
    const ok = !used.has(i) && !/^\d/.test(t.raw) && t.raw !== '₹' && (!STOP.has(t.n) || HONORIFIC_OK.has(t.n));
    if (ok) cur.push(i); else { if (cur.length) chunks.push(cur); cur = []; }
  });
  if (cur.length) chunks.push(cur);
  const out: Gram[] = [];
  for (const ch of chunks) {
    for (let len = Math.min(maxLen, ch.length); len >= 1; len--) {
      for (let s = 0; s + len <= ch.length; s++) {
        const idx = ch.slice(s, s + len);
        if (idx.every((i) => HONORIFIC_OK.has(tokens[i].n))) continue;
        out.push({ text: showAll(idx.map((i) => tokens[i])), idx });
      }
    }
  }
  return out;
}
// honorifics may sit inside a name span ("Verma ji") but never form one alone
const HONORIFIC_OK = set('ji jee');

export function findCustomerByName(tokens: Token[], used: Set<number>, customers: Customer[]): { match: MatchResult<Customer>; idx: number[] } | null {
  let best: { match: MatchResult<Customer>; idx: number[]; len: number } | null = null;
  for (const g of ngrams(tokens, used, 3)) {
    const m = matchCustomer(g.text, customers);
    if (m.status === 'unknown' || m.score < GUESS_AT) continue;
    const len = g.idx.filter((i) => !HONORIFIC_OK.has(tokens[i].n)).length;
    if (!best) { best = { match: m, idx: g.idx, len }; continue; }
    const strong = m.score >= RESOLVE_AT, bestStrong = best.match.score >= RESOLVE_AT;
    // prefer strong matches; among strong ones the longest span; otherwise the higher score
    if ((strong && !bestStrong) || (strong === bestStrong && (strong ? len > best.len || (len === best.len && m.score > best.match.score) : m.score > best.match.score))) {
      best = { match: m, idx: g.idx, len };
    }
  }
  return best ? { match: best.match, idx: best.idx } : null;
}

/** Unknown name: the words right before the first ke/ka/ko/ne ("Mohan ke 50 likho" → Mohan). */
export function possessiveMention(tokens: Token[], used: Set<number>): Gram | null {
  for (let p = 1; p < tokens.length; p++) {
    if (!POSSESSIVE.has(tokens[p].n) && !ACCOUNT.has(tokens[p].n)) continue;
    const idx: number[] = [];
    // "Mishra ji ke": step over the "ji"
    let end = p - 1;
    while (end > 0 && HONORIFIC_OK.has(tokens[end].n)) end--;
    for (let i = end; i >= 0 && idx.length < 3; i--) {
      if (used.has(i) || /^\d/.test(tokens[i].raw) || STOP.has(tokens[i].n)) break;
      idx.unshift(i);
    }
    if (idx.length) {
      const ji = end < p - 1 && !hasIndic(tokens[p - 1].src) ? ' ji' : '';
      return { text: titleCase(showAll(idx.map((k) => tokens[k]))) + ji, idx };
    }
  }
  return null;
}
const ACCOUNT = set('khaate khata'); // "మోహన్ ఖాతాలో …": no case marker, but whose account is clear

/** Unknown name without a case marker: "Mohan paid 50", "add 50 for Mohan", "మోహన్ 50 ఇచ్చాడు". */
function plainMention(tokens: Token[], used: Set<number>, type: IntentType): Gram | null {
  const free = (i: number) => i < tokens.length && !used.has(i) && !STOP.has(tokens[i].n) && !/^\d/.test(tokens[i].raw);
  const prep = tokens.findIndex((t, i) => ['for', 'from', 'to'].includes(t.raw) && free(i + 1));
  if (prep < 0 && type !== 'record_payment') return null;
  const idx: number[] = [];
  for (let i = prep + 1; free(i) && idx.length < 3; i++) idx.push(i);
  return idx.length ? { text: titleCase(showAll(idx.map((k) => tokens[k]))), idx } : null;
}
