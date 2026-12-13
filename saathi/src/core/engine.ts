// Conversation engine: a pure state machine.
//   utterance → interpret → (clarify)* → read-back → haan / nahi / nahi, 70 → save
// It never writes data itself; it returns Effects that the store applies.
// Nothing is saved without an explicit "haan" (or ✓).
import { langInfo } from './lang/langs';
import { Customer, LedgerEntry, OrderItem, Source, Subscription, Task, PaymentMode, ShopData, Purchase, Job, Booking, Income } from './types';
import { Ctx, interpret, interpretOne, Lang, Line, linesOf, Parsed, shopTokens } from './interpret';
import { balanceOf, balances, largestEntry, newId, reversedIds } from './ledger';
import { formatINR, findNumbers, paise } from './numbers';
import { GUESS_AT, matchByName, matchCustomer, MatchResult, lookupProduct, normalizeName } from './match';
import { hasAddress, isFlatCode, parseAccount, tidyFlat } from './account';
import { narrowByPlace, placeHits, placeText } from './place';
import { historyOf, upiLink, validUpiId } from './khata';
import { restockInsights } from './stock';
import { collectionList, daySummary } from './collect';
import { amountText, deliveredOn, deliveryGroups, dueOn, howOften, isActive, itemKey, withAmount as withQty, withDelivered, skippedOn, withStatus, billFor, monthKey, monthName } from './deliveries';
import { hasIndic, titleCase, norm, Token, tokenize, toRoman } from './text';
import { parseDateRange, parseWhen } from './when';
import { detectLang } from './lang/front';
import { bi, examples, msg, ORDER, Params, spoken } from './lang/messages';
import { offWords, saysAdd } from './direction';
import { categoryOf, findTodos, isLate, OpenItem } from './todo';
import { amountSpeech, formatDue, rangeLabel, repeatText, whenLabel } from './lang/format';

export interface EngineCtx extends Ctx {
  ledger: LedgerEntry[];
  tasks: Task[];
  orders: OrderItem[];
  subscriptions: Subscription[];
  locked: boolean;
  lockedBalance: boolean;
  settings?: Partial<ShopData['settings']>; // the large-amount limit, the UPI ID
}

export interface Chip { sub?: string; label: string; value: string; kind?: 'yes' | 'no' | 'neutral' }

export type Page = 'today' | 'todo' | 'stock' | 'plans' | 'jobs' | 'bookings' | 'people' | 'money' | 'collect' | 'settings';
export interface Reply {
  text: string;            // in the language that was spoken
  en: string;              // the same in English (the card shows English, then `text` in brackets)
  speech?: string;         // spoken (Hindi voice reads Devanagari + Roman names)
  lang: Lang;
  tone: 'ask' | 'confirm' | 'ok' | 'error' | 'info';
  heard?: string;          // "Maine suna: …"
  chips?: Chip[];
  showFallback?: boolean;  // two failures in a row → type-in box + quick form
  savedIds?: string[];     // for the 10 s Undo
  navigate?: string;       // customer id to open
  openPage?: Page;         // a page of the app to show
  openDeliveries?: boolean; // show the repeat deliveries
  openTodos?: boolean;     // show the to-do list
  share?: string;          // customer id to share on WhatsApp
  shareText?: string;      // other text to share on WhatsApp (a UPI link)
  shareTo?: string;        // the customer that text is for (their WhatsApp number, if known)
  openCollect?: boolean;   // show the list of people to collect from
  examples?: string[];
  tips?: string[];         // sentences to try, shown as a list
  changes?: { label: string; from?: string; to: string }[]; // what else a yes will change ("Tomorrow's lunch: 7 → 6")
  form?: import('./intake').Intake; // the new-customer form as filled so far, to show under the question
  hint?: string;           // a line under the card, not read aloud ("say what it was for: 100 doodh, 100 bread")
}

export type Effect =
  | { type: 'ledger'; entry: LedgerEntry }
  | { type: 'task'; task: Task }
  | { type: 'order'; order: OrderItem }
  | { type: 'pause'; subscriptionId: string; pause: { id: string; from: number; to: number; source: Source; createdAt?: number } }
  | { type: 'todo'; list: OpenItem['list']; id: string; change: Partial<Pick<Task, 'status' | 'dueAt' | 'hasTime' | 'text' | 'notes' | 'urgent'>> }
  | { type: 'subscription'; next: Subscription } // a new or changed repeat delivery
  | { type: 'purchase'; purchase: Purchase }
  | { type: 'alias'; customerId: string; alias: string } // a nickname the shopkeeper taught
  | { type: 'clear_done' }
  | { type: 'customer'; customer: Customer }
  | { type: 'customer_info'; customerId: string; change: Partial<Pick<Customer, 'flat' | 'building' | 'place' | 'landmark' | 'phone' | 'prefs' | 'diet' | 'vegDays' | 'fastDays' | 'fastFood'>> }
  | { type: 'learn'; word: string; label: string; price?: number; productId?: string }
  | { type: 'reverse'; target: UndoTarget; source: Source }
  | { type: 'job'; job: Job }
  | { type: 'job_stage'; id: string; stage: number; change: string; at: number; settled?: Job['settled'] }
  | { type: 'booking'; booking: Booking }
  | { type: 'booking_status'; id: string; status: Booking['status']; change: string; paid?: Booking['paid'] }
  | { type: 'income'; income: Income }
  | { type: 'job_cancel'; id: string; at: number }     // an order called off
  | { type: 'meal'; subId: string; day: number; to: 'done' | 'skipped' | 'pending' | 'prep' | 'ready' | 'out'; id: string; at: number; source: Source } // one meal of one day: sent, delivered, missed (see tiffin.ts)
  | { type: 'booking_move'; id: string; at: number }; // an appointment moved to a new time

export type UndoTarget = { kind: 'ledger' | 'task' | 'order' | 'pause' | 'subscription' | 'purchase' | 'job' | 'job_stage' | 'booking' | 'booking_status' | 'income' | 'meal'; id: string; desc: string };

interface Draft {
  p: Parsed;
  lang: Lang;
  source: Source;
  customer?: Customer;
  amount?: number;
  confusable?: boolean;
  item?: string;
  bigChecked?: boolean;
  read?: number;           // the balance when a removal was read back
  isNew?: boolean;         // open_account: really a new customer, not one of those suggested
  todoId?: string;         // the to-do that this payment completes
  direct?: boolean;        // typed into the to-do list: save without asking (it can be undone)
  asked?: boolean;         // the item question has been answered
  undo?: UndoTarget;
  subId?: string;          // which of the customer's repeat deliveries
  confirmedBy?: 'mic' | 'typed' | 'tap'; // the yes that saved it
  month?: string;          // sub_bill: "2026-11"
  key?: string;            // one card = one save, however many times yes arrives
  lines?: Line[];          // what a credit was for; their sum may be less than the amount (the rest is not itemised)
  madeCustomer?: string;   // this conversation added a new customer: ask for their details after the save
}

type DetailStep = 'nick' | 'nick_taken' | 'place' | 'phone';

type Phase =
  | { k: 'idle' }
  | { k: 'confirm'; d: Draft }
  | { k: 'big'; d: Draft }
  | { k: 'pick_customer'; d: Draft; options: string[] }
  | { k: 'guess_customer'; d: Draft; guessId: string }
  | { k: 'new_customer'; d: Draft; mention: string }
  | { k: 'ask_customer'; d: Draft }
  | { k: 'pick_amount'; d: Draft; options: number[] }
  | { k: 'ask_amount'; d: Draft }
  | { k: 'ask_item'; d: Draft; word: string }
  | { k: 'ask_range'; d: Draft }
  | { k: 'ask_when'; d: Draft }
  | { k: 'pick_todo'; d: Draft }
  | { k: 'pick_sub'; d: Draft; options: string[] }
  | { k: 'ask_direction'; d: Draft }
  | { k: 'ask_name'; d: Draft }
  | { k: 'ask_address'; d: Draft }
  | { k: 'details'; d: Draft; cid: string; at: DetailStep; nick?: string } // a new customer was saved: nickname, place, phone (each can be skipped)
  | { k: 'account_exists'; d: Draft; options: string[] }
  | { k: 'whats_wrong'; d: Draft };

export interface EngineState {
  phase: Phase;
  queue: Draft[];
  failures: number;
  lang: Lang;
  missed?: string; // the last sentence that was not understood: it can still be saved as a to-do
  card?: Reply;   // the read-back waiting for a yes or no
  work?: import('./work').WorkPending; // an order or booking card waiting for an answer (see work.ts)
  intake?: import('./intake').Intake; // a new customer being filled in, question by question (see intake.ts)
  prefix?: string; // a follow-up question was asked ("What is the order?"): the answer is read with this in front
}

export const initialEngine = (lang: Lang = 'hi'): EngineState => ({ phase: { k: 'idle' }, queue: [], failures: 0, lang });

export type Input =
  | { kind: 'text'; text: string; source: Source; alternatives?: string[]; via?: 'mic' | 'typed' | 'tap' }
  | { kind: 'audio_error'; error: 'quiet' | 'clipping' | 'noisy' | 'empty' | 'short' | 'unsupported' | 'denied' | 'nomic' | 'hearFailed' }
  | { kind: 'form'; customerId: string; type: 'add_credit' | 'record_payment'; amount: number; item?: string; lines?: Line[]; mode?: PaymentMode; source: Source; lang: Lang; todoId?: string }
  | { kind: 'action'; action: 'send_upi' | 'share_statement' | 'sub_bill'; customerId: string; source: Source; lang: Lang; subId?: string; month?: string } // a button on a customer's page
  | { kind: 'todo'; text: string; source: Source; customerId?: string } // typed into the to-do list: whatever it says is a to-do
  | { kind: 'cancel' };

export interface Result { state: EngineState; reply: Reply; effects: Effect[] }

// ---------------- answer classification ----------------
const ns = (w: string) => new Set(w.split(' ').map(norm));
const YES = ns('haan ha haa han haanji hanji theek thik sahi ok okay yes yeah yep done bilkul pakka confirm save correct right sure');
const NO = ns('nahi nahin nai no nope not galat wrong mat incorrect dont');
const CANCEL = ns('cancel chhodo chodo rehne rahne chhod undo ruko ruk rukiye rukjao stop');
/** Words that may accompany a yes without changing what it means. */
const SOFT = ns('ji hai hain he h bhai kar karo kardo do de dijiye kijiye it is thats that this please hi bhi to toh na wo ye yeh likho likh lo');

type Answer = 'yes' | 'no' | 'cancel' | 'other';

/**
 * Money is saved on "yes", so this is strict: it is a yes only if EVERY word agrees.
 * "theek nahi hai", "haan galat hai", "haan 70" and "Verma ji" are not a yes.
 */
export function classify(toks: Token[]): Answer {
  const w = toks.map((t) => t.n);
  if (!w.length) return 'other';
  if (CANCEL.has(w[0]) || (w.length <= 3 && w.some((t) => CANCEL.has(t)))) return 'cancel';
  if (w.length <= 3 && w[0] === 'mat' && ['karo', 'kar', 'kro', 'karna'].includes(w[1] ?? '')) return 'cancel'; // "mat karo": don't do it
  if (w.some((t) => NO.has(t)) || w[0] === 'na') return 'no';
  if (w.every((t) => YES.has(t) || SOFT.has(t)) && (w.some((t) => YES.has(t)) || (w.length === 1 && w[0] === 'ji'))) return 'yes';
  return 'other';
}

const MAX_AMOUNT = 1e9;
const validAmount = (n: number | undefined): n is number => n !== undefined && Number.isFinite(n) && n > 0 && n < MAX_AMOUNT;
const FLAT_WORD = ns('wale wala wali number no flat ghar');

/** The amount in a short answer ("nahi, 70"). "604 wale" is a customer, not an amount. */
function amountIn(toks: Token[]): { value: number; confusable: boolean } | undefined {
  const s = findNumbers(toks).find((x) =>
    !(x.hasWords && x.value < 10 && !x.hasMultiplier && toks.filter((t) => t.src).length > 2) &&
    !(toks[x.end] && FLAT_WORD.has(toks[x.end].n)) && !(x.start > 0 && ['flat', 'ghar'].includes(toks[x.start - 1].n)));
  return s && validAmount(s.value) ? { value: paise(s.value), confusable: s.confusable } : undefined;
}

