// Today: the shop's secretary on one screen. Quick actions right under the greeting, what is
// next, who owes what, what is coming up this week and what has been forgotten. The order of
// the sections follows the business (a kirana sees its khata first, a salon its bookings), and
// a new book shows a short "get started" list instead of empty boxes.
import { useEffect, useMemo, useState } from 'react';
import { store, useShop } from '../store';
import { brief, dayOf, Nudge, openJobs, readyMessage, readyStage } from '../core/work';
import { examplesFor, layoutOf } from '../core/trades';
import { formatINR } from '../core/numbers';
import { collectionList } from '../core/collect';
import { speak } from '../voice/speak';
import { openWhatsApp } from '../statement';
import { useAssistantCtx } from '../useAssistant';
import { matchesSearch } from '../core/search';
import { Avatar, Icon } from './kit';
import { EntryForm, KindSwitch } from './Assistant';
import { CustomerForm } from './Tabs';
import { BookingForm, JobForm } from './Work';

const greeting = (h: number) => (h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening');
const timeOf = (t: number) => new Date(t).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\s?([ap])\.?m\.?/i, (_, x) => ` ${x.toLowerCase()}m`);
const DAY = 86400000;
const startOf = (t: number) => new Date(t).setHours(0, 0, 0, 0);

type Item = { key: string; at?: number; when: string; title: string; right?: string; quiet?: boolean; late?: boolean; customerId?: string; go?: Where };
type Where = 'jobs' | 'bookings' | 'plans' | 'todo' | 'money' | 'collect' | 'settings';
type IconName = Parameters<typeof Icon>[0]['name'];
type Action = 'customer' | 'money' | 'todo' | 'order' | 'booking';

