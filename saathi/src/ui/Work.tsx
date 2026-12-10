// The Work screen: orders by stage, bookings by day, regulars, to-dos and stock.
// Only the parts the trade uses are shown. Every button saves at once and can be undone.
import { useMemo, useState } from 'react';
import { store, useShop } from '../store';
import { Booking, Job } from '../core/types';
import { featuresOf, layoutOf, Module, tradeOf } from '../core/trades';
import { clashes, dueOf, openJobs, planBill, readyMessage, readyStage, settleEffects, whenText } from '../core/work';
import { useAssistantCtx } from '../useAssistant';
import { formatINR } from '../core/numbers';
import { newId } from '../core/ledger';
import { matchCustomer } from '../core/match';
import { openWhatsApp } from '../statement';
import { DeliveriesView } from './Deliveries';
import { TodoTab } from './Todo';
import { StockSection, FestivalSection } from './Stock';
import { Icon } from './kit';

export type WorkPart = Extract<Module, 'jobs' | 'bookings' | 'plans' | 'todo' | 'stock'>;
const PARTS: WorkPart[] = ['bookings', 'jobs', 'plans', 'todo', 'stock'];

/** The Work sections that are switched on, in the order that trade uses them most. */
export const partsOf = (profile?: Parameters<typeof featuresOf>[0]) => {
  const t = tradeOf(profile?.trade), on = featuresOf(profile) as string[];
  const order = [...t.modules, ...PARTS].filter((m, i, a) => a.indexOf(m) === i);
  return order.filter((m): m is WorkPart => (PARTS as string[]).includes(m) && on.includes(m));
};
export function partLabel(profile: Parameters<typeof layoutOf>[0], p: WorkPart) {
  const l = layoutOf(profile);
  return { jobs: l.job?.many ?? 'Orders', bookings: l.booking?.many ?? 'Appointments', plans: l.plan?.many ?? 'Regular plans', todo: 'To-do', stock: 'Stock' }[p];
}