// ---------------- helpers ----------------
/** The full name, plus where they live if someone else has exactly the same name. */
// How many customers have each name. The list is replaced, never changed in place, when somebody is added or renamed.
const nameCounts = new WeakMap<Customer[], Map<string, Set<string>>>();
function fullName(c: Customer, ctx: EngineCtx): string {
  const key = normalizeName(c.name);
  let names = nameCounts.get(ctx.customers);
  if (!names) {
    names = new Map();
    for (const o of ctx.customers) {
      const k = normalizeName(o.name);
      names.set(k, (names.get(k) ?? new Set()).add(o.id));
    }
    nameCounts.set(ctx.customers, names);
  }
  const same = names.get(key);
  const twin = !!same && same.size > (same.has(c.id) ? 1 : 0);
  return twin ? [c.name, placeText(c)].filter(Boolean).join(', ') : c.name;
}
/** How a read-back names the customer. It must never fit two people: "Sharma ji" is used only if there is one. */
function label(c: Customer, ctx: EngineCtx): string {
  if (c.callName && matchByName(c.callName, ctx.customers).status === 'resolved') return c.callName;
  const name = fullName(c, ctx);
  return name === c.name && c.flat ? `${name}, ${c.flat}` : name;
}
const customerChip = (c: Customer): Chip => ({ label: c.name, sub: placeText(c, msg('en', 'flat')) || undefined, value: '@' + c.id });
const amtText = (n: number, confusable?: boolean) => formatINR(n) + (confusable && Number.isInteger(n) ? ` (${String(n).split('').join('-')})` : '');

/**
 * One message: shown with `p`, read aloud with `p` + `sp` (amounts in words), and in
 * English with `p` + `ep` (for parts that are themselves translated, such as dates).
 */
function reply(lang: Lang, tone: Reply['tone'], key: string, p: Params = {}, extra: Partial<Reply> = {}, sp: Params = {}, ep: Params = {}): Reply {
  return { lang, tone, text: msg(lang, key, p), en: msg('en', key, { ...p, ...ep }), speech: spoken(lang, key, { ...p, ...sp }), ...extra };
}

const yesNo = (lang: Lang): Chip[] => [
  { label: `✓ ${bi(lang, 'yes')}`, value: 'haan', kind: 'yes' },
  { label: `✗ ${bi(lang, 'no')}`, value: 'nahi', kind: 'no' },
];
const askYesNo = (lang: Lang) => reply(lang, 'ask', 'yesNo', {}, { chips: yesNo(lang) });

/** A yes may only ever answer a card that shows what will be saved, so the read-back is repeated. */
function keepCard(state: EngineState, r: Reply): Reply {
  if (!state.card || (state.phase.k !== 'confirm' && state.phase.k !== 'big')) return r;
  return { ...state.card, heard: undefined, showFallback: r.showFallback, savedIds: undefined, text: `${r.text} ${state.card.text}`, en: `${r.en} ${state.card.en}`, speech: `${r.speech ?? ''} ${state.card.speech ?? ''}` };
}

const LIST_TYPES = ['list_tasks', 'complete_task', 'cancel_task', 'move_task', 'edit_task', 'reopen_task', 'all_done', 'clear_done'];
const needsCustomer = (t: Parsed['type']) => !['day_summary', 'list_collect', 'add_purchase', 'list_restock', 'list_subs', 'sub_done', 'add_to_order_list', 'add_reminder', 'undo_last', 'open_account', ...LIST_TYPES].includes(t);
const lockedBlocked = (t: Parsed['type'], ctx: EngineCtx) =>
  ctx.locked && (['day_summary', 'list_collect', 'add_purchase', 'list_restock', 'get_history', 'send_upi', 'add_alias', 'sub_skip', 'sub_bill', 'list_subs', 'sub_done', 'stop_sub', 'resume_sub', 'share_statement', 'settle_balance', 'undo_last', 'remove_amount', ...LIST_TYPES].includes(t) || (t === 'get_balance' && !ctx.lockedBalance));

const PARTICLES = ns('ke ka ki ko ne se mein me hai hain ji wale wala wali rupaye rs nahi nahin no haan na galat naam');
/** Words of an answer without yes/no, case markers and fillers, as they were said. */
const content = (toks: Token[]) => toks.filter((t) => t.src && !PARTICLES.has(t.n));
const plain = (toks: Token[]) => toks.map((t) => (hasIndic(t.src) ? t.src : t.raw)).join(' ');

/** Changing the customer invalidates everything that was worked out for the old one. */
const linesSum = (lines: Line[]) => lines.reduce((x, l) => x + Math.round(l.amount * 100), 0) / 100;
/** "Doodh ₹100 + Bread ₹50 + ₹50 other". The rest is shown as it is, never given an item name. */
function linesText(lang: Lang, lines: Line[], amount: number, speech = false): string {
  const rest = paise(amount - linesSum(lines));
  const money = (v: number) => (speech ? amountSpeech(lang, v) : formatINR(v));
  return [...lines.map((l) => `${l.name} ${money(l.amount)}`), ...(rest > 0 ? [`${money(rest)} ${msg(lang, 'notItemised')}`] : [])].join(speech ? ', ' : ' + ');
}
const sameName = (w: string | undefined, c: Customer) => !!w && normalizeName(w) === normalizeName(c.name);
const withCustomer = (d: Draft, customer: Customer): Draft =>
  // "Kavita 200 udhaar" with Kavita unknown: her name was taken for the item until she was named
  ({ ...d, customer, ...(sameName(d.item ?? d.p.itemText, customer) ? { item: undefined, p: { ...d.p, itemText: undefined } } : {}), subId: undefined, bigChecked: false, todoId: d.customer?.id === customer.id ? d.todoId : undefined, amount: d.p.type === 'settle_balance' || d.p.all || d.p.half ? undefined : d.amount });
const withAmount = (d: Draft, a: { value: number; confusable: boolean }): Draft => ({
  ...d, amount: a.value, confusable: a.confusable, bigChecked: false,
  lines: d.lines && linesSum(d.lines) <= a.value ? d.lines : undefined, // items that add to more than the new amount cannot all be in it
  todoId: a.value === d.amount ? d.todoId : undefined, // only part of it was paid: the to-do stays open
  p: d.p.type === 'settle_balance' ? { ...d.p, type: 'record_payment' } : { ...d.p, all: undefined, half: undefined }, // not the full balance after all
});

