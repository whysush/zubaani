// A new customer, question by question, by voice or by touch. The form on the screen and the answer that is heard fill
// the same fields, so the owner always sees what has been written. One sentence may answer several questions; anything
// but the name and the meals can be skipped; nothing is saved before the yes at the end.
import { daysFor, DAY_NAME, dayList, dietText } from './diet';
import { Effect, EngineState, Reply, Result } from './engine';
import { commonName, figures } from './intent';
import { newId } from './ledger';
import { normalizeName } from './match';
import { formatINR } from './numbers';
import { titleCase } from './text';
import { addDays, dateText, dayStart, daysText, itemFor, Meal, MEALS, MEAL_NAME } from './tiffin';
import { asDays, asMeals } from './tiffinWords';
import { menuRates } from './menu';
import { countChanges, mealPrices, MEAL_WORDS, plain, planDays, priceIn, TRADE_WORD, WEEKDAYS, whenIn, EVERYDAY } from './tiffinTalk';
import { Customer, Source } from './types';
import { done, say, WorkCtx, yesNo } from './work';

export type Step = 'name' | 'diet' | 'special' | 'fastFood' | 'meals' | 'days' | 'start' | 'price' | 'address' | 'phone' | 'check';
export interface IntakeDraft {
  name?: string; phone?: string; flat?: string; building?: string; landmark?: string;
  diet?: Customer['diet']; vegDays?: number[]; fastDays?: number[]; fastFood?: Customer['fastFood']; prefs?: string[];
  meals?: Meal[]; days?: number[]; start?: number; until?: number; qty?: number; rates?: Partial<Record<Meal, number>>; terms?: 'daily' | 'weekly' | 'monthly';
}
export interface Intake { at: Step; d: IntakeDraft; asked: Step[]; back?: boolean }
export const STEPS: Step[] = ['name', 'diet', 'special', 'fastFood', 'meals', 'days', 'start', 'address', 'phone', 'price', 'check'];

const ASK: Record<Exclude<Step, 'check'>, (n: string) => [string, string]> = {
  name: () => ['What is the customer’s name?', 'Customer ka naam kya hai?'],
  diet: (n) => [`${n}: veg, non-veg or Jain?`, `${n}: veg, non-veg ya Jain?`],
  special: (n) => [`Any days ${n} eats only veg, or keeps upvaas?`, `${n} kis din sirf veg khate hain, ya upvaas rakhte hain?`],
  fastFood: () => ['On upvaas days: no tiffin, or fasting food?', 'Upvaas ke din: tiffin nahi, ya upvaas ka khana?'],
  meals: (n) => [`Which meals does ${n} need?`, `${n} ko kaun kaun sa khana chahiye?`],
  days: () => ['On which days?', 'Kaun kaun se din?'],
  start: () => ['Starting when?', 'Kab se shuru karna hai?'],
  price: () => ['What does each meal cost?', 'Ek ek tiffin kitne ka?'],
  address: (n) => [`Where does ${n} live?`, `${n} ka address kya hai?`],
  phone: (n) => [`Type ${n}’s phone number.`, `${n} ka phone number type karein.`],
};
const needs = (d: IntakeDraft, s: Step): boolean =>
  s === 'name' ? !d.name : s === 'diet' ? !d.diet : s === 'special' ? !d.vegDays && !d.fastDays : s === 'fastFood' ? !!d.fastDays?.length && !d.fastFood : s === 'meals' ? !d.meals?.length
    : s === 'days' ? !d.days : s === 'start' ? !d.start : s === 'price' ? false /* from the meal plans: asked only when no plan has the meal, see show() */ : s === 'address' ? !d.flat && !d.building : s === 'phone' ? !d.phone : true;
/** Enough to save: a name and a meal. */
export const enough = (d: IntakeDraft) => !!d.name && !!d.meals?.length;

// ---------------------------------------------------------------- understanding an answer

const FAST = /\b(?:upva?a?s\w*|upavas\w*|vrat\w*|brat|fast\w*|roza|ekadashi|faral|falahar)\b/, VEG = /\b(?:veg|vej|vegetarian|shakahar\w*|sakahar\w*|sada)\b/, NONVEG = /\b(?:non ?ve[gj]\w*|nonve[gj]\w*|mansahar\w*|masahar\w*|chicken|mutton|egg|anda|fish|machhi)\b/, JAIN = /\bjain\b/;
export const NOFOOD = /\b(?:no (?:tif+in|food|meal)|(?:tif+in|khana|kuch) (?:nahi|nahin|mat|band)|nahi (?:chahiye|bhejna|lenge|lega|legi)|mat bhejna|chhut+i)\b/, FASTFOOD = /\b(?:(?:upvas|upavas|vrat|fast\w*|falahar\w*|faral) (?:ka |wala |ki )?(?:khana|food|tif+in|thali|meal)|sabudana|falahar\w*|faral|fasting)\b/;

