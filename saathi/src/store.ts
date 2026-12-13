// Tiny persistent store (localStorage) + effect application.
import { useSyncExternalStore } from 'react';
import { AuditAction, ShopData, Source } from './core/types';
import { seedData } from './core/seed';
import { demoShop, OTHER_SAMPLES } from './core/demo';
import { withContacts } from './core/demoTiffin';
import { Profile } from './core/types';
import { TradeId } from './core/trades';
import { Effect, UndoTarget } from './core/engine';
import { isReversed, newId, reversalFor } from './core/ledger';
import { nextDue } from './core/todo';
import { Task } from './core/types';
import { normalizeName } from './core/match';
import { isLang } from './core/lang/langs';
import { applyMeal, mealOfEntry, mealStatus, undoMeal } from './core/tiffin';

// Two books: the owner's own business, and a sample business to look around in.
// They never touch each other; the toggle only chooses which one is open.
export type Mode = 'own' | 'sample';
const MODE_KEY = 'saathi:mode';
const keyOf = (m: Mode) => (m === 'sample' ? 'saathi:sample' : 'saathi:v1');
/** The delivered app (the APK): only the owner's own business, never the sample. */
export const DELIVERED = import.meta.env?.VITE_DELIVERED === '1';
let mode: Mode = DELIVERED ? 'own' : (() => { try { return localStorage.getItem(MODE_KEY) === 'sample' ? 'sample' : 'own'; } catch { return 'own'; } })();
let KEY = keyOf(mode);

export const emptyShop = (settings: ShopData['settings']): ShopData =>
  ({ customers: [], suppliers: [], products: [], learned: [], ledger: [], tasks: [], orders: [], subscriptions: [], reviewed: [], settings });

const LISTS = ['customers', 'suppliers', 'products', 'learned', 'ledger', 'tasks', 'orders', 'subscriptions', 'reviewed', 'audit', 'purchases', 'jobs', 'bookings', 'income'] as const;

/** Check that data from storage or a backup file really is a shop; null if not. */
export function parseShop(raw: string): ShopData | null {
  try {
    const d = JSON.parse(raw) as Partial<ShopData> | null;
    if (!d || !Array.isArray(d.customers) || !Array.isArray(d.ledger)) return null;
    if (LISTS.some((k) => d[k] !== undefined && !Array.isArray(d[k]))) return null;
    if (!d.customers.every((c) => typeof c?.id === 'string' && typeof c.name === 'string' && Array.isArray(c.aliases))) return null;
    if (!d.customers.every((c) => [c.flat, c.building, c.place, c.landmark, c.callName, c.phone].every((x) => x == null || typeof x === 'string'))) return null;
    // a damaged to-do must not make the whole book unreadable: keep what is sound
    if (d.tasks) d.tasks = d.tasks.filter((t) => typeof t?.id === 'string' && typeof t.text === 'string').map((t) => ({
      ...t,
      tags: Array.isArray(t.tags) ? t.tags.filter((x) => typeof x === 'string') : undefined,
      steps: Array.isArray(t.steps) ? t.steps.filter((x) => typeof x?.id === 'string' && typeof x.text === 'string') : undefined,
      days: Array.isArray(t.days) ? t.days.filter((x) => Number.isInteger(x) && x >= 0 && x <= 6) : undefined,
      notes: typeof t.notes === 'string' ? t.notes : undefined,
      every: Number.isInteger(t.every) && t.every! > 1 ? t.every : undefined,
      collect: Number.isFinite(t.collect) && t.collect! > 0 ? t.collect : undefined,
    }));
    if (d.subscriptions) d.subscriptions = d.subscriptions.filter((x) => typeof x?.id === 'string' && typeof x.item === 'string' && typeof x.customerId === 'string').map((x) => ({
      ...x,
      schedule: typeof x.schedule === 'string' ? x.schedule : '',
      pauses: Array.isArray(x.pauses) ? x.pauses.filter((p) => Number.isFinite(p?.from) && Number.isFinite(p.to)) : [],
      done: Array.isArray(x.done) ? x.done.filter((k) => typeof k === 'string') : undefined,
      days: Array.isArray(x.days) ? x.days.filter((k) => Number.isInteger(k) && k >= 0 && k <= 6) : undefined,
      repeat: ['daily', 'weekly', 'monthly'].includes(x.repeat as string) ? x.repeat : undefined,
      every: Number.isInteger(x.every) && x.every! > 1 ? x.every : undefined,
      qty: Number.isFinite(x.qty) && x.qty! > 0 ? x.qty : undefined,
      unit: typeof x.unit === 'string' ? x.unit : undefined,
      start: Number.isFinite(x.start) ? x.start : undefined,
    }));
    if (d.audit) d.audit = d.audit.filter((a) => typeof a?.id === 'string' && Number.isFinite(a.at) && typeof a.action === 'string').slice(-500);
    const ids = new Set(d.customers.map((c) => c.id));
    if (!d.ledger.every((e) => typeof e?.id === 'string' && Number.isFinite(e.delta) && Number.isFinite(e.ts) && ids.has(e.customerId))) return null;
    const settings = { ...seedData().settings, ...d.settings };
    if (!isLang(settings.lang)) settings.lang = 'hi';
    return { ...emptyShop(settings), ...d, settings };
  } catch { return null; }
}

