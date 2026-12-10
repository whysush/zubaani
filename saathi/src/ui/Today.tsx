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
import { BookingCard, JobCard } from './Work';
import { Icon } from './kit';

const greeting = (h: number) => (h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening');

export function TodayTab({ open, go }: { open: (id: string) => void; go: (where: 'jobs' | 'bookings' | 'plans' | 'todo' | 'money' | 'collect') => void }) {
  const shop = useShop();
  const a = useAssistantCtx();
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(i); }, []);
  const l = layoutOf(shop.profile), trade = l.trade;
  const day = useMemo(() => dayOf(shop, now), [shop, now]);
  const b = useMemo(() => brief(shop, shop.settings.lang, now), [shop, now]);
  const upcoming = day.bookings.filter((x) => x.status === 'booked' && x.at + x.minutes * 60000 >= now);
  const tasks = shop.tasks.filter((t) => t.status === 'open' && t.dueAt && t.dueAt <= new Date(now).setHours(23, 59, 59, 999)).sort((x, y) => (x.dueAt ?? 0) - (y.dueAt ?? 0));

  const third = l.booking ? { label: `${l.booking.many} today`, value: `${day.bookings.filter((x) => x.status !== 'no_show').length}`, go: 'bookings' as const }
    : l.job ? { label: 'Ready to hand over', value: `${day.readyJobs.length}`, go: 'jobs' as const }
    : day.plans ? { label: `${l.plan?.many ?? 'Plans'} today`, value: `${day.plans.due}`, go: 'plans' as const }
    : l.plan ? { label: 'Deliveries done', value: `${day.deliveries.done}/${day.deliveries.due}`, go: 'plans' as const }
    : { label: 'To-dos today', value: `${day.tasks}`, go: 'todo' as const };

  return (
    <div className="space-y-6 px-4 pb-8 pt-1">
      <section>
        <h1 className="text-[26px] font-bold leading-tight">{greeting(new Date(now).getHours())}{shop.profile?.owner ? `, ${shop.profile.owner.split(' ')[0]}` : ''}</h1>
        {l.on('brief') && <div data-testid="brief" className="mt-2 flex items-start gap-3 rounded-2xl bg-ink p-4 text-white">
          <Icon name="spark" size={18} className="mt-1 opacity-80" />
          <p className="flex-1 text-[15px] leading-relaxed">{b.en}{b.text !== b.en && <span className="mt-1 block text-white/70">({b.text})</span>}</p>
          <div className="flex shrink-0 flex-col gap-2">
            <button aria-label="Read aloud" onClick={() => speak(b.speech ?? b.text, b.lang)} className="grid h-10 w-10 place-items-center rounded-full bg-white/15"><Icon name="speaker" size={18} /></button>
            {shop.profile?.phone && <button aria-label="Send to my WhatsApp" title="Send to my WhatsApp" onClick={() => openWhatsApp(`${shop.profile?.name ?? 'Today'} – ${new Date(now).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}\n${b.en}`, shop.profile?.phone)} className="grid h-10 w-10 place-items-center rounded-full bg-white/15"><Icon name="whatsapp" size={18} /></button>}
          </div>
        </div>}
      </section>

      <section className="grid grid-cols-3 gap-2">
        {l.on('money') && <Stat label="Money in today" value={formatINR(day.inToday)} onClick={() => go('money')} />}
        {l.on('khata') && <Stat label="To collect" value={formatINR(day.toCollect)} red={day.toCollect > 0} onClick={() => go('collect')} />}
        <Stat label={third.label} value={third.value} onClick={() => go(third.go)} />
      </section>

      {l.on('brief') && day.nudges.length > 0 && (
        <section>
          <Head>Needs attention</Head>
          <ul className="divide-y divide-line rounded-2xl border border-line">
            {day.nudges.map((n) => <NudgeRow key={n.id} n={n} open={open} />)}
          </ul>
        </section>
      )}

      {l.booking && (
        <section>
          <Head action={{ label: 'All', on: () => go('bookings') }}>{upcoming.length ? `Next ${l.booking.many.toLowerCase()}` : l.booking.many}</Head>
          {upcoming.length ? <ul className="space-y-2">{upcoming.slice(0, 4).map((x) => <BookingCard key={x.id} b={x} open={open} />)}</ul> : <Quiet>No more {l.booking.many.toLowerCase()} today.</Quiet>}
        </section>
      )}

      {l.job && (day.readyJobs.length > 0 || day.dueJobs.length > 0) && (
        <section>
          <Head action={{ label: 'All', on: () => go('jobs') }}>{l.job.many}</Head>
          <ul className="space-y-2">{[...day.readyJobs, ...day.dueJobs].slice(0, 4).map((j) => <JobCard key={j.id} j={j} open={open} />)}</ul>
        </section>
      )}

      {day.plans && (
        <section>
          <Head action={{ label: 'Open', on: () => go('plans') }}>{l.plan?.many ?? 'Plans'} today</Head>
          <button onClick={() => go('plans')} className="flex w-full items-center gap-3 rounded-2xl border border-line p-4 text-start">
            <div className="flex-1"><span className="text-2xl font-bold tabular-nums">{day.plans.due}</span> <span className="text-muted">{day.plans.unit}{day.plans.due === 1 ? '' : 's'} to send{day.plans.off ? ` · ${day.plans.off} off today` : ''}</span></div>
            <Icon name="chevron" size={18} className="text-muted" />
          </button>
        </section>
      )}
      {l.plan && day.deliveries.due > 0 && (
        <section>
          <Head action={{ label: 'Open', on: () => go('plans') }}>{l.plan?.many ?? 'Deliveries'} today</Head>
          <button onClick={() => go('plans')} className="flex w-full items-center gap-3 rounded-2xl border border-line p-4 text-start">
            <div className="flex-1">
              <div className="font-semibold tabular-nums">{day.deliveries.done} of {day.deliveries.due} done</div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full bg-ink" style={{ width: `${(day.deliveries.done / Math.max(1, day.deliveries.due)) * 100}%` }} /></div>
            </div>
            <Icon name="chevron" size={18} className="text-muted" />
          </button>
        </section>
      )}

      {tasks.length > 0 && (
        <section>
          <Head action={{ label: 'All', on: () => go('todo') }}>To-do</Head>
          <ul className="divide-y divide-line rounded-2xl border border-line">
            {tasks.slice(0, 4).map((t) => (
              <li key={t.id} className="flex items-center gap-3 px-4 py-3">
                <span className={`h-2 w-2 shrink-0 rounded-full ${t.dueAt! < now ? 'bg-red-600' : 'bg-ink'}`} />
                <span className="min-w-0 flex-1">{t.text || t.item}</span>
                <span className={`shrink-0 text-sm ${t.dueAt! < now ? 'text-red-700' : 'text-muted'}`}>{dueLabel(t)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <Head>Try saying</Head>
        <div className="flex flex-wrap gap-2">
          {examplesFor(shop.profile).map((e) => (
            <button key={e} data-testid="try" onClick={() => a.send(e, 'app', undefined, 'tap')} className="rounded-full border border-line px-3 py-1.5 text-sm active:bg-canvas">“{e}”</button>
          ))}
        </div>
      </section>
    </div>
  );
}

function NudgeRow({ n, open }: { n: Nudge; open: (id: string) => void }) {
  const shop = useShop();
  const c = shop.customers.find((x) => x.id === n.customerId);
  const j = (shop.jobs ?? []).find((x) => x.id === n.jobId);
  const lang = shop.settings.lang;
  const message = n.kind === 'ready_waiting' && j ? readyMessage(j, c, shop.profile)
    : n.kind === 'regular_missing' ? `Namaste ${c?.name.split(' ')[0] ?? ''}, it has been a while! We would love to see you again this week.${shop.profile?.name ? ` – ${shop.profile.name}` : ''}`
    : n.kind === 'old_due' ? `Namaste ${c?.name.split(' ')[0] ?? ''}, a gentle reminder about the pending amount. Thank you!${shop.profile?.name ? ` – ${shop.profile.name}` : ''}` : '';
  return (
    <li data-testid="nudge" data-kind={n.kind} className="flex items-start gap-3 px-4 py-3">
      <Icon name={n.kind === 'late_job' ? 'clock' : n.kind === 'old_due' ? 'wallet' : 'bell'} size={18} className="mt-0.5 text-muted" />
      <button className="min-w-0 flex-1 text-start text-[15px]" onClick={() => c && open(c.id)}>
        {n.en}{lang === 'hi' && <span className="block text-sm text-muted">({n.hi})</span>}
      </button>
      {message && <button aria-label="WhatsApp" onClick={() => openWhatsApp(message, c?.phone)} className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line"><Icon name="whatsapp" size={16} /></button>}
    </li>
  );
}

export function Stat({ label, value, red = false, onClick }: { label: string; value: string; red?: boolean; onClick?: () => void }) {
  return (
    <button onClick={onClick} className="flex min-h-[84px] flex-col justify-between rounded-2xl border border-line p-3 text-start active:bg-canvas">
      <span className="text-xs leading-tight text-muted">{label}</span>
      <span className={`text-lg font-bold tabular-nums leading-tight ${red ? 'text-red-700' : ''}`}>{value}</span>
    </button>
  );
}

export function Head({ children, action }: { children: React.ReactNode; action?: { label: string; on: () => void } }) {
  return (
    <div className="mb-2 flex items-baseline justify-between px-1">
      <h2 className="text-[13px] font-semibold uppercase tracking-wide text-muted">{children}</h2>
      {action && <button onClick={action.on} className="text-sm font-medium">{action.label}</button>}
    </div>
  );
}
const Quiet = ({ children }: { children: React.ReactNode }) => <div className="rounded-2xl bg-canvas px-4 py-4 text-sm text-muted">{children}</div>;
