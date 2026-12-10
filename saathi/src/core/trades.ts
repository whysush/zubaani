// One app, many trades. A trade decides the words the app uses ("Clients", "Students"),
// which parts are shown (orders, appointments, regulars, khata, stock), the stages an
// order goes through, a starting price list and the example sentences. Data is never
// tied to a trade: switching trade keeps every customer, entry, order and booking.
import { norm, tokenize } from './text';

export type TradeId =
  | 'kirana' | 'salon' | 'tiffin' | 'laundry' | 'tailor' | 'tuition'
  | 'dairy' | 'repair' | 'bakery' | 'homeservice' | 'fitness' | 'other';

export type Module = 'today' | 'jobs' | 'bookings' | 'plans' | 'khata' | 'todo' | 'stock';

export interface Service { name: string; price: number; minutes?: number }

export interface Trade {
  id: TradeId;
  name: string;            // "Beauty parlour / salon"
  short: string;           // "Salon"
  hi: string;              // Hinglish, for the setup screen
  icon: string;            // a key of the icon set in ui/kit.tsx
  person: [string, string];   // one, many: ["Client", "Clients"]
  modules: Module[];       // shown in this order on the Work screen
  job?: { one: string; many: string; stages: string[]; words: string[] };
  booking?: { one: string; many: string; minutes: number; words: string[] };
  plan?: { one: string; many: string; unit: string };
  services: Service[];
  examples: string[];      // "Try these": sentences that work for this trade
  detect: string[];        // words that mean this trade in "I run a …"
}

const words = (s: string) => s.split(/\s+/).filter(Boolean);

/** Stages every order passes; the last one is "handed over" and closes it. */
const STAGES = ['Received', 'In progress', 'Ready', 'Delivered'];

