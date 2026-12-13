import type { Lang } from './lang/langs';

export type Source = 'app' | 'lock' | 'bubble' | 'console';

export interface Customer {
  id: string;
  name: string;
  flat?: string;        // flat or house number: "604", "A-204" (its digits must match exactly)
  building?: string;    // "Sai Residency"
  place?: string;       // street or area: "Kirana Gali"
  landmark?: string;    // "Shiv Mandir"
  aliases: string[];    // nicknames the shop uses: "Verma ji", "607 wale"
  callName?: string;    // how read-backs address them ("Sharma ji")
  phone?: string;       // for WhatsApp: 10 digits, or with the country code
  diet?: 'veg' | 'nonveg' | 'jain'; // what they eat
  vegDays?: number[];  // a non-vegetarian who eats veg on these weekdays (0 = Sunday)
  fastDays?: number[]; // upvaas
  fastFood?: 'none' | 'fasting'; // on those days: no tiffin, or fasting food
  prefs?: string[];     // how they like their food: "no onion", "less spicy"
  createdAt: number;
}

export interface Supplier {
  id: string;
  name: string;
  aliases: string[];
}

export interface Product {
  id: string;
  name: string;
  price: number;
  aliases: string[];
}

/** A word this shop uses that we learned from a correction ("thanda" = cold drink). */
export interface LearnedWord {
  word: string;
  label: string;
  price?: number;
  productId?: string;
  learnedAt: number;
}

export type PaymentMode = 'cash' | 'upi' | 'card' | 'other';

export type EntryKind = 'opening' | 'credit' | 'payment' | 'settlement' | 'reversal';

/** Append-only. `delta` is the change to what the customer owes (+ owes more). */
export interface LedgerEntry {
  id: string;
  ts: number;
  customerId: string;
  kind: EntryKind;
  delta: number;
  item?: string;
  heard?: string;        // what the shopkeeper said
  source: Source;
  reversesId?: string;
  todoId?: string;       // the "collect money" to-do this payment completed
  removed?: boolean;     // taken off on request ("120 hatado"), not money received
  mode?: PaymentMode;    // how money was paid in
  confirmed?: { by: 'mic' | 'typed' | 'tap'; at: number }; // the yes that saved it (older entries have none)
  items?: { name: string; amount: number }[]; // what a credit was for; any rest is "not itemised"
  key?: string;          // the card that saved it: a second save of the same card is refused
}

export type Repeat = 'daily' | 'weekly' | 'monthly';
/** "Every 2 weeks on Mon and Thu" = { repeat: 'weekly', every: 2, days: [1, 4] } (0 = Sunday). */
export interface Recur { repeat?: Repeat; every?: number; days?: number[] }
export interface Step { id: string; text: string; done: boolean }
export type TaskKind = 'reminder' | 'delivery';
export interface Task {
  id: string;
  kind: TaskKind;
  text: string;
  customerId?: string;
  supplierId?: string;
  item?: string;
  dueAt?: number;
  hasTime?: boolean;     // dueAt is a time, not just a day
  repeat?: Repeat;
  every?: number;        // every 2nd, 3rd … day, week or month
  days?: number[];       // weekly: on these days (0 = Sunday)
  anchor?: number;       // a repeating to-do was snoozed: its own date, which the next one is counted from
  urgent?: boolean;
  notes?: string;
  steps?: Step[];        // checklist
  tags?: string[];       // "#supplier"
  collect?: number;      // money to collect from the customer: offers "Record payment"
  doneAt?: number;
  whenLabel?: string;    // old saved data only; "kal" goes stale, so dueAt is shown instead
  createdAt: number;
  status: 'open' | 'done' | 'cancelled';
  source: Source;
  heard?: string;
}

export interface OrderItem {
  id: string;
  item: string;
  qty?: number;
  unit?: string;         // "kg", "packet"
  createdAt: number;
  status: 'open' | 'done' | 'cancelled';
  source: Source;
}

export interface Subscription {
  id: string;
  customerId: string;
  item: string;
  schedule: string;   // older entries: only these words ("roz subah"), and they count as daily
  qty?: number;
  unit?: string;      // "litre"
  repeat?: Repeat;    // how often, as for a to-do
  every?: number;
  days?: number[];
  start?: number;     // the first day; "every 2 days" counts from here
  done?: string[];    // days it was delivered: "2026-11-30"
  skipped?: string[]; // days it was due but not delivered
  log?: { at: number; day: string; to: 'done' | 'skipped' | 'pending' | 'prep' | 'ready' | 'out'; id?: string; from?: 'done' | 'skipped' | 'pending' | 'prep' | 'ready' | 'out' }[]; // every tick and untick, so a correction keeps its history
  rate?: number;      // rupees for one unit (one litre, one can); without it, the product's price
  billed?: Record<string, string>; // month ("2026-11") → the khata entry that billed it
  source?: Source;
  createdAt?: number;
  meal?: 'breakfast' | 'lunch' | 'dinner'; // tiffin: which meal this plan is for
  terms?: 'daily' | 'weekly' | 'monthly';  // tiffin: how often they settle their bill
  until?: number;     // the last day of the plan, if it has one
  once?: boolean;     // a single extra meal, not a regular plan
  prep?: string[];  // tiffin: meals being cooked, by day
  ready?: string[]; // tiffin: meals packed and waiting to go
  out?: string[];     // days it left the kitchen and is on its way
  stopped?: boolean;  // ended for good (kept, so that it can be undone)
  change?: { id: string; at: number; before: Subscription | null }; // the last spoken change, for Undo
  pauses: { id: string; from: number; to: number; source: Source; createdAt?: number }[];
}

