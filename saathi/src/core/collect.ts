// Collecting money, and the day's summary. Everything here is worked out from the same
// append-only ledger as the balances, so the numbers always agree with them.
import { balances, reversedIds } from './ledger';
import { paise } from './numbers';
import { Customer, LedgerEntry, PaymentMode, ShopData } from './types';

const DAY = 86400000;

/**
 * How long the customer has owed: the date of the oldest credit not yet paid off, counting
 * payments against the oldest credits first. null when they owe nothing.
 */
export function owingSince(ledger: LedgerEntry[], customerId: string): number | null {
  const gone = reversedIds(ledger);
  const open: { ts: number; left: number }[] = [];
  let spare = 0; // paid in advance
  const live = ledger.filter((e) => e.customerId === customerId && e.kind !== 'reversal' && !gone.has(e.id)).sort((a, b) => a.ts - b.ts);
  for (const e of live) {
    if (e.delta > 0) {
      const used = Math.min(spare, e.delta);
      spare = paise(spare - used);
      if (e.delta - used > 0) open.push({ ts: e.ts, left: paise(e.delta - used) });
    } else {
      let pay = -e.delta;
      while (pay > 0 && open.length) {
        const first = open[0];
        const take = Math.min(first.left, pay);
        first.left = paise(first.left - take);
        pay = paise(pay - take);
        if (first.left <= 0) open.shift();
      }
      spare = paise(spare + pay);
    }
  }
  return open.length ? open[0].ts : null;
}

export interface ToCollect { customer: Customer; owes: number; since: number; days: number }
/** Everybody who owes money: the longest owed first, then the most. */
export function collectionList(d: Pick<ShopData, 'customers' | 'ledger'>, now: number): ToCollect[] {
  const bal = balances(d.ledger);
  return d.customers
    .map((customer) => ({ customer, owes: bal.get(customer.id) ?? 0 }))
    .filter((x) => x.owes > 0)
    .map((x) => { const since = owingSince(d.ledger, x.customer.id) ?? now; return { ...x, since, days: Math.max(0, Math.floor((now - since) / DAY)) }; })
    .sort((a, b) => b.days - a.days || b.owes - a.owes);
}

export interface DaySummary {
  from: number; to: number;
  credit: number; creditCount: number;      // given on credit (new entries, reversed ones left out)
  collected: number; collectedCount: number; // paid in: payments and settlements (not "taken off")
  byMode: Record<PaymentMode | 'unsaid', number>;
  toCollect: number; owingCount: number; over30: number; // everybody, as of now
}

/** One day's money: what went out on credit, what came in and how, and what is still owed. */
export function daySummary(d: Pick<ShopData, 'customers' | 'ledger'>, day: number, now: number): DaySummary {
  const start = new Date(day); start.setHours(0, 0, 0, 0);
  const from = start.getTime(), to = from + DAY - 1;
  const gone = reversedIds(d.ledger);
  const people = new Set(d.customers.map((c) => c.id));
  const inDay = d.ledger.filter((e) => people.has(e.customerId) && e.ts >= from && e.ts <= to && e.kind !== 'reversal' && e.kind !== 'opening' && !gone.has(e.id));
  const credit = inDay.filter((e) => e.delta > 0);
  const paid = inDay.filter((e) => e.delta < 0 && !e.removed);
  const byMode: DaySummary['byMode'] = { cash: 0, upi: 0, card: 0, other: 0, unsaid: 0 };
  for (const e of paid) byMode[e.mode ?? 'unsaid'] = paise(byMode[e.mode ?? 'unsaid'] - e.delta);
  const list = collectionList(d, now);
  return {
    from, to,
    credit: paise(credit.reduce((s, e) => s + e.delta, 0)), creditCount: credit.length,
    collected: paise(-paid.reduce((s, e) => s + e.delta, 0)), collectedCount: paid.length, byMode,
    toCollect: paise(list.reduce((s, x) => s + x.owes, 0)), owingCount: list.length, over30: list.filter((x) => x.days > 30).length,
  };
}
