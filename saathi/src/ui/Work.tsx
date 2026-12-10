// The Work screen: orders by stage, bookings by day, regulars, to-dos and stock.
// Only the parts the trade uses are shown. Every button saves at once and can be undone.
import { useEffect, useMemo, useRef, useState } from 'react';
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
  const [adding, setAdding] = useState(false);
  const canAdd = cur === 'jobs' || cur === 'bookings';
  return (
    <div className="pb-8">
      <div className="flex items-center justify-between gap-3 px-6 pt-5">
        <h1 className="title">{partLabel(shop.profile, cur)}</h1>
        {canAdd && <button data-testid={cur === 'jobs' ? 'add-job' : 'add-booking'} onClick={() => setAdding(!adding)} className="flex h-12 shrink-0 items-center gap-1.5 rounded-full bg-fill2 px-4 text-[15px] font-medium"><Icon name={adding ? 'close' : 'plus'} size={18} />{adding ? 'Close' : 'New'}</button>}
      </div>
      {parts.length > 1 && (
        <div role="tablist" className="seg mx-6 mt-4">
          {parts.map((p) => (
            <button key={p} role="tab" data-part={p} aria-selected={cur === p} onClick={() => { setPart(p); setAdding(false); }} className="!px-1 !text-[14px]">{SHORT[p]}</button>
          ))}
        </div>
      )}
      <div className="mt-6">
        {cur === 'jobs' && <Jobs open={open} adding={adding} setAdding={setAdding} />}
        {cur === 'bookings' && <Bookings open={open} adding={adding} setAdding={setAdding} />}
        {cur === 'plans' && (shop.profile?.trade === 'kirana' || shop.profile?.trade === 'dairy' ? <div className="px-6"><DeliveriesView open={open} /></div> : <PlansView open={open} />)}
        {cur === 'todo' && <TodoTab />}
        {cur === 'stock' && <div className="space-y-6 px-6"><StockSection /><FestivalSection /></div>}
      </div>
    </div>
  );
}
const SHORT: Record<WorkPart, string> = { jobs: 'Orders', bookings: 'Bookings', plans: 'Plans', todo: 'To-do', stock: 'Stock' };

const DAY = 86400000;
const dateShort = (at: number) => new Date(at).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const hm = (at: number) => new Date(at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\s?([ap])\.?m\.?/i, (_, x) => ` ${x.toLowerCase()}m`);

// ------------------------------------------------------------------ orders

