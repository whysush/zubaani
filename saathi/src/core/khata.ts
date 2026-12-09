// The khata beyond single entries: how money was paid, entries in a period, UPI links,
// and exports. Every total here uses the same append-only ledger as the rest of the app.
import { balanceOf, reversedIds } from './ledger';
import { formatINR, paise } from './numbers';
import { norm, Token } from './text';
import { Customer, LedgerEntry, PaymentMode, ShopData } from './types';

const set = (s: string) => new Set(s.split(/\s+/).filter(Boolean).map(norm));

// ---------------- how it was paid ----------------
const UPI = set('upi gpay googlepay phonepe phonpe paytm bhim online qr scanner scan netbanking neft imps transfer');
const CASH = set('cash nakad naqad nagad nakit kash');

/** "UPI se", "GPay pe", "cash mein", "card se": the token indexes, and the mode they name. */
export function paymentMode(tokens: Token[]): { mode: PaymentMode; idx: number[] } | null {
  const idx: number[] = [];
  let mode: PaymentMode | null = null;
  tokens.forEach((t, i) => {
    const two = `${t.n}${tokens[i + 1]?.n ?? ''}`; // "google pay", "phone pe"
    const m: PaymentMode | null = UPI.has(t.n) || two === 'googlepay' || two === 'phonepe' ? 'upi' : CASH.has(t.n) ? 'cash' : t.n === 'card' ? 'card' : null;
    if (!m) return;
    if (mode && mode !== m) mode = 'other'; // "half cash, half UPI": the shopkeeper says which on the card
    else mode = m;
    idx.push(i);
    if (two === 'googlepay' || two === 'phonepe') idx.push(i + 1);
  });
  return mode ? { mode, idx } : null;
}

// ---------------- periods ----------------
export interface Period { from: number; to: number; key: 'today' | 'yesterday' | 'thisWeek' | 'lastWeek' | 'thisMonth' | 'lastMonth' | 'days' | 'month'; n?: number; month?: number }

const day0 = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const DAY = 86400000;
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MONTH = new Map<string, number>();
MONTHS.forEach((m, i) => { MONTH.set(norm(m), i); MONTH.set(norm(m.slice(0, 3)), i); });
for (const [w, i] of [['janvari', 0], ['farvari', 1], ['march', 2], ['aprail', 3], ['mai', 4], ['jun', 5], ['julai', 6], ['agast', 7], ['sitambar', 8], ['aktubar', 9], ['navambar', 10], ['disambar', 11]] as const) MONTH.set(norm(w), i);

const THIS = set('is this ye yeh iss current');
const LAST = set('pichle pichhle pichla pichhla last previous gaye beete bite');
const WEEK = set('hafte hafta week saptah');
const MONTHW = set('mahine mahina month');

/** "aaj", "kal" (in the past), "is hafte", "pichle mahine", "last 10 days", "November". */
export function parsePeriod(tokens: Token[], now: Date): { period: Period; idx: number[] } | null {
  const n = (i: number) => tokens[i]?.n ?? '';
  const t0 = day0(now), end = t0 + DAY - 1;
  for (let i = 0; i < tokens.length; i++) {
    const w = n(i);
    if (w === 'aj' || w === 'today') return { period: { from: t0, to: end, key: 'today' }, idx: [i] };
    if (w === 'kal' || w === 'yesterday') return { period: { from: t0 - DAY, to: t0 - 1, key: 'yesterday' }, idx: [i] };
    const thisOne = THIS.has(w), lastOne = LAST.has(w);
    if ((thisOne || lastOne) && (WEEK.has(n(i + 1)) || MONTHW.has(n(i + 1)))) {
      const idx = [i, i + 1];
      if (WEEK.has(n(i + 1))) {
        const monday = t0 - ((now.getDay() + 6) % 7) * DAY;
        return { period: thisOne ? { from: monday, to: end, key: 'thisWeek' } : { from: monday - 7 * DAY, to: monday - 1, key: 'lastWeek' }, idx };
      }
      const first = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
      return { period: thisOne ? { from: first, to: end, key: 'thisMonth' } : { from: new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime(), to: first - 1, key: 'lastMonth' }, idx };
    }
    // "last 10 days", "pichle 7 din"
    if (lastOne && /^\d+$/.test(tokens[i + 1]?.raw ?? '') && ['din', 'days', 'day', 'dino'].includes(n(i + 2))) {
      const days = Math.min(366, Math.max(1, Number(tokens[i + 1].raw)));
      return { period: { from: t0 - (days - 1) * DAY, to: end, key: 'days', n: days }, idx: [i, i + 1, i + 2] };
    }
    if (MONTH.has(w) && !/^\d/.test(tokens[i - 1]?.raw ?? '')) {
      const m = MONTH.get(w)!;
      const year = m > now.getMonth() ? now.getFullYear() - 1 : now.getFullYear(); // "November" in March: the last one
      return { period: { from: new Date(year, m, 1).getTime(), to: new Date(year, m + 1, 1).getTime() - 1, key: 'month', month: m }, idx: [i] };
    }
  }
  return null;
}

