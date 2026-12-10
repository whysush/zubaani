import { useEffect, useState } from 'react';
import { AssistantContext, useAssistant, useAssistantCtx } from './useAssistant';
import { AssistantCard, LevelMeter, MicIcon } from './ui/Assistant';
import { DueAlert } from './ui/Todo';
import { Customers, CustomerDetail, SettingsTab } from './ui/Tabs';
import { Icon, IconName } from './ui/kit';
import { VoiceSetup } from './ui/Voice';
import { LockGate, PinDialog } from './ui/Shop';
import { Setup } from './ui/Setup';
import { TodayTab } from './ui/Today';
import { partsOf, WorkPart, WorkTab, partLabel, BookingCard, JobCard } from './ui/Work';
import { MoneyTab } from './ui/Money';
import { Composer } from './ui/Composer';
import { store, useShop } from './store';
import { native } from './voice/native';
import { examplesFor, featuresOf, layoutOf, suggest, TRADES, TradeId, tradeOf } from './core/trades';
import { FeaturePicker } from './ui/Setup';
import { formatINR } from './core/numbers';

type Tab = 'today' | 'work' | 'people' | 'money';

/** On a real phone the app fills the screen; on a desktop it is shown in a demo phone. */
function useIsPhone() {
  const q = '(max-width: 700px), (display-mode: standalone)';
  const [phone, setPhone] = useState(() => !!native || window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const f = () => setPhone(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  return phone;
}

export default function App() {
  const phone = useIsPhone();
  const shop = useShop();
  const [tab, setTab] = useState<Tab>('today');
  const [part, setPart] = useState<WorkPart | null>(null); // null: the trade's main part
  const [money, setMoney] = useState<'in' | 'collect'>('in');
  const [customer, setCustomer] = useState<string | null>(null);
  const [settings, setSettings] = useState(false);
  const go = (t: Tab) => { if (t !== 'work') setPart(null); setTab(t); setCustomer(null); setSettings(false); };
  const assistant = useAssistant({
    locked: false,
    surface: 'app',
    onNavigate: (id) => { go('people'); setCustomer(id); },
    onCollect: () => { setMoney('collect'); go('money'); },
    onDeliveries: () => { go('work'); setPart('plans'); },
    onTodos: () => { go('work'); setPart('todo'); },
  });
  const ready = !!shop.profile?.setUp;
  const app = ready
    ? <Shell tab={tab} go={go} part={part} setPart={setPart} money={money} setMoney={setMoney} customer={customer} setCustomer={setCustomer} settings={settings} setSettings={setSettings} />
    : <Setup />;

  return (
    <AssistantContext.Provider value={assistant}>
      <PinDialog />
      {phone ? <div className="safe-area flex h-[100dvh] flex-col bg-white">{app}</div> : (
        <div className="flex min-h-screen flex-wrap items-start justify-center gap-10 bg-[#f1f1ef] p-4 lg:p-8">
          <div className="relative flex h-[844px] w-[390px] flex-col overflow-hidden rounded-[44px] border-[10px] border-ink bg-white shadow-2xl">{app}</div>
          <SidePanel onPick={() => { go('today'); }} />
        </div>
      )}
    </AssistantContext.Provider>
  );
}

function Shell({ tab, go, part, setPart, money, setMoney, customer, setCustomer, settings, setSettings }: {
  tab: Tab; go: (t: Tab) => void; part: WorkPart | null; setPart: (p: WorkPart | null) => void; money: 'in' | 'collect'; setMoney: (m: 'in' | 'collect') => void;
  customer: string | null; setCustomer: (id: string | null) => void; settings: boolean; setSettings: (b: boolean) => void;
}) {
  const shop = useShop();
  const a = useAssistantCtx();
  const trade = tradeOf(shop.profile?.trade);
  const parts = partsOf(shop.profile);
  const work = part && parts.includes(part) ? part : parts[0];
  const [today] = useState(() => new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }));
  const busy = !!a.reply || a.mic.listening || a.mic.thinking || a.voiceSetup || !!a.undo;
  const toWork = (p: WorkPart) => { go('work'); setPart(p); };
  return (
    <>
      <SaveWarning />
      {!native && <DueAlert />}
      <header className="flex items-center gap-3 px-4 pb-2 pt-4">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-ink text-white"><Icon name={trade.icon as IconName} size={20} /></span>
        <div className="min-w-0 flex-1">
          <div data-testid="biz" className="truncate text-[17px] font-bold leading-tight">{shop.profile?.name || trade.short}</div>
          <div className="truncate text-[13px] text-muted">{trade.short} · {today}</div>
        </div>
        <button aria-label="Settings" data-testid="open-settings" onClick={() => setSettings(!settings)} className={`grid h-10 w-10 place-items-center rounded-full ${settings ? 'bg-ink text-white' : 'text-ink'}`}><Icon name={settings ? 'close' : 'gear'} size={20} /></button>
      </header>
      <main className="relative flex-1 overflow-y-auto">
        <LockGate>
          {settings ? <SettingsScreen /> : customer ? (
            <div><CustomerDetail id={customer} back={() => setCustomer(null)} /><CustomerWork id={customer} /></div>
          ) : (
            <>
              {tab === 'today' && <TodayTab open={(id) => { go('people'); setCustomer(id); }} go={(w) => (w === 'money' ? (setMoney('in'), go('money')) : w === 'collect' ? (setMoney('collect'), go('money')) : toWork(w))} />}
              {tab === 'work' && <WorkTab part={work} setPart={setPart} open={(id) => { go('people'); setCustomer(id); }} />}
              {tab === 'people' && <div className="px-4 pb-6"><Customers open={setCustomer} onCollect={() => { setMoney('collect'); go('money'); }} /></div>}
              {tab === 'money' && <MoneyTab key={money} show={money} open={(id) => { go('people'); setCustomer(id); }} />}
            </>
          )}
        </LockGate>
      </main>
      <div className={`shrink-0 border-t border-line bg-white ${busy ? 'shadow-sheet' : ''}`}>
        {busy && <div className="max-h-[52vh] overflow-y-auto pb-1"><AssistantCard source="app" /><LevelMeter /><VoiceSetup /></div>}
        <Composer />
      </div>
      <nav className="flex border-t border-line bg-white pb-1 text-[12px]">
        {([['today', 'sun', 'Today', 'Aaj'], ['work', 'briefcase', 'Work', 'Kaam'], ['people', 'users', trade.person[1], 'Log'], ['money', 'wallet', 'Money', 'Paisa']] as [Tab, IconName, string, string][]).filter(([k]) => k !== 'money' || featuresOf(shop.profile).some((f) => f === 'money' || f === 'khata')).filter(([k]) => k !== 'work' || parts.length > 0).map(([k, icon, l, hi]) => (
          <button key={k} data-tab={k} onClick={() => go(k)} aria-current={tab === k && !settings && !customer ? 'page' : undefined} className={`flex min-h-[58px] flex-1 flex-col items-center justify-center gap-0.5 ${tab === k ? 'font-semibold text-ink' : 'text-muted'}`}>
            <span className={`grid h-7 w-12 place-items-center rounded-full ${tab === k ? 'bg-ink text-white' : ''}`}><Icon name={icon} size={19} /></span>
            <span className="leading-tight">{l}{shop.settings.lang === 'hi' && <span className="font-normal opacity-70"> · {hi}</span>}</span>
          </button>
        ))}
      </nav>
    </>
  );
}

