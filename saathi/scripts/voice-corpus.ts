// A large generated set of spoken sentences, run against every sample business.
// npx tsx saathi/scripts/voice-corpus.ts [--fails] [--cat=pay] [--trade=salon]
// Each case says what must end up saved (or asked, or answered) after the owner says "haan".
import { sample, chat } from './probe';
import { TRADES, TradeId } from '../src/core/trades';
import { readyStage } from '../src/core/work';
import { Effect } from '../src/core/engine';
import { ShopData } from '../src/core/types';

export type Want =
  | { k: 'credit' | 'pay'; who: string; amt: number }
  | { k: 'ready' | 'given' | 'job' | 'booking' | 'came' | 'noshow' | 'cancel'; who: string }
  | { k: 'task' }
  | { k: 'info' }      // an answer, nothing saved
  | { k: 'ask' }       // a question back (which one? whose?), nothing saved yet
  | { k: 'none' }      // nothing saved, and not "I didn't get that"
  | { k: 'helpful' };  // anything but "I didn't get that"
export interface Case { trade: TradeId; cat: string; say: string[]; want: Want }

const AMTS: [string, number][] = [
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

export function corpus(): Case[] {
  const out: Case[] = [];
  for (const t of TRADES) {
    const s = sample(t.id);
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
        out.push({ trade: t.id, cat: 'newjob', say: [tpl.replace('{n}', first(c.name)).replace('{s}', (sv?.name ?? 'order').toLowerCase()).replace('{p}', p).replace('{v}', String(Math.min(100, Math.floor(Number(p) / 4))))], want: { k: 'job', who: c.name } });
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
    // a new sentence instead of yes: the new one wins
    { const c = pick(people, 1), d = pick(people, 2); out.push({ trade: t.id, cat: 'switch', say: [`${first(c.name)} ke 200 likho`, `${first(d.name)} ne 300 diye`], want: { k: 'pay', who: d.name, amt: 300 } }); }
    if (t.modules.includes('jobs')) for (const q of INFO_JOBS) out.push({ trade: t.id, cat: 'query', say: [q], want: { k: 'info' } });
  }
  return out;
}

// ---------------------------------------------------------------- running and judging
export interface Ran { c: Case; ok: boolean; why: string; turns: number; log: string[] }
const DIDNT = /didn't get|samajh nahi/i;

export function run(c: Case): Ran {
  let s = sample(c.trade);
  const before = s;
  const log: string[] = [];
  let r = chat(s, c.say);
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
    r = chat(before, lines);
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
  const res = cases.map(run);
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