// ---------------- main entry ----------------
export function step(state: EngineState, input: Input, ctx: EngineCtx): Result {
  if (input.kind === 'cancel') {
    return done({ ...state, phase: { k: 'idle' }, queue: [] }, reply(state.lang, 'info', 'nothingSaved'));
  }
  if (input.kind === 'audio_error') return audioError(state, input.error);

  if (input.kind === 'form') {
    const customer = ctx.customers.find((c) => c.id === input.customerId);
    if (!customer) return done(state, askCustomer(input.lang, ctx));
    const p: Parsed = { type: input.type, customer: { status: 'resolved', item: customer, score: 1, mention: customer.name }, amount: { value: input.amount }, itemText: input.item || undefined, lines: input.type === 'add_credit' && input.lines?.length ? input.lines : undefined, mode: input.type === 'record_payment' ? input.mode : undefined, heard: '' };
    return advance({ ...state, lang: input.lang, failures: 0, queue: [] }, { p, lang: input.lang, source: input.source, customer, todoId: input.todoId }, ctx);
  }

  if (input.kind === 'action') {
    const customer = ctx.customers.find((c) => c.id === input.customerId);
    if (!customer) return done(state, askCustomer(input.lang, ctx));
    const p: Parsed = { type: input.action, customer: { status: 'resolved', item: customer, score: 1, mention: customer.name }, amount: {}, heard: '' };
    return advance({ ...state, lang: input.lang, failures: 0, queue: [] }, { p, lang: input.lang, source: input.source, customer, subId: input.subId, month: input.month }, ctx);
  }
  if (input.kind === 'todo') return addTodo(state, input.text, input.source, ctx, input.customerId);

  const text = input.text.trim();
  if (text === '+todo' && state.phase.k === 'idle') {
    return state.missed ? addTodo({ ...state, missed: undefined }, state.missed, input.source, ctx) : done(state, reply(state.lang, 'info', 'silent'));
  }
  const ph = state.phase;
  // silence: nothing is ever saved on silence
  if (!text) return done(state, keepCard(state, reply(state.lang, 'info', 'silent')));
  if (ph.k === 'idle') return fresh(state, input, ctx);

  const d = ph.d;
  const lang = d.lang;
  // the phone may have been locked after the question was asked
  if (lockedBlocked(d.p.type, ctx) || (ctx.locked && d.p.half)) return done({ ...state, phase: { k: 'idle' }, queue: [] }, reply(lang, 'info', 'unlock'));

  const picked = text.startsWith('@') ? ctx.customers.find((c) => c.id === text.slice(1)) : undefined;
  const detected = detectLang(text, ctx.preferred, lang).lang;
  // a "no" in either the conversation's language or the language of this answer is a no
  const toks = shopTokens(text, ctx, detected);
  const answers = [classify(toks), detected === lang ? null : classify(shopTokens(text, ctx, lang)), /[^\x00-\x7f]/.test(text) ? null : classify(shopTokens(text, ctx, 'hi'))];
  const a: Answer = (['cancel', 'no', 'yes'] as const).find((x) => answers.includes(x)) ?? 'other';
  const amount = amountIn(toks);
  const words = content(toks);
  /** Who an answer means: by name or flat, then by place ("Kirana Gali wale"). */
  const whoIs = (pool: Customer[]): MatchResult<Customer> | null => {
    if (!words.length) return null;
    const m = matchCustomer(plain(words), pool);
    if (m.status === 'resolved') return m;
    const hits = placeHits(words.map((t) => ({ text: hasIndic(t.src) ? t.src : t.raw, raw: t.raw, i: t.i })), pool);
    const from = m.status === 'ambiguous' ? m.options : m.status === 'guess' ? [m.item] : pool.filter((c) => hits.has(c.id));
    const left = narrowByPlace(from, hits);
    if (left.length === 1 && hits.has(left[0].id)) {
      // out of a short list that is clear; out of the whole book it is a suggestion
      return { status: m.status === 'ambiguous' || pool !== ctx.customers ? 'resolved' : 'guess', item: left[0], score: m.score, mention: plain(words) };
    }
    if (m.status === 'unknown' && left.length > 1) return { status: 'ambiguous', options: left.slice(0, 6), score: m.score, mention: plain(words) };
    return m;
  };
  const named = () => whoIs(ctx.customers);

  if (ph.k === 'details') return details(state, ph, input, ctx, { toks, a, amount });
  if (a === 'cancel') return step(state, { kind: 'cancel' }, ctx);
  if (isNewEntry(text, lang, ph, ctx)) return fresh({ ...state, phase: { k: 'idle' }, queue: [] }, { ...input, text: withoutNo(text) }, ctx);

  switch (ph.k) {
    case 'confirm':
    case 'big': {
      if (a === 'yes') return onYes(state, { ...(ph.k === 'big' ? { ...d, bigChecked: true } : d), confirmedBy: input.via ?? 'typed' }, ctx);
      // "aur 100": 100 more than the card says, read back again
      if (toks[0]?.n === 'aur' && amount && d.amount !== undefined && ['add_credit', 'record_payment', 'remove_amount'].includes(d.p.type) && toks.filter((t) => t.src && !PARTICLES.has(t.n)).length <= 3) {
        return advance(state, withAmount(d, { value: paise(d.amount + amount.value), confusable: false }), ctx);
      }
      // "100 doodh, 100 bread" on a credit card: what the amount was for
      if (d.p.type === 'add_credit' && d.amount !== undefined && a !== 'no') {
        const said = linesOf(shopTokens(text.replace(/[,;+]/g, ' aur '), ctx, detected));
        const numIdx = new Set(findNumbers(toks).flatMap((x) => Array.from({ length: x.end - x.start }, (_, k) => x.start + k)));
        const one = !said && amount && content(toks).length && numIdx.size > 0 && findNumbers(toks).length === 1 && !interpret(text, ctx, lang).actions.some((x) => x.customer.status === 'resolved' || x.customer.status === 'ambiguous')
          ? { lines: [{ name: titleCase(content(toks).filter((t) => !numIdx.has(t.i) && !STOP_ITEM.has(t.n)).map((t) => (hasIndic(t.src) ? t.src : t.raw)).join(' ')), amount: amount.value }] } : undefined;
        const got = said ?? one;
        if (got && got.lines.every((l) => l.name)) {
          const lines = [...(d.lines ?? []), ...got.lines];
          const sum = linesSum(lines);
          const total = said?.total ?? d.amount;
          if (sum <= total) return advance(state, { ...d, amount: total, lines, item: undefined }, ctx);
          // more than the card: the card's amount was too small, read it back with the items' sum
          return advance(state, { ...d, amount: sum, lines, item: undefined, bigChecked: false }, ctx);
        }
      }
      // "nahi, 70" and "haan 70": the new amount is read back, never saved directly
      const yesAnd = a === 'other' && toks.some((t) => YES.has(t.n));
      // "no, at 5" / "kal nahi, parso": a new date for a to-do or delivery
      if (['add_reminder', 'add_delivery', 'move_task'].includes(d.p.type)) {
        const said = toks.filter((t) => !NO.has(t.n) && !YES.has(t.n)).map((t, i) => ({ ...t, i }));
        const when = parseWhen(said, ctx.now, true);
        if (when && said.every((t, i) => when.used.has(i) || SOFT.has(t.n) || PARTICLES.has(t.n))) return advance(state, { ...d, p: { ...d.p, when } }, ctx);
      }
      if ((a === 'no' || yesAnd) && amount && d.amount !== undefined) return advance(state, withAmount(d, amount), ctx);
      // "nahi, hatana hai" about an addition: read it back as a removal. "hatado" alone: drop this entry.
      const off = offWords(toks);
      if (off.size && !amount && toks.every((t, i) => off.has(i) || NO.has(t.n) || SOFT.has(t.n) || PARTICLES.has(t.n))) {
        if (d.p.type === 'add_credit' && toks.some((t) => NO.has(t.n))) return advance(state, { ...d, bigChecked: false, p: { ...d.p, type: 'remove_amount' } }, ctx);
        return step(state, { kind: 'cancel' }, ctx);
      }
      if (a === 'no') {
        const m = named();
        if (m?.status === 'resolved' && needsCustomer(d.p.type)) return advance(state, withCustomer(d, m.item), ctx);
        if (m?.status === 'ambiguous' && needsCustomer(d.p.type)) return resolveCustomer(state, { ...d, customer: undefined, p: { ...d.p, customer: m } }, ctx);
        if (ph.k === 'big') return step(state, { kind: 'cancel' }, ctx);
        return done({ ...state, phase: { k: 'whats_wrong', d } }, reply(lang, 'ask', 'whatWrong', {}, {
          chips: [['wName', 'naam'], ['wAmount', 'raqam'], d.p.type === 'open_account' ? ['address', 'pata'] : ['wItem', 'saaman']].map(([k, value]): Chip => ({ label: bi(lang, k), value }))
            .concat({ label: bi(lang, 'wCancel'), value: 'chhodo', kind: 'no' }),
        }));
      }
      // a brand-new command replaces the pending one (nothing saved)
      if (!yesAnd && ph.k === 'confirm' && interpret(text, ctx, lang).actions.length) {
        return fresh({ ...state, phase: { k: 'idle' }, queue: [] }, input, ctx);
      }
      return done(state, keepCard(state, reply(lang, 'ask', 'yesNo')));
    }

    case 'whats_wrong': {
      // a whole new sentence with a name ("Meena ke 200 likho") is a new command, not a fix to this one
      const again = toks.length >= 3 ? interpret(text, ctx, lang).actions[0] : undefined;
      if (again && again.customer.status !== 'none') return fresh({ ...state, phase: { k: 'idle' }, queue: [] }, input, ctx);
      if (amount && d.amount !== undefined) return advance(state, withAmount(d, amount), ctx);
      const t = new Set(toks.map((x) => x.n));
      const any = (...w: string[]) => w.some((x) => t.has(norm(x)));
      if (d.p.type === 'open_account') {
        if (any('naam', 'name', 'kaun')) return done({ ...state, phase: { k: 'ask_name', d } }, reply(lang, 'ask', 'askName'));
        if (any('pata', 'address', 'flat', 'building')) return done({ ...state, phase: { k: 'ask_address', d } }, reply(lang, 'ask', 'askAddress'));
      }
      if (any('naam', 'name', 'customer', 'kaun') && needsCustomer(d.p.type)) return done({ ...state, phase: { k: 'ask_customer', d: { ...d, customer: undefined } } }, askCustomer(lang, ctx));
      if (any('raqam', 'rakam', 'amount', 'paise', 'rupaye')) return done({ ...state, phase: { k: 'ask_amount', d } }, reply(lang, 'ask', 'howMuch'));
      if (any('saaman', 'item', 'cheez')) return done({ ...state, phase: { k: 'ask_item', d, word: '' } }, reply(lang, 'ask', 'whichItem'));
      const m = named();
      if (m?.status === 'resolved' && needsCustomer(d.p.type)) return advance(state, withCustomer(d, m.item), ctx);
      return done(state, reply(lang, 'ask', 'whatWrong'));
    }

    case 'pick_customer': {
      const options = ph.options.map((id) => ctx.customers.find((c) => c.id === id)).filter((c): c is Customer => !!c);
      if (picked && options.includes(picked)) return advance(state, withCustomer(d, picked), ctx);
      const m = whoIs(options);
      if (m?.status === 'ambiguous' && m.options.length < options.length) return resolveCustomer(state, { ...d, p: { ...d.p, customer: { ...m, mention: 'mention' in d.p.customer ? d.p.customer.mention : m.mention } } }, ctx);
      if (m && (m.status === 'resolved' || m.status === 'guess')) return advance(state, withCustomer(d, m.item), ctx);
      return done(state, pickCustomerReply(lang, options, 'mention' in d.p.customer ? d.p.customer.mention : ''));
    }

    case 'guess_customer':
    case 'new_customer': {
      if (picked && ph.k === 'new_customer') return advance(state, withCustomer(d, picked), ctx);
      if (a === 'yes') {
        if (ph.k === 'guess_customer') {
          const c = ctx.customers.find((x) => x.id === ph.guessId);
          return c ? advance(state, withCustomer(d, c), ctx) : done({ ...state, phase: { k: 'ask_customer', d } }, askCustomer(lang, ctx));
        }
        const digits = /^(?:\d{2,5}|[a-z]{1,2}-?\d{1,4})$/i.test(ph.mention);
        const flat = digits ? tidyFlat(ph.mention) : undefined;
        const customer: Customer = {
          id: newId('c'), name: flat ? `Flat ${flat}` : titleCase(ph.mention).replace(/ Ji$/, ' ji'),
          flat, aliases: flat ? [`${flat} wale`] : [], createdAt: Date.now(),
        };
        const r = advance(state, withCustomer({ ...d, madeCustomer: customer.id }, customer), { ...ctx, customers: [...ctx.customers, customer] });
        return { ...r, effects: [{ type: 'customer', customer }, ...r.effects] };
      }
      // a different name is a correction, not a yes
      const m = named();
      if (m && m.status !== 'unknown') return resolveCustomer(state, { ...d, p: { ...d.p, customer: m } }, ctx);
      if (a === 'no') return done({ ...state, phase: { k: 'ask_customer', d } }, askCustomer(lang, ctx));
      return done(state, askYesNo(lang));
    }

    case 'ask_customer': {
      if (picked) return advance(state, withCustomer(d, picked), ctx);
      if (a === 'yes' || a === 'no') return done(state, askCustomer(lang, ctx)); // "haan" is not a name
      const m = named();
      if (!m) return done(state, askCustomer(lang, ctx));
      return resolveCustomer(state, { ...d, p: { ...d.p, customer: m } }, ctx);
    }

    case 'pick_amount':
    case 'ask_amount':
      return amount ? advance(state, withAmount(d, amount), ctx) : done(state, reply(lang, 'ask', 'justAmount'));

    case 'ask_name': {
      if (a === 'yes' || a === 'no') return done(state, reply(lang, 'ask', 'askName'));
      const { account } = parseAccount([shopTokens(text, ctx, detected)], () => false);
      if (!account.name) return done(state, reply(lang, 'ask', 'askName'));
      return advance(state, { ...d, isNew: undefined, p: { ...d.p, account: { ...d.p.account, ...account } } }, ctx);
    }

    case 'ask_address': {
      if (a === 'yes' || a === 'no') return done(state, reply(lang, 'ask', 'askAddress'));
      const said = parseAccount(text.split(',').map((x) => shopTokens(x, ctx, detected)), (n) => PARTICLES.has(n)).account;
      const number = /^\s*\d{1,5}\s*$/.test(text) ? tidyFlat(text) : undefined;
      const where = { flat: number ?? said.flat, building: said.building, place: said.place, landmark: said.landmark };
      // words with no "building" or "road" are kept as the building
      if (!hasAddress(where) || (said.name && !where.building)) where.building ??= said.name;
      return advance(state, { ...d, p: { ...d.p, account: { name: d.p.account?.name, ...where } } }, ctx);
    }

    case 'account_exists': {
      if (text === '+new' || (toks.some((t) => ['naya', 'new'].includes(t.n)) && a !== 'no')) return advance(state, { ...d, isNew: true }, ctx);
      const options = ctx.customers.filter((c) => ph.options.includes(c.id));
      const c = picked && options.includes(picked) ? picked : (() => { const m = whoIs(options); return m?.status === 'resolved' ? m.item : undefined; })();
      if (!c) return done(state, accountExists(lang, d, options));
      // the account is already there: put the amount on it (read back first), or just show it
      const type = d.p.amount.value === undefined && !d.p.amount.options ? 'get_balance' : d.p.paid ? 'record_payment' : 'add_credit';
      return advance(state, { ...d, customer: c, p: { ...d.p, type, view: true, customer: { status: 'resolved', item: c, score: 1, mention: c.name } } }, ctx);
    }

    case 'ask_direction': {
      const off = text === '+off' || offWords(toks).size > 0, add = text === '+add' || saysAdd(toks);
      if (off === add || (a === 'no' && text[0] !== '+')) return done(state, askDirection(lang, d)); // neither, both, or a "don't"
      return advance(state, { ...d, p: { ...d.p, unsure: undefined, type: off ? 'remove_amount' : 'add_credit' } }, ctx);
    }

    case 'ask_when': {
      const when = parseWhen(toks, ctx.now, true);
      return when ? advance(state, { ...d, p: { ...d.p, when } }, ctx) : done(state, reply(lang, 'ask', 'askWhen'));
    }

    case 'pick_todo': {
      const options = d.p.targets ?? [];
      const hit = text.startsWith('#') ? options.filter((o) => o.id === text.slice(1)) : findTodos(toks, new Set(), options);
      if (hit.length === 1) return advance(state, { ...d, p: { ...d.p, targets: hit } }, ctx);
      if (a === 'no') return step(state, { kind: 'cancel' }, ctx);
      return done(state, whichTodo(lang, options));
    }

    case 'pick_sub': {
      const options = ctx.subscriptions.filter((s) => ph.options.includes(s.id));
      const said = words.length ? itemKey(plain(words), ctx) : '';
      const hits = text.startsWith('#') ? options.filter((s) => s.id === text.slice(1)) : options.filter((s) => itemKey(s.item, ctx) === said);
      if (hits.length === 1) return advance(state, { ...d, subId: hits[0].id }, ctx);
      if (a === 'no') return step(state, { kind: 'cancel' }, ctx);
      return done(state, whichSub(lang, options));
    }

    case 'ask_range': {
      // "hamesha ke liye": not a pause after all. It is read back like any other change.
      if (toks.some((t) => ['hamesha', 'forever', 'permanently'].includes(t.n)) && !ctx.locked) return advance(state, { ...d, p: { ...d.p, type: 'stop_sub' } }, ctx);
      const range = parseDateRange(toks, ctx.now) ?? undefined;
      const when = range ? undefined : parseWhen(toks, ctx.now) ?? undefined;
      if (!range && !when) return done(state, reply(lang, 'ask', 'pauseWhen'));
      return advance(state, { ...d, p: { ...d.p, range, when } }, ctx);
    }

    case 'ask_item': {
      // "'thanda' kaunsa saaman hai, aur kitne ka?" → "cold drink, 20 ka"
      const said = words.filter((t) => !/^[\d₹]/.test(t.raw) && !['sau', 'hazar'].includes(t.n));
      const spokenWords = plain(said);
      if (!spokenWords && !ph.word) return done(state, reply(lang, 'ask', 'whichItem'));
      if (d.p.type === 'add_reminder') return advance(state, { ...d, p: { ...d.p, text: text.charAt(0).toUpperCase() + text.slice(1) } }, ctx);
      const hit = said.length ? lookupProduct(said.map((t) => t.raw).join(' '), ctx.products, ctx.learned) : null;
      const itemLabel = hit?.label ?? (spokenWords ? titleCase(spokenWords) : titleCase(ph.word));
      const price = amount?.value ?? hit?.price;
      const effects: Effect[] = ph.word ? [{ type: 'learn', word: ph.word, label: itemLabel, price, productId: hit?.productId }] : [];
      const item = ph.word && spokenWords ? `${titleCase(ph.word)} (${itemLabel})` : itemLabel;
      const total = d.amount ?? (price !== undefined ? paise(price * (d.p.qty ?? 1)) : undefined);
      const r = advance(state, { ...d, item, amount: total, asked: true, bigChecked: false }, ctx);
      return { ...r, effects: [...effects, ...r.effects] };
    }
  }
}

/** Whatever was typed becomes a to-do (or goes on the order list). Never money. */
function addTodo(state: EngineState, raw: string, source: Source, ctx: EngineCtx, customerId?: string): Result {
  const text = raw.trim();
  const { lang, unsupported } = detectLang(text, ctx.preferred);
  if (!text) return done(state, reply(state.lang, 'info', 'silent'));
  const asked = unsupported ? undefined : interpret(text, ctx).actions;
  const st: EngineState = { ...state, phase: { k: 'idle' }, queue: [], failures: 0, lang };
  // only these may come out of the to-do box; anything about money is kept as plain words
  const safe = asked?.length === 1 && ['add_delivery', 'add_to_order_list'].includes(asked[0].type) ? asked[0] : null;
  const p = safe ?? (unsupported ? null : interpretOne(text, ctx, lang, 'add_reminder'));
  const plainTodo: Parsed = { type: 'add_reminder', customer: { status: 'none' }, amount: {}, text, heard: text };
  const customer = ctx.customers.find((c) => c.id === customerId);
  return advance(st, { p: p ?? plainTodo, lang, source, direct: true, customer }, ctx);
}

