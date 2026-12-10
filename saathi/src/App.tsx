import { useEffect, useState } from 'react';
import { AssistantContext, useAssistant, useAssistantCtx } from './useAssistant';
import { AssistantCard, isSlim, LevelMeter, ListeningScreen, MicIcon } from './ui/Assistant';
import { DueAlert } from './ui/Todo';
import { Customers, CustomerDetail, SettingsTab } from './ui/Tabs';
import { Group, Icon, IconName } from './ui/kit';
import { VoiceSetup } from './ui/Voice';
import { LockGate, PinDialog } from './ui/Shop';
import { Setup } from './ui/Setup';
import { TodayTab } from './ui/Today';
import { partsOf, WorkPart, WorkTab, partLabel, BookingCard, JobCard } from './ui/Work';
import { MoneyTab } from './ui/Money';
import { Composer } from './ui/Composer';
import { DELIVERED, store, useShop } from './store';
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
    onPage: (p) => {
      if (p === 'settings') { go('today'); setSettings(true); }
      else if (p === 'collect' || p === 'money') { setMoney(p === 'collect' ? 'collect' : 'in'); go('money'); }
      else if (p === 'today' || p === 'people') go(p);
      else { go('work'); setPart(p); }
    },
  });
  const ready = !!shop.profile?.setUp;
  const app = ready
    ? <Shell tab={tab} go={go} part={part} setPart={setPart} money={money} setMoney={setMoney} customer={customer} setCustomer={setCustomer} settings={settings} setSettings={setSettings} />
    : <Setup />;

  return (
    <AssistantContext.Provider value={assistant}>
      <PinDialog />
      {phone ? <div className="safe-area relative flex h-[100dvh] flex-col bg-white">{app}</div> : (
        <div className="flex min-h-screen flex-wrap items-start justify-center gap-x-24 gap-y-10 bg-[#EEEEEC] px-6 py-10 lg:px-20">
          <SidePanel onPick={() => { go('today'); }} />
          <div className="relative flex h-[min(844px,calc(100vh-80px))] min-h-[640px] w-[390px] shrink-0 lg:sticky lg:top-10 flex-col overflow-hidden rounded-[40px] bg-white shadow-[0_1px_2px_rgba(0,0,0,.06),0_20px_50px_rgba(0,0,0,.06)]">{app}</div>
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
  const sheet = !a.mic.listening && !a.mic.opening && ((!!a.reply && !isSlim(a.reply)) || a.mic.thinking || a.voiceSetup);
  const toWork = (p: WorkPart) => { go('work'); setPart(p); };
  const tabs = ([['today', 'home', 'Today'], ['work', 'clip', 'Work'], ['people', 'person', trade.person[1]], ['money', 'cash', 'Money']] as [Tab, IconName, string][])
    .filter(([k]) => k !== 'money' || featuresOf(shop.profile).some((f) => f === 'money' || f === 'khata')).filter(([k]) => k !== 'work' || parts.length > 0);
  return (
    <>
      <SaveWarning />
      {!native && <DueAlert />}
      <header className="flex min-h-[66px] shrink-0 items-center justify-between gap-3 pe-4 ps-6 pt-[18px]">
        {settings || customer
          ? <button onClick={() => (settings ? setSettings(false) : setCustomer(null))} className="-ms-3 flex h-12 items-center gap-1 px-3 text-[15px] font-medium"><Icon name="back" size={20} className="rtl:-scale-x-100" />Back</button>
          : <div data-testid="biz" className="min-w-0 truncate text-[15px] font-bold">{shop.profile?.name || trade.short}</div>}
        {!settings && !customer && <ModeToggle />}
        {!settings && <button aria-label="Settings" data-testid="open-settings" onClick={() => setSettings(true)} className="grid h-12 w-12 shrink-0 place-items-center rounded-full"><Icon name="gear" size={24} stroke={1.7} /></button>}
      </header>
      <main className="relative flex-1 overflow-y-auto">
        <LockGate>
          {settings ? <SettingsScreen /> : customer ? (
            <div><CustomerDetail id={customer} back={() => setCustomer(null)} /><CustomerWork id={customer} /></div>
          ) : (
            <>
              {tab === 'today' && <TodayTab open={(id) => { go('people'); setCustomer(id); }} go={(w) => (w === 'money' ? (setMoney('in'), go('money')) : w === 'collect' ? (setMoney('collect'), go('money')) : w === 'settings' ? setSettings(true) : toWork(w))} />}
              {tab === 'work' && <WorkTab part={work} setPart={setPart} open={(id) => { go('people'); setCustomer(id); }} />}
              {tab === 'people' && <Customers open={setCustomer} onCollect={() => { setMoney('collect'); go('money'); }} />}
              {tab === 'money' && <MoneyTab key={money} show={money} open={(id) => { go('people'); setCustomer(id); }} />}
            </>
          )}
        </LockGate>
      </main>
      {sheet && <div aria-hidden className="absolute inset-0 z-10 bg-black/[.28]" />}
      <div className="relative z-20 shrink-0 bg-white">
        {sheet && (
          <div role="dialog" aria-label="Zubaani" className="sheet-in absolute inset-x-0 bottom-full max-h-[min(70vh,600px)] overflow-y-auto rounded-t-[32px] bg-white px-6 pb-4 pt-3 shadow-sheet">
            <div className="mx-auto mb-5 h-1 w-10 rounded-full bg-[#DDD]" />
            <AssistantCard source="app" /><LevelMeter /><VoiceSetup />
          </div>
        )}
        <ListeningScreen />
        {!sheet && <div className="px-5 pb-3 empty:hidden"><AssistantCard source="app" /></div>}
        <div className="px-6 pb-2.5 pt-2 text-center text-[13px] text-muted">Saved on this phone · works offline</div>
        <Composer />
      </div>
      <nav aria-label="Main" className="grid shrink-0 border-t border-line bg-white px-3 pb-2 pt-2" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
        {tabs.map(([k, icon, l]) => {
          const on = tab === k && !settings && !customer;
          return (
            <button key={k} data-tab={k} onClick={() => go(k)} aria-current={on ? 'page' : undefined} className={`flex min-h-[56px] flex-col items-center justify-center gap-1 text-[12px] ${tab === k ? 'font-bold text-ink' : 'text-muted'}`}>
              <Icon name={icon} size={24} stroke={tab === k ? 2 : 1.7} />{l}
            </button>
          );
        })}
      </nav>
    </>
  );
}

/** Sample business or my own: a small switch. The two books never mix. */
export function ModeToggle({ big = false }: { big?: boolean }) {
  useShop();
  const a = useAssistantCtx();
  const sample = store.mode() === 'sample';
  if (DELIVERED) return null;
  return (
    <button role="switch" aria-checked={sample} data-testid="mode-toggle" onClick={() => { a.dismiss(); store.setMode(sample ? 'own' : 'sample'); }}
      title={sample ? 'Showing a sample business. Switch off for your own.' : 'Showing your business. Switch on to look at a sample.'}
      className={`flex shrink-0 items-center gap-2 rounded-full ${big ? 'bg-white py-2 pe-2 ps-4 text-[15px]' : 'h-9 bg-fill py-1 pe-1 ps-3 text-[13px]'} font-medium`}>
      <span>{big ? (sample ? 'Sample business' : 'My business') : 'Sample'}</span>
      <span aria-hidden dir="ltr" className={`relative inline-block shrink-0 rounded-full transition ${big ? 'h-7 w-12' : 'h-6 w-10'} ${sample ? 'bg-ink' : 'bg-off'}`}>
        <span className={`absolute top-[3px] rounded-full bg-white shadow-sm transition-all ${big ? 'h-[22px] w-[22px]' : 'h-[18px] w-[18px]'} ${sample ? (big ? 'left-[23px]' : 'left-[19px]') : 'left-[3px]'}`} />
      </span>
    </button>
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
    <div data-testid="customer-work" className="space-y-4 px-6 pb-10">
      {paid > 0 && <div className="text-[15px] text-muted">Paid for work in all: <span className="font-bold text-ink">{formatINR(paid)}</span></div>}
      {jobs.length > 0 && <div><h3 className="sec">Orders</h3><ul>{jobs.map((j) => <JobCard key={j.id} j={j} />)}</ul></div>}
      {bookings.length > 0 && <div><h3 className="sec">Visits</h3><ul className="space-y-5">{bookings.map((b) => <BookingCard key={b.id} b={b} compact={b.status !== 'booked'} />)}</ul></div>}
    </div>
  );
}

function SettingsScreen() {
  const shop = useShop();
  const p = shop.profile;
  const [v, setV] = useState({ owner: p?.owner ?? '', name: p?.name ?? '', description: p?.description ?? '', phone: p?.phone ?? '', stages: (p?.stages ?? []).join(', ') });
  const [fresh, setFresh] = useState<ReturnType<typeof suggest> | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const save = (change: Parameters<typeof store.setProfile>[0]) => store.setProfile(change);
  const row = (k: string, label: string, value: string, children: React.ReactNode) => (
    <div key={k}>
      <button onClick={() => setOpen(open === k ? null : k)} aria-expanded={open === k} className="flex min-h-[60px] w-full items-center gap-3 py-2.5 text-start">
        <span className="shrink-0 text-[17px]">{label}</span>
        <span className="min-w-0 flex-1 truncate text-end text-[15px] text-muted">{value}</span>
        <Icon name="chevron" size={18} className={`text-muted transition ${open === k ? 'rotate-90' : 'rtl:-scale-x-100'}`} />
      </button>
      {open === k && <div className="pb-4 [&_.field]:bg-white">{children}</div>}
    </div>
  );
  const stages = p?.stages?.length ? p.stages : layoutOf(p).job?.stages ?? [];
  return (
    <div className="space-y-8 px-6 pb-10 pt-3">
      <h1 className="title">Settings</h1>
      <Group title="Business">
        {row('owner', 'Your name', p?.owner ?? '', <><input data-testid="set-owner" aria-label="Your name" value={v.owner} maxLength={40} onChange={(e) => setV({ ...v, owner: e.target.value })} onBlur={() => save({ owner: v.owner.trim() || undefined })} className="field" /></>)}
        {row('name', 'Business name', p?.name ?? '', <><input data-testid="set-name" aria-label="Business name" value={v.name} maxLength={50} onChange={(e) => setV({ ...v, name: e.target.value })} onBlur={() => { save({ name: v.name.trim() || undefined }); store.update((s) => ({ ...s, settings: { ...s.settings, shopName: v.name.trim() || s.settings.shopName } })); }} className="field" /></>)}
        {row('phone', 'WhatsApp number', p?.phone ?? '', <><input type="tel" aria-label="Your WhatsApp number" value={v.phone} maxLength={16} onChange={(e) => setV({ ...v, phone: e.target.value.replace(/[^\d+ -]/g, '') })} onBlur={() => save({ phone: v.phone.trim() || undefined })} className="field" /></>)}
        {row('describe', 'What you do', tradeOf(p?.trade).short, <><textarea data-testid="set-describe" aria-label="What the business does" rows={3} value={v.description} maxLength={400} onChange={(e) => setV({ ...v, description: e.target.value })} onBlur={() => save({ description: v.description.trim() || undefined })} className="field resize-none" /></>)}
        <button data-testid="suggest-again" onClick={() => { const r = suggest(v.description); setFresh(r); save({ description: v.description.trim() || undefined, trade: r.trade }); }} className="block min-h-[60px] w-full py-3 text-start">
          <span className="block text-[17px] font-bold">Suggest features again</span>
          <span className="block text-[14px] text-muted">{fresh ? 'Updated from your description. Nothing changes until you switch it.' : 'Reads your description again'}</span>
        </button>
      </Group>
      <Group title="What the app shows">
        <FeaturePicker compact suggestions={fresh?.suggestions} value={featuresOf(p)} onChange={(f) => save({ features: f })} />
        {featuresOf(p).includes('jobs') && (
          <div>
            <button onClick={() => setOpen(open === 'stages' ? null : 'stages')} className="flex min-h-[60px] w-full items-center gap-3 py-2.5 text-start">
              <span className="min-w-0 flex-1"><span className="block text-[17px]">Order stages</span><span className="block text-[14px] text-muted">{stages.join(' → ')}</span></span>
              <span className="text-[15px] text-muted">Edit</span><Icon name="chevron" size={18} className="text-muted rtl:-scale-x-100" />
            </button>
            {open === 'stages' && (
              <label className="block pb-4 text-[14px] text-muted [&_.field]:bg-white">In order, with commas. The last one closes it.
                <input data-testid="set-stages" value={v.stages} placeholder={layoutOf(p).job?.stages.join(', ')} onChange={(e) => setV({ ...v, stages: e.target.value })}
                  onBlur={() => { const st = v.stages.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 6); save({ stages: st.length >= 2 ? st : undefined }); }} className="field mt-1" />
              </label>
            )}
          </div>
        )}
      </Group>
      <Group title="Start again">
        <button onClick={() => save({ setUp: false })} className="flex min-h-[60px] w-full items-center justify-between py-2.5 text-start text-[17px]">Open setup again<Icon name="chevron" size={18} className="text-muted rtl:-scale-x-100" /></button>
      </Group>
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
  const sample = store.mode() === 'sample';
  const pick = (t: TradeId) => {
    a.dismiss(); store.loadDemo(t); onPick();
  };
  return (
    <aside className="flex w-full max-w-[420px] flex-col">
      <div className="flex items-center justify-between gap-3"><div className="flex items-center gap-2.5"><span className="grid h-10 w-10 place-items-center rounded-[14px] bg-ink text-white"><Icon name="mic" size={20} /></span><span className="text-[18px] font-bold">Zubaani</span></div><ModeToggle big /></div>
      <h1 className="mt-7 text-[40px] font-bold leading-[1.15] tracking-[-0.03em]">Say it in your language. Zubaani keeps the book.</h1>
      <p className="mt-3.5 text-[17px] leading-normal text-[#555]">A voice assistant for small Indian businesses. Describe your business and Zubaani suggests the parts you need. Nothing is saved until you say yes.</p>
      {sample && shop.profile?.setUp && (
        <>
          <div className="sec mt-9">Try a sentence ({trade.short})</div>
          <div className="border-t border-line">
            {[...new Set([...examplesFor(shop.profile), 'aaj kya hai'])].slice(0, 6).map((e) => (
              <button key={e} onClick={() => a.send(e, 'app', undefined, 'tap')} className="flex min-h-[52px] w-full items-center gap-3 border-b border-line py-2 text-start text-[16px]">
                <span className="flex-1">“{e}”</span><Icon name="arrow" size={18} className="text-muted rtl:-scale-x-100" />
              </button>
            ))}
          </div>
        </>
      )}
      {sample && <>
      <div className="sec mt-7">Open a sample business</div>
      <div className="flex flex-wrap gap-2">
        {TRADES.filter((t) => t.id !== 'other').map((t) => (
          <button key={t.id} data-demo={t.id} onClick={() => pick(t.id)} className={`chip ${shop.profile?.trade === t.id && shop.profile.setUp ? '!bg-ink text-white' : '!bg-white'}`}>{t.short}</button>
        ))}
      </div>
      </>}
      {sample && <button data-testid="own-setup" onClick={() => { a.dismiss(); store.setMode('own'); }} className="btn-main btn-big mt-7 self-start px-7">Go to my own business</button>}
      <p className="mt-6 text-[13px] text-muted">In Chrome and Edge, speech goes to Google's speech service while you are online (you can turn this off in Settings). In Firefox, Firefox's own speech model is used where it has one, and it runs on this computer. Offline, it is turned into text on this computer and nothing is uploaded. <a className="underline" href="../">The original Zubaani (kirana khata)</a></p>
    </aside>
  );
}

export { MicIcon, partLabel };
