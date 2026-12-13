// First run: who you are, what a meal costs, how you get paid. Everything can be changed in Settings.
import { useState } from 'react';
import { DELIVERED, store, useShop } from '../store';
import { Service, tradeOf } from '../core/trades';
import { LANGS, Lang } from '../core/lang/langs';
import { validUpiId } from '../core/khata';
import { waNumber } from '../statement';
import { Icon, IconName } from './kit';

type Step = 'welcome' | 'you' | 'prices' | 'pay';

export function Setup() {
  const shop = useShop();
  const [step, setStep] = useState<Step>('welcome');
  const [v, setV] = useState({ owner: '', name: '', upi: shop.settings.upiId ?? '', phone: '' });
  const [services, setServices] = useState<Service[]>(tradeOf('tiffin').services);
  const lang = shop.settings.lang;
  const setLang = (l: Lang) => store.update((s) => ({ ...s, settings: { ...s.settings, lang: l } }));
  const upiOk = !v.upi.trim() || validUpiId(v.upi.trim());
  const phoneOk = !v.phone.trim() || !!waNumber(v.phone.trim());
  const order: Step[] = ['you', 'prices', 'pay'];
  const at = order.indexOf(step);

  const finish = () => {
    store.update((s) => ({ ...s, settings: { ...s.settings, upiId: v.upi.trim() || s.settings.upiId, shopName: v.name.trim() || s.settings.shopName } }));
    store.setProfile({ trade: 'tiffin', name: v.name.trim() || undefined, owner: v.owner.trim() || undefined, phone: v.phone.trim() || undefined, services, features: undefined, stages: undefined, setUp: true });
  };

  if (step === 'welcome') return (
    <Page>
      <div className="px-6 pt-5"><div className="h-1 w-full rounded-full bg-line"><div className="h-full w-[20%] rounded-full bg-ink" /></div></div>
      <div className="flex flex-1 flex-col px-6 pt-12">
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-ink text-white"><Icon name="mic" size={24} /></span>
        <h1 className="mt-8 text-[34px] font-bold leading-[1.15] tracking-[-0.02em]">Say it in your language. Zubaani keeps the book.</h1>
        <p className="mt-3 text-[15px] text-muted">Boliye. Hisaab Zubaani rakhega.</p>
        <ul className="mt-8 space-y-3.5 text-[17px]">
          {([['tiffin', 'How many tiffins to cook today'], ['person', 'Every customer’s plan and days off'], ['tasks', 'Who has got their meal'], ['cash', 'Who has paid, who has not']] as [IconName, string][]).map(([icon, text]) => (
            <li key={text} className="flex items-center gap-4"><Icon name={icon} size={20} stroke={1.7} />{text}</li>
          ))}
        </ul>
      </div>
      <div className="grid gap-2.5 px-6 pb-8 pt-6">
        <button data-testid="begin" onClick={() => setStep('you')} className="btn-main btn-big">Set up my tiffin service</button>
        {!DELIVERED && <button data-testid="see-example" onClick={() => store.loadDemo('tiffin')} className="btn-soft btn-big">Look at a sample first</button>}
      </div>
    </Page>
  );

  const titles = ['About you', 'Your usual prices', 'Payments and WhatsApp'];
  const subs = ['Aapke baare mein', 'Ek tiffin kitne ka? You can give any customer a different price.', 'Both are optional. You can skip.'];
  const big = LANGS.filter((l) => l.code === 'en' || l.code === 'hi').sort((x) => (x.code === 'en' ? -1 : 1));
  const rest = LANGS.filter((l) => l.code !== 'en' && l.code !== 'hi');
  const digits = v.phone.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '').length;
  return (
    <Page>
      <div className="px-3 pt-4">
        <div className="flex items-center justify-between">
          <button aria-label="Back" onClick={() => setStep(at > 0 ? order[at - 1] : 'welcome')} className="grid h-11 w-11 place-items-center rounded-full"><Icon name="back" className="rtl:-scale-x-100" /></button>
          <span className="pe-3 text-[14px] text-muted">Step {at + 1} of 3</span>
        </div>
        <div className="mx-3 mt-3 h-1 rounded-full bg-line"><div className="h-full rounded-full bg-ink transition-all" style={{ width: `${((at + 1) / 3) * 100}%` }} /></div>
      </div>
      <div className="px-6 pt-7">
        <h1 className="title">{titles[at]}</h1>
        <p className="mt-1.5 text-[15px] text-muted">{subs[at]}</p>
      </div>

      {step === 'you' && (
        <Body>
          <Label text="Your name"><input data-testid="owner" autoFocus value={v.owner} maxLength={40} onChange={(e) => setV({ ...v, owner: e.target.value })} placeholder="e.g. Sunita" className="field" /></Label>
          <Label text="Business name"><input data-testid="biz-name" value={v.name} maxLength={50} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="e.g. Annapurna Tiffin Services" className="field" /></Label>
          <div data-testid="lang" role="radiogroup" aria-label="Language">
            <div className="mb-2 text-[15px] font-medium">Language</div>
            <div className="grid grid-cols-2 gap-2.5">
              {big.map((l) => <button key={l.code} role="radio" aria-checked={lang === l.code} data-lang={l.code} onClick={() => setLang(l.code)} className={`btn btn-big ${lang === l.code ? 'bg-ink text-white' : 'bg-fill2'}`}>{l.code === 'hi' ? 'हिन्दी Hindi' : 'English'}</button>)}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {rest.map((l) => <button key={l.code} role="radio" aria-checked={lang === l.code} aria-label={l.english} data-lang={l.code} onClick={() => setLang(l.code)} className={`chip ${lang === l.code ? '!bg-ink text-white' : ''}`}>{l.name}</button>)}
            </div>
          </div>
        </Body>
      )}

      {step === 'prices' && <Body><PriceFields value={services} onChange={setServices} /><p className="text-[14px] text-muted">A meal is charged when it is delivered. Days off and missed meals are not charged.</p></Body>}

      {step === 'pay' && (
        <Body>
          <div>
            <Label text="UPI ID"><input data-testid="upi" value={v.upi} maxLength={60} autoCapitalize="off" onChange={(e) => setV({ ...v, upi: e.target.value.trim() })} placeholder="e.g. sunita@okaxis" className="field" /></Label>
            {!upiOk ? <p role="alert" className="mt-2 text-[14px] text-red-700">That does not look like a UPI ID (name@bank).</p>
              : v.upi.trim() ? <p className="mt-2 flex items-center gap-1.5 text-[14px] text-muted"><Icon name="tick" size={16} />Looks right. Used for QR codes in reminders.</p>
              : <p className="mt-2 text-[14px] text-muted">For payment QR codes and links in reminders. Zubaani never touches the money.</p>}
          </div>
          <div>
            <Label text="Your WhatsApp number"><input data-testid="wa" type="tel" inputMode="tel" value={v.phone} maxLength={16} onChange={(e) => setV({ ...v, phone: e.target.value.replace(/[^\d+ -]/g, '') })} placeholder="e.g. 98765 43210" className="field" /></Label>
            {!phoneOk && <p role="alert" className="mt-2 text-[14px] text-red-700">{digits > 0 && digits < 10 ? `${10 - digits} more digit${10 - digits === 1 ? '' : 's'} needed (10 digits)` : 'Enter a 10-digit mobile number.'}</p>}
            <p className="mt-1 text-[14px] text-muted">We send your day’s summary here, to you only. Messages open in WhatsApp; you press send.</p>
          </div>
        </Body>
      )}

      <div className="sticky bottom-0 mt-auto bg-white px-6 pb-6 pt-4">
        {step === 'pay'
          ? <button data-testid="finish" disabled={!upiOk || !phoneOk} onClick={finish} className="btn-main btn-big w-full">Start using {v.name.trim() || 'Zubaani'}</button>
          : <button data-testid="next" onClick={() => setStep(order[at + 1])} className="btn-main btn-big w-full">Continue</button>}
        <p className="mt-2 text-center text-[13px] text-muted">You can change these any time in Settings.</p>
      </div>
    </Page>
  );
}