export interface Settings {
  alerts?: boolean;       // website: system notifications for due to-dos while it is open
  lang: Lang;             // mic, voice, replies and app text
  script?: 'roman' | 'devanagari'; // Hindi transcripts: Roman Hinglish (unset: the default) or Devanagari, chosen
  bubble?: boolean;       // Android: floating mic over other apps
  lockMic?: boolean;      // Android: mic notification on the lock screen
  onlineSpeech?: boolean; // Android: Google's recogniser while online, the offline models otherwise (unset: on)
  voiceEngine?: 'standard' | 'smart'; // who hears first: the browser's (or phone's) Google recogniser (unset), or Gemini. The other one is the fallback
  autoSendFlow: boolean;
  speak: boolean;
  lockedBalance: boolean; // allow hearing a balance on the lock screen (off by default)
  bigAmount?: number;     // from this amount on, money needs a second yes (default 2000)
  upiId?: string;         // the shop's UPI ID, for payment links
  shopName?: string;      // shown as the payee in UPI links and on statements
  festivals?: import('./festivals').FestivalSettings; // region, the shop's own item lists, dismissed and snoozed
  lock?: { pinHash: string; salt: string; rounds: number; credentialId?: string; onOpen?: boolean }; // the app PIN (see src/security.ts)
}

/** Stock bought for the shop. Never part of a customer's khata. */
export interface Purchase {
  id: string; at: number; item: string; qty?: number; unit?: string; cost?: number; // cost: what was paid, in rupees
  supplierId?: string; source: Source; heard?: string; cancelled?: boolean;
}

/** Things done with the book that are not entries in it: exports, shares, backups, settings. */
export interface AuditEvent { id: string; at: number; action: AuditAction; detail?: string; source: Source }
export type AuditAction = 'export_csv' | 'export_pdf' | 'backup' | 'restore' | 'share_statement' | 'share_upi' | 'share_bill' | 'share_reminder'
  | 'settings' | 'pin_set' | 'pin_removed' | 'pin_failed' | 'fingerprint_added' | 'start_empty' | 'demo_reset' | 'alias' | 'learned_removed'

/** Work taken in that is handed back later: a laundry bag, a blouse, a phone, a cake. */
export interface Job {
  id: string;
  customerId: string;
  title: string;          // "Blouse", "12 kapde press", "Phone screen"
  qty?: number;
  price?: number;         // the agreed price, rupees
  advance?: number;       // paid when it was taken in
  dueAt?: number;
  hasTime?: boolean;
  stages: string[];       // copied from the trade when it was taken in, so a trade switch never changes it
  stage: number;          // index into stages; the last stage closes it
  log: { stage: number; at: number; change?: string; from?: number }[]; // change: the id Undo uses
  status: 'open' | 'done' | 'cancelled';
  createdAt: number;
  doneAt?: number;
  source: Source;
  heard?: string;
  key?: string;           // the card that saved it: a second save of the same card is refused
  settled?: 'paid' | 'khata' | 'later'; // how the balance was handled when it was handed over
}

/** A visit at a time: an appointment, a fitting, a class, a home visit. */
export interface Booking {
  id: string;
  customerId?: string;
  who?: string;           // a name that is not (yet) a customer
  service: string;
  at: number;
  minutes: number;
  price?: number;
  status: 'booked' | 'done' | 'no_show' | 'cancelled';
  createdAt: number;
  source: Source;
  heard?: string;
  key?: string;
  paid?: 'paid' | 'khata';
  change?: { id: string; before: Booking['status'] }; // the last status change, for Undo
}

/** Money taken in that is not a khata payment: a paid haircut, an advance, a cash sale. Append-only. */
export interface Income {
  id: string;
  at: number;
  amount: number;
  what: string;
  customerId?: string;
  jobId?: string;
  bookingId?: string;
  mode?: PaymentMode;
  source: Source;
  cancelled?: boolean;
  key?: string;
}

export interface Profile {
  trade: import('./trades').TradeId;
  name?: string;          // "Riya Beauty Parlour"
  services?: import('./trades').Service[]; // the business's own price list (else the trade's)
  menu?: import('./menu').MenuPlan[]; // tiffin: the meal plans and their prices
  setUp: boolean;         // the first-run screen was finished
  owner?: string;         // the owner's own name, for the greeting
  description?: string;   // what the business does, in the owner's words
  phone?: string;         // the owner's WhatsApp number: the day's summary can be sent there
  features?: import('./trades').Feature[]; // the parts the owner switched on (else the trade's)
  stages?: string[];      // the owner's own order stages (else the trade's, else Received → In progress → Ready → Delivered)
}

export interface ShopData {
  customers: Customer[];
  suppliers: Supplier[];
  products: Product[];
  learned: LearnedWord[];
  ledger: LedgerEntry[];
  tasks: Task[];
  orders: OrderItem[];
  subscriptions: Subscription[];
  reviewed: string[];     // ids of lock-screen entries the owner has checked
  audit?: AuditEvent[];   // newest last; only the latest 500 are kept
  purchases?: Purchase[]; // stock bought (append-only: a mistake is cancelled, not removed)
  jobs?: Job[];
  bookings?: Booking[];
  income?: Income[];
  profile?: Profile;
  settings: Settings;
}
