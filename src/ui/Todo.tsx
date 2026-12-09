// The to-do page: type or say anything; it is sorted by when it has to be done.
import { useEffect, useMemo, useRef, useState } from 'react';
import { keepAnchor, store, useShop } from '../store';
import { T, useT } from '../useT';
import { useAssistantCtx } from '../useAssistant';
import { Repeat, Step, Task } from '../core/types';
import { dayName, formatDue, repeatText } from '../core/lang/format';
import { formatINR } from '../core/numbers';
import { newId } from '../core/ledger';
import { howOften, isActive, withAmount } from '../core/deliveries';
import { FestivalSection, StockSection } from './Stock';
import { Category, categoryOf, firstOn, isLate } from '../core/todo';
import { matchesSearch } from '../core/search';
import { phonetic } from '../core/match';
import { tokenize } from '../core/text';
import { msg } from '../core/lang/messages';
import { Lang } from '../core/lang/langs';
import { placeText } from '../core/place';
import { beep } from '../voice/speak';
import { Field, Icon, Title } from './kit';

const REPEATS: [Repeat | '', string][] = [['', 'never'], ['daily', 'daily1'], ['weekly', 'weekly1'], ['monthly', 'monthly1']];
const startOfDay = (t: number) => new Date(t).setHours(0, 0, 0, 0);
const DAY = 86400000;

function group(t: Task, now: number): 'overdue' | 'dToday' | 'dTomorrow' | 'upcoming' | 'noDate' {
  if (!t.dueAt) return 'noDate';
  if (isLate(t, now)) return 'overdue';
  const days = Math.round((startOfDay(t.dueAt) - startOfDay(now)) / DAY);
  return days === 0 ? 'dToday' : days === 1 ? 'dTomorrow' : 'upcoming';
}
const GROUPS = ['overdue', 'dToday', 'dTomorrow', 'upcoming', 'noDate'] as const;

type Filter = 'all' | Exclude<Category, 'other'> | `#${string}`;
const FILTERS: [Exclude<Category, 'other'>, string][] = [['calls', 'fCalls'], ['money', 'fMoney'], ['deliveries', 'deliveries']];
const SEARCH_FROM = 6; // a short list needs no search box

/** Several lines typed or pasted at once are several to-dos. */
export const splitLines = (text: string) => text.split(/\r?\n/).map((x) => x.replace(/^\s*(?:(?:[-*•]|\d{1,2}[.)]|\[[ x]?\])\s+)+/i, '').trim()).filter(Boolean).slice(0, 50);

function AddTodo({ customerId }: { customerId?: string }) {
  const a = useAssistantCtx();
  const { t } = useT();
  const [text, setText] = useState('');
  const add = (value: string) => splitLines(value).forEach((line) => a.raw({ kind: 'todo', text: line.slice(0, 300), source: 'app', customerId }));
  return (
    <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { add(text); setText(''); } }}>
      <input
        data-testid="todo-new" value={text} maxLength={300} onChange={(e) => setText(e.target.value)}
        onPaste={(e) => {
          const pasted = e.clipboardData.getData('text');
          if (splitLines(pasted).length > 1) { e.preventDefault(); add(text + pasted); setText(''); }
        }}
        placeholder={t('addTodo')} aria-label={t('addTodo')} autoComplete="off" className="field min-w-0 flex-1"
      />
      <button disabled={!text.trim()} aria-label={t('add')} className="btn-main w-12 shrink-0 px-0"><Icon name="plus" /></button>
    </form>
  );
}

/** A customer's own to-dos, on their page. */
export function CustomerTodos({ id }: { id: string }) {
  const shop = useShop();
  const [editing, setEditing] = useState<string | null>(null);
  const items = shop.tasks.filter((x) => x.status === 'open' && x.customerId === id).sort((x, y) => (x.dueAt ?? Infinity) - (y.dueAt ?? Infinity));
  return (
    <section data-testid="customer-todos" className="space-y-2">
      <Title><T k="tabTasks" /></Title>
      {items.length > 0 && <TodoList items={items} editing={editing} setEditing={setEditing} now={Date.now()} />}
      <AddTodo customerId={id} />
    </section>
  );
}