const accountExists = (lang: Lang, d: Draft, options: Customer[]): Reply => reply(lang, 'ask', 'acctExists', { name: d.p.account?.name ?? '' }, {
  chips: [...options.map(customerChip), { label: bi(lang, 'addCustomer'), value: '+new' }],
});

/** Customers who may be the same person: the name fits, and the address does not say otherwise. */
function maybeSame(account: NonNullable<Parsed['account']>, ctx: EngineCtx): Customer[] {
  const m = matchByName(account.name!, ctx.customers);
  const found = m.status === 'ambiguous' ? m.options : m.status === 'resolved' ? [m.item] : [];
  const same = (x?: string, y?: string) => !x || !y || normalizeName(x) === normalizeName(y);
  return found.filter((c) => (!account.flat || !c.flat || tidyFlat(account.flat) === tidyFlat(c.flat)) && same(account.building, c.building) && same(account.place, c.place));
}

const likelyAmount = (d: Draft) => d.amount ?? d.p.amount.value ?? (d.p.item?.price ?? 0) * (d.p.qty ?? 1);
export const askDirection = (lang: Lang, d: Draft): Reply => reply(lang, 'ask', 'addOrOff', { amt: formatINR(likelyAmount(d)) }, {
  chips: [{ label: bi(lang, 'add'), value: '+add' }, { label: bi(lang, 'takeOff'), value: '+off' }],
}, { amt: amountSpeech(lang, likelyAmount(d)) });

const whichTodo = (lang: Lang, options: OpenItem[]): Reply =>
  reply(lang, 'ask', 'whichTodo', {}, { chips: options.map((o) => ({ label: o.title, value: '#' + o.id })) });

const recurOf = (p: Parsed) => p.recur ?? { repeat: p.repeat };

const done = (state: EngineState, r: Reply, effects: Effect[] = []): Result => ({ state: { ...state, lang: r.lang }, reply: r, effects });

function audioError(state: EngineState, error: Extract<Input, { kind: 'audio_error' }>['error']): Result {
  const lang = state.lang;
  const failures = error === 'short' ? state.failures : state.failures + 1;
  const showFallback = failures >= 2;
  return done({ ...state, failures }, keepCard(state, reply(lang, 'error', error, {}, { showFallback })));
}

const MONEY = ['add_credit', 'record_payment', 'remove_amount'];
/** "nahi, Sharma ji ke 60" → "Sharma ji ke 60" */
function withoutNo(text: string): string {
  const words = text.split(/(?<=[\s,])/);
  while (words.length > 1 && tokenize(words[0]).every((t) => NO.has(t.n))) words.shift();
  return words.join('');
}
/**
 * In the middle of a question about money: a whole sentence about somebody else, or
 * the other way round ("Sharma ji ne 60 lauta diye"). It replaces the pending entry.
 * Taking only its amount would put it on the wrong person, or in the wrong direction.
 */
function isNewEntry(text: string, lang: Lang, ph: EngineState['phase'], ctx: EngineCtx): boolean {
  if (ph.k === 'idle' || !MONEY.includes(ph.d.p.type) || !['confirm', 'big', 'whats_wrong', 'pick_amount', 'ask_amount', 'ask_direction', 'pick_customer', 'guess_customer', 'new_customer', 'ask_customer'].includes(ph.k)) return false;
  const p = interpret(withoutNo(text), ctx, lang).actions[0];
  if (!p || !MONEY.includes(p.type) || (p.amount.value === undefined && !p.amount.options && !p.half)) return false;
  const m = p.customer;
  const said = m.status === 'resolved' || m.status === 'guess' ? [m.item.id] : m.status === 'ambiguous' ? m.options.map((c) => c.id) : [];
  if (!said.length) return false;
  if (p.type !== ph.d.p.type && !p.unsure && !ph.d.p.unsure) return true;
  const asked = ph.k === 'pick_customer' ? ph.options : ph.k === 'guess_customer' ? [ph.guessId] : ph.d.customer ? [ph.d.customer.id] : null;
  return asked ? !said.some((id) => asked.includes(id)) : ph.d.amount !== undefined && p.amount.value !== ph.d.amount;
}

function fresh(state: EngineState, input: Extract<Input, { kind: 'text' }>, ctx: EngineCtx): Result {
  const it = interpret(input.text, ctx);
  const lang = it.lang;
  if (it.otherLanguage || !it.actions.length) {
    const failures = state.failures + 1;
    return done({ ...state, lang, failures, phase: { k: 'idle' }, queue: [], missed: it.heard },
      reply(lang, 'error', it.otherLanguage ? 'otherLang' : 'notUnderstood', { heard: it.heard },
        { heard: it.heard, chips: [{ label: bi(lang, 'saveTodo'), value: '+todo' }], showFallback: failures >= 2, examples: it.otherLanguage ? undefined : examples(lang) }));
  }
  // alternatives from the speech engine disagree on the amount → ask (₹15 ya ₹50?)
  if (input.alternatives?.length && it.actions.length === 1) {
    const a0 = it.actions[0];
    if (a0.amount.value !== undefined) {
      const alt = input.alternatives.map((t) => interpret(t, ctx, lang).actions[0]?.amount.value).find((v) => validAmount(v) && v !== a0.amount.value);
      if (alt !== undefined) a0.amount = { options: [a0.amount.value, alt] };
    }
  }
  const drafts: Draft[] = it.actions.map((p) => ({ p, lang, source: input.source }));
  const st: EngineState = { ...state, lang, failures: 0, missed: undefined, queue: drafts.slice(1) };
  const r = advance(st, drafts[0], ctx);
  if (drafts.length > 1) {
    const n = drafts.length;
    r.reply.en = `${msg('en', 'tasks', { n })} ${r.reply.en}`;
    r.reply.text = `${msg(lang, 'tasks', { n: lang === 'hi' && n === 2 ? 'Do' : n })} ${r.reply.text}`;
    r.reply.speech = `${spoken(lang, 'tasks', { n: lang === 'hi' && n === 2 ? 'दो' : n })} ${r.reply.speech ?? ''}`;
  }
  r.reply.heard = it.heard;
  return r;
}

function resolveCustomer(state: EngineState, d: Draft, ctx: EngineCtx): Result {
  const c = d.p.customer;
  const lang = d.lang;
  switch (c.status) {
    case 'resolved': return advance(state, withCustomer(d, c.item), ctx);
    case 'ambiguous':
      return done({ ...state, phase: { k: 'pick_customer', d, options: c.options.map((o) => o.id) } }, pickCustomerReply(lang, c.options, c.mention));
    case 'guess':
      // money with a clear amount: the read-back already shows the full name and what was heard, so one yes is enough
      if ((d.p.type === 'get_balance' || (MONEY.includes(d.p.type) && d.p.amount.value !== undefined && !d.p.unsure)) && c.score > GUESS_AT && soundsLike(hasIndic(c.mention) ? toRoman(c.mention) : c.mention, [c.item]).length) return advance(state, withCustomer(d, c.item), ctx); // a name, not a place
      return done({ ...state, phase: { k: 'guess_customer', d, guessId: c.item.id } },
        reply(lang, 'ask', 'didYouMean', { name: [c.item.name, placeText(c.item)].filter(Boolean).join(', ') }, { chips: yesNo(lang) }));
    case 'unknown':
      // nothing can be taken off somebody who is not in the book
      if (d.p.type === 'remove_amount') return done({ ...state, phase: { k: 'ask_customer', d } }, askCustomer(lang, ctx));
      {
        // a badly heard name ("faah" for Farah): offer the customers it sounds like, next to "new customer"
        const near = soundsLike(c.mention, ctx.customers);
        const chips = near.length ? [...near.map((x): Chip => ({ label: x.name, value: `@${x.id}`, kind: 'neutral' })), ...yesNo(lang)] : yesNo(lang);
        return done({ ...state, phase: { k: 'new_customer', d, mention: c.mention } },
          reply(lang, 'ask', 'newCust', { name: isFlatCode(c.mention.toLowerCase()) ? tidyFlat(c.mention) : c.mention }, { chips }));
      }
    default:
      return done({ ...state, phase: { k: 'ask_customer', d } }, askCustomer(lang, ctx));
  }
}

/** Customers whose first name is one or two letters away from what was heard. */
function soundsLike(mention: string, customers: Customer[]): Customer[] {
  const w = mention.toLowerCase().replace(/[^a-z]/g, '');
  if (w.length < 3 || /^\d/.test(mention)) return [];
  const dist = (a: string, b: string) => {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  };
  return customers.map((c) => ({ c, n: dist(w, c.name.split(' ')[0].toLowerCase().replace(/[^a-z]/g, '')) }))
    .filter((x) => x.n <= 2 && x.c.name[0].toLowerCase() === w[0]).sort((a, b) => a.n - b.n).slice(0, 2).map((x) => x.c);
}

function pickCustomerReply(lang: Lang, options: Customer[], mention: string): Reply {
  const r = reply(lang, 'ask', 'which', { name: titleCase(mention.split(' ')[0] || '') }, { chips: options.map(customerChip) });
  // read the choices out too, for someone who is not looking at the phone
  return { ...r, speech: `${r.speech} ${options.slice(0, 4).map((o) => [o.name, placeText(o)].filter(Boolean).join(', ')).join('; ')}` };
}

function askCustomer(lang: Lang, ctx: EngineCtx): Reply {
  const bal = balances(ctx.ledger);
  const top = [...ctx.customers].sort((a, b) => (bal.get(b.id) ?? 0) - (bal.get(a.id) ?? 0)).slice(0, 4);
  return reply(lang, 'ask', 'whose', {}, { chips: top.map(customerChip) });
}

