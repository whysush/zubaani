// The tiffin business, worked out from one set of plans: what to cook, whom to send it to, and what each person owes.
// Nothing here is kept twice. A pause changes the kitchen count because the count is read from the plans, and the dues
// change because a delivered meal writes its own line in the customer's khata (and takes it back if it is unmarked).
// The billing rule, in one line: a meal is charged when it is delivered; paused, skipped and missed meals are not.
import { dayKey, dueOn, endedBy, isActive, pausedOn, ruleFallsOn, ruleOf } from './deliveries';
import { collectionList } from './collect';
import { balances, newId, reversalFor, reversedIds } from './ledger';
import { Customer, LedgerEntry, ShopData, Source, Subscription } from './types';

export type Meal = 'breakfast' | 'lunch' | 'dinner';
export type MealStatus = 'pending' | 'prep' | 'ready' | 'out' | 'done' | 'skipped';
/** The way of a meal, in order. Missed is off the road. */
export const ROAD: MealStatus[] = ['pending', 'prep', 'ready', 'out', 'done'];
export const STAGE: Record<MealStatus, string> = { pending: 'To cook', prep: 'Cooking', ready: 'Ready', out: 'On the way', done: 'Delivered', skipped: 'Missed' };
export const MEALS: Meal[] = ['breakfast', 'lunch', 'dinner'];
export const MEAL_NAME: Record<Meal, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner' };
export const DAY = 86400000;
export const dayStart = (at: number) => new Date(at).setHours(0, 0, 0, 0);
/** n days on, at midnight, whatever the clocks do. */
export const addDays = (at: number, n: number) => { const d = new Date(at); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d.getTime(); };

export const mealOf = (s: Pick<Subscription, 'meal' | 'item'>): Meal =>
  s.meal ?? (/dinner|raat|shaam|supper/i.test(s.item) ? 'dinner' : /break|nasht|subah/i.test(s.item) ? 'breakfast' : 'lunch');
export const itemFor = (m: Meal) => `${MEAL_NAME[m]} tiffin`;
export const qtyOf = (s: Pick<Subscription, 'qty'>) => Math.max(1, s.qty ?? 1);

type Book = Pick<ShopData, 'customers' | 'subscriptions' | 'ledger'>;

/** Where one meal of one day stands. */
export function mealStatus(s: Subscription, at: number): MealStatus {
  const k = dayKey(at);
  return s.done?.includes(k) ? 'done' : s.skipped?.includes(k) ? 'skipped' : s.out?.includes(k) ? 'out' : s.ready?.includes(k) ? 'ready' : s.prep?.includes(k) ? 'prep' : 'pending';
}
/** Is a meal due that day? One already delivered stays on the list even if the plan changed afterwards. */
export const onList = (s: Subscription, at: number) => dueOn(s, at) || mealStatus(s, at) !== 'pending';

export interface MealRow { sub: Subscription; customer: Customer; meal: Meal; qty: number; status: MealStatus }
export interface MealGroup { meal: Meal; rows: MealRow[]; count: number; done: number; out: number; missed: number; left: number }
export interface Board { at: number; meals: MealGroup[]; total: number; done: number; left: number; off: { sub: Subscription; customer: Customer; meal: Meal; until?: number }[]; worth: number }

const byName = new Intl.Collator();
/** The kitchen and delivery list of one day. */
export function boardOf(book: Pick<Book, 'customers' | 'subscriptions'>, at: number): Board {
  const people = new Map(book.customers.map((c) => [c.id, c]));
  const rows: MealRow[] = [], off: Board['off'] = [];
  for (const sub of book.subscriptions) {
    const customer = people.get(sub.customerId);
    if (!customer || (!isActive(sub) && mealStatus(sub, at) === 'pending')) continue;
    if (onList(sub, at)) rows.push({ sub, customer, meal: mealOf(sub), qty: qtyOf(sub), status: mealStatus(sub, at) });
    else if (!sub.once && !endedBy(sub, at) && pausedOn(sub, at) && ruleFallsOn(ruleOf(sub), sub.start ?? 0, at)) off.push({ sub, customer, meal: mealOf(sub), until: pausedOn(sub, at)!.to });
  }
  const sum = (x: MealRow[]) => x.reduce((n, r) => n + r.qty, 0);
  const meals = MEALS.map((meal): MealGroup => {
    const mine = rows.filter((r) => r.meal === meal).sort((a, b) => byName.compare(a.customer.name, b.customer.name));
    return { meal, rows: mine, count: sum(mine), done: sum(mine.filter((r) => r.status === 'done')), out: sum(mine.filter((r) => r.status === 'out')), missed: sum(mine.filter((r) => r.status === 'skipped')), left: sum(mine.filter((r) => r.status !== 'done' && r.status !== 'skipped')) };
  }).filter((g) => g.rows.length);
  return { at, meals, total: sum(rows), done: sum(rows.filter((r) => r.status === 'done')), left: meals.reduce((n, g) => n + g.left, 0), off, worth: rows.filter((r) => r.status === 'done').reduce((n, r) => n + r.qty * (r.sub.rate ?? 0), 0) };
}
export const countOf = (b: Board, meal: Meal) => b.meals.find((g) => g.meal === meal)?.count ?? 0;