/** Everything open for one person: their orders and bookings, under their khata. */
function CustomerWork({ id }: { id: string }) {
  const shop = useShop();
  const jobs = (shop.jobs ?? []).filter((j) => j.customerId === id && j.status !== 'cancelled').sort((a, b) => b.createdAt - a.createdAt).slice(0, 10);
  const bookings = (shop.bookings ?? []).filter((b) => b.customerId === id && b.status !== 'cancelled').sort((a, b) => b.at - a.at).slice(0, 10);
  const paid = (shop.income ?? []).filter((x) => x.customerId === id && !x.cancelled).reduce((s, x) => s + x.amount, 0);
  if (!jobs.length && !bookings.length && !paid) return null;
  return (
    <div data-testid="customer-work" className="space-y-3 px-4 pb-8">
      {paid > 0 && <div className="text-sm text-muted">Paid for work in all: <span className="font-semibold text-ink">{formatINR(paid)}</span></div>}
      {jobs.length > 0 && <><h3 className="text-[13px] font-semibold uppercase tracking-wide text-muted">Orders</h3><ul className="space-y-2">{jobs.map((j) => <JobCard key={j.id} j={j} />)}</ul></>}
      {bookings.length > 0 && <><h3 className="text-[13px] font-semibold uppercase tracking-wide text-muted">Visits</h3><ul className="space-y-2">{bookings.map((b) => <BookingCard key={b.id} b={b} compact={b.status !== 'booked'} />)}</ul></>}
    </div>
  );
}

