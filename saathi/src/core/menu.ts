// The owner's meal plans: for a food and a set of meals, what each meal costs ("Veg, lunch + dinner: 95 and 105").
// A new customer gets the price of the plan that fits. Nobody is asked for prices one by one.
import { Diet, DIET_NAME } from './diet';
import { Meal, MEALS, MEAL_NAME } from './tiffin';
import { tradeOf } from './trades';
import { Profile } from './types';

export interface MenuPlan { id: string; diet: Diet; prices: Partial<Record<Meal, number>> }
export type Rates = Partial<Record<Meal, number>>;

const plan = (diet: Diet, breakfast: number, lunch: number, dinner: number): MenuPlan => {
  const prices: Rates = { ...(breakfast && { breakfast }), ...(lunch && { lunch }), ...(dinner && { dinner }) };
  return { id: `${diet}-${mealsOf({ prices }).join('-')}`, diet, prices };
};
export const mealsOf = (p: Pick<MenuPlan, 'prices'>): Meal[] => MEALS.filter((m) => (p.prices[m] ?? 0) > 0);
/** What a business starts with, and the sample has. Two or three meals together cost a little less each. */
export const EXAMPLE_MENU: MenuPlan[] = [
  plan('veg', 50, 0, 0), plan('veg', 0, 100, 0), plan('veg', 0, 0, 110), plan('veg', 0, 95, 105), plan('veg', 45, 95, 100),
  plan('nonveg', 70, 0, 0), plan('nonveg', 0, 140, 0), plan('nonveg', 0, 0, 150), plan('nonveg', 0, 135, 145), plan('nonveg', 65, 130, 145),
];
/** The owner's plans. A book from before there were plans has one lunch and one dinner price, for everybody. */
export function menuOf(p: Profile | undefined): MenuPlan[] {
  if (p?.menu) return p.menu;
  const own = p?.services?.length ? p.services : tradeOf('tiffin').services;
  const old = Object.fromEntries(MEALS.map((m) => [m, own.find((x) => x.name.toLowerCase().includes(m))?.price]).filter(([, n]) => n)) as Rates;
  return MEALS.filter((m) => old[m]).flatMap((m) => (['veg', 'nonveg'] as Diet[]).map((diet) => ({ id: `${diet}-${m}`, diet, prices: { [m]: old[m] } })));
}
/** The plans for a food. Jain food costs what veg does, unless it has plans of its own. */
export function plansFor(p: Profile | undefined, diet: Diet | undefined): MenuPlan[] {
  const all = menuOf(p), own = all.filter((x) => x.diet === (diet ?? 'veg'));
  return own.length || diet !== 'jain' ? own : all.filter((x) => x.diet === 'veg');
}
/** The price of each of these meals: from the plan with exactly these meals, else meal by meal from the smallest plan that has it. */
export function menuRates(p: Profile | undefined, diet: Diet | undefined, meals: Meal[]): { rates: Rates; plan?: MenuPlan } {
  const list = plansFor(p, diet), exact = list.find((x) => mealsOf(x).join() === MEALS.filter((m) => meals.includes(m)).join());
  if (exact) return { rates: { ...exact.prices }, plan: exact };
  const small = [...list].sort((a, b) => mealsOf(a).length - mealsOf(b).length), rates: Rates = {};
  for (const m of meals) { const r = small.find((x) => x.prices[m])?.prices[m]; if (r) rates[m] = r; }
  return { rates };
}
export const planMeals = (p: Pick<MenuPlan, 'prices'>) => mealsOf(p).map((m) => MEAL_NAME[m]).join(' + ');
export const planName = (p: MenuPlan) => `${DIET_NAME[p.diet]}, ${planMeals(p).toLowerCase()}`;
export const dayTotal = (r: Rates, meals: Meal[] = MEALS) => meals.reduce((n, m) => n + (r[m] ?? 0), 0);

const WORD: [Meal, RegExp][] = [['breakfast', /breakfast\w*|nast?ha\w*|nashta|nast[ae]/], ['lunch', /lunch\w*|lanch|dopa?har\w*/], ['dinner', /din+er\w*|dinar|(?:rat|sham) (?:ka|ke|ki|wal\w*)/]];
/** "breakfast 50 lunch 100 dinner 120", "50 ka breakfast aur 100 ka lunch", "50 100 120": a price for each meal named.
 *  `t` is plain text in figures, without dates and phone numbers. One price with no meal beside it is for all of them. */
export function ratesSaid(t: string, meals: Meal[]): Rates | undefined {
  const seen = WORD.flatMap(([m, re]) => [...t.matchAll(new RegExp(`\\b(?:${re.source})\\b`, 'g'))].map((x) => ({ at: x.index!, m }))).sort((a, b) => a.at - b.at);
  const nums = [...t.matchAll(/\b(\d{2,4})\b/g)].map((x) => ({ at: x.index!, n: +x[1] })).filter((x) => x.n >= 10);
  if (!nums.length) return undefined;
  const out: Rates = {};
  if (!seen.length) { if (nums.length === 1) for (const m of meals) out[m] = nums[0].n; else if (nums.length === meals.length) MEALS.filter((m) => meals.includes(m)).forEach((m, i) => { out[m] = nums[i].n; }); else return undefined; return out; }
  // the price comes first in "50 ka breakfast", and after the meal in "breakfast 50", where "lunch dinner 100" is both
  const before = nums[0].at < seen[0].at;
  for (const s of seen) { const x = before ? nums.filter((n) => n.at < s.at).pop() : nums.find((n) => n.at > s.at) ?? nums[nums.length - 1]; if (x) out[s.m] = x.n; }
  return out;
}