// ---------------- history ----------------
export interface History { entries: LedgerEntry[]; credit: number; paid: number; balance: number }
/** What happened in a period (reversed entries and their reversals left out), and the balance now. */
export function historyOf(ledger: LedgerEntry[], customerId: string, period: Period | null, last = 5): History {
  const gone = reversedIds(ledger);
  const live = ledger.filter((e) => e.customerId === customerId && e.kind !== 'reversal' && e.kind !== 'opening' && !gone.has(e.id));
  const entries = period ? live.filter((e) => e.ts >= period.from && e.ts <= period.to) : live.slice(-last);
  return {
    entries,
    credit: paise(entries.filter((e) => e.delta > 0).reduce((s, e) => s + e.delta, 0)),
    paid: paise(entries.filter((e) => e.delta < 0).reduce((s, e) => s - e.delta, 0)),
    balance: balanceOf(ledger, customerId),
  };
}

// ---------------- UPI ----------------
export const validUpiId = (s: string) => /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,63}$/.test(s.trim());
/** upi://pay link for an exact amount. It asks the customer's app to pay; it changes nothing here. */
export function upiLink(upiId: string, payee: string, amount: number, note: string): string {
  // the UPI ID is checked above and kept as it is: some apps do not read "%40" for "@"
  const enc = (s: string) => encodeURIComponent(s).replace(/'/g, '%27');
  return `upi://pay?pa=${upiId.trim()}&pn=${enc(payee.trim() || 'Shop')}&am=${paise(amount).toFixed(2)}&cu=INR&tn=${enc(note.slice(0, 50))}`;
}

// ---------------- export ----------------
const csvCell = (v: string | number | undefined) => {
  const s = v === undefined ? '' : String(v);
  // a cell starting with = + - @ would run as a formula in a spreadsheet
  const safe = /^[=+\-@\t\r]/.test(s) && typeof v !== 'number' ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export interface ExportFilter { from?: number; to?: number; customerId?: string }
export const KIND_EN: Record<LedgerEntry['kind'], string> = { opening: 'Opening balance', credit: 'Credit', payment: 'Payment', settlement: 'Settled in full', reversal: 'Reversal' };

/**
 * Every entry, reversals included, so that the file adds up to the same balances as the app.
 * The last rows give each customer's balance at the end of the period, and the total.
 */
export function ledgerCsv(d: Pick<ShopData, 'customers' | 'ledger'>, f: ExportFilter = {}): string {
  const people = new Map(d.customers.map((c) => [c.id, c]));
  const rows = d.ledger.filter((e) => people.has(e.customerId) && (!f.customerId || e.customerId === f.customerId) && (f.from === undefined || e.ts >= f.from) && (f.to === undefined || e.ts <= f.to));
  const date = (ts: number) => new Date(ts).toLocaleString('en-CA', { hour12: false }).replace(',', '');
  const lines = [['Date', 'Customer', 'Flat', 'Type', 'Item / reason', 'Amount (₹)', 'Payment mode', 'Confirmed by', 'Where', 'Heard', 'Entry id', 'Reverses'].map(csvCell).join(',')];
  for (const e of rows) {
    const c = people.get(e.customerId)!;
    lines.push([date(e.ts), c.name, c.flat, e.removed ? 'Taken off' : KIND_EN[e.kind], e.item, e.delta, e.mode, e.confirmed?.by, e.source, e.heard, e.id, e.reversesId].map(csvCell).join(','));
  }
  const until = f.to ?? Infinity;
  const who = f.customerId ? [f.customerId] : [...new Set(rows.map((e) => e.customerId))];
  lines.push('');
  lines.push(['Customer', `Balance at ${f.to === undefined ? 'export' : 'end of period'} (₹)`].map(csvCell).join(','));
  let total = 0;
  for (const id of who) {
    const owed = balanceOf(d.ledger.filter((e) => e.ts <= until), id);
    total = paise(total + owed);
    lines.push([people.get(id)?.name, owed].map(csvCell).join(','));
  }
  lines.push(['Total', total].map(csvCell).join(','));
  return '﻿' + lines.join('\r\n') + '\r\n'; // the mark lets spreadsheet apps read ₹ and Indian scripts
}

/** One customer's statement as plain rows: the same lines as the WhatsApp statement, all of them. */
export function statementRows(d: Pick<ShopData, 'ledger'>, c: Customer, f: ExportFilter = {}) {
  const gone = reversedIds(d.ledger);
  const all = d.ledger.filter((e) => e.customerId === c.id && e.kind !== 'reversal' && !gone.has(e.id));
  const inside = all.filter((e) => (f.from === undefined || e.ts >= f.from) && (f.to === undefined || e.ts <= f.to));
  const before = paise(all.filter((e) => f.from !== undefined && e.ts < f.from).reduce((s, e) => s + e.delta, 0));
  const closing = paise(before + inside.reduce((s, e) => s + e.delta, 0));
  return { before, rows: inside, closing, text: (n: number) => `${n < 0 ? '−' : '+'}${formatINR(Math.abs(n))}` };
}