/** When a meal that has not arrived counts as late. */
const LATE: Record<Meal, number> = { breakfast: 11, lunch: 15, dinner: 22 };
/** The backlog: meals of the past week, or past their hour today, that nobody marked delivered or missed. */
export function backlogOf(book: Pick<Book, 'customers' | 'subscriptions'>, now: number): (MealRow & { day: number })[] {
  const out: (MealRow & { day: number })[] = [];
  for (let i = 7; i >= 0; i--) {
    const day = addDays(now, -i);
    for (const r of boardOf(book, day).meals.flatMap((g) => g.rows)) if (r.status !== 'done' && r.status !== 'skipped' && day >= dayStart(r.sub.createdAt ?? 0) && (i || new Date(now).getHours() >= LATE[r.meal])) out.push({ ...r, day });
  }
  return out;
}

// ---------------------------------------------------------------- one meal changes hands

const chargeOf = (ledger: LedgerEntry[], subId: string, key: string) => {
  const gone = reversedIds(ledger);
  return ledger.find((e) => e.key?.startsWith(`meal:${subId}:${key}:`) && e.kind === 'credit' && !gone.has(e.id));
};
export interface MealChange { subId: string; day: number; to: MealStatus; id: string; at: number; source: Source }
/** Mark one meal of one day. Delivered writes the charge; anything else takes it back. Doing it twice changes nothing. */
export function applyMeal<T extends Book>(shop: T, e: MealChange): T {
  const s = shop.subscriptions.find((x) => x.id === e.subId), key = dayKey(e.day);
  if (!s) return shop;
  const from = mealStatus(s, e.day);
  if (from === e.to || s.log?.some((l) => l.id === e.id)) return shop;
  const put = (list: string[] | undefined, on: boolean) => [...(list ?? []).filter((x) => x !== key), ...(on ? [key] : [])].slice(-400);
  const next: Subscription = { ...s, done: put(s.done, e.to === 'done'), skipped: put(s.skipped, e.to === 'skipped'), out: put(s.out, e.to === 'out'), ready: put(s.ready, e.to === 'ready'), prep: put(s.prep, e.to === 'prep'), log: [...(s.log ?? []), { at: e.at, day: key, to: e.to, id: e.id, from }].slice(-500) };
  let ledger = shop.ledger;
  const charge = chargeOf(ledger, s.id, key);
  if (e.to === 'done' && !charge && s.rate) {
    const ts = key === dayKey(e.at) ? e.at : dayStart(e.day) + 12 * 3600000;
    ledger = [...ledger, { id: newId('e'), ts, customerId: s.customerId, kind: 'credit', delta: Math.round(qtyOf(s) * s.rate * 100) / 100, item: qtyOf(s) > 1 ? `${qtyOf(s)} × ${s.item}` : s.item, source: e.source, key: `meal:${s.id}:${key}:${e.id}` }];
  } else if (e.to !== 'done' && charge) ledger = [...ledger, reversalFor(charge, e.source)];
  return { ...shop, ledger, subscriptions: shop.subscriptions.map((x) => (x.id === s.id ? next : x)) };
}
/** Undo one change: the meal goes back to what it was. */
export function undoMeal<T extends Book>(shop: T, id: string, source: Source): T {
  for (const s of shop.subscriptions) {
    const l = s.log?.find((x) => x.id === id);
    if (l) return applyMeal(shop, { subId: s.id, day: new Date(`${l.day}T12:00:00`).getTime(), to: l.from ?? 'pending', id: newId('m'), at: Date.now(), source });
  }
  return shop;
}
/** The plan and day a khata line was written for, if it is a delivered meal. */
export function mealOfEntry(e: LedgerEntry): { subId: string; day: number } | null {
  const m = /^meal:(.+):(\d{4}-\d\d-\d\d):[^:]+$/.exec(e.key ?? '');
  return m ? { subId: m[1], day: new Date(`${m[2]}T12:00:00`).getTime() } : null;
}

// ---------------------------------------------------------------- money and people