/** Fill in whatever is still missing, then read back. */
function advance(state: EngineState, d: Draft, ctx: EngineCtx): Result {
  const p = d.p;
  const lang = d.lang;
  // nothing to confirm: say so, then carry on with any other task from the same sentence
  const stop = (key: string, params: Params = {}, tone: Reply['tone'] = 'info') =>
    next({ ...state, phase: { k: 'idle' } }, reply(lang, tone, key, params), [], ctx);

  if (lockedBlocked(p.type, ctx) || (ctx.locked && p.half)) return stop('unlock');
  if (p.half && d.customer) {
    const bal = balanceOf(ctx.ledger, d.customer.id);
    if (bal <= 0) return stop('owesNothing', { who: fullName(d.customer, ctx) });
    d = { ...d, amount: paise(bal / 2), read: bal };
  }
  if (p.clash) return stop('oneAtATime', { name: p.clash.map(titleCase).join(', ') }, 'error');
  const named = p.type === 'sub_done' && p.customer.status !== 'none';
  if ((needsCustomer(p.type) || named) && !d.customer) return resolveCustomer(state, d, ctx);
  const c = d.customer!;
  const said = 'mention' in p.customer ? normalizeName(p.customer.mention.replace(/\b(ji|jee|wale|wala|wali)\b/gi, '')) : '';
  const byNick = c && said && normalizeName(c.name) !== said && !normalizeName(c.name).split(' ').includes(said) ? c.aliases.find((a) => normalizeName(a) === said && !/^\d/.test(a)) : undefined;
  const who = c ? label(c, ctx) + (byNick && p.type !== 'add_alias' ? `, “${byNick}”` : '') : '';
  const askItem = (word: string, key: string) =>
    done({ ...state, phase: { k: 'ask_item', d, word } }, reply(lang, 'ask', key, { word }));

  switch (p.type) {
    case 'open_account': {
      const acc = p.account ?? {};
      if (!acc.name) return done({ ...state, phase: { k: 'ask_name', d } }, reply(lang, 'ask', 'askName'));
      const similar = maybeSame(acc, ctx);
      if (!d.isNew && similar.length) return done({ ...state, phase: { k: 'account_exists', d, options: similar.slice(0, 6).map((x) => x.id) } }, accountExists(lang, d, similar.slice(0, 6)));
      if (d.amount === undefined) {
        const options = p.amount.options?.filter(validAmount) ?? [];
        if (options.length > 1) return askAmountOptions(state, d, options);
        const said = options[0] ?? p.amount.value;
        if (validAmount(said)) d = { ...d, amount: paise(said), confusable: p.amount.confusable };
      }
      const customer: Customer = { id: d.customer?.id ?? newId('c'), createdAt: Date.now(), aliases: acc.nick && normalizeName(acc.nick) !== normalizeName(acc.name) ? [acc.nick] : [], name: acc.name, flat: acc.flat, building: acc.building, place: acc.place, landmark: acc.landmark };
      // two people with the same name and address could never be told apart
      if (ctx.customers.some((x) => normalizeName(x.name) === normalizeName(customer.name) && placeText(x).toLowerCase() === placeText(customer).toLowerCase())) {
        return done({ ...state, phase: { k: 'ask_address', d } }, reply(lang, 'ask', 'samePerson'));
      }
      d = { ...d, customer };
      const where = [placeText(customer, 'Flat'), ...customer.aliases.map((x) => `nickname ${x}`)].filter(Boolean).join(', ');
      const money = (l: Lang, t: string) => (d.amount === undefined ? '' : ` — ${t} ${msg(l, p.paid ? 'kPayment' : 'kCredit').toLowerCase()}`);
      const amt = d.amount === undefined ? '' : amtText(d.amount, d.confusable);
      return confirmReply(state, d, 'newAccount', { who: customer.name, where: where ? ` — ${where}` : '', amt: money(lang, amt) },
        { amt: d.amount === undefined ? '' : money(lang, amountSpeech(lang, d.amount, d.confusable)) }, { amt: money('en', amt) });
    }
    case 'remove_amount': {
      const bal = balanceOf(ctx.ledger, c.id);
      if (bal <= 0) return stop('owesNothing', { who: fullName(c, ctx) });
      if (d.item === undefined) d = { ...d, item: p.item?.spoken ?? p.itemText };
      const price = (p.item?.price ?? 0) * (p.qty ?? 1);
      if (p.all) d = { ...d, amount: bal };
      else if (!validAmount(d.amount)) {
        const options = p.amount.options?.filter(validAmount) ?? [];
        if (options.length > 1) return askAmountOptions(state, d, options);
        const said = options[0] ?? p.amount.value ?? (validAmount(price) ? price : undefined);
        if (!validAmount(said)) return done({ ...state, phase: { k: 'ask_amount', d: { ...d, amount: undefined } } }, reply(lang, 'ask', 'offHowMuch'));
        d = { ...d, amount: paise(said), confusable: p.amount.confusable };
      }
      const amt = d.amount!;
      if (amt > bal) {
        return done({ ...state, phase: { k: 'ask_amount', d: { ...d, amount: undefined, p: { ...p, amount: {}, item: undefined } } } },
          reply(lang, 'ask', 'offTooMuch', { who, amt: formatINR(bal) }, {}, { amt: amountSpeech(lang, bal) }));
      }
      const shown = itemWithQty(d), rest = paise(bal - amt);
      d = { ...d, read: bal };
      return confirmReply(state, d, 'off', { who, amt: amtText(amt, d.confusable), item: shown ? ` — ${shown}` : '', rest: formatINR(rest) },
        { amt: amountSpeech(lang, amt, d.confusable), rest: amountSpeech(lang, rest), item: shown ? `, ${shown}` : '' });
    }
    case 'add_credit':
    case 'record_payment': {
      if (p.unsure) return done({ ...state, phase: { k: 'ask_direction', d } }, askDirection(lang, d));
      const credit = p.type === 'add_credit';
      if (credit && p.lines && d.lines === undefined && d.amount === undefined) {
        d = { ...d, lines: p.lines };
        const sum = linesSum(p.lines);
        // "200 udhaar: 150 doodh, 100 bread": the items add to more than was said. Ask which is right.
        if (p.total !== undefined && sum > p.total) {
          const r = askAmountOptions(state, d, [sum, p.total]);
          const note = (l: Lang) => msg(l, 'itemsMore', { sum: formatINR(sum), said: formatINR(p.total!) });
          return { ...r, reply: { ...r.reply, text: `${note(lang)} ${r.reply.text}`, en: `${note('en')} ${r.reply.en}`, speech: `${spoken(lang, 'itemsMore', { sum: amountSpeech(lang, sum), said: amountSpeech(lang, p.total) })} ${r.reply.speech ?? ''}` } };
        }
      }
      if (d.item === undefined && !d.lines) d = { ...d, item: p.item?.spoken ?? p.itemText };
      if (!validAmount(d.amount)) d = { ...d, amount: undefined }; // however it was worked out
      if (d.amount === undefined) {
        const options = p.amount.options?.filter(validAmount) ?? [];
        if (options.length > 1) return askAmountOptions(state, d, options);
        const said = options[0] ?? p.amount.value;
        if (validAmount(said)) d = { ...d, amount: paise(said), confusable: p.amount.confusable };
        else if (credit && !d.asked && said === undefined && validAmount((p.item?.price ?? 0) * (p.qty ?? 1))) d = { ...d, amount: paise(p.item!.price! * (p.qty ?? 1)) };
        else if (credit && !d.asked && said === undefined && p.itemText) return askItem(p.itemText, 'askItem');
        else return done({ ...state, phase: { k: 'ask_amount', d } }, reply(lang, 'ask', credit ? 'addHowMuch' : 'paidHowMuch'));
      }
      const amt = amtText(d.amount!, d.confusable);
      const sp = { amt: amountSpeech(lang, d.amount!, d.confusable) };
      if (credit && d.lines?.length) {
        const r = confirmReply(state, d, 'credit', { who, amt, item: ` — ${linesText(lang, d.lines, d.amount!)}` }, { ...sp, item: `, ${linesText(lang, d.lines, d.amount!, true)}` }, { item: ` — ${linesText('en', d.lines, d.amount!)}` });
        return r;
      }
      const shown = [itemWithQty(d), !credit && p.mode ? msg(lang, MODE_KEY[p.mode]) : ''].filter(Boolean).join(', ');
      const r = confirmReply(state, d, credit ? 'credit' : 'paid', { who, amt, item: shown ? ` — ${shown}` : '' }, { ...sp, item: shown ? `, ${shown}` : '' });
      // every credit can say what it was for; a plain yes saves the total as it is
      if (credit && !shown) r.reply.hint = msg(lang, 'itemsHint');
      return r;
    }
    case 'settle_balance': {
      const bal = balanceOf(ctx.ledger, c.id);
      if (bal <= 0) return stop('owesNothing', { who: fullName(c, ctx) });
      return confirmReply(state, { ...d, amount: bal }, 'settle', { who: fullName(c, ctx), amt: formatINR(bal) }, { amt: amountSpeech(lang, bal) });
    }
    case 'get_balance': {
      const bal = balanceOf(ctx.ledger, c.id);
      const extra = { navigate: p.view && !ctx.locked ? c.id : undefined };
      const r = bal > 0 ? reply(lang, 'ok', 'owes', { who, amt: formatINR(bal) }, extra, { amt: amountSpeech(lang, bal) })
        : reply(lang, 'ok', 'owesNothing', { who }, extra);
      return next({ ...state, phase: { k: 'idle' } }, r, [], ctx);
    }
    case 'share_statement':
      return confirmReply(state, d, 'share', { who: fullName(c, ctx) });
    case 'add_purchase': {
      const item = d.item ?? p.item?.label ?? (p.itemText ? titleCase(p.itemText) : undefined);
      if (!item) return done({ ...state, phase: { k: 'ask_item', d, word: '' } }, reply(lang, 'ask', 'whichItem'));
      const cost = validAmount(p.amount.value) ? paise(p.amount.value) : undefined;
      if (cost === undefined && !p.qty) return stop('purchaseNeed', { item: item.toLowerCase() });
      d = { ...d, item, amount: cost };
      const what = [p.qty !== undefined ? `${p.qty}${p.unit ? ` ${p.unit}` : ' ×'}` : '', item.toLowerCase()].filter(Boolean).join(' ');
      const from = (l: Lang) => (p.supplier ? p.supplier.name : msg(l, 'noSupplier'));
      return confirmReply(state, d, 'purchaseAsk', { from: from(lang), what, cost: cost === undefined ? '' : `, ${formatINR(cost)}` }, { cost: cost === undefined ? '' : `, ${amountSpeech(lang, cost)}` }, { from: from('en') });
    }
    case 'day_summary': {
      const now = ctx.now?.getTime() ?? Date.now();
      const day = p.period?.key === 'yesterday' ? now - 86400000 : now;
      const s = daySummary(ctx, day, now);
      const isToday = day === now;
      const modes = (l: Lang) => (['upi', 'cash', 'card', 'other', 'unsaid'] as const).filter((m) => s.byMode[m] > 0)
        .map((m) => `${msg(l, { upi: 'mUpi', cash: 'mCash', card: 'mCard', other: 'mOther', unsaid: 'mUnsaid' }[m])} ${formatINR(s.byMode[m])}`).join(', ');
      const when = (l: Lang) => msg(l, isToday ? 'pToday' : 'pYesterday');
      const money = (l: Lang) => msg(l, 'daySum', { when: when(l), credit: formatINR(s.credit), cn: s.creditCount, paid: formatINR(s.collected), modes: modes(l) || '—', owe: formatINR(s.toCollect), n: s.owingCount });
      let extra = (_l: Lang) => '';
      if (isToday) {
        const dl = deliveryGroups(ctx, now).reduce((x, g) => x + g.due - g.done, 0);
        const rs = restockInsights(ctx.purchases ?? [], ctx, now).filter((r) => r.due).length;
        const td = ctx.tasks.filter((t) => t.status === 'open' && t.dueAt !== undefined && t.dueAt <= new Date(now).setHours(23, 59, 59, 999)).length;
        if (dl || rs || td) extra = (l: Lang) => ` ${msg(l, 'dayToday', { dl, rs, td })}`;
      }
      const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
      const r: Reply = { lang, tone: 'ok', text: cap(money(lang) + extra(lang)), en: cap(money('en') + extra('en')), speech: money(lang) + extra(lang) };
      return next({ ...state, phase: { k: 'idle' } }, r, [], ctx);
    }
    case 'list_collect': {
      const now = ctx.now?.getTime() ?? Date.now();
      const list = collectionList(ctx, now);
      if (!list.length) return next({ ...state, phase: { k: 'idle' } }, reply(lang, 'ok', 'collectNone', {}, { openCollect: true }), [], ctx);
      const total = paise(list.reduce((x, c) => x + c.owes, 0));
      const top = (l: Lang) => list.slice(0, 5).map((c) => `${label(c.customer, ctx)} ${formatINR(c.owes)}, ${msg(l, 'daysOwed', { n: c.days })}`).join('; ') + (list.length > 5 ? ' …' : '');
      return next({ ...state, phase: { k: 'idle' } }, reply(lang, 'ok', 'collectList', { n: list.length, amt: formatINR(total), list: top(lang) }, { openCollect: true }, { amt: amountSpeech(lang, total) }, { list: top('en') }), [], ctx);
    }
    case 'list_restock': {
      const now = ctx.now?.getTime() ?? Date.now();
      const due = restockInsights(ctx.purchases ?? [], ctx, now).filter((r) => r.due);
      if (!due.length) return next({ ...state, phase: { k: 'idle' } }, reply(lang, 'ok', 'restockNone', {}, { openTodos: true }), [], ctx);
      const list = due.slice(0, 6).map((r) => `${r.label}${r.usualQty ? ` (${r.usualQty}${r.unit ? ` ${r.unit}` : ''})` : ''}`).join(', ');
      return next({ ...state, phase: { k: 'idle' } }, reply(lang, 'ok', 'restockList', { n: due.length, list }, { openTodos: true }), [], ctx);
    }
    case 'add_alias': {
      const alias = p.text ?? '';
      const key = normalizeName(alias);
      const mine = [c.name, ...c.aliases].some((n) => normalizeName(n) === key);
      if (mine) return stop('aliasHave', { who: fullName(c, ctx), alias });
      // a nickname that already names somebody else would make "Golu ke 50" ambiguous for ever
      const other = ctx.customers.find((o) => o.id !== c.id && [o.name, ...o.aliases].some((n) => normalizeName(n) === key));
      if (other) return stop('aliasTaken', { alias, who: fullName(other, ctx) }, 'error');
      return confirmReply(state, d, 'aliasAsk', { alias, who: fullName(c, ctx) });
    }
    case 'get_history': {
      const h = historyOf(ctx.ledger, c.id, p.period ?? null);
      const when = (l: Lang) => (p.period ? periodText(l, p.period) : !h.entries.length && (l === 'en' || l === 'hi') ? (l === 'en' ? 'recently' : 'haal mein') : msg(l, 'lastEntries', { n: h.entries.length }));
      const extra = { navigate: !ctx.locked ? c.id : undefined };
      if (!h.entries.length) return next({ ...state, phase: { k: 'idle' } }, reply(lang, 'ok', 'historyNone', { who, when: when(lang), amt: formatINR(h.balance) }, extra, { amt: amountSpeech(lang, h.balance) }, { when: when('en') }), [], ctx);
      const list = (l: Lang) => h.entries.slice(-6).map((e) => `${new Date(e.ts).toLocaleDateString(l === 'hi' || l === 'en' ? 'en-IN' : langInfo(l).bcp47, { day: 'numeric', month: 'short' })} ${e.delta > 0 ? '+' : '−'}${formatINR(Math.abs(e.delta))}${e.item ? ` ${e.item}` : ''}`).join('; ') + (h.entries.length > 6 ? ' …' : '');
      const sums = { credit: formatINR(h.credit), paid: formatINR(h.paid), amt: formatINR(h.balance), n: h.entries.length };
      return next({ ...state, phase: { k: 'idle' } }, reply(lang, 'ok', 'historyAns', { who, when: when(lang), list: list(lang), ...sums }, extra,
        { list: '', credit: amountSpeech(lang, h.credit), paid: amountSpeech(lang, h.paid), amt: amountSpeech(lang, h.balance) }, { when: when('en'), list: list('en') }), [], ctx);
    }
    case 'send_upi': {
      const upi = ctx.settings?.upiId;
      if (!upi || !validUpiId(upi)) return stop('upiMissing');
      const bal = balanceOf(ctx.ledger, c.id);
      const amount = validAmount(p.amount.value) ? paise(p.amount.value) : bal;
      if (!validAmount(amount)) return stop('owesNothing', { who: fullName(c, ctx) });
      d = { ...d, amount };
      return confirmReply(state, d, 'upiSend', { who: fullName(c, ctx), amt: formatINR(amount) }, { amt: amountSpeech(lang, amount) });
    }
    case 'add_delivery': {
      const item = d.item ?? p.item?.spoken ?? p.itemText;
      if (!item) return askItem('', 'whichItem');
      d = { ...d, item };
      const rep = (l: Lang) => (p.repeat ? `, ${repeatText(l, recurOf(p)).toLowerCase()}` : '');
      return confirmReply(state, d, 'delivery', { who, item: itemWithQty(d)!.toLowerCase(), when: (p.when ? whenLabel(lang, p.when, ctx.now?.getTime()) : msg(lang, 'today')) + rep(lang) }, {},
        { when: (p.when ? p.when.labelEn : msg('en', 'today')) + rep('en') }, ctx);
    }
    case 'add_to_order_list': {
      const item = d.item ?? p.item?.spoken ?? p.itemText;
      if (!item) return askItem('', 'orderWhat');
      d = { ...d, item };
      return confirmReply(state, d, 'order', { item: orderItems(d).map((o) => `${[o.qty, o.unit].filter(Boolean).join(' ')} ${o.item.toLowerCase()}`.trim()).join(', ') }, {}, {}, ctx);
    }
    case 'add_reminder': {
      if (!d.customer && p.customer.status === 'resolved') d = { ...d, customer: p.customer.item };
      if (!d.customer && p.customer.status === 'ambiguous') return resolveCustomer(state, d, ctx);
      const text = p.text || p.heard;
      const extra = [
        p.supplier && !text.toLowerCase().includes(p.supplier.name.toLowerCase()) ? p.supplier.name : '',
        d.customer && !text.toLowerCase().includes(fullName(d.customer, ctx).toLowerCase()) ? label(d.customer, ctx) : '',
      ].filter(Boolean).join(', ');
      const full = (l: Lang, w?: string) => [`${text}${extra ? ` (${extra})` : ''}`, w, p.repeat && repeatText(l, recurOf(p)), p.urgent && msg(l, 'urgent'), p.tags?.map((x) => '#' + x).join(' ')].filter(Boolean).join(' — ');
      const own = full(lang, p.when && whenLabel(lang, p.when, ctx.now?.getTime()));
      return confirmReply(state, d, p.when?.hasTime || /yaad|remind/i.test(p.heard) ? 'remind' : 'todoIs', { text: own }, {}, { text: full('en', p.when?.labelEn) }, ctx);
    }
    case 'list_tasks': {
      const now = ctx.now?.getTime() ?? Date.now();
      const until = new Date(p.when?.at ?? 8.64e15 / 2).setHours(23, 59, 59, 999);
      const due = ctx.tasks.filter((t) => t.status === 'open' &&
        (!p.filter?.late || isLate(t, now)) && (!p.filter?.category || categoryOf(t) === p.filter.category) &&
        (!p.filter?.customers || p.filter.customers.includes(t.customerId ?? '')) && (!p.when || (t.dueAt !== undefined && t.dueAt <= until)))
        .sort((x, y) => (x.dueAt ?? Infinity) - (y.dueAt ?? Infinity));
      if (!due.length) return next({ ...state, phase: { k: 'idle' } }, reply(lang, 'ok', 'listEmpty', {}, { openTodos: true }), [], ctx);
      const list = (l: Lang) => due.slice(0, 5).map((t, i) => {
        const name = ctx.customers.find((x) => x.id === t.customerId)?.name;
        return `${i + 1}) ${[name && !t.text.includes(name) ? name : '', t.text].filter(Boolean).join(': ')}${t.dueAt ? ` (${formatDue(l, t.dueAt, !!t.hasTime, now)})` : ''}`;
      }).join('; ') + (due.length > 5 ? ' …' : '');
      return next({ ...state, phase: { k: 'idle' } }, reply(lang, 'ok', 'listIs', { n: due.length, list: list(lang) }, { openTodos: true }, {}, { list: list('en') }), [], ctx);
    }
    case 'all_done': {
      const targets = ctx.tasks.filter((t) => t.status === 'open').map((t): OpenItem => ({ list: 'task', id: t.id, title: t.text }));
      if (!targets.length) return stop('listEmpty');
      return confirmReply(state, { ...d, p: { ...p, targets } }, 'askAllDone', { n: targets.length });
    }
    case 'clear_done': {
      const n = [...ctx.tasks, ...ctx.orders].filter((x) => x.status === 'done').length;
      return n ? confirmReply(state, d, 'askClear', { n }) : stop('listEmpty');
    }
    case 'edit_task':
    case 'reopen_task': {
      const targets = p.targets ?? [];
      if (targets.length > 1) return done({ ...state, phase: { k: 'pick_todo', d } }, whichTodo(lang, targets));
      if (!targets.length) return stop('listEmpty');
      const text = targets[0].title;
      if (p.type === 'reopen_task') return confirmReply(state, d, 'askReopen', { text });
      const what = (l: Lang) => p.edit?.text ?? (p.edit?.notes ? `${msg(l, 'notes')}: ${p.edit.notes}` : `${msg(l, 'urgent')}: ${msg(l, p.edit?.urgent ? 'yes' : 'no')}`);
      return confirmReply(state, d, 'askEdit', { text, to: what(lang) }, {}, { to: what('en') });
    }
    case 'complete_task':
    case 'cancel_task':
    case 'move_task': {
      const targets = p.targets ?? [];
      if (targets.length > 1) return done({ ...state, phase: { k: 'pick_todo', d } }, whichTodo(lang, targets));
      if (!targets.length) return stop('listEmpty');
      const text = targets[0].title;
      if (p.type === 'complete_task') return confirmReply(state, d, 'askDone', { text });
      if (p.type === 'cancel_task' || targets[0].list === 'order') return confirmReply(state, { ...d, p: { ...p, type: 'cancel_task' } }, 'askRemove', { text });
      if (!p.when) return done({ ...state, phase: { k: 'ask_when', d } }, reply(lang, 'ask', 'askWhen'));
      return confirmReply(state, d, 'askMove', { text, when: whenLabel(lang, p.when, ctx.now?.getTime()) }, {}, { when: p.when.labelEn });
    }
    case 'list_subs': {
      const now = ctx.now?.getTime() ?? Date.now();
      const said = saidItem(d), key = said && itemKey(said, ctx);
      const at = p.when?.at;
      const rows = deliveryGroups(ctx, at ?? now).filter((g) => !key || g.key === key).flatMap((g) => g.rows).filter((r) => at === undefined || r.due);
      if (!rows.length) return next({ ...state, phase: { k: 'idle' } }, reply(lang, 'ok', 'subNone', {}, { openDeliveries: true }), [], ctx);
      const line = (l: Lang, full: boolean) => rows.slice(0, 8).map((r) => {
        const who = ctx.customers.find((x) => x.id === r.customerId)!;
        const what = r.sub ? (key ? amountText(r.sub) : deliveryText(r.sub)) : r.task!.text;
        return [label(who, ctx), what, full && at === undefined ? (r.sub ? howOften(l, r.sub) : repeatText(l, r.task!)).toLowerCase() : ''].filter(Boolean).join(', ');
      }).join('; ') + (rows.length > 8 ? ' …' : '');
      return next({ ...state, phase: { k: 'idle' } }, reply(lang, 'ok', 'subList', { n: rows.length, list: line(lang, true) }, { openDeliveries: true }, { list: line(lang, false) }, { list: line('en', true) }), [], ctx);
    }
    case 'add_sub': {
      const said = saidItem(d);
      if (!said) return askItem('', 'whichItem');
      const old = findSub(ctx, c.id, said);
      if (old && ctx.locked) return stop('unlock'); // a locked phone can only add
      const fresh = newSub(d, ctx);
      const when = (l: Lang) => [howOften(l, fresh).toLowerCase(), p.when && p.when.at > (ctx.now?.getTime() ?? Date.now()) && !p.recur?.days ? (l === 'en' ? p.when.labelEn : whenLabel(l, p.when, ctx.now?.getTime())) : ''].filter(Boolean).join(', ');
      return confirmReply(state, d, old ? 'subChange' : 'subNew', { who, item: deliveryText(fresh), when: when(lang) }, {}, { when: when('en') });
    }
    case 'sub_done': {
      const targets = subsDone(d, ctx);
      if (d.customer) {
        const r = chooseSub(state, d, ctx, (x) => !deliveredOn(x, ctx.now?.getTime() ?? Date.now()));
        if ('reply' in r) return r;
        return confirmReply(state, r.d, 'subDone', { who, item: deliveryText(r.sub) });
      }
      if (!targets.length) return next({ ...state, phase: { k: 'idle' } }, reply(lang, 'ok', 'subNone', {}, { openDeliveries: true }), [], ctx);
      const names = targets.map((x) => `${label(ctx.customers.find((y) => y.id === x.customerId)!, ctx)} (${deliveryText(x)})`);
      return confirmReply(state, d, 'subDone', { who: names.slice(0, 8).join(', ') + (names.length > 8 ? ' …' : ''), item: String(targets.length) });
    }
    case 'sub_skip': {
      const now = ctx.now?.getTime() ?? Date.now();
      const r = chooseSub(state, d, ctx, (x) => !skippedOn(x, now));
      if ('reply' in r) return r;
      return confirmReply(state, r.d, 'subSkip', { who, item: deliveryText(r.sub) });
    }
    case 'sub_bill': {
      const now = ctx.now ?? new Date();
      const r = chooseSub(state, d, ctx);
      if ('reply' in r) return r;
      // early in a month, "the bill" is last month's
      const month = r.d.month ?? (p.period ? monthKey(p.period.from) : monthKey(now.getDate() <= 7 ? new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime() : now.getTime()));
      const bill = billFor(r.sub, month, ctx);
      const mn = (l: Lang) => monthName(month, l === 'hi' || l === 'en' ? 'en-IN' : langInfo(l).bcp47);
      if (!bill) return stop('billNoRate', { who, item: r.sub.item.toLowerCase() });
      if (!bill.days.length) return stop('billNone', { who, item: r.sub.item.toLowerCase(), month: mn(lang) }, 'info');
      const was = r.sub.billed?.[month];
      if (was && ctx.ledger.some((e) => e.id === was) && !reversedIds(ctx.ledger).has(was)) return stop('billedAlready', { who, month: mn(lang) });
      const unit = r.sub.unit ? ` ${r.sub.unit}` : '';
      const line = (l: Lang) => `${r.sub.item}, ${mn(l)}: ${bill.days.length} × ${bill.qty}${unit} × ${formatINR(bill.rate)}`;
      return confirmReply(state, { ...r.d, month, amount: bill.amount, item: line('en') }, 'billAsk', { who, line: line(lang), amt: formatINR(bill.amount) }, { amt: amountSpeech(lang, bill.amount) }, { line: line('en') });
    }
    case 'stop_sub':
    case 'resume_sub': {
      const r = chooseSub(state, d, ctx);
      if ('reply' in r) return r;
      return confirmReply(state, r.d, p.type === 'stop_sub' ? 'subStop' : 'subResume', { who, item: deliveryText(r.sub) });
    }
    case 'pause_subscription': {
      const r = chooseSub(state, d, ctx);
      if ('reply' in r) return r;
      const { sub } = r;
      d = r.d;
      if (!p.range && !p.when) return done({ ...state, phase: { k: 'ask_range', d } }, reply(lang, 'ask', 'pauseWhen'));
      return confirmReply(state, d, 'pause', { who, item: sub.item.toLowerCase(), when: p.range ? rangeLabel(lang, p.range) : whenLabel(lang, p.when!, ctx.now?.getTime()) }, {}, { when: p.range?.label ?? p.when!.labelEn });
    }
    case 'undo_last': {
      const target = lastUndoable(ctx, lang);
      if (!target) return stop('undoNothing');
      return confirmReply(state, { ...d, undo: target }, 'undo', { desc: target.desc }, {}, { desc: lastUndoable(ctx, 'en')!.desc });
    }
  }
}

