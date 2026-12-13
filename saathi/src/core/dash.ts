// Voice for every part of the dashboard, said the way people give commands:
// "add new order for Priya", "Priya ke order ka status", "kaunse orders pending hain",
// "cancel Priya's order", "book appointment for Priya tomorrow at 4", "aaj ke appointments",
// "Priya ka appointment parso shift karo", "kitne customers hain", "Priya ka address kya hai",
// "add a to-do call plumber", "add rice to shopping list", "din ka haal batao".
// Commands with a missing part ask for it, and the answer is read with the start in front.
import { markNames } from './phrases';
import { Booking, Customer, Job, Source } from './types';
import { EngineState, Result, step } from './engine';
import type { WorkCtx, WorkPending } from './work';
import { ask, done, say, workStep, yesNo, whenText } from './work';
import { findCustomerByName, shopTokens } from './interpret';
import { parseWhen } from './when';
import { placeText } from './place';
import { isOn, planCfg, tradeOf } from './trades';
import { titleCase, Token } from './text';

const DAY = 86400000;
const ORDER_EG: Record<string, string> = { tailor: 'blouse 450, Friday tak', bakery: 'chocolate cake 800, Saturday', laundry: '12 kapde press 120, kal tak', repair: 'screen badalna 1500, kal tak', tiffin: '50 thali 4000, Sunday', homeservice: 'AC service 600, kal' };
const orderEg = (ctx: WorkCtx) => ORDER_EG[ctx.profile?.trade ?? ''] ?? 'blouse 450, Friday tak';
const first = (c: Customer) => c.name.split(' ')[0];
const who = (c: Customer) => c.callName ?? c.name;
const dayStart = (at: number) => { const d = new Date(at); d.setHours(0, 0, 0, 0); return d.getTime(); };
const time = (at: number) => new Date(at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
const dateShort = (at: number) => new Date(at).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

interface Seen { t: string; toks: Token[]; customer?: Customer; nameIdx: Set<number> }
function look(text: string, ctx: WorkCtx): Seen {
  const toks = shopTokens(text, ctx, 'hi');
  const hit = findCustomerByName(toks, new Set(), ctx.customers);
  return {
    t: ` ${text.toLowerCase().replace(/[?!.,।']/g, ' ').replace(/\s+/g, ' ').trim()} `,
    toks,
    customer: hit?.match.status === 'resolved' ? hit.match.item : undefined,
    nameIdx: new Set(hit?.match.status === 'resolved' ? hit.idx : []),
  };
}

/** Run a rewritten sentence through the engines (orders and bookings first). */
function rewrite(state: EngineState, text: string, ctx: WorkCtx, source: Source): Result {
  const input = { kind: 'text' as const, text: markNames(text, ctx.customers), source, via: 'mic' as const };
  return workStep({ ...state, work: undefined }, input, ctx) ?? step({ ...state, work: undefined }, input, ctx);
}
/** Ask for the missing part; the answer comes back with `prefix` in front. */
export function askFor(state: EngineState, prefix: string, en: string, hi: string): Result {
  const r = done(state, say(state.lang, 'ask', en, hi));
  return { ...r, state: { ...r.state, prefix } };
}
const confirmCard = (state: EngineState, en: string, hi: string, effects: import('./engine').Effect[], okEn: string, okHi: string): Result => {
  const lang = state.lang;
  const w: WorkPending = { at: 'confirm', d: { k: 'effects', effects, ok: say(lang, 'ok', okEn, okHi), savedIds: [] }, card: say(lang, 'confirm', en, hi, { chips: yesNo(lang) }) };
  return ask(state, w);
};
/** The words left after taking out the command and the name. */
function rest(s: Seen, drop: RegExp): string {
  return s.toks.filter((x, i) => !s.nameIdx.has(i) && !drop.test(x.n) && !drop.test(x.raw)).map((x) => x.src || x.raw).join(' ').trim();
}

const Q = /\b(?:kitne|kitni|kitna|kaunse|kaun se|kaun kaun|kis kis|konse|which|how many|what|list|dikhao|batao|bolo|show|tell|pending|baaki|baki|due|hain|hai kya)\b/;
const DAYWORD: [RegExp, number, string, string][] = [[/\b(?:parso|day after tomorrow)\b/, 2, 'the day after tomorrow', 'parso'], [/\b(?:kal|tomorrow)\b/, 1, 'tomorrow', 'kal'], [/\b(?:aaj|today|abhi)\b/, 0, 'today', 'aaj']];

export function dashStep(state: EngineState, raw: string, ctx: WorkCtx, source: Source): Result | null {
  const lang = state.lang;
  const now = ctx.now?.getTime() ?? Date.now();
  const s = look(raw, ctx);
  const t = s.t;
  const tt = t.trim();
  if (!tt) return null;
  const c = s.customer;
  const jobsOn = isOn(ctx.profile, 'jobs'), bookingsOn = isOn(ctx.profile, 'bookings'), plansOn = isOn(ctx.profile, 'plans');
  const openJobs = (ctx.jobs ?? []).filter((j) => j.status === 'open');
  const upcoming = (ctx.bookings ?? []).filter((b) => b.status === 'booked' && b.at >= now - 3600000).sort((a, b) => a.at - b.at);
  const jobLine = (j: Job) => `${(ctx.customers.find((x) => x.id === j.customerId)?.name ?? '').split(' ')[0]}: ${j.title}${j.dueAt ? `, ${whenText(j.dueAt, !!j.hasTime, now, 'en')}` : ''} (${j.stages[j.stage] ?? ''})`;

  // ---- the day: "din ka haal batao", "kya urgent hai"
  if (/^(?:din ka haal|aaj ka haal|kya urgent hai|urgent kya hai|kya zaroori hai|zaroori kya hai|kya chal raha hai|what s urgent|whats urgent|what is urgent|anything urgent|meri day kaisi hai)\b/.test(tt)) return rewrite(state, 'aaj kya hai', ctx, source);

  // ---- customers: "kitne customers hain", "Priya ka address kya hai", "Priya ka address 302 Sai Residency hai"
  if (!c && /\b(?:kitne|kitna|how many|total)\b/.test(t) && /\b(?:customers?|grahak|grahakon|clients?|students?|members?|log)\b/.test(t)) {
    const n = ctx.customers.length;
    return done(state, say(lang, 'info', `You have ${n} ${n === 1 ? 'customer' : 'customers'}.`, `Aapke ${n} grahak hain.`, { openPage: 'people' }));
  }
  if (c && /\b(?:address|pata|addres|adress)\b|\bkahan (?:rehte|rehti|rahte|rahti)\b/.test(t)) {
    const m = t.match(/\b(?:address|pata|addres|adress)\b (?:hai |is |likho |save karo |:)?(.+?)(?: hai| likho| save karo| save| add karo| daalo)? $/);
    const val = m?.[1]?.trim().replace(/^(?:badlo|badal (?:do|dijiye)|change(?: karo| kar do)?(?: to)?|update(?: karo| kar do)?|naya|new|ab|now|to) /, '');
    if (val && /\d/.test(val) && !/\b(?:kya|batao|what)\b/.test(val)) {
      const [flat, ...more] = val.split(' ');
      const change = /\d/.test(flat) ? { flat: flat.toUpperCase(), building: more.length ? titleCase(more.join(' ')) : undefined } : { place: titleCase(val) };
      const shown = [change.flat, 'building' in change ? change.building : undefined, 'place' in change ? change.place : undefined].filter(Boolean).join(', ');
      return confirmCard(state, `Save ${who(c)}'s address: ${shown}?`, `${who(c)} ka address save karun: ${shown}?`, [{ type: 'customer_info', customerId: c.id, change }], `Saved ${who(c)}'s address.`, `${who(c)} ka address save ho gaya.`);
    }
    if (!ctx.locked) {
      const place = placeText(c);
      return done(state, place ? say(lang, 'info', `${who(c)}: ${place}.`, `${who(c)} ka address: ${place}.`, { navigate: c.id })
        : say(lang, 'info', `No address saved for ${who(c)}. Say "${first(c)} ka address" and then the flat and building.`, `${who(c)} ka address save nahi hai. Boliye "${first(c)} ka address" aur phir flat aur building.`));
    }
  }

  // ---- to-dos: "add a to-do call plumber", "new task: bank jaana"
  const todo = tt.match(/^(?:please )?(?:add|create|make|new|naya|nayi|set|put)(?: a| an| the| new| ek)* (?:to-?do|todo|task|kaam|reminder)(?: list)?(?: mein| me| to| for| that| about| ki| ka)?[:\s]+(.{3,})$/);
  if (todo) return step({ ...state, work: undefined }, { kind: 'todo', text: todo[1], source, customerId: c?.id }, ctx);

  // ---- buying list: "add rice to shopping list", "buying list mein aata daalo"
  if (/\b(?:shopping|buying|kharid|kharidne ki|mangane ki|order|saman|samaan|stock) ?list\b/.test(t) && /\b(?:add|daalo|dalo|daal do|likho|likh do|put|mein|me|to)\b/.test(t)) {
    const item = rest(s, /^(?:add|daalo|dalo|daal|do|likho|likh|put|mein|me|to|the|my|in|shopping|buying|kharid|kharidne|mangane|ki|ka|ke|order|saman|samaan|stock|list|please)$/);
    if (item) return rewrite(state, `${item} mangana hai`, ctx, source);
  }

  // ---- orders
  if (jobsOn && /\b(?:orders?|kaam|job|jobs)\b/.test(t) && /\border/.test(t)) {
    // "kaunse orders pending hain", "aaj kaunse orders dene hain", "kitne orders hain"
    if (!c && Q.test(t)) {
      const day = DAYWORD.find(([rx]) => rx.test(t));
      const list = day ? openJobs.filter((j) => j.dueAt !== undefined && dayStart(j.dueAt) <= dayStart(now) + day[1] * DAY) : openJobs;
      const ready = list.filter((j) => j.stage >= Math.max(0, j.stages.length - 2));
      if (!list.length) return done(state, say(lang, 'info', day ? `No orders due ${day[2]}.` : 'No open orders.', day ? `${day[3]} koi order dena nahi hai.` : 'Koi order baaki nahi hai.', { openPage: 'jobs' }));
      const lines = list.slice(0, 5).map(jobLine).join('; ') + (list.length > 5 ? ' …' : '');
      return done(state, say(lang, 'info', `${list.length} ${list.length === 1 ? 'order' : 'orders'}${day ? ` due by ${day[2]}` : ' open'}${ready.length ? `, ${ready.length} ready` : ''}: ${lines}.`, `${list.length} order${day ? ` ${day[3]} tak dene hain` : ' baaki hain'}${ready.length ? `, ${ready.length} ready` : ''}: ${lines}.`, { openPage: 'jobs' }));
    }
    if (c) {
      const mine = openJobs.filter((j) => j.customerId === c.id);
      // "Priya ke order ka status kya hai", "Priya ka order kab tak", "Priya ka order ready hai kya"
      if (/\b(?:status|kab|kya hua|kahan tak|kidhar|when|update|ready hai kya|ready hua kya|ban gaya kya)\b/.test(t)) {
        if (!mine.length) return done(state, say(lang, 'info', `${who(c)} has no open order.`, `${who(c)} ka koi order baaki nahi hai.`));
        const lines = mine.map((j) => `${j.title}: ${j.stages[j.stage]}${j.dueAt ? `, due ${whenText(j.dueAt, !!j.hasTime, now, 'en')}` : ''}`).join('; ');
        const linesHi = mine.map((j) => `${j.title}: ${j.stages[j.stage]}${j.dueAt ? `, ${whenText(j.dueAt, !!j.hasTime, now, 'hi')} tak` : ''}`).join('; ');
        return done(state, say(lang, 'info', `${who(c)}: ${lines}.`, `${who(c)}: ${linesHi}.`, { navigate: ctx.locked ? undefined : c.id }));
      }
      // "cancel Priya's order", "Priya ka order cancel karo"
      if (/\b(?:cancel|radd|nahi chahiye|mat banao|band karo|hata do|hatao|delete)\b/.test(t) && mine.length) {
        const j = mine[mine.length - 1];
        return confirmCard(state, `Cancel ${who(c)}'s order: ${j.title}?`, `${who(c)} ka order cancel karun: ${j.title}?`, [{ type: 'job_cancel', id: j.id, at: now }], `Cancelled: ${who(c)}'s ${j.title}.`, `Cancel ho gaya: ${who(c)} ka ${j.title}.`);
      }
      // "Priya ka order ready ho gaya": the order, never her appointment
      if (/\b(?:ready|taiyar|tayyar|tayar|ban gaya|ban gayi|complete)\b/.test(t) && mine.length && !/\b(?:kya|status)\b/.test(t)) return rewrite(state, `${first(c)} ka order ready`, ctx, source);
      // "Priya ka order kal tak dena hai": a day but no item, so ask what the order is and keep the day
      if (/\b(?:tak|dena|deni|dene|due|by)\b/.test(t) && !rest(s, /^(?:order|orders|ka|ke|ki|kal|aaj|parso|tak|dena|deni|dene|hai|hain|tomorrow|today|by|due|for|is|karna|chahiye|please)$/)) {
        const day = DAYWORD.find(([rx]) => rx.test(t));
        return askFor(state, `${first(c)} ka order${day ? ` ${day[3]} tak` : ''}`, `What is ${who(c)}'s order? Say it with the price, like "${orderEg(ctx).split(',')[0]}".`, `${who(c)} ka order kya hai? Daam ke saath boliye, jaise "${orderEg(ctx).split(',')[0]}".`);
      }
      // "add new order for Priya", "Priya ka naya order likho", "create order for Priya 2 shirts 300"
      if (/\b(?:add|create|make|new|naya|nayi|likho|likh|banao|book|daalo|dalo|lo|le lo)\b/.test(t)) {
        const what = rest(s, /^(?:add|create|make|new|naya|nayi|ek|an?|the|order|orders|for|ke|ka|ki|liye|likho|likh|lo|le|banao|book|daalo|dalo|karo|kar|do|please|customer|hai)$/);
        if (!what) return askFor(state, `${first(c)} ka order`, `What is ${who(c)}'s order? Say it with the price and day, like "${orderEg(ctx)}".`, `${who(c)} ka order kya hai? Daam aur din ke saath boliye, jaise "${orderEg(ctx)}".`);
        return rewrite(state, `${first(c)} ka order ${what}`, ctx, source);
      }
    }
  }

  // ---- appointments
  if (bookingsOn && /\b(?:appointments?|bookings?|slot|visit|visits|class|classes|fitting)\b/.test(t)) {
    // "aaj ke appointments", "kal kitne appointments hain"
    if (!c && (Q.test(t) || DAYWORD.some(([rx]) => rx.test(t))) && !/\b(?:book|add|create|new|naya|nayi)\b/.test(t)) {
      const day = DAYWORD.find(([rx]) => rx.test(t)) ?? DAYWORD[2];
      const from = dayStart(now) + day[1] * DAY;
      const list = (ctx.bookings ?? []).filter((b) => b.status === 'booked' && b.at >= from && b.at < from + DAY).sort((a, b) => a.at - b.at);
      const name = (b: Booking) => b.who ?? (ctx.customers.find((x) => x.id === b.customerId)?.name ?? '').split(' ')[0];
      if (!list.length) return done(state, say(lang, 'info', `No appointments ${day[2]}.`, `${day[3]} koi appointment nahi hai.`, { openPage: 'bookings' }));
      const lines = list.slice(0, 6).map((b) => `${time(b.at)} ${name(b)}, ${b.service}`).join('; ') + (list.length > 6 ? ' …' : '');
      return done(state, say(lang, 'info', `${list.length} ${list.length === 1 ? 'appointment' : 'appointments'} ${day[2]}: ${lines}.`, `${day[3]} ${list.length} appointment: ${lines}.`, { openPage: 'bookings' }));
    }
    if (c) {
      const next = upcoming.find((b) => b.customerId === c.id);
      // "Priya ka appointment parso shift karo", "move Priya's appointment to Friday 3 pm"
      if (/\b(?:shift|move|badlo|badal|reschedule|postpone|aage|pre ?pone|change)\b/.test(t)) {
        if (!next) return done(state, say(lang, 'info', `${who(c)} has no upcoming appointment.`, `${who(c)} ka koi appointment nahi hai.`));
        const w = parseWhen(s.toks, new Date(now));
        if (!w) return askFor(state, `${first(c)} ka appointment shift karo`, `Move ${who(c)}'s ${time(next.at)} ${next.service} to when?`, `${who(c)} ka ${time(next.at)} ka ${next.service} kab karun?`);
        const at = w.hasTime ? w.at : (() => { const d = new Date(w.at), o = new Date(next.at); d.setHours(o.getHours(), o.getMinutes(), 0, 0); return d.getTime(); })();
        const en = whenText(at, true, now, 'en'), hi = whenText(at, true, now, 'hi');
        return confirmCard(state, `Move ${who(c)}'s ${next.service} to ${en}?`, `${who(c)} ka ${next.service} ${hi} kar dun?`, [{ type: 'booking_move', id: next.id, at }], `Moved to ${en}.`, `${hi} kar diya.`);
      }
      // "book appointment for Priya tomorrow at 4", "add new booking for Priya"
      if (/\b(?:book|add|create|new|naya|nayi|fix|set|lagao|laga do|karo)\b/.test(t) && !/\b(?:cancel|radd)\b/.test(t)) {
        const what = rest(s, /^(?:book|booked|add|create|new|naya|nayi|ek|an?|the|appointment|appointments|booking|slot|for|ke|ka|ki|liye|fix|set|lagao|laga|do|karo|kar|please|customer|hai|ko)$/);
        const w = what ? parseWhen(shopTokens(what, ctx, 'hi'), new Date(now)) : null;
        if (!w) return askFor(state, first(c), `When is ${who(c)}'s appointment? Say the day and time, like "kal 4 baje".`, `${who(c)} ka appointment kab hai? Din aur time boliye, jaise "kal 4 baje".`);
        return rewrite(state, `${first(c)} ${what}`, ctx, source);
      }
    }
  }

  // ---- regular plans
  if (plansOn) {
    // "aaj kitne deliveries hain", "aaj kitne tiffin dene hain"
    if (!c && /\b(?:kitne|kitni|kitna|how many|kaun kaun|kis kis)\b/.test(t) && /\b(?:deliver(?:y|ies)|tiffins?|dabba|dabbe|doodh|milk|plans?|akhbaar|paper|bottles?)\b/.test(t)) return rewrite(state, 'aaj kya hai', ctx, source);
    if (c) {
      const has = (ctx.subscriptions ?? []).some((x) => x.customerId === c.id && !x.stopped);
      // "start daily plan for Sunita 90 rupees": say it the way plans are written, "Sunita roz akhbaar 90 rupay"
      const amt = t.match(/\b(\d{2,6})\b/);
      if (amt && /\b(?:start|shuru|add|create|new|naya|nayi|begin|chalu)\b/.test(t) && /\b(?:plan|subscription)\b/.test(t)) {
        const monthly = /\b(?:monthly|month|mahina|mahine|mahinewala)\b/.test(t);
        const said = rest(s, /^(?:start|shuru|add|create|new|naya|nayi|begin|chalu|karo|kar|do|a|an|the|ek|for|ke|ka|ki|liye|ko|plan|plans|subscription|daily|roz|rozana|har|din|every|day|monthly|month|mahina|mahine|rupees?|rupay|rupaye|rs|please|hai|of|\d+)$/);
        const counts = new Map<string, number>();
        for (const x of ctx.subscriptions ?? []) counts.set(x.item, (counts.get(x.item) ?? 0) + 1);
        const common = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
        const item = said || common || planCfg(tradeOf(ctx.profile?.trade)).one.replace(/\s*plan$/i, '') || 'plan';
        // kirana and dairy read "roz doodh 90" as credit unless the word plan is there
        return rewrite(state, `${first(c)} ${monthly ? 'har mahine' : 'roz'} ${item.toLowerCase()} plan ${amt[1]} rupay`, ctx, source);
      }
      // "Sunita ka plan band karo" for somebody with no plan
      if (!has && /\b(?:plan|tiffin|subscription)\b/.test(t) && /\b(?:band|stop|shuru|resume|bill|chalu|pause)\b/.test(t)) {
        return done(state, say(lang, 'info', `${who(c)} has no plan. To start one, say it with the price, like "${first(c)} roz lunch tiffin 90 rupay".`, `${who(c)} ka koi plan nahi hai. Shuru karne ke liye daam ke saath boliye, jaise "${first(c)} roz lunch tiffin 90 rupay".`));
      }
      // "Sunita ka kal band", "Sunita ko aaj nahi chahiye" for somebody with no plan: there is nothing to skip
      if (!has && !/\d/.test(t) && DAYWORD.some(([rx]) => rx.test(t)) && /\b(?:band|nahi chahiye|nahi chahie|nahi chaiye|mat dena|mat bhejna|mat bhejo|skip|chhutti|nahi lenge|nahi lega|nahi legi)\b/.test(t) && !/\border\b/.test(t)) {
        return done(state, say(lang, 'info', `${who(c)} has no plan, so there is no delivery to skip. To start one, say it with the price, like "${first(c)} ${planEg(ctx)}".`, `${who(c)} ka koi plan nahi hai, isliye chhutti likhne ko kuch nahi. Shuru karne ke liye daam ke saath boliye, jaise "${first(c)} ${planEg(ctx)}".`));
      }
      // "add new plan for Priya"
      if (/\b(?:add|create|start|new|naya|nayi|shuru)\b/.test(t) && /\bplan\b/.test(t) && !/\d/.test(t) && !has) {
        return askFor(state, first(c), `What plan for ${who(c)}, and the price? Like "roz lunch tiffin 90 rupay".`, `${who(c)} ka kaunsa plan, aur kitne ka? Jaise "roz lunch tiffin 90 rupay".`);
      }
    }
  }
  return null;
}

/** "roz lunch tiffin 90 rupay plan": an example plan in this shop's own words. */
function planEg(ctx: WorkCtx): string {
  const sub = (ctx.subscriptions ?? []).find((x) => x.rate);
  if (sub) return `${(sub.repeat ?? 'daily') === 'monthly' ? 'har mahine' : 'roz'} ${sub.item.toLowerCase()} ${sub.rate} rupay plan`;
  const sv = tradeOf(ctx.profile?.trade).services.find((x) => x.price && !x.minutes);
  if (sv) return `roz ${sv.name.toLowerCase()} ${sv.price} rupay plan`;
  return `roz ${planCfg(tradeOf(ctx.profile?.trade)).one.replace(/\s*plan$/i, '').toLowerCase()} 100 rupay plan`;
}

/** The answer to a follow-up question, with the start of the command in front. */
export function withPrefix(state: EngineState, text: string): { state: EngineState; text: string } | null {
  if (!state.prefix) return null;
  const clean = { ...state, prefix: undefined };
  if (/^(?:nahi|nahin|no|cancel|chhodo|chodo|rehne do|rahne do|kuch nahi|stop|band karo)\b/i.test(text.trim())) return { state: clean, text: '' };
  return { state: clean, text: `${state.prefix} ${text}` };
}
