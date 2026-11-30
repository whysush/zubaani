// Repeat deliveries by item: water cans → who gets them and how often, milk → who …
import { useEffect, useMemo, useState } from 'react';
import { store, useShop } from '../store';
import { T, useT } from '../useT';
import { amountText, dayKey, deliveredOn, deliveryGroups, howOften, isActive, itemKey, pausedOn, Row, withDelivered } from '../core/deliveries';
import { dayName, repeatText } from '../core/lang/format';
import { newId } from '../core/ledger';
import { placeText } from '../core/place';
import { Repeat, Subscription } from '../core/types';
import { Both, Tick } from './Todo';
import { Field, Icon } from './kit';

const MAX_ROWS = 200; // per item
const REPEATS: [Repeat, string][] = [['daily', 'daily1'], ['weekly', 'weekly1'], ['monthly', 'monthly1']];
const startOfDay = (at = Date.now()) => new Date(at).setHours(0, 0, 0, 0);
const put = (s: Subscription) => store.update((d) => ({
  ...d, subscriptions: d.subscriptions.some((x) => x.id === s.id) ? d.subscriptions.map((x) => (x.id === s.id ? s : x)) : [...d.subscriptions, s],
}));
const dayText = (at: number) => new Date(at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

export function DeliveriesView({ open }: { open: (customerId: string) => void }) {
  const shop = useShop();
  const [editing, setEditing] = useState<string | null>(null); // an id, or 'new'
  const [today, setToday] = useState(() => startOfDay());
  useEffect(() => { const i = setInterval(() => setToday(startOfDay()), 60000); return () => clearInterval(i); }, []); // a new day unticks everything
  const groups = useMemo(() => deliveryGroups(shop, today), [shop, today]);
  const people = useMemo(() => new Map(shop.customers.map((c) => [c.id, c])), [shop.customers]);
  const due = groups.reduce((n, g) => n + g.due, 0), done = groups.reduce((n, g) => n + g.done, 0);

  const tick = (r: Row) => {
    if (r.sub) {
      const now = store.get().subscriptions.find((x) => x.id === r.sub!.id);
      if (now) put({ ...withDelivered(now, Date.now(), !deliveredOn(now, Date.now())), change: undefined });
    } else if (!r.done) store.setTask(r.task!.id, 'done');
  };

  return (
    <div className="space-y-4" data-testid="deliveries">
      <div className="rounded-2xl bg-brand-700 px-5 py-4 text-white">
        <div className="text-sm text-white/80"><T k="dueToday" /></div>
        <div className="text-3xl font-bold tabular-nums" data-testid="due-today">{done} / {due}</div>
      </div>
      {editing === 'new'
        ? <DeliveryForm close={() => setEditing(null)} />
        : <button data-testid="add-delivery" onClick={() => setEditing('new')} className="btn-soft w-full">+ <span><T k="addDelivery" /></span></button>}
      {groups.length === 0 && <p className="card px-4 py-6 text-center text-sm text-muted"><T k="subHint" below /></p>}
      {groups.map((g) => (
        <section key={g.key} data-item={g.key}>
          <h2 className="mb-2 flex items-baseline justify-between gap-3 px-1">
            <span className="font-semibold">{g.label}</span>
            <span className="shrink-0 text-sm text-muted"><T k="dToday" />: <span className="tabular-nums">{g.done} / {g.due}</span></span>
          </h2>
          <ul className="card divide-y divide-line">
            {g.rows.slice(0, MAX_ROWS).map((r) => {
              const c = people.get(r.customerId)!;
              if (editing === r.key && r.sub) return <li key={r.key} className="p-1"><DeliveryForm sub={r.sub} close={() => setEditing(null)} /></li>;
              const pause = r.sub && pausedOn(r.sub, today);
              const where = placeText(c, 'Flat');
              return (
                <li key={r.key} data-row={r.key} className={`flex items-start ${r.due ? '' : 'text-muted'}`}>
                  {r.due || r.done ? <Tick done={r.done} label={`${c.name}: ${r.item}`} toggle={() => tick(r)} /> : <span className="h-12 w-12 shrink-0" />}
                  <button onClick={() => open(c.id)} className="min-w-0 flex-1 py-2.5 text-start">
                    <span className="block break-words font-medium">{c.name}{r.sub && amountText(r.sub) && <span className="font-normal text-muted"> · {amountText(r.sub)}</span>}</span>
                    {where && <span className="block text-sm text-muted">{where}</span>}
                    <span className="mt-0.5 flex items-center gap-1 text-sm text-muted"><Icon name="repeat" size={14} /><span>
                      {pause ? <T k="pausedTill" p={{ d: dayText(pause.to) }} />
                        : <Both text={(l) => (r.sub ? howOften(l, r.sub) : repeatText(l, r.task!))} />}
                      {r.task?.hasTime && r.task.dueAt && `, ${new Date(r.task.dueAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`}
                    </span></span>
                  </button>
                  {r.sub && <button data-testid="edit-delivery" onClick={() => setEditing(r.key)} aria-label={`Edit: ${c.name}, ${r.item}`} className="grid h-12 w-12 shrink-0 place-items-center text-muted"><Icon name="edit" size={18} /></button>}
                </li>
              );
            })}
            {g.rows.length > MAX_ROWS && <li className="px-4 py-3 text-sm text-muted">+{g.rows.length - MAX_ROWS}</li>}
          </ul>
        </section>
      ))}
    </div>
  );
}

function DeliveryForm({ sub, close }: { sub?: Subscription; close: () => void }) {
  const shop = useShop();
  const { t } = useT();
  const [v, setV] = useState({
    customerId: sub?.customerId ?? '', item: sub?.item ?? '', qty: sub?.qty ? String(sub.qty) : '', unit: sub?.unit ?? '',
    repeat: (sub?.repeat ?? 'daily') as Repeat, every: String(sub?.every ?? 1), days: sub?.days ?? [], until: '',
  });
  const set = (x: Partial<typeof v>) => setV((o) => ({ ...o, ...x }));
  const people = useMemo(() => [...shop.customers].sort((a, b) => a.name.localeCompare(b.name)), [shop.customers]);
  const item = v.item.trim();
  // the same thing twice for one customer would be delivered (and ticked) twice
  const twice = !!item && shop.subscriptions.some((s) => isActive(s) && s.id !== sub?.id && s.customerId === v.customerId && itemKey(s.item, shop) === itemKey(item, shop));
  const ok = !!v.customerId && !!item && !twice;
  const paused = sub?.pauses.some((p) => p.to >= startOfDay());
  const change = (f: (s: Subscription) => Subscription) => {
    const now = store.get().subscriptions.find((x) => x.id === sub!.id);
    if (now) put({ ...f(now), change: undefined }); // a spoken "undo" must not bring back something older than this
    close();
  };
  const save = () => {
    const qty = Number(v.qty.replace(',', '.')), every = Number(v.every);
    const rule = {
      repeat: v.repeat, every: every > 1 ? Math.floor(every) : undefined,
      days: v.repeat === 'weekly' && v.days.length ? [...v.days].sort() : undefined,
    };
    const next = { customerId: v.customerId, item, qty: qty > 0 && qty < 100000 ? qty : undefined, unit: v.unit.trim() || undefined };
    if (!sub) { put({ id: newId('sub'), ...next, ...rule, schedule: '', start: startOfDay(), pauses: [] }); close(); return; }
    const same = rule.repeat === (sub.repeat ?? 'daily') && rule.every === sub.every && String(rule.days ?? []) === String(sub.days ?? []);
    const quantityKept = next.qty === sub.qty && next.unit === sub.unit;
    // counting starts afresh only if the rule changed; the old words stay only while they are still true
    change((s) => ({ ...s, ...next, ...(same ? (quantityKept ? {} : { ...rule, schedule: '' }) : { ...rule, schedule: '', start: startOfDay() }) }));
  };
  return (
    <form data-testid="delivery-form" className="card space-y-3 p-4" onSubmit={(e) => { e.preventDefault(); if (ok) save(); }}>
      <Field label={<T k="customer" />}>{(id) => (
        <select id={id} data-testid="d-customer" value={v.customerId} onChange={(e) => set({ customerId: e.target.value })} className="field">
          <option value="" />
          {people.map((c) => <option key={c.id} value={c.id}>{[c.name, placeText(c, 'Flat')].filter(Boolean).join(', ')}</option>)}
        </select>
      )}</Field>
      <Field label={<T k="wItem" />} error={twice}>{(id) => (
        <input id={id} data-testid="d-item" list="delivery-items" value={v.item} maxLength={60} dir="auto" autoComplete="off" onChange={(e) => set({ item: e.target.value })} className="field" />
      )}</Field>
      <datalist id="delivery-items">{shop.products.map((p) => <option key={p.id} value={p.name} />)}</datalist>
      <div className="grid grid-cols-2 items-end gap-2">
        <Field label={<T k="quantity" />}>{(id) => <input id={id} data-testid="d-qty" inputMode="decimal" value={v.qty} onChange={(e) => set({ qty: e.target.value.replace(/[^\d.,]/g, '').slice(0, 6) })} className="field" />}</Field>
        <Field label={<T k="unit" />}>{(id) => <input id={id} data-testid="d-unit" value={v.unit} maxLength={15} dir="auto" onChange={(e) => set({ unit: e.target.value })} className="field" />}</Field>
      </div>
      <Field label={<T k="repeat" />}>{(id) => (
        <select id={id} data-testid="d-repeat" value={v.repeat} onChange={(e) => set({ repeat: e.target.value as Repeat })} className="field">
          {REPEATS.map(([k, label]) => <option key={k} value={k}>{t(label)}</option>)}
        </select>
      )}</Field>
      <Field label={<><T k="everyN" />{Number(v.every) > 1 && <>: <Both text={(l) => repeatText(l, { repeat: v.repeat, every: Number(v.every) })} /></>}</>}>{(id) => (
        <input id={id} data-testid="d-every" inputMode="numeric" value={v.every} onChange={(e) => set({ every: e.target.value.replace(/\D/g, '').slice(0, 3) })} className="field" />
      )}</Field>
      {v.repeat === 'weekly' && (
        <div className="grid grid-cols-7 gap-1">
          {[1, 2, 3, 4, 5, 6, 0].map((day) => (
            <button type="button" key={day} data-day={day} aria-pressed={v.days.includes(day)} onClick={() => set({ days: v.days.includes(day) ? v.days.filter((y) => y !== day) : [...v.days, day] })}
              className={`min-h-[44px] rounded-lg border text-sm ${v.days.includes(day) ? 'border-ink bg-ink text-white' : 'border-line bg-white'}`}>{dayName('en', day)}</button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={close} className="btn-line"><span><T k="close" /></span></button>
        <button data-testid="d-save" disabled={!ok} className="btn-main"><span><T k="save" /></span></button>
      </div>
      {sub && (
        <div className="space-y-2 border-t border-line pt-3">
          {paused ? (
            <button type="button" data-testid="d-resume" onClick={() => change((s) => ({ ...s, pauses: s.pauses.filter((p) => p.to < startOfDay()) }))} className="btn-line w-full"><span><T k="resumeBtn" /></span></button>
          ) : (
            <div className="grid grid-cols-2 items-end gap-2">
              <Field label={<T k="untilDate" />}>{(id) => <input id={id} data-testid="d-until" type="date" min={dayKey(Date.now())} value={v.until} onChange={(e) => set({ until: e.target.value })} className="field min-w-0 px-2" />}</Field>
              <button type="button" data-testid="d-pause" disabled={!v.until || v.until < dayKey(Date.now())} className="btn-line"
                onClick={() => change((s) => ({ ...s, pauses: [...s.pauses, { id: newId('pz'), from: startOfDay(), to: new Date(`${v.until}T23:59:00`).getTime(), source: 'app', createdAt: Date.now() }] }))}><span><T k="pauseBtn" /></span></button>
            </div>
          )}
          <button type="button" data-testid="d-stop" onClick={() => { if (confirm(`${t('remove')}: ${sub.item}?`)) change((s) => ({ ...s, stopped: true })); }} className="btn w-full text-red-700"><span><T k="remove" /></span></button>
        </div>
      )}
    </form>
  );
}