/** To-dos older samples came with that had nothing to do with customers. A sample's ids are short ("t12"), so the owner's own to-dos are never touched. */
const OLD_SAMPLE = new Set(['Pay electricity bill', 'Call supplier about rates', 'Order wax and facial kits', 'Print test papers']);
const noOldSample = (d: ShopData): ShopData => (d.tasks.some(isOldSample) ? { ...d, tasks: d.tasks.filter((t) => !isOldSample(t)) } : d);
const isOldSample = (t: Task) => /^t\d{1,3}$/.test(t.id) && OLD_SAMPLE.has(t.text);

/** This app is for tiffin businesses. A book from another trade keeps every record; only the tiffin parts are shown. */
const tiffinOnly = (b: ShopData): ShopData => { const d = noOldSample(b); return !d.profile || (d.profile.trade === 'tiffin' && !d.profile.features && !d.profile.stages) ? d : { ...d, profile: { ...d.profile, trade: 'tiffin', features: undefined, stages: undefined } }; };

/** A saved sample of another trade, even one an earlier version already relabelled "tiffin" (Sai Laundry & Dry Clean). The owner's own book is never checked. */
const otherSample = (d: ShopData) => d.profile?.trade !== 'tiffin' || OTHER_SAMPLES.includes(d.profile.name ?? '') || d.customers.some((c) => /^[cd]\d{1,2}$/.test(c.id));
const opened = (d: ShopData): ShopData => (mode !== 'sample' ? tiffinOnly(d) : otherSample(d) ? demoShop('tiffin', d.settings) : withContacts(tiffinOnly(d)));

let saveFailed = false;
let lastRaw: string | null = null;
function load(): ShopData {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = parseShop(raw);
      if (d) { lastRaw = raw; return opened(d); }
      // never overwrite a book we could not read: keep it aside
      localStorage.setItem(`${KEY}:unreadable:${Date.now()}`, raw);
    }
  } catch { saveFailed = true; }
  // first visit: an empty book and no trade yet, so the setup screen comes first
  return emptyShop(seedData().settings);
}

let state: ShopData = load();

/** Change which book is open; the language and voice settings come along. */
function switchTo(m: Mode) {
  const keep = state.settings;
  mode = m; KEY = keyOf(m); lastRaw = null;
  try { localStorage.setItem(MODE_KEY, m); } catch { /* one session only */ }
  const next = load();
  state = { ...next, settings: { ...next.settings, lang: keep.lang, script: keep.script, speak: keep.speak, voiceEngine: keep.voiceEngine, onlineSpeech: keep.onlineSpeech } };
}
const listeners = new Set<() => void>();

/** Another tab, the lock screen or the bubble may have saved something: pick it up first. */
function sync() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === lastRaw || !raw || saveFailed) return;
    const d = parseShop(raw);
    if (d) { state = opened(d); lastRaw = raw; listeners.forEach((l) => l()); }
  } catch { /* storage not available */ }
}

function set(next: ShopData) {
  state = next;
  try { const raw = JSON.stringify(state); localStorage.setItem(KEY, raw); lastRaw = raw; saveFailed = false; } catch { saveFailed = true; }
  listeners.forEach((l) => l());
}