export const TRADES: Trade[] = [
  {
    id: 'kirana', name: 'Kirana / general store', short: 'Kirana store', hi: 'Kirana dukaan', icon: 'store',
    person: ['Customer', 'Customers'], modules: ['today', 'khata', 'plans', 'todo', 'stock'],
    plan: { one: 'Daily delivery', many: 'Daily deliveries', unit: 'litre' },
    services: [{ name: 'Doodh', price: 60 }, { name: 'Bread', price: 40 }, { name: 'Anda', price: 7 }],
    examples: ['Sharma ji 250 ka saman udhaar', 'Verma ji ne 100 diye', 'Pappu roz 1 litre doodh', 'Mehta ji kal doodh nahi', 'Kal subah cheeni order karni hai'],
    detect: words('kirana grocery general store dukaan dukan shop provision supermarket'),
  },
  {
    id: 'salon', name: 'Beauty parlour / salon', short: 'Salon', hi: 'Parlour / salon', icon: 'scissors',
    person: ['Client', 'Clients'], modules: ['today', 'bookings', 'khata', 'todo'],
    booking: { one: 'Appointment', many: 'Appointments', minutes: 45, words: words('appointment booking book slot aayegi aayega aayenge aana visit') },
    services: [
      { name: 'Haircut', price: 300, minutes: 30 }, { name: 'Facial', price: 800, minutes: 60 }, { name: 'Threading', price: 50, minutes: 15 },
      { name: 'Waxing', price: 400, minutes: 45 }, { name: 'Hair colour', price: 1200, minutes: 90 }, { name: 'Bridal makeup', price: 8000, minutes: 180 },
      { name: 'Manicure', price: 500, minutes: 45 }, { name: 'Pedicure', price: 600, minutes: 45 }, { name: 'Head massage', price: 300, minutes: 30 },
    ],
    examples: ['Neha kal 4 baje facial', 'Priya aa gayi', 'Farah Saturday 11 baje hair colour', 'Anjali ne 650 diye', 'kis kis ke paise baaki hain'],
    detect: words('parlour parlor salon beauty beautician makeup haircut spa barber naai nai'),
  },
  {
    id: 'tiffin', name: 'Tiffin / mess / home kitchen', short: 'Tiffin service', hi: 'Tiffin / mess', icon: 'tiffin',
    person: ['Customer', 'Customers'], modules: ['today', 'plans', 'jobs', 'khata', 'todo', 'stock'],
    plan: { one: 'Tiffin plan', many: 'Tiffin plans', unit: 'tiffin' },
    job: { one: 'Bulk order', many: 'Bulk orders', stages: ['Ordered', 'Cooking', 'Ready', 'Delivered'], words: words('order party thali plate plates catering') },
    services: [{ name: 'Lunch tiffin', price: 90 }, { name: 'Dinner tiffin', price: 90 }, { name: 'Thali', price: 120 }],
    examples: ['Neha roz lunch tiffin 90 rupay', 'Priya kal tiffin nahi lenge', 'Farah 40 thali Sunday tak 4800 advance 2000', 'Meena ka mahine ka bill'],
    detect: words('tiffin mess dabba khana kitchen meals cook catering caterer lunch dinner'),
  },
  {
    id: 'laundry', name: 'Laundry / ironing / dry clean', short: 'Laundry', hi: 'Dhobi / press / laundry', icon: 'shirt',
    person: ['Customer', 'Customers'], modules: ['today', 'jobs', 'khata', 'plans', 'todo'],
    job: { one: 'Order', many: 'Orders', stages: ['Received', 'Washing', 'Ready', 'Delivered'], words: words('kapde kapda kapdon clothes shirt shirts pant pants saree sari suit kurta bedsheet blanket press iron istri dhulai wash dryclean dry clean order') },
    plan: { one: 'Monthly ironing', many: 'Monthly plans', unit: 'pieces' },
    services: [{ name: 'Press', price: 10 }, { name: 'Wash and iron', price: 30 }, { name: 'Dry clean', price: 150 }, { name: 'Saree dry clean', price: 250 }, { name: 'Blanket', price: 300 }],
    examples: ['Rohan ke 12 kapde press kal shaam tak', 'Meena ke kapde ready', 'Priya ke kapde de diye', 'Farah ki 2 saree dry clean 500 Monday'],
    detect: words('laundry dhobi press istri ironing iron dryclean dry clean washing'),
  },
  {
    id: 'tailor', name: 'Tailor / boutique', short: 'Tailor', hi: 'Darzi / boutique', icon: 'needle',
    person: ['Customer', 'Customers'], modules: ['today', 'jobs', 'bookings', 'khata', 'todo'],
    job: { one: 'Order', many: 'Orders', stages: ['Measured', 'Stitching', 'Ready', 'Delivered'], words: words('blouse suit salwar kurta kurti lehenga sherwani pant shirt alteration fitting silai stitching dress frock gown order') },
    booking: { one: 'Fitting', many: 'Fittings', minutes: 20, words: words('fitting trial measurement naap appointment aayegi aayega') },
    services: [{ name: 'Blouse', price: 450 }, { name: 'Salwar suit', price: 800 }, { name: 'Kurta', price: 500 }, { name: 'Alteration', price: 150 }, { name: 'Lehenga', price: 3000 }],
    examples: ['Kavita ka blouse 450 advance 200 Monday tak', 'Meena ka suit ready', 'Priya ka blouse de diya', 'Farah Saturday 5 baje fitting'],
    detect: words('tailor tailoring darzi darji boutique silai stitching blouse blouses alteration'),
  },
  {
    id: 'tuition', name: 'Tuition / coaching / classes', short: 'Tuition', hi: 'Tuition / coaching', icon: 'cap',
    person: ['Student', 'Students'], modules: ['today', 'plans', 'bookings', 'khata', 'todo'],
    plan: { one: 'Monthly fee', many: 'Monthly fees', unit: 'month' },
    booking: { one: 'Class', many: 'Classes', minutes: 60, words: words('class demo test session batch exam aayega aayegi') },
    services: [{ name: 'Monthly fee', price: 1500 }, { name: 'Demo class', price: 0, minutes: 60 }],
    examples: ['Neha ki fees 1500 har mahine', 'Rohan Saturday 11 baje demo class', 'Priya ki fees ka bill', 'kis kis ki fees baaki hai'],
    detect: words('tuition coaching classes class teacher teach padhati padhata students academy'),
  },
  {
    id: 'dairy', name: 'Milk / newspaper / water delivery', short: 'Daily delivery', hi: 'Doodh / akhbaar / paani', icon: 'bottle',
    person: ['Customer', 'Customers'], modules: ['today', 'plans', 'khata', 'todo'],
    plan: { one: 'Daily delivery', many: 'Daily deliveries', unit: 'litre' },
    services: [{ name: 'Doodh', price: 60 }, { name: 'Akhbaar', price: 8 }, { name: 'Paani can', price: 40 }],
    examples: ['Pappu roz 2 litre doodh', 'Mehta ji 3 din doodh nahi', 'Aaj ki delivery ho gayi', 'Mehta ji ka is mahine ka bill'],
    detect: words('milk doodh dairy newspaper akhbaar paper water paani can delivery doodhwala'),
  },
  {
    id: 'repair', name: 'Mobile / electronics / vehicle repair', short: 'Repair shop', hi: 'Repair shop', icon: 'wrench',
    person: ['Customer', 'Customers'], modules: ['today', 'jobs', 'khata', 'todo', 'stock'],
    job: { one: 'Repair', many: 'Repairs', stages: ['Received', 'Repairing', 'Ready', 'Delivered'], words: words('phone mobile screen battery charging laptop tv fridge cooler fan bike scooter scooty car service repair theek servicing') },
    services: [{ name: 'Screen change', price: 1500 }, { name: 'Battery change', price: 800 }, { name: 'Bike service', price: 600 }, { name: 'Charging port', price: 400 }],
    examples: ['Farah ka phone screen 1500 kal shaam tak', 'Meena ka phone ready', 'Priya ka phone de diya', 'Kal display order karna hai'],
    detect: words('repair mobile phone electronics mechanic garage workshop bike service servicing'),
  },
  {
    id: 'bakery', name: 'Home bakery / sweets / caterer', short: 'Bakery', hi: 'Bakery / mithai / cake', icon: 'cake',
    person: ['Customer', 'Customers'], modules: ['today', 'jobs', 'khata', 'todo', 'stock'],
    job: { one: 'Order', many: 'Orders', stages: ['Ordered', 'Baking', 'Ready', 'Delivered'], words: words('cake cakes cupcake cupcakes cookies brownie mithai sweets ladoo laddu order kg pastry') },
    services: [{ name: 'Chocolate cake 1 kg', price: 900 }, { name: 'Cupcakes 6', price: 300 }, { name: 'Mithai 1 kg', price: 600 }],
    examples: ['Kavita ka 1 kg chocolate cake Saturday 900 advance 300', 'Meena ka order ready', 'Priya ka cake de diya', 'Kal maida aur cocoa lana hai'],
    detect: words('bakery baker cake cakes sweets mithai halwai confectionery home baker'),
  },
  {
    id: 'homeservice', name: 'Plumber / electrician / AC / carpenter', short: 'Home services', hi: 'Plumber / electrician', icon: 'hammer',
    person: ['Customer', 'Customers'], modules: ['today', 'bookings', 'jobs', 'khata', 'todo'],
    booking: { one: 'Visit', many: 'Visits', minutes: 60, words: words('visit jaana jana aana service check ghar') },
    job: { one: 'Job', many: 'Jobs', stages: ['Booked', 'Working', 'Done', 'Paid'], words: words('fitting wiring pipe tap leak geyser ac fan installation repair kaam') },
    services: [{ name: 'AC service', price: 600, minutes: 60 }, { name: 'Tap repair', price: 200, minutes: 30 }, { name: 'Fan fitting', price: 250, minutes: 30 }, { name: 'Wiring', price: 1500, minutes: 180 }],
    examples: ['Farah ke ghar Monday 10 baje AC service', 'Anjali ka visit ho gaya', 'Sunita ka 600 baaki likh do', 'Kal 2 tap aur pipe lena hai'],
    detect: words('plumber electrician carpenter ac technician painter mistri handyman service'),
  },
  {
    id: 'fitness', name: 'Gym / yoga / dance studio', short: 'Gym / studio', hi: 'Gym / yoga', icon: 'dumbbell',
    person: ['Member', 'Members'], modules: ['today', 'plans', 'bookings', 'khata', 'todo'],
    plan: { one: 'Membership', many: 'Memberships', unit: 'month' },
    booking: { one: 'Session', many: 'Sessions', minutes: 60, words: words('session training class trial aayega aayegi') },
    services: [{ name: 'Monthly membership', price: 1000 }, { name: 'Personal training', price: 500, minutes: 60 }],
    examples: ['Neha ki membership 1000 har mahine', 'Sunita kal subah 7 baje training session', 'Priya ki membership ka bill', 'kis kis ki fees baaki hai'],
    detect: words('gym yoga fitness dance trainer zumba workout'),
  },
  {
    id: 'other', name: 'Any other business', short: 'My business', hi: 'Koi aur kaam', icon: 'grid',
    person: ['Customer', 'Customers'], modules: ['today', 'jobs', 'bookings', 'plans', 'khata', 'todo', 'stock'],
    services: [],
    examples: ['Rohan 500 udhaar', 'Farah ka order 1200 Friday tak', 'Neha kal 4 baje appointment', 'Kal bank jaana hai'],
    detect: [],
  },
];