/** What one lunch and one dinner cost, unless a customer has a price of their own. */
export function PriceFields({ value, onChange }: { value?: Service[]; onChange: (s: Service[]) => void }) {
  const base = tradeOf('tiffin').services, list = base.map((b) => value?.find((x) => x.name === b.name) ?? b), [v, setV] = useState(list.map((x) => String(x.price)));
  return (
    <div className="grid grid-cols-2 gap-3">
      {base.map((b, i) => <Label key={b.name} text={`${b.name.split(' ')[0]}, ₹`}><input data-testid={`price-${b.name.split(' ')[0].toLowerCase()}`} inputMode="numeric" value={v[i]} className="field tabular-nums"
        onChange={(e) => { const next = v.map((x, k) => (k === i ? e.target.value.replace(/\D/g, '').slice(0, 4) : x)); setV(next); if (next.every((x) => Number(x) > 0)) onChange(base.map((x, k) => ({ ...x, price: Number(next[k]) }))); }} /></Label>)}
    </div>
  );
}

const Page = ({ children }: { children: React.ReactNode }) => <div className="flex h-full flex-col overflow-y-auto bg-white">{children}</div>;
const Body = ({ children }: { children: React.ReactNode }) => <div className="space-y-6 px-6 pb-4 pt-6">{children}</div>;
function Label({ text, note, children }: { text: string; note?: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-2 block text-[15px] font-medium">{text} {note && <span className="font-normal text-muted">{note}</span>}</span>{children}</label>;
}
