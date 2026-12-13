// Repeat deliveries: who gets what, how often, and what is due today.
// Nothing here ever changes what a customer owes.
import { dayName, repeatText } from './lang/format';
import { Lang } from './lang/langs';
import { lookupProduct } from './match';
import { norm, Token } from './text';
import { Customer, LearnedWord, Product, Recur, Subscription, Task } from './types';

const set = (s: string) => new Set(s.split(/\s+/).filter(Boolean).map(norm));
const two = (n: number) => String(n).padStart(2, '0');
export const dayKey = (ts: number) => { const d = new Date(ts); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; }; // 2026-11-30
const byName = new Intl.Collator();
/** Whole days, so that "every 2 days" does not depend on the hour. */
const dayNo = (ts: number) => { const d = new Date(ts); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000); };
const weekNo = (ts: number) => Math.floor((dayNo(ts) + 3) / 7); // weeks start on Monday

export const isActive = (s: Subscription) => !s.stopped;
/** Older entries have only words ("Every morning, 1 litre"): those are daily. */
export const ruleOf = (s: Pick<Subscription, 'repeat' | 'every' | 'days'>): Recur & { repeat: NonNullable<Recur['repeat']> } =>
  ({ repeat: s.repeat ?? 'daily', every: s.every, days: s.days });

export const pausedOn = (s: Subscription, at: number) => s.pauses.find((p) => dayNo(p.from) <= dayNo(at) && dayNo(at) <= dayNo(p.to));

