// Orders and bookings by voice, for every trade: "Riya ka blouse 450 advance 200 Friday tak",
// "Priya kal 4 baje facial", "Riya ka blouse ready", "Sharma ji ke kapde de diye",
// "Priya aa gayi", "Meena nahi aayi", "aaj kya hai". Like money, nothing is saved before a
// yes on a card that shows exactly what will be saved. Anything that is not about orders
// or bookings returns null and goes to the khata and to-do engine unchanged.
import { canonTokens } from './lang/front';
import { figures, kindOf, nameIn, plainly, shape } from './intent';
import { meaningOf, withoutCounts } from './meaning';
import { Booking, Customer, Income, Job, LedgerEntry, Profile, ShopData, Source } from './types';
import { askDirection, Chip, EngineCtx, EngineState, Effect, Input, Reply, Result, classify, step } from './engine';
import { findCustomerByName, possessiveMention, shopTokens } from './interpret';
import { parseWhen } from './when';
import { findNumbers, formatINR, NumberSpan } from './numbers';
import { norm, titleCase, Token } from './text';
import { newId } from './ledger';
import { Lang } from './lang/langs';
import { bookingCfg, findService, isOn, jobCfg, planCfg, Service, Trade, tradeOf } from './trades';
import { lookupProduct, matchCustomer } from './match';
import { collectionList } from './collect';
import { deliveryGroups, pausedOn, ruleFallsOn, ruleOf } from './deliveries';
import { extraStep } from './extra';
import { dashStep, withPrefix } from './dash';
import { boardOf, dateText as tiffinDate, livePlans } from './tiffin';
import { intakeStep } from './intake';
import { mendWords, otherPerson } from './tiffinMend';
import { mendTiffin, tiffinBrief, tiffinStep } from './tiffinTalk';

export interface WorkCtx extends EngineCtx {
  jobs?: Job[];
  bookings?: Booking[];
  income?: Income[];
  profile?: Profile;
}

type Draft =
  | { k: 'job'; job: Job; who: Who }
  | { k: 'booking'; b: Booking; who: Who; clash?: Booking }
  | { k: 'stage'; jobId: string; to: number }
  | { k: 'settle'; what: 'job' | 'booking'; id: string; due: number; customerId?: string; title: string; status?: Booking['status'] }
  | { k: 'booking_status'; id: string; to: 'no_show' | 'cancelled' }
  | { k: 'effects'; effects: Effect[]; ok: Reply; savedIds: string[]; heard?: string }; // ready-made changes, saved on a yes

/** Who an order or booking is for: a customer, or a new name that becomes one on save. */
type Who = { customer: Customer } | { name: string };

export interface WorkPending {
  at: 'confirm' | 'pick_customer' | 'pick_job' | 'ask_name' | 'khata';
  d: Draft;
  options?: string[];      // customer ids, or job ids
  card: Reply;
}

