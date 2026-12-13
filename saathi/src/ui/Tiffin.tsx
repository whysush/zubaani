// The tiffin screens: what to cook, whom it goes to, and the plans behind both. The numbers are read from the plans
// each time (core/tiffin.ts), so a pause said by voice shows here at once. Buttons save at once and can be taken back.
import { useMemo, useState } from 'react';
import { store, useShop } from '../store';
import { Effect } from '../core/engine';
import { newId } from '../core/ledger';
import { formatINR } from '../core/numbers';
import { placeText } from '../core/place';
import { pausedOn } from '../core/deliveries';
import { tradeOf } from '../core/trades';
import { planLine } from '../core/tiffinTalk';
import { dietOn, dietSplit, dietText } from '../core/diet';
import { upiLink, validUpiId } from '../core/khata';
import { msg } from '../core/lang/messages';
import { openWhatsApp } from '../statement';
import { addDays, backlogOf, boardOf, countOf, dateText, dayStart, FOREVER, itemFor, Meal, MealGroup, mealOf, MealRow, MEALS, mealsBetween, MealStatus, MEAL_NAME, monthOf, onWayText, overdue, pendingDues, earnedIn, ROAD, STAGE, planState, qtyOf } from '../core/tiffin';
import { Customer, ShopData, Subscription } from '../core/types';
import { Avatar, Icon } from './kit';