// Another tab saved something: use it, so that this tab does not overwrite it later.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', sync);
  window.addEventListener('focus', sync);
  document.addEventListener('visibilitychange', sync);
}

/** Writes one line to the activity log (exports, shares, backups, settings). */
function logged(s: ShopData, action: AuditAction, detail?: string, source: Source = 'app'): ShopData {
  return { ...s, audit: [...(s.audit ?? []), { id: newId('a'), at: Date.now(), action, detail: detail?.slice(0, 200), source }].slice(-500) };
}

export const store = {
  log(action: AuditAction, detail?: string, source: Source = 'app') { sync(); set(logged(state, action, detail, source)); },
  get: () => state,
  sync,
  subscribe: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; },
  update: (fn: (s: ShopData) => ShopData) => { sync(); set(fn(state)); },
  /** Open the sample book of the current trade (never touches the owner's own book). */
  reset: () => {
    if (DELIVERED) return;
    const t: TradeId = 'tiffin'; switchTo('sample'); set(logged(demoShop(t, state.settings), 'demo_reset', t)); },
  mode: () => mode,
  /** Switch between the owner's business and the sample. The first time, the sample is made. */
  setMode(m: Mode) {
    if (DELIVERED && m === 'sample') return;
    if (m === mode) return;
    switchTo(m);
    if (m === 'sample' && !state.profile?.setUp) set(logged(demoShop('tiffin', state.settings), 'demo_reset', 'tiffin'));
    else listeners.forEach((l) => l());
  },
  startEmpty: () => set(logged({ ...emptyShop(state.settings), profile: state.profile }, 'start_empty')),
  /** The sample book of a trade (replaces what is on this phone: the caller asks first). */
  loadDemo: (trade: TradeId) => {
    if (DELIVERED) return;
    switchTo('sample'); set(logged(demoShop(trade, state.settings), 'demo_reset', trade)); },
  /** Name and trade. Switching trade keeps every customer, entry, order and booking. */
  setProfile(p: Partial<Profile>) { sync(); set(logged({ ...state, profile: { setUp: false, ...state.profile, ...p, trade: 'tiffin' } }, 'settings', `business: ${p.trade ?? ''} ${p.name ?? ''}`.trim())); },
  saveFailed: () => saveFailed,
  exportJson: () => JSON.stringify(state, null, 1),
  importJson(raw: string): boolean {
    const d = parseShop(raw);
    if (d) set(logged(tiffinOnly(d), 'restore'));
    return !!d;
  },
  /** Change a customer's name or address. Their entries stay with them (they are kept by id). */
  editCustomer(id: string, to: Pick<ShopData['customers'][number], 'name' | 'flat' | 'building' | 'place' | 'landmark' | 'prefs'> & Partial<Pick<ShopData['customers'][number], 'diet' | 'vegDays' | 'fastDays' | 'fastFood'>>) {
    sync();
    set({ ...state, customers: state.customers.map((c) => (c.id === id ? renamed(c, to) : c)) });
  },
  /** Nicknames from the customer's page. One nickname never names two people. Returns false if it would. */
  setNickname(id: string, alias: string, on: boolean): boolean {
    sync();
    const c = state.customers.find((x) => x.id === id), key = normalizeName(alias);
    if (!c || !key) return false;
    if (on && state.customers.some((o) => o.id !== id && [o.name, ...o.aliases].some((n) => normalizeName(n) === key))) return false;
    const aliases = on ? [...c.aliases.filter((a) => normalizeName(a) !== key), alias.trim()] : c.aliases.filter((a) => a !== alias);
    set(logged({ ...state, customers: state.customers.map((x) => (x.id === id ? { ...x, aliases } : x)) }, 'alias', `${on ? 'added' : 'removed'} “${alias.trim()}” for ${c.name}`));
    return true;
  },
  forgetWord(word: string) { sync(); set(logged({ ...state, learned: state.learned.filter((l) => l.word !== word) }, 'learned_removed', `“${word}”`)); },
  addCustomer(c: ShopData['customers'][number]) { sync(); set({ ...state, customers: [...state.customers, c] }); },

  apply(effects: Effect[]) {
    sync();
    let s = state;
    for (const e of effects) s = applyOne(s, e);
    set(s);
  },

  /** 10-second Undo button: reverse exactly what was just saved. */
  undoIds(ids: string[], source: Source) {
    sync();
    let s = state;
    for (const id of ids) s = reverse(s, { kind: kindOf(s, id), id, desc: '' }, source);
    set(s);
  },

  reverseEntry(id: string, source: Source) { sync(); set(reverse(state, { kind: 'ledger', id, desc: '' }, source)); },
  markReviewed(ids: string[]) { sync(); set({ ...state, reviewed: [...new Set([...state.reviewed, ...ids])] }); },
  setTask(id: string, status: Task['status']) { sync(); set(setStatus(state, id, status)); },
  editTask(id: string, to: Partial<Omit<Task, 'id' | 'status' | 'kind' | 'source' | 'createdAt'>>) {
    sync();
    set({ ...state, tasks: state.tasks.map((t) => (t.id === id ? changed(t, to) : t)) });
  },
  /** Put off this one time. A repeating to-do keeps its usual time for the next one. */
  snooze(id: string, at: number) {
    sync();
    set({ ...state, tasks: state.tasks.map((t) => (t.id === id ? { ...t, ...keepAnchor(t), dueAt: at, hasTime: true } : t)) });
  },
  toggleStep(id: string, stepId: string) {
    sync();
    set({ ...state, tasks: state.tasks.map((t) => (t.id === id ? { ...t, steps: t.steps?.map((x) => (x.id === stepId ? { ...x, done: !x.done } : x)) } : t)) });
  },
  /** Take finished to-dos and order items off the list. */
  clearDone() {
    sync();
    set(hideDone(state));
  },
  setOrder(id: string, status: Task['status']) { sync(); set({ ...state, orders: state.orders.map((t) => (t.id === id ? { ...t, status } : t)) }); },
};

