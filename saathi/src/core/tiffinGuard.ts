// Sentences that look like a saved fact and are not one ("has not paid yet", "did Neha pay 500?", "not ready yet",
// "will deliver at 1"), and those that hold two facts at once. Nothing here saves anything without the card.
import { Effect, EngineState, Result } from './engine';
import { balanceOf, newId } from './ledger';
import { formatINR } from './numbers';
import { addDays, boardOf, dateText, dayStart, earnedIn, Meal, pendingDues, STAGE } from './tiffin';
import { card, first, Heard, info, listOf, priceIn } from './tiffinTalk';
import { chipOf } from './tiffinTalk';
import { Customer, Source } from './types';
import { WorkCtx } from './work';

const PAID = /\b(?:diy[ae]|di|de diy\w*|mil[ae]|paid|gave|jama|transfer\w*|liy[ae])\b/;
const NOTPAID = /\b(?:nahi|nahin|nai|not|never|hasn't|hasnt|didn't|didnt|haven't|havent)\b (?:\w+ )?(?:diy[ae]|di|mil[ae]|paid|pay|gave|give|ay[ae]|kiy[ae])\b|\b(?:diy[ae]|mil[ae]|ay[ae]) (?:nahi|nahin)\b/;
const modeIn = (t: string) => (/\b(?:upi|gpay|google|phonepe|paytm|online|transfer\w*)\b/.test(t) ? 'upi' as const : /\b(?:cash|nakad\w*)\b/.test(t) ? 'cash' as const : undefined);
/** "kal Neha ne 600 diye the": the day the money came. */
const paidOn = (t: string, now: number) => { const n = /\bday before yesterday\b|\bparso\w*\b/.test(t) ? 2 : /\b(?:kal|yesterday)\b/.test(t) ? 1 : 0; return n ? addDays(now, -n) + 18 * 3600000 : undefined; };

interface Part { c: Customer; amt: number; mode?: 'upi' | 'cash'; ts?: number }
export function paidCard(state: EngineState, ctx: WorkCtx, h: Heard, parts: Part[], source: Source): Result {
  const ids = parts.map(() => newId('e')), how = (p: Part) => (p.mode ? ` by ${p.mode === 'upi' ? 'UPI' : 'cash'}` : '');
  const effects: Effect[] = parts.map((p, i) => ({ type: 'ledger', entry: { id: ids[i], ts: p.ts ?? h.now, customerId: p.c.id, kind: 'payment', delta: -p.amt, mode: p.mode, source, heard: h.text, key: newId('k'), confirmed: { by: 'mic', at: h.now } } }));
  const f = (n: number) => (n < 0 ? `${formatINR(-n)} advance` : formatINR(n)), day = (p: Part) => (p.ts ? ` on ${dateText(p.ts)}` : ''), dayHi = (p: Part) => (p.ts ? `${dateText(p.ts)} ko ` : '');
  const en = listOf(parts.map((p) => `${parts.length > 1 ? first(p.c) : p.c.name} paid ${formatINR(p.amt)}${how(p)}${day(p)}`)), hi = listOf(parts.map((p) => `${parts.length > 1 ? first(p.c) : p.c.name} ne ${dayHi(p)}${formatINR(p.amt)}${p.mode ? ` ${p.mode === 'upi' ? 'UPI se' : 'cash'}` : ''} diye`), 'aur');
  return card(state, `${en}. Correct?`, `${hi}. Sahi hai?`, effects, [`Saved: ${en}.`, `Likh liya: ${hi}.`], parts.flatMap((p) => { const o = balanceOf(ctx.ledger, p.c.id); return [{ label: `${first(p.c)} owes`, from: f(o), to: f(o - p.amt) }, ...(p.ts ? [{ label: 'Paid on', to: dateText(p.ts) }] : [])]; }), ids);
}

/** Money sentences that must not become a payment, and payments with a day, or with two people. */
export function moneyFirst(state: EngineState, ctx: WorkCtx, h: Heard, source: Source): Result | null {
  const { t } = h, said = priceIn(t); if (!h.people.length || !said || h.meal.length || /\b(?:tif+in|khana|food|meal|plan|subscription|udhar\w*|likh\w*|jod\w*|add|wapas|back|refund\w*)\b/.test(t)) return null;
  const c = h.people[0], amt = formatINR(said.rate), owes = balanceOf(ctx.ledger, c.id), due = owes > 0 ? `${first(c)} owes ${formatINR(owes)}.` : `${first(c)} owes nothing.`, dueHi = owes > 0 ? `${first(c)} ke ${formatINR(owes)} baaki hain.` : `${first(c)} ka kuch baaki nahi.`;
  const single = h.people.length === 1, paid = PAID.test(t) || /\bpay\b/.test(t);
  if (single && (paid || /^ kya /.test(t)) && (/\?\s*$/.test(h.text) || /^ (?:kya|did|has|have|is|was|when) /.test(t) || /\bkab\b/.test(t) || / kya(?: (?:hai|ha|han|na|ji))? $/.test(t))) {
    const gone = new Set(ctx.ledger.map((e) => e.reversesId)), last = ctx.ledger.filter((e) => e.customerId === c.id && e.kind === 'payment' && !e.removed && !gone.has(e.id)).sort((a, b) => b.ts - a.ts)[0];
    return info(state, last ? `${first(c)} last paid ${formatINR(-last.delta)} on ${dateText(last.ts)}. ${due}` : `No payment from ${first(c)} yet. ${due}`, last ? `${first(c)} ne pichhli baar ${dateText(last.ts)} ko ${formatINR(-last.delta)} diye. ${dueHi}` : `${first(c)} ka koi payment nahi aaya. ${dueHi}`);
  }
  if (single && NOTPAID.test(t) && !/\b\d+ (?:nahi|nahin|not) \d+\b/.test(t)) return info(state, `Okay, ${amt} is not marked as paid. ${due}`, `Theek hai, ${amt} nahi mile. ${dueHi}`);
  if (single && (/\bko (?:bol\w*|bata\w*|keh\w*)\b.*\b(?:den[aei]|deg[ai]|de (?:do|de))\b/.test(t) || /\bden[ae] ka (?:bol\w*|keh\w*|kah\w*|wada|vada)\b/.test(t) || /\b(?:dene wal\w*|len[ae] (?:baki |abhi )?hai\w*|will (?:pay|give)|going to (?:pay|give))\b/.test(t))) {
    return info(state, `Nothing is marked as paid: ${amt} is still to come. ${due}`, `Abhi kuch nahi likha: ${amt} aana baaki hai. ${dueHi}`, { chips: [chipOf('Remind me tomorrow', `kal ${c.name} se paise lene ki yaad dilana`)] });
  }
  // "Rohit bola 500 dega next week": a promise is a to-do, and only after a yes
  if (single && !paid && /\b(?:deg[ai]|deng[ei])\b/.test(t) && !/\b(?:nahi|nahin|not|agar)\b/.test(t)) {
    const at = dayStart(h.w.from ?? addDays(h.now, 1)), id = newId('t'), text = `Collect ${amt} from ${c.name}`;
    return card(state, `${first(c)} will pay ${amt}. Remind you on ${dateText(at)}? Nothing is marked as paid.`, `${first(c)} ${amt} denge. ${dateText(at)} ko yaad dila dein? Abhi paisa likha nahi gaya.`, [{ type: 'task', task: { id, kind: 'reminder', text, customerId: c.id, dueAt: at, collect: said.rate, createdAt: h.now, status: 'open', source, heard: h.text } }], [`To-do added: ${text}, ${dateText(at)}.`, `To-do likh diya: ${text}, ${dateText(at)}.`], [], [id]);
  }
  if ((paid || (/\b(?:agar|if)\b/.test(t) && /\b(?:d[ei]|pay)\b/.test(t))) && /\b(?:socha|shayad|agar|if|maybe|perhaps|lagta|thought|think)\b/.test(t)) return info(state, `Nothing saved, as it is not certain. When ${first(c)} has paid, say "${first(c)} ne ${said.rate} diye". ${due}`, `Pakka nahi hai, isliye kuch nahi likha. Pakka ho toh boliye "${first(c)} ne ${said.rate} diye". ${dueHi}`);
  if (!paid || NOTPAID.test(t) || /\b(?:deg[ai]|deng\w*|nahi|nahin|not)\b/.test(t) || !/\b(?:ne|se|from|paid|gave)\b/.test(t)) return null;
  const limit = (ctx as { settings?: { bigAmount?: number } }).settings?.bigAmount ?? 2000;
  if (!single) {
    // "Neha ne 300 aur Vikram ne 200 diye"
    const parts: Part[] = [];
    for (const seg of t.split(/ (?:aur|and) /)) {
      const who = h.people.filter((x) => new RegExp(`\\b${first(x).toLowerCase()}\\b`).test(seg)), n = [...seg.matchAll(/\b\d+\b/g)].map((m) => +m[0]);
      if (who.length !== 1 || n.length !== 1 || n[0] <= 0 || parts.some((p) => p.c.id === who[0].id)) return null;
      parts.push({ c: who[0], amt: n[0], mode: modeIn(seg), ts: paidOn(t, h.now) });
    }
    return parts.length === h.people.length && parts.every((p) => p.amt < limit) ? paidCard(state, ctx, h, parts, source) : null;
  }
  const ts = paidOn(t, h.now), mode = modeIn(t), sums = t.match(/\b\d+\b/g) ?? [];
  return sums.length === 1 && said.rate < limit && (ts || mode) ? paidCard(state, ctx, h, [{ c, amt: said.rate, mode, ts }], source) : null;
}

/** "Neha ka lunch deliver ho gaya aur usne 500 diye": the meal and the money on one card. */
export function bothFacts(state: EngineState, ctx: WorkCtx, h: Heard, source: Source, read: (text: string) => Result | null): Result | null {
  if (h.people.length !== 1 || !/\b\d{2,5}\b/.test(h.t) || /\?/.test(h.text)) return null;
  const c = h.people[0], bits = h.text.split(/\s*,\s*|\s+(?:aur|and)\s+/i).filter(Boolean); if (bits.length !== 2) return null;
  const MEALS = /\b(?:lunch|din+er|tif+in|khana|food|dab+a|chh?ut+i|skip|pause)\b/i, isPay = (x: string) => /\b\d{2,5}\b/.test(x) && PAID.test(` ${x.toLowerCase()} `) && !MEALS.test(x) && !/\b(?:nahi|nahin|not|dega|degi|per|roz)\b/i.test(x);
  const i = bits.findIndex(isPay); if (i < 0 || isPay(bits[1 - i]) || !MEALS.test(bits[1 - i])) return null;
  const rest = bits[1 - i], has = new RegExp(`\\b${first(c)}\\b`, 'i').test(rest), amt = +/\b(\d{2,5})\b/.exec(bits[i])![1];
  const r = read(has ? rest : `${c.name} ${rest.replace(/\b(?:use|usko|uska|unka|unko|him|her)\b/gi, '').trim()}`), w = r?.state.work;
  if (!r || w?.at !== 'confirm' || w.d.k !== 'effects') return null;
  const p = paidCard(state, ctx, h, [{ c, amt, mode: modeIn(` ${bits[i].toLowerCase()} `), ts: paidOn(` ${bits[i].toLowerCase()} `, h.now) }], source), pw = p.state.work;
  if (pw?.at !== 'confirm' || pw.d.k !== 'effects') return null;
  const money = `${first(c)} paid ${formatINR(amt)}`, moneyHi = `${first(c)} ne ${formatINR(amt)} diye`;
  return card(state, `${w.card.en.replace(/\s*Correct\?$/, '')} And ${money}. Save both?`, `${w.card.text.replace(/\s*Sahi hai\?$/, '')} Aur ${moneyHi}. Dono likh dein?`, [...w.d.effects, ...pw.d.effects], [`${w.d.ok.en} ${money}.`, `${w.d.ok.text} ${moneyHi}.`],
    [...(w.card.changes ?? []).filter((x) => !/ owes$/.test(x.label)), { label: 'Payment', to: `${formatINR(amt)}${modeIn(` ${bits[i].toLowerCase()} `) ? ` ${modeIn(` ${bits[i].toLowerCase()} `)}` : ''}` }], [...w.d.savedIds, ...pw.d.savedIds]);
}

/** "abhi ready nahi", "will deliver at 1": where it stands now, and nothing is marked. */
export function notYet(state: EngineState, ctx: WorkCtx, h: Heard): Result {
  const ids = new Set(h.people.map((c) => c.id)), rows = boardOf(ctx, h.now).meals.flatMap((g) => g.rows).filter((r) => (!ids.size || ids.has(r.customer.id)) && (!h.meal.length || h.meal.includes(r.meal)));
  const who = listOf(h.people.map(first)) || 'it', s = rows.length && ids.size ? rows.map((r) => `${first(r.customer)}, ${r.meal}: ${STAGE[r.status].toLowerCase()}`).join('; ') : '';
  return info(state, `Okay, nothing is marked yet.${s ? ` ${s}.` : ''} Say "${who === 'it' ? 'lunch' : `${who} ka ${h.meal[0] ?? 'tiffin'}`} deliver ho gaya" when it is done.`, `Theek hai, abhi kuch nahi likha.${s ? ` ${s}.` : ''} Pahunch jaye toh bata dijiye.`);
}

const MONTH = ['january|jan', 'february|feb', 'march', 'april|apr', 'may', 'june', 'july', 'august|aug', 'september|sept|sep', 'october|oct', 'november|nov', 'december|dec'];
/** A time that is over: "kal … gaye", "pichhle mahine", "november mein". */
export function pastIn(t: string, now: number): { from: number; to: number; en: string; hi: string } | undefined {
  const today = dayStart(now), d = new Date(today), last = /\b(?:pic+h+l[aei]|last|gay[ae] (?=mahin|haft)|previous)\b/.test(t);
  if (last && /\b(?:mahin\w*|month)\b/.test(t)) return { from: new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime(), to: new Date(d.getFullYear(), d.getMonth(), 1).getTime() - 1, en: 'Last month', hi: 'Pichhle mahine' };
  if (last && /\b(?:haft\w*|week)\b/.test(t)) { const mon = addDays(today, -((d.getDay() + 6) % 7)); return { from: addDays(mon, -7), to: mon - 1, en: 'Last week', hi: 'Pichhle hafte' }; }
  const m = MONTH.findIndex((x) => new RegExp(`\\b(?:${x})\\b(?= (?:mein|me|mai|ka|ki|ke)\\b)|\\bin (?:${x})\\b`).test(t));
  if (m >= 0 && !/\b\d{1,2} (?:tarikh )?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/.test(t)) { const y = m > d.getMonth() ? d.getFullYear() - 1 : d.getFullYear(), name = MONTH[m].split('|')[0], N = name[0].toUpperCase() + name.slice(1); return { from: new Date(y, m, 1).getTime(), to: Math.min(now, new Date(y, m + 1, 1).getTime() - 1), en: N, hi: N }; }
  const over = /\b(?:gay[aei]|gai|the|tha|thi|ay[aei]|ayi|hu[aei]|mil[aei]|diy[ae]|bhej[ae]|ban[ae] the|kamay[ae]|kama[ei]|did|went|delivered|were|earned|received)\b/.test(t) && !/\b(?:jay\w*|jan[ae]|hoga|honge|karn[aei]|hain? kal)\b/.test(t);
  if (/\byesterday\b/.test(t) || (over && /\bkal\b/.test(t))) return { from: addDays(today, -1), to: today - 1, en: 'Yesterday', hi: 'Kal' };
  if (over && /\bparso\w*\b/.test(t)) return { from: addDays(today, -2), to: addDays(today, -1) - 1, en: dateText(addDays(today, -2)), hi: 'Parso' };
  return undefined;
}
/** What went out, what it was worth and what came in, in a time that is over. */
export function pastTotals(state: EngineState, ctx: WorkCtx, h: Heard, p: NonNullable<ReturnType<typeof pastIn>>, money: boolean): Result {
  const oneDay = p.to - p.from <= 90000000, e = earnedIn(ctx as never, p), dues = pendingDues(ctx);
  if (!money && oneDay) {
    const rows = boardOf(ctx, p.from).meals.filter((g) => !h.meal.length || h.meal.includes(g.meal)).flatMap((g) => g.rows), done = rows.filter((r) => r.status === 'done'), left = rows.filter((r) => r.status !== 'done');
    const n = done.reduce((x, r) => x + r.qty, 0), by = (['breakfast', 'lunch', 'dinner'] as Meal[]).map((m) => [m, done.filter((r) => r.meal === m).reduce((x, r) => x + r.qty, 0)] as const).filter((x) => x[1]), worth = done.reduce((x, r) => x + r.qty * (r.sub.rate ?? 0), 0), open = listOf([...new Set(left.map((r) => `${first(r.customer)} (${r.meal})`))]);
    return info(state, `${p.en}: ${n} delivered, worth ${formatINR(worth)}.${open ? ` Not marked delivered: ${open}.` : ' Every meal was delivered.'}`, `${p.hi}: ${n} tiffin gaye, ${formatINR(worth)} ke.${open ? ` Delivered nahi likha: ${open}.` : ' Sab pahunch gaye.'}`, { changes: by.map(([m, x]) => ({ label: m[0].toUpperCase() + m.slice(1), to: String(x) })) });
  }
  return info(state, `${p.en}: ${e.meals} meals delivered, ${formatINR(e.worth)} earned, ${formatINR(e.received)} received.`, `${p.hi}: ${e.meals} tiffin diye, ${formatINR(e.worth)} ke, aur ${formatINR(e.received)} mile.`, {
    changes: [{ label: 'Meals delivered', to: String(e.meals) }, { label: 'Worth', to: formatINR(e.worth) }, { label: 'Money received', to: formatINR(e.received) }, { label: 'Still to collect now', to: `${formatINR(dues.total)} from ${dues.list.length}` }],
  });
}