const save = (effects: Effect[]) => store.apply(effects);
const iso = (at: number) => { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const fromIso = (v: string) => { const [y, m, d] = v.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
const first = (c: Customer) => c.name.split(' ')[0];
const usual = (shop: ShopData, m: Meal) => (shop.profile?.services?.length ? shop.profile.services : tradeOf('tiffin').services).find((x) => x.name.toLowerCase().includes(m))?.price ?? 100;
const setPlan = (s: Subscription, next: Partial<Subscription>): Effect => ({ type: 'subscription', next: { ...s, ...next, change: { id: newId('u'), at: Date.now(), before: s } } });

const Seg = <T extends string>({ value, set, items, testid }: { value: T; set: (v: T) => void; items: [T, string][]; testid?: string }) => (
  <div className="seg" data-testid={testid}>{items.map(([k, l]) => <button type="button" key={k} data-seg={k} aria-pressed={value === k} onClick={() => set(k)} className="!px-1">{l}</button>)}</div>
);

/** The kitchen count for today or tomorrow: how many of each meal, for whom, and who is off. */
export function KitchenCard({ open, go }: { open: (id: string) => void; go?: () => void }) {
  const shop = useShop();
  const [day, setDay] = useState<'today' | 'tomorrow'>('today');
  const now = Date.now(), at = day === 'today' ? now : addDays(now, 1);
  const b = useMemo(() => boardOf(shop, at), [shop, at]);
  const off = [...new Map(b.off.map((x) => [x.customer.id, x])).values()];
  const shown = MEALS.filter((m) => m !== 'breakfast' || countOf(b, m) > 0);
  const special = [...new Map(b.meals.flatMap((g) => g.rows).filter((r) => r.customer.prefs?.length).map((r) => [r.customer.id, r.customer])).values()];
  return (
    <section data-testid="kitchen" className="rounded-[28px] bg-fill px-5 pb-5 pt-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[13px] font-bold uppercase tracking-[.06em] text-muted">To cook</h2>
        <div className="w-[196px]"><Seg testid="kitchen-day" value={day} set={setDay} items={[['today', 'Today'], ['tomorrow', 'Tomorrow']]} /></div>
      </div>
      <div className={`mt-4 grid gap-2.5 ${shown.length > 2 ? 'grid-cols-3' : 'grid-cols-2'}`}>
        {shown.map((m) => {
          const g = b.meals.find((x) => x.meal === m);
          return (
            <div key={m} data-testid={`count-${m}`} data-count={g?.count ?? 0} className="rounded-[22px] bg-white px-4 py-3.5">
              <div className="text-[15px] text-muted">{MEAL_NAME[m]}</div>
              <div className="text-[46px] font-bold leading-none tracking-[-0.02em] tabular-nums">{g?.count ?? 0}</div>
              {!!g && <div data-testid="kitchen-diet" className="mt-1.5 text-[14px] leading-snug">{dietSplit(g.rows, at)}</div>}
            </div>
          );
        })}
      </div>
      {day === 'today' && b.total > 0 && <div data-testid="kitchen-stages" className="mt-2.5 flex justify-between rounded-[18px] bg-white px-4 py-3 text-center">{ROAD.map((k) => { const n = b.meals.flatMap((g) => g.rows).filter((r) => r.status === k).reduce((x, r) => x + r.qty, 0); return <span key={k} className={n ? '' : 'text-muted'}><b className="block text-[18px] leading-tight tabular-nums">{n}</b><span className="text-[12px]">{STAGE[k]}</span></span>; })}</div>}
      {b.meals.map((g) => (
        <p key={g.meal} className="mt-3 text-[15px] leading-snug"><b>{MEAL_NAME[g.meal]}:</b> {g.rows.map((r, i) => (
          <span key={r.sub.id}>{i > 0 && ', '}<button onClick={() => open(r.customer.id)} className="hover:underline">{first(r.customer)}{r.qty > 1 ? ` ×${r.qty}` : ''}</button></span>))}</p>
      ))}
      {!b.total && <p className="mt-3 text-[15px] text-muted">Nothing to cook {day}.</p>}
      {special.length > 0 && (
        <div className="mt-3 border-t border-[#E9E9E6] pt-3"><div className="text-[13px] font-bold text-muted">Special food</div>
          {special.map((c) => <div key={c.id} className="mt-1 text-[15px]">{first(c)}: {c.prefs!.join(', ')}</div>)}
        </div>
      )}
      {off.length > 0 && <div data-testid="off-list" className="mt-3 border-t border-[#E9E9E6] pt-3 text-[15px]"><b>Off {day}:</b> {off.map((x) => `${first(x.customer)}${x.until && x.until < FOREVER ? ` (back ${dateText(addDays(x.until, 1))})` : ''}`).join(', ')}</div>}
      {go && b.total > 0 && day === 'today' && <button data-testid="open-deliveries" onClick={go} className="btn-main btn-big mt-4 w-full">{b.left ? `Open orders · ${b.left} to go` : 'All delivered'}</button>}
    </section>
  );
}

const STATUS = STAGE;
const mark = (rows: MealRow[], to: MealStatus, at: number) => save(rows.map((r): Effect => ({ type: 'meal', subId: r.sub.id, day: dayStart(at), to, id: newId('m'), at: Date.now(), source: 'app' })));
const tell = (shop: ShopData, r: MealRow) => openWhatsApp(onWayText(first(r.customer), r.meal, shop.settings.lang !== 'en', shop.profile?.name), r.customer.phone);
const NEXT: Partial<Record<MealStatus, [MealStatus, string, string]>> = { pending: ['prep', 'Start cooking', 'Cook'], prep: ['ready', 'Mark ready', 'Ready'], ready: ['out', 'Send out', 'Send'], out: ['done', 'Mark delivered', 'Delivered'] };
const DIETS: Record<string, string> = { veg: 'Veg', nonveg: 'Non-veg', jain: 'Jain', fast: 'Upvaas' };
const DietTag = ({ c, at }: { c: Customer; at: number }) => { const d = dietOn(c, at); return d ? <span data-testid="diet-tag" className={`ms-2 inline-block rounded-full px-2 py-0.5 align-middle text-[12px] font-medium ${d === 'nonveg' ? 'bg-ink text-white' : d === 'fast' || d === 'jain' ? 'border border-ink' : 'bg-fill2'}`}>{DIETS[d]}</span> : null; };

/** Every order of the day by stage: to cook, cooking, ready, on the way, delivered. Late ones from before come first. */
export function OrdersView({ open }: { open: (id: string) => void }) {
  const shop = useShop(), now = Date.now();
  const [day, setDay] = useState<'0' | '1'>('0'), [stage, setStage] = useState<MealStatus | null>(null);
  const at = addDays(now, Number(day)), b = useMemo(() => boardOf(shop, at), [shop, at]), late = useMemo(() => backlogOf(shop, now), [shop]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = b.meals.flatMap((g) => g.rows), n = (k: MealStatus) => rows.filter((r) => r.status === k).reduce((x, r) => x + r.qty, 0), missed = n('skipped');
  return (
    <div className="px-6">
      <Seg value={day} set={(v) => { setDay(v); setStage(null); }} items={[['0', 'Today'], ['1', 'Tomorrow']]} />
      {day === '0' && <>
        <div data-testid="stages" className="mt-4 grid grid-cols-5 gap-1.5">
          {ROAD.map((k) => <button key={k} data-stage={k} data-n={n(k)} aria-pressed={stage === k} onClick={() => setStage(stage === k ? null : k)} className={`rounded-[18px] px-1 py-2.5 text-center ${stage === k ? 'bg-ink text-white' : 'bg-fill'}`}><span className="block text-[24px] font-bold leading-none tabular-nums">{n(k)}</span><span className={`mt-1 block text-[12px] leading-tight ${stage === k ? '' : 'text-muted'}`}>{STAGE[k]}</span></button>)}
        </div>
        {missed > 0 && <p className="mt-2 text-[14px] text-red-700">{missed} missed today, not charged</p>}
        <Backlog rows={late} open={open} />
      </>}
      {!b.total && <div className="mt-6 rounded-3xl bg-fill px-5 py-6 text-[15px] text-muted">No meals are due {day === '0' ? 'today' : 'tomorrow'}.</div>}
      {b.meals.map((g) => <Round key={g.meal} g={g} at={at} stage={stage} live={day === '0'} open={open} />)}
    </div>
  );
}
/** Meals nobody marked as delivered or missed: each needs one answer, because it decides the bill. */
export function Backlog({ rows, open }: { rows: (MealRow & { day: number })[]; open: (id: string) => void }) {
  if (!rows.length) return null;
  return (
    <section data-testid="backlog" className="mt-6 rounded-[24px] border border-ink px-4 pb-2 pt-4">
      <h2 className="text-[16px] font-bold">Backlog · {rows.length}</h2><p className="text-[14px] text-muted">Did these arrive? A missed meal is not charged.</p>
      <ul className="mt-2">{rows.slice(0, 12).map((r) => (
        <li key={r.sub.id + r.day} className="border-t border-line py-3"><button onClick={() => open(r.customer.id)} className="block text-start text-[16px]">{r.customer.name} <span className="text-muted">· {r.meal}, {dayStart(r.day) === dayStart(Date.now()) ? 'today' : dateText(r.day)}</span></button>
          <div className="mt-2 flex gap-2"><button data-testid="late-done" onClick={() => mark([r], 'done', r.day)} className="chip !bg-ink !text-white">Delivered</button><button data-testid="late-missed" onClick={() => mark([r], 'skipped', r.day)} className="chip">Missed</button></div></li>))}</ul>
    </section>
  );
}
function Round({ g, at, stage, live, open }: { g: MealGroup; at: number; stage: MealStatus | null; live: boolean; open: (id: string) => void }) {
  const shop = useShop(), [sel, setSel] = useState<string | null>(null);
  const rows = stage ? g.rows.filter((r) => r.status === stage) : g.rows, split = dietSplit(g.rows, at);
  // the next push for the whole meal: the stage furthest behind moves first
  const from = live ? ROAD.slice(0, 4).find((k) => g.rows.some((r) => r.status === k)) : undefined, batch = from ? g.rows.filter((r) => r.status === from) : [], next = from && NEXT[from];
  if (!rows.length) return null;
  return (
    <section className="mt-7" data-testid={`round-${g.meal}`}>
      <div className="flex items-baseline justify-between"><h2 className="text-[20px] font-bold">{MEAL_NAME[g.meal]} · {g.count}</h2>{live && <span className="text-[14px] text-muted tabular-nums">{g.done} of {g.count} delivered</span>}</div>
      {split && <div data-testid="diet-split" className="mt-0.5 text-[15px] text-muted">{split}</div>}
      <ul className="mt-2 border-t border-line">
        {rows.map((r) => {
          const on = sel === r.sub.id, where = placeText(r.customer, 'Flat'), step = NEXT[r.status];
          return (
            <li key={r.sub.id} data-testid="stop" data-status={r.status} className="border-b border-line">
              <div className="flex min-h-[72px] items-center gap-3">
                <button onClick={() => setSel(on ? null : r.sub.id)} aria-expanded={on} className="min-w-0 flex-1 py-2.5 text-start">
                  <span className={`block text-[17px] ${r.status === 'done' ? 'text-muted' : ''}`}>{r.customer.name}{r.qty > 1 ? ` ×${r.qty}` : ''}<DietTag c={r.customer} at={at} /></span>
                  <span className="line-clamp-2 text-[14px] text-muted">{[live ? <b key="s" className={r.status === 'skipped' ? 'font-medium text-red-700' : 'font-medium text-ink'}>{STATUS[r.status]}</b> : null, where, r.customer.prefs?.join(', ')].filter(Boolean).map((x, i) => <span key={i}>{i > 0 && ' · '}{x}</span>)}</span>
                </button>
                {live && r.status === 'out' && <button data-testid="tell" aria-label={`Tell ${r.customer.name} on WhatsApp that it is on the way`} onClick={() => tell(shop, r)} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-fill2"><Icon name="bubble" size={19} /></button>}
                {live && step ? <button data-testid="step" data-to={step[0]} onClick={() => mark([r], step[0], at)} className="min-h-[44px] shrink-0 rounded-full bg-fill2 px-4 text-[15px] font-medium active:bg-brand-100">{step[2]}</button> : live && r.status === 'done' ? <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink text-white"><Icon name="tick" size={17} stroke={2.4} /></span> : null}
              </div>
              {on && live && (
                <div className="sheet-in flex flex-wrap gap-2 pb-4">
                  {([...ROAD, 'skipped'] as MealStatus[]).filter((k) => k !== r.status).map((k) => <button key={k} data-to={k} onClick={() => { mark([r], k, at); setSel(null); }} className="chip active:bg-fill2">{STATUS[k]}</button>)}
                  <button onClick={() => open(r.customer.id)} className="chip active:bg-fill2">Open page</button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {next && !stage && batch.length > 1 && <button data-testid={`all-${g.meal}`} data-to={next[0]} onClick={() => mark(batch, next[0], at)} className="btn-main btn-big mt-4 w-full">{next[1]}: {batch.length === g.rows.length ? 'all ' : ''}{batch.reduce((x, r) => x + r.qty, 0)}</button>}
    </section>
  );
}

/** Payments waiting, the late ones first, each with a reminder on WhatsApp. */
export function DuesCard({ open, all }: { open: (id: string) => void; all: () => void }) {
  const shop = useShop(), now = Date.now(), list = useMemo(() => overdue(shop, now), [shop]), total = list.reduce((n, x) => n + x.owes, 0), late = list.filter((x) => x.late); // eslint-disable-line react-hooks/exhaustive-deps
  if (!list.length) return null;
  return (
    <section data-testid="udhaar">
      <div className="flex items-baseline justify-between"><h2 className="sec">Payments due</h2><span className="text-[15px] font-bold tabular-nums">{formatINR(total)}</span></div>
      {late.length > 0 && <p data-testid="late-pay" className="mb-1 text-[15px] text-red-700">{late.length} late: {formatINR(late.reduce((n, x) => n + x.owes, 0))}</p>}
      <ul className="border-t border-line">{list.slice(0, 5).map((x) => (
        <li key={x.customer.id} data-testid="udhaar-row" data-late={x.late} className="flex min-h-[60px] items-center gap-3 border-b border-line py-2">
          <button onClick={() => open(x.customer.id)} className="min-w-0 flex-1 text-start"><span className="block truncate text-[16px]">{x.customer.name}</span><span className={`block text-[13px] ${x.late ? 'text-red-700' : 'text-muted'}`}>{x.days} day{x.days === 1 ? '' : 's'}{x.late ? ' · late' : ''}</span></button>
          <span className={`shrink-0 text-[16px] font-bold tabular-nums ${x.late ? 'text-red-700' : ''}`}>{formatINR(x.owes)}</span>
          <button data-testid="remind" aria-label={`Remind ${x.customer.name} on WhatsApp`} onClick={() => openWhatsApp(remindText(shop, x.customer, x.owes), x.customer.phone)} className="min-h-[44px] shrink-0 rounded-full bg-fill2 px-3.5 text-[14px] font-medium">Remind</button>
        </li>))}</ul>
      <button onClick={all} className="mt-1 flex min-h-[44px] items-center gap-1 text-[15px] font-medium">{list.length > 5 ? `See all ${list.length}` : 'See all'}<Icon name="chevron" size={16} className="rtl:-scale-x-100" /></button>
      <p className="text-[13px] text-muted">Remind opens WhatsApp with the message written. You press send.</p>
    </section>
  );
}
const remindText = (shop: ShopData, c: Customer, owes: number) => { const id = shop.settings.upiId, upi = id && validUpiId(id) ? id : null, name = shop.profile?.name ?? shop.settings.shopName ?? ''; return msg(shop.settings.lang, upi ? 'remindTextUpi' : 'remindText', { name: c.callName ?? c.name.split(' ')[0], amt: formatINR(owes), link: upi ? upiLink(upi, name, owes, `${name} tiffin`) : '' }) + (name ? ` – ${name}` : ''); };

/** Earnings: meals delivered are earned, money in hand is received, the rest is still to come. */
export function EarningsCard({ go }: { go: () => void }) {
  const shop = useShop(), now = Date.now(), [p, setP] = useState<'day' | 'week' | 'month'>('day');
  const d = new Date(now), from = p === 'day' ? dayStart(now) : p === 'week' ? addDays(now, -((d.getDay() + 6) % 7)) : new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  const e = useMemo(() => earnedIn(shop, { from, to: now }), [shop, from]), b = useMemo(() => boardOf(shop, now), [shop]); // eslint-disable-line react-hooks/exhaustive-deps
  const bars = useMemo(() => Array.from({ length: 7 }, (_, i) => { const f = addDays(now, i - 6); return { f, v: earnedIn(shop, { from: f, to: addDays(f, 1) - 1 }).worth }; }), [shop]), max = Math.max(1, ...bars.map((x) => x.v)); // eslint-disable-line react-hooks/exhaustive-deps
  const more = b.meals.flatMap((g) => g.rows).filter((r) => r.status !== 'done' && r.status !== 'skipped').reduce((n, r) => n + r.qty * (r.sub.rate ?? 0), 0);
  return (
    <section data-testid="earnings" className="rounded-[28px] bg-fill px-5 pb-5 pt-5">
      <div className="flex items-center justify-between gap-3"><h2 className="text-[13px] font-bold uppercase tracking-[.06em] text-muted">Earnings</h2><div className="w-[220px]"><Seg value={p} set={setP} items={[['day', 'Today'], ['week', 'Week'], ['month', 'Month']]} /></div></div>
      <div data-testid="earned" className="mt-4 text-[42px] font-bold leading-none tracking-[-0.02em] tabular-nums">{formatINR(e.worth)}</div>
      <div className="mt-1.5 text-[15px] text-muted">earned from {e.meals} meal{e.meals === 1 ? '' : 's'} delivered{p === 'day' && more > 0 ? `, ${formatINR(more)} more when the rest arrive` : ''}</div>
      <div className="mt-4 grid grid-cols-2 gap-2.5"><button onClick={go} className="rounded-[20px] bg-white px-4 py-3 text-start"><span className="block text-[22px] font-bold tabular-nums">{formatINR(e.received)}</span><span className="text-[14px] text-muted">money received</span></button><div className="rounded-[20px] bg-white px-4 py-3"><span className="block text-[22px] font-bold tabular-nums">{formatINR(pendingDues(shop).total)}</span><span className="text-[14px] text-muted">still to collect</span></div></div>
      <div className="mt-5 flex h-24 items-end gap-2" role="img" aria-label={`Earned in the last 7 days: ${bars.map((x) => `${dateText(x.f)} ${formatINR(x.v)}`).join(', ')}`}>{bars.map((x, i) => <div key={x.f} className="flex h-full flex-1 flex-col items-center gap-1.5"><div className="flex w-full flex-1 items-end"><div title={formatINR(x.v)} className={`w-full rounded-[8px] ${i === 6 ? 'bg-ink' : 'bg-[#DADAD6]'}`} style={{ height: `${Math.max(4, (x.v / max) * 100)}%` }} /></div><span className={`text-[12px] ${i === 6 ? 'font-bold' : 'text-muted'}`}>{i === 6 ? 'Today' : new Date(x.f).toLocaleDateString('en-IN', { weekday: 'short' })}</span></div>)}</div>
      <p className="mt-2 text-[13px] text-muted">Earned each day, last 7 days</p>
    </section>
  );
}
const Num = ({ v, l }: { v: string; l: string }) => <div className="min-w-0"><div className="truncate text-[26px] font-bold leading-tight tabular-nums">{v}</div><div className="text-[14px] leading-tight text-muted">{l}</div></div>;

/** Every customer with a plan: running, off, about to start, ended. */
export function PlanList({ open, adding, setAdding }: { open: (id: string) => void; adding: boolean; setAdding: (b: boolean) => void }) {
  const shop = useShop(), now = Date.now();
  const all = shop.subscriptions.filter((s) => !s.once && shop.customers.some((c) => c.id === s.customerId));
  const live = all.filter((s) => planState(s, now) !== 'ended'), ended = all.filter((s) => planState(s, now) === 'ended' && !live.some((x) => x.customerId === s.customerId && mealOf(x) === mealOf(s)));
  const people = shop.customers.filter((c) => live.some((s) => s.customerId === c.id)).sort((a, b) => a.name.localeCompare(b.name)), n = (k: string) => new Set(live.filter((s) => planState(s, now) === k).map((s) => s.customerId)).size;
  return (
    <div className="px-6">
      {adding && <div className="mb-6 rounded-3xl bg-fill p-5 [&_.field]:bg-white"><h2 className="mb-3 text-[20px] font-bold">New plan</h2><PlanForm done={() => setAdding(false)} /></div>}
      <div className="grid grid-cols-3 gap-3"><Num v={String(people.length)} l="on a plan" /><Num v={String(n('paused'))} l="off today" /><Num v={String(n('starts'))} l="starting soon" /></div>
      {!people.length && <div className="mt-6 rounded-3xl bg-fill px-5 py-6 text-[15px] text-muted">No plans yet. Say “Rahul ko kal se lunch do, 100 rupees per meal”, or tap New.</div>}
      <ul className="mt-6">
        {people.map((c) => (
          <li key={c.id} data-testid="plan" className="border-b border-line">
            <button onClick={() => open(c.id)} className="flex min-h-[68px] w-full items-center gap-4 py-3 text-start">
              <Avatar name={c.name} size="h-11 w-11 text-[16px]" />
              <span className="min-w-0 flex-1"><span className="block text-[17px]">{c.name}</span>{live.filter((s) => s.customerId === c.id).map((s) => <span key={s.id} className="block text-[14px] leading-snug text-muted">{MEAL_NAME[mealOf(s)]}: {planLine(s, now)}</span>)}</span>
              <Icon name="chevron" size={20} className="text-muted rtl:-scale-x-100" />
            </button>
          </li>
        ))}
      </ul>
      {ended.length > 0 && <p className="mt-4 text-[14px] text-muted">Ended: {[...new Set(ended.map((s) => shop.customers.find((c) => c.id === s.customerId)!.name))].join(', ')}</p>}
    </div>
  );
}

const DAYSETS: [string, string, number[] | undefined][] = [['all', 'Every day', undefined], ['six', 'Mon–Sat', [1, 2, 3, 4, 5, 6]], ['five', 'Mon–Fri', [1, 2, 3, 4, 5]]];
const Lab = ({ text, children }: { text: string; children: React.ReactNode }) => <label className="block"><span className="mb-1 block text-sm font-medium text-muted">{text}</span>{children}</label>;

/** Start a plan, for someone new or known; or change one that is running. */
export function PlanForm({ customer, plan, done }: { customer?: Customer; plan?: Subscription; done: () => void }) {
  const shop = useShop(), tomorrow = addDays(Date.now(), 1);
  const [name, setName] = useState(customer?.name ?? ''), [meal, setMeal] = useState<'lunch' | 'dinner' | 'both'>(plan ? (mealOf(plan) === 'dinner' ? 'dinner' : 'lunch') : 'lunch');
  const [lunch, setLunch] = useState(String(plan?.rate ?? usual(shop, 'lunch'))), [dinner, setDinner] = useState(String(plan?.rate ?? usual(shop, 'dinner')));
  const [days, setDays] = useState(plan?.repeat === 'weekly' && plan.days ? (DAYSETS.find((d) => d[2]?.join() === [...plan.days!].sort().join())?.[0] ?? 'own') : 'all');
  const [start, setStart] = useState(iso(plan?.start ?? tomorrow)), [until, setUntil] = useState(plan?.until ? iso(plan.until) : ''), [qty, setQty] = useState(String(plan ? qtyOf(plan) : 1)), [terms, setTerms] = useState<'daily' | 'weekly' | 'monthly'>(plan?.terms ?? 'monthly');
  const known = customer ?? shop.customers.find((c) => c.name.toLowerCase() === name.trim().toLowerCase()), want: Meal[] = meal === 'both' ? ['lunch', 'dinner'] : [meal];
  const clash = !plan && known && shop.subscriptions.find((s) => s.customerId === known.id && !s.once && want.includes(mealOf(s)) && planState(s, Date.now()) !== 'ended');
  const rate = (m: Meal) => Number(m === 'dinner' ? dinner : lunch), n = Number(qty);
  const ok = name.trim() && want.every((m) => rate(m) > 0 && rate(m) < 5000) && n >= 1 && n <= 50 && start && (!until || fromIso(until) >= fromIso(start)) && !clash;
  const submit = () => {
    if (!ok) return;
    const set = DAYSETS.find((d) => d[0] === days)?.[2], shape = { repeat: days === 'own' ? plan!.repeat : set ? 'weekly' as const : 'daily' as const, days: days === 'own' ? plan!.days : set, qty: n, terms, start: fromIso(start), until: until ? fromIso(until) : undefined };
    if (plan) save([setPlan(plan, { ...shape, rate: rate(mealOf(plan)) })]);
    else {
      const id = known?.id ?? newId('c'), now = Date.now();
      save([...(known ? [] : [{ type: 'customer', customer: { id, name: name.trim(), aliases: [], createdAt: now } } as Effect]),
        ...want.map((m): Effect => ({ type: 'subscription', next: { id: newId('sub'), customerId: id, item: itemFor(m), meal: m, schedule: '', ...shape, rate: rate(m), pauses: [], createdAt: now, source: 'app', change: { id: newId('u'), at: now, before: null } } }))]);
    }
    done();
  };
  return (
    <form className="space-y-3.5" data-testid="plan-form" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      {!customer && <Lab text="Customer"><input data-testid="plan-name" autoFocus list="plan-people" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Name" className="field" /><datalist id="plan-people">{shop.customers.map((c) => <option key={c.id} value={c.name} />)}</datalist></Lab>}
      {!plan && <Seg testid="plan-meal" value={meal} set={setMeal} items={[['lunch', 'Lunch'], ['dinner', 'Dinner'], ['both', 'Both']]} />}
      <div className="grid grid-cols-2 gap-3">
        {want.map((m) => <Lab key={m} text={`${MEAL_NAME[m]}, ₹ a meal`}><input data-testid={`plan-${m}`} inputMode="numeric" value={m === 'dinner' ? dinner : lunch} onChange={(e) => (m === 'dinner' ? setDinner : setLunch)(e.target.value.replace(/[^\d.]/g, ''))} className="field tabular-nums" /></Lab>)}
        <Lab text="Tiffins each time"><input inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, '').slice(0, 2))} className="field tabular-nums" /></Lab>
      </div>
      <Seg value={days} set={setDays} items={[...DAYSETS.map(([k, l]): [string, string] => [k, l]), ...(days === 'own' ? [['own', 'Own days'] as [string, string]] : [])]} />
      <div className="grid grid-cols-2 gap-3">
        <Lab text="Starts"><input type="date" value={start} onChange={(e) => setStart(e.target.value)} className="field" /></Lab>
        <Lab text="Ends (optional)"><input type="date" value={until} min={start} onChange={(e) => setUntil(e.target.value)} className="field" /></Lab>
      </div>
      <div><span className="mb-1 block text-sm font-medium text-muted">They pay</span><Seg value={terms} set={setTerms} items={[['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly']]} /></div>
      {clash && <div role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{known!.name} already has a {mealOf(clash)} plan. Open their page to change it.</div>}
      <p className="text-[14px] text-muted">Each meal is charged when it is delivered. Days off and missed meals are free.</p>
      <div className="grid grid-cols-2 gap-2"><button type="button" onClick={done} className="btn-line">Close</button><button data-testid="plan-save" disabled={!ok} className="btn-main">{plan ? 'Save' : 'Start plan'}</button></div>
    </form>
  );
}

/** Days off, with what changes before it is saved. */
function PauseForm({ subs, done }: { subs: Subscription[]; done: () => void }) {
  const t = addDays(Date.now(), 1), [from, setFrom] = useState(iso(t)), [to, setTo] = useState(iso(addDays(t, 2))), [open, setOpen] = useState(false);
  const a = from ? fromIso(from) : t, b = open ? FOREVER : to ? fromIso(to) : a, ok = !!from && (open || (!!to && b >= a)), n = open ? 0 : subs.reduce((x, s) => x + mealsBetween(s, a, b), 0), worth = open ? 0 : subs.reduce((x, s) => x + mealsBetween(s, a, b) * (s.rate ?? 0), 0);
  return (
    <form data-testid="pause-form" className="space-y-3.5" onSubmit={(e) => { e.preventDefault(); if (ok) { save(subs.map((s): Effect => ({ type: 'pause', subscriptionId: s.id, pause: { id: newId('p'), from: a, to: open ? FOREVER : addDays(b, 1) - 1, source: 'app', createdAt: Date.now() } }))); done(); } }}>
      <div className="grid grid-cols-2 gap-3"><Lab text="First day off"><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="field" /></Lab><Lab text="Last day off"><input type="date" disabled={open} value={open ? '' : to} min={from} onChange={(e) => setTo(e.target.value)} className="field disabled:opacity-40" /></Lab></div>
      <label className="flex min-h-[44px] items-center gap-3 text-[15px]"><input type="checkbox" checked={open} onChange={(e) => setOpen(e.target.checked)} className="h-5 w-5 accent-black" />Until they call</label>
      {ok && !open && <p className="text-[15px]">{n} meal{n === 1 ? '' : 's'} not cooked, <b>{formatINR(worth)}</b> not charged. Back on {dateText(addDays(b, 1))}.</p>}
      <div className="grid grid-cols-2 gap-2"><button type="button" onClick={done} className="btn-line">Close</button><button disabled={!ok} className="btn-main">Pause</button></div>
    </form>
  );
}

/** On a customer's page: their plans, this month, how they like the food. */
export function CustomerPlans({ id }: { id: string }) {
  const shop = useShop(), now = Date.now();
  const [form, setForm] = useState<'add' | 'pause' | Subscription | null>(null);
  const c = shop.customers.find((x) => x.id === id);
  if (!c) return null;
  const mine = shop.subscriptions.filter((s) => s.customerId === id), live = mine.filter((s) => !s.once && planState(s, now) !== 'ended'), m = monthOf(mine, shop.ledger, now), today = boardOf({ customers: [c], subscriptions: mine }, now).meals.flatMap((g) => g.rows);
  const off = live.filter((s) => s.pauses.some((p) => p.to >= now));
  return (
    <section data-testid="customer-plans" className="mt-8">
      <h2 className="sec">Tiffin</h2>
      <div className="border-t border-line">
        {live.map((s) => {
          const p = pausedOn(s, now) ?? s.pauses.filter((x) => x.from > now).sort((x, y) => x.from - y.from)[0];
          return (
            <button key={s.id} onClick={() => setForm(s)} className="row">
              <span className="min-w-0 flex-1"><span className="block text-[17px]">{MEAL_NAME[mealOf(s)]}</span><span className="block text-[14px] text-muted">{planLine(s, now)}{p && p.from > now ? ` · off ${dateText(p.from)}${p.to >= FOREVER ? ' on' : dayStart(p.from) === dayStart(p.to) ? '' : ` – ${dateText(p.to)}`}` : ''}</span></span>
              <span className="shrink-0 text-[14px] text-muted">Change</span>
            </button>
          );
        })}
        {!live.length && <p className="border-b border-line py-4 text-[15px] text-muted">{mine.length ? 'The plan has ended.' : 'No plan yet.'}</p>}
      </div>
      <div className="mt-4 grid grid-cols-3 gap-3"><Num v={String(m.meals)} l="meals this month" /><Num v={formatINR(m.worth)} l="worth" /><Num v={String(m.missed)} l="missed" /></div>
      {today.length > 0 && <p className="mt-3 text-[15px] text-muted">Today: {today.map((r) => `${r.meal} ${STATUS[r.status].toLowerCase()}`).join(', ')}</p>}
      {(dietText(c) || !!c.prefs?.length) && <p data-testid="customer-food" className="mt-2 text-[15px]"><b>Food:</b> {[dietText(c), ...(c.prefs ?? [])].filter(Boolean).join(' · ')}</p>}
      {form ? (
        <div className="sheet-in mt-4 rounded-3xl bg-fill p-5 [&_.field]:bg-white">
          <h3 className="mb-3 text-[18px] font-bold">{form === 'add' ? 'New plan' : form === 'pause' ? 'Days off' : `Change ${MEAL_NAME[mealOf(form)].toLowerCase()}`}</h3>
          {form === 'add' ? <PlanForm customer={c} done={() => setForm(null)} /> : form === 'pause' ? <PauseForm subs={live} done={() => setForm(null)} /> : (
            <><PlanForm key={form.id} customer={c} plan={form} done={() => setForm(null)} />
              <button onClick={() => { if (confirm(`End ${c.name}’s ${mealOf(form)} plan today?`)) { save([setPlan(form, { stopped: true })]); setForm(null); } }} className="mt-3 min-h-[44px] w-full text-[15px] text-red-700">End this plan</button></>
          )}
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          {live.length > 0 && <button data-testid="pause-plan" onClick={() => setForm('pause')} className="chip active:bg-fill2">Days off</button>}
          {off.length > 0 && <button onClick={() => { const t = addDays(now, 1); save(off.map((s) => setPlan(s, { pauses: s.pauses.flatMap((p) => (p.to < t ? [p] : p.from >= t ? [] : [{ ...p, to: t - 1 }])) }))); }} className="chip active:bg-fill2">Start again tomorrow</button>}
          <button data-testid="add-plan" onClick={() => setForm('add')} className="chip active:bg-fill2">{live.length ? 'Add a meal' : 'New plan'}</button>
        </div>
      )}
    </section>
  );
}
