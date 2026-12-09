// Append-only ledger helpers. Nothing here ever removes or edits an entry:
// undo appends a reversal, "clear" appends a settlement.
import { LedgerEntry, Source } from './types';
import { paise } from './numbers';

let counter = 0;
export const newId = (prefix: string) =>
  `${prefix}${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export function balanceOf(ledger: LedgerEntry[], customerId: string): number {
  let sum = 0;
  for (const e of ledger) if (e.customerId === customerId) sum += e.delta;
  return paise(sum);
}

export function balances(ledger: LedgerEntry[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const e of ledger) m.set(e.customerId, paise((m.get(e.customerId) ?? 0) + e.delta));
  return m;
}

/** Largest single entry (absolute) for a customer, used for the "badi raqam" check. */
export function largestEntry(ledger: LedgerEntry[], customerId: string): number {
  return ledger
    .filter((e) => e.customerId === customerId && e.kind !== 'reversal')
    .reduce((m, e) => Math.max(m, Math.abs(e.delta)), 0);
}

/** Ids of all reversed entries: use this instead of isReversed() inside loops. */
export const reversedIds = (ledger: LedgerEntry[]) => new Set(ledger.map((e) => e.reversesId).filter(Boolean) as string[]);

export function isReversed(ledger: LedgerEntry[], id: string): boolean {
  return ledger.some((e) => e.reversesId === id);
}

export function reversalFor(entry: LedgerEntry, source: Source): LedgerEntry {
  return {
    id: newId('r'),
    ts: Date.now(),
    customerId: entry.customerId,
    kind: 'reversal',
    delta: -entry.delta,
    item: entry.item,
    source,
    reversesId: entry.id,
  };
}

/** Message key for one entry. "Taken off" is stored as a payment so that older versions can still read it. */
export const kindKey = (e: Pick<LedgerEntry, 'kind' | 'removed'>) => (e.removed ? 'kRemoved' : KIND_KEY[e.kind]);

/** Message key for each kind of entry (see lang/messages.ts). */
export const KIND_KEY: Record<LedgerEntry['kind'], string> = {
  opening: 'kOpening', credit: 'kCredit', payment: 'kPayment', settlement: 'kSettlement', reversal: 'kReversal',
};
