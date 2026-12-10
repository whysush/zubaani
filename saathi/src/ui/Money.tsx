// Money: what came in today and this week (paid work and khata payments), what is owed,
// and the khata reminders. Income is append-only: a mistake is cancelled, never deleted.
import { useMemo, useState } from 'react';
import { store, useShop } from '../store';
import { ShopData } from '../core/types';
import { formatINR } from '../core/numbers';
import { CollectView } from './Collect';
import { ExportCard, Printable, PrintJob } from './Shop';
import { Head } from './Today';
import { Icon } from './kit';

const DAY = 86400000;
const startOf = (at: number) => { const d = new Date(at); d.setHours(0, 0, 0, 0); return d.getTime(); };

/** Money in, one day: paid work (by mode) and khata payments. Udhaar given is shown apart: it is not money in. */
export function moneyOn(shop: ShopData, from: number, to: number) {
  const gone = new Set(shop.ledger.map((e) => e.reversesId).filter(Boolean));
  const income = (shop.income ?? []).filter((x) => !x.cancelled && x.at >= from && x.at < to);
  const payments = shop.ledger.filter((e) => e.ts >= from && e.ts < to && (e.kind === 'payment' || e.kind === 'settlement') && !gone.has(e.id));
  const credit = shop.ledger.filter((e) => e.ts >= from && e.ts < to && e.kind === 'credit' && !gone.has(e.id) && !e.removed);
  const cash = income.filter((x) => x.mode !== 'upi' && x.mode !== 'card').reduce((s, x) => s + x.amount, 0) + payments.filter((e) => e.mode !== 'upi' && e.mode !== 'card').reduce((s, e) => s - e.delta, 0);
  const upi = income.filter((x) => x.mode === 'upi' || x.mode === 'card').reduce((s, x) => s + x.amount, 0) + payments.filter((e) => e.mode === 'upi' || e.mode === 'card').reduce((s, e) => s - e.delta, 0);
  return { total: cash + upi, cash, upi, khataIn: payments.reduce((s, e) => s - e.delta, 0), given: credit.reduce((s, e) => s + e.delta, 0), income, payments };
}

export function MoneyTab({ open, show = 'in' }: { open: (id: string) => void; show?: 'in' | 'collect' }) {
  const shop = useShop();
  const [view, setView] = useState<'in' | 'collect'>(show);
  const [print, setPrint] = useState<PrintJob | null>(null);
  const today = startOf(Date.now());
  const m = useMemo(() => moneyOn(shop, today, today + DAY), [shop, today]);
  const week = useMemo(() => Array.from({ length: 7 }, (_, i) => { const from = today - (6 - i) * DAY; return { from, total: moneyOn(shop, from, from + DAY).total }; }), [shop, today]);
  const max = Math.max(1, ...week.map((w) => w.total));
  const weekTotal = week.reduce((s, w) => s + w.total, 0);
  const recent = useMemo(() => {
    const name = (id?: string) => shop.customers.find((c) => c.id === id)?.name;
    const gone = new Set(shop.ledger.map((e) => e.reversesId).filter(Boolean));
    return [
      ...(shop.income ?? []).filter((x) => !x.cancelled).map((x) => ({ id: x.id, at: x.at, amount: x.amount, what: x.what, who: name(x.customerId), mode: x.mode, income: true })),
      ...shop.ledger.filter((e) => (e.kind === 'payment' || e.kind === 'settlement') && !gone.has(e.id)).map((e) => ({ id: e.id, at: e.ts, amount: -e.delta, what: 'Khata payment', who: name(e.customerId), mode: e.mode, income: false })),
    ].sort((a, b) => b.at - a.at).slice(0, 8);
  }, [shop]);

  return (
    <div className="px-6 pb-10 pt-5">
      <h1 className="title">Money</h1>
      <div role="tablist" className="seg mt-4">
        {(['in', 'collect'] as const).map((v) => (
          <button key={v} role="tab" aria-selected={view === v} data-money={v} onClick={() => setView(v)}>{v === 'in' ? 'Money in' : 'To collect'}</button>
        ))}
      </div>
      <div className="mt-7">
      {view === 'collect' ? <CollectView open={open} /> : (<>
        <section>
          <div className="text-[15px] text-muted">Came in today</div>
          <div data-testid="money-today" className="amount mt-1">{formatINR(m.total)}</div>
          <div className="mt-2 text-[15px] text-muted">Cash {formatINR(m.cash)} · UPI {formatINR(m.upi)}{m.khataIn > 0 ? ` · incl. khata ${formatINR(m.khataIn)}` : ''}</div>
          {m.given > 0 && <div className="text-[15px] text-muted">Udhaar given today: {formatINR(m.given)}</div>}
        </section>

        <section className="mt-8">
          <div className="sr-only">Last 7 days · {formatINR(weekTotal)}</div>
          <div className="flex h-36 items-end gap-3" role="img" aria-label={`Money in over the last 7 days: ${week.map((w) => `${new Date(w.from).toLocaleDateString('en-IN', { weekday: 'short' })} ${formatINR(w.total)}`).join(', ')}`}>
            {week.map((w, i) => (
              <div key={w.from} className="flex h-full flex-1 flex-col items-center gap-2">
                <div className="flex w-full flex-1 items-end"><div title={formatINR(w.total)} className={`w-full rounded-[10px] ${i === 6 ? 'bg-ink' : 'bg-[#E2E2DF]'}`} style={{ height: `${Math.max(4, (w.total / max) * 100)}%` }} /></div>
                <span className={`text-[12px] ${i === 6 ? 'font-bold' : 'text-muted'}`}>{i === 6 ? 'Today' : new Date(w.from).toLocaleDateString('en-IN', { weekday: 'short' })}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-8">
          <h2 className="sec">Recent</h2>
          {recent.length === 0 ? <div className="rounded-3xl bg-fill px-5 py-4 text-[15px] text-muted">Nothing yet. When work is paid for, or someone pays their khata, it shows here.</div> : (
            <ul>
              {recent.map((r) => (
                <li key={r.id} data-testid="money-row" className="flex items-start gap-3 border-b border-line py-4 last:border-0">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[17px]">{r.who ?? r.what}</div>
                    <div className="truncate text-[15px] text-muted">{r.who ? `${r.what} · ` : ''}{r.mode === 'upi' ? 'UPI' : r.mode === 'card' ? 'Card' : 'Cash'} · {new Date(r.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</div>
                  </div>
                  <div className="shrink-0 text-end">
                    <div className="text-[17px] font-bold tabular-nums">{formatINR(r.amount)}</div>
                    {r.income && <button title="Cancel (kept in history)" onClick={() => { if (confirm('Cancel this entry? It stays in the history as cancelled.')) store.apply([{ type: 'reverse', target: { kind: 'income', id: r.id, desc: '' }, source: 'app' }]); }} className="min-h-[32px] text-[15px] text-muted underline underline-offset-[3px]">Cancel</button>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
        <ExportCard onPrint={setPrint} />
        {print && <Printable job={print} done={() => setPrint(null)} />}
      </>)}
      </div>
    </div>
  );
}