function Jobs({ open, adding, setAdding }: { open: (id: string) => void; adding: boolean; setAdding: (b: boolean) => void }) {
  const shop = useShop();
  const l = layoutOf(shop.profile), trade = l.trade, job = l.job ?? layoutOf({ ...shop.profile, features: ['jobs'] }).job!;
  const [show, setShow] = useState<'open' | 'ready' | 'done'>('open');
  const jobs = openJobs(shop);
  const ready = jobs.filter((j) => j.stage >= readyStage(j));
  const shown = show === 'done'
    ? (shop.jobs ?? []).filter((j) => j.status === 'done').sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0)).slice(0, 30)
    : (show === 'ready' ? ready : jobs).slice().sort((a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity));
  return (
    <div className="px-6">
      {adding && <div className="mb-6"><JobForm done={() => setAdding(false)} /></div>}
      <div className="flex gap-6 text-[16px]">
        {([['open', 'Open', jobs.length], ['ready', 'Ready', ready.length], ['done', 'Done', null]] as const).map(([k, label, n]) => (
          <button key={k} data-stage={k} onClick={() => setShow(k)} aria-pressed={show === k}
            className={`min-h-[44px] border-b-2 ${show === k ? 'border-ink font-bold' : 'border-transparent text-muted'}`}>{label}{n !== null && <span className="ms-1.5 tabular-nums">{n}</span>}</button>
        ))}
      </div>
      {shown.length === 0 && <Empty text={show === 'done' ? 'Nothing handed over yet.' : `No ${job.many.toLowerCase()} here. Say: “${trade.examples.find((e) => /\d/.test(e)) ?? trade.examples[0]}”`} />}
      <ul className="mt-2">{shown.map((j) => <JobCard key={j.id} j={j} open={open} />)}</ul>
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
  const readyAt = j.log.filter((x) => x.stage >= readyStage(j)).at(-1)?.at;
  const days = readyAt ? Math.floor((now - readyAt) / DAY) : 0;
  const next = () => store.apply([{ type: 'job_stage', id: j.id, stage: j.stage + 1, change: newId('s'), at: Date.now() }]);
  const sub = j.status === 'done' ? `Handed over${j.doneAt ? ` ${dateShort(j.doneAt)}` : ''}`
    : isReady ? (days > 0 ? `Ready ${days} day${days === 1 ? '' : 's'} ago` : 'Ready today')
    : j.dueAt ? `${late ? 'Late · was due' : 'Due'} ${whenText(j.dueAt, !!j.hasTime, now, 'en')}` : j.stages[j.stage];
  return (
    <li data-testid="job" className="border-b border-line py-5 last:border-0">
      <div className="flex items-start gap-3">
        <button className="min-w-0 flex-1 text-start" onClick={() => c && open?.(c.id)}>
          <div className="text-[18px]">{c?.name.split(' ')[0] ?? '—'} · {j.title}</div>
          <div className={`text-[15px] ${late ? 'text-red-700' : 'text-muted'}`}>{sub}</div>
        </button>
        {j.price ? <div className="shrink-0 text-end"><div className="text-[18px] font-bold tabular-nums">{formatINR(j.status === 'done' ? j.price : due)}</div><div className="text-[14px] text-muted">{j.status === 'done' ? 'total' : due > 0 ? 'to take' : 'paid'}</div></div> : null}
      </div>
      {!compact && j.status === 'open' && (
        <div className="mt-3 flex flex-wrap gap-2">
          {isReady
            ? <button data-testid="handover" aria-label="Hand over" onClick={() => setSettling(true)} className="flex h-9 items-center gap-1.5 rounded-full border-[1.5px] border-ink px-3.5 text-[14px] font-medium">{j.stages[j.stage]}<Icon name="arrow" size={16} /></button>
            : <button data-testid="next-stage" aria-label={`Move to ${j.stages[j.stage + 1]}`} title={`Move to ${j.stages[j.stage + 1]}`} onClick={next} className="flex h-9 items-center gap-1.5 rounded-full border-[1.5px] border-ink px-3.5 text-[14px] font-medium">{j.stages[j.stage]}<Icon name="arrow" size={16} /></button>}
          {isReady && c && <button onClick={() => openWhatsApp(readyMessage(j, c, shop.profile), c.phone)} className="flex h-9 items-center gap-1.5 rounded-full bg-ink px-3.5 text-[14px] text-white"><Icon name="bubble" size={16} />Tell {c.callName ?? c.name.split(' ')[0]}</button>}
        </div>
      )}
      {compact && j.status === 'open' && <div className="mt-2"><span className={`inline-flex h-9 items-center rounded-full px-3.5 text-[14px] ${isReady ? 'bg-ink text-white' : 'border-[1.5px] border-ink'}`}>{j.stages[j.stage]}</span></div>}
      {settling && <SettleSheet title={`${c?.name ?? ''}: ${j.title}`} due={due} onPick={(how) => { store.apply(settleEffects(shop, { what: 'job', id: j.id, due, customerId: j.customerId, title: j.title }, how, Date.now(), 'app')); setSettling(false); }} close={() => setSettling(false)} />}
    </li>
  );
}

/** How the balance was paid when something is handed over or a visit is done. A tap saves. */
export function SettleSheet({ title, due, onPick, close }: { title: string; due: number; onPick: (how: 'paid' | 'upi' | 'khata' | 'none') => void; close: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }); }, []);
  return (
    <div ref={ref} data-testid="settle" className="mt-4 rounded-3xl bg-fill p-5">
      <div className="text-[14px] text-muted">{title}</div>
      {due > 0 ? <><div className="amount mt-1 !text-[40px]">{formatINR(due)}</div><div className="mt-1 text-[20px] font-bold">Cash, UPI or khata?</div></> : <div className="mt-1 text-[20px] font-bold">Nothing left to pay.</div>}
      <div className="mt-4 flex flex-col gap-2">
        {due > 0 ? (<>
          <button onClick={() => onPick('paid')} className="btn-main btn-big">Cash</button>
          <button onClick={() => onPick('upi')} className="btn-main btn-big">UPI</button>
          <button onClick={() => onPick('khata')} className="btn btn-big bg-white">Add to khata (udhaar)</button>
        </>) : <button onClick={() => onPick('none')} className="btn-main btn-big">Done</button>}
        <button onClick={close} className="min-h-[44px] text-[15px] text-muted underline underline-offset-[3px]">Cancel</button>
      </div>
    </div>
  );
}

