// What Gemini is asked, and what is made of its answer. Gemini only hears and sorts: its answer is turned into one of
// the app's own plain sentences, and the app's rules then match the customer, work out the money, and ask for a yes.
// Anything that does not fit goes through as the words that were heard.
import { planState } from './tiffin';
import { joinedSums } from './tidy';
import { ShopData } from './types';

const MEALS = ['breakfast', 'lunch', 'dinner'] as const;
const TYPES = ['pause', 'resume', 'new_plan', 'end_plan', 'switch_meal', 'renew', 'extra_meals', 'weekly_off', 'price', 'delivered', 'missed', 'cooking', 'ready', 'sent_out',
  'kitchen_closed', 'payment', 'charge', 'balance', 'dues', 'earnings', 'count', 'preference', 'diet', 'reminder', 'other'] as const;
export interface Act {
  type: typeof TYPES[number]; names?: string[]; everyone?: boolean; except?: string[]; meals?: typeof MEALS[number][]; from?: string; to?: string; weekdays?: string[];
  amount?: number; mode?: 'cash' | 'upi' | 'card'; qty?: number; text?: string; time?: string;
}
export interface Understood { transcript: string; actions: Act[] }

const str = (description: string) => ({ type: 'string', description }), list = (items: object, description: string) => ({ type: 'array', items, description });
export const SCHEMA = {
  type: 'object', required: ['transcript', 'actions'],
  properties: {
    transcript: str('Exactly what was said, in Roman letters (Hinglish), numbers as digits. Empty if there is no speech.'),
    actions: list({
      type: 'object', required: ['type'],
      properties: {
        type: { type: 'string', enum: TYPES }, names: list({ type: 'string' }, 'Customers it is about'), everyone: { type: 'boolean' }, except: list({ type: 'string' }, 'With everyone: who is left out'),
        meals: list({ type: 'string', enum: MEALS }, 'Only the meals that were said'), from: str('First day, YYYY-MM-DD'), to: str('Last day INCLUDED, YYYY-MM-DD'),
        weekdays: list({ type: 'string', enum: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] }, 'The days of a plan or of a weekly day off'),
        amount: { type: 'number', description: 'Rupees' }, mode: { type: 'string', enum: ['cash', 'upi', 'card'] }, qty: { type: 'integer' }, text: str('What it was for, the food wish, or the task'), time: str('24 hour HH:MM'),
      },
    }, 'One for each separate thing to do'),
  },
};

const p2 = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;

