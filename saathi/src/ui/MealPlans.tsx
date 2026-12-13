// The owner's meal plans: a food, its meals, and what each meal costs. New customers get their price from here.
import { useState } from 'react';
import { Diet, DIET_NAME } from '../core/diet';
import { newId } from '../core/ledger';
import { dayTotal, mealsOf, MenuPlan, planMeals, planName } from '../core/menu';
import { formatINR } from '../core/numbers';
import { Meal, MEALS, MEAL_NAME } from '../core/tiffin';
import { Pick } from './Intake';
import { Icon } from './kit';

const FOODS: Diet[] = ['veg', 'nonveg', 'jain'];
const sameAs = (a: Pick2, b: MenuPlan) => a.diet === b.diet && a.meals.join() === mealsOf(b).join();
type Pick2 = { diet: Diet; meals: Meal[] };

export function MealPlans({ value, onChange }: { value: MenuPlan[]; onChange: (m: MenuPlan[]) => void }) {
  const [open, setOpen] = useState<string | null>(null); // a plan's id, or 'new'
  const put = (p: MenuPlan) => { onChange(value.some((x) => x.id === p.id) ? value.map((x) => (x.id === p.id ? p : x)) : [...value, p]); setOpen(null); };
  return (
    <div data-testid="meal-plans" className="space-y-5">
      {FOODS.map((diet) => { const list = value.filter((p) => p.diet === diet); return list.length > 0 && (
        <div key={diet}>
          <div className="mb-1 text-[14px] text-muted">{DIET_NAME[diet]}</div>
          <ul>{list.map((p) => (
            <li key={p.id} data-plan={p.id} className="border-b border-line last:border-0">
              <button type="button" aria-expanded={open === p.id} onClick={() => setOpen(open === p.id ? null : p.id)} className="flex min-h-[56px] w-full items-center justify-between gap-3 py-2 text-start">
                <span className="min-w-0"><span className="block text-[16px] font-medium">{planMeals(p)}</span>{mealsOf(p).length > 1 && <span className="block text-[14px] tabular-nums text-muted">{mealsOf(p).map((m) => formatINR(p.prices[m]!)).join(' + ')}</span>}</span>
                <span className="shrink-0 text-[16px] tabular-nums">{formatINR(dayTotal(p.prices))} a day</span>
              </button>
              {open === p.id && <PlanEditor plan={p} others={value.filter((x) => x.id !== p.id)} save={put} close={() => setOpen(null)} remove={() => { onChange(value.filter((x) => x.id !== p.id)); setOpen(null); }} />}
            </li>
          ))}</ul>
        </div>
      ); })}
      {open === 'new' ? <PlanEditor others={value} save={put} close={() => setOpen(null)} />
        : <button type="button" data-testid="add-meal-plan" onClick={() => setOpen('new')} className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-fill2 px-4 text-[15px] font-medium"><Icon name="plus" size={18} />Add a meal plan</button>}
    </div>
  );
}

function PlanEditor({ plan, others, save, close, remove }: { plan?: MenuPlan; others: MenuPlan[]; save: (p: MenuPlan) => void; close: () => void; remove?: () => void }) {
  const [diet, setDiet] = useState<Diet>(plan?.diet ?? 'veg'), [meals, setMeals] = useState<Meal[]>(plan ? mealsOf(plan) : []);
  const [price, setPrice] = useState<Record<string, string>>(Object.fromEntries(MEALS.map((m) => [m, plan?.prices[m] ? String(plan.prices[m]) : ''])));
  const clash = others.find((x) => sameAs({ diet, meals }, x)), priced = meals.length > 0 && meals.every((m) => Number(price[m]) > 0);
  const prices = Object.fromEntries(meals.map((m) => [m, Number(price[m])]));
  return (
    <div data-testid="plan-editor" className="mb-3 space-y-3 rounded-[24px] bg-fill p-4">
      <div role="group" aria-label="Food" className="grid grid-cols-3 gap-2">{FOODS.map((k) => <Pick key={k} testid={`mp-${k}`} on={diet === k} onClick={() => setDiet(k)}>{DIET_NAME[k]}</Pick>)}</div>
      <div role="group" aria-label="Meals" className="grid grid-cols-3 gap-2">{MEALS.map((m) => <Pick key={m} testid={`mp-${m}`} on={meals.includes(m)} onClick={() => setMeals(MEALS.filter((y) => (y === m ? !meals.includes(m) : meals.includes(y))))}>{MEAL_NAME[m]}</Pick>)}</div>
      {meals.length > 0 && <div className="grid grid-cols-3 gap-2">{meals.map((m) => <label key={m} className="block text-[14px] text-muted">{MEAL_NAME[m]}, ₹<input data-testid={`mp-price-${m}`} inputMode="numeric" value={price[m]} onChange={(e) => setPrice({ ...price, [m]: e.target.value.replace(/\D/g, '').slice(0, 4) })} className="field mt-1 !bg-white text-ink tabular-nums" /></label>)}</div>}
      {clash ? <p role="alert" className="text-[14px]">You already have this plan: {planName(clash)}.</p> : priced && <p className="text-[14px] text-muted">{formatINR(dayTotal(prices))} a day</p>}
      <div className="grid grid-cols-2 gap-2"><button type="button" onClick={close} className="btn-line">Close</button><button type="button" data-testid="mp-save" disabled={!priced || !!clash} onClick={() => save({ id: plan?.id ?? newId('mp'), diet, prices })} className="btn-main">{plan ? 'Save' : 'Add plan'}</button></div>
      {remove && <button type="button" data-testid="mp-remove" onClick={remove} className="min-h-[44px] w-full text-[15px] text-muted underline underline-offset-[3px]">Remove this plan</button>}
    </div>
  );
}
