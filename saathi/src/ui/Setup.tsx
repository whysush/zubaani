// First run: who you are, what your business does in your own words, how you get paid,
// then the parts of the app that fit, suggested with the reason, chosen by the owner.
// Everything here can be changed later in Settings → Business and layout.
import { useMemo, useState } from 'react';
import { DELIVERED, store, useShop } from '../store';
import { Feature, FEATURES, suggest, Suggestion, TRADES, TradeId, tradeOf } from '../core/trades';
import { LANGS, Lang } from '../core/lang/langs';
import { validUpiId } from '../core/khata';
import { waNumber } from '../statement';
import { Icon, IconName, Switch } from './kit';

const EXAMPLES = [
  'Ladies beauty parlour. Regular clients come by appointment, a few pay at month end.',
  'Tiffin service. 30 customers take lunch daily, I bill them monthly. Party orders sometimes.',
  'Tailoring shop. Blouses and suits, I take an advance and give a date.',
  'Kirana shop. Many customers buy on udhaar. I buy stock from 3 suppliers.',
  'Maths tuition at home. 20 students, monthly fees.',
];

type Step = 'welcome' | 'examples' | 'you' | 'work' | 'pay' | 'pick';

export function Setup() {
  const shop = useShop();
  const [step, setStep] = useState<Step>('welcome');
  const [v, setV] = useState({ owner: '', name: '', description: '', upi: shop.settings.upiId ?? '', phone: '' });
  const [picked, setPicked] = useState<Feature[] | null>(null);
  const lang = shop.settings.lang;
  const setLang = (l: Lang) => store.update((s) => ({ ...s, settings: { ...s.settings, lang: l } }));
  const analysis = useMemo(() => suggest(v.description), [v.description]);
  const chosen = picked ?? analysis.suggestions.filter((s) => s.on).map((s) => s.feature);
  const upiOk = !v.upi.trim() || validUpiId(v.upi.trim());
  const phoneOk = !v.phone.trim() || !!waNumber(v.phone.trim());
  const order: Step[] = ['you', 'work', 'pay', 'pick'];
  const at = order.indexOf(step);

  const finish = () => {
    store.update((s) => ({ ...s, settings: { ...s.settings, upiId: v.upi.trim() || s.settings.upiId, shopName: v.name.trim() || s.settings.shopName } }));
    store.setProfile({ trade: analysis.trade, name: v.name.trim() || undefined, owner: v.owner.trim() || undefined, description: v.description.trim() || undefined, phone: v.phone.trim() || undefined, features: chosen, setUp: true });
  };

  if (step === 'welcome') return (
    <Page>
      <div className="px-6 pt-5"><div className="h-1 w-full rounded-full bg-line"><div className="h-full w-[20%] rounded-full bg-ink" /></div></div>
      <div className="flex flex-1 flex-col px-6 pt-12">
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-ink text-white"><Icon name="mic" size={24} /></span>
        <h1 className="mt-8 text-[34px] font-bold leading-[1.15] tracking-[-0.02em]">Say it in your language. Zubaani keeps the book.</h1>
        <p className="mt-3 text-[15px] text-muted">Boliye. Hisaab Zubaani rakhega.</p>
        <ul className="mt-8 space-y-3.5 text-[17px]">
          {([['person', 'People and khata'], ['calendar', 'Orders and appointments'], ['cash', 'Money in'], ['bell', 'Reminders']] as [IconName, string][]).map(([icon, text]) => (
            <li key={text} className="flex items-center gap-4"><Icon name={icon} size={20} stroke={1.7} />{text}</li>
          ))}
        </ul>
      </div>
      <div className="grid gap-2.5 px-6 pb-8 pt-6">
        <button data-testid="begin" onClick={() => setStep('you')} className="btn-main btn-big">Set up my business</button>
        {!DELIVERED && <button data-testid="see-example" onClick={() => setStep('examples')} className="btn-soft btn-big">See an example first</button>}
      </div>
    </Page>
  );

  if (step === 'examples') return (
    <Page>
      <div className="px-3 pt-4"><button aria-label="Back" onClick={() => setStep('welcome')} className="grid h-11 w-11 place-items-center rounded-full"><Icon name="back" className="rtl:-scale-x-100" /></button></div>
      <div className="px-6 pt-3">
        <h1 className="title">Look around first</h1>
        <p className="mt-1 text-[15px] text-muted">Pick one. It opens with sample data.</p>
      </div>
      <div className="mt-6 grid grid-cols-3 gap-2.5 px-6 pb-8">
        {TRADES.map((t) => (
          <button key={t.id} data-trade={t.id} onClick={() => store.loadDemo(t.id)} className="flex aspect-[1/0.95] flex-col items-center justify-center gap-2 rounded-3xl bg-fill px-2 text-center text-[15px] leading-tight active:bg-fill2">
            <Icon name={t.icon as IconName} size={24} stroke={1.7} />{t.short}
          </button>
        ))}
      </div>
    </Page>
  );

  const titles = ['About you', 'What do you do?', 'Payments and WhatsApp', 'Here is your app'];
  const subs = ['Aapke baare mein', 'Apne kaam ke baare mein ek-do line likhiye ya boliye.', 'Both are optional. You can skip.', analysisLine(v.description, analysis.trade, analysis.suggestions)];
  const big = LANGS.filter((l) => l.code === 'en' || l.code === 'hi').sort((x) => (x.code === 'en' ? -1 : 1));
  const rest = LANGS.filter((l) => l.code !== 'en' && l.code !== 'hi');
  const digits = v.phone.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '').length;
  return (
    <Page>
      <div className="px-3 pt-4">
        <div className="flex items-center justify-between">
          <button aria-label="Back" onClick={() => setStep(at > 0 ? order[at - 1] : 'welcome')} className="grid h-11 w-11 place-items-center rounded-full"><Icon name="back" className="rtl:-scale-x-100" /></button>
          <span className="pe-3 text-[14px] text-muted">Step {at + 2} of 5</span>
        </div>
        <div className="mx-3 mt-3 h-1 rounded-full bg-line"><div className="h-full rounded-full bg-ink transition-all" style={{ width: `${((at + 2) / 5) * 100}%` }} /></div>
      </div>
      <div className="px-6 pt-7">
        <h1 className="title">{titles[at]}</h1>
        <p data-testid={step === 'pick' ? 'analysis' : undefined} className="mt-1.5 text-[15px] text-muted">{subs[at]}</p>
      </div>

      {step === 'you' && (
        <Body>
          <Label text="Your name"><input data-testid="owner" autoFocus value={v.owner} maxLength={40} onChange={(e) => setV({ ...v, owner: e.target.value })} placeholder="e.g. Riya" className="field" /></Label>
          <Label text="Business name"><input data-testid="biz-name" value={v.name} maxLength={50} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="e.g. Riya Beauty Parlour" className="field" /></Label>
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

      {step === 'work' && (
        <Body>
          <textarea data-testid="describe" aria-label="What does your business do?" autoFocus value={v.description} maxLength={400} rows={4} onChange={(e) => { setV({ ...v, description: e.target.value }); setPicked(null); }}
            placeholder="e.g. Tiffin service, 30 daily customers, monthly billing. Tip: use your keyboard’s mic to say it." className="field resize-none !rounded-3xl !p-5 text-[18px] leading-relaxed" />
          {!DELIVERED && <div>
            <div className="sec">Or tap an example</div>
            <div>
              {EXAMPLES.map((e) => <button key={e} onClick={() => { setV({ ...v, description: e }); setPicked(null); }} className="block w-full border-b border-line py-3 text-start text-[15px] last:border-0">“{e}”</button>)}
            </div>
          </div>}
        </Body>
      )}

      {step === 'pay' && (
        <Body>
          <div>
            <Label text="UPI ID"><input data-testid="upi" value={v.upi} maxLength={60} autoCapitalize="off" onChange={(e) => setV({ ...v, upi: e.target.value.trim() })} placeholder="e.g. riya@okaxis" className="field" /></Label>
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

      {step === 'pick' && (
        <div className="px-6 pt-4"><FeaturePicker suggestions={analysis.suggestions} value={chosen} onChange={setPicked} /></div>
      )}

      <div className="sticky bottom-0 mt-auto bg-white px-6 pb-6 pt-4">
        {step === 'pick'
          ? <button data-testid="finish" onClick={finish} className="btn-main btn-big w-full">Start using {v.name.trim() || 'my app'}</button>
          : step === 'pay'
            ? <div className="flex items-center gap-3"><button onClick={() => { setV({ ...v, upi: '', phone: '' }); setStep('pick'); }} className="min-h-[60px] flex-1 text-[17px] text-muted">Skip</button><button data-testid="next" disabled={!upiOk || !phoneOk} onClick={() => setStep('pick')} className="btn-main btn-big flex-[1.4]">Continue</button></div>
            : <button data-testid="next" onClick={() => setStep(order[at + 1])} className="btn-main btn-big w-full">{step === 'work' && !v.description.trim() ? 'Skip' : 'Continue'}</button>}
        {step === 'pick' && <p className="mt-2 text-center text-[13px] text-muted">You can change these any time in Settings.</p>}
      </div>
    </Page>
  );
}

function analysisLine(description: string, trade: TradeId, s: Suggestion[]) {
  const on = s.filter((x) => x.on && !FEATURES.find((f) => f.id === x.feature)?.always).map((x) => FEATURES.find((f) => f.id === x.feature)!.name.toLowerCase());
  if (!description.trim()) return 'Here is a good starting set. Switch on anything else you need.';
  const kind = trade !== 'other' ? `Sounds like a ${tradeOf(trade).short.toLowerCase()}. ` : '';
  return `${kind}From what you wrote, these will help most: ${on.length ? on.join(', ') : 'money and to-dos'}. Change anything below.`;
}

/** Switch parts of the app on and off. Used on the setup screen and in Settings. */
export function FeaturePicker({ suggestions, value, onChange, compact = false }: { suggestions?: Suggestion[]; value: Feature[]; onChange: (f: Feature[]) => void; compact?: boolean }) {
  if (compact) {
    return (
      <div data-testid="features" className="contents">
        {FEATURES.map((f) => {
          const on = value.includes(f.id);
          const why = suggestions?.find((x) => x.feature === f.id)?.reason;
          return (
            <button key={f.id} role="switch" aria-checked={on} data-feature={f.id} onClick={() => onChange(on ? value.filter((x) => x !== f.id) : [...value, f.id])} className="flex min-h-[60px] w-full items-center gap-3 py-2.5 text-start">
              <span className="min-w-0 flex-1"><span className="block text-[17px]">{f.name}</span>{why && <span className="block text-[14px] text-muted">{why}</span>}</span>
              <Switch on={on} />
            </button>
          );
        })}
      </div>
    );
  }
  return (
    <ul data-testid="features">
      {FEATURES.map((f) => {
        const on = value.includes(f.id);
        const why = suggestions?.find((x) => x.feature === f.id)?.reason;
        return (
          <li key={f.id} className="border-b border-line last:border-0">
            <button role="switch" aria-checked={on} data-feature={f.id} onClick={() => onChange(on ? value.filter((x) => x !== f.id) : [...value, f.id])} className="flex min-h-[72px] w-full items-center gap-3 py-3 text-start">
              <span className="min-w-0 flex-1">
                <span className="block text-[17px]">{f.name}</span>
                <span className="block text-[14px] text-muted">{f.what}</span>
                {why && <span className="block text-[13px] italic text-ink">{why}</span>}
              </span>
              <Switch on={on} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const Page = ({ children }: { children: React.ReactNode }) => <div className="flex h-full flex-col overflow-y-auto bg-white">{children}</div>;
const Body = ({ children }: { children: React.ReactNode }) => <div className="space-y-6 px-6 pb-4 pt-6">{children}</div>;
const Brand = () => <div className="flex items-center gap-2 text-sm font-semibold tracking-wide text-muted"><span className="grid h-7 w-7 place-items-center rounded-lg bg-ink text-white"><Icon name="spark" size={16} /></span>ZUBAANI SAATHI</div>;
function Top({ back, title, progress }: { back: () => void; title: string; progress?: number }) {
  return (
    <div className="px-3 pb-3 pt-4">
      <div className="flex items-center gap-1">
        <button aria-label="Back" onClick={back} className="grid h-11 w-11 place-items-center rounded-full"><Icon name="back" /></button>
        <h1 className="text-xl font-bold">{title}</h1>
      </div>
      {progress !== undefined && <div className="mx-3 mt-2 h-1 overflow-hidden rounded-full bg-line"><div className="h-full bg-ink transition-all" style={{ width: `${progress * 100}%` }} /></div>}
    </div>
  );
}
function Label({ text, note, children }: { text: string; note?: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-2 block text-[15px] font-medium">{text} {note && <span className="font-normal text-muted">{note}</span>}</span>{children}</label>;
}