export function JobForm({ done }: { done: () => void }) {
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
    <form data-testid="job-form" className="space-y-2.5 rounded-3xl bg-fill p-5 [&_.field]:bg-white" onSubmit={(e) => { e.preventDefault(); if (v.who.trim() && v.title.trim() && !bad) save(); }}>
      <div className="text-[20px] font-bold">New {cfg.one.toLowerCase()}</div>
      <input list="people" aria-label="Customer" placeholder="Customer name" value={v.who} onChange={(e) => setV({ ...v, who: e.target.value })} className="field" />
      <datalist id="people">{shop.customers.map((c) => <option key={c.id} value={c.name} />)}</datalist>
      <input aria-label="What" placeholder={`What: ${trade.services[0]?.name ?? 'item'}`} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} className="field" />
      <div className="grid grid-cols-2 gap-2">
        <input aria-label="Price" inputMode="numeric" placeholder="Price ₹" value={v.price} onChange={(e) => setV({ ...v, price: e.target.value.replace(/\D/g, '') })} className="field" />
        <input aria-label="Advance" inputMode="numeric" placeholder="Advance ₹" value={v.advance} onChange={(e) => setV({ ...v, advance: e.target.value.replace(/\D/g, '') })} className="field" />
      </div>
      <label className="block text-sm text-muted">Ready by<input type="datetime-local" value={v.due} onChange={(e) => setV({ ...v, due: e.target.value })} className="field mt-1" /></label>
      {bad && <div role="alert" className="text-sm text-red-700">The advance is more than the price.</div>}
      <button disabled={!v.who.trim() || !v.title.trim() || bad} className="btn-main btn-big w-full">Save</button>
    </form>
  );
}

// ------------------------------------------------------------------ bookings

function Bookings({ open, adding, setAdding }: { open: (id: string) => void; adding: boolean; setAdding: (b: boolean) => void }) {
  const shop = useShop();
  const trade = tradeOf(shop.profile?.trade);
  const [day, setDay] = useState(0);
  const start = useMemo(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); }, []);
  const from = start + day * DAY, to = from + DAY;
  const list = (shop.bookings ?? []).filter((b) => b.at >= from && b.at < to && b.status !== 'cancelled').sort((a, b) => a.at - b.at);
  const gaps = freeGaps(list, from, Date.now());
  // bookings and free gaps, in time order
  const rows: { at: number; b?: Booking; gap?: [number, number] }[] = [...list.map((b) => ({ at: b.at, b })), ...(list.length ? gaps.map(([x, z]) => ({ at: x, gap: [x, z] as [number, number] })) : [])].sort((x, y) => x.at - y.at);
  return (
    <div className="px-6">
      {adding && <div className="mb-6"><BookingForm day={from} done={() => setAdding(false)} /></div>}
      <div className="no-scrollbar -mx-6 flex gap-1 overflow-x-auto px-6">
        {Array.from({ length: 7 }, (_, i) => {
          const at = start + i * DAY;
          const n = (shop.bookings ?? []).filter((b) => b.at >= at && b.at < at + DAY && b.status === 'booked').length;
          return (
            <button key={i} data-day={i} onClick={() => setDay(i)} aria-pressed={day === i} aria-label={`${dateShort(at)}${n ? `, ${n} booked` : ''}`} className={`flex h-[68px] min-w-[62px] shrink-0 flex-col items-center justify-center rounded-[18px] ${day === i ? 'bg-ink text-white' : ''}`}>
              <span className={`text-[13px] ${day === i ? 'text-white/80' : 'text-muted'}`}>{i === 0 ? 'Today' : new Date(at).toLocaleDateString('en-IN', { weekday: 'short' })}</span>
              <span className="text-[19px] font-bold tabular-nums">{new Date(at).getDate()}</span>
              {n > 0 && day !== i && <span className="mt-0.5 h-1 w-1 rounded-full bg-ink" />}
            </button>
          );
        })}
      </div>
      {list.length === 0 && <div className="mt-6"><Empty text={`Nothing booked ${day === 0 ? 'today' : `for ${dateShort(from)}`}. Say: “${trade.examples.find((e) => /baje|am|pm/.test(e)) ?? 'Priya kal 4 baje'}”`} /></div>}
      <ul className="mt-5 space-y-5">
        {rows.map((r) => r.b ? <BookingCard key={r.b.id} b={r.b} open={open} /> : (
          <li key={`g${r.at}`} className="ms-[88px] rounded-2xl border border-dashed border-[#D5D5D2] px-4 py-2.5 text-[15px] text-muted">Free {hm(Math.ceil(r.gap![0] / 900000) * 900000)} – {hm(r.gap![1])}</li>
        ))}
      </ul>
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
  const state = { done: `Done${b.paid === 'paid' ? ' · paid' : b.paid === 'khata' ? ' · on khata' : ''}`, no_show: 'Did not come', cancelled: 'Cancelled', booked: '' }[b.status];
  return (
    <li data-testid="booking" className="flex gap-4">
      <div className="w-[72px] shrink-0 pt-0.5 text-[15px] tabular-nums text-muted">{compact ? dateShort(b.at).replace(/,.*/, '') : ''}{compact ? <br /> : null}{hm(b.at)}</div>
      <div className="min-w-0 flex-1">
        <button className="flex w-full items-baseline justify-between gap-3 text-start" onClick={() => c && open?.(c.id)}>
          <span className={`text-[18px] ${b.status !== 'booked' ? 'line-through decoration-1 opacity-60' : ''}`}>{who.split(' ')[0]}</span>
          {b.price ? <span className="shrink-0 text-[18px] tabular-nums">{formatINR(b.price)}</span> : null}
        </button>
        <div className="text-[15px] text-muted">{b.service} · {b.minutes} min{state ? ` · ${state}` : ''}</div>
        {b.status === 'booked' && !compact && (
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <button data-testid="came" onClick={() => setSettling(true)} className="h-11 rounded-full bg-ink px-5 text-[15px] font-medium text-white">Arrived / Done</button>
            {past && <button onClick={() => status('no_show')} className="min-h-[44px] text-[15px] text-muted underline underline-offset-[3px]">Didn’t come</button>}
            <button onClick={() => status('cancelled')} className="min-h-[44px] text-[15px] text-muted underline underline-offset-[3px]">Cancel</button>
          </div>
        )}
        {settling && <SettleSheet title={`${who}: ${b.service}`} due={b.price ?? 0} onPick={(how) => { store.apply(settleEffects(shop, { what: 'booking', id: b.id, due: b.price ?? 0, customerId: b.customerId, title: b.service }, how, Date.now(), 'app')); setSettling(false); }} close={() => setSettling(false)} />}
      </div>
    </li>
  );
}