/** The instructions. Only names, nicknames and plans are sent: no phone numbers, addresses or balances. */
export function promptFor(d: Pick<ShopData, 'customers' | 'subscriptions'>, now: Date, question?: string): string {
  const days = Array.from({ length: 15 }, (_, i) => { const x = new Date(now); x.setDate(x.getDate() + i); return `${iso(x)} ${x.toLocaleDateString('en-GB', { weekday: 'long' })}${['=aaj/today', '=kal/tomorrow', '=parso'][i] ?? ''}`; });
  const people = d.customers.slice(0, 300).map((c) => {
    const plans = d.subscriptions.filter((s) => s.customerId === c.id && s.meal && !s.once && planState(s, +now) !== 'ended').map((s) => `${s.meal}${planState(s, +now) === 'paused' ? ' (paused now)' : ''}`);
    return `- ${c.name}${c.aliases.length ? ` (also ${c.aliases.join(', ')})` : ''}: ${plans.join(', ') || 'no plan'}`;
  });
  return `You hear the owner of a small Indian home tiffin business, speaking Hindi, Hinglish, Indian English or another Indian language, often with noise. Write down what was said and sort it into actions. Never invent anything.

Dates: ${days.join('; ')}. Time now ${p2(now.getHours())}:${p2(now.getMinutes())}.
Customers and their plans:
${people.join('\n') || '(none yet)'}

Names: if a name sounds like one customer in the list, write that customer's full name as it is in the list. If it fits two of them, write only the part that was said. A name that is not in the list stays as it was heard.
Food words are not names: khana / khaana / "khan" after a food, meal or time word, or before dena, bhejna, banana, chahiye, pahuncha, mat, is FOOD ("Farah ka khana", "raat ka khana", "veg khana"). Khan is a surname only right after a first name ("Farah Khan ka khana") or as "Khan ji / sahab / madam". In the same way roti, dal, chawal, sabzi, dabba, tiffin, din, raat, kal, bees, sau are never people.
New customers are common, so a name you do not know is still a name: whoever comes before "ko / ka / ke liye ... khana, tiffin, lunch" is a person ("kal se Soma ko har din khana dena hai" = new_plan for Soma). Soma, Mangal, Ravi, Shani, Budh without "vaar" before ko/ka are people, not weekdays; a start day ("kal se") together with "har din / roz" leaves no room for a weekday. Never write a filler word (bas, haan, accha, time) as a name.
Hearing: dabba, dabbe, khana, meal and tiffin all mean a tiffin. do = 2 or "give": decide from the sentence. dopahar = lunch, raat/shaam = dinner, subah/nashta = breakfast. thodi zyada = extra, kam = less.
${question ? `The app has just asked: "${question}". What you hear is probably the answer, a correction or yes/no: the transcript matters most: write only the words said, a name as a name, a phone number and prices as digits. Never turn unclear sound into "haan". Usual answers: breakfast, lunch, dinner, teeno, dono; "har din" or "roz" (every day), weekday names: write them exactly like that.\n` : ''}
Actions:
- pause: no tiffin for some days (away, out of town, guest elsewhere, office closed, "nahi chahiye kal"). from = first day without food, to = last day without food. "Back on Friday" means to = Thursday. "5 days from tomorrow" = 5 days counted from tomorrow. Leave from or to out if it was not said. Days that are not next to each other are separate actions.
- resume: starts again after a pause; from = first day with food.
- new_plan: a person starts a plan or adds a meal: meals, from, amount = price per meal, weekdays = the days said; "har din / roz / daily / every day" = all seven weekdays; leave it out if no days were said.
- end_plan: stops for good ("band kar do, ab se nahi", "ab se sirf dopahar ka" ends the dinner plan of somebody who has both). switch_meal: changes from one meal to another; meals = only the new one, from.
- renew: the plan goes on for another period. weekly_off: no tiffin on this weekday every week.
- extra_meals: qty = how many MORE than normal on that day. "Send dinner for 3 people" to somebody who normally gets 1 is qty 2. from = the day.
- delivered, missed (did not arrive), cooking ("ban raha hai", being made NOW), ready ("ban gaya", "pack ho gaya", "taiyar"), sent_out ("nikal gaya"): today's meals. Give names when people were named. "Everybody got lunch, only Rohit is left" = delivered, everyone, except Rohit.
- kitchen_closed: nobody gets food on those days.
- payment: a customer PAID the owner (diye, de diye, aaye, jama). A question ("diye kya?", "kya … diye", "kab diye"), a promise ("dega") or "nahi diye" is NOT a payment or delivery: use balance or other.
- Spoken amounts: dhai / adhai sau = 250, dedh sau = 150, dedh hazaar = 1500, saadhe teen sau = 350, sawa sau = 125, paune do sau = 175. charge: a customer owes more (udhaar, khaate mein likho); text = for what. mode only if cash, UPI, online or card was said.
- price: new price per meal. preference: how they like their food; text in short English ("no onion", "less spicy", "no spicy"). diet: veg, non-veg or Jain, text = which, weekdays if only on some days.
- balance: one customer's account. dues: who has not paid. earnings: money earned or received. count: how many tiffins, or for whom; from = the day.
- reminder: a task for the owner; text without the date, from, time.
- other: anything else, or if you are not sure. Talk that changes nothing is "other".`;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const HI_DAYS: Record<string, string> = { Sunday: 'ravivaar', Monday: 'somvaar', Tuesday: 'mangalvaar', Wednesday: 'budhvaar', Thursday: 'guruvaar', Friday: 'shukravaar', Saturday: 'shanivaar' };
const and = (x: string[]) => (x.length > 1 ? `${x.slice(0, -1).join(', ')} aur ${x[x.length - 1]}` : x[0] ?? '');
function dayOf(s: string | undefined, now: Date): string | undefined {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s ?? '');
  if (!m) return undefined;
  const at = new Date(+m[1], +m[2] - 1, +m[3]), away = Math.round((+at - new Date(now).setHours(0, 0, 0, 0)) / 86400000);
  return at.getDate() !== +m[3] || away < -7 || away > 360 ? undefined : away === 0 ? 'aaj' : away === 1 ? 'kal' : `${at.getDate()} ${MONTHS[at.getMonth()]}`;
}