export const tradeOf = (id: TradeId | undefined): Trade => TRADES.find((t) => t.id === id) ?? TRADES[0];
export const has = (t: Trade, m: Module) => t.modules.includes(m);

/** "Main ladies parlour chalati hoon" → salon. The trade whose words appear most; null if none. */
export function detectTrade(text: string): TradeId | null {
  const toks = tokenize(text).map((t) => t.n);
  const joined = ' ' + toks.join(' ') + ' ';
  let best: { id: TradeId; score: number } | null = null;
  for (const t of TRADES) {
    let score = 0;
    for (const w of t.detect) {
      const n = tokenize(w).map((x) => x.n).join(' ');
      if (n && joined.includes(' ' + n + ' ')) score += n.includes(' ') ? 2 : 1;
    }
    if (score && (!best || score > best.score)) best = { id: t.id, score };
  }
  return best?.id ?? null;
}

/** The price list entry a sentence names ("facial" → Facial ₹800). Longest name first. */
export function findService(list: Service[], words: string[]): Service | undefined {
  const said = ' ' + words.map(norm).join(' ') + ' ';
  return [...list].sort((a, b) => b.name.length - a.name.length).find((s) => {
    const n = tokenize(s.name).map((x) => x.n).filter((x) => !/^\d/.test(x));
    return n.length > 0 && said.includes(' ' + n.join(' ') + ' ');
  });
}