function hideDone(s: ShopData): ShopData {
  const hide = <T extends { status: Task['status'] }>(x: T): T => (x.status === 'done' ? { ...x, status: 'cancelled' } : x);
  return { ...s, tasks: s.tasks.map(hide), orders: s.orders.map(hide) };
}

export const keepAnchor = (t: Task): Partial<Task> => (t.repeat ? { anchor: t.anchor ?? t.dueAt } : {});

function changed(t: Task, to: Partial<Task>): Task {
  const next = { ...t, ...to };
  if (to.text !== undefined && t.kind === 'delivery') next.item = to.text;
  // the amount to collect goes only while it is still in the text, and for the same customer
  if (next.collect !== undefined && (next.customerId !== t.customerId || !next.text.replace(/,/g, '').includes(String(next.collect)))) next.collect = undefined;
  return next;
}

/** Finishing a repeating to-do keeps a ticked copy, and moves the to-do itself to its next date. */
function setStatus(s: ShopData, id: string, status: Task['status']): ShopData {
  const t = s.tasks.find((x) => x.id === id);
  if (!t) return s;
  const now = Date.now();
  if (status === 'done' && t.repeat && t.status === 'open') {
    const copy: Task = { ...t, id: newId('t'), repeat: undefined, every: undefined, days: undefined, status: 'done', doneAt: now };
    return { ...s, tasks: [...s.tasks.map((x) => (x.id === id ? { ...x, dueAt: nextDue(x.anchor ?? x.dueAt ?? now, t, now), anchor: undefined, steps: x.steps?.map((p) => ({ ...p, done: false })) } : x)), copy] };
  }
  return { ...s, tasks: s.tasks.map((x) => (x.id === id ? { ...x, status, doneAt: status === 'done' ? now : undefined } : x)) };
}

/** Nicknames made from the old name or flat must not keep pointing at this customer. */
function renamed(c: ShopData['customers'][number], to: Partial<ShopData['customers'][number]>) {
  const newName = to.name !== undefined && to.name !== c.name;
  const old = normalizeName(c.name);
  const stale = (a: string) =>
    (newName && (normalizeName(a) === old || old.split(' ').includes(normalizeName(a)))) ||
    (!!c.flat && to.flat !== c.flat && (a === c.flat || a === `${c.flat} wale`));
  return { ...c, ...to, aliases: c.aliases.filter((a) => !stale(a)), callName: newName ? undefined : c.callName };
}