/** One action as sentences the rules know for certain; null when something needed is missing. */
export function sentencesOf(a: Act, now: Date): string[] | null {
  const names = (a.names ?? []).map((n) => n.trim()).filter(Boolean), meals = (a.meals ?? []).filter((m) => MEALS.includes(m)), meal = and(meals);
  const from = dayOf(a.from, now), to = dayOf(a.to, now), amount = Number.isFinite(a.amount) && a.amount! > 0 ? a.amount : undefined;
  if ((a.from && !from) || (a.to && !to) || (a.from && a.to && a.to < a.from)) return null;
  const each = (f: (n: string) => string | null): string[] | null => { const out = names.map(f); return out.length && out.every(Boolean) ? (out as string[]) : null; };
  const food = meal || 'tiffin', done = (x: string) => (a.everyone ? [`sabka ${food} ${x}${a.except?.length ? ` ${and(a.except)} ko chhod kar` : ''}`] : names.length ? [`${and(names)} ka ${food} ${x}`] : null);
  switch (a.type) {
    case 'pause': return a.everyone ? null : each((n) => (!from ? `${n} ka ${food} pause kar do` : !to ? `${n} ka ${food} ${from} se pause karo` : from === to ? `${n} ko ${from} ${meal ? `${meal} ` : 'tiffin '}nahi chahiye` : `${n} ka ${food} pause karo ${from} se ${to} tak`));
    case 'resume': return each((n) => `${n} ka ${food} ${from ?? 'aaj'} se shuru karo`);
    case 'new_plan': return each((n) => `${n} ko ${from ? `${from} se ` : ''}${a.weekdays?.length && a.weekdays.length < 7 ? `sirf ${and(a.weekdays.map((w) => HI_DAYS[w] ?? w))} ` : a.weekdays?.length ? 'har din ' : ''}${food} do${amount ? `, ${amount} rupees per meal` : ''}`);
    case 'end_plan': return each((n) => `${n} ka ${meal ? `${meal} ` : ''}plan khatam karo${from && from !== 'aaj' ? ` ${from} se` : ''}`);
    case 'switch_meal': return meals.length === 1 ? each((n) => `${n} ${from ?? 'kal'} se sirf ${meal} lega, ${meals[0] === 'dinner' ? 'lunch' : 'dinner'} band kar do`) : null;
    case 'renew': return each((n) => `${n} ka ${meal ? `${meal} ` : ''}plan renew kar do`);
    case 'weekly_off': return a.weekdays?.length ? each((n) => `${n} ko har ${and(a.weekdays!.map((w) => HI_DAYS[w] ?? w))} ${food} nahi chahiye`) : null;
    case 'extra_meals': return a.qty && a.qty > 0 ? each((n) => `${n} ko ${from ?? 'aaj'} ${a.qty} extra ${food} bhejna hai`) : null;
    case 'price': return amount ? each((n) => `${n} ka ${meal ? `${meal} ` : ''}rate ${amount} kar do`) : null;
    case 'delivered': return done('deliver ho gaya');
    case 'missed': return a.everyone ? null : done('nahi pahuncha');
    case 'cooking': return names.length ? null : meal ? [`${meal} ban raha hai`] : null;
    case 'ready': return names.length ? done('taiyar hai') : meal ? [`${meal} taiyar hai`] : null;
    case 'sent_out': return names.length ? done('nikal gaya') : meal ? [`${meal} nikal gaya`] : null;
    case 'kitchen_closed': return from ? [!to || to === from ? `${from} sabki chhutti hai` : `${from} se ${to} tak sabki chhutti hai`] : null;
    case 'payment': return amount && names.length === 1 ? [`${names[0]} ne ${amount} diye${a.mode === 'upi' ? ' UPI se' : a.mode ? ` ${a.mode}` : ''}`] : null;
    case 'charge': return amount ? each((n) => `${n} ke khaate mein ${amount} likho${a.text ? `, ${a.text}` : ''}`) : null;
    case 'balance': return each((n) => `${n} ka hisaab`);
    case 'dues': return names.length ? each((n) => `${n} ka hisaab`) : ['kis kis ke paise baaki hain'];
    case 'count': return names.length ? null : [`${from ?? 'aaj'} kitne tiffin banane hain`];
    case 'preference': return a.text ? each((n) => `${n} ko ${a.text}`) : null;
    default: return null; // earnings, diet, reminder and other: the rules read the words themselves
  }
}