// ---------------------------------------------------------------- features the owner picks
// The app is one general app. The owner describes the business in their own words; the
// phone suggests which parts to switch on, with the reason, and the owner decides.

export type Feature = 'money' | 'khata' | 'todo' | 'jobs' | 'bookings' | 'plans' | 'stock' | 'brief';

export const FEATURES: { id: Feature; name: string; hi: string; what: string; always?: boolean }[] = [
  { id: 'money', name: "Today's money", hi: 'Aaj ki kamai', what: 'Cash and UPI that came in, today and this week', always: true },
  { id: 'khata', name: 'Khata (udhaar)', hi: 'Udhaar khata', what: 'Who owes what, WhatsApp reminders, UPI QR codes' },
  { id: 'todo', name: 'To-do and reminders', hi: 'Kaam aur yaad', what: 'Tasks with a time, repeats, alerts', always: true },
  { id: 'jobs', name: 'Orders', hi: 'Order', what: 'Work taken in and handed back: stages, due date, advance' },
  { id: 'bookings', name: 'Appointments', hi: 'Appointment', what: 'Bookings by time, clash warning, came or did not come' },
  { id: 'plans', name: 'Regular plans', hi: 'Roz / mahine ka plan', what: 'Daily or monthly service, days off, the monthly bill' },
  { id: 'stock', name: 'Stock and buying list', hi: 'Saman aur kharid', what: 'What to buy, from whom, and what was spent' },
  { id: 'brief', name: 'Day summary and alerts', hi: 'Din ka haal', what: 'The day read aloud, and what needs attention', always: true },
];

const CUES: Record<Exclude<Feature, 'money' | 'todo' | 'brief'>, string> = {
  khata: 'udhaar udhar credit baaki baki khata hisaab regular regulars later baad pay monthly regular customers',
  jobs: 'order orders stitching stitch silai tailor tailoring blouse blouses suit suits advance repair repairing service servicing cake cakes bakery kapde clothes laundry press dry clean ironing catering party bulk making banate banati deliver',
  bookings: 'appointment appointments booking bookings client clients salon parlour parlor class classes visit visits fitting fittings session sessions slot slots patient patients trial demo',
  plans: 'tiffin monthly mahina mahine fees fee membership milk doodh newspaper akhbaar daily roz subscription subscriptions plan plans mess dabba',
  stock: 'stock saman maal supplier suppliers inventory shop dukaan dukan kirana grocery store wholesale buy kharid raw material',
};

export interface Suggestion { feature: Feature; on: boolean; reason: string }