export function WorkTab({ part, setPart, open }: { part: WorkPart; setPart: (p: WorkPart) => void; open: (id: string) => void }) {
  const shop = useShop();
  const parts = partsOf(shop.profile);
  const cur = parts.includes(part) ? part : parts[0];
  return (
    <div className="pb-6">
      <div role="tablist" className="no-scrollbar sticky top-0 z-10 flex gap-1.5 overflow-x-auto bg-white px-4 pb-3 pt-1">
        {parts.map((p) => (
          <button key={p} role="tab" data-part={p} aria-selected={cur === p} onClick={() => setPart(p)}
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${cur === p ? 'bg-ink text-white' : 'bg-canvas text-ink'}`}>{partLabel(shop.profile, p)}</button>
        ))}
      </div>
      {cur === 'jobs' && <Jobs open={open} />}
      {cur === 'bookings' && <Bookings open={open} />}
      {cur === 'plans' && (shop.profile?.trade === 'kirana' || shop.profile?.trade === 'dairy' ? <div className="px-4"><DeliveriesView open={open} /></div> : <PlansView open={open} />)}
      {cur === 'todo' && <TodoTab />}
      {cur === 'stock' && <div className="space-y-4 p-4"><StockSection /><FestivalSection /></div>}
    </div>
  );
}

const DAY = 86400000;
const dateShort = (at: number) => new Date(at).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const hm = (at: number) => new Date(at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

// ------------------------------------------------------------------ orders

function Jobs({ open }: { open: (id: string) => void }) {
  const shop = useShop();
  const l = layoutOf(shop.profile), trade = l.trade, job = l.job ?? layoutOf({ ...shop.profile, features: ['jobs'] }).job!;
  const [stage, setStage] = useState<number | 'all' | 'done'>('all');
  const [adding, setAdding] = useState(false);
  const jobs = openJobs(shop);
  const stages = job.stages;
  const shown = stage === 'done'
    ? (shop.jobs ?? []).filter((j) => j.status === 'done').sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0)).slice(0, 30)
    : jobs.filter((j) => stage === 'all' || j.stage === stage).sort((a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity));
  return (
    <div className="space-y-3 px-4">
      <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 text-sm">
        {(['all', ...stages.slice(0, -1).map((_, i) => i), 'done'] as const).map((s) => {
          const n = s === 'all' ? jobs.length : s === 'done' ? null : jobs.filter((j) => j.stage === s).length;
          return (
            <button key={String(s)} data-stage={String(s)} onClick={() => setStage(s)} className={`shrink-0 rounded-lg border px-3 py-1.5 ${stage === s ? 'border-ink font-semibold' : 'border-line text-muted'}`}>
              {s === 'all' ? 'All' : s === 'done' ? stages[stages.length - 1] : stages[s]}{n !== null && <span className="ms-1 tabular-nums">{n}</span>}
            </button>
          );
        })}
      </div>
      {adding ? <JobForm done={() => setAdding(false)} /> : <button data-testid="add-job" onClick={() => setAdding(true)} className="btn-line w-full"><Icon name="plus" size={18} />New {job.one.toLowerCase()}</button>}
      {shown.length === 0 && <Empty text={stage === 'done' ? 'Nothing handed over yet.' : `No ${job.many.toLowerCase()} here. Say: “${trade.examples.find((e) => /\d/.test(e)) ?? trade.examples[0]}”`} />}
      <ul className="space-y-2">{shown.map((j) => <JobCard key={j.id} j={j} open={open} />)}</ul>
    </div>
  );
}

export function JobCard({ j, open, compact = false }: { j: Job; open?: (id: string) => void; compact?: boolean }) {
  const shop = useShop();
  const [settling, setSettling] = useState(false);
  const c = shop.customers.find((x) => x.id === j.customerId);
  const now = Date.now();
  const late = j.status === 'open' && j.stage < readyStage(j) && !!j.dueAt && j.dueAt < now;
  const isReady = j.status === 'open' && j.stage >= readyStage(j);
  const due = dueOf(j);
  const next = () => store.apply([{ type: 'job_stage', id: j.id, stage: j.stage + 1, change: newId('s'), at: Date.now() }]);
  return (
    <li data-testid="job" className="rounded-2xl border border-line bg-white p-3.5">
      <div className="flex items-start gap-3">
        <button className="min-w-0 flex-1 text-start" onClick={() => c && open?.(c.id)}>
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-semibold">{c?.name ?? '—'}</span>
            <span className="text-muted">{j.title}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <StagePill j={j} />
            {j.dueAt && j.status === 'open' && <span className={late ? 'font-semibold text-red-700' : 'text-muted'}>{late ? 'Late · ' : 'Due '}{whenText(j.dueAt, !!j.hasTime, now, 'en')}</span>}
            {j.price ? <span className="tabular-nums text-muted">{formatINR(j.price)}{j.advance ? ` · ${formatINR(j.advance)} paid` : ''}</span> : null}
          </div>
        </button>
        {!compact && j.status === 'open' && (isReady
          ? <button data-testid="handover" onClick={() => setSettling(true)} className="btn-main shrink-0 px-3 text-sm">Hand over</button>
          : <button data-testid="next-stage" onClick={next} className="btn-line shrink-0 px-3 text-sm">{j.stages[j.stage + 1]}<Icon name="arrow" size={16} /></button>)}
      </div>
      {isReady && !compact && c && (
        <button onClick={() => openWhatsApp(readyMessage(j, c, shop.profile), c.phone)} className="mt-2 flex items-center gap-1.5 text-sm font-medium text-ink underline-offset-2 hover:underline"><Icon name="whatsapp" size={16} />Tell {c.callName ?? c.name.split(' ')[0]} it is ready</button>
      )}
      {settling && <SettleSheet title={`${c?.name ?? ''}: ${j.title}`} due={due} onPick={(how) => { store.apply(settleEffects(shop, { what: 'job', id: j.id, due, customerId: j.customerId, title: j.title }, how, Date.now(), 'app')); setSettling(false); }} close={() => setSettling(false)} />}
    </li>
  );
}

function StagePill({ j }: { j: Job }) {
  const ready = j.stage >= readyStage(j);
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="flex gap-0.5" aria-hidden>{j.stages.map((_, i) => <span key={i} className={`h-1.5 w-3 rounded-full ${i <= j.stage ? 'bg-ink' : 'bg-line'}`} />)}</span>
      <span className={ready ? 'font-semibold' : ''}>{j.stages[j.stage]}</span>
    </span>
  );
}

/** How the balance was paid when something is handed over or a visit is done. A tap saves. */
export function SettleSheet({ title, due, onPick, close }: { title: string; due: number; onPick: (how: 'paid' | 'upi' | 'khata' | 'none') => void; close: () => void }) {
  return (
    <div data-testid="settle" className="mt-3 rounded-xl bg-canvas p-3">
      <div className="text-sm font-semibold">{title}</div>
      <div className="mb-2 text-sm text-muted">{due > 0 ? `${formatINR(due)} to take. How was it paid?` : 'Nothing left to pay.'}</div>
      <div className="grid grid-cols-2 gap-2">
        {due > 0 ? (<>
          <button onClick={() => onPick('paid')} className="btn-main text-sm">Cash {formatINR(due)}</button>
          <button onClick={() => onPick('upi')} className="btn-line text-sm">UPI {formatINR(due)}</button>
          <button onClick={() => onPick('khata')} className="btn-line text-sm">Put on khata</button>
          <button onClick={close} className="btn-line text-sm text-muted">Cancel</button>
        </>) : (<>
          <button onClick={() => onPick('none')} className="btn-main text-sm">Done</button>
          <button onClick={close} className="btn-line text-sm text-muted">Cancel</button>
        </>)}
      </div>
    </div>
  );
}

function JobForm({ done }: { done: () => void }) {
  const shop = useShop();
  const trade = tradeOf(shop.profile?.trade);
  const cfg = layoutOf({ ...shop.profile, features: ['jobs'] }).job!;
  const [v, setV] = useState({ who: '', title: '', price: '', advance: '', due: '' });
  const price = Number(v.price) || undefined, advance = Number(v.advance) || undefined;
  const bad = !!(price && advance && advance > price);
  const save = () => {
    const now = Date.now();
    const m = matchCustomer(v.who, shop.customers);
    const effects = [];
    let cid = m.status === 'resolved' ? m.item.id : '';
    if (!cid) { cid = newId('c'); effects.push({ type: 'customer' as const, customer: { id: cid, name: v.who.trim(), aliases: [], createdAt: now } }); }
    const job: Job = { id: newId('j'), customerId: cid, title: v.title.trim(), price, advance, dueAt: v.due ? new Date(v.due).getTime() : undefined, hasTime: v.due.includes('T'), stages: cfg.stages, stage: 0, log: [{ stage: 0, at: now }], status: 'open', createdAt: now, source: 'app', key: newId('k') };
    effects.push({ type: 'job' as const, job });
    if (advance) effects.push({ type: 'income' as const, income: { id: newId('i'), at: now, amount: advance, what: `Advance: ${job.title}`, customerId: cid, jobId: job.id, mode: 'cash' as const, source: 'app' as const } });
    store.apply(effects);
    done();
  };
  return (
    <form data-testid="job-form" className="space-y-2 rounded-2xl border border-line p-3" onSubmit={(e) => { e.preventDefault(); if (v.who.trim() && v.title.trim() && !bad) save(); }}>
      <div className="font-semibold">New {cfg.one.toLowerCase()}</div>
      <input list="people" aria-label="Customer" placeholder="Customer name" value={v.who} onChange={(e) => setV({ ...v, who: e.target.value })} className="field" />
      <datalist id="people">{shop.customers.map((c) => <option key={c.id} value={c.name} />)}</datalist>
      <input aria-label="What" placeholder={`What: ${trade.services[0]?.name ?? 'item'}`} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} className="field" />
      <div className="grid grid-cols-2 gap-2">
        <input aria-label="Price" inputMode="numeric" placeholder="Price ₹" value={v.price} onChange={(e) => setV({ ...v, price: e.target.value.replace(/\D/g, '') })} className="field" />
        <input aria-label="Advance" inputMode="numeric" placeholder="Advance ₹" value={v.advance} onChange={(e) => setV({ ...v, advance: e.target.value.replace(/\D/g, '') })} className="field" />
      </div>
      <label className="block text-sm text-muted">Ready by<input type="datetime-local" value={v.due} onChange={(e) => setV({ ...v, due: e.target.value })} className="field mt-1" /></label>
      {bad && <div role="alert" className="text-sm text-red-700">The advance is more than the price.</div>}
      <div className="grid grid-cols-2 gap-2"><button type="button" onClick={done} className="btn-line">Close</button><button disabled={!v.who.trim() || !v.title.trim() || bad} className="btn-main">Save</button></div>
    </form>
  );
}

// ------------------------------------------------------------------ bookings

function Bookings({ open }: { open: (id: string) => void }) {
  const shop = useShop();
  const trade = tradeOf(shop.profile?.trade);
  const booking = layoutOf({ ...shop.profile, features: ['bookings'] }).booking!;
  const [day, setDay] = useState(0);
  const [adding, setAdding] = useState(false);
  const start = useMemo(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); }, []);
  const from = start + day * DAY, to = from + DAY;
  const list = (shop.bookings ?? []).filter((b) => b.at >= from && b.at < to && b.status !== 'cancelled').sort((a, b) => a.at - b.at);
  const gaps = freeGaps(list, from, Date.now());
  return (
    <div className="space-y-3 px-4">
      <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
        {Array.from({ length: 7 }, (_, i) => {
          const at = start + i * DAY;
          const n = (shop.bookings ?? []).filter((b) => b.at >= at && b.at < at + DAY && b.status === 'booked').length;
          return (
            <button key={i} data-day={i} onClick={() => setDay(i)} className={`flex min-w-[64px] shrink-0 flex-col items-center rounded-xl border px-2 py-1.5 text-xs ${day === i ? 'border-ink bg-ink text-white' : 'border-line'}`}>
              <span className="font-semibold">{i === 0 ? 'Today' : i === 1 ? 'Tmrw' : new Date(at).toLocaleDateString('en-IN', { weekday: 'short' })}</span>
              <span className={day === i ? 'text-white/80' : 'text-muted'}>{new Date(at).getDate()}{n ? ` · ${n}` : ''}</span>
            </button>
          );
        })}
      </div>
      {adding ? <BookingForm day={from} done={() => setAdding(false)} /> : <button data-testid="add-booking" onClick={() => setAdding(true)} className="btn-line w-full"><Icon name="plus" size={18} />New {booking.one.toLowerCase()}</button>}
      {list.length === 0 && <Empty text={`Nothing booked ${day === 0 ? 'today' : `for ${dateShort(from)}`}. Say: “${trade.examples.find((e) => /baje|am|pm/.test(e)) ?? 'Priya kal 4 baje'}”`} />}
      <ul className="space-y-2">{list.map((b) => <BookingCard key={b.id} b={b} open={open} />)}</ul>
      {list.length > 0 && gaps.length > 0 && <div className="text-sm text-muted">Free: {gaps.map(([a, z]) => `${hm(a)}–${hm(z)}`).join(', ')}</div>}
    </div>
  );
}

/** Free time between 9 am and 9 pm, at least 30 minutes, and not already past. */
export function freeGaps(list: Booking[], dayStart: number, now: number): [number, number][] {
  const open = dayStart + 9 * 3600000, close = dayStart + 21 * 3600000;
  let t = Math.max(open, now);
  const out: [number, number][] = [];
  for (const b of list.filter((x) => x.status !== 'cancelled' && x.status !== 'no_show')) {
    if (b.at - t >= 30 * 60000) out.push([t, b.at]);
    t = Math.max(t, b.at + b.minutes * 60000);
  }
  if (close - t >= 30 * 60000) out.push([t, close]);
  return out.slice(0, 4);
}

export function BookingCard({ b, open, compact = false }: { b: Booking; open?: (id: string) => void; compact?: boolean }) {
  const shop = useShop();
  const [settling, setSettling] = useState(false);
  const c = shop.customers.find((x) => x.id === b.customerId);
  const who = c?.name ?? b.who ?? '—';
  const status = (s: Booking['status']) => store.apply([{ type: 'booking_status', id: b.id, status: s, change: newId('s') }]);
  const past = b.at + b.minutes * 60000 < Date.now();
  return (
    <li data-testid="booking" className={`flex gap-3 rounded-2xl border p-3.5 ${b.status === 'booked' ? 'border-line bg-white' : 'border-transparent bg-canvas'}`}>
      <div className="w-[68px] shrink-0">
        <div className="whitespace-nowrap text-[15px] font-semibold tabular-nums">{hm(b.at)}</div>
        <div className="text-xs text-muted">{b.minutes} min</div>
      </div>
      <div className="min-w-0 flex-1">
        <button className="block text-start" onClick={() => c && open?.(c.id)}>
          <span className={`font-semibold ${b.status === 'cancelled' || b.status === 'no_show' ? 'line-through opacity-60' : ''}`}>{who}</span>
          <span className="text-muted"> · {b.service}{b.price ? ` · ${formatINR(b.price)}` : ''}</span>
        </button>
        {b.status !== 'booked' && <div className="text-sm text-muted">{{ done: `Done${b.paid === 'paid' ? ', paid' : b.paid === 'khata' ? ', on khata' : ''}`, no_show: 'Did not come', cancelled: 'Cancelled', booked: '' }[b.status]}</div>}
        {b.status === 'booked' && !compact && (
          <div className="mt-2 flex flex-wrap gap-2">
            <button data-testid="came" onClick={() => setSettling(true)} className="btn-main min-h-[36px] px-3 py-1 text-sm">Came ✓</button>
            {past && <button onClick={() => status('no_show')} className="btn-line min-h-[36px] px-3 py-1 text-sm">Didn’t come</button>}
            <button onClick={() => status('cancelled')} className="btn-line min-h-[36px] px-3 py-1 text-sm text-muted">Cancel</button>
          </div>
        )}
        {settling && <SettleSheet title={`${who}: ${b.service}`} due={b.price ?? 0} onPick={(how) => { store.apply(settleEffects(shop, { what: 'booking', id: b.id, due: b.price ?? 0, customerId: b.customerId, title: b.service }, how, Date.now(), 'app')); setSettling(false); }} close={() => setSettling(false)} />}
      </div>
    </li>
  );
}

function BookingForm({ day, done }: { day: number; done: () => void }) {
  const shop = useShop();
  const trade = tradeOf(shop.profile?.trade);
  const booking = layoutOf({ ...shop.profile, features: ['bookings'] }).booking!;
  const list = shop.profile?.services?.length ? shop.profile.services : trade.services;
  const local = (at: number) => { const d = new Date(at - new Date(at).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); };
  const [v, setV] = useState({ who: '', service: list.find((s) => s.minutes)?.name ?? '', at: local(Math.max(day + 10 * 3600000, Math.ceil(Date.now() / 1800000) * 1800000)) });
  const svc = list.find((s) => s.name === v.service);
  const at = new Date(v.at).getTime();
  const minutes = svc?.minutes ?? booking.minutes;
  const clash = clashes(shop.bookings ?? [], at, minutes)[0];
  const save = () => {
    const now = Date.now();
    const m = matchCustomer(v.who, shop.customers);
    const effects = [];
    let cid = m.status === 'resolved' ? m.item.id : '';
    if (!cid) { cid = newId('c'); effects.push({ type: 'customer' as const, customer: { id: cid, name: v.who.trim(), aliases: [], createdAt: now } }); }
    effects.push({ type: 'booking' as const, booking: { id: newId('b'), customerId: cid, service: v.service.trim() || booking.one, at, minutes, price: svc?.price || undefined, status: 'booked' as const, createdAt: now, source: 'app' as const, key: newId('k') } });
    store.apply(effects);
    done();
  };
  return (
    <form data-testid="booking-form" className="space-y-2 rounded-2xl border border-line p-3" onSubmit={(e) => { e.preventDefault(); if (v.who.trim() && at) save(); }}>
      <div className="font-semibold">New {booking.one.toLowerCase()}</div>
      <input list="people2" aria-label="Name" placeholder="Name" value={v.who} onChange={(e) => setV({ ...v, who: e.target.value })} className="field" />
      <datalist id="people2">{shop.customers.map((c) => <option key={c.id} value={c.name} />)}</datalist>
      <input list="services" aria-label="Service" placeholder="Service" value={v.service} onChange={(e) => setV({ ...v, service: e.target.value })} className="field" />
      <datalist id="services">{list.map((s) => <option key={s.name} value={s.name}>{s.price ? formatINR(s.price) : ''}</option>)}</datalist>
      <input aria-label="When" type="datetime-local" value={v.at} onChange={(e) => setV({ ...v, at: e.target.value })} className="field" />
      {clash && <div className="text-sm text-red-700">Overlaps {shop.customers.find((c) => c.id === clash.customerId)?.name ?? clash.who} at {hm(clash.at)}.</div>}
      <div className="grid grid-cols-2 gap-2"><button type="button" onClick={done} className="btn-line">Close</button><button disabled={!v.who.trim() || !at} className="btn-main">Save</button></div>
    </form>
  );
}

export const Empty = ({ text }: { text: string }) => <div className="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">{text}</div>;

// ------------------------------------------------------------------ plans (tiffin, fees, memberships)

/** Each plan with this month so far. Bill and skip go through the same read-back as voice. */
export function PlansView({ open }: { open: (id: string) => void }) {
  const shop = useShop();
  const a = useAssistantCtx();
  const trade = tradeOf(shop.profile?.trade);
  const now = Date.now();
  const month = `${new Date(now).getFullYear()}-${String(new Date(now).getMonth() + 1).padStart(2, '0')}`;
  const plans = shop.subscriptions.filter((s) => !s.stopped);
  const stopped = shop.subscriptions.filter((s) => s.stopped);
  const total = plans.reduce((t, s) => t + (s.billed?.[month] ? 0 : planBill(s, month, now)?.amount ?? 0), 0);
  const say = (text: string) => a.send(text, 'app', undefined, 'tap');
  return (
    <div className="space-y-3 px-4">
      <div className="rounded-2xl bg-canvas p-4">
        <div className="text-sm text-muted">{plans.length} active · not yet billed this month</div>
        <div className="text-2xl font-bold tabular-nums">{formatINR(total)}</div>
      </div>
      {plans.length === 0 && <Empty text={`No ${(layoutOf(shop.profile).plan?.many ?? 'regular plans').toLowerCase()} yet. Say: “${trade.examples.find((e) => /roz|har mahine/.test(e)) ?? 'Neha roz lunch tiffin 90 rupay'}”`} />}
      <ul className="space-y-2">
        {plans.map((s) => {
          const c = shop.customers.find((x) => x.id === s.customerId);
          const bill = planBill(s, month, now);
          const pausedToday = s.pauses.some((p) => p.from <= now && now <= p.to);
          const nextPause = s.pauses.filter((p) => p.to >= now).sort((x, y) => x.from - y.from)[0];
          return (
            <li key={s.id} data-testid="plan" className="rounded-2xl border border-line p-3.5">
              <div className="flex items-start gap-3">
                <button className="min-w-0 flex-1 text-start" onClick={() => c && open(c.id)}>
                  <div className="font-semibold">{c?.name ?? '—'}</div>
                  <div className="text-sm text-muted">{s.item} · {formatINR(s.rate ?? 0)} {s.repeat === 'monthly' ? 'a month' : 'a day'}</div>
                  {nextPause && <div className={`text-sm ${pausedToday ? 'font-semibold' : 'text-muted'}`}>{pausedToday ? 'Off today' : 'Off'} {dateShort(nextPause.from)}{dateShort(nextPause.to) !== dateShort(nextPause.from) ? ` – ${dateShort(nextPause.to)}` : ''}</div>}
                </button>
                <div className="text-end">
                  <div className="font-semibold tabular-nums">{formatINR(bill?.amount ?? 0)}</div>
                  <div className="text-xs text-muted">{s.billed?.[month] ? 'billed' : bill?.monthly ? 'this month' : `${bill?.count ?? 0} days${bill?.skipped ? `, ${bill.skipped} off` : ''}`}</div>
                </div>
              </div>
              {c && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {!s.billed?.[month] && !!bill?.amount && <button onClick={() => say(`${c.name} ka ${s.item} ka is mahine ka bill`)} className="btn-line min-h-[36px] px-3 py-1 text-sm">Bill to khata</button>}
                  {s.repeat !== 'monthly' && <button onClick={() => say(`${c.name} ka ${s.item} kal nahi`)} className="btn-line min-h-[36px] px-3 py-1 text-sm">Off tomorrow</button>}
                  <button onClick={() => say(`${c.name} ka ${s.item} hamesha band`)} className="btn-line min-h-[36px] px-3 py-1 text-sm text-muted">Stop</button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {stopped.length > 0 && <div className="text-sm text-muted">Stopped: {stopped.map((s) => shop.customers.find((c) => c.id === s.customerId)?.name).filter(Boolean).join(', ')}</div>}
    </div>
  );
}