const saidItem = (d: Draft) => d.item ?? d.p.item?.label ?? (d.p.itemText ? titleCase(d.p.itemText) : undefined);
const deliveryText = (s: Subscription) => withQty({ ...s, item: s.item.toLowerCase() });
const findSub = (ctx: EngineCtx, customerId: string, item: string) =>
  ctx.subscriptions.find((s) => isActive(s) && s.customerId === customerId && itemKey(s.item, ctx) === itemKey(item, ctx));
/** The changed version remembers the one before it, so that it can be undone. */
function changedSub(old: Subscription | null, to: Subscription): Subscription {
  return { ...to, change: { id: newId('sc'), at: Date.now(), before: old && { ...old, change: undefined } } };
}
function newSub(d: Draft, ctx: EngineCtx): Subscription {
  const item = saidItem(d)!, old = findSub(ctx, d.customer!.id, item) ?? null;
  const today = new Date(ctx.now ?? Date.now()).setHours(0, 0, 0, 0);
  return changedSub(old, {
    pauses: [], source: d.source, createdAt: Date.now(), ...old, id: old?.id ?? newId('sub'), customerId: d.customer!.id, item: old?.item ?? item, schedule: '',
    qty: d.p.qty ?? old?.qty, unit: d.p.qty ? d.p.unit : old?.unit, ...recurOf(d.p), repeat: d.p.recur?.repeat ?? 'daily',
    every: d.p.recur?.every, days: d.p.recur?.days,
    start: d.p.when && !d.p.recur?.days ? new Date(d.p.when.at).setHours(0, 0, 0, 0) : today,
  });
}
/** Which deliveries a spoken "delivered" ticks: one customer's, or everything due today. */
function subsDone(d: Draft, ctx: EngineCtx): Subscription[] {
  const now = ctx.now?.getTime() ?? Date.now();
  if (d.customer) return ctx.subscriptions.filter((s) => s.id === d.subId);
  const said = saidItem(d), key = said && itemKey(said, ctx);
  return ctx.subscriptions.filter((s) => dueOn(s, now) && !deliveredOn(s, now) && (!key || itemKey(s.item, ctx) === key) && ctx.customers.some((c) => c.id === s.customerId));
}
/** The customer's delivery that was meant. With several, the app asks. */
function chooseSub(state: EngineState, d: Draft, ctx: EngineCtx, fits: (s: Subscription) => boolean = () => true): Result | { sub: Subscription; d: Draft } {
  const all = ctx.subscriptions.filter((s) => isActive(s) && s.customerId === d.customer!.id);
  const chosen = all.find((s) => s.id === d.subId);
  if (chosen) return { sub: chosen, d };
  const said = saidItem(d), key = said && itemKey(said, ctx);
  const left = all.filter((s) => (!key || itemKey(s.item, ctx) === key) && fits(s));
  if (!left.length) return next({ ...state, phase: { k: 'idle' } }, reply(d.lang, 'info', 'noSub', { who: label(d.customer!, ctx) }), [], ctx);
  if (left.length === 1) return { sub: left[0], d: { ...d, subId: left[0].id } };
  return done({ ...state, phase: { k: 'pick_sub', d, options: left.map((s) => s.id) } }, whichSub(d.lang, left));
}
const whichSub = (lang: Lang, subs: Subscription[]) =>
  reply(lang, 'ask', 'whichItem', {}, { chips: subs.map((s): Chip => ({ label: deliveryText(s), value: '#' + s.id, sub: howOften('en', s) })) });

