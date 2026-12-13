// The new-customer form under the question. It asks one thing at a time and shows the box for that thing: the seven
// days, the address, the price. A spoken answer and a tapped one fill the same fields; a filled line opens again on a tap.
import { MicButton } from './Assistant';
import { useState } from 'react';
import { useShop } from '../store';
import { useAssistantCtx } from '../useAssistant';
import { useHeard } from '../useHeard';
import { DAY_NAME, Diet, DIET_NAME, WEEK } from '../core/diet';
import { enough, Intake, IntakeDraft, shown, STEPS } from '../core/intake';
import { dayTotal, mealsOf, menuRates, planMeals, plansFor } from '../core/menu';
import { formatINR } from '../core/numbers';
import { addDays, dayStart, Meal, MEALS, MEAL_NAME } from '../core/tiffin';
import { WorkCtx } from '../core/work';


/** Seven round buttons, Monday first. */
export function DayRow({ value, set, label, testid }: { value: number[]; set: (d: number[]) => void; label: string; testid?: string }) {
  return (
    <div role="group" aria-label={label} data-testid={testid} className="grid grid-cols-7 gap-1.5">
      {WEEK.map((d) => { const on = value.includes(d); return <button type="button" key={d} data-day={d} aria-pressed={on} aria-label={DAY_NAME[d]} onClick={() => set(on ? value.filter((x) => x !== d) : [...value, d])} className={`h-11 rounded-full text-[13px] font-medium ${on ? 'bg-ink text-white' : 'bg-white text-ink shadow-card'}`}>{DAY_NAME[d]}</button>; })}
    </div>
  );
}
export const Pick = ({ on, children, onClick, testid }: { on?: boolean; children: React.ReactNode; onClick: () => void; testid?: string }) => (
  <button type="button" data-testid={testid} aria-pressed={!!on} onClick={onClick} className={`min-h-[52px] rounded-full px-4 text-[16px] font-medium ${on ? 'bg-ink text-white' : 'bg-white text-ink shadow-card'}`}>{children}</button>
);
const iso = (at: number) => { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const addressOf = (d: IntakeDraft) => [d.flat, d.building, d.landmark && d.landmark !== d.building ? `near ${d.landmark}` : ''].filter(Boolean).join(', ');

export function IntakeForm({ x }: { x: Intake }) {
  const a = useAssistantCtx(), shop = useShop();
  const go = (cmd: string) => a.send(`#in:${cmd}`, 'app', undefined, 'tap');
  const rows = shown(x.d, { ...shop, locked: false, lockedBalance: false, preferred: shop.settings.lang } as WorkCtx).filter((r) => r.step !== x.at && (x.at === 'check' || r.step !== 'price' || x.d.rates || !/not set/.test(r.value))), at = STEPS.indexOf(x.at);
  return (
    <div data-testid="intake" data-step={x.at} className="mt-4">
      {x.at !== 'check' && <div className="mb-4 h-1 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-ink transition-all" style={{ width: `${((at + 1) / STEPS.length) * 100}%` }} /></div>}
      {x.at !== 'check' && <div className="rounded-[24px] bg-fill p-4"><Control key={x.at} x={x} go={go} />
        {x.at !== 'phone' && !a.mic.listening && !a.mic.opening && !a.mic.thinking && <p data-testid="intake-voice" className="mt-3 text-center text-[14px] text-muted">Or hold the mic, say it, and let go.</p>}</div>}
      {rows.length > 0 && (
        <ul className={`rounded-[22px] ${x.at === 'check' ? 'bg-fill px-4' : 'mt-3 px-1'}`}>
          {rows.map((r) => (
            <li key={r.step} className="border-b border-[#E9E9E6] last:border-0">
              <button type="button" data-field={r.step} onClick={() => go(`go:${r.step}`)} className="flex min-h-[44px] w-full items-baseline justify-between gap-4 py-2.5 text-start">
                <span className="shrink-0 text-[15px] text-muted">{r.label}</span><span className="text-end text-[16px] font-medium">{r.value}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {x.at === 'check' && <p className="mt-2 text-[14px] text-muted">Tap a line to change it, or say it again.</p>}
      {x.at !== 'check' && x.at !== 'name' && (
        <div className="mt-3 flex items-center justify-between">
          {x.at !== 'meals' && x.at !== 'fastFood' && x.at !== 'price' ? <button type="button" data-testid="intake-skip" onClick={() => go('skip')} className="min-h-[44px] px-1 text-[15px] text-muted underline underline-offset-[3px]">Skip</button> : <span />}
          {enough(x.d) && <button type="button" data-testid="intake-finish" onClick={() => go('check')} className="min-h-[44px] px-1 text-[15px] font-medium underline underline-offset-[3px]">That’s all, check and save</button>}
        </div>
      )}
    </div>
  );
}

/** What is being said right now, written into the box as it is heard. */
function useLive() {
  const { mic } = useAssistantCtx(), heard = useHeard();
  return { on: mic.listening || mic.opening, words: mic.interim ? heard(mic.interim) : '', busy: mic.thinking };
}
function Control({ x, go }: { x: Intake; go: (c: string) => void }) {
  const a = useAssistantCtx(), shop = useShop(), live = useLive(), { d } = x, now = Date.now();
  const set = (v: IntakeDraft) => go(`set:${JSON.stringify(v)}`);
  const [text, setText] = useState(x.at === 'name' ? d.name ?? '' : x.at === 'address' ? addressOf(d) : d.phone ?? '');
  const [veg, setVeg] = useState(d.vegDays ?? []), [fast, setFast] = useState(d.fastDays ?? []);
  const [meals, setMeals] = useState<Meal[]>(d.meals ?? []), [days, setDays] = useState(d.days ?? [0, 1, 2, 3, 4, 5, 6]);
  const usual = menuRates(shop.profile, d.diet, d.meals ?? []).rates, [rates, setRates] = useState(Object.fromEntries((d.meals ?? []).map((m) => [m, String(d.rates?.[m] ?? usual[m] ?? '')])) as Record<string, string>);
  const next = (ok: boolean, on: () => void, label = 'Next') => <button type="button" data-testid="intake-next" disabled={!ok} onClick={on} className="btn-main btn-big mt-3 w-full">{label}</button>;
  const hint = live.busy ? <p className="mt-2 text-[14px] text-muted">Working it out…</p> : live.on ? <p data-testid="intake-listening" className="mt-2 flex items-center gap-2 text-[14px] font-medium"><span className="h-2.5 w-2.5 animate-pulse rounded-full bg-ink" />Listening… {live.words && `“${live.words}”`}</p> : null;

  if (x.at === 'name' || x.at === 'address' || x.at === 'phone') {
    const v = x.at !== 'phone' && live.on && live.words ? live.words : text, ok = x.at === 'phone' ? /^(?:\+?91)?[6-9]\d{9}$/.test(v.replace(/[^\d+]/g, '')) : v.trim().length > 1;
    const submit = () => { if (ok) (x.at === 'name' ? a.send(v.trim(), 'app', undefined, 'typed') : x.at === 'phone' ? set({ phone: v.replace(/\D/g, '').slice(-10) }) : a.send(v.trim(), 'app', undefined, 'typed')); };
    const box = { value: v, 'data-testid': `intake-${x.at}`, 'aria-label': { name: 'Customer name', address: 'Address', phone: 'Phone number' }[x.at], autoFocus: x.at === 'phone' || window.matchMedia('(pointer: fine)').matches, className: `field !bg-white ${live.on ? '!border-ink' : ''}` };
    return (
      <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="mb-1.5 text-[14px] text-muted">{{ name: 'Name', address: 'Address', phone: 'Phone number' }[x.at]}</div>
        <div className="flex items-center gap-2"><div className="min-w-0 flex-1">
        {x.at === 'address' ? <textarea {...box} rows={2} maxLength={120} placeholder="Flat 302, Sai Residency, near the temple" onChange={(e) => setText(e.target.value)} className={`${box.className} resize-none`} />
          : <input {...box} type={x.at === 'phone' ? 'tel' : 'text'} inputMode={x.at === 'phone' ? 'tel' : 'text'} autoComplete="off" maxLength={x.at === 'phone' ? 16 : 60} placeholder={x.at === 'phone' ? '98765 43210' : 'Rahul Mehta'} onChange={(e) => setText(x.at === 'phone' ? e.target.value.replace(/[^\d+ ]/g, '') : e.target.value)} />}
        </div><MicButton source="app" size={56} /></div>
        {hint}{next(ok, submit)}
      </form>
    );
  }
  if (x.at === 'diet') return <><div className="grid grid-cols-3 gap-2">{(['veg', 'nonveg', 'jain'] as Diet[]).map((k) => <Pick key={k} testid={`diet-${k}`} on={d.diet === k} onClick={() => set({ diet: k })}>{DIET_NAME[k]}</Pick>)}</div>{hint}</>;
  if (x.at === 'special') return (
    <div className="space-y-4">
      {d.diet === 'nonveg' && <div><div className="mb-2 text-[14px] text-muted">Only veg on</div><DayRow testid="veg-days" label="Only veg on" value={veg} set={setVeg} /></div>}
      <div><div className="mb-2 text-[14px] text-muted">Upvaas on</div><DayRow testid="fast-days" label="Upvaas on" value={fast} set={setFast} /></div>
      {hint}{next(true, () => set({ vegDays: veg, fastDays: fast }), veg.length || fast.length ? 'Next' : 'None')}
    </div>
  );
  if (x.at === 'fastFood') return <><div className="grid grid-cols-2 gap-2"><Pick testid="fast-none" on={d.fastFood === 'none'} onClick={() => set({ fastFood: 'none' })}>No tiffin</Pick><Pick testid="fast-food" on={d.fastFood === 'fasting'} onClick={() => set({ fastFood: 'fasting' })}>Fasting food</Pick></div>{hint}</>;
  if (x.at === 'meals') {
    const plans = plansFor(shop.profile, d.diet), r = { ...menuRates(shop.profile, d.diet, meals).rates }, priced = meals.length > 0 && meals.every((m) => r[m]);
    return (
      <><div className="grid grid-cols-3 gap-2">{MEALS.map((m) => <Pick key={m} testid={`meal-${m}`} on={meals.includes(m)} onClick={() => setMeals(meals.includes(m) ? meals.filter((y) => y !== m) : MEALS.filter((y) => y === m || meals.includes(y)))}>{MEAL_NAME[m]}</Pick>)}</div>
        {plans.length > 0 && <div className="mt-4 text-[14px] text-muted">Your {d.diet ? DIET_NAME[d.diet].toLowerCase() : 'veg'} meal plans</div>}
        <ul data-testid="plan-cards" className="mt-1.5 space-y-1.5">{plans.map((p) => { const on = mealsOf(p).join() === meals.join(); return <li key={p.id}><button type="button" aria-pressed={on} data-plan={mealsOf(p).join('-')} onClick={() => setMeals(mealsOf(p))} className={`flex min-h-[48px] w-full items-center justify-between gap-3 rounded-[16px] px-4 text-start text-[15px] font-medium ${on ? 'bg-ink text-white' : 'bg-white shadow-card'}`}><span>{planMeals(p)}</span><span className="shrink-0 tabular-nums">{formatINR(dayTotal(p.prices))} a day</span></button></li>; })}</ul>
        {priced && !plans.some((p) => mealsOf(p).join() === meals.join()) && <p data-testid="meals-total" className="mt-2 text-[14px] text-muted">{meals.map((m) => `${MEAL_NAME[m]} ${formatINR(r[m]!)}`).join(' + ')}: {formatINR(dayTotal(r, meals))} a day</p>}
        {hint}{next(meals.length > 0, () => set({ meals }))}</>
    );
  }
  if (x.at === 'days') return (
    <><DayRow testid="plan-days" label="Tiffin on" value={days} set={setDays} />
      <div className="mt-3 flex flex-wrap gap-2">{([['Every day', [0, 1, 2, 3, 4, 5, 6]], ['Mon–Sat', [1, 2, 3, 4, 5, 6]], ['Mon–Fri', [1, 2, 3, 4, 5]]] as [string, number[]][]).map(([l, v]) => <button type="button" key={l} onClick={() => setDays(v)} className="chip !bg-white">{l}</button>)}</div>
      {hint}{next(days.length > 0, () => set({ days }))}</>
  );
  if (x.at === 'start') { const mon = addDays(now, ((8 - new Date(now).getDay()) % 7) || 7); return (
    <><div className="grid grid-cols-3 gap-2"><Pick onClick={() => set({ start: dayStart(now) })}>Today</Pick><Pick testid="start-tomorrow" onClick={() => set({ start: addDays(now, 1) })}>Tomorrow</Pick><Pick onClick={() => set({ start: mon })}>Monday</Pick></div>
      <label className="mt-3 block text-[14px] text-muted">Another day<input type="date" min={iso(now)} value={d.start ? iso(d.start) : ''} onChange={(e) => { if (e.target.value) { const [y, m, dd] = e.target.value.split('-').map(Number); if (y > 2000) set({ start: new Date(y, m - 1, dd).getTime() }); } }} className="field mt-1 !bg-white" /></label>{hint}</>
  ); }
  return (
    <><div className="grid grid-cols-2 gap-3">{(d.meals ?? []).map((m) => <label key={m} className="block text-[14px] text-muted">{MEAL_NAME[m]}, ₹ a meal<input data-testid={`rate-${m}`} inputMode="numeric" value={rates[m]} onChange={(e) => setRates({ ...rates, [m]: e.target.value.replace(/\D/g, '').slice(0, 4) })} className="field mt-1 !bg-white text-ink tabular-nums" /></label>)}</div>
      <p className="mt-3 text-[14px] text-muted">For this customer only. Change your meal plans in Settings.</p>
      {hint}{next((d.meals ?? []).every((m) => Number(rates[m]) > 0), () => set({ rates: Object.fromEntries((d.meals ?? []).map((m) => [m, Number(rates[m])])) }))}</>
  );
}

/** The same choices on the edit form. */
export function DietFields({ v, set }: { v: IntakeDraft; set: (x: IntakeDraft) => void }) {
  return (
    <div className="space-y-3.5" data-testid="diet-fields">
      <div><div className="mb-1 text-sm font-medium text-muted">What they eat</div><div className="grid grid-cols-3 gap-2">{(['veg', 'nonveg', 'jain'] as Diet[]).map((k) => <Pick key={k} on={v.diet === k} onClick={() => set({ ...v, diet: v.diet === k ? undefined : k })}>{DIET_NAME[k]}</Pick>)}</div></div>
      {v.diet === 'nonveg' && <div><div className="mb-1 text-sm font-medium text-muted">Only veg on</div><DayRow label="Only veg on" value={v.vegDays ?? []} set={(vegDays) => set({ ...v, vegDays })} /></div>}
      <div><div className="mb-1 text-sm font-medium text-muted">Upvaas on</div><DayRow label="Upvaas on" value={v.fastDays ?? []} set={(fastDays) => set({ ...v, fastDays, fastFood: fastDays.length ? v.fastFood ?? 'none' : undefined })} /></div>
      {!!v.fastDays?.length && <div className="grid grid-cols-2 gap-2"><Pick on={v.fastFood !== 'fasting'} onClick={() => set({ ...v, fastFood: 'none' })}>No tiffin</Pick><Pick on={v.fastFood === 'fasting'} onClick={() => set({ ...v, fastFood: 'fasting' })}>Fasting food</Pick></div>}
    </div>
  );
}