function SettingsScreen() {
  const shop = useShop();
  const p = shop.profile;
  const [v, setV] = useState({ owner: p?.owner ?? '', name: p?.name ?? '', description: p?.description ?? '', phone: p?.phone ?? '', stages: (p?.stages ?? []).join(', ') });
  const [fresh, setFresh] = useState<ReturnType<typeof suggest> | null>(null);
  const save = (change: Parameters<typeof store.setProfile>[0]) => store.setProfile(change);
  return (
    <div>
      <div className="space-y-3 p-4">
        <section className="space-y-3 rounded-2xl border border-line p-4">
          <h2 className="font-semibold">Business</h2>
          <label className="block text-sm text-muted">Your name<input data-testid="set-owner" value={v.owner} maxLength={40} onChange={(e) => setV({ ...v, owner: e.target.value })} onBlur={() => save({ owner: v.owner.trim() || undefined })} className="field mt-1" /></label>
          <label className="block text-sm text-muted">Business name<input data-testid="set-name" value={v.name} maxLength={50} onChange={(e) => setV({ ...v, name: e.target.value })} onBlur={() => { save({ name: v.name.trim() || undefined }); store.update((s) => ({ ...s, settings: { ...s.settings, shopName: v.name.trim() || s.settings.shopName } })); }} className="field mt-1" /></label>
          <label className="block text-sm text-muted">Your WhatsApp number<input type="tel" value={v.phone} maxLength={16} onChange={(e) => setV({ ...v, phone: e.target.value.replace(/[^\d+ -]/g, '') })} onBlur={() => save({ phone: v.phone.trim() || undefined })} className="field mt-1" /></label>
          <label className="block text-sm text-muted">What the business does
            <textarea data-testid="set-describe" rows={3} value={v.description} maxLength={400} onChange={(e) => setV({ ...v, description: e.target.value })} onBlur={() => save({ description: v.description.trim() || undefined })} className="field mt-1 resize-none" />
          </label>
          <button data-testid="suggest-again" onClick={() => { const r = suggest(v.description); setFresh(r); save({ description: v.description.trim() || undefined, trade: r.trade }); }} className="btn-line w-full text-sm"><Icon name="spark" size={16} />Suggest features again</button>
        </section>
        <section className="space-y-3 rounded-2xl border border-line p-4">
          <h2 className="font-semibold">Layout: what the app shows</h2>
          {fresh && <p className="text-sm">Suggestions updated from your description. Nothing changes until you switch it.</p>}
          <FeaturePicker suggestions={fresh?.suggestions} value={featuresOf(p)} onChange={(f) => save({ features: f })} />
          {featuresOf(p).includes('jobs') && (
            <label className="block text-sm text-muted">Order stages, in order (the last one closes it)
              <input data-testid="set-stages" value={v.stages} placeholder={layoutOf(p).job?.stages.join(', ')} onChange={(e) => setV({ ...v, stages: e.target.value })}
                onBlur={() => { const st = v.stages.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 6); save({ stages: st.length >= 2 ? st : undefined }); }} className="field mt-1" />
            </label>
          )}
        </section>
        <section className="rounded-2xl border border-line p-4">
          <h2 className="mb-1 font-semibold">Start again</h2>
          <p className="mb-3 text-sm text-muted">Go back to the welcome screen. Your data stays unless you also clear it below.</p>
          <button onClick={() => save({ setUp: false })} className="btn-line w-full text-sm">Open the setup again</button>
        </section>
      </div>
      <SettingsTab />
    </div>
  );
}

