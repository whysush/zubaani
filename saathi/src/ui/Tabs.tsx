import React, { useEffect, useMemo, useRef, useState } from 'react';
import { DELIVERED, store, useShop } from '../store';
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
import { Avatar, Field, Group, Icon, Switch, Title } from './kit';
import { Lang, LANGS } from '../core/lang/langs';
import { native } from '../voice/native';
import { browserSpeech } from '../voice/mic';
import { splitNameBox } from '../core/account';
import { T, useT } from '../useT';
import { CustomerTodos, dueLabel } from './Todo';
import { howOften, isActive, withAmount } from '../core/deliveries';
import { formatINR } from '../core/numbers';
import { Customer, LedgerEntry } from '../core/types';
import { collectionList } from '../core/collect';
import { tradeOf } from '../core/trades';
import { whenText } from '../core/work';
import { dateText, mealOf, planState } from '../core/tiffin';
import { CustomerPlans } from './Tiffin';
import { DietFields } from './Intake';
import { fastOff, onDays } from '../core/diet';
import { IntakeDraft } from '../core/intake';
import { geminiOffered, hasSharedKey, setGeminiKey, turnOnShared, useGemini } from '../voice/gemini';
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
  const a = useAssistantCtx();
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
  const owing = useMemo(() => new Map(collectionList(shop, Date.now()).map((x) => [x.customer.id, x.days])), [shop]);
  const people = tradeOf(shop.profile?.trade).person[1];
  // "Lunch, dinner", "Lunch, off till Tue"
  const planOf = (id: string) => {
    const now = Date.now(), live = shop.subscriptions.filter((s) => s.customerId === id && !s.once && planState(s, now) !== 'ended');
    if (!live.length) return 'No plan';
    const what = live.map((s) => mealOf(s)).join(', '), st = live.map((s) => planState(s, now));
    return `${what[0].toUpperCase()}${what.slice(1)}${st.every((x) => x === 'paused') ? ', off now' : st.every((x) => x === 'starts') ? `, from ${dateText(live[0].start!)}` : ''}`;
  };
  // with nothing owed: an appointment still to come, or an open order, says more than "Settled"
  const nextVisit = useMemo(() => {
    const m = new Map<string, number>(), from = Date.now() - 3600000;
    for (const b of shop.bookings ?? []) if (b.status === 'booked' && b.customerId && b.at >= from && !(m.get(b.customerId)! <= b.at)) m.set(b.customerId, b.at);
    return m;
  }, [shop.bookings]);
  const openOrder = useMemo(() => new Set((shop.jobs ?? []).filter((j) => j.status === 'open').map((j) => j.customerId)), [shop.jobs]);
  const hasEntries = useMemo(() => new Set(shop.ledger.map((e) => e.customerId)), [shop.ledger]);
  const quiet = (id: string) => {
    const at = nextVisit.get(id);
    if (at !== undefined) return `Booked · ${whenText(at, true, Date.now(), 'en')}`;
    if (openOrder.has(id)) return 'Order open';
    return hasEntries.has(id) ? 'Settled' : '';
  };
  return (
    <div className="px-6 pb-8 pt-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="title">{people}</h1>
        <button data-testid="add-person" onClick={() => a.send('#in:start', 'app', undefined, 'tap')} className="flex h-12 shrink-0 items-center gap-1.5 rounded-full bg-fill2 px-4 text-[15px] font-medium"><Icon name="plus" size={18} />Add</button>
      </div>
      <button onClick={onCollect} data-testid="collect-total" className="mt-5 flex w-full items-center gap-3 rounded-[28px] bg-fill px-6 py-5 text-start">
        <span className="min-w-0 flex-1">
          <span className="block text-[34px] font-bold leading-tight tabular-nums">{formatINR(total)}</span>
          <span className="block text-[15px] text-muted">to collect from {owing.size} {owing.size === 1 ? 'person' : 'people'}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1 text-[15px] font-medium">See list<Icon name="chevron" size={18} className="rtl:-scale-x-100" /></span>
      </button>
      <div className="relative mt-4">
        <Icon name="search" className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-muted" />
        <input data-testid="search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a name" aria-label={t('search')} className="field ps-11" />
      </div>
      <ul className="mt-2">
        {list.length === 0 && <li className="py-6 text-center text-muted">{t('none')}</li>}
        {list.slice(0, MAX_ROWS).map((c) => {
          const b = bal.get(c.id) ?? 0;
          const days = owing.get(c.id);
          const where = placeText(c, 'Flat');
          return (
            <li key={c.id} className="border-b border-line last:border-0">
              <button onClick={() => open(c.id)} className="flex min-h-[72px] w-full items-center gap-4 py-2.5 text-start">
                <Avatar name={c.name} size="h-12 w-12 text-[17px]" />
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-[17px]">{c.name}</span>
                  <span className="line-clamp-1 block text-[14px] text-muted">{[planOf(c.id), where].filter(Boolean).join(' · ')}</span>
                </span>
                {b > 0
                  ? <span className="shrink-0 text-end"><span className={`block text-[17px] font-bold tabular-nums ${days !== undefined && days >= 30 ? 'text-red-700' : ''}`}>{formatINR(b)}</span>{days !== undefined && <span className="block text-[14px] text-muted">{days} day{days === 1 ? '' : 's'}</span>}</span>
                  : <span className="shrink-0 text-[15px] text-muted">{b < 0 ? `${formatINR(-b)} advance` : quiet(c.id)}</span>}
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

/** The Gemini key: kept in this browser only, never in a backup. */
function GeminiSettings() {
  const state = useGemini(), [v, setV] = useState('');
  return (
    <form className="card space-y-3" onSubmit={(e) => { e.preventDefault(); if (v.trim()) { setGeminiKey(v); setV(''); } }}>
      <p className="text-[14px] text-muted">Understands free sentences and mixed languages better. What you say or type, and your customers' names and plans, are sent to Google. Phone numbers, addresses and dues are not. Offline, the voice on this device is used.</p>
      {state === 'refused' && <p role="alert" className="text-[14px] text-red-700">Google did not accept this key. Paste another one.</p>}
      {state === 'off' && hasSharedKey && <button type="button" data-testid="gemini-shared" onClick={turnOnShared} className="btn-main w-full">Turn on</button>}
      {(state === 'refused' || (state === 'off' && !hasSharedKey)) && <><Field label="Gemini API key">{(id) => <input id={id} data-testid="gemini-key" type="password" autoComplete="off" value={v} onChange={(e) => setV(e.target.value)} className="field" />}</Field><button disabled={!v.trim()} className="btn-main w-full">Turn on</button></>}
      {state !== 'off' && <button type="button" data-testid="gemini-off" onClick={() => setGeminiKey('')} className="btn-line w-full">{hasSharedKey ? 'Turn off' : 'Turn off and forget the key'}</button>}
    </form>
  );
}

const ADDRESS = [['flat', 'flatNo'], ['building', 'building'], ['place', 'area'], ['landmark', 'landmark']] as const;

/** Add a customer, or change one. Every part of the address is optional. */
export function CustomerForm({ customer, done }: { customer?: Customer; done: () => void }) {
  const { t } = useT();
  const shop = useShop();
  const [eats, setEats] = useState<IntakeDraft>({ diet: customer?.diet, vegDays: customer?.vegDays, fastDays: customer?.fastDays, fastFood: customer?.fastFood });
  const [v, setV] = useState({ name: customer?.name ?? '', flat: customer?.flat ?? '', building: customer?.building ?? '', place: customer?.place ?? '', landmark: customer?.landmark ?? '', phone: customer?.phone ?? '', nick: '', prefs: (customer?.prefs ?? []).join(', ') });
  const clean = { name: v.name.trim(), flat: v.flat.trim().toUpperCase() || undefined, building: v.building.trim() || undefined, place: v.place.trim() || undefined, landmark: v.landmark.trim() || undefined, phone: v.phone.trim() || undefined, prefs: v.prefs.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 8), diet: eats.diet, vegDays: eats.diet === 'nonveg' && eats.vegDays?.length ? eats.vegDays : undefined, fastDays: eats.fastDays?.length ? eats.fastDays : undefined, fastFood: eats.fastDays?.length ? eats.fastFood ?? 'none' as const : undefined };
  // new customers: the names people really use ("Pappu, 302 wale"), so they can be found by voice
  const nicks = [...new Set(v.nick.split(',').map((x) => x.trim()).filter((x) => x && normalizeName(x) !== normalizeName(clean.name)))];
  const phoneOk = !clean.phone || clean.phone === customer?.phone || !!waNumber(clean.phone); // a number already saved never blocks another change
  // two people who look exactly the same could never be told apart when charging one of them
  const same = !!clean.name && shop.customers.some((c) => c.id !== customer?.id &&
    normalizeName(c.name) === normalizeName(clean.name) && placeText(c).toLowerCase() === placeText({ ...c, ...clean }).toLowerCase());
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!clean.name || same || !phoneOk) return;
        if (customer) {
          store.editCustomer(customer.id, clean);
          // an upvaas day without tiffin leaves the plan
          const moved = fastOff(clean).join() !== fastOff(customer).join() ? shop.subscriptions.filter((s) => s.customerId === customer.id && !s.once && planState(s, Date.now()) !== 'ended') : [];
          if (moved.length) store.apply(moved.map((s) => ({ type: 'subscription', next: { ...s, ...onDays(s, clean, customer), change: { id: newId('u'), at: Date.now(), before: s } } })));
        }
        else {
          // the address (or a nickname) said into the name box goes where it belongs, unless it was typed in its own box
          const split = !clean.flat && !clean.building && !clean.place && !clean.landmark ? splitNameBox(clean.name) : undefined;
          const parts = split ? { name: split.name!, flat: split.flat, building: split.building, place: split.place, landmark: split.landmark } : {};
          const extra = split?.nick && !nicks.some((x) => normalizeName(x) === normalizeName(split.nick!)) ? [split.nick] : [];
          store.addCustomer({ id: newId('c'), ...clean, ...parts, aliases: [...nicks, ...extra], createdAt: Date.now() });
        }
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
      <DietFields v={eats} set={setEats} />
      <Field label="Food: what to leave out or add">{(id) => (
        <input id={id} data-testid="c-prefs" value={v.prefs} maxLength={120} autoComplete="off" placeholder="no onion, less spicy" onChange={(e) => setV({ ...v, prefs: e.target.value })} className="field" />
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
  const where = placeText(c, 'Flat');
  const days = collectionList(shop, Date.now()).find((x) => x.customer.id === id)?.days;
  const late = bal > 0 && days !== undefined && days >= 30;
  const also = [c.aliases?.length ? `Also called ${c.aliases.join(', ')}` : '', c.phone ?? ''].filter(Boolean).join(' · ');
  const Round = ({ icon, label, onClick, testid }: { icon: 'bubble' | 'qr' | 'edit'; label: string; onClick: () => void; testid: string }) => (
    <button data-testid={testid} onClick={onClick} className="flex w-[72px] flex-col items-center gap-2 text-[14px]">
      <span className="grid h-14 w-14 place-items-center rounded-full bg-fill2"><Icon name={icon} size={20} /></span>{label}
    </button>
  );
  return (
    <div className="px-6 pb-6 pt-3">
      {upiOpen && <UpiSheet customerId={id} close={() => setUpiOpen(false)} />}
      {editing ? (
        <div className="rounded-3xl bg-fill p-5 [&_.field]:bg-white"><CustomerForm customer={c} done={() => setEditing(false)} /></div>
      ) : (
        <>
          <h1 className="break-words text-[34px] font-bold leading-tight tracking-[-0.02em]">{c.name}</h1>
          {also && <div className="mt-1 text-[15px] text-muted">{also}</div>}
          {where && <div data-testid="address" className="text-[15px] text-muted">{where}</div>}
          <div className="mt-5 flex gap-3">
            <Round testid="top-whatsapp" icon="bubble" label="WhatsApp" onClick={() => a.raw({ kind: 'action', action: 'share_statement', customerId: id, source: 'app', lang })} />
            <Round testid="top-upi" icon="qr" label="UPI QR" onClick={() => setUpiOpen(true)} />
            <Round testid="edit" icon="edit" label="Edit" onClick={() => setEditing(true)} />
          </div>
          <div className="mt-8 text-[15px] text-muted">{bal > 0 ? `Due${days !== undefined ? ` · ${days} day${days === 1 ? '' : 's'}` : ''}` : bal < 0 ? 'Paid in advance' : mine.length ? 'Settled' : 'Nothing due'}</div>
          <div className={`amount mt-1 ${late ? 'text-red-700' : ''}`}>{formatINR(Math.abs(bal))}</div>
          {mine.length > 0 && <div data-testid="totals" className="mt-2 text-[15px] text-muted">Meals and extras {formatINR(given)} · Paid {formatINR(paidBack)}</div>}
          <div className="mt-6 grid grid-cols-2 gap-3">
            <button data-testid="add-credit" onClick={() => setKind('add_credit')} className="btn-soft btn-big !px-2 !text-[16px]">Add a charge</button>
            <button data-testid="add-payment" onClick={() => setKind('record_payment')} className="btn-main btn-big !px-2 !text-[16px]">Payment received</button>
          </div>
        </>
      )}
      {kind && !editing && (
        <div className="mt-4 space-y-3 rounded-3xl bg-fill p-5 [&_.field]:bg-white">
          <div className="text-[14px] text-muted">{c.name.split(' ')[0]} · {kind === 'add_credit' ? 'Add a charge' : 'Payment received'}</div>
          <KindSwitch kind={kind} set={setKind} />
          <EntryForm customerId={id} kind={kind} source="app" done={() => setKind(null)} />
          <button onClick={() => setKind(null)} className="min-h-[44px] w-full text-[15px] text-muted">Cancel</button>
        </div>
      )}
      <CustomerPlans id={id} />
      <div className="mt-8"><CustomerTodos id={id} /></div>
      <div className="mt-8">
        <Title><T k="history" /></Title>
        <ul>
          {entries.length === 0 && <li className="py-6 text-center text-muted">{t('none')}</li>}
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
  return (
    <li data-testid="entry" className="flex items-start gap-4 border-b border-line py-4 last:border-0">
      <bdi dir="ltr" className="w-[60px] shrink-0 pt-0.5 text-[15px] text-muted">{new Date(e.ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</bdi>
      <div className={`min-w-0 flex-1 ${reversed ? 'text-muted line-through' : ''}`}>
        <div className="break-words text-[17px]"><span data-testid="entry-kind">{kind}</span>{e.item && !items.length ? ` · ${e.item}` : ''}{e.mode ? ` · ${e.mode.toUpperCase()}` : ''}{e.source === 'lock' && <Icon name="lock" size={14} className="ms-1 inline text-muted" />}</div>
        {items.length > 0 && (
          <ul data-testid="entry-items" className="mt-1 space-y-0.5 text-[14px] text-muted">
            {items.map((l, i) => <li key={i} className="flex justify-between gap-3"><bdi className="break-words">{l.name}</bdi><span dir="ltr" className="tabular-nums">{formatINR(l.amount)}</span></li>)}
            {rest > 0 && <li className="flex justify-between gap-3"><span>{t('notItemised')}</span><span dir="ltr" className="tabular-nums">{formatINR(rest)}</span></li>}
          </ul>
        )}
        {e.heard && <div className="mt-0.5 break-words text-[14px] text-muted">“{heard(e.heard)}”</div>}
        {!reversed && e.kind !== 'reversal' && e.kind !== 'opening' && (
          <button onClick={() => store.reverseEntry(e.id, 'app')} className="mt-1 min-h-[32px] text-[15px] text-muted underline underline-offset-[3px]"><T k="reverse" /></button>
        )}
      </div>
      <div dir="ltr" data-testid="delta" className={`shrink-0 text-[17px] font-bold tabular-nums ${reversed ? 'text-muted line-through' : ''}`}>{e.delta > 0 ? '' : '−'}{formatINR(Math.abs(e.delta))}</div>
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
      <div className="rounded-3xl bg-fill p-5">
        <div className="text-lg font-semibold">{pending.length ? tr('reviewTitle', { n: pending.length }) : tr('reviewOk')}</div>
        <div className="text-sm text-muted">{tr('reviewHelp')}</div>
        {pending.length > 0 && <button onClick={() => store.markReviewed(pending.map((p) => p.id))} className="btn-main mt-3">{tr('allOk')}</button>}
      </div>
      {pending.length > 0 && <ul className="border-t border-line [&>li]:border-b [&>li]:border-line [&>li]:!px-0">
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
  const gemini = useGemini();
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
    <div className="space-y-8">
      <Group title="App">
        <label className="flex min-h-[60px] items-center gap-3 py-2">
          <span className="shrink-0 text-[17px]"><T k="language" /></span>
          <select data-testid="language" value={lang === 'hi' && shop.settings.script === 'devanagari' ? 'hi-deva' : lang}
            onChange={(e) => put(e.target.value === 'hi-deva' ? { lang: 'hi', script: 'devanagari' } : e.target.value === 'hi' ? { lang: 'hi', script: 'roman' } : { lang: e.target.value as Lang })}
            className="min-w-0 flex-1 cursor-pointer appearance-none bg-transparent text-end text-[15px] text-muted outline-none">
            {LANGS.map((l) => (l.code === 'hi'
              ? [<option key="hi" value="hi">Hinglish (Roman letters)</option>, <option key="hi-deva" value="hi-deva">हिन्दी (Devanagari)</option>]
              : <option key={l.code} value={l.code}>{l.name}{l.code === 'en' ? '' : ` (${l.english})`}</option>))}
          </select>
          <Icon name="chevron" size={18} className="text-muted rtl:-scale-x-100" />
        </label>
        <Toggle on={shop.settings.speak} onClick={() => toggle('speak')} title="Read replies aloud" />
        <Toggle on={shop.settings.lockedBalance} onClick={() => toggle('lockedBalance')} title="Hide balances until tapped" />
        {!native && 'Notification' in window && <Toggle on={!!shop.settings.alerts} title="Alerts" onClick={async () => {
          if (shop.settings.alerts) { put({ alerts: false }); return; }
          const ok = (await Notification.requestPermission()) === 'granted';
          put({ alerts: ok });
          if (!ok) setNote(t('alertsNo'));
        }} />}
        <Toggle on={shop.settings.autoSendFlow} onClick={() => toggle('autoSendFlow')} title="Send dictated text by itself" sub="For Wispr Flow and keyboard dictation" />
        {browserSpeech() === 'online' && <Toggle on={shop.settings.onlineSpeech !== false} onClick={() => put({ onlineSpeech: shop.settings.onlineSpeech === false })} title="Better speech when online" sub={`Uses Google's speech service while you have internet. Offline, speech stays on this ${native ? 'phone' : 'device'}.`} />}
        {browserSpeech() === 'local' && <Toggle on={shop.settings.onlineSpeech !== false} onClick={() => put({ onlineSpeech: shop.settings.onlineSpeech === false })} title="Use Firefox's speech recognition" sub="For languages Firefox has a model for. It runs on this computer, like the built-in voice; nothing is uploaded." />}
        {native && <Toggle on={!!shop.settings.lockMic} title={t('lockMic')} onClick={async () => put({ lockMic: (await native!.setLockMic({ on: !shop.settings.lockMic })).on })} />}
        {native && <Toggle on={!!shop.settings.bubble} title={t('bubble')} onClick={async () => put({ bubble: (await native!.setBubble({ on: !shop.settings.bubble })).on })} />}
      </Group>
      <Group title="Voice, payments and PIN">
        {([...(geminiOffered ? [['Online understanding (Gemini)', gemini === 'on' ? 'On: voice and sentences go to Google' : gemini === 'refused' ? 'Google refused the key' : hasSharedKey ? 'Off' : 'Off: add a key to turn it on', <GeminiSettings key="g" />] as const] : []), ['Voice typing', geminiOffered ? 'Standard, Smart or offline' : 'Download once, then it works offline', <VoiceSettings key="v" />], ['UPI and shop name', shop.settings.upiId || 'Add your UPI ID for payment links', <ShopSettings key="s" />], ['PIN lock', 'For backups, exports and erasing data', <LockCard key="l" />]] as const).map(([title, sub, body]) => (
          <details key={title}>
            <summary className="flex min-h-[60px] cursor-pointer list-none items-center gap-3 py-2.5">
              <span className="min-w-0 flex-1"><span className="block text-[17px]">{title}</span><span className="block truncate text-[14px] text-muted">{sub}</span></span>
              <Icon name="chevron" size={18} className="text-muted rtl:-scale-x-100" />
            </summary>
            <div className="-mx-4 pb-2 [&_.card]:bg-transparent [&_.field]:bg-white">{body}</div>
          </details>
        ))}
      </Group>
      <Group title="Your data">
        <details>
          <summary className="flex min-h-[60px] cursor-pointer list-none items-center gap-3 py-2.5">
            <span className="min-w-0 flex-1"><span className="block text-[17px]">Backup and restore</span><span className="block text-[14px] text-muted">Saved as a file, with a password if you like</span></span>
            <Icon name="chevron" size={18} className="text-muted rtl:-scale-x-100" />
          </summary>
          <div className="space-y-3 pb-4 [&_.field]:bg-white">
            <Field label={<T k={sealed ? 'restorePass' : 'backupPass'} />}>{(id) => (
              <input id={id} data-testid="backup-pass" type="password" autoComplete="new-password" value={pass} maxLength={100} onChange={(e) => setPass(e.target.value)} className="field" />
            )}</Field>
            {sealed && <button data-testid="unseal" onClick={unseal} disabled={!pass} className="btn-main w-full"><T k="restore" /></button>}
            <div className="grid grid-cols-2 gap-2">
              <button onClick={backup} className="btn-main"><T k="backup" /></button>
              <button onClick={() => file.current?.click()} className="btn bg-white"><T k="restore" /></button>
              <input ref={file} type="file" accept=".json,application/json" className="hidden" onChange={(e) => restore(e.target.files?.[0])} />
            </div>
          </div>
        </details>
        <details>
          <summary className="flex min-h-[60px] cursor-pointer list-none items-center gap-3 py-2.5">
            <span className="min-w-0 flex-1"><span className="block text-[17px]">Words Zubaani has learned</span><span className="block text-[14px] text-muted">{shop.learned[0] ? `e.g. ${shop.learned[0].word} = ${shop.learned[0].label}` : 'None yet'}</span></span>
            <span className="text-[15px] text-muted">{shop.learned.length}</span><Icon name="chevron" size={18} className="text-muted rtl:-scale-x-100" />
          </summary>
          {shop.learned.length > 0 && <ul className="pb-3">{shop.learned.map((l) => <li key={l.word} className="flex items-center justify-between gap-2 py-1"><span className="min-w-0 text-[15px]">“{l.word}” = {l.label}{l.price !== undefined ? ` · ${formatINR(l.price)}` : ''}</span><button data-testid="forget-word" aria-label={`${t('remove')}: ${l.word}`} onClick={() => store.forgetWord(l.word)} className="grid h-11 w-11 shrink-0 place-items-center text-muted"><Icon name="trash" size={16} /></button></li>)}</ul>}
        </details>
        <details>
          <summary className="flex min-h-[60px] cursor-pointer list-none items-center gap-3 py-2.5"><span className="flex-1 text-[17px]">Wispr Flow dictionary</span><Icon name="chevron" size={18} className="text-muted rtl:-scale-x-100" /></summary>
          <div className="pb-4">
            <div className="mb-3 flex flex-wrap gap-1">{words.slice(0, 60).map((w) => <span key={w} className="rounded-full bg-white px-2.5 py-1 text-sm">{w}</span>)}{words.length > 60 && <span className="text-sm">+{words.length - 60}</span>}</div>
            <button onClick={() => navigator.clipboard?.writeText(words.join('\n')).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }, (e) => setNote(String(e)))} className="btn bg-white w-full">{copied ? '✓ Copied' : 'Copy for Flow dictionary'}</button>
          </div>
        </details>
        {!DELIVERED && <button onClick={() => store.reset()} className="flex min-h-[60px] w-full items-center justify-between py-2.5 text-start text-[17px]">Open a sample business<Icon name="chevron" size={18} className="text-muted rtl:-scale-x-100" /></button>}
      </Group>
      {note && <div role="status" className="rounded-2xl bg-fill p-4 text-[15px]">{note}</div>}
      <ExportCard onPrint={setPrintJob} />
      {printJob && <Printable job={printJob} done={() => setPrintJob(null)} />}
      <div className="space-y-3"><DataCard /><ActivityCard /><PilotCard /></div>
      <button data-testid="start-empty" onClick={async () => { if (confirm(t('eraseSure')) && (await askPin('erase'))) store.startEmpty(); }} className="block w-full rounded-[22px] bg-fill px-4 py-4 text-start">
        <span className="block text-[17px] font-bold">Clear all data</span><span className="block text-[14px] text-muted">Cannot be undone</span>
      </button>
      <p className="text-center text-[13px] text-muted">{gemini === 'on' ? 'Zubaani · your book stays on this phone; what you say goes to Google Gemini' : 'Zubaani · everything stays on this phone'}</p>
    </div>
  );
}

function Toggle({ on, onClick, title, sub }: { on: boolean; onClick: () => void; title: React.ReactNode; sub?: string }) {
  return (
    <button role="switch" aria-checked={on} onClick={onClick} className="flex min-h-[60px] w-full items-center justify-between gap-3 py-2.5 text-start">
      <span><span className="block text-[17px]">{title}</span>{sub && <span className="block text-[14px] text-muted">{sub}</span>}</span>
      <Switch on={on} />
    </button>
  );
}
