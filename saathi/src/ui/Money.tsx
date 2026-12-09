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
    ].sort((a, b) => b.at - a.at).slice(0, 15);
  }, [shop]);

  return (
    <div className="space-y-5 px-4 pb-8 pt-1">
      <div role="tablist" className="grid grid-cols-2 gap-1 rounded-xl bg-canvas p-1">
        {(['in', 'collect'] as const).map((v) => (
          <button key={v} role="tab" aria-selected={view === v} data-money={v} onClick={() => setView(v)} className={`min-h-[40px] rounded-lg text-sm font-semibold ${view === v ? 'bg-white shadow-card' : 'text-muted'}`}>{v === 'in' ? 'Money in' : 'To collect (Udhaar)'}</button>
        ))}
      </div>
      {view === 'collect' ? <CollectView open={open} /> : (<>
        <section className="rounded-2xl bg-ink p-5 text-white">
          <div className="text-sm text-white/70">Money in today</div>
          <div data-testid="money-today" className="mt-1 text-4xl font-bold tabular-nums">{formatINR(m.total)}</div>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-white/80">
            <span>Cash {formatINR(m.cash)}</span><span>UPI {formatINR(m.upi)}</span>{m.khataIn > 0 && <span>incl. khata payments {formatINR(m.khataIn)}</span>}
          </div>
          {m.given > 0 && <div className="mt-2 text-sm text-white/70">Udhaar given today: {formatINR(m.given)}</div>}
        </section>

        <section>
          <Head>Last 7 days · {formatINR(weekTotal)}</Head>
          <div className="flex h-32 items-end gap-2 rounded-2xl border border-line px-3 pb-2 pt-4" role="img" aria-label={`Money in over the last 7 days: ${week.map((w) => `${new Date(w.from).toLocaleDateString('en-IN', { weekday: 'short' })} ${formatINR(w.total)}`).join(', ')}`}>
            {week.map((w, i) => (
              <div key={w.from} className="flex flex-1 flex-col items-center gap-1">
                <div className="flex w-full flex-1 items-end"><div title={formatINR(w.total)} className={`w-full rounded-t-md ${i === 6 ? 'bg-ink' : 'bg-line'}`} style={{ height: `${Math.max(3, (w.total / max) * 100)}%` }} /></div>
                <span className={`text-[11px] ${i === 6 ? 'font-semibold' : 'text-muted'}`}>{i === 6 ? 'Today' : new Date(w.from).toLocaleDateString('en-IN', { weekday: 'narrow' })}</span>
              </div>
            ))}
          </div>
        </section>

        <section>
          <Head>Recent</Head>
          {recent.length === 0 ? <div className="rounded-2xl bg-canvas p-4 text-sm text-muted">Nothing yet. When work is paid for, or someone pays their khata, it shows here.</div> : (
            <ul className="divide-y divide-line rounded-2xl border border-line">
              {recent.map((r) => (
                <li key={r.id} data-testid="money-row" className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{r.who ?? r.what}</div>
                    <div className="truncate text-sm text-muted">{r.who ? `${r.what} · ` : ''}{r.mode === 'upi' ? 'UPI' : r.mode === 'card' ? 'Card' : 'Cash'} · {new Date(r.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</div>
                  </div>
                  <span className="font-semibold tabular-nums">+{formatINR(r.amount)}</span>
                  {r.income && <button aria-label="Cancel this entry" title="Cancel (kept in history)" onClick={() => { if (confirm('Cancel this entry? It stays in the history as cancelled.')) store.apply([{ type: 'reverse', target: { kind: 'income', id: r.id, desc: '' }, source: 'app' }]); }} className="grid h-8 w-8 place-items-center rounded-full text-muted"><Icon name="close" size={14} /></button>}
                </li>
              ))}
            </ul>
          )}
        </section>
        <ExportCard onPrint={setPrint} />
        {print && <Printable job={print} done={() => setPrint(null)} />}
      </>)}
    </div>
  );
}