export function BookingForm({ day, done }: { day: number; done: () => void }) {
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
    <form data-testid="booking-form" className="space-y-2.5 rounded-3xl bg-fill p-5 [&_.field]:bg-white" onSubmit={(e) => { e.preventDefault(); if (v.who.trim() && at) save(); }}>
      <div className="text-[20px] font-bold">New {booking.one.toLowerCase()}</div>
      <input list="people2" aria-label="Name" placeholder="Name" value={v.who} onChange={(e) => setV({ ...v, who: e.target.value })} className="field" />
      <datalist id="people2">{shop.customers.map((c) => <option key={c.id} value={c.name} />)}</datalist>
      <input list="services" aria-label="Service" placeholder="Service" value={v.service} onChange={(e) => setV({ ...v, service: e.target.value })} className="field" />
      <datalist id="services">{list.map((s) => <option key={s.name} value={s.name}>{s.price ? formatINR(s.price) : ''}</option>)}</datalist>
      <input aria-label="When" type="datetime-local" value={v.at} onChange={(e) => setV({ ...v, at: e.target.value })} className="field" />
      {clash && <div className="text-sm text-red-700">Overlaps {shop.customers.find((c) => c.id === clash.customerId)?.name ?? clash.who} at {hm(clash.at)}.</div>}
      <button disabled={!v.who.trim() || !at} className="btn-main btn-big w-full">Save</button>
    </form>
  );
}

export const Empty = ({ text }: { text: string }) => <div className="rounded-3xl bg-fill px-5 py-6 text-[15px] text-muted">{text}</div>;

// ------------------------------------------------------------------ plans (tiffin, fees, memberships)

