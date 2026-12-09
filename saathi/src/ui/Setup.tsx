// First run: what the business is, what it is called, which language. Under a minute.
import { useState } from 'react';
import { store, useShop } from '../store';
import { detectTrade, TRADES, TradeId, tradeOf } from '../core/trades';
import { LANGS, Lang, langInfo } from '../core/lang/langs';
import { Icon, IconName } from './kit';

export function Setup() {
  const shop = useShop();
  const [trade, setTrade] = useState<TradeId | null>(shop.profile?.trade ?? null);
  const [said, setSaid] = useState('');
  const [name, setName] = useState(shop.profile?.name ?? '');
  const [miss, setMiss] = useState(false);
  const lang = shop.settings.lang;
  const guess = () => { const t = detectTrade(said); setMiss(!t); if (t) setTrade(t); };
  const start = (sample: boolean) => {
    if (!trade) return;
    if (sample) store.loadDemo(trade);
    store.setProfile({ trade, name: name.trim() || (sample ? store.get().profile?.name : undefined), setUp: true });
  };
  return (
    <div className="flex h-full flex-col overflow-y-auto bg-white">
      <div className="px-6 pb-4 pt-8">
        <div className="flex items-center gap-2 text-sm font-semibold tracking-wide text-muted"><span className="grid h-7 w-7 place-items-center rounded-lg bg-ink text-white"><Icon name="spark" size={16} /></span>ZUBAANI SAATHI</div>
        <h1 className="mt-5 text-[28px] font-bold leading-tight">Run your business by talking.</h1>
        <p className="mt-2 text-muted">Customers, money, orders, bookings and the day’s work, in your language. Everything stays on this phone.</p>
      </div>

      <section className="px-6">
        <h2 className="mb-3 text-sm font-semibold">What do you do? <span className="font-normal text-muted">(Aapka kaam kya hai?)</span></h2>
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Business">
          {TRADES.map((t) => (
            <button key={t.id} role="radio" aria-checked={trade === t.id} data-trade={t.id} onClick={() => setTrade(t.id)}
              className={`flex min-h-[88px] flex-col items-center justify-center gap-1.5 rounded-2xl border px-1 py-2 text-center text-[13px] font-medium leading-tight transition ${trade === t.id ? 'border-ink bg-ink text-white' : 'border-line bg-white text-ink active:bg-canvas'}`}>
              <Icon name={t.icon as IconName} size={24} />
              {t.short}
            </button>
          ))}
        </div>
        <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); guess(); }}>
          <input data-testid="say-trade" value={said} onChange={(e) => { setSaid(e.target.value); setMiss(false); }} placeholder="Or type it: “I run a tiffin service”" className="field min-w-0 flex-1" />
          <button className="btn-line shrink-0" disabled={!said.trim()}>Find</button>
        </form>
        {miss && <p role="alert" className="mt-1 text-sm text-muted">Not sure which one. Pick the closest, or “Any other business”.</p>}
        {trade && <p className="mt-2 text-sm text-muted" data-testid="trade-summary">{summary(trade)}</p>}
      </section>

      <section className="mt-5 grid grid-cols-1 gap-3 px-6">
        <label className="block">
          <span className="mb-1 block text-sm font-semibold">Business name <span className="font-normal text-muted">(optional)</span></span>
          <input data-testid="biz-name" value={name} maxLength={50} onChange={(e) => setName(e.target.value)} placeholder={trade ? `e.g. ${exampleName(trade)}` : 'e.g. Riya Beauty Parlour'} className="field" />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-semibold">Language <span className="font-normal text-muted">(Bhasha)</span></span>
          <select value={lang} onChange={(e) => store.update((s) => ({ ...s, settings: { ...s.settings, lang: e.target.value as Lang } }))} className="field">
            {LANGS.map((l) => <option key={l.code} value={l.code}>{l.name === l.english ? l.english : `${l.english} · ${l.name}`}</option>)}
          </select>
        </label>
      </section>

      <div className="sticky bottom-0 mt-auto grid gap-2 bg-white px-6 pb-6 pt-4">
        <button data-testid="start-sample" disabled={!trade} onClick={() => start(true)} className="btn-main py-3 text-base">Try with sample data</button>
        <button data-testid="start-empty" disabled={!trade} onClick={() => start(false)} className="btn-line py-3 text-base">Start with an empty book</button>
        <p className="text-center text-xs text-muted">No sign-up. Works offline. You can change the business later in Settings.</p>
      </div>
    </div>
  );
}

function summary(id: TradeId) {
  const t = tradeOf(id);
  const parts = [t.booking && t.booking.many, t.job && `${t.job.many} (${t.job.stages.join(' → ')})`, t.plan && t.plan.many, 'khata', 'to-dos', t.modules.includes('stock') && 'stock'].filter(Boolean);
  return `${t.name}: ${parts.join(' · ')}`;
}
const exampleName = (id: TradeId) => ({ kirana: 'Gupta General Store', salon: 'Riya Beauty Parlour', tiffin: 'Annapurna Tiffins', laundry: 'Sai Laundry', tailor: 'Sundar Tailors', tuition: 'Bright Future Classes', dairy: 'Krishna Dairy', repair: 'Ali Mobile Repair', bakery: "Meera's Bakes", homeservice: 'Raju Electricals', fitness: 'Fit Zone Gym', other: 'My Business' }[id]);
export const langLabel = (l: Lang) => langInfo(l).english;
