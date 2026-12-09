import React, { useEffect, useMemo, useRef, useState } from 'react';
import { store, useShop } from '../store';
import { balanceOf, balances, kindKey, newId, reversedIds } from '../core/ledger';
import { normalizeName } from '../core/match';
import { placeText } from '../core/place';
import { matchesSearch, searchText } from '../core/search';
import { EntryForm, EntryKindChoice, KindSwitch } from './Assistant';
import { DeliveriesView } from './Deliveries';
import { CollectView, TodayLine, UpiSheet } from './Collect';
import { waNumber } from '../statement';
import { PilotCard, ActivityCard, DataCard, ExportCard, LockCard, Printable, PrintJob, ShopSettings } from './Shop';
import { askPin, isSealed, openBackup, sealBackup } from '../security';
import { useAssistantCtx } from '../useAssistant';
import { useHeard } from '../useHeard';
import { VoiceSettings } from './Voice';
import { Avatar, Field, Icon, Title } from './kit';
import { Lang, LANGS } from '../core/lang/langs';
import { native } from '../voice/native';
import { T, useT } from '../useT';
import { CustomerTodos, dueLabel } from './Todo';
import { howOften, isActive, withAmount } from '../core/deliveries';
import { formatINR } from '../core/numbers';
import { Customer, LedgerEntry } from '../core/types';
import { openWhatsApp, statementText } from '../statement';

const when = (ts?: number) => ts ? new Date(ts).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';

const pauseText = (p: { from: number; to: number }) =>
  [p.from, p.to].map((x) => new Date(x).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })).join('–');
const MAX_ROWS = 200; // more than this is found faster by searching

const owedColor = (b: number) => (b > 0 ? 'text-red-700' : 'text-muted');

export type Book = 'customers' | 'deliveries' | 'collect';
/** The accounts page: the customers, or who gets which repeat delivery. */
export function KhataTab({ open, book, setBook }: { open: (id: string) => void; book: Book; setBook: (b: Book) => void }) {
  return (
    <div className="space-y-4 p-4">
      <div role="tablist" className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-white p-1">
        {(['customers', 'deliveries', 'collect'] as const).map((b) => (
          <button key={b} role="tab" data-book={b} aria-selected={book === b} onClick={() => setBook(b)} className={`min-h-[44px] rounded-lg px-2 text-sm font-semibold leading-tight ${book === b ? 'bg-ink text-white' : 'text-muted'}`}><T k={b} below soft="text-xs opacity-80" /></button>
        ))}
      </div>
      {book === 'customers' ? <Customers open={open} onCollect={() => setBook('collect')} /> : book === 'deliveries' ? <DeliveriesView open={open} /> : <CollectView open={open} />}
    </div>
  );
}