export function TodayTab({ open, go }: { open: (id: string) => void; go: (where: Where) => void }) {
  const shop = useShop();
  const a = useAssistantCtx();
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(i); }, []);
  const [action, setAction] = useState<Action | null>(null);
  const l = layoutOf(shop.profile);
  const sample = store.mode() === 'sample';
  const day = useMemo(() => dayOf(shop, now), [shop, now]);
  const b = useMemo(() => brief(shop, shop.settings.lang, now), [shop, now]);
  const owed = useMemo(() => collectionList(shop, now), [shop, now]);
  const name = (id?: string, who?: string) => shop.customers.find((c) => c.id === id)?.name.split(' ')[0] ?? who ?? '';
  const first = shop.profile?.owner ? shop.profile.owner.split(' ')[0] : '';
  const date = new Date(now).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' });
  const empty = !shop.customers.length && !shop.ledger.length && !(shop.bookings ?? []).length && !(shop.jobs ?? []).length && !shop.tasks.length;

  // ---- what is next today, in time order
  const end = new Date(now).setHours(23, 59, 59, 999);
  const items: Item[] = [
    ...(l.booking ? day.bookings.filter((x) => x.status === 'booked' && x.at + x.minutes * 60000 >= now).map((x): Item => ({ key: x.id, at: x.at, when: timeOf(x.at), title: `${name(x.customerId, x.who)} · ${x.service}`, right: x.price ? formatINR(x.price) : undefined, customerId: x.customerId, go: 'bookings' })) : []),
    ...(l.job ? day.dueJobs.map((j): Item => ({ key: j.id, at: j.dueAt, when: j.dueAt! < startOf(now) ? 'Late' : j.hasTime ? timeOf(j.dueAt!) : 'Today', late: j.dueAt! < now, title: `${name(j.customerId)} · ${j.title}`, right: j.stages[j.stage], quiet: true, customerId: j.customerId, go: 'jobs' })) : []),
    ...(l.on('todo') ? shop.tasks.filter((t) => t.status === 'open' && t.dueAt && t.dueAt <= end && t.dueAt >= startOf(now)).map((t): Item => ({ key: t.id, at: t.dueAt, when: t.hasTime ? timeOf(t.dueAt!) : 'Today', late: t.dueAt! < now && !!t.hasTime, title: t.text || t.item || '', right: 'To-do', quiet: true, go: 'todo' })) : []),
  ].sort((x, y) => (x.at ?? 0) - (y.at ?? 0));
  const ready = l.job ? day.readyJobs : [];

  // ---- the next seven days
  const soon = useMemo(() => {
    const from = startOf(now) + DAY, to = from + 7 * DAY;
    const out: Item[] = [
      ...(l.booking ? (shop.bookings ?? []).filter((x) => x.status === 'booked' && x.at >= from && x.at < to).map((x): Item => ({ key: x.id, at: x.at, when: timeOf(x.at), title: `${name(x.customerId, x.who)} · ${x.service}`, customerId: x.customerId, go: 'bookings' })) : []),
      ...(l.job ? openJobs(shop).filter((j) => j.stage < readyStage(j) && j.dueAt && j.dueAt >= from && j.dueAt < to).map((j): Item => ({ key: j.id, at: j.dueAt, when: j.hasTime ? timeOf(j.dueAt!) : 'Due', title: `${name(j.customerId)} · ${j.title}`, quiet: true, customerId: j.customerId, go: 'jobs' })) : []),
      ...(l.on('todo') ? shop.tasks.filter((t) => t.status === 'open' && t.dueAt && t.dueAt >= from && t.dueAt < to).map((t): Item => ({ key: t.id, at: t.dueAt, when: t.hasTime ? timeOf(t.dueAt!) : 'To-do', title: t.text || t.item || '', quiet: true, go: 'todo' })) : []),
    ].sort((x, y) => (x.at ?? 0) - (y.at ?? 0));
    return out;
  }, [shop, now]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- things that slip the mind
  const lateTodos = shop.tasks.filter((t) => t.status === 'open' && t.dueAt && t.dueAt < startOf(now));
  const undated = shop.tasks.filter((t) => t.status === 'open' && !t.dueAt);
  const monthEnd = new Date(new Date(now).getFullYear(), new Date(now).getMonth() + 1, 0).getDate() - new Date(now).getDate();
  const plansLive = shop.subscriptions.filter((s) => !s.stopped).length;
  const forget: { key: string; text: string; go: Where }[] = [
    ...(lateTodos.length ? [{ key: 'late', text: `${lateTodos.length} to-do${lateTodos.length > 1 ? 's' : ''} from earlier days still open: ${lateTodos.slice(0, 2).map((t) => t.text).join(', ')}${lateTodos.length > 2 ? '…' : ''}`, go: 'todo' as const }] : []),
    ...(undated.length ? [{ key: 'undated', text: `${undated.length} to-do${undated.length > 1 ? 's' : ''} without a day: ${undated.slice(0, 2).map((t) => t.text).join(', ')}${undated.length > 2 ? '…' : ''}`, go: 'todo' as const }] : []),
    ...(l.plan && plansLive && monthEnd <= 3 ? [{ key: 'bill', text: `The month ends in ${monthEnd || 'less than a'} day${monthEnd === 1 ? '' : 's'}. Make bills for ${plansLive} ${(l.plan.many ?? 'plans').toLowerCase()}.`, go: 'plans' as const }] : []),
    ...(l.on('khata') && owed.length && !shop.settings.upiId ? [{ key: 'upi', text: 'Add your UPI ID, so payment reminders carry a link to pay you.', go: 'settings' as const }] : []),
  ];

  // ---- getting started, for a new book (also the onboarding)
  const said = shop.ledger.some((e) => e.confirmed?.by === 'mic') || (shop.jobs ?? []).some((j) => j.heard) || (shop.bookings ?? []).some((x) => x.heard) || shop.tasks.some((t) => (t as { heard?: string }).heard);
  const steps: { key: string; label: string; done: boolean; act?: Action; go?: Where }[] = [
    { key: 'cust', label: `Add your first ${l.trade.person[0].toLowerCase()}`, done: shop.customers.length > 0, act: 'customer' },
    ...(l.on('khata') ? [{ key: 'khata', label: 'Write an udhaar or a payment', done: shop.ledger.length > 0, act: 'money' as const }] : []),
    ...(l.job ? [{ key: 'job', label: `Take your first ${l.job.one.toLowerCase()}`, done: (shop.jobs ?? []).length > 0, act: 'order' as const }] : []),
    ...(l.booking ? [{ key: 'book', label: `Book an ${l.booking.one.toLowerCase()}`.replace(/\ban ([^aeiou])/i, 'a $1'), done: (shop.bookings ?? []).length > 0, act: 'booking' as const }] : []),
    ...(l.on('todo') ? [{ key: 'todo', label: 'Add a to-do', done: shop.tasks.length > 0, act: 'todo' as const }] : []),
    { key: 'voice', label: 'Say something to Saathi: tap “Tap to speak”', done: said },
    ...(l.on('khata') ? [{ key: 'upi', label: 'Add your UPI ID for payment links', done: !!shop.settings.upiId, go: 'settings' as const }] : []),
  ];
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem('saathi:start-hidden') === '1'; } catch { return false; } });
  const showSteps = !sample && !hidden && steps.some((x) => !x.done);

  // ---- quick actions: what this business does most
  const actions: { k: Action; label: string; icon: IconName }[] = [
    { k: 'customer' as const, label: `New ${l.trade.person[0].toLowerCase()}`, icon: 'person' as const },
    ...(l.on('khata') ? [{ k: 'money' as const, label: 'Udhaar / paid', icon: 'cash' as const }] : []),
    ...(l.job ? [{ k: 'order' as const, label: `New ${l.job.one.toLowerCase()}`, icon: 'clip' as const }] : []),
    ...(l.booking ? [{ k: 'booking' as const, label: l.booking.one, icon: 'calendar' as const }] : []),
    ...(l.on('todo') ? [{ k: 'todo' as const, label: 'To-do', icon: 'tasks' as const }] : []),
  ].slice(0, 4);

  const khataFirst = !l.job && !l.booking;
  const sections: Record<string, React.ReactNode> = {
    brief: l.on('brief') && !empty && (
      <section key="brief" data-testid="brief" className="rounded-[28px] bg-fill px-6 pb-[18px] pt-6">
        <div className="mb-2 flex items-center gap-2 text-[13px] font-bold uppercase tracking-[.06em] text-muted"><Icon name="spark" size={14} />Saathi says</div>
        <p className="text-[20px] font-medium leading-[1.4]">{bold(b.en)}</p>
        {b.text !== b.en && <p className="mt-2 text-[15px] leading-normal text-muted">{b.text}</p>}
        <div className="-ms-3 mt-3 flex flex-wrap gap-1">
          <button onClick={() => speak(b.speech ?? b.text, b.lang)} className="flex h-11 items-center gap-2 px-3 text-[15px] font-medium"><Icon name="listen" size={20} stroke={1.7} />Listen</button>
          {shop.profile?.phone && <button onClick={() => openWhatsApp(`${shop.profile?.name ?? 'Today'} – ${new Date(now).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}\n${b.en}`, shop.profile?.phone)} className="flex h-11 items-center gap-2 whitespace-nowrap px-3 text-[15px] font-medium"><Icon name="bubble" size={20} stroke={1.7} />Send to my WhatsApp</button>}
        </div>
      </section>
    ),
    stats: !empty && (
      <section key="stats" className="grid grid-cols-3 gap-3">
        {l.on('money') && <Stat label="came in today" value={formatINR(day.inToday)} onClick={() => go('money')} />}
        {l.on('khata') && <Stat label="to collect" value={formatINR(day.toCollect)} onClick={() => go('collect')} />}
        {l.booking ? <Stat label={`${l.booking.many.toLowerCase()} today`} value={`${day.bookings.filter((x) => x.status !== 'no_show').length}`} onClick={() => go('bookings')} />
          : l.job ? <Stat label="ready to hand over" value={`${day.readyJobs.length}`} onClick={() => go('jobs')} />
          : day.plans ? <Stat label={`${(l.plan?.many ?? 'plans').toLowerCase()} today`} value={`${day.plans.due}`} onClick={() => go('plans')} />
          : l.plan ? <Stat label="deliveries done" value={`${day.deliveries.done}/${day.deliveries.due}`} onClick={() => go('plans')} />
          : <Stat label="to-dos today" value={`${day.tasks}`} onClick={() => go('todo')} />}
      </section>
    ),
    next: (items.length > 0 || ready.length > 0) && (
      <section key="next">
        <h2 className="sec">Next</h2>
        {items[0] && (
          <button data-testid="next" onClick={() => (items[0].customerId ? open(items[0].customerId) : items[0].go && go(items[0].go))} className="flex w-full flex-col items-start gap-1 text-start">
            <span className={`text-[34px] font-bold leading-tight tracking-[-0.02em] tabular-nums ${items[0].late ? 'text-red-700' : ''}`}>{items[0].when}</span>
            <span className="flex w-full justify-between gap-3 text-[18px]"><span className="min-w-0">{items[0].title}</span>{items[0].right && <span className={items[0].quiet ? 'shrink-0 text-[14px] text-muted' : 'shrink-0 font-bold tabular-nums'}>{items[0].right}</span>}</span>
          </button>
        )}
        {(items.length > 1 || ready.length > 0) && (
          <div className={`border-t border-line ${items[0] ? 'mt-5' : ''}`}>
            {items.slice(1, 6).map((x) => <TimeRow key={x.key} x={x} onClick={() => (x.customerId ? open(x.customerId) : x.go && go(x.go))} />)}
            {ready.slice(0, 4).map((j) => <TimeRow key={j.id} x={{ key: j.id, when: 'Ready', title: `${name(j.customerId)} · ${j.title}`, right: j.price ? formatINR(Math.max(0, j.price - (j.advance ?? 0))) : undefined }} onClick={() => go('jobs')} />)}
          </div>
        )}
      </section>
    ),
    plans: (day.plans || (l.plan && day.deliveries.due > 0)) && (
      <section key="plans">
        <h2 className="sec">{l.plan?.many ?? 'Plans'} today</h2>
        <button onClick={() => go('plans')} className="row border-t">
          <span className="flex-1 text-[17px]">{day.plans ? <><b className="tabular-nums">{day.plans.due}</b> {day.plans.unit}{day.plans.due === 1 ? '' : 's'} to send{day.plans.off ? <span className="text-muted"> · {day.plans.off} off today</span> : null}</> : <><b className="tabular-nums">{day.deliveries.done} of {day.deliveries.due}</b> done</>}</span>
          <Icon name="chevron" size={20} className="text-muted rtl:-scale-x-100" />
        </button>
      </section>
    ),
    udhaar: l.on('khata') && owed.length > 0 && (
      <section key="udhaar" data-testid="udhaar">
        <div className="flex items-baseline justify-between">
          <h2 className="sec">Udhaar</h2>
          <span className="text-[15px] font-bold tabular-nums">{formatINR(day.toCollect)}</span>
        </div>
        <ul className="border-t border-line">
          {owed.slice(0, 5).map((x) => (
            <li key={x.customer.id}>
              <button data-testid="udhaar-row" onClick={() => open(x.customer.id)} className="flex min-h-[52px] w-full items-center gap-3 border-b border-line py-2 text-start">
                <span className="min-w-0 flex-1 truncate text-[16px]">{x.customer.name}</span>
                <span className={`shrink-0 text-[13px] ${x.days >= 30 ? 'text-red-700' : 'text-muted'}`}>{x.days}d</span>
                <span className={`w-[84px] shrink-0 text-end text-[16px] font-bold tabular-nums ${x.days >= 30 ? 'text-red-700' : ''}`}>{formatINR(x.owes)}</span>
              </button>
            </li>
          ))}
        </ul>
        <button onClick={() => go('collect')} className="mt-1 flex min-h-[44px] items-center gap-1 text-[15px] font-medium">{owed.length > 5 ? `See all ${owed.length}` : 'Collect'}<Icon name="chevron" size={16} className="rtl:-scale-x-100" /></button>
      </section>
    ),
    soon: soon.length > 0 && (
      <section key="soon">
        <h2 className="sec">Coming up</h2>
        <div className="border-t border-line">
          {soon.slice(0, 6).map((x, i) => {
            const label = dayName(x.at!, now);
            const head = i === 0 || dayName(soon[i - 1].at!, now) !== label;
            return (
              <div key={x.key}>
                {head && <div className="pb-1 pt-3 text-[13px] font-bold text-muted">{label}</div>}
                <TimeRow x={x} onClick={() => (x.customerId ? open(x.customerId) : x.go && go(x.go))} />
              </div>
            );
          })}
          {soon.length > 6 && <div className="py-2 text-[14px] text-muted">and {soon.length - 6} more this week</div>}
        </div>
      </section>
    ),
    needs: (day.nudges.length > 0 || forget.length > 0) && (
      <section key="needs">
        <h2 className="sec">Don’t forget</h2>
        <ul>
          {day.nudges.map((n) => <NudgeRow key={n.id} n={n} open={open} />)}
          {forget.map((f) => (
            <li key={f.key} data-testid="forget" className="border-b border-line last:border-0">
              <button onClick={() => go(f.go)} className="flex min-h-[60px] w-full items-center gap-3 py-2.5 text-start">
                <span className="min-w-0 flex-1 text-[16px] leading-snug">{f.text}</span>
                <Icon name="chevron" size={20} className="shrink-0 text-muted rtl:-scale-x-100" />
              </button>
            </li>
          ))}
        </ul>
      </section>
    ),
  };
  const order = khataFirst ? ['brief', 'stats', 'udhaar', 'plans', 'next', 'soon', 'needs'] : ['brief', 'stats', 'next', 'plans', 'udhaar', 'soon', 'needs'];
  const examples = examplesFor(shop.profile);

  return (
    <div className="flex flex-col gap-9 px-6 pb-10 pt-5">
      <section>
        <div className="text-[15px] text-muted">{date}</div>
        <h1 className="title mt-1">{empty ? 'Welcome' : greeting(new Date(now).getHours())}{first ? `, ${first}` : ''}</h1>
        {empty && <p className="mt-3 text-[18px] leading-snug text-muted">I’m Saathi, your shop helper. Tell me what happens and I keep the book, remind you, and tell you what’s next.</p>}

        <div data-testid="quick" className="mt-6 grid grid-cols-4 gap-2">
          {actions.map((x) => (
            <button key={x.k} data-testid={`quick-${x.k}`} aria-pressed={action === x.k} onClick={() => setAction(action === x.k ? null : x.k)} className="flex flex-col items-center gap-2 text-center">
              <span className={`grid h-14 w-14 place-items-center rounded-full transition-colors ${action === x.k ? 'bg-ink text-white' : 'bg-fill text-ink active:bg-fill2'}`}><Icon name={action === x.k ? 'close' : x.icon} size={22} /></span>
              <span className="text-[13px] font-medium leading-tight">{x.label}</span>
            </button>
          ))}
        </div>
        {action && <div className="sheet-in mt-5 rounded-3xl bg-fill p-5 [&_.field]:bg-white"><QuickPanel action={action} close={() => setAction(null)} /></div>}
      </section>

      {showSteps && (
        <section data-testid="steps">
          <div className="flex items-baseline justify-between">
            <h2 className="sec">Get started</h2>
            <span className="text-[14px] text-muted tabular-nums">{steps.filter((x) => x.done).length} of {steps.length}</span>
          </div>
          <div className="mb-2 h-1.5 overflow-hidden rounded-full bg-fill"><div className="h-full rounded-full bg-ink transition-all" style={{ width: `${(steps.filter((x) => x.done).length / steps.length) * 100}%` }} /></div>
          <ul>
            {steps.map((x) => (
              <li key={x.key} className="border-b border-line last:border-0">
                <button disabled={x.done} onClick={() => (x.act ? setAction(x.act) : x.go ? go(x.go) : undefined)} className="flex min-h-[56px] w-full items-center gap-3 text-start">
                  <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${x.done ? 'bg-ink text-white' : 'border-2 border-off'}`}>{x.done && <Icon name="tick" size={15} stroke={2.4} />}</span>
                  <span className={`min-w-0 flex-1 text-[16px] ${x.done ? 'text-muted line-through' : ''}`}>{x.label}</span>
                  {!x.done && (x.act || x.go) && <Icon name="chevron" size={18} className="text-muted rtl:-scale-x-100" />}
                </button>
              </li>
            ))}
          </ul>
          {!empty && <button onClick={() => { setHidden(true); try { localStorage.setItem('saathi:start-hidden', '1'); } catch { /* private mode */ } }} className="mt-1 min-h-[40px] text-[14px] text-muted underline underline-offset-[3px]">Hide this list</button>}
        </section>
      )}

      {order.map((k) => sections[k]).filter(Boolean)}

      <section>
        <h2 className="sec">{sample ? 'Try saying' : 'Things you can say'}</h2>
        {sample ? (
          <div className="flex flex-wrap gap-2">
            {examples.map((e) => <button key={e} data-testid="try" onClick={() => a.send(e, 'app', undefined, 'tap')} className="chip active:bg-fill2">{e}</button>)}
          </div>
        ) : (
          // your own book: examples are hints, never saved by a tap
          <ul data-testid="say-hints" className="space-y-1.5 text-[16px] text-muted">{examples.slice(0, 5).map((e) => <li key={e}>“{e}”</li>)}</ul>
        )}
      </section>
    </div>
  );
}

/** The forms behind the quick actions. Money still goes through the read-back card. */
function QuickPanel({ action, close }: { action: Action; close: () => void }) {
  const shop = useShop();
  const a = useAssistantCtx();
  const [who, setWho] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<'add_credit' | 'record_payment'>('add_credit');
  const [todo, setTodo] = useState('');
  if (action === 'customer') return <><h3 className="mb-3 text-[18px] font-bold">New customer</h3><CustomerForm done={close} /></>;
  if (action === 'order') return <><h3 className="mb-3 text-[18px] font-bold">New order</h3><JobForm done={close} /></>;
  if (action === 'booking') return <><h3 className="mb-3 text-[18px] font-bold">New booking</h3><BookingForm day={startOf(Date.now())} done={close} /></>;
  if (action === 'todo') {
    const add = () => { const t = todo.trim(); if (!t) return; a.raw({ kind: 'todo', text: t.slice(0, 300), source: 'app' }); setTodo(''); close(); };
    return (
      <form onSubmit={(e) => { e.preventDefault(); add(); }}>
        <h3 className="mb-3 text-[18px] font-bold">New to-do</h3>
        <input data-testid="quick-todo-input" autoFocus value={todo} onChange={(e) => setTodo(e.target.value)} placeholder="Kal 11 baje bank jaana hai" className="field" />
        <p className="mt-2 text-[14px] text-muted">Say or type a day and time in it, like “kal 5 baje”, and Saathi reminds you.</p>
        <button disabled={!todo.trim()} className="btn-main btn-big mt-4 w-full">Add to-do</button>
      </form>
    );
  }
  // money: pick the customer, then the amount
  const c = shop.customers.find((x) => x.id === who);
  if (c) return (
    <div className="space-y-3">
      <div className="flex items-center gap-3"><Avatar name={c.name} size="h-10 w-10 text-[15px]" /><span className="flex-1 text-[18px] font-bold">{c.name}</span><button onClick={() => setWho(null)} className="text-[14px] text-muted underline underline-offset-[3px]">Change</button></div>
      <KindSwitch kind={kind} set={setKind} />
      <EntryForm customerId={c.id} kind={kind} source="app" done={close} />
    </div>
  );
  if (!shop.customers.length) return <><h3 className="mb-1 text-[18px] font-bold">Add the customer first</h3><p className="mb-3 text-[15px] text-muted">Then write their udhaar or payment.</p><CustomerForm done={() => undefined} /></>;
  const list = shop.customers.filter((x) => matchesSearch(x.name.toLowerCase(), q)).slice(0, 6);
  return (
    <div>
      <h3 className="mb-3 text-[18px] font-bold">Whose khata?</h3>
      <input data-testid="quick-who" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a name" className="field" />
      <ul className="mt-2">
        {list.map((x) => <li key={x.id}><button onClick={() => setWho(x.id)} className="flex min-h-[52px] w-full items-center gap-3 text-start text-[16px]"><Avatar name={x.name} size="h-9 w-9 text-[14px]" />{x.name}</button></li>)}
        {!list.length && <li className="py-3 text-[15px] text-muted">No one called “{q}”. Add them with “New customer”.</li>}
      </ul>
    </div>
  );
}

const dayName = (at: number, now: number) => {
  const n = Math.round((startOf(at) - startOf(now)) / DAY);
  return n === 1 ? 'Tomorrow' : new Date(at).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' });
};

/** "₹1,650" in a sentence stands out. */
const bold = (text: string) => text.split(/(₹[\d,]+(?:\.\d+)?)/).map((p, i) => (i % 2 ? <b key={i} className="tabular-nums">{p}</b> : p));

function TimeRow({ x, onClick }: { x: Item; onClick: () => void }) {
  return (
    <button onClick={onClick} className="row">
      <span className={`w-[72px] shrink-0 text-[15px] tabular-nums ${x.late ? 'text-red-700' : 'text-muted'}`}>{x.when}</span>
      <span className="min-w-0 flex-1 text-[16px]">{x.title}</span>
      {x.right && <span className={x.quiet ? 'shrink-0 text-[14px] text-muted' : 'shrink-0 text-[16px] tabular-nums'}>{x.right}</span>}
    </button>
  );
}

function NudgeRow({ n, open }: { n: Nudge; open: (id: string) => void }) {
  const shop = useShop();
  const c = shop.customers.find((x) => x.id === n.customerId);
  const j = (shop.jobs ?? []).find((x) => x.id === n.jobId);
  const message = n.kind === 'ready_waiting' && j ? readyMessage(j, c, shop.profile)
    : n.kind === 'regular_missing' ? `Namaste ${c?.name.split(' ')[0] ?? ''}, it has been a while! We would love to see you again this week.${shop.profile?.name ? ` – ${shop.profile.name}` : ''}`
    : n.kind === 'old_due' ? `Namaste ${c?.name.split(' ')[0] ?? ''}, a gentle reminder about the pending amount. Thank you!${shop.profile?.name ? ` – ${shop.profile.name}` : ''}` : '';
  const action = n.kind === 'old_due' ? 'Send a reminder' : n.kind === 'regular_missing' ? 'Say hello' : n.kind === 'ready_waiting' ? 'Tell them it’s ready' : '';
  const text = n.kind === 'old_due' ? n.en.split(/(₹[\d,]+)/).map((p, i) => (i % 2 ? <b key={i} className="tabular-nums text-red-700">{p}</b> : p)) : n.en;
  return (
    <li data-testid="nudge" data-kind={n.kind} className="flex min-h-[60px] items-center gap-3 border-b border-line py-2.5 last:border-0">
      <div className="min-w-0 flex-1">
        <button className="block w-full text-start text-[16px] leading-snug" onClick={() => c && open(c.id)}>{text}</button>
        {message && <button data-testid="nudge-wa" onClick={() => openWhatsApp(message, c?.phone)} className="mt-0.5 min-h-[32px] text-[14px] text-muted underline underline-offset-[3px]">{action} on WhatsApp</button>}
      </div>
      {c && <button aria-label={`Open ${c.name}`} onClick={() => open(c.id)} className="grid h-11 w-11 shrink-0 place-items-center text-muted"><Icon name="chevron" size={20} stroke={2} className="rtl:-scale-x-100" /></button>}
    </li>
  );
}

export function Stat({ label, value, red = false, onClick }: { label: string; value: string; red?: boolean; onClick?: () => void }) {
  return (
    <button onClick={onClick} className="min-w-0 text-start">
      <span className={`block truncate text-[26px] font-bold leading-tight tabular-nums ${red ? 'text-red-700' : ''}`}>{value}</span>
      <span className="mt-0.5 block text-[14px] leading-tight text-muted">{label}</span>
    </button>
  );
}

export function Head({ children, action }: { children: React.ReactNode; action?: { label: string; on: () => void } }) {
  return (
    <div className="mb-3 flex items-baseline justify-between">
      <h2 className="text-sm font-medium text-muted">{children}</h2>
      {action && <button onClick={action.on} className="text-sm font-medium underline underline-offset-[3px]">{action.label}</button>}
    </div>
  );
}