/** "veg on Tuesday and Saturday, upvaas on Thursday": each day goes with the nearest word that says what it is. */
export function specialDays(t: string): { veg?: number[]; fast?: number[] } {
  const marks = [...t.matchAll(new RegExp(`${FAST.source}|${NONVEG.source}|${VEG.source}`, 'g'))].map((m) => ({ at: m.index!, k: FAST.test(m[0]) ? 'fast' as const : NONVEG.test(m[0]) ? 'non' as const : 'veg' as const })).filter((m) => m.k !== 'non');
  if (!marks.length) return {};
  const days = WEEKDAYS.flatMap(([re, d]) => [...t.matchAll(new RegExp(re.source, 'g'))].map((m) => ({ at: m.index!, d }))).sort((a, b) => a.at - b.at), out: { veg?: number[]; fast?: number[] } = {};
  const firstWord = days.length && marks[0].at < days[0].at; // "upvaas Monday ko": the word comes first
  for (const x of days) {
    const before = marks.filter((m) => m.at < x.at).pop(), next = marks.find((m) => m.at > x.at), m = firstWord ? before ?? next : next ?? before;
    if (m) (out[m.k as 'veg' | 'fast'] ??= []).push(x.d);
  }
  return out;
}
export function dietIn(t: string): Customer['diet'] {
  return JAIN.test(t) ? 'jain' : NONVEG.test(t) && !/\b(?:non ?veg|nonveg) (?:nahi|nahin|mat)\b/.test(t) ? 'nonveg' : VEG.test(t) || NONVEG.test(t) ? 'veg' : undefined;
}
// made on first use: this file and tiffinTalk load each other
let refused: RegExp[] | undefined;
const without = () => { if (refused) return refused; const MEAL = MEALS.map((m) => MEAL_WORDS[m].source).join('|'), LINK = '(?: (?:ka|ki|ke|khana|aur|and|or|ya|bhi))*';
return (refused = [new RegExp(`(?:(?:${MEAL})${LINK} )+(?:nahi|nahin|mat|chhod\\w*|chod\\w*|ke bina|ke siva\\w*|band)\\b`), new RegExp(`\\b(?:no|not|without|except|bina) (?:${MEAL})`)]); };
/** The meals of a plan. `asked`: the question was "which meals?", so half-heard words count too. `have` is what is already noted. */
function mealsIn(said: string, asked = false, have: Meal[] = []): Meal[] | undefined {
  let t = asked ? asMeals(said) : said; const out: Meal[] = [], named = (x: string) => MEALS.filter((m) => MEAL_WORDS[m].test(x));
  // "breakfast nahi, lunch aur dinner": the first is not wanted
  for (const re of without()) { const w = re.exec(t); if (!w) continue;
    const all = named(w[0]), rest = t.replace(w[0], ' ');
    // "lunch aur dinner breakfast nahi" (no comma is heard): if nothing would be left, only the last one is refused
    if (all.length > 1 && !named(rest).length) { const last = all.map((m) => ({ m, at: w[0].search(MEAL_WORDS[m]) })).sort((a, b) => b.at - a.at)[0]; out.push(last.m); t = t.slice(0, w.index + last.at) + t.slice(w.index + w[0].length); } else { out.push(...all); t = rest; }
  }
  const left = (m: Meal[]) => { const x = m.filter((y) => !out.includes(y)); return x.length ? x : undefined; };
  if (/\b(?:tino|tinon|3|three|all) ?(?:time|meals?|khana|waqt)?\b(?! (?:days|seven|week))/.test(t) && !/\d\d/.test(t)) return left([...MEALS]);
  const m = named(t); if (m.length) return m;
  if (/\b(?:dono|donon|both|do time|2 time|2)\b/.test(t) && (asked || !/\b2\b(?! time)/.test(t))) return ['lunch', 'dinner'];
  if (asked && /^ (?:(?:haan|ji) )?(?:sab|sabhi|sare|sab kuch|everything)(?: (?:chahiye|dena|de do|hai|khana|time|ke sab|meals?))* $/.test(t)) return [...MEALS];
  return out.length && have.length ? left(have) : out.length === 1 && out[0] === 'breakfast' ? ['lunch', 'dinner'] : undefined;
}
function weekIn(said: string): number[] | undefined {
  const t = asDays(said);
  const named = WEEKDAYS.filter(([re]) => re.test(t)).map(([, d]) => d);
  if (/\b(?:chhod\w*|chod\w*|except|siva\w*|nahi|nahin|not|but)\b/.test(t) && named.length) return [0, 1, 2, 3, 4, 5, 6].filter((d) => !named.includes(d));
  const range = planDays(t); if (range) return range;
  if (named.length) return named;
  if (/\b(?:weekend)\b/.test(t)) return [6, 0];
  return /\b(?:roz\w*|daily|every ?day|all|sab|sabhi|sare|saton|7|seven|har (?:din|roz)|pura (?:hafta|week))\b/.test(t) ? [0, 1, 2, 3, 4, 5, 6] : undefined;
}
export function addressIn(text: string): Pick<IntakeDraft, 'flat' | 'building' | 'landmark'> {
  let s = figures(text).replace(/[,;।]/g, ' ').replace(/\b(?:unka|uska|unki|address|pata|likho|likh do|hai|hain|rehte|rehti|rehta|rahte|rahti|rahta|is|lives?|at|mein|me|ghar ka)\b/gi, ' ').replace(/\s+/g, ' ').trim();
  const near = /\b(?:near|opposite|behind) (.+)$/i.exec(s) ?? /^(.*?)((?:\S+ ){1,3})ke (?:paas|pas|samne|saamne|piche|peeche)$/i.exec(s);
  const landmark = near ? titleCase((near[2] ?? near[1]).trim()) : undefined;
  if (near) s = near[2] ? near[1].trim() : s.slice(0, near.index).trim();
  const flat = /\b(?:(?:flat|house|room|makan|ghar)(?: (?:number|no|nambar))? )?([a-z]{1,2}[- ]?\d{1,4}|\d{1,4}[a-z]?)\b/i.exec(s);
  if (flat) s = `${s.slice(0, flat.index)} ${s.slice(flat.index + flat[0].length)}`.replace(/\s+/g, ' ').trim();
  return { flat: flat?.[1].toUpperCase().replace(/^([A-Z]+)[ -]?(\d)/, '$1-$2'), building: s ? titleCase(s) : undefined, landmark };
}
function ratesIn(t: string, meals: Meal[]): IntakeDraft['rates'] {
  const each = mealPrices(t, meals); if (each) return each;
  const p = priceIn(t); return p && meals.length ? Object.fromEntries(meals.map((m) => [m, p.month ? Math.round(p.rate / 30) : p.rate])) : undefined;
}
const termsIn = (t: string) => (/\b(?:mahin\w*|month\w*)\b/.test(t) ? 'monthly' as const : /\b(?:haft\w*|week\w*)\b/.test(t) ? 'weekly' as const : /\b(?:roz\w*|daily|har din|every day)\b/.test(t) ? 'daily' as const : undefined);
const nameFrom = (text: string) => {
  const w = text.replace(/[,.!?।]/g, ' ').split(/\s+/).filter((x) => x && !/^(?:na+m|name|is|hai|hain|uska|unka|ka|ki|ke|ko|customer|grahak|naya|nayi|new|add|karo|likho|ji|mera|the|his|her|my|it'?s|called)$/i.test(x) && !/\d/.test(x));
  return w.length && w.length <= 4 && !w.every((x) => TRADE_WORD(plain(x).trim())) ? w.map((x) => commonName(x) ?? titleCase(x)).join(' ') : undefined;
};

/** "Rahul Jain" at the end of a sentence is a surname; "Kavita Joshi jain hai" is what she eats. */
export const surname = (text: string) => /[\p{L}\p{M}]+ jain[ .!]*$/iu.test(text) && !/\bhai\b.*jain[ .!]*$/i.test(text);
const EATS = /\b(?:non ?veg\w*|veg\w*|jain|shakahari|khata|khati|khate|khana)\b/gi;
export const noDiet = (text: string) => (surname(text) ? text : text.replace(EATS, ' '));
const HOUSE = /\b(?:flat|ghar|house|room|makan|address)\b/i;

/** Everything a sentence says about the customer; the question on the screen is heard first. */
function learn(d: IntakeDraft, at: Step, text: string, ctx: WorkCtx, now: number): IntakeDraft | null {
  const t = plain(figures(text)), next = { ...d }; let got = false;
  const put = (x: Partial<IntakeDraft>) => { const keys = (Object.keys(x) as (keyof IntakeDraft)[]).filter((k) => x[k] !== undefined); if (keys.length) { got = true; for (const k of keys) (next as Record<string, unknown>)[k] = x[k]; } };
  const no = /^ (?:(?:nahi|nahin|no|none|koi|kuch|aisa|din|any|nothing|special|roz|same|sab|ek jaisa|upvas|vrat|fast|bhi|ji|hai|rakht[aei]|rakhte|karti|karta|doesn't|does|keep|fasting|days?) ?)+$/.test(t) && /\b(?:nahi|nahin|no|none|nothing|same|sab|roz|doesn't)\b/.test(t);
  const sp = specialDays(t), digits = t.replace(/(?:\+|\b)91(?=\s?[6-9])/, '').replace(/\D/g, '');
  if (at === 'name') { // "Joginder ghar 607": the address after the name goes in its own field
    const f = figures(text), cut = HOUSE.exec(f), a = cut && cut.index > 0 ? addressIn(f.slice(cut.index)) : null;
    put({ name: nameFrom(noDiet(a ? f.slice(0, cut!.index) : text)), ...(a && (a.flat || a.building) ? a : {}) });
  }
  if (at === 'address') { const a = addressIn(text); if (a.flat || a.building || a.landmark) { put({ flat: undefined, building: a.building ?? a.landmark, ...a }); return next; } }
  if (at === 'phone' || /\b[6-9]\d{9}\b/.test(digits)) { if (/^[6-9]\d{9}$/.test(digits)) { put({ phone: digits }); if (at === 'phone') return next; } else if (at === 'phone') return null; }
  if (at === 'special') { if (no) { put({ vegDays: [], fastDays: [] }); return next; } if (!sp.veg && !sp.fast) { const w = WEEKDAYS.filter(([re]) => re.test(t)).map(([, x]) => x); if (w.length) put(d.diet === 'nonveg' ? { vegDays: w, fastDays: [] } : { fastDays: w, vegDays: [] }); } }
  if (sp.veg || sp.fast) put({ vegDays: sp.veg ?? d.vegDays ?? [], fastDays: sp.fast ?? d.fastDays ?? [], diet: d.diet ?? (sp.veg ? 'nonveg' : undefined) });
  else if (at !== 'fastFood' && !(at === 'name' && surname(text))) put({ diet: dietIn(t) });
  if (at === 'fastFood' || (next.fastDays?.length && !next.fastFood)) put({ fastFood: FASTFOOD.test(t) || (at === 'fastFood' && /\b(?:upvas|vrat|khana|food|haan|han|yes|bhej\w*)\b/.test(t) && !NOFOOD.test(t)) ? 'fasting' : NOFOOD.test(t) || (at === 'fastFood' && /\b(?:nahi|no|none|band)\b/.test(t)) ? 'none' : undefined });
  if (at === 'name' && next.name && !MEALS.some((m) => MEAL_WORDS[m].test(t))) return got ? next : null;
  // ("teen" in an answer about days is no word about meals)
  // "lunch ka 90 kar do" on the last look is about its price, not about which meals
  const asPrice = at === 'check' && !!priceIn(t) && !!d.meals?.length && MEALS.every((m) => !MEAL_WORDS[m].test(t) || d.meals!.includes(m));
  if (at !== 'price' && !asPrice && (at !== 'days' || MEALS.some((m) => MEAL_WORDS[m].test(t)))) put({ meals: mealsIn(t, at === 'meals', next.meals) });
  if (at === 'days' || (!sp.veg && !sp.fast && at !== 'start' && at !== 'special' && at !== 'price' && planDays(t))) put({ days: weekIn(t) });
  // "har din chahiye khana" answers "which days?", whenever it is said (with the price, "roz" is how they pay)
  if (at !== 'price' && at !== 'special' && at !== 'name' && !next.days && !planDays(t) && EVERYDAY.test(t) && !/\b(?:nahi|nahin|no|not|mat)\b/.test(t)) put({ days: [0, 1, 2, 3, 4, 5, 6] });
  else if (at === 'days' && !planDays(t) && EVERYDAY.test(t)) put({ days: [0, 1, 2, 3, 4, 5, 6] });
  if (at === 'start') { const w = whenIn(t, now); put({ start: w.from !== undefined ? Math.max(w.from, dayStart(now)) : undefined }); }
  if (at === 'price' || (next.meals?.length && priceIn(t) && at !== 'days' && at !== 'start')) { const r = ratesIn(t, next.meals ?? []); if (r) put({ rates: { ...next.rates, ...r } }); }
  if (at === 'price') { put({ terms: termsIn(t.replace(/\b(?:per|ek|each) (?:meal|tiffin)\b/g, '')) }); if (/\b(?:haan|han|yes|ok|thik|sahi|wahi|usual)\b/.test(t)) got = true; }
  return got ? next : null;
}

// ---------------------------------------------------------------- the steps

/** The price of each meal: what was said for this customer, else the owner's meal plan. A meal without one is not there. */
const usualRates = (d: IntakeDraft, ctx: WorkCtx) => { const menu = menuRates(ctx.profile, d.diet, d.meals ?? []).rates; return Object.fromEntries((d.meals ?? []).map((m) => [m, d.rates?.[m] ?? menu[m]]).filter(([, r]) => r)) as Partial<Record<Meal, number>>; };
const unpriced = (d: IntakeDraft, ctx: WorkCtx) => { const r = usualRates(d, ctx); return !!d.meals?.some((m) => !r[m]); };

function effectsOf(d: IntakeDraft, ctx: WorkCtx, now: number, source: Source): { effects: Effect[]; ids: string[] } {
  const id = newId('c'), eats = { diet: d.diet, vegDays: d.diet === 'nonveg' && d.vegDays?.length ? d.vegDays : undefined, fastDays: d.fastDays?.length ? d.fastDays : undefined, fastFood: d.fastDays?.length ? d.fastFood ?? 'none' as const : undefined };
  const days = daysFor(d.days && d.days.length < 7 ? d.days : undefined, eats), start = d.start ?? addDays(now, 1), rates = usualRates(d, ctx), ids: string[] = [];
  const effects: Effect[] = [{ type: 'customer', customer: { id, name: d.name!, aliases: [], phone: d.phone, flat: d.flat, building: d.building, landmark: d.landmark, prefs: d.prefs?.length ? d.prefs : undefined, ...eats, createdAt: now } }];
  for (const meal of d.meals ?? []) { const ch = newId('u'); ids.push(ch); effects.push({ type: 'subscription', next: { id: newId('sub'), customerId: id, item: itemFor(meal), meal, schedule: '', repeat: days ? 'weekly' : 'daily', days, qty: d.qty ?? 1, start, until: d.until, rate: rates[meal], terms: d.terms ?? 'monthly', pauses: [], createdAt: now, source, change: { id: ch, at: now, before: null } } }); }
  return { effects, ids };
}

/** The words of each field, for the form and the last look. */
export function shown(d: IntakeDraft, ctx?: WorkCtx): { step: Step; label: string; value: string }[] {
  const rates = ctx ? usualRates(d, ctx) : d.rates ?? {};
  return ([
    ['name', 'Name', d.name], ['diet', 'Food', d.diet && dietText({ diet: d.diet })], ['special', 'Special days', d.vegDays || d.fastDays ? dietText({ diet: d.diet === 'nonveg' ? 'nonveg' : undefined, vegDays: d.vegDays, fastDays: d.fastDays, fastFood: d.fastFood }).replace(/^Non-veg(?: · )?/, '') || 'None' : undefined],
    ['meals', 'Meals', d.meals?.map((m) => MEAL_NAME[m]).join(', ')], ['days', 'Days', d.days && ((x) => (!x || x.length === 7 ? 'Every day' : daysText(x)))(daysFor(d.days, d))], ['start', 'Starts', d.start && dateText(d.start)],
    ['price', 'Price', d.meals?.length && (ctx || d.rates) ? `${d.meals.map((m) => `${d.meals!.length > 1 ? `${MEAL_NAME[m]} ` : ''}${(rates as Record<string, number>)[m] ? formatINR((rates as Record<string, number>)[m]) : 'not set'}`).join(', ')}${d.meals.length > 1 ? '' : ' a meal'}` : undefined],
    ['address', 'Address', [d.flat, d.building, d.landmark && d.landmark !== d.building ? `near ${d.landmark}` : ''].filter(Boolean).join(', ')], ['phone', 'Phone', d.phone],
  ] as [Step, string, string | undefined][]).filter((x) => x[2]).map(([step, label, value]) => ({ step, label, value: value! }));
}

function show(state: EngineState, x: Intake, ctx: WorkCtx, source: Source, now: number, sorry?: [string, string]): Result {
  if (x.at === 'check' && unpriced(x.d, ctx)) x = { ...x, at: 'price' };
  const lang = state.lang, n = x.d.name?.split(' ')[0] ?? '';
  const base: EngineState = { ...state, phase: { k: 'idle' }, queue: [], prefix: undefined, work: undefined, intake: x };
  if (x.at === 'check') {
    const { effects, ids } = effectsOf(x.d, ctx, now, source), changes = countChanges(ctx, effects, x.d.start ?? addDays(now, 1), now), rows = shown(x.d, ctx);
    const card: Reply = say(lang, 'confirm', `Add ${x.d.name}?`, `${x.d.name} ko jod dein?`, { chips: yesNo(lang), form: x, changes: changes.length ? changes : undefined,
      speech: lang === 'hi' ? `${x.d.name}: ${rows.filter((r) => ['meals', 'days', 'start', 'price'].includes(r.step)).map((r) => r.value).join(', ')}. Jod dein?` : `${x.d.name}: ${rows.filter((r) => ['meals', 'days', 'start', 'price'].includes(r.step)).map((r) => r.value).join(', ')}. Save?` });
    const okReply = say(lang, 'ok', `Added: ${x.d.name}, ${x.d.meals!.join(' and ')} from ${dateText(x.d.start ?? addDays(now, 1))}.`, `Jod diya: ${x.d.name}, ${dateText(x.d.start ?? addDays(now, 1))} se ${x.d.meals!.join(' aur ')}.`);
    return { state: { ...base, card, work: { at: 'confirm', d: { k: 'effects', effects, ok: okReply, savedIds: ids }, card } }, reply: card, effects: [] };
  }
  const [en, hi] = x.at === 'special' && x.d.diet !== 'nonveg' ? [`Does ${n} keep upvaas on any day?`, `${n} kisi din upvaas rakhte hain?`] : ASK[x.at](n);
  return { state: base, reply: say(lang, 'ask', sorry ? `${sorry[0]} ${en}` : en, sorry ? `${sorry[1]} ${hi}` : hi, { form: x }), effects: [] };
}
const nextStep = (x: Intake): Step => STEPS.find((s) => s !== 'check' && needs(x.d, s) && !x.asked.includes(s)) ?? 'check';
function forward(state: EngineState, x: Intake, ctx: WorkCtx, source: Source, now: number, heard = false): Result {
  // something else was said ("har din chahiye" to "veg or non-veg?"): that is kept, and this question still stands
  if (heard && (x.at === 'diet' || x.at === 'meals') && needs(x.d, x.at)) return show(state, { ...x, back: undefined }, ctx, source, now);
  const asked = [...new Set([...x.asked, x.at])], y = { ...x, asked, back: undefined };
  return show(state, { ...y, at: x.back && enough(x.d) && !(x.at === 'special' && needs(x.d, 'fastFood')) ? 'check' : nextStep(y) }, ctx, source, now);
}

/** "naya customer", or a sentence about somebody new: what it already says is filled in, the rest is asked. */
export function startIntake(state: EngineState, d: IntakeDraft, ctx: WorkCtx, source: Source, now: number): Result {
  return show(state, { at: nextStep({ at: 'name', d, asked: [] }), d, asked: [] }, ctx, source, now);
}
/** What a first sentence says beyond the plan: "Rahul non veg khata hai, Tuesday ko upvaas". */
export const alsoSaid = (text: string): IntakeDraft => {
  const t = plain(figures(text)), sp = specialDays(t), ph = /\b[6-9]\d{9}\b/.exec(t)?.[0];
  return { diet: surname(text) ? undefined : dietIn(t) && !(sp.veg && !NONVEG.test(t)) ? dietIn(t) : sp.veg ? 'nonveg' : undefined, ...(sp.veg || sp.fast ? { vegDays: sp.veg ?? [], fastDays: sp.fast ?? [] } : {}), phone: ph };
};

export function intakeStep(state: EngineState, text: string, ctx: WorkCtx, source: Source): Result | null {
  const now = ctx.now?.getTime() ?? Date.now(), raw = text.trim();
  if (/^#in:start$/.test(raw)) return startIntake(state, {}, ctx, source, now);
  const x = state.intake; if (!x) return null;
  const cmd = /^#in:(\w+)(?::([\s\S]*))?$/.exec(raw);
  if (cmd) {
    if (cmd[1] === 'go') return show(state, { ...x, at: cmd[2] as Step, back: enough(x.d) && x.at === 'check' ? true : x.back }, ctx, source, now);
    if (cmd[1] === 'skip') return forward(state, { ...x, d: x.at === 'special' ? { ...x.d, vegDays: x.d.vegDays ?? [], fastDays: x.d.fastDays ?? [] } : x.d }, ctx, source, now);
    if (cmd[1] === 'check' && enough(x.d)) return show(state, { ...x, at: 'check' }, ctx, source, now);
    if (cmd[1] === 'set') { let set: IntakeDraft; try { set = JSON.parse(cmd[2] ?? '{}'); } catch { return null; } return forward(state, { ...x, d: { ...x.d, ...set } }, ctx, source, now); }
    return null;
  }
  const t = plain(figures(raw));
  if (x.at === 'check') {
    // yes, no and cancel are the card's own answers; anything else corrects a field
    const fix = /^ (?:nahi|nahin|no|galat) \S/.test(t) ? raw.replace(/^\s*\S+[\s,]+/, '') : '';
    if (!fix && /^ (?:haan|han|ha|yes|ji|ok|save|thik|sahi|nahi|nahin|no|cancel|galat)(?: \S+){0,2} $/.test(t)) return null;
    const a = learn(x.d, 'check', fix || raw, ctx, now);
    if (a?.meals && a.meals !== x.d.meals && /\b(?:bhi|also|too|aur|and)\b/.test(t)) a.meals = MEALS.filter((m) => a.meals!.includes(m) || x.d.meals?.includes(m)); // "dinner bhi" adds
    if (a) return show(state, { ...x, d: a }, ctx, source, now);
    return null;
  }
  if (/^ (?:cancel|cancel karo|cancel kar do|ruko|stop|band karo|rehne do sab) $/.test(t)) return done({ ...state, intake: undefined }, say(state.lang, 'info', 'Okay. Nothing saved.', 'Theek hai. Kuch save nahi hua.'));
  if (/^ (?:wapas|piche|pichhe|back|go back|pichla) (?:jao |chalo )?$/.test(t)) { const prev = [...x.asked].pop(); if (prev) return show(state, { ...x, at: prev, asked: x.asked.slice(0, -1) }, ctx, source, now); }
  if (enough(x.d) && /^ (?:bas|bus|itna hi|save|save karo|save kar do|ho gaya|that's all|done|finish)(?: \S+)? $/.test(t)) return show(state, { ...x, at: 'check' }, ctx, source, now);
  if (enough(x.d) && (x.at === 'address' || x.at === 'phone') && /^ (?:haan|han|ha|yes|ok|thik hai|nahi|nahin|no) $/.test(t)) return /^ (?:nahi|nahin|no) $/.test(t) ? intakeStep(state, '#in:skip', ctx, source) : show(state, { ...x, at: 'check' }, ctx, source, now);
  if (x.at !== 'name' && x.at !== 'meals' && x.at !== 'fastFood' && /^ (?:skip|skip karo|aage|aage badho|agla|next|bad mein|bad me|later|pata nahi|don't know|chhodo|rehne do|abhi nahi) $/.test(t)) return intakeStep(state, '#in:skip', ctx, source);
  const a = learn(x.d, x.at, raw, ctx, now);
  if (!a) return show(state, x, ctx, source, now, x.at === 'phone' ? ['That is not a 10-digit number.', 'Yeh 10 number ka nahi hai.'] : ["I didn't get that.", 'Samajh nahi aaya.']);
  if (x.at === 'name' && a.name && ctx.customers.some((c) => normalizeName(c.name) === normalizeName(a.name!))) return show(state, { ...x, d: { ...a, name: undefined } }, ctx, source, now, [`${a.name} is already a customer. Say the full name.`, `${a.name} pehle se customer hai. Poora naam boliye.`]);
  return forward(state, { ...x, d: a }, ctx, source, now, true);
}
export { DAY_NAME, dayList };