function kindOf(s: ShopData, id: string): UndoTarget['kind'] {
  if (s.ledger.some((e) => e.id === id)) return 'ledger';
  if (s.tasks.some((e) => e.id === id)) return 'task';
  if (s.orders.some((e) => e.id === id)) return 'order';
  if (s.subscriptions.some((x) => x.change?.id === id)) return 'subscription';
  if (s.purchases?.some((x) => x.id === id)) return 'purchase';
  if (s.jobs?.some((x) => x.id === id)) return 'job';
  if (s.jobs?.some((x) => x.log.some((l) => l.change === id))) return 'job_stage';
  if (s.bookings?.some((x) => x.id === id)) return 'booking';
  if (s.bookings?.some((x) => x.change?.id === id)) return 'booking_status';
  if (s.income?.some((x) => x.id === id)) return 'income';
  if (s.subscriptions.some((x) => x.log?.some((l) => l.id === id))) return 'meal';
  return 'pause';
}

export function applyOne(s: ShopData, e: Effect): ShopData {
  switch (e.type) {
    case 'ledger':
      // the same card saved twice (a double tap, a repeated yes) must not charge twice
      if (e.entry.key && s.ledger.some((x) => x.key === e.entry.key && x.customerId === e.entry.customerId)) return s;
      return { ...s, ledger: [...s.ledger, e.entry] };
    case 'task': return { ...s, tasks: [...s.tasks, e.task] };
    case 'order': return { ...s, orders: [...s.orders, e.order] };
    case 'customer': return { ...s, customers: [...s.customers, e.customer] };
    case 'learn':
      return { ...s, learned: [...s.learned.filter((l) => l.word !== e.word), { word: e.word, label: e.label, price: e.price, productId: e.productId, learnedAt: Date.now() }] };
    case 'pause':
      return { ...s, subscriptions: s.subscriptions.map((x) => (x.id === e.subscriptionId ? { ...x, pauses: [...x.pauses, e.pause] } : x)) };
    case 'subscription':
      return { ...s, subscriptions: s.subscriptions.some((x) => x.id === e.next.id) ? s.subscriptions.map((x) => (x.id === e.next.id ? e.next : x)) : [...s.subscriptions, e.next] };
    case 'meal': return applyMeal(s, e);
    case 'purchase': return { ...s, purchases: [...(s.purchases ?? []), e.purchase] };
    case 'customer_info': {
      const c = s.customers.find((x) => x.id === e.customerId);
      if (!c) return s;
      return { ...s, customers: s.customers.map((x) => (x.id === e.customerId ? { ...x, ...e.change } : x)) };
    }
    case 'alias': {
      const c = s.customers.find((x) => x.id === e.customerId);
      if (!c || c.aliases.includes(e.alias)) return s;
      return logged({ ...s, customers: s.customers.map((x) => (x.id === e.customerId ? { ...x, aliases: [...x.aliases, e.alias] } : x)) }, 'alias', `“${e.alias}” = ${c.name}`);
    }
    case 'clear_done': return hideDone(s);
    case 'todo': {
      const { status, ...due } = e.change;
      if (e.list === 'order') return { ...s, orders: s.orders.map((o) => (o.id === e.id ? { ...o, status: status ?? o.status } : o)) };
      const moved = { ...s, tasks: s.tasks.map((t) => (t.id === e.id ? changed(t, due.dueAt !== undefined ? { ...due, ...keepAnchor(t) } : due) : t)) };
      return status ? setStatus(moved, e.id, status) : moved;
    }
    case 'reverse': return reverse(s, e.target, e.source);
    case 'job':
      if (e.job.key && (s.jobs ?? []).some((x) => x.key === e.job.key)) return s;
      return { ...s, jobs: [...(s.jobs ?? []), e.job] };
    case 'job_stage': {
      const j = (s.jobs ?? []).find((x) => x.id === e.id);
      if (!j || j.status !== 'open' || j.log.some((l) => l.change === e.change)) return s;
      const last = e.stage >= j.stages.length - 1;
      const next = { ...j, stage: e.stage, log: [...j.log, { stage: e.stage, at: e.at, change: e.change, from: j.stage }], status: last ? 'done' as const : 'open' as const, doneAt: last ? e.at : undefined, settled: last ? e.settled : j.settled };
      return { ...s, jobs: (s.jobs ?? []).map((x) => (x.id === e.id ? next : x)) };
    }
    case 'job_cancel':
      return { ...s, jobs: (s.jobs ?? []).map((j) => (j.id === e.id ? { ...j, status: 'cancelled' as const, doneAt: e.at } : j)) };
    case 'booking_move':
      return { ...s, bookings: (s.bookings ?? []).map((b) => (b.id === e.id ? { ...b, at: e.at } : b)) };
    case 'booking':
      if (e.booking.key && (s.bookings ?? []).some((x) => x.key === e.booking.key)) return s;
      return { ...s, bookings: [...(s.bookings ?? []), e.booking] };
    case 'booking_status': {
      const b = (s.bookings ?? []).find((x) => x.id === e.id);
      if (!b || b.change?.id === e.change) return s;
      return { ...s, bookings: (s.bookings ?? []).map((x) => (x.id === e.id ? { ...x, status: e.status, paid: e.paid ?? x.paid, change: { id: e.change, before: x.status } } : x)) };
    }
    case 'income':
      if (e.income.key && (s.income ?? []).some((x) => x.key === e.income.key && !x.cancelled)) return s;
      return { ...s, income: [...(s.income ?? []), e.income] };
  }
}