/** Which parts to switch on, from what the owner wrote. Every suggestion says why. */
export function suggest(description: string): { trade: TradeId; suggestions: Suggestion[] } {
  const toks = tokenize(description).map((t) => t.n);
  const joined = ' ' + toks.join(' ') + ' ';
  const trade = detectTrade(description) ?? 'other';
  const t = tradeOf(trade);
  const said = (cues: string) => {
    for (const w of cues.split(' ')) { const n = tokenize(w).map((x) => x.n).join(' '); if (n && joined.includes(` ${n} `)) return w; }
    return null;
  };
  const tradeHas = (f: Feature) => trade !== 'other' && (t.modules as string[]).includes(f);
  const suggestions = FEATURES.map(({ id, always }): Suggestion => {
    if (always) return { feature: id, on: true, reason: 'Useful for every business' };
    const w = said(CUES[id as keyof typeof CUES]);
    if (w) return { feature: id, on: true, reason: `You wrote “${w}”` };
    if (tradeHas(id)) return { feature: id, on: true, reason: `Usual for a ${t.short.toLowerCase()}` };
    if (id === 'khata') return { feature: id, on: true, reason: 'Most small businesses give some credit' };
    return { feature: id, on: false, reason: 'Not mentioned. Switch it on if you need it' };
  });
  return { trade, suggestions };
}

/** The parts that are switched on: the owner's choice, or (older books, samples) the trade's. */
export function featuresOf(p: { trade?: TradeId; features?: Feature[] } | undefined): Feature[] {
  if (p?.features) return p.features;
  const t = tradeOf(p?.trade);
  return ['money', 'todo', 'brief', ...(t.modules.filter((m) => m !== 'today') as Feature[])];
}
export const isOn = (p: { trade?: TradeId; features?: Feature[] } | undefined, f: Feature) => featuresOf(p).includes(f);

/** Settings when a part is on but the trade has none of its own: plain, general words. */
const ALL_JOB_WORDS = [...new Set(TRADES.flatMap((t) => t.job?.words ?? []).filter((w) => !['phone', 'call', 'service', 'kaam', 'fan', 'tv'].includes(w)))];
const ALL_BOOKING_WORDS = [...new Set(TRADES.flatMap((t) => t.booking?.words ?? []).filter((w) => !['jaana', 'jana', 'aana', 'ghar', 'check', 'service'].includes(w)))];
export function jobCfg(t: Trade): NonNullable<Trade['job']> {
  return t.job ?? { one: 'Order', many: 'Orders', stages: STAGES, words: ALL_JOB_WORDS };
}
export function bookingCfg(t: Trade): NonNullable<Trade['booking']> {
  return t.booking ?? { one: 'Appointment', many: 'Appointments', minutes: 30, words: ALL_BOOKING_WORDS };
}
export function planCfg(t: Trade): NonNullable<Trade['plan']> {
  return t.plan ?? { one: 'Plan', many: 'Regular plans', unit: 'day' };
}

/** Everything a screen needs to know about what is switched on, with the words to use. */
export function layoutOf(p: { trade?: TradeId; features?: Feature[]; stages?: string[] } | undefined) {
  const trade = tradeOf(p?.trade);
  const on = (f: Feature) => isOn(p, f);
  const job = on('jobs') ? { ...jobCfg(trade), stages: p?.stages?.length ? p.stages : jobCfg(trade).stages } : undefined;
  return { trade, on, job, booking: on('bookings') ? bookingCfg(trade) : undefined, plan: on('plans') ? planCfg(trade) : undefined };
}

/** Example sentences for the parts that are switched on (a known trade's own, else general ones). */
export function examplesFor(p: Parameters<typeof featuresOf>[0]): string[] {
  const t = tradeOf(p?.trade);
  if (t.id !== 'other' && !p?.features) return t.examples;
  const on = featuresOf(p);
  const general: [Feature, string][] = [
    ['khata', 'Rohan 500 udhaar'], ['khata', 'Rohan ne 200 diye'], ['jobs', 'Farah ka order 1200 Friday tak advance 500'], ['jobs', 'Meena ka order ready'],
    ['bookings', 'Neha kal 4 baje appointment'], ['plans', 'Neha roz tiffin 90 rupay'], ['plans', 'Neha ki fees 1500 har mahine'], ['todo', 'Kal 11 baje bank jaana hai'],
    ['stock', 'Kal 5 kg cheeni lani hai'], ['khata', 'kis kis ke paise baaki hain'], ['brief', 'aaj kya hai'],
  ];
  const own = t.id !== 'other' ? t.examples : [];
  return [...new Set([...own, ...general.filter(([f]) => on.includes(f)).map(([, e]) => e)])].slice(0, 6);
}