const MODE_KEY: Record<PaymentMode, string> = { cash: 'mCash', upi: 'mUpi', card: 'mCard', other: 'mOther' };
/** "this week", "1–7 Dec": in the shop's language */
function periodText(l: Lang, p: NonNullable<Parsed['period']>): string {
  if (p.key === 'days') return msg(l, 'pDays', { n: p.n ?? 0 });
  if (p.key === 'month') return new Date(p.from).toLocaleDateString(l === 'hi' || l === 'en' ? 'en-IN' : langInfo(l).bcp47, { month: 'long', year: 'numeric' });
  return msg(l, { today: 'pToday', yesterday: 'pYesterday', thisWeek: 'pThisWeek', lastWeek: 'pLastWeek', thisMonth: 'pThisMonth', lastMonth: 'pLastMonth' }[p.key]);
}

const orderItems = (d: Draft) => (d.p.items && d.item === (d.p.item?.spoken ?? d.p.itemText) ? d.p.items : [{ item: d.item ?? '', qty: d.p.qty, unit: d.p.unit }]);
const itemWithQty = (d: Draft) => (d.item && d.p.qty && d.p.qty > 1 ? `${d.p.qty} × ${d.item}` : d.item);

function askAmountOptions(state: EngineState, d: Draft, options: number[]): Result {
  const lang = d.lang;
  const r = reply(lang, 'ask', 'howMuch', {}, { chips: options.map((o) => ({ label: formatINR(o), value: '₹' + o })) });
  return done({ ...state, phase: { k: 'pick_amount', d, options } },
    { ...r, text: `${options.map((o) => formatINR(o)).join(' / ')}?`, en: `${options.map((o) => formatINR(o)).join(' / ')}?`, speech: `${r.speech} ${options.map((o) => amountSpeech(lang, o)).join(', ')}?` });
}

function confirmReply(state: EngineState, d: Draft, key: string, p: Params, sp: Params = {}, ep: Params = {}, direct?: EngineCtx): Result {
  // typed into the to-do list: saved at once. `direct` is only passed for to-dos, never for money.
  if (d.direct && direct) return onYes(state, d, direct);
  d = d.key ? d : { ...d, key: newId('k') };
  const card = reply(d.lang, 'confirm', key, p, { chips: yesNo(d.lang) }, sp, ep);
  return done({ ...state, phase: { k: 'confirm', d }, card }, { ...card });
}

function isBig(d: Draft, ctx: EngineCtx): boolean {
  if (d.amount === undefined || !d.customer) return false;
  if (!['add_credit', 'record_payment', 'remove_amount', 'open_account'].includes(d.p.type)) return false;
  const largest = largestEntry(ctx.ledger, d.customer.id);
  const limit = ctx.settings?.bigAmount && ctx.settings.bigAmount > 0 ? ctx.settings.bigAmount : 2000;
  if (d.amount >= limit) return true;
  // far above anything this customer ever took: a misheard "5000" for "500". A payment is checked against the limit only.
  return d.p.type !== 'record_payment' && largest > 0 && d.amount > 5 * largest && d.amount >= limit / 2;
}

function onYes(state: EngineState, d: Draft, ctx: EngineCtx): Result {
  const lang = d.lang;
  if (d.p.type === 'settle_balance' && d.amount !== balanceOf(ctx.ledger, d.customer!.id)) {
    return advance(state, d, ctx); // the balance changed since it was read out: ask again
  }
  if ((d.p.type === 'remove_amount' || d.p.half) && d.read !== balanceOf(ctx.ledger, d.customer!.id)) {
    return advance(state, d, ctx); // the read-back promised a new balance that is no longer right
  }
  if (!d.bigChecked && isBig(d, ctx)) {
    const card = reply(lang, 'ask', 'big', { amt: formatINR(d.amount!) }, { chips: yesNo(lang) }, { amt: amountSpeech(lang, d.amount!) });
    return done({ ...state, phase: { k: 'big', d }, card }, { ...card });
  }
  const effects = toEffects(d, ctx);
  const isShare = d.p.type === 'share_statement';
  if (d.p.type === 'send_upi') {
    const c = d.customer!, s = ctx.settings ?? {};
    const link = upiLink(s.upiId!, s.shopName ?? '', d.amount!, `${s.shopName ?? 'Zubaani'} khata`);
    const text = msg(lang, 'upiText', { name: c.callName ?? c.name, amt: formatINR(d.amount!), link });
    return next({ ...state, phase: { k: 'idle' } }, reply(lang, 'ok', 'sharing', {}, { shareText: text, shareTo: c.id }), [], ctx);
  }
  const r = isShare ? reply(lang, 'ok', 'sharing', {}, { share: d.customer!.id })
    : reply(lang, 'ok', 'done', {}, { savedIds: effects.map(effectId).filter((x): x is string => !!x) });
  // a new customer: ask for a nickname, the place and the phone now, so they are not forgotten
  const made = effects.flatMap((e) => (e.type === 'customer' ? [e.customer] : []))[0] ?? (d.madeCustomer && d.customer?.id === d.madeCustomer ? d.customer : undefined);
  if (made && !state.queue.length && !d.direct && !ctx.locked) { // a helper on a locked phone does not teach names
    const at = nextDetail(made);
    if (at) return withDetail({ ...state, phase: { k: 'idle' } }, d, made, at, r, effects);
  }
  return next({ ...state, phase: { k: 'idle' } }, r, effects, ctx);
}

/** After a save (or a direct answer), move on to the next queued task, if any. */
function next(state: EngineState, r: Reply, effects: Effect[], ctx: EngineCtx): Result {
  if (!state.queue.length) return done(state, r, effects);
  const [head, ...rest] = state.queue;
  const after = effects.length ? { ...ctx, customers: [...ctx.customers, ...effects.flatMap((e) => (e.type === 'customer' ? [e.customer] : []))], ledger: [...ctx.ledger, ...effects.flatMap((e) => (e.type === 'ledger' ? [e.entry] : []))] } : ctx;
  const nr = advance({ ...state, queue: rest }, head, after);
  nr.reply.text = `${r.text} ${msg(head.lang, 'next')} ${nr.reply.text}`;
  nr.reply.en = `${r.en} ${msg('en', 'next')} ${nr.reply.en}`;
  nr.reply.speech = `${r.speech ?? ''} ${spoken(head.lang, 'next')} ${nr.reply.speech ?? ''}`;
  nr.reply.savedIds = [...(r.savedIds ?? []), ...(nr.reply.savedIds ?? [])];
  nr.reply.share ??= r.share;
  nr.reply.navigate ??= r.navigate;
  return { ...nr, effects: [...effects, ...nr.effects] };
}

/** The first detail of a new customer that is still missing. */
function nextDetail(c: Customer, after?: DetailStep): Exclude<DetailStep, 'nick_taken'> | undefined {
  const order = ['place', 'nick', 'phone'] as const; // name (already said), address, nickname, phone
  const from = after ? order.indexOf(after === 'nick_taken' ? 'nick' : after) + 1 : 0;
  return order.slice(from).find((x) => (x === 'place' ? !hasAddress(c) : x === 'phone' ? !c.phone : !c.aliases.length));
}
const DETAIL_KEY: Record<Exclude<DetailStep, 'nick_taken'>, string> = { nick: 'moreNick', place: 'morePlace', phone: 'morePhone' };
const detailChips = (lang: Lang): Chip[] => [{ label: bi(lang, 'stepSkip'), value: '+skip' }, { label: bi(lang, 'stepDone'), value: '+done', kind: 'no' }];

/** Ask for one detail. `before` (the "Done." of the save) is said first. */
function withDetail(state: EngineState, d: Draft, c: Customer, at: Exclude<DetailStep, 'nick_taken'>, before?: Reply, effects: Effect[] = []): Result {
  const q = reply(d.lang, 'ask', DETAIL_KEY[at], { who: c.name }, { chips: detailChips(d.lang) });
  if (before) {
    q.text = `${before.text} ${q.text}`;
    q.en = `${before.en} ${q.en}`;
    q.speech = `${before.speech ?? ''} ${q.speech ?? ''}`;
    q.savedIds = before.savedIds;
  }
  return done({ ...state, phase: { k: 'details', d: { ...d, customer: c }, cid: c.id, at } }, q, effects);
}

const STOP_ITEM = ns('ka ki ke ko rupaye rupay rs rupees aur and ka bhi');
const FINISH = ns('bas done baad later enough khatam hogaya');
const SKIP = ns('skip aage next pata maloom malum');
const STOP_WORDS = ns('naam bulate bolte kehte kahte kahiye bolo boliye likho uska unka iska inka hai hain ko ka ki ke se ji');