export function Customers({ open, onCollect }: { open: (id: string) => void; onCollect: () => void }) {
  const shop = useShop();
  const { t } = useT();
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState('');
  const bal = useMemo(() => balances(shop.ledger), [shop.ledger]);
  // everything shown in a row can be searched, in any script ("ramesh" also finds రమేష్)
  const texts = useMemo(() => {
    const words = { flat: t('flat'), building: t('building'), area: t('area'), landmark: t('landmark') }; // both languages
    return new Map(shop.customers.map((c) => [c.id, searchText(c, words)]));
  }, [shop.customers, t]);
  const list = useMemo(() => shop.customers
    .filter((c) => matchesSearch(texts.get(c.id)!, q))
    .sort((a, b) => (bal.get(b.id) ?? 0) - (bal.get(a.id) ?? 0)), [shop.customers, texts, bal, q]);
  const total = [...bal.values()].reduce((s, v) => s + Math.max(0, v), 0);
  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-brand-700 px-5 py-4 text-white">
        <div className="text-sm text-white/80"><span><T k="total" /></span></div>
        <div className="text-3xl font-bold tabular-nums">{formatINR(total)}</div>
        <TodayLine onCollect={onCollect} />
      </div>
      <div className="relative">
        <Icon name="search" className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted" />
        <input data-testid="search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search')} aria-label={t('search')} className="field ps-10" />
      </div>
      {adding ? (
        <div className="card p-4">
          <h2 className="mb-3 text-lg font-semibold"><span><T k="addCustomer" /></span></h2>
          <CustomerForm done={() => setAdding(false)} />
        </div>
      ) : (
        <button onClick={() => setAdding(true)} className="btn-soft w-full">+ <span><T k="addCustomer" /></span></button>
      )}
      <ul className="card divide-y divide-line overflow-hidden">
        {list.length === 0 && <li className="px-4 py-6 text-center text-muted">{t('none')}</li>}
        {list.slice(0, MAX_ROWS).map((c) => {
          const b = bal.get(c.id) ?? 0;
          const where = placeText(c, 'Flat');
          return (
            <li key={c.id}>
              <button onClick={() => open(c.id)} className="flex min-h-[64px] w-full items-center gap-3 px-4 py-2.5 text-start active:bg-canvas">
                <Avatar name={c.name} />
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-semibold">{c.name}</span>
                  {where && <span className="line-clamp-2 block text-sm text-muted">{where}</span>}
                </span>
                <span className={`shrink-0 font-semibold tabular-nums ${owedColor(b)}`}>{formatINR(b)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Nicknames: what the shop calls this customer. They are used to find them by voice. */
function Nicknames({ id }: { id: string }) {
  const shop = useShop();
  const { t } = useT();
  const [v, setV] = useState('');
  const [taken, setTaken] = useState(false);
  const c = shop.customers.find((x) => x.id === id);
  if (!c) return null;
  const add = () => { if (!v.trim()) return; const ok = store.setNickname(id, v, true); setTaken(!ok); if (ok) setV(''); };
  return (
    <div data-testid="nicknames">
      <div className="mb-1 text-sm font-medium text-muted"><T k="nicknames" /></div>
      <div className="mb-2 flex flex-wrap gap-1">
        {c.aliases.map((a) => (
          <span key={a} className="inline-flex items-center gap-1 rounded-full bg-canvas py-1 pe-1 ps-3 text-sm"><bdi>{a}</bdi>
            <button type="button" aria-label={`${t('remove')}: ${a}`} onClick={() => store.setNickname(id, a, false)} className="grid h-7 w-7 place-items-center rounded-full text-muted"><Icon name="close" size={14} /></button></span>
        ))}
      </div>
      <div className="flex gap-2">
        <input data-testid="nick-input" value={v} maxLength={30} dir="auto" aria-label={t('nicknames')} onChange={(e) => { setV(e.target.value); setTaken(false); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} className="field min-w-0 flex-1" />
        <button type="button" data-testid="nick-add" onClick={add} disabled={!v.trim()} className="btn-line shrink-0"><span><T k="addNick" /></span></button>
      </div>
      {taken && <div role="alert" className="mt-1 text-sm text-red-700">{t('samePerson')}</div>}
    </div>
  );
}

const ADDRESS = [['flat', 'flatNo'], ['building', 'building'], ['place', 'area'], ['landmark', 'landmark']] as const;

/** Add a customer, or change one. Every part of the address is optional. */
function CustomerForm({ customer, done }: { customer?: Customer; done: () => void }) {
  const { t } = useT();
  const shop = useShop();
  const [v, setV] = useState({ name: customer?.name ?? '', flat: customer?.flat ?? '', building: customer?.building ?? '', place: customer?.place ?? '', landmark: customer?.landmark ?? '', phone: customer?.phone ?? '', nick: '' });
  const clean = { name: v.name.trim(), flat: v.flat.trim().toUpperCase() || undefined, building: v.building.trim() || undefined, place: v.place.trim() || undefined, landmark: v.landmark.trim() || undefined, phone: v.phone.trim() || undefined };
  // new customers: the names people really use ("Pappu, 302 wale"), so they can be found by voice
  const nicks = [...new Set(v.nick.split(',').map((x) => x.trim()).filter((x) => x && normalizeName(x) !== normalizeName(clean.name)))];
  const phoneOk = !clean.phone || !!waNumber(clean.phone);
  // two people who look exactly the same could never be told apart when charging one of them
  const same = !!clean.name && shop.customers.some((c) => c.id !== customer?.id &&
    normalizeName(c.name) === normalizeName(clean.name) && placeText(c).toLowerCase() === placeText({ ...c, ...clean }).toLowerCase());
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!clean.name || same || !phoneOk) return;
        if (customer) store.editCustomer(customer.id, clean);
        else store.addCustomer({ id: newId('c'), ...clean, aliases: nicks, createdAt: Date.now() });
        done();
      }}
    >
      <Field label={<T k="wName" />} error={same}>{(id) => (
        <input id={id} data-testid="c-name" autoFocus={!customer} value={v.name} maxLength={60} dir="auto" autoComplete="off" onChange={(e) => setV({ ...v, name: e.target.value })} className="field" />
      )}</Field>
      {ADDRESS.map(([k, label]) => (
        <Field key={k} label={<T k={label} />}>{(id) => (
          <input id={id} data-testid={`c-${k}`} value={v[k]} maxLength={k === 'flat' ? 10 : 60} dir="auto" autoComplete="off" onChange={(e) => setV({ ...v, [k]: e.target.value })} className="field" />
        )}</Field>
      ))}
      <Field label={<T k="phone" />} error={!phoneOk}>{(id) => (
        <input id={id} data-testid="c-phone" type="tel" inputMode="tel" autoComplete="off" value={v.phone} maxLength={16} onChange={(e) => setV({ ...v, phone: e.target.value.replace(/[^\d+ -]/g, '') })} className="field" />
      )}</Field>
      {same && <div role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{t('samePerson')}</div>}
      {customer ? <Nicknames id={customer.id} /> : (
        <Field label={<T k="nicknames" />}>{(id) => (
          <input id={id} data-testid="c-nick" value={v.nick} maxLength={80} dir="auto" autoComplete="off" placeholder="Pappu, 302 wale" onChange={(e) => setV({ ...v, nick: e.target.value })} className="field" />
        )}</Field>
      )}
      <div className="grid grid-cols-2 gap-2 pt-1">
        <button type="button" onClick={done} className="btn-line"><span><T k="close" /></span></button>
        <button disabled={!clean.name || same || !phoneOk} className="btn-main"><span><T k="save" /></span></button>
      </div>
    </form>
  );
}

export function CustomerDetail({ id, back }: { id: string; back: () => void }) {
  const shop = useShop();
  const { t, lang } = useT();
  const a = useAssistantCtx();
  const [editing, setEditing] = useState(false);
  const [kind, setKind] = useState<EntryKindChoice | null>(null);
  const [upiOpen, setUpiOpen] = useState(false);
  const gone = useMemo(() => reversedIds(shop.ledger), [shop.ledger]);
  const c = shop.customers.find((x) => x.id === id);
  if (!c) return null;
  const mine = shop.ledger.filter((e) => e.customerId === id);
  const entries = mine.slice().reverse();
  // the balance after each entry, and what was given and paid back in all (reversed pairs left out)
  const after = new Map<string, number>();
  let run = 0, given = 0, paidBack = 0;
  for (const e of mine) {
    run = Math.round((run + e.delta) * 100) / 100;
    after.set(e.id, run);
    if (gone.has(e.id) || e.kind === 'reversal') continue;
    if (e.delta > 0) given += e.delta; else paidBack -= e.delta;
  }
  const bal = balanceOf(shop.ledger, id);
  const subs = shop.subscriptions.filter((s) => isActive(s) && s.customerId === id);
  const where = placeText(c, 'Flat');
  return (
    <div className="space-y-4 p-4">
      <div className="flex items-center justify-between">
        <button onClick={back} aria-label={t('tabKhata')} title={t('tabKhata')} className="grid h-11 w-11 shrink-0 -ms-2 place-items-center text-brand-700"><Icon name="back" className="rtl:-scale-x-100" /></button>
        {!editing && (
          <div className="-me-2 flex items-center gap-1">
            <button data-testid="top-whatsapp" onClick={() => a.raw({ kind: 'action', action: 'share_statement', customerId: id, source: 'app', lang })} aria-label={t('sendStatement')} title={t('sendStatement')} className="btn min-h-[44px] gap-1 rounded-full border border-line bg-white px-3 text-sm"><Icon name="chat" size={18} /><span>WhatsApp</span></button>
            <button data-testid="top-upi" onClick={() => setUpiOpen(true)} aria-label={t('payUpi')} title={t('payUpi')} className="btn min-h-[44px] gap-1 rounded-full border border-line bg-white px-3 text-sm"><Icon name="qr" size={18} /><span>UPI</span></button>
            <button data-testid="edit" onClick={() => setEditing(true)} aria-label={t('edit')} title={t('edit')} className="grid h-11 w-11 place-items-center text-brand-700"><Icon name="edit" size={18} /></button>
          </div>
        )}
      </div>
      {upiOpen && <UpiSheet customerId={id} close={() => setUpiOpen(false)} />}
      {editing ? (
        <div className="card p-4"><CustomerForm customer={c} done={() => setEditing(false)} /></div>
      ) : (
        <div className="card p-4">
          <div className="flex items-center gap-3">
            <Avatar name={c.name} size="h-12 w-12 text-lg" />
            <div className="min-w-0">
              <h1 className="break-words text-xl font-bold">{c.name}</h1>
              {where && <div className="flex gap-1 text-sm text-muted"><Icon name="pin" size={16} className="mt-0.5" /><span data-testid="address">{where}</span></div>}
            </div>
          </div>
          <div className="mt-4 flex items-baseline gap-2">
            <span className={`text-3xl font-bold tabular-nums ${owedColor(bal)}`}>{formatINR(bal)}</span>
            <span className="text-muted"><T k="due" /></span>
          </div>
          {mine.length > 0 && <div data-testid="totals" className="mt-1 flex flex-wrap gap-x-4 text-sm text-muted"><span>{t('givenTotal', { amt: formatINR(given) })}</span><span>{t('paidTotal', { amt: formatINR(paidBack) })}</span></div>}
          {subs.map((s) => <div key={s.id} className="mt-1 text-sm text-muted">{withAmount(s)} · {howOften('en', s)}{s.pauses.length ? ` · paused ${s.pauses.map(pauseText).join(', ')}` : ''}</div>)}
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button data-testid="add-credit" onClick={() => setKind('add_credit')} className="btn-soft"><span><T k="kCredit" below /></span></button>
            <button data-testid="add-payment" onClick={() => setKind('record_payment')} className="btn-main"><span><T k="kPayment" below /></span></button>
          </div>
        </div>
      )}
      {kind && !editing && (
        <div className="card space-y-3 p-4">
          <KindSwitch kind={kind} set={setKind} />
          <EntryForm customerId={id} kind={kind} source="app" done={() => setKind(null)} />
          <button onClick={() => setKind(null)} className="btn w-full text-muted"><span><T k="close" /></span></button>
        </div>
      )}
      <CustomerTodos id={id} />
      <div>
        <Title><T k="history" /></Title>
        <ul className="card divide-y divide-line">
          {entries.length === 0 && <li className="px-4 py-6 text-center text-muted">{t('none')}</li>}
          {entries.slice(0, MAX_ROWS).map((e) => <EntryRow key={e.id} e={e} reversed={gone.has(e.id)} after={after.get(e.id)} />)}
        </ul>
      </div>
    </div>
  );
}

/** One line of the khata: what kind it is, when, what it was for, and the balance after it. */
function EntryRow({ e, reversed, after }: { e: LedgerEntry; reversed: boolean; after?: number }) {
  const heard = useHeard();
  const { t } = useT();
  const kind = t(kindKey(e));
  const items = e.items ?? [];
  const rest = items.length ? Math.round((e.delta - items.reduce((x, l) => x + l.amount, 0)) * 100) / 100 : 0;
  const badge = e.kind === 'credit' ? 'bg-ink text-white' : e.kind === 'reversal' ? 'border border-dashed border-line text-muted' : 'border border-ink text-ink';
  return (
    <li data-testid="entry" className="flex items-start justify-between gap-3 px-4 py-3">
      <div className={`min-w-0 flex-1 ${reversed ? 'text-muted line-through' : ''}`}>
        <div className="flex flex-wrap items-center gap-2">
          <span data-testid="entry-kind" className={`rounded-full px-2 py-0.5 text-xs font-semibold ${badge}`}>{kind}</span>
          <bdi dir="ltr" className="text-xs text-muted">{when(e.ts)}</bdi>
          {e.source === 'lock' && <Icon name="lock" size={14} className="text-muted" />}
        </div>
        {items.length ? (
          <ul data-testid="entry-items" className="mt-1 space-y-0.5 text-sm">
            {items.map((l, i) => <li key={i} className="flex justify-between gap-3"><bdi className="break-words">{l.name}</bdi><span dir="ltr" className="tabular-nums text-muted">{formatINR(l.amount)}</span></li>)}
            {rest > 0 && <li className="flex justify-between gap-3 text-muted"><span>{t('notItemised')}</span><span dir="ltr" className="tabular-nums">{formatINR(rest)}</span></li>}
          </ul>
        ) : e.item ? <div className="mt-0.5 break-words font-medium">{e.item}</div> : null}
        {e.heard && <div className="mt-0.5 break-words text-sm text-muted">“{heard(e.heard)}”</div>}
        {after !== undefined && <div data-testid="after" className="mt-0.5 text-xs text-muted">{t('balAfter', { amt: formatINR(after) })}</div>}
      </div>
      <div className="flex shrink-0 flex-col items-end">
        <div dir="ltr" data-testid="delta" className={`font-semibold tabular-nums ${reversed ? 'text-muted line-through' : e.delta > 0 ? 'text-red-700' : 'text-ink'}`}>{e.delta > 0 ? '+' : '−'}{formatINR(Math.abs(e.delta))}</div>
        {!reversed && e.kind !== 'reversal' && e.kind !== 'opening' && (
          <button onClick={() => store.reverseEntry(e.id, 'app')} className="-me-2 min-h-[36px] px-2 text-sm text-muted underline"><span><T k="reverse" /></span></button>
        )}
      </div>
    </li>
  );
}

export function ReviewTab() {
  const shop = useShop();
  const { t: tr } = useT();
  const gone = useMemo(() => reversedIds(shop.ledger), [shop.ledger]);
  const pending = [
    ...shop.ledger.filter((e) => e.source === 'lock' && e.kind !== 'reversal').map((e) => ({
      id: e.id, ts: e.ts, title: `${shop.customers.find((c) => c.id === e.customerId)?.name} — ${tr(kindKey(e))} ${formatINR(Math.abs(e.delta))}`,
      sub: e.heard ?? '', reversible: !gone.has(e.id), ledger: true,
    })),
    ...shop.tasks.filter((t) => t.source === 'lock').map((t) => ({ id: t.id, ts: t.createdAt, title: t.text || t.item || '', sub: dueLabel(t), reversible: t.status === 'open', ledger: false })),
    ...shop.subscriptions.filter((s) => s.source === 'lock' && isActive(s)).map((s) => ({ id: s.id, ts: s.createdAt ?? 0, title: `${shop.customers.find((c) => c.id === s.customerId)?.name} — ${withAmount(s)}`, sub: howOften('en', s), reversible: true, ledger: false, stop: true })),
    ...shop.orders.filter((o) => o.source === 'lock').map((o) => ({ id: o.id, ts: o.createdAt, title: `${tr('orders')}: ${o.item}`, sub: '', reversible: o.status === 'open', ledger: false })),
  ].filter((x) => !shop.reviewed.includes(x.id)).sort((a, b) => b.ts - a.ts);

  return (
    <div className="space-y-4 p-4">
      <div className="card p-4">
        <div className="text-lg font-semibold">{pending.length ? tr('reviewTitle', { n: pending.length }) : tr('reviewOk')}</div>
        <div className="text-sm text-muted">{tr('reviewHelp')}</div>
        {pending.length > 0 && <button onClick={() => store.markReviewed(pending.map((p) => p.id))} className="btn-main mt-3">{tr('allOk')}</button>}
      </div>
      {pending.length > 0 && <ul className="card divide-y divide-line">
        {pending.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-2 px-4 py-3">
            <div>
              <div className="font-medium">{p.title}</div>
              <div className="text-xs text-muted"><bdi dir="ltr">{when(p.ts)}</bdi> {p.sub && `· “${p.sub}”`}</div>
            </div>
            <div className="flex shrink-0 gap-2">
              <button onClick={() => store.markReviewed([p.id])} aria-label={tr('allOk')} className="btn-soft px-3">✓</button>
              {p.reversible && (
                <button onClick={() => { if (p.ledger) store.reverseEntry(p.id, 'app'); else if ('stop' in p) store.update((d) => ({ ...d, subscriptions: d.subscriptions.map((s) => (s.id === p.id ? { ...s, stopped: true, change: undefined } : s)) })); else store.undoIds([p.id], 'app'); store.markReviewed([p.id]); }} className="btn border border-line px-3 text-sm text-red-700">{tr('reverse')}</button>
              )}
            </div>
          </li>
        ))}
      </ul>}
    </div>
  );
}

export function SettingsTab() {
  const shop = useShop();
  const { t, lang } = useT();
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const words = useMemo(() => [...new Set([
    ...shop.customers.flatMap((c) => [c.name, ...c.aliases]),
    ...shop.suppliers.flatMap((s) => [s.name, ...s.aliases]),
    ...shop.products.flatMap((p) => p.aliases),
    ...shop.learned.map((l) => l.word),
  ])].filter((w) => !/^\d+$/.test(w)), [shop.customers, shop.suppliers, shop.products, shop.learned]);
  useEffect(() => { if (!note) return; const i = setTimeout(() => setNote(''), 6000); return () => clearTimeout(i); }, [note]);

  const put = (s: Partial<typeof shop.settings>) => store.update((d) => ({ ...d, settings: { ...d.settings, ...s } }));
  const toggle = (k: 'autoSendFlow' | 'speak' | 'lockedBalance') => put({ [k]: !shop.settings[k] });

  const [pass, setPass] = useState('');
  const [sealed, setSealed] = useState<string | null>(null); // a backup with a password, waiting for it
  const [printJob, setPrintJob] = useState<PrintJob | null>(null);
  const backup = async () => {
    if (!(await askPin('backup'))) return;
    const name = `zubaani-backup-${new Date().toLocaleDateString('en-CA')}${pass ? '-locked' : ''}.json`;
    const text = pass ? await sealBackup(store.exportJson(), pass) : store.exportJson();
    store.log('backup', pass ? 'with a password' : 'without a password');
    setPass('');
    if (native) { await native.shareFile({ name, text }).catch((e) => setNote(String(e))); return; }
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };
  const restore = async (f: File | undefined) => {
    if (file.current) file.current.value = '';
    if (!f || !confirm(t('eraseSure')) || !(await askPin('restore'))) return;
    const text = await f.text();
    if (isSealed(text)) { setSealed(text); setPass(''); return; }
    setNote(store.importJson(text) ? `✓ ${t('saved')}` : t('badBackup'));
  };
  const unseal = async () => {
    const text = sealed && (await openBackup(sealed, pass));
    if (!text) { setNote(t('wrongPass')); return; }
    setSealed(null); setPass('');
    setNote(store.importJson(text) ? `✓ ${t('saved')}` : t('badBackup'));
  };

  return (
    <div className="space-y-5 p-4">
      <label className="card block p-4">
        <span className="block font-semibold"><span><T k="language" /></span></span>
        <span className="mb-2 block text-sm text-muted"><span><T k="languageHelp" /></span></span>
        <select data-testid="language" value={lang === 'hi' && shop.settings.script === 'devanagari' ? 'hi-deva' : lang}
          onChange={(e) => put(e.target.value === 'hi-deva' ? { lang: 'hi', script: 'devanagari' } : e.target.value === 'hi' ? { lang: 'hi', script: 'roman' } : { lang: e.target.value as Lang })} className="field">
          {LANGS.map((l) => (l.code === 'hi'
            ? [<option key="hi" value="hi">Hinglish — Hindi + English, Roman letters</option>, <option key="hi-deva" value="hi-deva">हिन्दी — Hindi, Devanagari</option>]
            : <option key={l.code} value={l.code}>{l.name}{l.code === 'en' ? '' : ` (${l.english})`}</option>))}
        </select>
      </label>
      <VoiceSettings />
      <ShopSettings />
      <div className="card divide-y divide-line">
        <Toggle on={shop.settings.speak} onClick={() => toggle('speak')} title={<T k="speakOn" />} />
        <Toggle on={shop.settings.autoSendFlow} onClick={() => toggle('autoSendFlow')} title={<T k="autoSend" />} sub="Wispr Flow" />
        <Toggle on={shop.settings.lockedBalance} onClick={() => toggle('lockedBalance')} title={<T k="lockBal" />} />
        {!native && 'Notification' in window && <Toggle on={!!shop.settings.alerts} title={<T k="alerts" />} onClick={async () => {
          if (shop.settings.alerts) { put({ alerts: false }); return; }
          const ok = (await Notification.requestPermission()) === 'granted';
          put({ alerts: ok });
          if (!ok) setNote(t('alertsNo'));
        }} />}
        {native && <Toggle on={!!shop.settings.lockMic} title={t('lockMic')} onClick={async () => put({ lockMic: (await native!.setLockMic({ on: !shop.settings.lockMic })).on })} />}
        {native && <Toggle on={!!shop.settings.bubble} title={t('bubble')} onClick={async () => put({ bubble: (await native!.setBubble({ on: !shop.settings.bubble })).on })} />}
      </div>
      <Field label={<T k={sealed ? 'restorePass' : 'backupPass'} />}>{(id) => (
        <input id={id} data-testid="backup-pass" type="password" autoComplete="new-password" value={pass} maxLength={100} onChange={(e) => setPass(e.target.value)} className="field" />
      )}</Field>
      {sealed && <button data-testid="unseal" onClick={unseal} disabled={!pass} className="btn-main w-full"><span><T k="restore" /></span></button>}
      <div className="grid grid-cols-2 gap-2">
        <button onClick={backup} className="btn-main"><span><T k="backup" below /></span></button>
        <button onClick={() => file.current?.click()} className="btn-line"><span><T k="restore" below /></span></button>
        <input ref={file} type="file" accept=".json,application/json" className="hidden" onChange={(e) => restore(e.target.files?.[0])} />
      </div>
      {note && <div role="status" className="rounded-xl bg-amber-50 p-3 text-amber-900">{note}</div>}
      <details className="card p-4">
        <summary className="cursor-pointer font-semibold">Wispr Flow dictionary</summary>
        <div className="my-3 flex flex-wrap gap-1">{words.slice(0, 60).map((w) => <span key={w} className="rounded-full bg-canvas px-2.5 py-1 text-sm">{w}</span>)}{words.length > 60 && <span className="text-sm">+{words.length - 60}</span>}</div>
        <button onClick={() => navigator.clipboard?.writeText(words.join('\n')).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }, (e) => setNote(String(e)))} className="btn-soft w-full">{copied ? '✓' : 'Copy for Flow dictionary'}</button>
      </details>
      <div className="card p-4">
        <div className="font-semibold"><span><T k="learned" /></span></div>
        {shop.learned.length === 0 ? <div className="text-sm text-muted">{t('none')}</div> : (
          <ul className="mt-1 divide-y divide-line">{shop.learned.map((l) => <li key={l.word} className="flex items-center justify-between gap-2 py-1"><span className="min-w-0">“{l.word}” = {l.label}{l.price !== undefined ? ` · ${formatINR(l.price)}` : ''}<span className="block text-xs text-muted">{new Date(l.learnedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span></span><button data-testid="forget-word" aria-label={`${t('remove')}: ${l.word}`} onClick={() => store.forgetWord(l.word)} className="grid h-11 w-11 shrink-0 place-items-center text-muted"><Icon name="trash" size={16} /></button></li>)}</ul>
        )}
      </div>
      <ExportCard onPrint={setPrintJob} />
      {printJob && <Printable job={printJob} done={() => setPrintJob(null)} />}
      <LockCard />
      <DataCard />
      <ActivityCard />
      <PilotCard />
      <button data-testid="start-empty" onClick={async () => { if (confirm(t('eraseSure')) && (await askPin('erase'))) store.startEmpty(); }} className="btn w-full border border-line bg-white text-red-700"><span><T k="startEmpty" /></span></button>
      <button onClick={async () => { if (confirm(t('eraseSure')) && (await askPin('erase'))) store.reset(); }} className="btn w-full text-sm text-muted"><span><T k="demoReset" /></span></button>
    </div>
  );
}

function Toggle({ on, onClick, title, sub }: { on: boolean; onClick: () => void; title: React.ReactNode; sub?: string }) {
  return (
    <button role="switch" aria-checked={on} onClick={onClick} className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-start">
      <span><span className="block font-medium">{title}</span>{sub && <span className="block text-sm text-muted">{sub}</span>}</span>
      <span dir="ltr" className={`h-7 w-12 shrink-0 rounded-full p-1 transition ${on ? 'bg-brand-600' : 'bg-stone-300'}`}><span className={`block h-5 w-5 rounded-full bg-white transition ${on ? 'translate-x-5' : ''}`} /></span>
    </button>
  );
}