function TodoList({ items, editing, setEditing, now }: { items: Task[]; editing: string | null; setEditing: (id: string | null) => void; now: number }) {
  return (
    <ul className="card divide-y divide-line">
      {items.map((x) => (editing === x.id
        ? <li key={x.id} className="p-4"><EditTodo task={x} close={() => setEditing(null)} /></li>
        : <TodoRow key={x.id} task={x} late={isLate(x, now)} now={now} edit={() => setEditing(x.id)} />))}
    </ul>
  );
}

export function TodoTab() {
  const shop = useShop();
  const { t } = useT();
  const [q, setQ] = useState('');
  const [chosen, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(i); }, []);

  const all = useMemo(() => shop.tasks.filter((x) => x.status === 'open'), [shop.tasks]);
  const filters = useMemo((): [Filter, number][] => {
    const kinds = FILTERS.map(([k]): [Filter, number] => [k, all.filter((x) => categoryOf(x) === k).length]);
    const tags = [...new Set(all.flatMap((x) => x.tags ?? []))].sort().map((g): [Filter, number] => [`#${g}`, all.filter((x) => x.tags?.includes(g)).length]);
    return [...kinds, ...tags].filter(([, n]) => n > 0);
  }, [all]);
  // a filter whose last to-do is gone must not leave an empty page behind
  const filter: Filter = filters.some(([f]) => f === chosen) ? chosen : 'all';
  useEffect(() => { if (filter !== chosen) setFilter('all'); }, [filter, chosen]); // and it does not come back by itself
  const names = useMemo(() => new Map([...shop.customers, ...shop.suppliers].map((c) => [c.id, c.name])), [shop.customers, shop.suppliers]);
  const searching = q.trim() !== '';
  const open = useMemo(() => all
    .filter((x) => filter === 'all' || (filter[0] === '#' ? !!x.tags?.includes(filter.slice(1)) : categoryOf(x) === filter))
    .filter((x) => {
      if (!q.trim()) return true;
      const s = [x.text, x.notes, ...(x.tags ?? []).map((g) => '#' + g), ...(x.steps ?? []).map((p) => p.text), names.get(x.customerId ?? ''), names.get(x.supplierId ?? '')].filter(Boolean).join(' ').toLowerCase();
      return matchesSearch(`${s} ${tokenize(s).map((w) => phonetic(w.raw)).join(' ')}`, q);
    })
    .sort((x, y) => Number(!!y.urgent) - Number(!!x.urgent) || (x.dueAt ?? Infinity) - (y.dueAt ?? Infinity) || x.createdAt - y.createdAt), [all, filter, q, names]);
  const plain = filter === 'all' && !searching; // the other sections belong to the whole list
  const done = shop.tasks.filter((x) => x.status === 'done').sort((x, y) => (y.doneAt ?? 0) - (x.doneAt ?? 0));
  const orders = shop.orders.filter((o) => o.status === 'open');
  const doneOrders = shop.orders.filter((o) => o.status === 'done');
  const nDone = done.length + doneOrders.length;

  return (
    <div className="space-y-5 p-4">
      <AddTodo />

      {(all.length >= SEARCH_FROM || searching) && (
        <div className="relative">
          <Icon name="search" className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted" />
          <input data-testid="todo-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('findTodo')} aria-label={t('findTodo')} className="field ps-10" />
        </div>
      )}
      {filters.length > 0 && all.length > 1 && (
        <div data-testid="todo-filters" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
          {([['all', all.length], ...filters] as [Filter, number][]).map(([f, n]) => (
            <button key={f} data-filter={f} aria-pressed={filter === f} onClick={() => setFilter(f)} className={`min-h-[40px] shrink-0 whitespace-nowrap rounded-full border px-4 text-sm ${filter === f ? 'border-ink bg-ink text-white' : 'border-line bg-white'}`}>
              {f === 'all' ? <T k="fAll" /> : f[0] === '#' ? <bdi>{f}</bdi> : <T k={FILTERS.find(([k]) => k === f)![1]} />} {n}
            </button>
          ))}
        </div>
      )}

      {open.length === 0 && (!plain || orders.length === 0) && <div className="card px-4 py-8 text-center text-muted"><T k={searching ? 'none' : 'listEmpty'} /></div>}

      {GROUPS.map((g) => {
        const items = open.filter((x) => group(x, now) === g);
        return items.length > 0 && (
          <section key={g} data-group={g}>
            <Title><span className={g === 'overdue' ? 'text-red-700' : ''}><T k={g} /></span> <span className="font-normal">{items.length}</span></Title>
            <TodoList items={items} editing={editing} setEditing={setEditing} now={now} />
          </section>
        );
      })}

      {plain && orders.length > 0 && (
        <section data-group="orders">
          <Title><T k="orders" /> <span className="font-normal">{orders.length}</span></Title>
          <ul className="card divide-y divide-line">
            {orders.map((o) => (
              <li key={o.id} className="flex items-center">
                <Tick done={false} label={o.item} toggle={() => store.setOrder(o.id, 'done')} />
                <span className="min-w-0 flex-1 break-words py-3 font-medium">{[o.qty, o.unit ?? (o.qty ? '×' : ''), o.item].filter(Boolean).join(' ')}</span>
                <button aria-label={`${t('remove')}: ${o.item}`} onClick={() => store.setOrder(o.id, 'cancelled')} className="grid h-12 w-12 shrink-0 place-items-center text-muted"><Icon name="trash" size={18} /></button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {plain && <FestivalSection />}
      {plain && <StockSection />}
      {plain && shop.subscriptions.some(isActive) && (
        <section>
          <Title><T k="daily" /></Title>
          <div className="card divide-y divide-line">
            {shop.subscriptions.filter(isActive).map((s) => (
              <div key={s.id} className="px-4 py-3">
                <div className="font-medium">{shop.customers.find((c) => c.id === s.customerId)?.name} · {withAmount(s)}</div>
                <div className="text-sm text-muted"><Both text={(l) => howOften(l, s)} />{s.pauses.map((p) => ` · paused ${[p.from, p.to].map((x) => new Date(x).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })).join('–')}`).join('')}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {plain && nDone > 0 && (
        <details className="card" data-group="completed">
          <summary className="cursor-pointer px-4 py-3 font-medium text-muted"><T k="completed" /> {nDone}</summary>
          <ul className="divide-y divide-line border-t border-line">
            {done.slice(0, 50).map((x) => (
              <li key={x.id} className="flex items-center text-muted">
                <Tick done label={x.text} toggle={() => store.setTask(x.id, 'open')} />
                <span className="min-w-0 flex-1 break-words py-3 pe-4 line-through">{x.text}</span>
              </li>
            ))}
            {doneOrders.slice(0, 50).map((o) => (
              <li key={o.id} className="flex items-center text-muted">
                <Tick done label={o.item} toggle={() => store.setOrder(o.id, 'open')} />
                <span className="min-w-0 flex-1 break-words py-3 pe-4 line-through">{o.item}</span>
              </li>
            ))}
          </ul>
          <div className="border-t border-line p-2"><button onClick={() => store.clearDone()} className="btn w-full text-sm text-muted"><T k="clearDone" /></button></div>
        </details>
      )}
    </div>
  );
}

export function Tick({ done, label, toggle, small }: { done: boolean; label: string; toggle: () => void; small?: boolean }) {
  return (
    <button type="button" role="checkbox" aria-checked={done} aria-label={label} onClick={toggle} className={`grid shrink-0 place-items-center ${small ? 'h-10 w-10' : 'h-12 w-12'}`}>
      <span className={`grid ${small ? 'h-4 w-4' : 'h-5 w-5'} place-items-center rounded-full border-2 ${done ? 'border-muted bg-muted text-white' : 'border-ink'}`}>
        {done && <svg aria-hidden viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2"><path d="M2 6l3 3 5-6" /></svg>}
      </span>
    </button>
  );
}

/** English first, then the shop's language in brackets, for text that is put together from parts. */
export function Both({ text }: { text: (lang: Lang) => string }) {
  const { lang } = useT();
  const en = text('en'), own = text(lang);
  return <>{en}{own.toLowerCase() !== en.toLowerCase() && <span className="opacity-60"> (<bdi>{own}</bdi>)</span>}</>;
}

function TodoRow({ task: x, late, now, edit }: { task: Task; late: boolean; now: number; edit: () => void }) {
  const shop = useShop();
  const a = useAssistantCtx();
  const { lang } = useT();
  const who = shop.customers.find((c) => c.id === x.customerId)?.name ?? shop.suppliers.find((s) => s.id === x.supplierId)?.name;
  const steps = x.steps ?? [];
  // what kind of to-do this is, said the same way every time
  const cat = categoryOf(x);
  const kindKey = { calls: 'fCalls', money: 'fMoney', deliveries: 'deliveries', other: 'tReminder' }[cat];
  return (
    <li data-testid="todo" data-kind={cat}>
      <div className="flex items-start">
        <Tick done={false} label={x.text} toggle={() => store.setTask(x.id, 'done')} />
        <button onClick={edit} className="min-w-0 flex-1 py-3 pe-4 text-start">
          <span className="mb-0.5 flex flex-wrap items-center gap-2">
            <span data-testid="todo-kind" className={`rounded-full px-2 py-0.5 text-xs font-semibold ${cat === 'money' ? 'bg-ink text-white' : 'border border-ink text-ink'}`}><T k={kindKey} soft="opacity-70" />{cat === 'money' && x.collect ? ` ${formatINR(x.collect)}` : ''}</span>
            {who && <span data-testid="todo-who" className="text-sm text-muted"><T k="forWho" p={{ who }} /></span>}
          </span>
          <span className="block break-words font-medium">{x.text}</span>
          {x.notes && <span className="mt-0.5 line-clamp-2 block whitespace-pre-line break-words text-sm text-muted">{x.notes}</span>}
          <span className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-muted empty:hidden">
            {x.urgent && <span className="flex items-center gap-1 font-medium text-ink"><Icon name="flag" size={14} /><T k="urgent" /></span>}
            {x.dueAt && <span className={`flex items-center gap-1 ${late ? 'text-red-700' : ''}`}><Icon name="clock" size={14} />{formatDue('en', x.dueAt, !!x.hasTime, now).replace(/^./, (c) => c.toUpperCase())}</span>}
            {x.repeat && <span className="flex items-center gap-1"><Icon name="repeat" size={14} /><span><Both text={(l) => repeatText(l, x)} /></span></span>}
            {steps.length > 0 && <span>{steps.filter((p) => p.done).length}/{steps.length}</span>}
            {x.tags?.map((g) => <bdi key={g}>#{g}</bdi>)}
            {x.source === 'lock' && <Icon name="lock" size={14} />}
          </span>
        </button>
      </div>
      {steps.length > 0 && (
        <ul className="pb-2 ps-9">
          {steps.map((p) => (
            <li key={p.id} className="flex items-center">
              <Tick done={p.done} label={`${x.text}: ${p.text}`} toggle={() => store.toggleStep(x.id, p.id)} small />
              <span className={`min-w-0 flex-1 break-words pe-4 text-sm ${p.done ? 'text-muted line-through' : ''}`}>{p.text}</span>
            </li>
          ))}
        </ul>
      )}
      {x.collect && x.customerId && (
        <div className="pb-3 pe-4 ps-12">
          {/* opens the usual read-back; only a yes there saves the payment and ticks this off */}
          <button data-testid="record-payment" className="btn-soft px-3 text-sm" onClick={() => a.raw({ kind: 'form', customerId: x.customerId!, type: 'record_payment', amount: x.collect!, source: 'app', lang, todoId: x.id })}>
            <span><T k="recordPay" p={{ amt: formatINR(x.collect) }} /></span>
          </button>
        </div>
      )}
    </li>
  );
}

const pad = (n: number) => String(n).padStart(2, '0');
const dateOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const timeOf = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const MAX_PEOPLE = 300; // a longer list is easier to link by naming the customer in the to-do

function EditTodo({ task: x, close }: { task: Task; close: () => void }) {
  const { t } = useT();
  const shop = useShop();
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { form.current?.scrollIntoView({ block: 'nearest' }); }, []);
  const d = x.dueAt ? new Date(x.dueAt) : null;
  const [v, setV] = useState({
    text: x.text, notes: x.notes ?? '', tags: (x.tags ?? []).map((g) => '#' + g).join(' '), customerId: x.customerId ?? '',
    date: d ? dateOf(d) : '', time: d && x.hasTime ? timeOf(d) : '',
    repeat: (x.repeat ?? '') as Repeat | '', every: String(x.every ?? 1), days: x.days ?? [], urgent: !!x.urgent,
  });
  const [putOff, setPutOff] = useState(false); // a quick button was used: only this one time moves
  const [steps, setSteps] = useState<Step[]>(x.steps ?? []);
  const [step, setStep] = useState('');
  const [openMore, setOpenMore] = useState(!!(x.notes || x.tags?.length || x.steps?.length));
  const put = (to: Partial<typeof v>) => setV({ ...v, ...to });
  const withStep = () => (step.trim() ? [...steps, { id: newId('s'), text: step.trim(), done: false }] : steps);
  const quick = (key: string, at: Date, time: boolean) => (
    <button type="button" data-quick={key} onClick={() => { setPutOff(true); put({ date: dateOf(at), time: time ? timeOf(at) : v.time }); }} className="btn-line min-h-[40px] px-2 py-1 text-sm"><span><T k={key} below /></span></button>
  );
  const inDays = (n: number) => { const at = new Date(); at.setDate(at.getDate() + n); return at; };

  const save = () => {
    if (!v.text.trim()) return;
    const every = Math.min(365, Math.max(1, Math.floor(Number(v.every)) || 1));
    const days = v.repeat === 'weekly' && v.days.length ? [...v.days].sort() : undefined;
    let dueAt = v.date ? new Date(`${v.date}T${v.time || '00:00'}`).getTime() : undefined;
    // a time without a date means today, and something that repeats needs a first date
    if (dueAt === undefined && (v.time || v.repeat)) dueAt = new Date(`${dateOf(new Date())}T${v.time || '00:00'}`).getTime();
    // "every Mon and Thu" starts on the next of those days, not on whatever date was there
    if (dueAt !== undefined && days && !putOff && !days.includes(new Date(dueAt).getDay())) {
      const at = new Date(dueAt);
      dueAt = firstOn(days, new Date(at.getTime() - 1), v.time ? at.getHours() * 3600000 + at.getMinutes() * 60000 : undefined);
    }
    const list = withStep();
    const sameRule = v.repeat === (x.repeat ?? '') && every === (x.every ?? 1) && String(days ?? []) === String(x.days ?? []);
    const anchor = !sameRule ? undefined : putOff ? keepAnchor(x).anchor : dueAt === x.dueAt ? x.anchor : undefined;
    store.editTask(x.id, {
      anchor,
      text: v.text.trim(), notes: v.notes.trim() || undefined, urgent: v.urgent || undefined,
      repeat: v.repeat || undefined, every: v.repeat && every > 1 ? every : undefined, days,
      tags: [...new Set(v.tags.toLowerCase().split(/[\s,#]+/).filter(Boolean).map((g) => g.slice(0, 20)))].slice(0, 5),
      steps: list.length ? list : undefined, customerId: v.customerId || undefined, dueAt, hasTime: dueAt !== undefined && !!v.time,
    });
    close();
  };
  return (
    <form ref={form} className="space-y-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <input data-testid="todo-text" aria-label={t('tabTasks')} value={v.text} maxLength={300} onChange={(e) => put({ text: e.target.value })} className="field font-medium" />
      <div className="grid grid-cols-3 gap-2">
        {quick('inHour', new Date(Date.now() + 3600000), true)}{quick('dTomorrow', inDays(1), false)}{quick('nextWeek', inDays(7), false)}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label={<T k="date" />}>{(id) => <input id={id} data-testid="todo-date" type="date" value={v.date} onChange={(e) => { setPutOff(false); put({ date: e.target.value }); }} className="field min-w-0 px-2" />}</Field>
        <Field label={<T k="time" />}>{(id) => <input id={id} data-testid="todo-time" type="time" value={v.time} onChange={(e) => { setPutOff(false); put({ time: e.target.value }); }} className="field min-w-0 px-2" />}</Field>
      </div>
      <Field label={<T k="repeat" />}>{(id) => (
        <select id={id} data-testid="todo-repeat" value={v.repeat} onChange={(e) => put({ repeat: e.target.value as Repeat | '' })} className="field">
          {REPEATS.map(([k, label]) => <option key={k} value={k}>{t(label)}</option>)}
        </select>
      )}</Field>
      {v.repeat && (
        <Field label={<><T k="everyN" />: {Number(v.every) > 1 ? <Both text={(l) => repeatText(l, { repeat: v.repeat as Repeat, every: Number(v.every) })} /> : 1}</>}>{(id) => (
          <input id={id} data-testid="todo-every" inputMode="numeric" value={v.every} onChange={(e) => put({ every: e.target.value.replace(/\D/g, '').slice(0, 3) })} className="field" />
        )}</Field>
      )}
      {v.repeat === 'weekly' && (
        <div className="grid grid-cols-7 gap-1">
          {[1, 2, 3, 4, 5, 6, 0].map((day) => (
            <button type="button" key={day} data-day={day} aria-pressed={v.days.includes(day)} onClick={() => put({ days: v.days.includes(day) ? v.days.filter((y) => y !== day) : [...v.days, day] })}
              className={`min-h-[44px] rounded-lg border text-sm ${v.days.includes(day) ? 'border-ink bg-ink text-white' : 'border-line bg-white'}`}>{dayName('en', day)}</button>
          ))}
        </div>
      )}
      <label className="flex min-h-[44px] items-center gap-3 font-medium">
        <input type="checkbox" checked={v.urgent} onChange={(e) => put({ urgent: e.target.checked })} className="h-5 w-5 accent-ink" /> <span><T k="urgent" /></span>
      </label>
      <details data-testid="todo-more" open={openMore} onToggle={(e) => setOpenMore(e.currentTarget.open)}>
        <summary className="min-h-[44px] cursor-pointer py-2 font-medium"><T k="more" /></summary>
        <div className="space-y-3 pt-1">
      <div>
        <div className="mb-1 text-sm font-medium text-muted"><T k="steps" /></div>
        {steps.map((p) => (
          <div key={p.id} className="flex items-center">
            <Tick done={p.done} label={p.text} toggle={() => setSteps(steps.map((y) => (y.id === p.id ? { ...y, done: !y.done } : y)))} small />
            <span className="min-w-0 flex-1 break-words text-sm">{p.text}</span>
            <button type="button" aria-label={`${t('remove')}: ${p.text}`} onClick={() => setSteps(steps.filter((y) => y.id !== p.id))} className="grid h-11 w-11 shrink-0 place-items-center text-muted"><Icon name="close" size={16} /></button>
          </div>
        ))}
        <div className="flex gap-2">
          <input data-testid="todo-step" value={step} maxLength={120} placeholder={t('addStep')} aria-label={t('addStep')} autoComplete="off" onChange={(e) => setStep(e.target.value)} className="field min-w-0 flex-1"
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); setSteps(withStep()); setStep(''); } }} />
          <button type="button" disabled={!step.trim()} aria-label={t('addStep')} onClick={() => { setSteps(withStep()); setStep(''); }} className="btn-soft w-12 shrink-0 px-0"><Icon name="plus" /></button>
        </div>
      </div>
      <Field label={<T k="notes" />}>{(id) => <textarea id={id} data-testid="todo-notes" rows={2} maxLength={1000} value={v.notes} onChange={(e) => put({ notes: e.target.value })} className="field" />}</Field>
      <Field label={<T k="tags" />}>{(id) => <input id={id} data-testid="todo-tags" value={v.tags} maxLength={100} placeholder="#supplier #home" autoComplete="off" onChange={(e) => put({ tags: e.target.value })} className="field" />}</Field>
      {shop.customers.length > 0 && shop.customers.length <= MAX_PEOPLE && (
        <Field label={<T k="customer" />}>{(id) => (
          <select id={id} data-testid="todo-customer" value={v.customerId} onChange={(e) => put({ customerId: e.target.value })} className="field">
            <option value="">{t('noOne')}</option>
            {shop.customers.map((c) => <option key={c.id} value={c.id}>{[c.name, placeText(c)].filter(Boolean).join(', ')}</option>)}
          </select>
        )}</Field>
      )}
        </div>
      </details>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={close} className="btn-line"><span><T k="close" below /></span></button>
        <button data-testid="todo-save" disabled={!v.text.trim()} className="btn-main"><span><T k="save" below /></span></button>
      </div>
      <button type="button" data-testid="todo-remove" onClick={() => store.setTask(x.id, 'cancelled')} className="btn w-full text-red-700"><Icon name="trash" size={18} /> <span><T k="remove" /></span></button>
    </form>
  );
}

// ---------------- alerts while the site is open ----------------
const ALERTED = 'zubaani:alerted';
const WINDOW = 12 * 3600000; // opened later the same day: still worth showing once

/** One to-do whose time has come. Shown once for each date, also after a reload. */
export function DueAlert() {
  const shop = useShop();
  const { t } = useT();
  const [due, setDue] = useState<string[]>([]);
  const announced = useRef(new Set<string>());
  useEffect(() => {
    const check = () => {
      const now = Date.now();
      let seen: string[] = [];
      try { const x = JSON.parse(localStorage.getItem(ALERTED) ?? '[]'); if (Array.isArray(x)) seen = x; } catch { /* start again */ }
      const fresh = store.get().tasks.filter((x) => x.status === 'open' && x.hasTime && x.dueAt! <= now && now - x.dueAt! < WINDOW && !seen.includes(`${x.id}@${x.dueAt}`));
      if (!fresh.length) return;
      // it counts as seen only if the page is really on the screen, not while hidden or closing
      if (document.visibilityState === 'visible') {
        try { localStorage.setItem(ALERTED, JSON.stringify([...seen, ...fresh.map((x) => `${x.id}@${x.dueAt}`)].slice(-300))); } catch { /* shown again next time */ }
      }
      setDue((old) => [...new Set([...old, ...fresh.map((x) => x.id)])]);
      const loud = fresh.filter((x) => !announced.current.has(`${x.id}@${x.dueAt}`));
      if (!loud.length) return;
      loud.forEach((x) => announced.current.add(`${x.id}@${x.dueAt}`));
      beep(660, 250);
      if (store.get().settings.alerts && 'Notification' in window && Notification.permission === 'granted') {
        navigator.serviceWorker?.getRegistration().then((reg) => {
          for (const x of loud.slice(0, 3)) reg?.showNotification('Zubaani', { body: x.text, tag: x.id, icon: `${import.meta.env.BASE_URL}icon.svg` });
        }).catch(() => undefined);
      }
    };
    check();
    const i = setInterval(check, 15000);
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', check); };
  }, []);

  const x = shop.tasks.find((y) => due.includes(y.id) && y.status === 'open');
  if (!x) return null;
  const hide = () => setDue(due.filter((id) => id !== x.id));
  return (
    <div role="alert" data-testid="due-alert" className="border-b border-line bg-ink px-4 py-3 text-white">
      <div className="text-sm opacity-80"><T k="dueNow" /></div>
      <div className="break-words font-semibold">{x.text}</div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button onClick={() => { store.setTask(x.id, 'done'); hide(); }} className="btn bg-white px-3 text-sm text-ink"><span><T k="markDone" /></span></button>
        <button onClick={() => { store.snooze(x.id, Date.now() + 3600000); hide(); }} className="btn border border-white/40 px-3 text-sm"><span><T k="inHour" /></span></button>
        <button onClick={hide} aria-label={t('close')} className="ms-auto grid h-11 w-11 place-items-center"><Icon name="close" size={18} /></button>
      </div>
    </div>
  );
}

/** "2" on the tab: what needs attention now (late and today), not the whole list. */
export const dueNow = (tasks: Task[], now = Date.now()) => tasks.filter((x) => x.status === 'open' && ['overdue', 'dToday'].includes(group(x, now))).length;
export const dueLabel = (t: Task) => (t.dueAt ? formatDue('en', t.dueAt, !!t.hasTime) : t.whenLabel ?? msg('en', 'noDate'));
