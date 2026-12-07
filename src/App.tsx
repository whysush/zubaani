import { useEffect, useState } from 'react';
import { AssistantContext, useAssistant, useAssistantCtx } from './useAssistant';
import { AssistantCard, FlowInput, LevelMeter, MicButton, MicIcon } from './ui/Assistant';
import { dueNow, DueAlert, TodoTab } from './ui/Todo';
import { Book, CustomerDetail, KhataTab, ReviewTab, SettingsTab } from './ui/Tabs';
import { Icon, IconName } from './ui/kit';
import { TryThese } from './ui/TryThese';
import { VoiceSetup } from './ui/Voice';
import { LockGate, PinDialog } from './ui/Shop';
import { store, useShop } from './store';
import { T, useT } from './useT';
import { native } from './voice/native';
import { formatDue } from './core/lang/format';
import { isActive } from './core/deliveries';
import { balanceOf } from './core/ledger';
import { formatINR } from './core/numbers';
import { Source } from './core/types';

type Surface = 'lock' | 'other' | 'app';
type Tab = 'khata' | 'kaam' | 'review' | 'settings';

/** On a real phone the app fills the screen; on a desktop it is shown in a demo phone. */
function useIsPhone() {
  const q = '(max-width: 700px), (display-mode: standalone)';
  const [phone, setPhone] = useState(() => !!native || window.matchMedia(q).matches);
  useEffect(() => {
    if (native) return;
    const m = window.matchMedia(q);
    const f = () => setPhone(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  return phone;
}

/** Android: keep reminders scheduled with the system, so they ring with the app closed. */
function useNativeReminders() {
  const shop = useShop();
  useEffect(() => {
    if (!native) return;
    const items = shop.tasks.filter((t) => t.status === 'open' && t.dueAt && t.dueAt > Date.now()).map((t) => ({
      id: t.id, at: t.dueAt!, title: 'Zubaani',
      text: [shop.customers.find((c) => c.id === t.customerId)?.name, t.text].filter(Boolean).join(' — '),
    }));
    native.syncReminders({ items }).catch(() => undefined);
  }, [shop.tasks, shop.customers]);
}

export default function App({ initial = 'app' }: { initial?: Surface }) {
  const [surface, setSurface] = useState<Surface>(initial);
  const phone = useIsPhone();
  useNativeReminders();
  const [tab, setTab] = useState<Tab>('khata');
  const [customer, setCustomer] = useState<string | null>(null);
  const [book, setBook] = useState<Book>('customers');
  const source: Source = surface === 'lock' ? 'lock' : surface === 'other' ? 'bubble' : 'app';
  const assistant = useAssistant({
    locked: surface === 'lock',
    surface: source,
    onNavigate: (id) => { if (native && initial !== 'app') return; setSurface('app'); setTab('khata'); setCustomer(id); },
    onCollect: () => { if (surface === 'app') { setTab('khata'); setBook('collect'); setCustomer(null); } },
    onDeliveries: () => { if (surface === 'app') { setTab('khata'); setBook('deliveries'); setCustomer(null); } },
    onTodos: () => { if (surface === 'app') { setTab('kaam'); setCustomer(null); } },
  });

  const app = <ZubaaniApp book={book} setBook={setBook} tab={tab} setTab={(t) => { setTab(t); setCustomer(null); }} customer={customer} setCustomer={setCustomer} framed={!phone} />;

  if (phone) {
    return (
      <AssistantContext.Provider value={assistant}>
      <PinDialog />
        {initial === 'app'
          ? <div className="safe-area flex h-[100dvh] flex-col bg-canvas">{app}</div>
          : <TalkOnly source={source} />}
      </AssistantContext.Provider>
    );
  }
  return (
    <AssistantContext.Provider value={assistant}>
      <PinDialog />
      <div className="flex min-h-screen flex-wrap items-start justify-center gap-8 bg-[#efefed] p-4 lg:p-8">
        <div className="flex flex-col items-center gap-3">
          <div className="flex rounded-full border border-line bg-white p-1">
            {([['app', 'Zubaani app'], ['lock', 'Lock screen'], ['other', 'Other app']] as const).map(([k, l]) => (
              <button key={k} onClick={() => setSurface(k)} className={`rounded-full px-4 py-1.5 text-sm font-semibold ${surface === k ? 'bg-brand-600 text-white' : 'text-muted'}`}>{l}</button>
            ))}
          </div>
          <div className="relative flex h-[844px] w-[390px] flex-col overflow-hidden rounded-[44px] border-8 border-ink bg-canvas shadow-xl">
            {surface === 'lock' && <LockScreen unlock={() => setSurface('app')} />}
            {surface === 'other' && <OtherApp />}
            {surface === 'app' && app}
          </div>
        </div>
        <div className="w-full max-w-md lg:sticky lg:top-8"><TryThese source={source} /></div>
      </div>
    </AssistantContext.Provider>
  );
}

/** Android lock screen and bubble: only the assistant. No accounts are ever drawn here. */
function TalkOnly({ source }: { source: Source }) {
  const { t } = useT();
  useEffect(() => { document.body.style.background = 'transparent'; }, []);
  const close = () => { native?.closeSurface().catch(() => undefined); };
  return (
    <div className="safe-area flex h-[100dvh] flex-col justify-end bg-black/60" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <SaveWarning />
      <div className="max-h-[90dvh] overflow-y-auto rounded-t-3xl bg-canvas pb-2 pt-2">
        <div className="flex items-center justify-between ps-4 pe-1 font-semibold">
          <span className="flex items-center gap-2">{source === 'lock' && <Icon name="lock" size={18} />}Zubaani</span>
          <button aria-label={t('close')} className="grid h-11 w-11 place-items-center text-muted" onClick={close}><Icon name="close" /></button>
        </div>
        <AssistantCard source={source} />
        <LevelMeter />
        <VoiceSetup />
        <FlowInput source={source} />
      </div>
    </div>
  );
}

function SaveWarning() {
  useShop(); // re-render after every save
  const { t } = useT();
  return store.saveFailed() ? <div role="alert" className="bg-red-600 px-4 py-2 text-center font-semibold text-white">{t('saveError')}</div> : null;
}

function StatusBar({ dark = false }: { dark?: boolean }) {
  const [t, setT] = useState(new Date());
  useEffect(() => { const i = setInterval(() => setT(new Date()), 30000); return () => clearInterval(i); }, []);
  return (
    <div dir="ltr" className={`flex justify-between px-6 pt-2 text-xs font-semibold ${dark ? 'text-white' : 'text-stone-700'}`}>
      <span>{t.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</span>
      <span>{navigator.onLine ? '4G ▮▮▮' : 'offline'}</span>
    </div>
  );
}

function ZubaaniApp({ book, setBook, tab, setTab, customer, setCustomer, framed }: { book: Book; setBook: (b: Book) => void; framed: boolean; tab: Tab; setTab: (t: Tab) => void; customer: string | null; setCustomer: (id: string | null) => void }) {
  const shop = useShop();
  const reviewCount = [...shop.ledger, ...shop.tasks.map((t) => ({ ...t, id: t.id })), ...shop.orders, ...shop.subscriptions.filter(isActive)]
    .filter((x) => (x as { source: string }).source === 'lock' && !shop.reviewed.includes(x.id) && (x as { kind?: string }).kind !== 'reversal').length;
  const due = dueNow(shop.tasks);
  return (
    <>
      {framed && <StatusBar />}
      <SaveWarning />
      {!native && <DueAlert />}
      <header className="px-5 pb-1 pt-3">
        <div className="text-xl font-bold">Zubaani</div>
        <div className="text-sm text-muted"><T k="tagline" /></div>
      </header>
      <main className="flex-1 overflow-y-auto"><LockGate>
        {customer ? <CustomerDetail id={customer} back={() => setCustomer(null)} /> : (
          <>
            {tab === 'khata' && <KhataTab open={setCustomer} book={book} setBook={setBook} />}
            {tab === 'kaam' && <TodoTab />}
            {tab === 'review' && <ReviewTab />}
            {tab === 'settings' && <SettingsTab />}
            {tab === 'settings' && !framed && <div className="px-4 pb-5"><TryThese source="app" /></div>}
          </>
        )}
      </LockGate></main>
      <div className="max-h-[65%] shrink-0 overflow-y-auto border-t border-line bg-canvas shadow-sheet">
        <AssistantCard source="app" />
        <LevelMeter />
        <VoiceSetup />
        <FlowInput source="app" />
      </div>
      <nav className={`grid grid-cols-4 border-t border-line bg-white text-xs font-medium ${framed ? 'pb-3' : ''}`}>
        {([['khata', 'book', 'tabKhata', 0], ['kaam', 'tasks', 'tabTasks', due], ['review', 'check', 'tabReview', reviewCount], ['settings', 'gear', 'tabSettings', 0]] as [Tab, IconName, string, number][]).map(([k, icon, l, badge]) => (
          <button key={k} data-tab={k} onClick={() => setTab(k)} aria-current={tab === k ? 'page' : undefined} className={`flex min-h-[60px] flex-col items-center justify-start gap-0.5 px-0.5 pb-1 pt-2 ${tab === k ? 'font-semibold text-ink' : 'text-muted'}`}>
            <span className="relative">
              <Icon name={icon} size={22} />
              {badge > 0 && <span className="absolute -end-3 -top-1 min-w-[16px] rounded-full bg-brand-600 px-1 text-center text-[10px] leading-4 text-white">{badge}</span>}
            </span>
            <span className="w-full text-center leading-tight"><T k={l} below soft="text-[11px] opacity-80" /></span>
          </button>
        ))}
      </nav>
    </>
  );
}

function LockScreen({ unlock }: { unlock: () => void }) {
  const [capture, setCapture] = useState(false);
  const a = useAssistantCtx();
  const now = new Date();
  return (
    <div className="flex h-full flex-col bg-[#161616] text-white">
      <StatusBar dark />
      <div className="mt-10 text-center">
        <div className="text-7xl font-thin">{now.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: false })}</div>
        <div className="mt-1 text-sm opacity-80">{now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
      </div>
      <div className="mx-3 mt-8 flex items-center gap-3 rounded-2xl bg-white/15 p-3 backdrop-blur">
        <button onClick={() => setCapture(true)} className="flex-1 text-left">
          <div className="text-xs opacity-70">Zubaani · now</div>
          <div className="font-semibold">Tap to speak (Bolne ke liye dabaayein)</div>
          <div className="text-xs opacity-70">Entries can only be added while locked</div>
        </button>
        <div onClick={() => setCapture(true)}><MicButton size={52} source="lock" /></div>
      </div>
      <div className="flex-1" />
      {(capture || a.reply || a.mic.listening || a.mic.opening || a.mic.thinking || a.voiceSetup) && (
        <div className="mx-2 mb-2 rounded-3xl bg-canvas pb-1 pt-3 text-ink">
          <div className="mb-1 flex items-center justify-between px-4 text-xs font-semibold text-stone-500">
            <span>Phone locked: adding only</span>
            <button onClick={() => { setCapture(false); a.dismiss(); }}>✕</button>
          </div>
          <AssistantCard source="lock" />
          <LevelMeter />
          <VoiceSetup />
          <FlowInput source="lock" compact />
        </div>
      )}
      <button onClick={unlock} className="mb-6 self-center rounded-full bg-white/15 px-5 py-2 text-sm">Unlock</button>
    </div>
  );
}

/** Some other app is open; the Zubaani bubble floats above it (Android "display over other apps"). */
function OtherApp() {
  const a = useAssistantCtx();
  const shop = useShop();
  const [open, setOpen] = useState(false);
  const due = shop.tasks.filter((t) => t.status === 'open');
  const last = shop.ledger.filter((e) => e.kind !== 'opening').slice(-3).reverse();
  return (
    <div className="relative flex h-full flex-col bg-black text-white">
      <StatusBar dark />
      <div className="mx-0 mt-2 aspect-video bg-neutral-800" />
      <div className="p-3">
        <div className="font-semibold">Cricket highlights: today's match</div>
        <div className="text-xs text-stone-400">Video app · 2.1M views</div>
        {[1, 2, 3, 4].map((i) => <div key={i} className="mt-3 flex gap-2"><div className="h-16 w-28 rounded bg-stone-800" /><div className="flex-1 space-y-2"><div className="h-3 rounded bg-stone-800" /><div className="h-3 w-2/3 rounded bg-stone-800" /></div></div>)}
      </div>

      {(open || a.reply || a.mic.listening || a.mic.opening || a.mic.thinking || a.voiceSetup) && (
        <div className="absolute inset-x-2 bottom-2 rounded-3xl bg-stone-100 pb-1 pt-3 text-stone-900 shadow-2xl">
          <div className="mb-1 flex items-center justify-between px-4 text-xs font-semibold text-stone-500">
            <span>Zubaani bubble</span>
            <button onClick={() => { setOpen(false); a.dismiss(); }}>✕</button>
          </div>
          {open && !a.reply && (
            <div className="mx-3 mb-2 space-y-1 rounded-2xl bg-white p-3 text-sm">
              <div className="font-semibold">To-do today: {due.length}</div>
              {due.slice(0, 3).map((t) => <div key={t.id}>• {t.text || t.item} {t.dueAt && <span className="text-stone-500">({formatDue('en', t.dueAt, t.hasTime ?? false)})</span>}</div>)}
              <div className="pt-1 font-semibold">Last 3 entries</div>
              {last.map((e) => <div key={e.id}>• {shop.customers.find((c) => c.id === e.customerId)?.name} {e.delta > 0 ? '+' : '−'}{formatINR(Math.abs(e.delta))} <span className="text-stone-500">({formatINR(balanceOf(shop.ledger, e.customerId))} due)</span></div>)}
            </div>
          )}
          <AssistantCard source="bubble" />
          <LevelMeter />
          <VoiceSetup />
          <FlowInput source="bubble" compact />
        </div>
      )}

      {/* floating 64px bubble: a tap talks and opens the small card */}
      <div className="absolute right-2 top-[420px] z-10" onClick={() => setOpen(true)}>
        <div className={`relative rounded-full ${a.mic.listening ? '' : 'opacity-90'}`}>
          <MicButton size={64} source="bubble" />
          {due.length > 0 && <span className="absolute -right-1 -top-1 rounded-full bg-red-600 px-1.5 text-xs font-bold">{due.length}</span>}
        </div>
      </div>
    </div>
  );
}

export { MicIcon };
