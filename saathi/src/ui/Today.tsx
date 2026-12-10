// Today: the whole day on one screen, for any trade. What is next, what needs attention,
// and the money, with the summary the assistant reads aloud when asked "aaj kya hai".
import { useEffect, useMemo, useState } from 'react';
import { useShop } from '../store';
import { brief, dayOf, Nudge, readyMessage } from '../core/work';
import { examplesFor, layoutOf } from '../core/trades';
import { formatINR } from '../core/numbers';
import { speak } from '../voice/speak';
import { openWhatsApp } from '../statement';
import { useAssistantCtx } from '../useAssistant';
import { dueLabel } from './Todo';
import { Icon } from './kit';

const greeting = (h: number) => (h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening');

const timeOf = (t: number) => new Date(t).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\s?([ap])\.?m\.?/i, (_, x) => ` ${x.toLowerCase()}m`);

type Item = { key: string; at?: number; when: string; title: string; right?: string; quiet?: boolean; late?: boolean; customerId?: string; go?: 'jobs' | 'bookings' | 'todo' };

export function TodayTab({ open, go }: { open: (id: string) => void; go: (where: 'jobs' | 'bookings' | 'plans' | 'todo' | 'money' | 'collect') => void }) {
  const shop = useShop();
  const a = useAssistantCtx();
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(i); }, []);
  const l = layoutOf(shop.profile);
  const day = useMemo(() => dayOf(shop, now), [shop, now]);
  const b = useMemo(() => brief(shop, shop.settings.lang, now), [shop, now]);
  const name = (id?: string, who?: string) => shop.customers.find((c) => c.id === id)?.name.split(' ')[0] ?? who ?? '';
  const first = shop.profile?.owner ? shop.profile.owner.split(' ')[0] : '';
  const date = new Date(now).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' });
  const empty = !shop.customers.length && !shop.ledger.length && !(shop.bookings ?? []).length && !(shop.jobs ?? []).length && !shop.tasks.some((t) => t.status === 'open');

  const third = l.booking ? { label: `${l.booking.many.toLowerCase()} today`, value: `${day.bookings.filter((x) => x.status !== 'no_show').length}`, go: 'bookings' as const }
    : l.job ? { label: 'ready to hand over', value: `${day.readyJobs.length}`, go: 'jobs' as const }
    : day.plans ? { label: `${(l.plan?.many ?? 'plans').toLowerCase()} today`, value: `${day.plans.due}`, go: 'plans' as const }
    : l.plan ? { label: 'deliveries done', value: `${day.deliveries.done}/${day.deliveries.due}`, go: 'plans' as const }
    : { label: 'to-dos today', value: `${day.tasks}`, go: 'todo' as const };

  // Next: everything with a time today, in time order
  const end = new Date(now).setHours(23, 59, 59, 999);
  const items: Item[] = [
    ...(l.booking ? day.bookings.filter((x) => x.status === 'booked' && x.at + x.minutes * 60000 >= now).map((x): Item => ({ key: x.id, at: x.at, when: timeOf(x.at), title: `${name(x.customerId, x.who)} · ${x.service}`, right: x.price ? formatINR(x.price) : undefined, customerId: x.customerId, go: 'bookings' })) : []),
    ...(l.job ? day.dueJobs.map((j): Item => ({ key: j.id, at: j.dueAt, when: j.dueAt! < now ? 'Late' : j.hasTime ? timeOf(j.dueAt!) : 'Today', late: j.dueAt! < now, title: `${name(j.customerId)} · ${j.title}`, right: j.stages[j.stage], quiet: true, customerId: j.customerId, go: 'jobs' })) : []),
    ...(l.on('todo') ? shop.tasks.filter((t) => t.status === 'open' && t.dueAt && t.dueAt <= end).map((t): Item => ({ key: t.id, at: t.dueAt, when: t.dueAt! < now && !sameDayTime(t.dueAt!, now, t.hasTime) ? dueLabel(t) : t.hasTime ? timeOf(t.dueAt!) : 'Today', late: t.dueAt! < now && !!t.hasTime, title: t.text || t.item || '', right: 'To-do', quiet: true, go: 'todo' })) : []),
  ].sort((x, y) => (x.at ?? 0) - (y.at ?? 0));
  const later = items.slice(1, 5);
  const ready = l.job ? day.readyJobs : [];

  if (empty) {
    const tries = examplesFor(shop.profile).slice(0, 3);
    return (
      <div className="px-6 pb-8 pt-5">
        <div className="text-[15px] text-muted">{date}</div>
        <h1 className="title mt-1">Welcome{first ? `, ${first}` : ''}</h1>
        <p className="mt-10 text-[22px] font-medium leading-snug">Your book is empty. Just say what happened, and Saathi writes it down.</p>
        <div className="sec mt-10">Tap one to try</div>
        <div className="space-y-2.5">
          {tries.map((e) => <button key={e} data-testid="try" onClick={() => a.send(e, 'app', undefined, 'tap')} className="block min-h-[56px] w-full rounded-3xl bg-fill px-5 text-start text-[17px] active:bg-fill2">“{e}”</button>)}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-10 px-6 pb-10 pt-5">
      <section>
        <div className="text-[15px] text-muted">{date}</div>
        <h1 className="title mt-1">{greeting(new Date(now).getHours())}{first ? `, ${first}` : ''}</h1>
      </section>

      {l.on('brief') && (
        <section data-testid="brief" className="rounded-[28px] bg-fill px-6 pb-[18px] pt-[26px]">
          <p className="text-[22px] font-medium leading-[1.4]">{bold(b.en)}</p>
          {b.text !== b.en && <p className="mt-2.5 text-[15px] leading-normal text-muted">{b.text}</p>}
          <div className="-ms-3 mt-4 flex flex-wrap gap-2">
            <button onClick={() => speak(b.speech ?? b.text, b.lang)} className="flex h-11 items-center gap-2 px-3 text-[15px] font-medium"><Icon name="listen" size={20} stroke={1.7} />Listen</button>
            {shop.profile?.phone && <button onClick={() => openWhatsApp(`${shop.profile?.name ?? 'Today'} – ${new Date(now).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}\n${b.en}`, shop.profile?.phone)} className="flex h-11 items-center gap-2 whitespace-nowrap px-3 text-[15px] font-medium"><Icon name="bubble" size={20} stroke={1.7} />Send to my WhatsApp</button>}
          </div>
        </section>
      )}

      <section className="grid grid-cols-3 gap-3">
        {l.on('money') && <Stat label="came in today" value={formatINR(day.inToday)} onClick={() => go('money')} />}
        {l.on('khata') && <Stat label="to collect" value={formatINR(day.toCollect)} onClick={() => go('collect')} />}
        <Stat label={third.label} value={third.value} onClick={() => go(third.go)} />
      </section>

      {(items.length > 0 || ready.length > 0) && (
        <section>
          <h2 className="sec">Next</h2>
          {items[0] && (
            <button data-testid="next" onClick={() => (items[0].customerId ? open(items[0].customerId) : items[0].go && go(items[0].go))} className="flex w-full flex-col items-start gap-1 text-start">
              <span className={`text-[34px] font-bold leading-tight tracking-[-0.02em] tabular-nums ${items[0].late ? 'text-red-700' : ''}`}>{items[0].when}</span>
              <span className="flex w-full justify-between gap-3 text-[18px]"><span className="min-w-0">{items[0].title}</span>{items[0].right && <span className={items[0].quiet ? 'shrink-0 text-[14px] text-muted' : 'shrink-0 font-bold tabular-nums'}>{items[0].right}</span>}</span>
            </button>
          )}
          {(later.length > 0 || ready.length > 0) && (
            <div className={`border-t border-line ${items[0] ? 'mt-5' : ''}`}>
              {later.map((x) => <TimeRow key={x.key} x={x} onClick={() => (x.customerId ? open(x.customerId) : x.go && go(x.go))} />)}
              {ready.slice(0, 3).map((j) => <TimeRow key={j.id} x={{ key: j.id, when: 'Ready', title: `${name(j.customerId)} · ${j.title}`, right: j.price ? formatINR(Math.max(0, j.price - (j.advance ?? 0))) : undefined }} onClick={() => go('jobs')} />)}
            </div>
          )}
        </section>
      )}

      {(day.plans || (l.plan && day.deliveries.due > 0)) && (
        <section>
          <h2 className="sec">{l.plan?.many ?? 'Plans'} today</h2>
          <button onClick={() => go('plans')} className="row border-t">
            <span className="flex-1 text-[17px]">{day.plans ? <><b className="tabular-nums">{day.plans.due}</b> {day.plans.unit}{day.plans.due === 1 ? '' : 's'} to send{day.plans.off ? <span className="text-muted"> · {day.plans.off} off today</span> : null}</> : <><b className="tabular-nums">{day.deliveries.done} of {day.deliveries.due}</b> done</>}</span>
            <Icon name="chevron" size={20} className="text-muted rtl:-scale-x-100" />
          </button>
        </section>
      )}

      {l.on('brief') && day.nudges.length > 0 && (
        <section>
          <h2 className="sec">Needs you</h2>
          <ul>{day.nudges.map((n, i) => <NudgeRow key={n.id} n={n} open={open} last={i === day.nudges.length - 1} />)}</ul>
        </section>
      )}

      <section>
        <h2 className="sec">Try saying</h2>
        <div className="flex flex-wrap gap-2">
          {examplesFor(shop.profile).map((e) => (
            <button key={e} data-testid="try" onClick={() => a.send(e, 'app', undefined, 'tap')} className="chip active:bg-fill2">{e}</button>
          ))}
        </div>
      </section>
    </div>
  );
}