/** Does the rule fall on this day? (A pause is looked at separately.) */
export function ruleFallsOn(rule: Recur, start: number, at: number): boolean {
  const { repeat = 'daily', days } = rule, every = Math.max(1, rule.every ?? 1);
  const gap = dayNo(at) - dayNo(start);
  if (gap < 0) return false;
  if (repeat === 'daily') return gap % every === 0;
  if (repeat === 'weekly') return (weekNo(at) - weekNo(start)) % every === 0 && (days?.length ? days : [new Date(start).getDay()]).includes(new Date(at).getDay());
  const a = new Date(start), b = new Date(at);
  const last = new Date(b.getFullYear(), b.getMonth() + 1, 0).getDate(); // the 31st becomes the last day of a shorter month
  return b.getDate() === Math.min(a.getDate(), last) && ((b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth()) % every === 0;
}
/** Is the day past the plan's last day? */
export const endedBy = (s: Subscription, at: number) => s.until !== undefined && dayNo(at) > dayNo(s.until);
export const dueOn = (s: Subscription, at: number) => isActive(s) && !endedBy(s, at) && !pausedOn(s, at) && ruleFallsOn(ruleOf(s), s.start ?? 0, at);
export const deliveredOn = (s: Subscription, at: number) => !!s.done?.includes(dayKey(at));

export const skippedOn = (s: Subscription, at: number) => !!s.skipped?.includes(dayKey(at));
export type DayStatus = 'done' | 'skipped' | 'pending';
/** Mark one day delivered, skipped or back to pending. Every change is logged; ticks are kept 400 days. */
export function withStatus(s: Subscription, at: number, to: DayStatus): Subscription {
  const key = dayKey(at);
  const done = (s.done ?? []).filter((x) => x !== key), skipped = (s.skipped ?? []).filter((x) => x !== key);
  if (to === 'done') done.push(key);
  if (to === 'skipped') skipped.push(key);
  return { ...s, done: done.slice(-400), skipped: skipped.slice(-400), log: [...(s.log ?? []), { at: Date.now(), day: key, to }].slice(-500) };
}
/** Tick (or untick) one day. */
export const withDelivered = (s: Subscription, at: number, on = true) => withStatus(s, at, on ? 'done' : 'pending');

/** What one day was: delivered, skipped, paused, not due, or still to do. */
export function dayState(s: Subscription, at: number): DayStatus | 'paused' | 'off' {
  if (deliveredOn(s, at)) return 'done';
  if (skippedOn(s, at)) return 'skipped';
  if (pausedOn(s, at)) return 'paused';
  return ruleFallsOn(ruleOf(s), s.start ?? 0, at) && isActive(s) && !endedBy(s, at) ? 'pending' : 'off';
}

// ---------------- monthly bills ----------------
export const monthKey = (ts: number) => dayKey(ts).slice(0, 7);
export interface Bill { month: string; days: string[]; qty: number; units: number; rate: number; amount: number }
/** A month's bill from the days actually delivered (not the schedule), at the delivery's rate. */
export function billFor(s: Subscription, month: string, g: Goods): Bill | null {
  const rate = s.rate ?? lookupProduct(s.item, g.products, g.learned)?.price;
  if (!rate || rate <= 0) return null;
  const days = (s.done ?? []).filter((d) => d.startsWith(month)).sort();
  const qty = s.qty ?? 1;
  return { month, days, qty, units: Math.round(days.length * qty * 1000) / 1000, rate, amount: Math.round(days.length * qty * rate * 100) / 100 };
}
export const monthName = (month: string, locale = 'en-IN') => new Date(`${month}-01T00:00:00`).toLocaleDateString(locale, { month: 'long', year: 'numeric' });

type Goods = { products: Product[]; learned: LearnedWord[] };
/** "Milk", "doodh" and "Amul doodh" are the same thing. */
export function itemKey(item: string, g: Goods): string {
  const hit = lookupProduct(item, g.products, g.learned);
  return hit?.productId ?? norm((hit?.label ?? item).toLowerCase()).replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim().replace(/(.{3})s$/, '$1');
}

export const amountText = (s: { qty?: number; unit?: string }) => (s.unit ? `${s.qty ?? 1} ${s.unit}` : s.qty && s.qty > 1 ? `${s.qty} ×` : '');
export const withAmount = (s: { qty?: number; unit?: string; item: string }) => [amountText(s), s.item].filter(Boolean).join(' ');
export function howOften(lang: Lang, s: Subscription): string {
  if (!s.repeat && s.schedule) return s.schedule;
  const rule = ruleOf(s);
  return repeatText(lang, rule) + (rule.repeat === 'weekly' && !rule.days?.length && s.start ? `: ${dayName(lang, new Date(s.start).getDay())}` : '');
}

/** One line in the deliveries view: a repeat delivery, or a repeating delivery to-do with a time. */
export interface Row { key: string; customerId: string; item: string; sub?: Subscription; task?: Task; due: boolean; done: boolean; skipped?: boolean }
export interface Group { key: string; label: string; rows: Row[]; due: number; done: number }

export function deliveryGroups(shop: Goods & { customers: Customer[]; subscriptions: Subscription[]; tasks: Task[] }, at: number): Group[] {
  const people = new Map(shop.customers.map((c) => [c.id, c]));
  const today = dayKey(at);
  const doneToday = new Set(shop.tasks.filter((t) => t.status === 'done' && t.kind === 'delivery' && t.doneAt && dayKey(t.doneAt) === today).map((t) => `${t.customerId}|${t.text}`));
  const rows: Row[] = [
    ...shop.subscriptions.filter((s) => isActive(s) && people.has(s.customerId)).map((s): Row => {
      const done = !!s.done?.includes(today);
      return { key: s.id, customerId: s.customerId, item: s.item, sub: s, due: dueOn(s, at) || done || !!s.skipped?.includes(today), done, skipped: !!s.skipped?.includes(today) };
    }),
    ...shop.tasks.filter((t) => t.kind === 'delivery' && t.repeat && t.status === 'open' && t.customerId && people.has(t.customerId)).map((t): Row => {
      const done = doneToday.has(`${t.customerId}|${t.text}`);
      return { key: t.id, customerId: t.customerId!, item: (t.item ?? t.text).replace(/^\d+(?:\.\d+)? ×\s*/, ''), task: t, due: done || (!!t.dueAt && dayNo(t.dueAt) <= dayNo(at)), done };
    }),
  ];
  const groups = new Map<string, Group>();
  const keys = new Map<string, string>(); // thousands of rows, but only a few different items
  for (const r of rows) {
    const key = keys.get(r.item) ?? itemKey(r.item, shop);
    keys.set(r.item, key);
    let g = groups.get(key);
    if (!g) {
      g = { key, label: shop.products.find((p) => p.id === key)?.name ?? r.item, rows: [], due: 0, done: 0 };
      groups.set(key, g);
    }
    g.rows.push(r);
    if (r.due) { g.due++; if (r.done) g.done++; }
  }
  const name = (r: Row) => people.get(r.customerId)!.name;
  for (const g of groups.values()) g.rows.sort((a, b) => Number(b.due) - Number(a.due) || byName.compare(name(a), name(b)));
  return [...groups.values()].sort((a, b) => b.due - a.due || b.rows.length - a.rows.length || a.label.localeCompare(b.label));
}

// ---------------- what was said ----------------
const DELIVERY = set('delivery deliveries deliver delivered delivri dilivri supply subscription pahunch pahuncha pahucha pahunchana pahuchana pahunchao pahuchao pohcha');
const ARRIVED = set('pahuncha pahucha pohcha delivered');
const WHO = set('kisko kise kiske kiskis kisne kinko kinhe kaun kaunse whom who whose');
const GIVE = set('dena deni dene do dedo dijiye dijiega bhejna bhejni bhejne bhejo bhejdo bhijwana chahiye lagao lagado lagana lagwa bandho bandhna chalu shuru start started wants want needs need nid gets get takes take send give giving sends deliver delivery supply lega legi lenge leta leti lete jayega jayegi jata jati jaati jaata jate milega mangta mangte');
const PAST = set('diya diye die di dia liya liye li gave given sold took bought le lekar');
const FINISHED = set('gaya gayi gai gaye gya gyi diya di die dia diye done complete completed delivered hui hua chuka chuki');
const NOT = set('nahi nahin na mat not never didnt');
const MONEY = set('paisa paise pese rupaye rupees rupee rs udhaar udhari hisaab hisab khata khate khaata khaate baaki baki balance jama likho likh payment paid pay bill amount rakam raqam credit ₹');
const STOP = set('band stop roko rokdo hatao hatado hata remove delete cancel end');
const FOREVER = set('hamesha permanently forever bilkul completely');
const RESUME = set('chalu shuru resume restart start wapas');
const SKIP = set('skip skipped chhoda chhod chodo chhodo');
const BILL = set('bill invoice bil');
const MAKE = set('banao bana banado banana bhejo bhej send make create nikalo nikal');
/** Words of these sentences that are never an item. */
export const DELIVERY_WORDS = new Set([...DELIVERY, ...WHO, ...GIVE, ...STOP, ...FOREVER, ...RESUME, ...FINISHED, ...SKIP, ...BILL, ...MAKE, ...set('kitna kitne hai karo kar do nahi nahin is pichle pichhle mahine month'),
  ...set('ghar par home house phir fir firse again all sab sabko everyone saari sari list dikhao batao show tell what which customers customer people log today for for good regular regularly repeat new naya nayi change badlo badal ab se from now onwards gets each morning evening subah shaam')]);

export type DeliveryIntent = 'add_sub' | 'list_subs' | 'sub_done' | 'sub_skip' | 'sub_bill' | 'stop_sub' | 'resume_sub';
export interface DeliverySigns {
  hasCustomer: boolean; hasProduct: boolean; hasMoney: boolean; hasUnit: boolean; repeats: boolean;
  clock: boolean;      // "6 baje": a to-do with an alert, not just a repeat delivery
  reminder: boolean; hasRange: boolean; dated: boolean; content: boolean;
  exists: boolean;     // this customer (or, with no name, this shop) has a repeat delivery
}

export function deliveryIntent(tokens: Token[], nt: string, s: DeliverySigns): DeliveryIntent | null {
  const any = (w: Set<string>) => tokens.some((t) => w.has(t.n));
  const word = any(DELIVERY);
  // "Anil ka doodh ka bill banao", "Anil ka November ka bill"
  if (s.exists && s.hasCustomer && any(BILL) && (any(MAKE) || s.dated || / (?:ka|ki|ke|for) /.test(nt)) && !any(PAST) && !s.hasMoney && !s.reminder) return 'sub_bill';
  if (s.reminder || s.hasMoney || any(MONEY)) return null;

  if (any(WHO) && !s.hasCustomer && (word || s.hasProduct) && (any(GIVE) || word) && !any(PAST) && !/ (?:call|cal|phone|fon) /.test(nt)) return 'list_subs';
  if (!s.hasCustomer && /^ (?:show |what |which |list )?(?:aj |aaj |today |todays |my |meri |sari |saari |all |the |repeat |regular |roz ki |ki |are )*(?:delivery|deliveries|delivri)(?: ki)?(?: list)?(?: today| aj| are there)? (?:dikhao|dikha do|batao|list|kya hai|kitni hai|today )?/.test(nt + ' ') && / (?:show|dikhao|dikha|batao|list|repeat|regular) /.test(nt)) return 'list_subs';
  // "Anil ko aaj doodh nahi diya", "Anil ki delivery skip karo", "aaj Anil ka doodh nahi gaya"
  if (s.exists && s.hasCustomer && (any(SKIP) || (any(NOT) && (word || s.hasProduct) && any(set('diya di diye dia gaya gayi gai hua hui pahuncha deliver delivered'))))) return 'sub_skip';
  if (any(NOT)) return null;

  if (s.exists && word && (any(ARRIVED) ? any(FINISHED) : any(FINISHED) && / (?:ho|kar|kr|de|is|are|done|completed?) /.test(nt)) && !/ (?:hai karna|karna|karni|dena|deni|hogi|hoga) /.test(nt)) return 'sub_done';
  if (s.exists && s.hasCustomer && !s.hasRange && !s.dated && any(STOP) && (any(FOREVER) || word)) return 'stop_sub';
  if (s.exists && s.hasCustomer && !s.repeats && (word || s.hasProduct) && any(RESUME) && !any(PAST)) return 'resume_sub';

  if (s.repeats && s.hasCustomer && !s.clock && !s.hasRange && !any(STOP) && !any(PAST) && !/ (?:call|cal|phone|fon|milna|meet|visit) /.test(nt)) {
    if ((s.hasProduct || s.hasUnit) && (any(GIVE) || word || tokens.length <= 8)) return 'add_sub';
    if (s.content && word) return 'add_sub';
    if (s.content && any(set('chahiye lagao lagado bhejna bhejo dena deni send wants gets')) && / (?:ko|to|ke|wants|gets) /.test(nt)) return 'add_sub';
  }
  return null;
}