function details(state: EngineState, ph: Extract<Phase, { k: 'details' }>, input: Extract<Input, { kind: 'text' }>, ctx: EngineCtx, h: { toks: Token[]; a: Answer; amount?: { value: number } }): Result {
  const { d } = ph;
  const lang = d.lang;
  const text = input.text.trim();
  const c = ctx.customers.find((x) => x.id === ph.cid);
  const end = (key = 'moreSaved') => done({ ...state, phase: { k: 'idle' } }, reply(lang, 'ok', key, { who: c?.name ?? '' }));
  if (!c || ctx.locked) return end('done');
  const said = (key: string) => ORDER.some((l) => msg(l, key).toLowerCase() === text.toLowerCase());
  const w = h.toks.map((t) => t.n);
  const onward = (eff: Effect[] = [], updated: Customer = c): Result => {
    const at = nextDetail(updated, ph.at);
    if (!at) return { ...end(), effects: eff };
    return withDetail(state, d, updated, at, undefined, eff);
  };
  if (text === '+done' || said('stepDone') || (w.length <= 3 && w.some((t) => FINISH.has(t))) || h.a === 'cancel') return end();
  if (ph.at === 'nick_taken') {
    if (h.a === 'yes') return onward([{ type: 'alias', customerId: c.id, alias: ph.nick! }], { ...c, aliases: [...c.aliases, ph.nick!] });
    if (h.a === 'no' || text === '+skip') return onward();
    return done(state, askYesNo(lang));
  }
  if (text === '+skip' || said('stepSkip') || h.a === 'no' || (w.length <= 3 && w.some((t) => SKIP.has(t)))) return onward();

  // the phone number is just digits, which would also read as an amount
  if (ph.at === 'phone') {
    const digits = text.replace(/[\s\-()]/g, '').replace(/^\+?91(?=\d{10}$)/, '').replace(/^0(?=\d{10}$)/, '');
    if (/^[6-9]\d{9}$/.test(digits)) return onward([{ type: 'customer_info', customerId: c.id, change: { phone: digits } }], { ...c, phone: digits });
  }
  // something else entirely ("Ramesh 100 udhaar"): the details wait, the new sentence is handled
  const p = interpret(text, ctx, lang).actions[0];
  if (p && (!MONEY.includes(p.type) || ['resolved', 'guess', 'ambiguous'].includes(p.customer.status))) return fresh({ ...state, phase: { k: 'idle' }, queue: [] }, input, ctx);

  if (ph.at === 'phone') return done(state, reply(lang, 'ask', 'badPhone', {}, { chips: detailChips(lang) }));
  if (ph.at === 'place') {
    const acc = parseAccount(text.split(',').map((x) => shopTokens(x, ctx, lang)), (n) => PARTICLES.has(n)).account;
    // "607", "B-12", or the number in words: "chhe sau saat"
    const inWords = findNumbers(h.toks, new Set()).filter((x) => x.value > 0);
    const wordsOnly = !/\d/.test(text) && inWords.length === 1 && inWords[0].start === 0 && inWords[0].end === h.toks.length ? String(inWords[0].value) : undefined;
    const number = /^\s*[a-z]?-?\d{1,5}\s*$/i.test(text) ? tidyFlat(text) : wordsOnly;
    const where = { flat: number ?? acc.flat, building: acc.building, place: acc.place, landmark: acc.landmark };
    if (!hasAddress(where)) where.building = acc.name ?? (text || undefined);
    const change = Object.fromEntries(Object.entries(where).filter(([, v]) => v)) as Partial<Customer>;
    return onward([{ type: 'customer_info', customerId: c.id, change }], { ...c, ...change });
  }
  // the nickname: the words that are not "his name is" and the like
  const nick = titleCase(h.toks.filter((t) => t.src && !STOP_WORDS.has(t.n)).map((t) => (hasIndic(t.src) ? t.src : t.raw)).join(' ').trim());
  if (!nick || nick.length > 30) return withDetail(state, d, c, 'nick');
  const key = normalizeName(nick);
  if (c.aliases.some((x) => normalizeName(x) === key) || normalizeName(c.name) === key) return onward();
  const other = ctx.customers.find((x) => x.id !== c.id && (normalizeName(x.name) === key || x.aliases.some((y) => normalizeName(y) === key)));
  if (other) {
    // never taken away from the other customer; both keep it only if the shopkeeper says so
    return done({ ...state, phase: { ...ph, at: 'nick_taken', nick } }, reply(lang, 'ask', 'nickTaken', { nick, other: other.name, who: c.name }, { chips: yesNo(lang) }));
  }
  return onward([{ type: 'alias', customerId: c.id, alias: nick }], { ...c, aliases: [...c.aliases, nick] });
}

const effectId = (e: Effect): string | undefined =>
  e.type === 'ledger' ? e.entry.id : e.type === 'task' ? e.task.id : e.type === 'order' ? e.order.id : e.type === 'pause' ? e.pause.id : e.type === 'subscription' ? e.next.change?.id : e.type === 'purchase' ? e.purchase.id : undefined;

function toEffects(d: Draft, ctx: EngineCtx): Effect[] {
  const p = d.p;
  const now = Date.now();
  const base = { ts: now, source: d.source, heard: p.heard, ...(d.key ? { key: d.key } : {}), ...(d.confirmedBy ? { confirmed: { by: d.confirmedBy, at: now } } : {}) };
  const c = d.customer;
  switch (p.type) {
    case 'open_account':
      return [
        { type: 'customer', customer: c! },
        ...(d.amount === undefined ? [] : [{ type: 'ledger', entry: { id: newId('e'), customerId: c!.id, kind: p.paid ? 'payment' : 'credit', delta: p.paid ? -d.amount : d.amount, ...base } } as Effect]),
      ];
    case 'add_credit':
      return [{ type: 'ledger', entry: { id: newId('e'), customerId: c!.id, kind: 'credit', delta: d.amount!, item: d.lines?.length ? d.lines.map((l) => l.name).join(', ') : itemWithQty(d), ...(d.lines?.length ? { items: d.lines } : {}), ...base } }];
    case 'record_payment':
      return [
        { type: 'ledger', entry: { id: newId('e'), customerId: c!.id, kind: 'payment', delta: -d.amount!, item: itemWithQty(d), todoId: d.todoId, mode: p.mode, ...base } },
        ...(d.todoId ? [{ type: 'todo', list: 'task', id: d.todoId, change: { status: 'done' } } as Effect] : []),
      ];
    case 'remove_amount':
      return [{ type: 'ledger', entry: { id: newId('e'), customerId: c!.id, kind: 'payment', removed: true, delta: -d.amount!, item: itemWithQty(d), ...base } }];
    case 'settle_balance':
      return [{ type: 'ledger', entry: { id: newId('e'), customerId: c!.id, kind: 'settlement', delta: -d.amount!, mode: p.mode, ...base } }];
    case 'add_delivery':
      return [{ type: 'task', task: { id: newId('t'), kind: 'delivery', text: itemWithQty(d) ?? '', item: itemWithQty(d), customerId: c!.id, dueAt: p.when?.at ?? endOfToday(), hasTime: !!p.when?.hasTime, ...recurOf(p), createdAt: now, status: 'open', source: d.source, heard: p.heard } }];
    case 'add_reminder':
      return [{ type: 'task', task: { id: newId('t'), kind: 'reminder', text: p.text || p.heard, supplierId: p.supplier?.id, customerId: c?.id, dueAt: p.when?.at, hasTime: !!p.when?.hasTime, ...recurOf(p), urgent: p.urgent, tags: p.tags, collect: c ? p.collect : undefined, createdAt: now, status: 'open', source: d.source, heard: p.heard } }];
    case 'add_to_order_list':
      return orderItems(d).map((o): Effect => ({ type: 'order', order: { id: newId('o'), ...o, createdAt: now, status: 'open', source: d.source } }));
    case 'all_done':
      return (p.targets ?? []).map((t): Effect => ({ type: 'todo', list: 'task', id: t.id, change: { status: 'done' } }));
    case 'clear_done':
      return [{ type: 'clear_done' }];
    case 'reopen_task':
      return (p.targets ?? []).slice(0, 1).map((t): Effect => ({ type: 'todo', list: 'task', id: t.id, change: { status: 'open' } }));
    case 'edit_task':
      return (p.targets ?? []).slice(0, 1).map((t): Effect => ({ type: 'todo', list: 'task', id: t.id, change: p.edit ?? {} }));
    case 'complete_task':
    case 'cancel_task':
      return (p.targets ?? []).slice(0, 1).map((t): Effect => ({ type: 'todo', list: t.list, id: t.id, change: { status: p.type === 'complete_task' ? 'done' : 'cancelled' } }));
    case 'move_task':
      return (p.targets ?? []).slice(0, 1).map((t): Effect => ({ type: 'todo', list: t.list, id: t.id, change: { dueAt: p.when!.at, hasTime: p.when!.hasTime } }));
    case 'add_purchase':
      return [{ type: 'purchase', purchase: { id: newId('pu'), at: now, item: d.item!, qty: p.qty, unit: p.qty ? p.unit : undefined, cost: d.amount, supplierId: p.supplier?.id, source: d.source, heard: p.heard } }];
    case 'add_alias':
      return [{ type: 'alias', customerId: c!.id, alias: p.text! }];
    case 'add_sub':
      return [{ type: 'subscription', next: newSub(d, ctx) }];
    case 'sub_done':
      return subsDone(d, ctx).map((s): Effect => ({ type: 'subscription', next: changedSub(s, withDelivered(s, ctx.now?.getTime() ?? now)) }));
    case 'sub_skip': {
      const sub = ctx.subscriptions.find((s) => s.id === d.subId);
      return sub ? [{ type: 'subscription', next: changedSub(sub, withStatus(sub, ctx.now?.getTime() ?? now, 'skipped')) }] : [];
    }
    case 'sub_bill': {
      const sub = ctx.subscriptions.find((s) => s.id === d.subId);
      if (!sub || !d.month || d.amount === undefined) return [];
      const id = newId('e');
      return [
        { type: 'ledger', entry: { id, customerId: c!.id, kind: 'credit', delta: d.amount, item: d.item, ...base } },
        { type: 'subscription', next: { ...sub, billed: { ...sub.billed, [d.month]: id }, change: undefined } },
      ];
    }
    case 'stop_sub':
    case 'resume_sub': {
      const sub = ctx.subscriptions.find((s) => s.id === d.subId);
      if (!sub) return [];
      const today = new Date(ctx.now ?? now).setHours(0, 0, 0, 0);
      return [{ type: 'subscription', next: changedSub(sub, p.type === 'stop_sub' ? { ...sub, stopped: true } : { ...sub, pauses: sub.pauses.filter((z) => z.to < today) }) }];
    }
    case 'pause_subscription': {
      const sub = ctx.subscriptions.find((s) => s.id === d.subId)!;
      const day = new Date(p.when?.at ?? 0);
      const from = p.range?.from ?? day.setHours(0, 0, 0, 0), to = p.range?.to ?? day.setHours(23, 59, 0, 0);
      return [{ type: 'pause', subscriptionId: sub.id, pause: { id: newId('pz'), from, to, source: d.source, createdAt: now } }];
    }
    case 'undo_last':
      return d.undo ? [{ type: 'reverse', target: d.undo, source: d.source }] : [];
    default:
      return [];
  }
}

const endOfToday = () => { const x = new Date(); x.setHours(x.getHours() < 21 ? 21 : 23, x.getHours() < 21 ? 0 : 59, 0, 0); return x.getTime(); };

export function lastUndoable(ctx: EngineCtx, lang: Lang = 'hi'): UndoTarget | null {
  const cands: { ts: number; t: UndoTarget }[] = [];
  const gone = reversedIds(ctx.ledger);
  const e = [...ctx.ledger].reverse().find((x) => x.kind !== 'opening' && x.kind !== 'reversal' && !gone.has(x.id));
  if (e) {
    const c = ctx.customers.find((x) => x.id === e.customerId);
    cands.push({ ts: e.ts, t: { kind: 'ledger', id: e.id, desc: `${c?.name ?? ''} ${formatINR(Math.abs(e.delta))} ${msg(lang, e.removed ? 'kRemoved' : e.delta > 0 ? 'kCredit' : 'kPayment').toLowerCase()}` } });
  }
  const t = [...ctx.tasks].reverse().find((x) => x.status === 'open');
  if (t) cands.push({ ts: t.createdAt, t: { kind: 'task', id: t.id, desc: t.text } });
  const pu = [...(ctx.purchases ?? [])].reverse().find((x) => !x.cancelled);
  if (pu) cands.push({ ts: pu.at, t: { kind: 'purchase', id: pu.id, desc: `${msg(lang, 'purchases')}: ${pu.item}` } });
  const o = [...ctx.orders].reverse().find((x) => x.status === 'open');
  if (o) cands.push({ ts: o.createdAt, t: { kind: 'order', id: o.id, desc: `${msg(lang, 'orders')}: ${o.item}` } });
  for (const s of ctx.subscriptions) {
    if (s.change) cands.push({ ts: s.change.at, t: { kind: 'subscription', id: s.change.id, desc: `${ctx.customers.find((x) => x.id === s.customerId)?.name ?? ''} — ${s.item}` } });
  }
  for (const s of ctx.subscriptions) for (const z of s.pauses) {
    if (z.createdAt) cands.push({ ts: z.createdAt, t: { kind: 'pause', id: z.id, desc: `${ctx.customers.find((x) => x.id === s.customerId)?.name ?? ''} — ${s.item}` } });
  }
  cands.sort((a, b) => b.ts - a.ts);
  return cands[0]?.t ?? null;
}

// re-export for UI convenience
export { matchByName };