/** Each plan with this month so far. Bill and skip go through the same read-back as voice. */
export function PlansView({ open }: { open: (id: string) => void }) {
  const shop = useShop();
  const a = useAssistantCtx();
  const trade = tradeOf(shop.profile?.trade);
  const l = layoutOf(shop.profile);
  const now = Date.now();
  const month = `${new Date(now).getFullYear()}-${String(new Date(now).getMonth() + 1).padStart(2, '0')}`;
  const monthName = new Date(now).toLocaleDateString('en-IN', { month: 'long' });
  const plans = shop.subscriptions.filter((s) => !s.stopped);
  const stopped = shop.subscriptions.filter((s) => s.stopped);
  const total = plans.reduce((t, s) => t + (s.billed?.[month] ? 0 : planBill(s, month, now)?.amount ?? 0), 0);
  const offToday = plans.filter((s) => s.pauses.some((p) => p.from <= now && now <= p.to));
  const [sel, setSel] = useState<string | null>(null);
  const say = (text: string) => a.send(text, 'app', undefined, 'tap');
  const unit = (l.plan?.many ?? 'plans').toLowerCase();
  return (
    <div className="px-6">
      <div className="grid grid-cols-2 gap-3">
        <div><div className="text-[30px] font-bold leading-tight tabular-nums">{plans.length - offToday.length}</div><div className="text-[14px] text-muted">{unit} today</div></div>
        <div><div className="text-[30px] font-bold leading-tight tabular-nums">{offToday.length ? offToday.length : formatINR(total)}</div><div className="truncate text-[14px] text-muted">{offToday.length ? `off today · ${offToday.map((s) => shop.customers.find((c) => c.id === s.customerId)?.name.split(' ')[0]).filter(Boolean).join(', ')}` : 'not billed yet'}</div></div>
      </div>
      {plans.length === 0 && <div className="mt-6"><Empty text={`No ${unit} yet. Say: “${trade.examples.find((e) => /roz|har mahine/.test(e)) ?? 'Neha roz lunch tiffin 90 rupay'}”`} /></div>}
      <ul className="mt-6">
        {plans.map((s) => {
          const c = shop.customers.find((x) => x.id === s.customerId);
          const bill = planBill(s, month, now);
          const pausedToday = s.pauses.some((p) => p.from <= now && now <= p.to);
          const nextPause = s.pauses.filter((p) => p.to >= now).sort((x, y) => x.from - y.from)[0];
          const off = nextPause ? `${pausedToday ? 'off today' : 'off'} ${dateShort(nextPause.from)}${dateShort(nextPause.to) !== dateShort(nextPause.from) ? ` – ${dateShort(nextPause.to)}` : ''}` : '';
          const isSel = sel === s.id;
          const rate = `${formatINR(s.rate ?? 0)} / ${s.repeat === 'monthly' ? 'month' : 'day'}`;
          return (
            <li key={s.id} data-testid="plan" className={isSel ? 'my-2 rounded-3xl bg-fill p-5' : 'border-b border-line'}>
              <button onClick={() => setSel(isSel ? null : s.id)} aria-expanded={isSel} className={`flex w-full items-center gap-3 text-start ${isSel ? '' : 'min-h-[64px] py-2.5'}`}>
                <span className="min-w-0 flex-1">
                  <span className="block text-[18px]">{c?.name ?? '—'}</span>
                  <span className="block text-[15px] text-muted">{s.item} · {isSel ? (s.repeat === 'monthly' ? 'monthly' : 'daily') : rate}{off ? ` · ${off}` : ''}</span>
                </span>
                {isSel ? <span className="shrink-0 text-[18px] tabular-nums">{rate}</span> : <Icon name="chevron" size={20} className="text-muted rtl:-scale-x-100" />}
              </button>
              {isSel && c && (
                <>
                  <div className="mt-4 rounded-2xl bg-white px-4 py-3 text-[16px]">
                    {s.billed?.[month] ? <>{monthName}: billed</> : bill?.monthly ? <>{monthName}: <b className="tabular-nums">{formatINR(bill.amount)}</b></> : <>{monthName}: {bill?.count ?? 0} days × {formatINR(s.rate ?? 0)} = <b className="tabular-nums">{formatINR(bill?.amount ?? 0)}</b></>}
                    {!!bill?.skipped && <div className="text-[15px] text-muted">{bill.skipped} day{bill.skipped === 1 ? '' : 's'} off, not charged</div>}
                  </div>
                  <div className="mt-3 flex flex-col gap-2">
                    {!s.billed?.[month] && !!bill?.amount && <button onClick={() => say(`${c.name} ka ${s.item} ka is mahine ka bill`)} className="btn-main btn-big">Bill {formatINR(bill.amount)} to khata</button>}
                    <div className="grid grid-cols-2 gap-2">
                      {s.repeat !== 'monthly' && <button onClick={() => say(`${c.name} ka ${s.item} kal nahi`)} className="btn bg-white">Off tomorrow</button>}
                      <button onClick={() => say(`${c.name} ka ${s.item} hamesha band`)} className="btn bg-white">Stop</button>
                    </div>
                    <button onClick={() => open(c.id)} className="min-h-[44px] text-[15px] text-muted underline underline-offset-[3px]">Open {c.name.split(' ')[0]}’s page</button>
                  </div>
                </>
              )}
            </li>
          );
        })}
      </ul>
      {stopped.length > 0 && <div className="mt-4 text-[14px] text-muted">Stopped: {stopped.map((s) => shop.customers.find((c) => c.id === s.customerId)?.name).filter(Boolean).join(', ')}</div>}
    </div>
  );
}