const sameDayTime = (t: number, now: number, hasTime?: boolean) => !hasTime && new Date(t).toDateString() === new Date(now).toDateString();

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

function NudgeRow({ n, open, last }: { n: Nudge; open: (id: string) => void; last: boolean }) {
  const shop = useShop();
  const c = shop.customers.find((x) => x.id === n.customerId);
  const j = (shop.jobs ?? []).find((x) => x.id === n.jobId);
  const message = n.kind === 'ready_waiting' && j ? readyMessage(j, c, shop.profile)
    : n.kind === 'regular_missing' ? `Namaste ${c?.name.split(' ')[0] ?? ''}, it has been a while! We would love to see you again this week.${shop.profile?.name ? ` – ${shop.profile.name}` : ''}`
    : n.kind === 'old_due' ? `Namaste ${c?.name.split(' ')[0] ?? ''}, a gentle reminder about the pending amount. Thank you!${shop.profile?.name ? ` – ${shop.profile.name}` : ''}` : '';
  const action = n.kind === 'old_due' ? 'Send a reminder' : n.kind === 'regular_missing' ? 'Say hello' : n.kind === 'ready_waiting' ? 'Tell them it’s ready' : '';
  const text = n.kind === 'old_due' ? n.en.split(/(₹[\d,]+)/).map((p, i) => (i % 2 ? <b key={i} className="tabular-nums text-red-700">{p}</b> : p)) : n.en;
  return (
    <li data-testid="nudge" data-kind={n.kind} className={`flex min-h-[60px] items-center gap-3 py-2.5 ${last ? '' : 'border-b border-line'}`}>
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