const W = (s: string) => new Set(s.split(/\s+/).filter(Boolean).map(norm));
const READY = W('ready taiyar tayyar tayar complete completed finish finished');
const MADE = W('ban bana bani bane'); // "ban gaya"
const GONE = W('gaya gayi gaye gya gyi gai');
const GIVE = W('diya di diye diyi dedia dediya dediye delivered deliver handed pahuncha pahunchaya pahuncha diya');
const TOOK = W('le liya liye utha uthaya collect collected pickup picked');
const BOOK_CALL = W('bulaya bulayi bulana bulao aayegi aayega aayenge');
const GENERIC_VISIT = W('jaana jana aana aayega aayegi aayenge');
const CAME = W('aa aagaya aagayi aaya aayi aaye ayi aaye arrived came');
const DONE = W('ho hogaya hogayi done finished khatam');
const NOT = W('nahi nahin nai not didnt didn no');
const NOSHOW = W('noshow');
const CANCEL = W('cancel cancelled radd');
const ADVANCE = W('advance adv token bayana pehle');
const TIME_WORDS = W('baje baja bajay am pm subah shaam sham dopahar raat morning evening night');
const MONEY_WORDS = W('rs rupay rupaye rupees rupee ka ki ke');
const UNIT_AFTER = W('kapde kapda kapdon piece pieces pc pcs kg kilo thali plate plates saree sari shirt shirts pant pants suit kurta blouse cake cakes cupcakes');
const CREDIT_WORDS = W('udhaar udhar baaki baki likho likh likhdo khata khaate');
const TODO_WORDS = W('yaad remind reminder dilana call phone karna karni karne jaana jana lana lena');
const BRIEF = [/\b(aaj|today)\b.*\b(kya|kaun|kaunsa|plan|schedule|kaam|hai|brief)\b/i, /\bwhat'?s (on )?today\b/i, /\b(my|mera|meri) (day|din)\b/i, /^(today|aaj)\??$/i, /\bbrief\b/i];
const STOP = W('ke ka ki ko ne se mein me par pe aur bhi to hai hain tha thi the ho hua liye liya lie wala wale wali ji please kal aaj parso tak tomorrow today by at on for the a an of is and order naya nayi new dena deni dene dedena chahiye chahie karna karni karne banani banane');

export const say = (lang: Lang, tone: Reply['tone'], en: string, hi: string, extra: Partial<Reply> = {}): Reply =>
  ({ lang, tone, en, text: lang === 'hi' ? hi : en, speech: lang === 'hi' ? hi : en, ...extra });
export const yesNo = (lang: Lang): Chip[] => [
  { label: lang === 'hi' ? '✓ Yes (Haan)' : '✓ Yes', value: 'haan', kind: 'yes' },
  { label: lang === 'hi' ? '✗ No (Nahi)' : '✗ No', value: 'nahi', kind: 'no' },
];
export const done = (state: EngineState, r: Reply, effects: Effect[] = []): Result => ({ state: { ...state, work: undefined, phase: { k: 'idle' }, queue: [] }, reply: r, effects });
export const ask = (state: EngineState, w: WorkPending): Result => ({ state: { ...state, work: w, phase: { k: 'idle' }, queue: [] }, reply: w.card, effects: [] });

const time = (at: number) => new Date(at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
const dayWord = (at: number, now: number) => {
  const d = (x: number) => Math.floor((x - new Date(x).getTimezoneOffset() * 60000) / 86400000);
  const n = d(at) - d(now);
  if (n === 0) return ['today', 'aaj'];
  if (n === 1) return ['tomorrow', 'kal'];
  const wd = new Date(at).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  return [wd, wd];
};
export const whenText = (at: number, hasTime: boolean, now: number, lang: Lang) => {
  const [en, hi] = dayWord(at, now);
  return lang === 'hi' ? `${hi}${hasTime ? ` ${time(at)}` : ''}` : `${en}${hasTime ? `, ${time(at)}` : ''}`;
};
const whoName = (w: Who) => ('customer' in w ? w.customer.callName ?? w.customer.name : w.name);
const nameOf = (ctx: WorkCtx, id?: string) => ctx.customers.find((c) => c.id === id)?.name ?? '';
const servicesOf = (p: Profile | undefined, t: Trade): Service[] => p?.services?.length ? p.services : t.services;
export const openJobs = (ctx: Pick<ShopData, 'jobs'>) => (ctx.jobs ?? []).filter((j) => j.status === 'open');
export const dueOf = (j: Pick<Job, 'price' | 'advance'>) => Math.max(0, (j.price ?? 0) - (j.advance ?? 0));
export const readyStage = (j: Pick<Job, 'stages'>) => Math.max(0, j.stages.length - 2);
const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();

/** Bookings that overlap [at, at+minutes) and are still on. */
export function clashes(list: Booking[], at: number, minutes: number, except?: string): Booking[] {
  const end = at + minutes * 60000;
  return list.filter((b) => b.id !== except && b.status === 'booked' && b.at < end && at < b.at + b.minutes * 60000);
}

// ---------------------------------------------------------------- reading a sentence

interface Read { toks: Token[]; n: Set<string>; nums: NumberSpan[]; text: string }
function read(text: string, ctx: WorkCtx): Read {
  const toks = shopTokens(text, ctx, 'hi');
  return { toks, n: new Set(toks.map((t) => t.n)), nums: findNumbers(toks), text };
}
const any = (r: Read, s: Set<string>) => [...s].some((w) => r.n.has(w));

/** The customer named in the sentence: known, several possible, or a new name. */
function whoIn(r: Read, ctx: WorkCtx, skip: Set<number>, avoid?: Set<string>): { known?: Customer; options?: Customer[]; name?: string; idx: number[] } | null {
  const hit = findCustomerByName(r.toks, skip, ctx.customers);
  if (hit && hit.match.status === 'resolved') return { known: hit.match.item, idx: hit.idx };
  if (hit && hit.match.status === 'ambiguous') return { options: hit.match.options, idx: hit.idx };
  if (hit && hit.match.status === 'guess') return { options: [hit.match.item], idx: hit.idx };
  const pos = possessiveMention(r.toks, skip);
  if (pos) return { name: pos.text, idx: pos.idx };
  // "Priya kal 4 baje facial" (or "priya kal 4 baje", as speech often comes): the words before the time are the name
  const firstUsed = skip.size ? Math.min(...skip) : -1;
  const idx: number[] = [];
  for (let i = 0; i < Math.min(2, firstUsed > 0 ? firstUsed : 1); i++) {
    const t = r.toks[i];
    if (!t || skip.has(i) || STOP.has(t.n) || TIME_WORDS.has(t.n) || /^\d/.test(t.raw) || avoid?.has(t.n)) break;
    idx.push(i);
  }
  if (idx.length && (firstUsed > 0 || /^\p{Lu}/u.test(r.toks[0].src || r.toks[0].raw))) return { name: titleCase(idx.map((i) => r.toks[i].raw).join(' ')), idx };
  return null;
}

/** Customers who have something open that this sentence could be about. */
function namedWithOpen<T extends { customerId?: string }>(r: Read, ctx: WorkCtx, items: T[]): { customer?: Customer; items: T[]; options?: Customer[] } {
  const hit = findCustomerByName(r.toks, new Set(), ctx.customers);
  if (!hit) return { items: [] };
  const pool = hit.match.status === 'resolved' ? [hit.match.item] : hit.match.status === 'ambiguous' ? hit.match.options : hit.match.status === 'guess' ? [hit.match.item] : [];
  const withOpen = pool.filter((c) => items.some((x) => x.customerId === c.id));
  if (withOpen.length === 1) return { customer: withOpen[0], items: items.filter((x) => x.customerId === withOpen[0].id) };
  if (withOpen.length > 1) return { items: [], options: withOpen };
  return { items: [] };
}

/** "Riya ka blouse" among Riya's open orders: the one whose title shares a word. */
function narrow(jobs: Job[], r: Read): Job[] {
  if (jobs.length < 2) return jobs;
  const hit = jobs.filter((j) => j.title.split(/\s+/).some((w) => r.n.has(norm(w))));
  return hit.length ? hit : jobs;
}

// ---------------------------------------------------------------- the dialogue

export function workStep(state: EngineState, input: { kind: 'text'; text: string; source: Source; via?: 'mic' | 'typed' | 'tap' }, ctx: WorkCtx): Result | null {
  const lang = state.lang;
  const text = input.text.trim();
  const w = state.work;
  if (w) {
    const r = read(text, ctx);
    const a = classify(r.toks);
    if (a === 'cancel') return done(state, say(lang, 'info', 'Nothing saved.', 'Kuch save nahi hua.'));
    if (w.at === 'pick_customer' || w.at === 'pick_job') {
      const id = text.startsWith('@') ? text.slice(1) : undefined;
      if (w.at === 'pick_customer') {
        const c = id ? ctx.customers.find((x) => x.id === id) : matchIn(text, ctx, w.options ?? []);
        if (text === '+new' && (w.d.k === 'job' || w.d.k === 'booking')) return confirm(state, { ...w.d, who: { name: whoName(w.d.who) } } as Draft, ctx, input.source);
        if (c && (w.d.k === 'job' || w.d.k === 'booking')) return confirm(state, { ...w.d, who: { customer: c } } as Draft, ctx, input.source);
        if (c && w.d.k === 'stage') return null;
      } else if (id && w.d.k === 'stage') {
        const j = openJobs(ctx).find((x) => x.id === id);
        if (j) return confirm(state, { ...w.d, jobId: j.id }, ctx, input.source);
      }
      if (a === 'no') return done(state, say(lang, 'info', 'Nothing saved.', 'Kuch save nahi hua.'));
      return ask(state, w); // the same question again
    }
    if (w.at === 'ask_name') {
      if (a === 'no') return done(state, say(lang, 'info', 'Nothing saved.', 'Kuch save nahi hua.'));
      const c = matchIn(text, ctx, ctx.customers.map((x) => x.id));
      if (w.d.k !== 'job' && w.d.k !== 'booking') return done(state, say(lang, 'info', 'Nothing saved.', 'Kuch save nahi hua.'));
      return confirm(state, { ...w.d, who: c ? { customer: c } : { name: titleCase(text.replace(/[^\p{L}\p{M}\s.]/gu, '').trim()).slice(0, 40) || 'Customer' } } as Draft, ctx, input.source);
    }
    if (w.d.k === 'settle' && w.at === 'confirm') {
      const how = settleWord(r, a);
      if (how) return settle(state, w.d, how, ctx, input.source);
      return ask(state, w);
    }
    if (w.at === 'khata' && w.d.k === 'settle') {
      if (a === 'yes') return settle(state, w.d, 'khata', ctx, input.source);
      if (a === 'no') return settle(state, w.d, 'later', ctx, input.source);
      return ask(state, w);
    }
    if (a === 'yes' && String((w.d as { k: string }).k).startsWith('plan_')) return savePlan(state, w.d as unknown as PlanDraft, ctx, input.source, ctx.now?.getTime() ?? Date.now());
    if (a === 'yes') return save(state, w.d, ctx, input.source);
    if (a === 'no') return done(state, say(lang, 'info', 'Nothing saved. Say it again the right way.', 'Kuch save nahi hua. Sahi tarah se dobara boliye.'));
    // something new: drop this card and read the new sentence
    const fresh = workStep({ ...state, work: undefined }, input, ctx);
    if (fresh) return fresh;
    return null;
  }
  return understand(state, text, ctx, input.source);
}

function matchIn(text: string, ctx: WorkCtx, ids: string[]): Customer | undefined {
  const pool = ctx.customers.filter((c) => ids.includes(c.id));
  const m = matchCustomer(text, pool);
  return m.status === 'resolved' ? m.item : undefined;
}

function settleWord(r: Read, a: ReturnType<typeof classify>): 'paid' | 'upi' | 'khata' | 'later' | 'none' | null {
  if (any(r, W('upi gpay phonepe paytm online qr'))) return 'upi';
  if (any(r, CREDIT_WORDS)) return 'khata';
  if (any(r, W('later baad baadme'))) return 'later';
  if (any(r, W('free muft nocharge'))) return 'none';
  if (a === 'yes' || any(r, W('paid cash mil mile mila diye diya de'))) return 'paid';
  if (a === 'no') return 'khata';
  return null;
}

function understand(state: EngineState, text: string, ctx: WorkCtx, source: Source): Result | null {
  const lang = state.lang;
  const trade = tradeOf(ctx.profile?.trade);
  // the parts the owner switched on decide what is understood here; the rest goes to the khata engine
  const B = isOn(ctx.profile, 'bookings') ? bookingCfg(trade) : undefined;
  const J = isOn(ctx.profile, 'jobs') ? jobCfg(trade) : undefined;
  const now = ctx.now?.getTime() ?? Date.now();
  // "aaj Priya ka plan nahi" is a day off, not "what is today's plan"
  if (BRIEF.some((re) => re.test(text)) && !/\b(?:nahi|nahin|band|chhutti|skip|mat)\b/i.test(text)) return done(state, brief(ctx, lang, now));
  const r = read(text, ctx);
  if (!r.toks.length) return null;
  const q = question(state, text, r, ctx, now);
  if (q) return q;
  const plan = planStep(state, r, ctx, source, now);
  if (plan) return plan;
  const amounts = r.nums.filter((x) => !TIME_WORDS.has(r.toks[x.end]?.n ?? ''));

  // ---- something that is open changes: ready, handed over, came, did not come, cancelled
  const jobs = openJobs(ctx);
  const booked = (ctx.bookings ?? []).filter((b) => b.status === 'booked');
  const not = any(r, NOT);
  const isReady = any(r, READY) || (any(r, MADE) && any(r, GONE));
  const isGiven = !not && (any(r, GIVE) || (any(r, TOOK) && (any(r, GONE) || r.n.has('le') || r.n.has('picked') || r.n.has(norm('collected')))) || (r.n.has('le') && any(r, GONE)));
  const isCame = any(r, CAME);
  const isDone = any(r, DONE) && !isGiven;
  const noShow = (not && (isCame || r.n.has('come') || r.n.has(norm('aana')) || r.n.has('ayi'))) || any(r, NOSHOW) || /no[\s-]?show/i.test(text);
  const cancels = any(r, CANCEL);

  if (!amounts.length && (noShow || cancels) && booked.length) {
    const m = namedWithOpen(r, ctx, booked.filter((b) => b.at > now - 86400000 * 2));
    if (m.customer) {
      const b = m.items.sort((x, y) => Math.abs(x.at - now) - Math.abs(y.at - now))[0];
      return confirm(state, { k: 'booking_status', id: b.id, to: noShow ? 'no_show' : 'cancelled' }, ctx, source);
    }
  }
  if (!amounts.length && (isCame || isDone) && !not && booked.length) {
    const today = booked.filter((b) => sameDay(b.at, now) || (b.at < now && b.at > now - 86400000));
    const m = namedWithOpen(r, ctx, today);
    const saysVisit = !!B && B.words.some((w) => r.n.has(norm(w)));
    if (m.customer && (saysVisit || !(isDone && jobs.some((j) => j.customerId === m.customer!.id && j.stage < readyStage(j)) && !isCame))) {
      const b = m.items.sort((x, y) => Math.abs(x.at - now) - Math.abs(y.at - now))[0];
      const price = b.price ?? 0;
      return confirm(state, { k: 'settle', what: 'booking', id: b.id, due: price, customerId: b.customerId, title: b.service, status: 'done' }, ctx, source);
    }
  }
  if (!amounts.length && (isReady || isGiven || isDone) && jobs.length && !any(r, CREDIT_WORDS)) {
    const m = namedWithOpen(r, ctx, jobs);
    if (m.options) return pickCustomerFor(state, { k: 'stage', jobId: '', to: -1 }, m.options, lang);
    if (m.customer) {
      const mine = narrow(m.items, r);
      const job = mine[0];
      if (mine.length > 1) return pickJob(state, mine, isGiven ? 'given' : 'ready', ctx, lang);
      if (isGiven) {
        const due = dueOf(job);
        return confirm(state, { k: 'settle', what: 'job', id: job.id, due, customerId: job.customerId, title: job.title }, ctx, source);
      }
      if (job.stage >= readyStage(job)) {
        return done(state, say(lang, 'info', `${nameOf(ctx, job.customerId)}'s ${job.title} is already ready.`, `${nameOf(ctx, job.customerId)} ka ${job.title} pehle se ready hai.`, { chips: [{ label: lang === 'hi' ? 'Tell them on WhatsApp (Bata dein)' : 'Tell them on WhatsApp', value: `#wa:${job.id}`, kind: 'neutral' }] }));
      }
      return save(state, { k: 'stage', jobId: job.id, to: readyStage(job) }, ctx, source); // no money moves: saved at once, with Undo
    }
  }
  if (!amounts.length && (isReady || isGiven) && J && !any(r, CREDIT_WORDS) && !isCame) {
    const hit = findCustomerByName(r.toks, new Set(), ctx.customers);
    const c = hit?.match.status === 'resolved' ? hit.match.item : undefined;
    if (c && !jobs.some((j) => j.customerId === c.id)) {
      const first = c.callName ?? c.name.split(' ')[0];
      return done(state, say(lang, 'info', `${c.name} has no open ${J.one.toLowerCase()} right now.`, `${c.name} ka abhi koi ${J.one.toLowerCase()} khula nahi hai.`, {
        chips: [{ label: lang === 'hi' ? `New ${J.one.toLowerCase()} for ${first} (Naya)` : `New ${J.one.toLowerCase()} for ${first}`, value: `${c.name} ka naya ${J.words.includes('order') ? 'order' : J.words[0]}`, kind: 'neutral' }],
      }));
    }
  }
  // "Riya ka blouse stitching mein": a stage named by its own word
  if (!amounts.length && jobs.length) {
    const m = namedWithOpen(r, ctx, jobs);
    if (m.customer) {
      for (const job of narrow(m.items, r)) {
        const to = job.stages.findIndex((s, i) => i > job.stage && s.split(/\s+/).every((w) => r.n.has(norm(w))));
        if (to > 0) return to === job.stages.length - 1
          ? confirm(state, { k: 'settle', what: 'job', id: job.id, due: dueOf(job), customerId: job.customerId, title: job.title }, ctx, source)
          : save(state, { k: 'stage', jobId: job.id, to }, ctx, source);
      }
    }
  }

  // ---- a new booking: a time of day, and a booking word or a service from the price list
  const when = timeFix(parseWhen(r.toks, ctx.now ?? new Date(now), true), r.toks);
  const list = servicesOf(ctx.profile, trade);
  const words = r.toks.filter((t, i) => !when?.used.has(i)).map((t) => t.n);
  const service = findService(list, words);
  const bookWords = new Set([...B?.words.map(norm) ?? [], ...BOOK_CALL]);
  const onlyNameAndTime = (() => {
    if (!B || !when?.hasTime) return false;
    const hit = findCustomerByName(r.toks, when.used, ctx.customers);
    if (!hit || hit.match.status !== 'resolved') return false;
    return r.toks.every((t, i) => when.used.has(i) || hit.idx.includes(i) || STOP.has(t.n) || TIME_WORDS.has(t.n) || /^\d/.test(t.raw) || bookWords.has(t.n));
  })();
  const sending = /\b(?:saa?maa?n|parcel|maal|bill|paise|paisa)\s+(?:bhej|pahunch|de aa)/i.test(text); // an errand, not a visit
  if (B && when?.hasTime && !sending && !any(r, CREDIT_WORDS) && (any(r, bookWords) || onlyNameAndTime || (service && (service.minutes || !J)) || /\b(appointment|booking|book)\b/i.test(text))) {
    const skip = new Set(when.used);
    const who = whoIn(r, ctx, skip, new Set([...bookWords, ...list.flatMap((x) => x.name.split(/\s+/).map(norm))]));
    const realWord = [...bookWords].some((w) => r.n.has(w) && !GENERIC_VISIT.has(w));
    const errand = !realWord && !service && !onlyNameAndTime && !who?.known && !who?.options;
    const callTodo = errand || (any(r, TODO_WORDS) && !service && !any(r, bookWords));
    if (!callTodo) {
      const used = new Set([...skip, ...(who?.idx ?? [])]);
      const rest = r.toks.filter((t, i) => !used.has(i) && !STOP.has(t.n) && !TIME_WORDS.has(t.n) && !/^\d/.test(t.raw) && !bookWords.has(t.n));
      const name = service?.name ?? (titleCase(rest.map((t) => t.raw).join(' ')) || B.one);
      const price = amounts.find((x) => !when.used.has(x.start))?.value ?? service?.price;
      const b: Booking = { id: newId('b'), service: name, at: when.at, minutes: service?.minutes ?? B.minutes, price: price || undefined, status: 'booked', createdAt: now, source, heard: text, key: newId('k') };
      return withWho(state, { k: 'booking', b, who: { name: '' } }, who, ctx, source);
    }
  }

  // ---- a new order: a word for this trade's work, and whose it is
  if (J) {
    const jobWords = new Set(J.words.map(norm));
    const isJob = r.toks.some((t) => jobWords.has(t.n)) || (!!service && !service.minutes && trade.id !== 'kirana');
    if (isJob && !any(r, CREDIT_WORDS) && !isReady && !isGiven && !(any(r, TODO_WORDS) && !amounts.length)) {
      const skip = new Set(when?.used ?? []);
      const who = whoIn(r, ctx, skip);
      // "kal 2 tap aur pipe lena hai": an errand; this trade's own words (a repair shop's "phone") do not count
      const errand = [...TODO_WORDS].some((w) => r.n.has(w) && !jobWords.has(w)) && !who?.known && !who?.options;
      if (!errand && (who || amounts.length || when)) {
        // numbers: "advance 200" / "200 advance", "12 kapde" (how many), the rest is the price
        let advance: number | undefined, qty: number | undefined, price: number | undefined;
        const usedNum = new Set<number>();
        // "advance 200" first; "200 advance" only when no number follows the word ("900 advance 300" = price 900, advance 300)
        const adv = r.toks.findIndex((t) => ADVANCE.has(t.n));
        const advNum = adv < 0 ? undefined : amounts.find((x) => x.start === adv + 1) ?? amounts.find((x) => x.end === adv);
        if (advNum) { advance = advNum.value; usedNum.add(advNum.start); }
        for (const x of amounts) {
          const after = r.toks[x.end]?.n;
          if (!usedNum.has(x.start) && after && UNIT_AFTER.has(after) && x.value < 1000 && !qty) { qty = x.value; usedNum.add(x.start); }
        }
        const left = amounts.filter((x) => !usedNum.has(x.start) && !(when?.used.has(x.start)));
        if (left.length) price = left.reduce((m, x) => Math.max(m, x.value), 0);
        if (!price && service?.price) price = service.price * (qty && !/\d/.test(service.name) ? qty : 1);
        const used = new Set([...skip, ...(who?.idx ?? []), ...amounts.flatMap((x) => Array.from({ length: x.end - x.start }, (_, k) => x.start + k))]);
        const rest = r.toks.filter((t, i) => !used.has(i) && !STOP.has(t.n) && !ADVANCE.has(t.n) && !MONEY_WORDS.has(t.n) && !TIME_WORDS.has(t.n) && !/^\d/.test(t.raw) && !/^(rs|₹)$/i.test(t.raw));
        const title = (qty ? `${qty} ` : '') + (titleCase(rest.map((t) => t.raw).join(' ')) || service?.name || J.one);
        const job: Job = {
          id: newId('j'), customerId: '', title: title.slice(0, 60), qty, price, advance, dueAt: when?.at, hasTime: when?.hasTime,
          stages: ctx.profile?.stages?.length ? ctx.profile.stages : J.stages, stage: 0, log: [{ stage: 0, at: now }], status: 'open', createdAt: now, source, heard: text, key: newId('k'),
        };
        return withWho(state, { k: 'job', job, who: { name: '' } }, who, ctx, source);
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------- quick questions
const READY_Q = /\b(kitne|kitna|kaun|kaunse|kaun ?kaun|which|how many|kya kya|konse|kon)\b.*\bready\b|\bready (orders?|wale|hai kya)\b|\bwhat'?s ready\b/i;
const NEXT_Q = /\b(agla|agli|agle|next)\b.*\b(appointment|booking|customer|client|kaun|who|kab)\b|\bkaun aane wala\b|\bkab hai\b.*\b(appointment|booking)\b|\bwho'?s next\b/i;
const IN_Q = /\b(kitna|kitne|how much)\b.*\b(aaya|aya|aaye|aye|mila|mile|kamaya|kamai|kamaai|collection|came|earned|income)\b|\b(aaj|today)\b.*\b(kamai|kamaai|income|earning|collection)\b/i;
const OWE_ALL = /\b(sab(se|ka|ke)?|total|kul)\b.*\b(kitna|kitne|how much)\b.*\b(lena|lene|baaki|baki|udhaar|udhar|owed?)\b|\b(kitna|kitne|how much)\b.*\b(lena|lene|baaki|baki|udhaar|udhar)\b.*\b(sab(se|ka|ke)?|total|kul|hai|hain)\s*$/i;

/** "kitna aaya aaj", "agla appointment kab hai", "kitne order ready hain": answered at once. */
function question(state: EngineState, text: string, r: Read, ctx: WorkCtx, now: number): Result | null {
  const lang = state.lang;
  const named = findCustomerByName(r.toks, new Set(), ctx.customers);
  const someone = !!named && (named.match.status === 'resolved' || named.match.status === 'ambiguous') && named.match.score >= 0.9;
  const name = (id?: string) => ctx.customers.find((c) => c.id === id)?.name ?? '';
  if (READY_Q.test(text) && isOn(ctx.profile, 'jobs') && !someone) {
    const ready = openJobs(ctx).filter((j) => j.stage >= readyStage(j));
    if (!ready.length) return done(state, say(lang, 'info', 'Nothing is ready to hand over right now.', 'Abhi koi order ready nahi hai.'));
    const list = ready.slice(0, 4).map((j) => `${name(j.customerId).split(' ')[0]} (${j.title})`).join(', ');
    return done(state, say(lang, 'info', `${ready.length} ready to hand over: ${list}${ready.length > 4 ? '…' : '.'}`, `${ready.length} order ready hain: ${list}${ready.length > 4 ? '…' : '.'}`));
  }
  if (NEXT_Q.test(text) && isOn(ctx.profile, 'bookings') && !someone) {
    const next = (ctx.bookings ?? []).filter((b) => b.status === 'booked' && b.at >= now - 15 * 60000).sort((a, b) => a.at - b.at)[0];
    if (!next) return done(state, say(lang, 'info', 'No bookings coming up.', 'Aage koi booking nahi hai.'));
    const who = next.who ?? name(next.customerId);
    return done(state, say(lang, 'info', `Next: ${who}, ${next.service}, ${whenText(next.at, true, now, lang)}.`, `Agla: ${who}, ${next.service}, ${whenText(next.at, true, now, lang)}.`));
  }
  if (IN_Q.test(text) && !someone && !any(r, CREDIT_WORDS)) {
    const start = dayStart(now);
    let cash = 0, upi = 0, n = 0;
    for (const x of ctx.income ?? []) if (!x.cancelled && x.at >= start) { n++; if (x.mode === 'upi') upi += x.amount; else cash += x.amount; }
    for (const e of ctx.ledger) if (e.ts >= start && (e.kind === 'payment' || e.kind === 'settlement') && !ctx.ledger.some((y) => y.reversesId === e.id)) { n++; if (e.mode === 'upi') upi -= e.delta; else cash -= e.delta; }
    const total = cash + upi;
    if (!total) return done(state, say(lang, 'info', 'Nothing has come in yet today.', 'Aaj abhi tak kuch nahi aaya.'));
    const split = cash && upi ? ` (cash ${formatINR(cash)}, UPI ${formatINR(upi)})` : upi ? ' (all UPI)' : '';
    return done(state, say(lang, 'info', `${formatINR(total)} came in today from ${n} payment${n > 1 ? 's' : ''}${split}.`, `Aaj ${formatINR(total)} aaye, ${n} baar mein${split}.`));
  }
  if (OWE_ALL.test(text) && !someone) {
    const list = collectionList(ctx as unknown as ShopData, now);
    if (!list.length) return done(state, say(lang, 'info', 'Nobody owes you anything right now.', 'Abhi kisi ke paise baaki nahi hain.'));
    const top = list.slice(0, 3).map((x) => `${x.customer.name} ${formatINR(x.owes)}`).join(', ');
    const total = formatINR(list.reduce((t, x) => t + x.owes, 0));
    return done(state, say(lang, 'info', `${total} to collect from ${list.length} ${list.length > 1 ? 'people' : 'person'}: ${top}${list.length > 3 ? '…' : '.'}`, `${list.length} logon se ${total} lene hain: ${top}${list.length > 3 ? '…' : '.'}`, { openCollect: true }));
  }
  return null;
}

/** parseWhen reads "Saturday 900" as 9:00. Without baje/am/pm or a colon, a number of 100 or more is money. */
function timeFix(w: ReturnType<typeof parseWhen>, toks: Token[]): ReturnType<typeof parseWhen> {
  if (!w || !w.hasTime) return w;
  const bare = [...w.used].filter((i) => /^\d{3,}$/.test(toks[i]?.raw ?? '') && !TIME_WORDS.has(toks[i + 1]?.n ?? '') && !TIME_WORDS.has(toks[i - 1]?.n ?? ''));
  if (!bare.length) return w;
  const used = new Set([...w.used].filter((i) => !bare.includes(i)));
  const d = new Date(w.at); d.setHours(0, 0, 0, 0);
  return { ...w, at: d.getTime(), hasTime: false, used };
}

function withWho(state: EngineState, d: Extract<Draft, { k: 'job' | 'booking' }>, who: ReturnType<typeof whoIn>, ctx: WorkCtx, source: Source): Result {
  const lang = state.lang;
  if (who?.known) return confirm(state, { ...d, who: { customer: who.known } }, ctx, source);
  if (who?.options?.length) return pickCustomerFor(state, d, who.options, lang, who.name ?? who.options[0].name);
  if (who?.name) return confirm(state, { ...d, who: { name: who.name } }, ctx, source);
  const thing = d.k === 'job' ? d.job.title : d.b.service;
  return ask(state, { at: 'ask_name', d, card: say(lang, 'ask', `Whose ${thing.toLowerCase()} is it? Say the name.`, `${thing} kiska hai? Naam boliye.`) });
}

function pickCustomerFor(state: EngineState, d: Draft, options: Customer[], lang: Lang, newName?: string): Result {
  const chips: Chip[] = options.slice(0, 5).map((c) => ({ label: c.name, sub: [c.flat, c.building, c.place].filter(Boolean).join(', ') || undefined, value: `@${c.id}`, kind: 'neutral' }));
  if (newName && (d.k === 'job' || d.k === 'booking')) chips.push({ label: lang === 'hi' ? `+ New: ${newName} (Naya)` : `+ New: ${newName}`, value: '+new', kind: 'neutral' });
  const dd = (d.k === 'job' || d.k === 'booking') && newName ? { ...d, who: { name: newName } } : d;
  return ask(state, { at: 'pick_customer', d: dd as Draft, options: options.map((c) => c.id), card: say(lang, 'ask', 'Which one?', 'Kaun sa?', { chips }) });
}

function pickJob(state: EngineState, jobs: Job[], what: 'ready' | 'given', ctx: WorkCtx, lang: Lang): Result {
  const chips: Chip[] = jobs.slice(0, 5).map((j) => ({ label: j.title, sub: j.stages[j.stage], value: `@${j.id}`, kind: 'neutral' }));
  const d: Draft = { k: 'stage', jobId: '', to: what === 'given' ? -2 : -1 };
  return ask(state, { at: 'pick_job', d, options: jobs.map((j) => j.id), card: say(lang, 'ask', `Which of ${nameOf(ctx, jobs[0].customerId)}'s orders?`, `${nameOf(ctx, jobs[0].customerId)} ka kaun sa order?`, { chips }) });
}

/** The read-back. Shows exactly what will be saved. */
function confirm(state: EngineState, d: Draft, ctx: WorkCtx, source: Source): Result {
  const lang = state.lang;
  const now = ctx.now?.getTime() ?? Date.now();
  if (d.k === 'stage' && d.to < 0) {
    // picked from several orders: -1 = ready, -2 = handed over
    const j = openJobs(ctx).find((x) => x.id === d.jobId);
    if (!j) return done(state, say(lang, 'error', 'That order is not open any more.', 'Woh order ab khula nahi hai.'));
    if (d.to === -2) return confirm(state, { k: 'settle', what: 'job', id: j.id, due: dueOf(j), customerId: j.customerId, title: j.title }, ctx, source);
    return save(state, { k: 'stage', jobId: j.id, to: readyStage(j) }, ctx, source);
  }
  if (d.k === 'job') {
    const who = whoName(d.who), j = d.job, isNew = !('customer' in d.who);
    const money = [j.price ? `${formatINR(j.price)}` : '', j.advance ? `advance ${formatINR(j.advance)}` : ''].filter(Boolean).join(', ');
    const due = j.dueAt ? whenText(j.dueAt, !!j.hasTime, now, lang) : '';
    const en = `New ${jobCfg(tradeOf(ctx.profile?.trade)).one.toLowerCase()} for ${who}${isNew ? ' (new customer)' : ''}: ${j.title}.${money ? ` ${money}.` : ''}${due ? ` Ready by ${due}.` : ''} Save?`;
    const hi = `${who}${isNew ? ' (naya customer)' : ''} ka naya order: ${j.title}.${money ? ` ${money}.` : ''}${due ? ` ${due} tak.` : ''} Save karein?`;
    const warn = j.advance && j.price && j.advance > j.price ? say(lang, 'ask', `The advance is more than the price. Say the price again.`, `Advance price se zyada hai. Price dobara boliye.`) : null;
    if (warn) return done(state, warn);
    return ask(state, { at: 'confirm', d, card: say(lang, 'confirm', en, hi, { chips: yesNo(lang), heard: j.heard, hint: j.price ? undefined : lang === 'hi' ? 'Price bolna ho to: "450 rupay"' : 'To add a price, say it: "450 rupees"' }) });
  }
  if (d.k === 'booking') {
    const who = whoName(d.who), b = d.b, isNew = !('customer' in d.who);
    const c = clashes(ctx.bookings ?? [], b.at, b.minutes)[0];
    const at = whenText(b.at, true, now, lang);
    const money = b.price ? ` ${formatINR(b.price)}.` : '';
    const clashEn = c ? ` Note: ${c.who ?? nameOf(ctx, c.customerId)} is booked at ${time(c.at)}.` : '';
    const clashHi = c ? ` Dhyaan dein: ${time(c.at)} par ${c.who ?? nameOf(ctx, c.customerId)} pehle se hai.` : '';
    const en = `${b.service} for ${who}${isNew ? ' (new)' : ''}, ${at}.${money}${clashEn} Save?`;
    const hi = `${who}${isNew ? ' (naya)' : ''} ka ${b.service}, ${at}.${money}${clashHi} Save karein?`;
    return ask(state, { at: 'confirm', d: { ...d, clash: c }, card: say(lang, 'confirm', en, hi, { chips: yesNo(lang), heard: b.heard }) });
  }
  if (d.k === 'stage') {
    const j = openJobs(ctx).find((x) => x.id === d.jobId)!;
    const who = nameOf(ctx, j.customerId), stage = j.stages[d.to];
    return ask(state, { at: 'confirm', d, card: say(lang, 'confirm', `${who}'s ${j.title}: mark ${stage}?`, `${who} ka ${j.title} ${stage} mark karein?`, { chips: yesNo(lang) }) });
  }
  if (d.k === 'booking_status') {
    const b = (ctx.bookings ?? []).find((x) => x.id === d.id)!;
    const who = b.who ?? nameOf(ctx, b.customerId);
    const en = d.to === 'no_show' ? `${who} did not come for the ${time(b.at)} ${b.service}. Mark as no-show?` : `Cancel ${who}'s ${b.service} at ${time(b.at)}?`;
    const hi = d.to === 'no_show' ? `${who} ${time(b.at)} ke ${b.service} ke liye nahi aaye. No-show mark karein?` : `${who} ka ${time(b.at)} ka ${b.service} cancel karein?`;
    return ask(state, { at: 'confirm', d, card: say(lang, 'confirm', en, hi, { chips: yesNo(lang) }) });
  }
  if (d.k === 'effects') return ask(state, { at: 'confirm', d, card: say(lang, 'confirm', d.ok.en, d.ok.text, { chips: yesNo(lang) }) });
  // settle: handed over / came, and is there money to take?
  const who = nameOf(ctx, d.customerId) || ((ctx.bookings ?? []).find((x) => x.id === d.id)?.who ?? '');
  const head = d.what === 'job' ? [`${who}'s ${d.title} handed over.`, `${who} ka ${d.title} de diya.`] : [`${who}'s ${d.title} done.`, `${who} ka ${d.title} ho gaya.`];
  if (d.due <= 0) {
    return ask(state, { at: 'confirm', d, card: say(lang, 'confirm', `${head[0]} Save?`, `${head[1]} Save karein?`, { chips: [{ label: lang === 'hi' ? '✓ Save (Haan)' : '✓ Save', value: 'haan', kind: 'yes' }, { label: lang === 'hi' ? '✗ No (Nahi)' : '✗ No', value: 'cancel', kind: 'no' }] }) });
  }
  const amt = formatINR(d.due);
  const chips: Chip[] = [
    { label: lang === 'hi' ? `✓ Paid ${amt} cash (Mil gaye)` : `✓ Paid ${amt} cash`, value: 'cash', kind: 'yes' },
    { label: `Paid by UPI`, value: 'upi', kind: 'neutral' },
    { label: lang === 'hi' ? `Put on khata (Udhaar)` : `Put on khata`, value: 'khata', kind: 'neutral' },
    { label: lang === 'hi' ? `✗ Cancel (Ruko)` : `✗ Cancel`, value: 'cancel', kind: 'no' },
  ];
  return ask(state, { at: 'confirm', d, card: say(lang, 'confirm', `${head[0]} ${amt} to take. Paid now?`, `${head[1]} ${amt} lene hain. Paise mil gaye?`, { chips }) });
}

function save(state: EngineState, d: Draft, ctx: WorkCtx, source: Source): Result {
  const lang = state.lang;
  const now = ctx.now?.getTime() ?? Date.now();
  if (d.k === 'effects') return done(state, { ...d.ok, savedIds: d.savedIds }, d.effects);
  const effects: Effect[] = [];
  let customerId: string | undefined;
  if (d.k === 'job' || d.k === 'booking') {
    if ('customer' in d.who) customerId = d.who.customer.id;
    else {
      const c: Customer = { id: newId('c'), name: d.who.name, aliases: [], createdAt: now };
      effects.push({ type: 'customer', customer: c });
      customerId = c.id;
    }
  }
  if (d.k === 'job') {
    const job = { ...d.job, customerId: customerId! };
    effects.push({ type: 'job', job });
    const ids = [job.id];
    if (job.advance) {
      const inc: Income = { id: newId('i'), at: now, amount: job.advance, what: `Advance: ${job.title}`, customerId, jobId: job.id, mode: 'cash', source, key: `${job.key}:adv` };
      effects.push({ type: 'income', income: inc });
      ids.push(inc.id);
    }
    const who = whoName(d.who);
    return done(state, say(lang, 'ok', `Saved: ${who}'s ${job.title}.`, `Save ho gaya: ${who} ka ${job.title}.`, { savedIds: ids, navigate: undefined }), effects);
  }
  if (d.k === 'booking') {
    const b = { ...d.b, customerId };
    effects.push({ type: 'booking', booking: b });
    return done(state, say(lang, 'ok', `Booked: ${whoName(d.who)}, ${whenText(b.at, true, now, lang)}.`, `Book ho gaya: ${whoName(d.who)}, ${whenText(b.at, true, now, lang)}.`, { savedIds: [b.id] }), effects);
  }
  if (d.k === 'stage') {
    const j = openJobs(ctx).find((x) => x.id === d.jobId);
    if (!j) return done(state, say(lang, 'error', 'That order is not open any more.', 'Woh order ab khula nahi hai.'));
    const change = newId('s');
    effects.push({ type: 'job_stage', id: j.id, stage: d.to, change, at: now });
    const c = ctx.customers.find((x) => x.id === j.customerId);
    const ready = d.to === readyStage(j);
    const msgText = ready ? readyMessage(j, c, ctx.profile) : undefined;
    return done(state, say(lang, 'ok', `${nameOf(ctx, j.customerId)}'s ${j.title}: ${j.stages[d.to]}.`, `${nameOf(ctx, j.customerId)} ka ${j.title}: ${j.stages[d.to]}.`, {
      savedIds: [change],
      chips: msgText ? [{ label: lang === 'hi' ? 'Tell them on WhatsApp (Bata dein)' : 'Tell them on WhatsApp', value: `#wa:${j.id}`, kind: 'neutral' }] : undefined,
    }), effects);
  }
  if (d.k === 'booking_status') {
    const change = newId('s');
    effects.push({ type: 'booking_status', id: d.id, status: d.to, change });
    return done(state, say(lang, 'ok', d.to === 'no_show' ? 'Marked as no-show.' : 'Cancelled.', d.to === 'no_show' ? 'No-show mark ho gaya.' : 'Cancel ho gaya.', { savedIds: [change] }), effects);
  }
  // settle with nothing to pay
  return settle(state, d, 'none', ctx, source);
}

function settle(state: EngineState, d: Extract<Draft, { k: 'settle' }>, how: 'paid' | 'upi' | 'khata' | 'later' | 'none', ctx: WorkCtx, source: Source): Result {
  const lang = state.lang;
  const now = ctx.now?.getTime() ?? Date.now();
  if (how === 'later' && d.due > 0 && state.work?.at !== 'khata') {
    return ask(state, { at: 'khata', d, card: say(lang, 'ask', `Put ${formatINR(d.due)} on ${nameOf(ctx, d.customerId) || 'their'} khata?`, `${formatINR(d.due)} ${nameOf(ctx, d.customerId)} ke khaate mein likh dein?`, { chips: yesNo(lang) }) });
  }
  if (d.what === 'job' && !openJobs(ctx).some((x) => x.id === d.id)) return done(state, say(lang, 'error', 'That order is not open any more.', 'Woh order ab khula nahi hai.'));
  const effects = settleEffects(ctx, d, how, now, source);
  const ids = effects.map((e) => (e.type === 'job_stage' || e.type === 'booking_status' ? e.change : e.type === 'income' ? e.income.id : e.type === 'ledger' ? e.entry.id : '')).filter(Boolean);
  const who = nameOf(ctx, d.customerId) || ((ctx.bookings ?? []).find((x) => x.id === d.id)?.who ?? '');
  const tail = how === 'paid' || how === 'upi' ? [`${formatINR(d.due)} received.`, `${formatINR(d.due)} mil gaye.`] : how === 'khata' ? [`${formatINR(d.due)} added to ${who}'s khata.`, `${formatINR(d.due)} ${who} ke khaate mein.`] : ['', ''];
  return done(state, say(lang, 'ok', `Saved. ${tail[0]}`.trim(), `Save ho gaya. ${tail[1]}`.trim(), { savedIds: ids }), effects);
}

export type Settle = { what: 'job' | 'booking'; id: string; due: number; customerId?: string; title: string };
/** Handing over an order, or a visit that happened: close it, and record how the balance was paid. */
export function settleEffects(shop: Pick<ShopData, 'jobs'>, d: Settle, how: 'paid' | 'upi' | 'khata' | 'later' | 'none', now: number, source: Source): Effect[] {
  const effects: Effect[] = [];
  const change = newId('s');
  const paid = how === 'paid' || how === 'upi';
  if (d.what === 'job') {
    const j = (shop.jobs ?? []).find((x) => x.id === d.id);
    if (!j) return [];
    effects.push({ type: 'job_stage', id: j.id, stage: j.stages.length - 1, change, at: now, settled: paid ? 'paid' : how === 'khata' ? 'khata' : 'later' });
  } else {
    effects.push({ type: 'booking_status', id: d.id, status: 'done', change, paid: paid ? 'paid' : how === 'khata' ? 'khata' : undefined });
  }
  const key = `${d.id}:settle`;
  if (paid && d.due > 0) {
    effects.push({ type: 'income', income: { id: newId('i'), at: now, amount: d.due, what: d.title, customerId: d.customerId, jobId: d.what === 'job' ? d.id : undefined, bookingId: d.what === 'booking' ? d.id : undefined, mode: how === 'upi' ? 'upi' : 'cash', source, key } });
  }
  if (how === 'khata' && d.due > 0 && d.customerId) {
    effects.push({ type: 'ledger', entry: { id: newId('e'), ts: now, customerId: d.customerId, kind: 'credit', delta: d.due, item: d.title, source, key, confirmed: { by: 'tap', at: now } } });
  }
  return effects;
}

/** The WhatsApp message when an order is ready. Written by the app; the owner sends it. */
export function readyMessage(j: Job, c: Customer | undefined, p: Profile | undefined): string {
  const due = dueOf(j);
  const from = p?.name ? ` – ${p.name}` : '';
  return `Namaste ${c?.callName ?? c?.name ?? ''}, your ${j.title} is ready. You can collect it any time.${due ? ` Amount to pay: ${formatINR(due)}.` : ''}${from}`;
}

// ---------------------------------------------------------------- the day, in one place

export interface DayItem { kind: 'booking' | 'job' | 'delivery' | 'task' | 'collect'; at?: number; id: string; title: string; who?: string; customerId?: string; sub?: string; late?: boolean }

export interface Day {
  bookings: Booking[];          // today, by time
  readyJobs: Job[];             // ready, waiting to be handed over
  dueJobs: Job[];               // due today or late, not ready yet
  deliveries: { due: number; done: number };
  plans: { due: number; off: number; unit: string } | null; // tiffin, fees, memberships: counted, not ticked
  tasks: number;                // to-dos due today or late
  toCollect: number;            // rupees owed in all
  collectPeople: number;
  inToday: number;              // money in today: income + khata payments
  nudges: Nudge[];
}
export interface Nudge { id: string; kind: 'plan_ending' | 'ready_waiting' | 'late_job' | 'old_due' | 'regular_missing' | 'gap_today'; en: string; hi: string; customerId?: string; jobId?: string }

export function dayOf(shop: ShopData, now = Date.now()): Day {
  const trade = tradeOf(shop.profile?.trade);
  const bookings = (shop.bookings ?? []).filter((b) => b.status !== 'cancelled' && sameDay(b.at, now)).sort((a, b) => a.at - b.at);
  const jobs = openJobs(shop);
  const readyJobs = jobs.filter((j) => j.stage >= readyStage(j));
  const dueJobs = jobs.filter((j) => j.stage < readyStage(j) && j.dueAt && (sameDay(j.dueAt, now) || j.dueAt < now)).sort((a, b) => (a.dueAt ?? 0) - (b.dueAt ?? 0));
  const ticked = trade.id === 'kirana' || trade.id === 'dairy';
  const groups = isOn(shop.profile, 'plans') && ticked ? deliveryGroups(shop, now) : [];
  const live = shop.subscriptions.filter((x) => !x.stopped && (x.repeat ?? 'daily') === 'daily' && ruleFallsOn(ruleOf(x), x.start ?? 0, now));
  const board = trade.id === 'tiffin' ? boardOf(shop, now) : null;
  const plans = board ? (board.total || board.off.length ? { due: board.total, off: board.off.length, unit: 'tiffin' } : null) : isOn(shop.profile, 'plans') && !ticked && live.length ? { due: live.filter((x) => !pausedOn(x, now)).length, off: live.filter((x) => pausedOn(x, now)).length, unit: planCfg(trade).unit } : null;
  const deliveries = { due: groups.reduce((s, g) => s + g.due, 0), done: groups.reduce((s, g) => s + g.done, 0) };
  const end = new Date(now); end.setHours(23, 59, 59, 999);
  const tasks = shop.tasks.filter((t) => t.status === 'open' && t.dueAt && t.dueAt <= end.getTime()).length;
  const owed = collectionList(shop, now);
  const start = new Date(now); start.setHours(0, 0, 0, 0);
  const inToday = (shop.income ?? []).filter((x) => !x.cancelled && x.at >= start.getTime()).reduce((s, x) => s + x.amount, 0)
    + shop.ledger.filter((e) => e.ts >= start.getTime() && (e.kind === 'payment' || e.kind === 'settlement') && !shop.ledger.some((r) => r.reversesId === e.id)).reduce((s, e) => s - e.delta, 0);
  return { bookings, readyJobs, dueJobs, deliveries, plans, tasks, toCollect: owed.reduce((s, x) => s + x.owes, 0), collectPeople: owed.length, inToday, nudges: nudges(shop, now) };
}

const DAY = 86400000;
export function nudges(shop: ShopData, now = Date.now()): Nudge[] {
  const out: Nudge[] = [];
  const name = (id?: string) => shop.customers.find((c) => c.id === id)?.name ?? '';
  for (const j of openJobs(shop)) {
    const readyAt = j.log.filter((l) => l.stage >= readyStage(j)).at(-1)?.at;
    if (j.stage >= readyStage(j) && readyAt && now - readyAt > 2 * DAY) {
      const d = Math.floor((now - readyAt) / DAY);
      out.push({ id: `rw:${j.id}`, kind: 'ready_waiting', jobId: j.id, customerId: j.customerId, en: `${name(j.customerId)}'s ${j.title} has been ready for ${d} days. Remind them?`, hi: `${name(j.customerId)} ka ${j.title} ${d} din se ready hai. Yaad dilayein?` });
    } else if (j.stage < readyStage(j) && j.dueAt && j.dueAt < now) {
      out.push({ id: `lj:${j.id}`, kind: 'late_job', jobId: j.id, customerId: j.customerId, en: `${name(j.customerId)}'s ${j.title} was due ${dayWord(j.dueAt, now)[0]}. Not ready yet.`, hi: `${name(j.customerId)} ka ${j.title} ${dayWord(j.dueAt, now)[1]} tak dena tha. Abhi ready nahi.` });
    }
  }
  // a tiffin plan about to run out: the moment to ask for another month
  if (shop.profile?.trade === 'tiffin') for (const c of shop.customers) {
    const s = livePlans(shop, c.id, now).filter((x) => x.until && x.until - now < 4 * DAY), end = s[0]?.until;
    if (end) out.push({ id: `pe:${c.id}:${end}`, kind: 'plan_ending', customerId: c.id, en: `${c.name}'s plan ends ${tiffinDate(end)}. Renew it?`, hi: `${c.name} ka plan ${tiffinDate(end)} ko khatam hai. Badha dein?` });
  }
  for (const x of collectionList(shop, now).filter((x) => x.days >= 30).slice(0, 3)) {
    out.push({ id: `od:${x.customer.id}`, kind: 'old_due', customerId: x.customer.id, en: `${x.customer.name} owes ${formatINR(x.owes)} for ${x.days} days.`, hi: `${x.customer.name} ke ${formatINR(x.owes)} ${x.days} din se baaki hain.` });
  }
  // regulars who stopped coming: at least 3 visits, and gone for twice their usual gap
  const visits = new Map<string, number[]>();
  for (const b of shop.bookings ?? []) if (b.status === 'done' && b.customerId) visits.set(b.customerId, [...(visits.get(b.customerId) ?? []), b.at]);
  for (const [cid, ats] of visits) {
    if (ats.length < 3) continue;
    if ((shop.bookings ?? []).some((b) => b.customerId === cid && b.status === 'booked' && b.at > now)) continue;
    const s = [...ats].sort((a, b) => a - b);
    const gaps = s.slice(1).map((a, i) => a - s[i]).sort((a, b) => a - b);
    const usual = gaps[Math.floor(gaps.length / 2)];
    const since = now - s[s.length - 1];
    if (usual > 0 && since > 2 * usual && since > 14 * DAY) {
      out.push({ id: `rm:${cid}`, kind: 'regular_missing', customerId: cid, en: `${name(cid)} usually comes every ${Math.round(usual / DAY)} days. Last visit ${Math.round(since / DAY)} days ago. Send a message?`, hi: `${name(cid)} aam taur par har ${Math.round(usual / DAY)} din aati hain. Pichhli baar ${Math.round(since / DAY)} din pehle. Message bhejein?` });
    }
  }
  return out.slice(0, 6);
}

/** "Aaj kya hai": the day in two or three sentences. */
export function brief(shop: Pick<WorkCtx, 'customers' | 'ledger' | 'tasks' | 'subscriptions' | 'jobs' | 'bookings' | 'income' | 'profile' | 'products' | 'learned'>, lang: Lang, now = Date.now()): Reply {
  if (shop.profile?.trade === 'tiffin') { const [en, hi] = tiffinBrief(shop, now); return say(lang, 'info', en, hi); }
  const day = dayOf(shop as ShopData, now);
  const en: string[] = [], hi: string[] = [];
  const next = day.bookings.find((b) => b.status === 'booked' && b.at >= now - 15 * 60000);
  const name = (id?: string) => shop.customers.find((c) => c.id === id)?.name ?? '';
  if (day.bookings.length) {
    en.push(`${day.bookings.length} booking${day.bookings.length > 1 ? 's' : ''} today${next ? `, next: ${next.who ?? name(next.customerId)} at ${time(next.at)} for ${next.service}` : ''}.`);
    hi.push(`Aaj ${day.bookings.length} booking${next ? `, agli: ${time(next.at)} par ${next.who ?? name(next.customerId)} ka ${next.service}` : ''}.`);
  }
  if (day.readyJobs.length) { en.push(`${day.readyJobs.length} ready to hand over.`); hi.push(`${day.readyJobs.length} order ready hain, dene hain.`); }
  if (day.dueJobs.length) { en.push(`${day.dueJobs.length} due today, not ready yet.`); hi.push(`${day.dueJobs.length} order aaj dene hain, abhi ready nahi.`); }
  if (day.deliveries.due) { en.push(`${day.deliveries.due - day.deliveries.done} of ${day.deliveries.due} deliveries left.`); hi.push(`${day.deliveries.due} mein se ${day.deliveries.due - day.deliveries.done} delivery baaki.`); }
  if (day.plans) { en.push(`${day.plans.due} ${day.plans.unit}${day.plans.due === 1 ? '' : 's'} today${day.plans.off ? ` (${day.plans.off} off)` : ''}.`); hi.push(`Aaj ${day.plans.due} ${day.plans.unit}${day.plans.off ? ` (${day.plans.off} chhutti par)` : ''}.`); }
  if (day.tasks) { en.push(`${day.tasks} to-do${day.tasks > 1 ? 's' : ''} due.`); hi.push(`${day.tasks} kaam karne hain.`); }
  if (day.toCollect) { en.push(`${formatINR(day.toCollect)} to collect from ${day.collectPeople} ${day.collectPeople > 1 ? 'people' : 'person'}.`); hi.push(`${day.collectPeople} logon se ${formatINR(day.toCollect)} lene hain.`); }
  // beyond today: what tomorrow holds, and what was forgotten
  const t0 = new Date(now); t0.setHours(24, 0, 0, 0);
  const t1 = t0.getTime() + 86400000;
  const tmB = (shop.bookings ?? []).filter((b) => b.status === 'booked' && b.at >= t0.getTime() && b.at < t1).length;
  const tmJ = openJobs(shop).filter((j) => j.stage < readyStage(j) && j.dueAt && j.dueAt >= t0.getTime() && j.dueAt < t1).length;
  if (tmB || tmJ) {
    const parts = [tmB ? `${tmB} booking${tmB > 1 ? 's' : ''}` : '', tmJ ? `${tmJ} order${tmJ > 1 ? 's' : ''} due` : ''].filter(Boolean);
    en.push(`Tomorrow: ${parts.join(', ')}.`); hi.push(`Kal: ${[tmB ? `${tmB} booking` : '', tmJ ? `${tmJ} order dene hain` : ''].filter(Boolean).join(', ')}.`);
  }
  const start = new Date(now); start.setHours(0, 0, 0, 0);
  const late = shop.tasks.filter((t) => t.status === 'open' && t.dueAt && t.dueAt < start.getTime()).length;
  if (late) { en.push(`${late} to-do${late > 1 ? 's' : ''} overdue.`); hi.push(`${late} kaam pichhle dinon se baaki.`); }
  if (!en.length) { en.push('Nothing planned for today yet.'); hi.push('Aaj ke liye abhi kuch nahi hai.'); }
  return say(lang, 'info', en.join(' '), hi.join(' '));
}

const YESISH = W('haan ha haa han haanji hanji ok okay theek thik accha acha achha sahi yes yeah yep done');
const NOISH = W('nahi nahin nai no nope mat kuch chhodo chodo chhod rehne rahne do cancel');
const WAIT = W('ruko ruk rukiye rukna wait minute min ek second sec abhi thoda');
const FILL = W('umm um hmm hm uh uhh arre are arey bhai ji hello hi hey sun suno sunna kya haa oye bolo boliye acha listen saathi sathi hai test testing mic');
const NOT_PAID = W('diye diya di die dia de mile mila mili aaye aaya aayi paid pay gave given jama bheje bheja');

/** Words that are not an instruction ("haan", "umm", "hello"), and money that was NOT paid: a calm answer,
 *  never "I didn't get that". */
export function chatter(state: EngineState, text: string, ctx: WorkCtx): Result | null {
  const lang = state.lang;
  const r = read(text, ctx);
  if (!r.toks.length) return null;
  const all = (s: Set<string>) => r.toks.every((t) => s.has(t.n) || FILL.has(t.n));
  const eg = isOn(ctx.profile, 'jobs') ? `"${ctx.customers[0]?.name.split(' ')[0] ?? 'Priya'} ka order ready"` : isOn(ctx.profile, 'bookings') ? `"${ctx.customers[0]?.name.split(' ')[0] ?? 'Priya'} kal 4 baje"` : `"${ctx.customers[0]?.name.split(' ')[0] ?? 'Priya'} ke 200 likho"`;
  if (r.toks.length <= 4 && all(YESISH) && r.toks.some((t) => YESISH.has(t.n))) return done(state, say(lang, 'info', `Nothing is waiting for a yes. Tell me what happened, like ${eg}.`, `Abhi kuch haan ke liye nahi hai. Bataiye kya hua, jaise ${eg}.`));
  if (r.toks.length <= 4 && all(WAIT) && r.toks.some((t) => WAIT.has(t.n))) return done(state, say(lang, 'info', "Sure, take your time. Tap the mic when you're ready.", 'Haan, aaram se. Jab tayyar hon, mic dabaiye.'));
  if (r.toks.length <= 4 && all(NOISH) && r.toks.some((t) => NOISH.has(t.n))) return done(state, say(lang, 'info', 'Okay. Nothing saved.', 'Theek hai. Kuch save nahi hua.'));
  if (r.toks.length <= 3 && all(new Set())) return done(state, say(lang, 'info', `I'm listening. Tell me what happened, like ${eg}, or ask "aaj kya hai".`, `Main sun raha hoon. Bataiye kya hua, jaise ${eg}, ya poochhiye "aaj kya hai".`));
  // "Kavita ne 500 nahi diye": nothing to save. Offer to remember to collect it.
  const neg = any(r, NOT) || /\b(didn'?t|did not|hasn'?t|not)\b/i.test(text);
  const amt = r.nums.find((x) => !TIME_WORDS.has(r.toks[x.end]?.n ?? ''));
  if (neg && amt && any(r, NOT_PAID)) {
    const hit = findCustomerByName(r.toks, new Set(), ctx.customers);
    const c = hit?.match.status === 'resolved' ? hit.match.item : undefined;
    const who = c?.name.split(' ')[0] ?? (hit ? hit.match.mention : '');
    if (who) {
      const a = formatINR(amt.value);
      return done(state, say(lang, 'info', `Okay, nothing saved. Remind you to collect ${a} from ${who}?`, `Theek hai, kuch save nahi hua. ${who} se ${a} lene ki yaad dilaun?`, {
        chips: [{ label: lang === 'hi' ? 'Remind me tomorrow (Kal yaad dilao)' : 'Remind me tomorrow', value: `kal ${who} se ${amt.value} rupaye lene hain`, kind: 'neutral' }],
      }));
    }
  }
  return null;
}

/** Orders and bookings first; everything else (khata, to-dos, deliveries, stock) as before. */
export const SURE = { lost: 0.28, loose: 0.45, other: 0.7 };
/** What saying yes would save: used to see whether the rules and the intent model mean the same thing. */
function saves(r: Result, ctx: WorkCtx): string {
  let x = r; const got = [...r.effects];
  for (let k = 0; k < 2 && (x.reply.tone === 'confirm' || (k && x.reply.tone === 'ask')); k++) { x = rulesStep(x.state, { kind: 'text', text: 'haan', source: 'console', via: 'mic' }, ctx); got.push(...x.effects); }
  for (const e of got) {
    if (e.type === 'ledger') return e.entry.kind === 'credit' ? 'credit' : 'pay';
    if (e.type === 'income') return e.income.customerId ? 'pay' : 'sale';
    if (e.type === 'booking') return 'booking';
    if (e.type === 'job_stage') return e.settled ? 'other' : 'ready';
    if (e.type === 'customer_info') return 'address';
    if (e.type === 'customer') return 'newcust';
    if (e.type === 'task') return 'task';
    if (e.type === 'subscription' || e.type === 'pause') return 'plan';
    return 'other';
  }
  return r.reply.tone === 'info' || r.reply.tone === 'ok' ? 'info' : r.reply.tone === 'ask' ? 'ask' : 'none';
}
const INFO = new Set<string>(['balance', 'today', 'earned', 'owed']);
// a question about the right thing is as good as an answer
const FAIR = /^(?:Which |Did you mean|That's a large|.* owes only |There is already)/;
const LOST = /^(?:Sorry, I didn|I'm listening|Whose |No customer called|What is '|Which item|How much|Add ₹|₹[\d,]+ \/ )/;

const UNPAID = /\b(?:not (?:yet )?(?:paid|given|done|received)|to be (?:paid|collected)|still to (?:come|pay)|not (?:taken|taking) (?:any )?(?:money|cash|payment)|no (?:payment|money|cash)|without (?:\w+ )?(?:money|payment|paying|cash)|(?:pais[ea]|pa?ym[ea]nt|pe[iy]?ment)\s+(?:abhi\s+)?(?:nahi|nahin|nai))\b/i;
const PROMISED = /\b(?:will|tomorrow|dega|degi|denge|deingi|dene wal[aei])\b/i;
const ABOUT: Record<string, RegExp> = { owed: /owe/i, earned: /came in|collected|sales|credit given/i };
const HOUSE = /\b(?:flat|house|makaan|ghar)\s+(?:(?:number|no|nambar|as|is|ka|hai)\s+)*\d{2,4}\b/i;

const NOTHING = {
  if: ['Okay. That has not happened yet, so nothing is saved.', 'Theek hai. Abhi hua nahi hai, isliye kuch save nahi kiya.'],
  dropped: ['Okay. Nothing saved.', 'Theek hai. Kuch save nahi hua.'],
  chat: ['Okay. There is nothing to save in that. Tell me when there is an entry or a question.', 'Achha. Ismein save karne ko kuch nahi hai. Koi entry ya sawaal ho toh bataiye.'],
  not: ['Okay. Nothing to save.', 'Theek hai. Save karne ko kuch nahi hai.'],
} as const;

/** What the whole sentence means first (meaning.ts), then its words. */
export function saathiStep(state: EngineState, input: Input, ctx: WorkCtx): Result {
  if (input.kind === 'text' && ctx.profile?.trade === 'tiffin' && (state.intake || input.text.startsWith('#in:'))) {
    const r = intakeStep(state, input.text, ctx, input.source);
    if (r) return r;
    // yes or no on the last look: the card's own answer, and the form is finished
    const a = wordsStep({ ...state, intake: undefined }, input, ctx);
    return a;
  }
  if (state.intake && input.kind !== 'audio_error') state = { ...state, intake: undefined };
  if (state.intake) { const r = wordsStep(state, input, ctx); return { ...r, state: { ...state }, reply: { ...r.reply, form: state.intake } }; } // not heard: the question stays
  if (input.kind === 'text' && ctx.profile?.trade === 'tiffin' && !state.prefix) input = { ...input, text: mendWords(input.text, ctx.customers) };
  // "200 nahi 300" while a card waits
  if (input.kind === 'text' && ctx.profile?.trade === 'tiffin' && (state.phase.k !== 'idle' || state.work)) input = { ...input, text: input.text.replace(/^\s*(?:₹|rs\.? ?)?\d+ (?:nahi|nahin|nai|not)[ ,]+(\d+)/i, 'nahi $1') };
  if (input.kind === 'text' && ctx.profile?.trade === 'tiffin' && input.text.trim() && (state.phase.k === 'idle' || /\b(?:tiffin|lunch|dinner|pause|deliver\w*)\b/i.test(input.text))) {
    // meals first: a plan, a pause, a delivery, the kitchen count. A card waiting for its yes keeps its answer.
    const card = state.work?.at === 'confirm' && state.work.d.k === 'effects' ? state.work.d.heard : undefined;
    // "nahi, 5 din" or just "120" while a card waits: the same sentence, corrected
    const fixed = card ? mendTiffin(card, input.text) ?? otherPerson(card, input.text, ctx.customers) : undefined;
    if (fixed) { const r = tiffinStep({ ...state, work: undefined, phase: { k: 'idle' }, queue: [] }, fixed, ctx, input.source); if (r) return r; }
    const p = state.prefix ? withPrefix(state, input.text) : null, said = p ? p.text : input.text;
    const answer = (state.work || state.phase.k !== 'idle') && !['none', 'other', 'unknown', undefined, null].includes(classify(shopTokens(input.text, ctx, 'hi')) as never);
    if (said && !answer) {
      const r = tiffinStep({ ...(p?.state ?? state), work: undefined, phase: { k: 'idle' }, queue: [] }, said, ctx, input.source);
      // a card that was still waiting is let go, and said so
      if (r) return state.work?.at === 'confirm' && r.state.work ? { ...r, reply: { ...r.reply, hint: state.lang === 'hi' ? 'Pichhla wala save nahi hua.' : 'The card before this was not saved.' } } : r;
    }
  }
  if (input.kind !== 'text' || state.phase.k !== 'idle' || state.work || state.prefix || input.text.trim().split(/\s+/).length < 3) return wordsStep(state, input, ctx);
  const r = wordsStep(state, input, ctx), lang = r.state.lang;
  if (lang !== 'hi' && lang !== 'en') return r;
  if (r.reply.tone === 'confirm' && /: change the ₹/.test(r.reply.en)) return r; // an earlier entry put right
  const said = figures(input.text), words = said.split(' '), at = nameIn(words, [...ctx.customers, ...ctx.suppliers]), { who } = at;
  const m = meaningOf(who ? [...words.slice(0, at.first), '@', ...words.slice(at.last + 1)].join(' ') : said, !!who);
  if (m.k === 'same') return r;
  const from = { ...state, lang };
  if (/^Appointment for /.test(r.reply.en) && m.k === 'text' && /appointment/.test(m.text)) return r;
  if (m.k === 'nothing') return done(from, say(lang, 'info', NOTHING[m.why][0], NOTHING[m.why][1]));
  if (m.k === 'task') {
    if (/^(?:To-do|I'll remind you):/.test(r.reply.en)) return r;
    return rulesStep(from, { kind: 'todo', text: (who ? m.text.replace('@', who) : m.text).replace(/\s+/g, ' ').trim(), source: input.source } as Input, ctx);
  }
  if (m.k === 'supplier_paid') return done({ ...from, missed: input.text }, say(lang, 'info', 'Zubaani keeps accounts for customers, not suppliers, so nothing is saved. Save it as a to-do?', 'Zubaani grahakon ka khata rakhta hai, supplier ka nahi, isliye kuch save nahi hua. Kaam ki list mein daal doon?', {
    chips: [{ label: lang === 'hi' ? 'Save as a to-do (Kaam mein daalein)' : 'Save as a to-do', value: '+todo', kind: 'neutral' }],
  }));
  if (m.k === 'which_way') {
    const p = r.state.phase;
    return p.k === 'confirm' && (p.d.p.type === 'add_credit' || p.d.p.type === 'record_payment') ? { ...r, state: { ...r.state, phase: { k: 'ask_direction', d: p.d } }, reply: askDirection(lang, p.d) } : r;
  }
  const plain = m.text === 'kal ki booking batao' && !isOn(ctx.profile, 'bookings') ? 'kal ka kaam batao' : m.text;
  const text = who ? plain.replace('@', who) : plain;
  const x = wordsStep(from, { ...input, text }, ctx);
  return x.reply.tone === 'error' || (x.reply.tone === 'ask' && m.text !== '@ ka likho' && LOST.test(x.reply.en) && r.reply.tone !== 'ask') ? r : x;
}

/** The rules first; where they are lost, or a sentence clearly is of another kind, the same facts in plainer words. */
function wordsStep(state: EngineState, input: Input, ctx: WorkCtx): Result {
  const r = rulesStep(state, input, ctx);
  if (input.kind !== 'text' || state.phase.k !== 'idle' || state.work || state.prefix || input.text.trim().split(/\s+/).length < 3) return r;
  const names = [...ctx.customers, ...ctx.suppliers];
  let { kind, p } = kindOf(shape(input.text, names));
  const en = r.reply.en, did = saves(r, ctx), money = did === 'credit' || did === 'pay';
  // two mistakes that would put wrong money in the khata: "payment not done" is not a payment, and "flat 302" is not ₹302
  if (did === 'pay' && UNPAID.test(input.text)) { kind = 'credit'; p = 1; }
  else if (money && kind !== 'newcust' && HOUSE.test(input.text) && !/₹|\b(?:rs|rup\w*)\b/i.test(input.text)) { kind = 'address'; p = 1; }
  if (kind === 'other' || p < SURE.lost || did === 'plan') return r; // a regular plan is said in so many words
  // money that is only promised is not paid: "he will give 500 tomorrow"
  if (kind === 'pay' && (PROMISED.test(input.text) || (r.state.lang !== 'hi' && r.state.lang !== 'en' && canonTokens(input.text, r.state.lang).some((x) => x.n === 'kal')))) return r;
  // "add it, or take it off?": in most languages the sentence has already said which
  const side = r.state.lang !== 'en' && r.state.lang !== 'hi' && (kind === 'credit' || kind === 'pay') && r.reply.chips?.find((c) => c.value === (kind === 'credit' ? '+add' : '+off'));
  if (side) return p < 0.6 ? r : rulesStep(r.state, { ...input, text: side.value }, ctx);
  // the one amount in the sentence is the amount, whatever else is counted in it ("do suit ki silai 600")
  const sums = withoutCounts(figures(input.text)).match(/\b\d+\b/g), d = r.state.phase.k === 'confirm' ? r.state.phase.d : undefined;
  if (money && did === kind && sums?.length === 1 && +sums[0] >= 10 && d?.amount !== undefined && d.amount !== +sums[0]) {
    const t = plainly(kind, input.text, names, r.state.lang === 'en');
    if (t) return rulesStep({ ...state, lang: r.state.lang }, { ...input, text: t }, ctx);
  }
  const want = INFO.has(kind) ? 'info' : kind;
  const lost = did === 'none' || (LOST.test(en) && !FAIR.test(en));
  const spell = kind === 'newcust' && did === 'newcust' && p > SURE.loose, fair = FAIR.test(en) && !(kind === 'address' && /^There is already/.test(en));
  // a to-do, a question or a summary is what the rules fall back on, so they give way sooner there than on a money card
  if (!lost && !spell && (p < (did === 'task' || did === 'info' || did === 'ask' || did === 'newcust' ? SURE.loose : SURE.other) || (did === want && (!ABOUT[kind] || ABOUT[kind].test(en))) || fair)) return r;
  const text = plainly(kind, input.text, names, r.state.lang === 'en');
  if (!text) return r;
  const x = rulesStep({ ...state, lang: r.state.lang }, { ...input, text }, ctx);
  return saves(x, ctx) === want && !LOST.test(x.reply.en) || /^(?:Which |Did you mean)/.test(x.reply.en) ? x : r;
}

function rulesStep(state: EngineState, input: Input, ctx: WorkCtx): Result {
  if (input.kind === 'cancel' && state.work) return done(state, say(state.lang, 'info', 'Nothing saved.', 'Kuch save nahi hua.'));
  if (input.kind === 'text' && state.phase.k === 'idle' && state.prefix && !state.work) {
    // the answer to a follow-up question ("What is the order?"), read with the start in front
    const p = withPrefix(state, input.text)!;
    if (!p.text) return done(p.state, say(state.lang, 'info', 'Okay. Nothing saved.', 'Theek hai. Kuch save nahi hua.'));
    state = p.state; input = { ...input, text: p.text };
  } else if (state.prefix) state = { ...state, prefix: undefined };
  if (input.kind === 'text' && state.phase.k === 'idle' && input.text.trim()) {
    const r = dashStep(state, input.text, ctx, input.source) ?? extraStep(state, input.text, ctx, input.source) ?? workStep(state, input, ctx) ?? chatter(state, input.text, ctx);
    if (r) return r;
  }
  return step({ ...state, work: undefined }, input, ctx);
}

// ---------------------------------------------------------------- plans: tiffin, fees, memberships, milk
// A plan counts every day it falls on, unless that day was skipped or paused: that is how a
// tiffin, a milk round or a monthly fee is billed. Days ticked as delivered count too.

const REPEAT_DAILY = W('roz rozana daily everyday');
const REPEAT_MONTHLY = W('monthly mahina mahine mahinay month per');
const SKIP_WORDS = W('nahi nahin mat band skip chhutti leave nai'); // and "off", which norm() would make the same as "of"
const BILL_WORDS = W('bill hisaab hisab invoice');
const RESUME_WORDS = W('shuru chalu resume restart wapas phir firse dobara');
const STOP_FOR_GOOD = W('hamesha permanently forever bilkul');
const OWE_Q = /\b(kis[\s-]?kis|kaun[\s-]?kaun|kisse|kis\s?se|who owes|who all owe|kitne logon)\b.*\b(paise|paisa|baaki|baki|fees|udhaar|udhar|owe|owes|dene|lene)\b|\bwho owes\b/i;

const dayStart = (at: number) => { const d = new Date(at); d.setHours(0, 0, 0, 0); return d.getTime(); };
export const dayKeyOf = (at: number) => { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export interface PlanBill { month: string; count: number; skipped: number; rate: number; qty: number; amount: number; monthly: boolean }
/** What a plan comes to for a month: every day it falls on up to today (or the month's end), less skipped and paused days. */
export function planBill(s: import('./types').Subscription, month: string, now: number, rateFallback?: number): PlanBill | null {
  const rate = s.rate ?? rateFallback;
  if (!rate || rate <= 0) return null;
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1).getTime(), last = Math.min(new Date(y, m, 0).getTime(), dayStart(now));
  const monthly = (s.repeat ?? 'daily') === 'monthly';
  let count = 0, skipped = 0;
  for (let at = first; at <= last; at += 86400000) {
    const d = dayStart(at + 3600000); // past a clock change
    if (s.stopped && s.change && s.change.at && d > s.change.at) break;
    if (!ruleFallsOn(ruleOf(s), s.start ?? 0, d)) continue;
    if (s.done?.includes(dayKeyOf(d))) { count++; continue; }
    if (pausedOn(s, d) || s.skipped?.includes(dayKeyOf(d))) { skipped++; continue; }
    count++;
  }
  // a monthly fee is due once in a month it was running, whatever its day of the month
  if (monthly) count = (s.start ?? 0) <= new Date(y, m, 0).getTime() && !(s.stopped && s.change && s.change.at < first) ? 1 : 0;
  const qty = s.qty ?? 1;
  return { month, count, skipped, rate, qty, amount: Math.round(count * qty * rate * 100) / 100, monthly };
}

type PlanDraft =
  | { k: 'plan_new'; sub: import('./types').Subscription; who: Who }
  | { k: 'plan_pause'; subId: string; from: number; to: number }
  | { k: 'plan_stop'; subId: string }
  | { k: 'plan_resume'; subId: string }
  | { k: 'plan_bill'; subId: string; month: string; amount: number; text: string };

export function planStep(state: EngineState, r: { toks: Token[]; n: Set<string>; nums: NumberSpan[]; text: string }, ctx: WorkCtx, source: Source, now: number): Result | null {
  const lang = state.lang;
  const trade = tradeOf(ctx.profile?.trade);
  if (trade.id === 'tiffin') return null; // meals are charged one by one as they are delivered (tiffinTalk.ts): a month's bill on top would charge twice
  const subs = (ctx.subscriptions ?? []);
  const live = subs.filter((s) => !s.stopped);
  const has = (s: Set<string>) => [...s].some((w) => r.n.has(w));
  const skips = has(SKIP_WORDS) || r.toks.some((t) => t.raw === 'off');
  const amounts = r.nums.filter((x) => !TIME_WORDS.has(r.toks[x.end]?.n ?? ''));

  // "kis kis ke paise baaki hain"
  if (OWE_Q.test(r.text)) {
    const list = collectionList(ctx as unknown as ShopData, now);
    if (!list.length) return done(state, say(lang, 'info', 'Nobody owes you anything right now.', 'Abhi kisi ke paise baaki nahi hain.'));
    const top = list.slice(0, 3).map((x) => `${x.customer.name} ${formatINR(x.owes)}`).join(', ');
    const total = formatINR(list.reduce((s, x) => s + x.owes, 0));
    return done(state, say(lang, 'info', `${list.length} ${list.length > 1 ? 'people owe' : 'person owes'} ${total}: ${top}${list.length > 3 ? '…' : '.'}`, `${list.length} logon ke ${total} baaki: ${top}${list.length > 3 ? '…' : '.'}`, { openCollect: true }));
  }

  // something about a plan someone already has
  const m = live.length ? namedWithOpen(r, ctx, live) : { items: [] as typeof live };
  if (m.customer && m.items.length) {
    const sub = m.items.find((s) => s.item.split(/\s+/).some((w) => r.n.has(norm(w)))) ?? m.items[0];
    const name = m.customer.callName ?? m.customer.name;
    const asksOnly = !/\b(bill|banao|bana|banado|likh\w*|jodo|add|karo|kardo|invoice|bhejo)\b/i.test(r.text); // "Ramesh ka hisaab (batao)" is his balance
    const pastCame = has(W('aayi aaya aaye aai ayi aya came')) && !r.n.has('kal') && !r.n.has('parso');
    const visitToday = (ctx.bookings ?? []).some((b) => b.customerId === m.customer!.id && b.status === 'booked' && sameDay(b.at, now));
    if (pastCame && visitToday) return null;
    if (has(BILL_WORDS) && !asksOnly && !/\b(?:yaad|remind|reminder|bhejna)\b/i.test(r.text) && !amounts.some((x) => x.value >= 50)) {
      const month = monthIn(r, now);
      const bill = planBill(sub, month, now, lookupProduct(sub.item, ctx.products, ctx.learned)?.price);
      const billed = sub.billed?.[month];
      const mName = new Date(`${month}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'long' });
      if (!bill || !bill.amount) return done(state, say(lang, 'info', `${name}: nothing to bill for ${mName}.`, `${name}: ${mName} ka kuch bill nahi banta.`));
      if (billed) return done(state, say(lang, 'info', `${name}'s ${mName} bill (${formatINR(bill.amount)}) is already in the khata.`, `${name} ka ${mName} ka bill (${formatINR(bill.amount)}) pehle se khaate mein hai.`));
      const detail = bill.monthly ? `${sub.item}, ${mName}: ${formatINR(bill.amount)}` : `${sub.item}, ${mName}: ${bill.count * bill.qty} × ${formatINR(bill.rate)} = ${formatINR(bill.amount)}${bill.skipped ? ` (${bill.skipped} day${bill.skipped > 1 ? 's' : ''} skipped, not charged)` : ''}`;
      const d: PlanDraft = { k: 'plan_bill', subId: sub.id, month, amount: bill.amount, text: `${sub.item}, ${mName}` };
      return ask(state, { at: 'confirm', d: d as unknown as Draft, card: say(lang, 'confirm', `${name} — ${detail}. Add to the khata?`, `${name} — ${detail}. Khaate mein likh dein?`, { chips: yesNo(lang) }) });
    }
    const money = r.toks.some((t) => /^(?:ru[pb]|rs$|₹|taka$)/.test(t.n)); // "… rupees wapas", in any language, is money coming back
    if (has(RESUME_WORDS) && !skips && !money && !(amounts.length && has(W('diye diya kiye kiya de di paid gave'))) && !amounts.some((x) => x.value >= 50)) {
      return ask(state, { at: 'confirm', d: { k: 'plan_resume', subId: sub.id } as unknown as Draft, card: say(lang, 'confirm', `Start ${name}'s ${sub.item} again from tomorrow?`, `${name} ka ${sub.item} kal se phir shuru karein?`, { chips: yesNo(lang) }) });
    }
    if (skips && !amounts.some((x) => x.value >= 50 && !UNIT_DAYS.has(r.toks[x.end]?.n ?? ''))) {
      if (has(STOP_FOR_GOOD) || (r.n.has('band') && !amounts.length && !r.n.has('kal') && !r.n.has(norm('aaj')) && !r.n.has(norm('tomorrow')) && !r.n.has('today'))) {
        return ask(state, { at: 'confirm', d: { k: 'plan_stop', subId: sub.id } as unknown as Draft, card: say(lang, 'confirm', `Stop ${name}'s ${sub.item}? It can be started again.`, `${name} ka ${sub.item} band karein? Baad mein phir shuru ho sakta hai.`, { chips: yesNo(lang) }) });
      }
      const span = skipSpan(r, now);
      const range = dayStart(span.from) === dayStart(span.to) ? dateText(span.from) : `${dateText(span.from)} – ${dateText(span.to)}`;
      return ask(state, { at: 'confirm', d: { k: 'plan_pause', subId: sub.id, from: span.from, to: span.to } as unknown as Draft, card: say(lang, 'confirm', `No ${sub.item.toLowerCase()} for ${name}: ${range}. Those days are not charged. Save?`, `${name} ko ${range} ${sub.item} nahi. Un dinon ka paisa nahi lagega. Save karein?`, { chips: yesNo(lang) }) });
    }
  }

  // a new plan: "roz lunch tiffin 90", "fees 1500 har mahine", "membership 1000 monthly"
  const daily = has(REPEAT_DAILY) || /\b(har|every)\s+(din|day)\b/i.test(r.text);
  const monthly = has(REPEAT_MONTHLY) || /\b(har|every|per)\s+(mahine|mahina|month)\b/i.test(r.text);
  if (isOn(ctx.profile, 'plans') && ((trade.id !== 'kirana' && trade.id !== 'dairy') || r.n.has('plan')) && (daily || monthly) && amounts.length && !has(BILL_WORDS) && !skips) {
    const who = whoIn(r, ctx, new Set());
    const list = servicesOf(ctx.profile, trade);
    const service = findService(list, r.toks.map((t) => t.n));
    const rate = amounts.reduce((mx, x) => Math.max(mx, x.value), 0);
    const used = new Set([...(who?.idx ?? []), ...amounts.flatMap((x) => Array.from({ length: x.end - x.start }, (_, k) => x.start + k))]);
    const rest = r.toks.filter((t, i) => !used.has(i) && !STOP.has(t.n) && !REPEAT_DAILY.has(t.n) && !REPEAT_MONTHLY.has(t.n) && !MONEY_WORDS.has(t.n) && !/^(har|every|din|day|rupay|rupaye|rs|plan)$/i.test(t.raw) && !/^\d/.test(t.raw));
    const item = service?.name ?? (titleCase(rest.map((t) => t.raw).join(' ')) || planCfg(trade).one);
    const sub: import('./types').Subscription = { id: newId('sub'), customerId: '', item: item.slice(0, 40), schedule: '', repeat: monthly && !daily ? 'monthly' : 'daily', qty: 1, start: dayStart(now), rate, pauses: [], createdAt: now, source };
    const d: Extract<PlanDraft, { k: 'plan_new' }> = { k: 'plan_new', sub, who: { name: '' } };
    if (who?.known) return confirmPlan(state, { ...d, who: { customer: who.known } }, ctx, now);
    if (who?.name) return confirmPlan(state, { ...d, who: { name: who.name } }, ctx, now);
    if (who?.options?.length) return confirmPlan(state, { ...d, who: { customer: who.options[0] } }, ctx, now);
  }
  return null;
}
const UNIT_DAYS = W('din day days dino');

function confirmPlan(state: EngineState, d: Extract<PlanDraft, { k: 'plan_new' }>, ctx: WorkCtx, now: number): Result {
  const lang = state.lang, who = whoName(d.who), s = d.sub, isNew = !('customer' in d.who);
  const how = s.repeat === 'monthly' ? ['every month', 'har mahine'] : ['every day', 'roz'];
  return ask(state, { at: 'confirm', d: d as unknown as Draft, card: say(lang, 'confirm',
    `${who}${isNew ? ' (new)' : ''}: ${s.item}, ${formatINR(s.rate!)} ${how[0]}, from today. Start?`,
    `${who}${isNew ? ' (naya)' : ''}: ${s.item}, ${formatINR(s.rate!)} ${how[1]}, aaj se. Shuru karein?`, { chips: yesNo(lang), hint: s.repeat === 'monthly' ? undefined : (lang === 'hi' ? 'Chhutti ke din: "kal tiffin nahi" bolein, us din ka paisa nahi lagega.' : 'For a day off, say "kal nahi": that day is not charged.') }) });
}

export function savePlan(state: EngineState, d: PlanDraft, ctx: WorkCtx, source: Source, now: number): Result {
  const lang = state.lang;
  const sub = (ctx.subscriptions ?? []).find((x) => 'subId' in d && x.id === d.subId);
  const changeId = newId('u');
  const changed = (next: import('./types').Subscription): Effect => ({ type: 'subscription', next: { ...next, change: { id: changeId, at: now, before: sub ?? null } } });
  if (d.k === 'plan_new') {
    const effects: Effect[] = [];
    let cid: string;
    if ('customer' in d.who) cid = d.who.customer.id;
    else { const c: Customer = { id: newId('c'), name: d.who.name, aliases: [], createdAt: now }; effects.push({ type: 'customer', customer: c }); cid = c.id; }
    effects.push({ type: 'subscription', next: { ...d.sub, customerId: cid, change: { id: changeId, at: now, before: null } } });
    return done(state, say(lang, 'ok', `Started: ${whoName(d.who)}, ${d.sub.item}.`, `Shuru ho gaya: ${whoName(d.who)}, ${d.sub.item}.`, { savedIds: [changeId] }), effects);
  }
  if (!sub) return done(state, say(lang, 'error', 'That plan is not there any more.', 'Woh plan ab nahi hai.'));
  if (d.k === 'plan_pause') {
    const pause = { id: newId('p'), from: d.from, to: d.to, source, createdAt: now };
    return done(state, say(lang, 'ok', 'Saved. Those days will not be charged.', 'Save ho gaya. Un dinon ka paisa nahi lagega.', { savedIds: [pause.id] }), [{ type: 'pause', subscriptionId: sub.id, pause }]);
  }
  if (d.k === 'plan_stop') return done(state, say(lang, 'ok', `Stopped: ${sub.item}.`, `Band ho gaya: ${sub.item}.`, { savedIds: [changeId] }), [changed({ ...sub, stopped: true })]);
  if (d.k === 'plan_resume') {
    const tomorrow = dayStart(now) + 86400000;
    return done(state, say(lang, 'ok', `Starts again tomorrow: ${sub.item}.`, `Kal se phir shuru: ${sub.item}.`, { savedIds: [changeId] }), [changed({ ...sub, stopped: false, pauses: sub.pauses.filter((p) => p.to < tomorrow) })]);
  }
  // the bill: one khata entry, remembered on the plan so the same month is never billed twice
  const entry: LedgerEntry = { id: newId('e'), ts: now, customerId: sub.customerId, kind: 'credit', delta: d.amount, item: d.text, source, key: `${sub.id}:bill:${d.month}`, confirmed: { by: 'typed', at: now } };
  return done(state, say(lang, 'ok', `${formatINR(d.amount)} added to the khata.`, `${formatINR(d.amount)} khaate mein likh diye.`, { savedIds: [entry.id, changeId], share: sub.customerId }),
    [{ type: 'ledger', entry }, changed({ ...sub, billed: { ...(sub.billed ?? {}), [d.month]: entry.id } })]);
}

function monthIn(r: { n: Set<string> }, now: number): string {
  const names = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const d = new Date(now);
  const i = names.findIndex((m) => r.n.has(norm(m)) || r.n.has(norm(m.slice(0, 3))));
  if (i >= 0) { const y = i > d.getMonth() ? d.getFullYear() - 1 : d.getFullYear(); return `${y}-${String(i + 1).padStart(2, '0')}`; }
  if (r.n.has('pichle') || r.n.has('pichhle') || r.n.has('last')) { const p = new Date(d.getFullYear(), d.getMonth() - 1, 1); return `${p.getFullYear()}-${String(p.getMonth() + 1).padStart(2, '0')}`; }
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** "kal nahi" = tomorrow; "aaj nahi" = today; "3 din nahi" = 3 days from tomorrow (from today with "aaj se"). */
function skipSpan(r: { toks: Token[]; n: Set<string>; nums: NumberSpan[] }, now: number): { from: number; to: number } {
  const today = dayStart(now), DAYMS = 86400000;
  const n = r.nums.find((x) => UNIT_DAYS.has(r.toks[x.end]?.n ?? '') || /^(hafta|hafte|week|weeks)$/.test(r.toks[x.end]?.n ?? ''));
  const weeks = n && /^(hafta|hafte|week|weeks)$/.test(r.toks[n.end]?.n ?? '');
  const len = n ? Math.min(60, Math.max(1, Math.round(n.value * (weeks ? 7 : 1)))) : 1;
  const fromToday = r.n.has(norm('aaj')) || r.n.has('today') || (r.n.has('abhi') && !r.n.has('kal')) || (['aayi', 'aaya', 'aaye', 'aai', 'came'].some((w) => r.n.has(norm(w))) && !r.n.has('kal') && !r.n.has('parso'));
  const start = fromToday ? today : r.n.has('parso') ? today + 2 * DAYMS : today + DAYMS;
  return { from: start, to: start + (len - 1) * DAYMS + (DAYMS - 1) };
}
const dateText = (at: number) => new Date(at).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