const SAVES = new Set<Act['type']>(['payment', 'charge', 'delivered', 'missed', 'ready', 'sent_out', 'cooking']);
/** A question, a promise, an "if" or a "not yet": no fact, whatever it was sorted as. The rules read the words themselves. */
const NO_FACT = /\bkya\b|\?|\bkab\b|\b(?:agar|shayad|maybe|did|has|have)\b|\b(?:deg[ai]|denge|dene (?:ka|ki|wal\w*)|len[ae] (?:hai|hain|baaki|baki))\b|\bko (?:bol\w*|bata\w*|keh\w*)\b/i;
const NOT_PAID = /\b(?:nahi|nahin|not|never|hasn'?t|didn'?t)\b/i, EVERY = /\b(?:har|every|weekly|hamesha|hafte mein|roz|sundays|mondays|tuesdays|wednesdays|thursdays|fridays|saturdays)\b/i, OPEN = /\b(?:se|from|till|until|tak|jab)\b/i;
/** Sorted as something the words do not say. */
function misread(a: Act, said: string): boolean {
  if (SAVES.has(a.type) && (NO_FACT.test(said) || (a.type === 'payment' && NOT_PAID.test(said)))) return true;
  if (a.type === 'weekly_off' && !EVERY.test(said)) return true; // "somvaar se budhvaar tak" is once, not every week
  return a.type === 'pause' && !!a.from && !a.to && !OPEN.test(said);  // "kal" is one day
}

/** What the rules are given: their own sentences, or the words that were heard if any part does not fit. */
export function toSentences(u: Understood, now: Date, answering = false): string[] {
  const heard = u.transcript.trim(), said = joinedSums(heard);
  if (!said) return [];
  if (said !== heard && !answering) return [said]; // its amount was read wrongly too: the rules read it again
  if (answering || !u.actions.length || u.actions.length > 8) return [said];
  if (u.actions.length === 1 && misread(u.actions[0], said)) return [said];
  if (u.actions.length > 1 && u.actions.some((a) => a.type === 'payment' && misread(a, said))) return [said];
  const out = u.actions.map((a) => (u.actions.length === 1 || a.type !== 'other' ? sentencesOf(a, now) : []));
  return out.some((x) => !x) || !out.flat().length ? [said] : (out.flat() as string[]);
}

/** Checks the shape of the answer: it comes from outside. */
export function parseUnderstood(raw: string): Understood | null {
  try {
    const d = JSON.parse(raw) as Understood, text = (x: unknown) => (typeof x === 'string' ? x.replace(/[\n|#]/g, ' ').slice(0, 120) : undefined), texts = (x: unknown) => (Array.isArray(x) ? x.map(text).filter((y): y is string => !!y).slice(0, 20) : undefined);
    if (typeof d?.transcript !== 'string' || !Array.isArray(d.actions)) return null;
    return { transcript: d.transcript.slice(0, 600), actions: d.actions.filter((a) => TYPES.includes(a?.type)).map((a) => ({
      type: a.type, names: texts(a.names), everyone: a.everyone === true, except: texts(a.except), meals: texts(a.meals) as Act['meals'], from: text(a.from), to: text(a.to), weekdays: texts(a.weekdays),
      amount: typeof a.amount === 'number' ? a.amount : undefined, mode: a.mode, qty: Number.isInteger(a.qty) ? a.qty : undefined, text: text(a.text), time: text(a.time),
    })) };
  } catch { return null; }
}
