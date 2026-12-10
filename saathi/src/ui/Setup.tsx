// First run: who you are, what your business does in your own words, how you get paid,
// then the parts of the app that fit, suggested with the reason, chosen by the owner.
// Everything here can be changed later in Settings → Business and layout.
import { useMemo, useState } from 'react';
import { store, useShop } from '../store';
import { Feature, FEATURES, suggest, Suggestion, TRADES, TradeId, tradeOf } from '../core/trades';
import { LANGS, Lang } from '../core/lang/langs';
import { validUpiId } from '../core/khata';
import { waNumber } from '../statement';
import { Icon, IconName } from './kit';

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
      <div className="flex flex-1 flex-col justify-center px-6">
        <Brand />
        <h1 className="mt-6 text-[30px] font-bold leading-tight">Run your business by talking.</h1>
        <p className="mt-3 text-[17px] text-muted">For any small business: a shop, a parlour, a tiffin service, a tailor, a tuition class.</p>
        <ul className="mt-6 space-y-3 text-[15px]">
          {([['chat', 'Say it in your language', '“Priya kal 4 baje facial” · “Sharma ji 500 udhaar”'], ['check', 'It reads back before saving', 'Nothing is saved without your yes'], ['sun', 'Your day in one screen', 'What’s next, money in, who to remind'], ['lock', 'Private and offline', 'No sign-up. Data stays on this phone']] as [IconName, string, string][]).map(([icon, head, sub]) => (
            <li key={head} className="flex gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-canvas"><Icon name={icon} size={18} /></span><span><span className="block font-semibold">{head}</span><span className="block text-sm text-muted">{sub}</span></span></li>
          ))}
        </ul>
      </div>
      <div className="grid gap-2 px-6 pb-8">
        <button data-testid="begin" onClick={() => setStep('you')} className="btn-main py-3.5 text-base">Set up my business</button>
        <button data-testid="see-example" onClick={() => setStep('examples')} className="btn-line py-3.5 text-base">See an example business first</button>
      </div>
    </Page>
  );

  if (step === 'examples') return (
    <Page>
      <Top back={() => setStep('welcome')} title="Try an example" />
      <p className="px-6 text-muted">A sample business with customers, money and work already in it. You can start your own any time from Settings.</p>
      <div className="mt-4 grid grid-cols-2 gap-2 px-6 pb-8">
        {TRADES.filter((t) => t.id !== 'other').map((t) => (
          <button key={t.id} data-trade={t.id} onClick={() => store.loadDemo(t.id)} className="flex items-center gap-2.5 rounded-2xl border border-line px-3 py-3.5 text-start text-[15px] font-medium active:bg-canvas">
            <Icon name={t.icon as IconName} size={22} />{t.short}
          </button>
        ))}
      </div>
    </Page>
  );

  return (
    <Page>
      <Top back={() => setStep(at > 0 ? order[at - 1] : 'welcome')} title={['About you', 'Your business', 'Payments and WhatsApp', 'Your app'][at]} progress={(at + 1) / order.length} />

      {step === 'you' && (
        <Body>
          <Label text="Your name" note="(Aapka naam)"><input data-testid="owner" autoFocus value={v.owner} maxLength={40} onChange={(e) => setV({ ...v, owner: e.target.value })} placeholder="e.g. Riya" className="field" /></Label>
          <Label text="Business name" note="(Dukaan / business ka naam)"><input data-testid="biz-name" value={v.name} maxLength={50} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="e.g. Riya Beauty Parlour" className="field" /></Label>
          <Label text="Language" note="(Bhasha)">
            <select data-testid="lang" value={lang} onChange={(e) => store.update((s) => ({ ...s, settings: { ...s.settings, lang: e.target.value as Lang } }))} className="field">
              {LANGS.map((l) => <option key={l.code} value={l.code}>{l.name === l.english ? l.english : `${l.english} · ${l.name}`}</option>)}
            </select>
          </Label>
        </Body>
      )}

      {step === 'work' && (
        <Body>
          <Label text="What does your business do?" note="In your own words. Kya kaam karte hain?">
            <textarea data-testid="describe" autoFocus value={v.description} maxLength={400} rows={4} onChange={(e) => { setV({ ...v, description: e.target.value }); setPicked(null); }}
              placeholder="e.g. Tiffin service, 30 daily customers, monthly billing" className="field resize-none leading-relaxed" />
          </Label>
          <p className="-mt-2 text-sm text-muted">Tip: use the mic on your keyboard to speak it.</p>
          <div>
            <div className="mb-2 text-sm font-semibold text-muted">Or start from one of these</div>
            <div className="space-y-2">
              {EXAMPLES.map((e) => <button key={e} onClick={() => { setV({ ...v, description: e }); setPicked(null); }} className="block w-full rounded-xl border border-line px-3 py-2 text-start text-sm active:bg-canvas">{e}</button>)}
            </div>
          </div>
        </Body>
      )}

      {step === 'pay' && (
        <Body>
          <Label text="UPI ID" note="optional">
            <input data-testid="upi" value={v.upi} maxLength={60} autoCapitalize="off" onChange={(e) => setV({ ...v, upi: e.target.value.trim() })} placeholder="e.g. riya@okaxis" className="field" />
          </Label>
          {!upiOk && <p role="alert" className="-mt-2 text-sm text-red-700">That does not look like a UPI ID (name@bank).</p>}
          <p className="-mt-2 text-sm text-muted">Used for payment QR codes and links in reminders, so customers can pay you directly. Saathi never touches the money.</p>
          <Label text="Your WhatsApp number" note="optional">
            <input data-testid="wa" type="tel" inputMode="tel" value={v.phone} maxLength={16} onChange={(e) => setV({ ...v, phone: e.target.value.replace(/[^\d+ -]/g, '') })} placeholder="e.g. 98765 43210" className="field" />
          </Label>
          {!phoneOk && <p role="alert" className="-mt-2 text-sm text-red-700">Enter a 10-digit mobile number.</p>}
          <p className="-mt-2 text-sm text-muted">Reminders and “your order is ready” messages open in your WhatsApp with the text written; you press send. You can also send yourself the day’s summary.</p>
        </Body>
      )}

      {step === 'pick' && (
        <Body>
          <div data-testid="analysis" className="flex gap-3 rounded-2xl bg-ink p-4 text-white">
            <Icon name="spark" size={18} className="mt-0.5 opacity-80" />
            <p className="text-[15px] leading-relaxed">{analysisLine(v.description, analysis.trade, analysis.suggestions)}</p>
          </div>
          <FeaturePicker suggestions={analysis.suggestions} value={chosen} onChange={setPicked} />
        </Body>
      )}

      <div className="sticky bottom-0 mt-auto bg-white px-6 pb-6 pt-3">
        {step === 'pick'
          ? <button data-testid="finish" onClick={finish} className="btn-main w-full py-3.5 text-base">Start using {v.name.trim() || 'my app'}</button>
          : <button data-testid="next" disabled={(step === 'pay' && (!upiOk || !phoneOk))} onClick={() => setStep(order[at + 1])} className="btn-main w-full py-3.5 text-base">{step === 'work' && !v.description.trim() ? 'Skip' : 'Next'}</button>}
        {step === 'pick' && <p className="mt-2 text-center text-xs text-muted">You can change these any time in Settings.</p>}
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
export function FeaturePicker({ suggestions, value, onChange }: { suggestions?: Suggestion[]; value: Feature[]; onChange: (f: Feature[]) => void }) {
  return (
    <ul className="space-y-2" data-testid="features">
      {FEATURES.map((f) => {
        const on = value.includes(f.id);
        const why = suggestions?.find((x) => x.feature === f.id)?.reason;
        return (
          <li key={f.id}>
            <button role="switch" aria-checked={on} data-feature={f.id} onClick={() => onChange(on ? value.filter((x) => x !== f.id) : [...value, f.id])}
              className={`flex w-full items-start gap-3 rounded-2xl border p-3.5 text-start transition ${on ? 'border-ink' : 'border-line'}`}>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{f.name}</span>
                <span className="block text-sm text-muted">{f.what}</span>
                {why && <span className={`mt-1 block text-xs ${on ? 'text-ink' : 'text-muted'}`}>{why}</span>}
              </span>
              <span aria-hidden className={`mt-0.5 flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 transition ${on ? 'justify-end bg-ink' : 'justify-start bg-line'}`}><span className="h-5 w-5 rounded-full bg-white shadow" /></span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const Page = ({ children }: { children: React.ReactNode }) => <div className="flex h-full flex-col overflow-y-auto bg-white">{children}</div>;
const Body = ({ children }: { children: React.ReactNode }) => <div className="space-y-5 px-6 pb-4 pt-2">{children}</div>;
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
  return <label className="block"><span className="mb-1.5 block text-[15px] font-semibold">{text} {note && <span className="font-normal text-muted">{note}</span>}</span>{children}</label>;
}