function SaveWarning() {
  useShop();
  return store.saveFailed() ? <div role="alert" className="bg-red-600 px-4 py-2 text-center font-semibold text-white">Could not save on this phone. Free some space, or export a backup.</div> : null;
}

/** Desktop only: what this is, and every trade's sample book one click away. */
function SidePanel({ onPick }: { onPick: () => void }) {
  const shop = useShop();
  const a = useAssistantCtx();
  const trade = tradeOf(shop.profile?.trade);
  const pick = (t: TradeId) => {
    if (shop.profile?.setUp && !confirm(`Load the sample ${tradeOf(t).short.toLowerCase()}? This replaces the data in this browser.`)) return;
    a.dismiss(); store.loadDemo(t); onPick();
  };
  return (
    <aside className="w-full max-w-md space-y-6 lg:sticky lg:top-8">
      <div>
        <div className="flex items-center gap-2 text-sm font-semibold tracking-wide text-muted"><span className="grid h-7 w-7 place-items-center rounded-lg bg-ink text-white"><Icon name="spark" size={16} /></span>ZUBAANI SAATHI</div>
        <h1 className="mt-3 text-3xl font-bold leading-tight">One voice assistant for any small business.</h1>
        <p className="mt-2 text-muted">A salon, a tiffin service, a laundry, a tailor, a tuition teacher and a kirana store all run on the same things: people, money, work and time. Describe your business in a sentence and Saathi suggests the parts you need. Then say things in your language: it files them in the right place, and always reads them back before saving.</p>
        <button data-testid="own-setup" onClick={() => { if (!shop.profile?.setUp || confirm('Set up your own business? The sample data stays until you clear it in Settings.')) { a.dismiss(); store.setProfile({ setUp: false }); } }} className="btn-main mt-4">Set up my own business</button>
      </div>
      <div>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Or try an example business</h2>
        <div className="grid grid-cols-3 gap-2">
          {TRADES.filter((t) => t.id !== 'other').map((t) => (
            <button key={t.id} data-demo={t.id} onClick={() => pick(t.id)} className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-start text-sm ${shop.profile?.trade === t.id && shop.profile.setUp ? 'border-ink bg-ink text-white' : 'border-line bg-white'}`}>
              <Icon name={t.icon as IconName} size={18} />{t.short}
            </button>
          ))}
        </div>
      </div>
      {shop.profile?.setUp && (
        <div>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Say these ({trade.short})</h2>
          <ul className="space-y-1.5">
            {[...new Set([...examplesFor(shop.profile), 'aaj kya hai'])].map((e) => (
              <li key={e} className="flex items-center gap-2 rounded-xl border border-line bg-white py-1.5 pe-1.5 ps-3">
                <span className="flex-1 text-[15px]">eg. {e}</span>
                <button onClick={() => a.send(e, 'app', undefined, 'tap')} className="btn-line min-h-[34px] px-3 py-1 text-sm">Try</button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-xs text-muted">Speech is turned into text on this computer. Nothing is uploaded. Works offline after the first visit. <a className="underline" href="../">The original Zubaani (kirana khata)</a></p>
    </aside>
  );
}

export { MicIcon, partLabel };