/** Append-only: ledger entries get a reversal entry; tasks/orders are marked cancelled, never removed. */
function reverse(s: ShopData, t: UndoTarget, source: Source): ShopData {
  if (t.kind === 'ledger') {
    const entry = s.ledger.find((x) => x.id === t.id);
    if (!entry || isReversed(s.ledger, entry.id) || entry.kind === 'reversal') return s;
    // the charge of a delivered meal: the meal was not delivered after all
    const meal = mealOfEntry(entry), plan = meal && s.subscriptions.find((x) => x.id === meal.subId);
    if (meal && plan && mealStatus(plan, meal.day) === 'done') return applyMeal(s, { ...meal, to: 'pending', id: newId('m'), at: Date.now(), source });
    // the money was not collected after all: put its to-do back
    const tasks = entry.todoId ? s.tasks.map((x): Task => (x.id === entry.todoId && x.status === 'done' ? { ...x, status: 'open', doneAt: undefined } : x)) : s.tasks;
    return { ...s, tasks, ledger: [...s.ledger, reversalFor(entry, source)] };
  }
  if (t.kind === 'meal') return undoMeal(s, t.id, source);
  if (t.kind === 'task') return { ...s, tasks: s.tasks.map((x) => (x.id === t.id ? { ...x, status: 'cancelled' } : x)) };
  if (t.kind === 'purchase') return { ...s, purchases: (s.purchases ?? []).map((x) => (x.id === t.id ? { ...x, cancelled: true } : x)) };
  if (t.kind === 'order') return { ...s, orders: s.orders.map((x) => (x.id === t.id ? { ...x, status: 'cancelled' } : x)) };
  if (t.kind === 'job') return { ...s, jobs: (s.jobs ?? []).map((x) => (x.id === t.id ? { ...x, status: 'cancelled' } : x)) };
  if (t.kind === 'booking') return { ...s, bookings: (s.bookings ?? []).map((x) => (x.id === t.id ? { ...x, status: 'cancelled' } : x)) };
  if (t.kind === 'income') return { ...s, income: (s.income ?? []).map((x) => (x.id === t.id ? { ...x, cancelled: true } : x)) };
  if (t.kind === 'job_stage') {
    // put the order back to the stage it was at, and open it again
    return { ...s, jobs: (s.jobs ?? []).map((x) => {
      const l = x.log.find((y) => y.change === t.id);
      if (!l) return x;
      return { ...x, stage: l.from ?? 0, status: 'open', doneAt: undefined, settled: undefined, log: x.log.filter((y) => y !== l) };
    }) };
  }
  if (t.kind === 'booking_status') {
    return { ...s, bookings: (s.bookings ?? []).map((x) => (x.change?.id === t.id ? { ...x, status: x.change.before, paid: undefined, change: undefined } : x)) };
  }
  if (t.kind === 'subscription') {
    return { ...s, subscriptions: s.subscriptions.flatMap((x) => (x.change?.id !== t.id ? [x] : x.change.before ? [x.change.before] : [])) };
  }
  return { ...s, subscriptions: s.subscriptions.map((x) => ({ ...x, pauses: x.pauses.filter((p) => p.id !== t.id) })) };
}

export function useShop(): ShopData {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