/** What delivered meals came to, at the price each was charged at (a new price does not rewrite old meals). */
function chargedFor(ledger: LedgerEntry[], want: (subId: string, day: string) => boolean): number {
  const gone = reversedIds(ledger);
  return ledger.reduce((n, e) => { const m = e.kind === 'credit' && !gone.has(e.id) ? /^meal:(.+):(\d{4}-\d\d-\d\d):/.exec(e.key ?? '') : null; return m && want(m[1], m[2]) ? n + e.delta : n; }, 0);
}
export interface Period { from: number; to: number }
/** Meals delivered and their worth, and the money received, between two moments. The two are not the same thing. */
export function earnedIn(shop: Pick<ShopData, 'subscriptions' | 'ledger' | 'income'>, p: Period) {
  const a = dayKey(p.from), b = dayKey(p.to), gone = reversedIds(shop.ledger);
  let meals = 0;
  for (const s of shop.subscriptions) for (const d of s.done ?? []) if (d >= a && d <= b) meals += qtyOf(s);
  const worth = chargedFor(shop.ledger, (_, d) => d >= a && d <= b);
  const received = shop.ledger.filter((e) => e.ts >= p.from && e.ts <= p.to && (e.kind === 'payment' || e.kind === 'settlement') && !e.removed && !gone.has(e.id)).reduce((n, e) => n - e.delta, 0)
    + (shop.income ?? []).filter((x) => !x.cancelled && x.at >= p.from && x.at <= p.to).reduce((n, x) => n + x.amount, 0);
  return { meals, worth, received };
}
export function pendingDues(shop: Pick<ShopData, 'customers' | 'ledger'>) {
  const bal = balances(shop.ledger);
  const list = shop.customers.map((customer) => ({ customer, owes: bal.get(customer.id) ?? 0 })).filter((x) => x.owes > 0).sort((a, b) => b.owes - a.owes);
  return { list, total: list.reduce((n, x) => n + x.owes, 0) };
}
const TERM_DAYS = { daily: 1, weekly: 7, monthly: 30 };
/** Who is late with a payment: longer than they usually take to settle (a day, a week, a month). */
export function overdue(shop: Pick<ShopData, 'customers' | 'ledger' | 'subscriptions'>, now: number) {
  return collectionList(shop, now).map((x) => { const t = shop.subscriptions.filter((s) => s.customerId === x.customer.id && s.terms).map((s) => TERM_DAYS[s.terms!]), limit = t.length ? Math.min(...t) : 30; return { ...x, limit, late: x.days > limit }; })
    .sort((a, b) => Number(b.late) - Number(a.late) || b.days - a.days);
}
/** The message the owner sends when a meal leaves. WhatsApp opens with it written; the owner presses send. */
export function onWayText(name: string, meal: Meal, hindi: boolean, shopName?: string): string {
  return hindi ? `Namaste ${name} ji, aapka ${meal} tiffin nikal gaya hai, thodi der mein pahunch jayega.${shopName ? ` – ${shopName}` : ''}` : `Hello ${name}, your ${meal} tiffin is on its way and will reach you soon.${shopName ? ` – ${shopName}` : ''}`;
}
/** A regular plan that is running, paused, or still to start. */
export const livePlans = (shop: Pick<ShopData, 'subscriptions'>, customerId: string, now: number) =>
  shop.subscriptions.filter((s) => s.customerId === customerId && isActive(s) && !s.once && !endedBy(s, now));
export const planState = (s: Subscription, now: number): 'active' | 'paused' | 'starts' | 'ended' =>
  !isActive(s) || endedBy(s, now) ? 'ended' : pausedOn(s, now) ? 'paused' : (s.start ?? 0) > now ? 'starts' : 'active';
/** Active, paused and soon-to-start customers: "how many regulars do I have?" */
export const regulars = (shop: Pick<ShopData, 'customers' | 'subscriptions'>, now: number) => shop.customers.filter((c) => livePlans(shop, c.id, now).length);
/** How many meals a plan had in a month, delivered, and what they came to. */
export function monthOf(subs: Subscription[], ledger: LedgerEntry[], at: number) {
  const m = dayKey(at).slice(0, 7);
  let meals = 0, missed = 0;
  const ids = new Set(subs.map((s) => s.id)), worth = chargedFor(ledger, (id, d) => ids.has(id) && d.startsWith(m));
  for (const s of subs) { const n = (s.done ?? []).filter((d) => d.startsWith(m)).length; meals += n * qtyOf(s); missed += (s.skipped ?? []).filter((d) => d.startsWith(m)).length * qtyOf(s); }
  return { meals, missed, worth };
}
/** Meals a plan would have had between two days: what a pause saves. */
export function mealsBetween(s: Subscription, from: number, to: number): number {
  let n = 0;
  for (let d = dayStart(from), i = 0; d <= to && i < 400; d = addDays(d, 1), i++) if (dueOn(s, d)) n += qtyOf(s);
  return n;
}

// ---------------------------------------------------------------- words

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** "every day", "Mon–Fri", "Mon, Wed, Fri". */
export function daysText(days?: number[]): string {
  if (!days?.length || days.length === 7) return 'every day';
  const d = [...days].sort((a, b) => (a || 7) - (b || 7)), run = d.length > 2 && d.every((x, i) => !i || (x || 7) === (d[i - 1] || 7) + 1);
  return run ? `${WD[d[0]]}–${WD[d[d.length - 1]]}` : d.map((x) => WD[x]).join(', ');
}
export const dateText = (at: number) => new Date(at).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
export const FOREVER = new Date(2099, 0, 1).getTime();
export function dayWords(at: number, now: number): [string, string] {
  const n = Math.round((dayStart(at) - dayStart(now)) / DAY);
  return n === 0 ? ['today', 'aaj'] : n === 1 ? ['tomorrow', 'kal'] : n === 2 ? [dateText(at), 'parso'] : [dateText(at), dateText(at)];
}
