// Settings for the shop: payments, exports, the app lock, what is stored, and the activity log.
// Also the PIN dialog, the lock screen of the app itself, and the printable statement.
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { store, useShop } from '../store';
import { T, useT } from '../useT';
import { ledgerCsv, statementRows, validUpiId, KIND_EN } from '../core/khata';
import { formatINR } from '../core/numbers';
import { placeText } from '../core/place';
import { addFingerprint, answer, askPin, checkFingerprint, fingerprintPossible, makeLock, pinMatches, setLockSource, useAsk, validPin } from '../security';
import { Field, Icon } from './kit';
import { makeQr } from '../qr';
import { upiLink } from '../core/khata';
import { pilotSummary, resetPilot } from '../pilot';

setLockSource(() => store.get().settings.lock);
const dayInput = (ts: number) => new Date(ts).toLocaleDateString('en-CA');
const fromDay = (v: string) => (v ? new Date(`${v}T00:00:00`).getTime() : undefined);
const toDay = (v: string) => (v ? new Date(`${v}T23:59:59.999`).getTime() : undefined);
const put = (s: Partial<ReturnType<typeof store.get>['settings']>) => store.update((d) => ({ ...d, settings: { ...d.settings, ...s } }));

export function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// ---------------- shop and payments ----------------
export function ShopSettings() {
  const shop = useShop();
  const { t } = useT();
  const s = shop.settings;
  const [v, setV] = useState({ shopName: s.shopName ?? '', upiId: s.upiId ?? '', bigAmount: String(s.bigAmount ?? 2000) });
  const [note, setNote] = useState('');
  const upiOk = !v.upiId.trim() || validUpiId(v.upiId);
  const limit = Number(v.bigAmount);
  const limitOk = Number.isFinite(limit) && limit >= 1 && limit <= 10_000_000;
  const changed = v.shopName.trim() !== (s.shopName ?? '') || v.upiId.trim() !== (s.upiId ?? '') || limit !== (s.bigAmount ?? 2000);
  return (
    <form data-testid="shop-settings" className="card space-y-3 p-4" onSubmit={async (e) => {
      e.preventDefault();
      if (!upiOk || !limitOk || !changed) return;
      // where customers' money goes, and how much needs a second yes, are protected by the PIN
      if ((v.upiId.trim() !== (s.upiId ?? '') || limit !== (s.bigAmount ?? 2000)) && !(await askPin('settings'))) return;
      put({ shopName: v.shopName.trim() || undefined, upiId: v.upiId.trim() || undefined, bigAmount: limit });
      store.log('settings', `shop name, UPI ID ${v.upiId.trim() ? 'set' : 'none'}, ask twice from ₹${limit}`);
      setNote(`✓ ${t('saved')}`);
    }}>
      <div className="font-semibold"><T k="shopPay" /></div>
      <Field label={<T k="shopName" />}>{(id) => <input id={id} data-testid="shop-name" value={v.shopName} maxLength={60} dir="auto" onChange={(e) => setV({ ...v, shopName: e.target.value })} className="field" />}</Field>
      <Field label={<T k="upiId" />} error={!upiOk}>{(id) => <input id={id} data-testid="upi-id" value={v.upiId} maxLength={80} inputMode="email" autoCapitalize="off" spellCheck={false} placeholder="name@okicici" onChange={(e) => setV({ ...v, upiId: e.target.value })} className="field" />}</Field>
      <Field label={<T k="bigLimit" />} error={!limitOk}>{(id) => <input id={id} data-testid="big-limit" value={v.bigAmount} inputMode="numeric" onChange={(e) => setV({ ...v, bigAmount: e.target.value.replace(/\D/g, '').slice(0, 8) })} className="field" />}</Field>
      <button data-testid="shop-save" disabled={!upiOk || !limitOk || !changed} className="btn-main w-full"><span><T k="save" /></span></button>
      {note && <div role="status" className="text-sm">{note}</div>}
    </form>
  );
}

// ---------------- export ----------------
export function ExportCard({ onPrint }: { onPrint: (p: PrintJob) => void }) {
  const shop = useShop();
  const { t } = useT();
  const [who, setWho] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const people = useMemo(() => [...shop.customers].sort((a, b) => a.name.localeCompare(b.name)), [shop.customers]);
  const filter = { customerId: who || undefined, from: fromDay(from), to: toDay(to) };
  const bad = filter.from !== undefined && filter.to !== undefined && filter.from > filter.to;
  const name = people.find((c) => c.id === who)?.name;
  return (
    <details data-testid="export" className="mt-8 [&[open]]:rounded-3xl [&[open]]:bg-fill [&[open]]:p-5 [&_.field]:bg-white">
      <summary className="min-h-[44px] cursor-pointer list-none py-2 text-[16px] font-medium underline underline-offset-[3px]">Download CSV or print</summary>
      <div className="mt-3 space-y-3">
      <Field label={<T k="customer" />}>{(id) => (
        <select id={id} data-testid="export-who" value={who} onChange={(e) => setWho(e.target.value)} className="field">
          <option value="">{t('allCustomers')}</option>
          {people.map((c) => <option key={c.id} value={c.id}>{[c.name, placeText(c, 'Flat')].filter(Boolean).join(', ')}</option>)}
        </select>
      )}</Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label={<T k="dateFrom" />} error={bad}>{(id) => <input id={id} data-testid="export-from" type="date" value={from} max={dayInput(Date.now())} onChange={(e) => setFrom(e.target.value)} className="field min-w-0 px-2" />}</Field>
        <Field label={<T k="dateTo" />} error={bad}>{(id) => <input id={id} data-testid="export-to" type="date" value={to} max={dayInput(Date.now())} onChange={(e) => setTo(e.target.value)} className="field min-w-0 px-2" />}</Field>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button data-testid="export-csv" disabled={bad} className="btn-line" onClick={async () => {
          if (!(await askPin('export'))) return;
          download(`zubaani-${name ? name.replace(/[^\p{L}\p{N}]+/gu, '-') : 'khata'}-${dayInput(Date.now())}.csv`, ledgerCsv(store.get(), filter), 'text/csv;charset=utf-8');
          store.log('export_csv', [name ?? 'all customers', from, to].filter(Boolean).join(' '));
        }}><span><T k="exportCsv" below /></span></button>
        <button data-testid="export-pdf" disabled={bad} className="btn-line" onClick={async () => {
          if (!(await askPin('export'))) return;
          store.log('export_pdf', [name ?? 'all customers', from, to].filter(Boolean).join(' '));
          onPrint(filter);
        }}><span><T k="exportPdf" below /></span></button>
      </div>
      </div>
    </details>
  );
}

// ---------------- printable statement (Print → Save as PDF) ----------------
export interface PrintJob { customerId?: string; from?: number; to?: number }
export function Printable({ job, done }: { job: PrintJob; done: () => void }) {
  const shop = useShop();
  useEffect(() => {
    const after = () => done();
    window.addEventListener('afterprint', after);
    const t = setTimeout(() => window.print(), 50);
    return () => { clearTimeout(t); window.removeEventListener('afterprint', after); };
  }, [done]);
  const upi = shop.settings.upiId && validUpiId(shop.settings.upiId) ? shop.settings.upiId : null;
  const people = shop.customers.filter((c) => (job.customerId ? c.id === job.customerId : shop.ledger.some((e) => e.customerId === c.id)));
  const day = (ts: number) => new Date(ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const span = [job.from && day(job.from), job.to && day(job.to)].filter(Boolean).join(' – ');
  let total = 0;
  const sheets = people.map((c) => {
    const s = statementRows(shop, c, job);
    total += s.closing;
    return (
      <section key={c.id} className="print-sheet">
        <h2>{c.name}{placeText(c, 'Flat') && <small> · {placeText(c, 'Flat')}</small>}</h2>
        <table>
          <thead><tr><th>Date</th><th>Item / reason</th><th>Type</th><th className="num">Amount</th></tr></thead>
          <tbody>
            {job.from !== undefined && <tr><td colSpan={3}>Balance before {day(job.from)}</td><td className="num">{s.text(s.before)}</td></tr>}
            {s.rows.map((e) => <tr key={e.id}><td>{day(e.ts)}</td><td>{e.item ?? ''}</td><td>{e.removed ? 'Taken off' : KIND_EN[e.kind]}{e.mode ? ` (${e.mode.toUpperCase()})` : ''}</td><td className="num">{s.text(e.delta)}</td></tr>)}
          </tbody>
          <tfoot><tr><td colSpan={3}>{job.to !== undefined ? `Balance on ${day(job.to)}` : 'Balance now'}</td><td className="num">{formatINR(s.closing)}</td></tr></tfoot>
        </table>
        {upi && s.closing > 0 && job.to === undefined && <PayQr link={upiLink(upi, shop.settings.shopName ?? '', s.closing, `${shop.settings.shopName ?? 'Zubaani'} khata`)} amount={s.closing} />}
      </section>
    );
  });
  return createPortal(
    <div id="print-root" data-testid="printable">
      <header><h1>{shop.settings.shopName ?? 'Zubaani'} — khata statement</h1><p>{span || 'All entries'} · printed {day(Date.now())}</p></header>
      {sheets}
      {people.length > 1 && <p className="print-total">Total due: {formatINR(total)}</p>}
      <p className="print-note">Reversed entries are left out; balances are the same as in the app.</p>
    </div>,
    document.body,
  );
}

/** "Scan to pay ₹X" on a printed statement. */
function PayQr({ link, amount }: { link: string; amount: number }) {
  const q = makeQr(link);
  return (
    <div className="print-qr" data-testid="print-qr">
      <svg viewBox={`0 0 ${q.size} ${q.size}`} width="110" height="110" shapeRendering="crispEdges"><path d={q.path} fill="#000" /></svg>
      <span>Scan with any UPI app to pay {formatINR(amount)}</span>
    </div>
  );
}

// ---------------- app lock ----------------
export function LockCard() {
  const shop = useShop();
  const { t } = useT();
  const lock = shop.settings.lock;
  const [pin, setPin] = useState('');
  const [again, setAgain] = useState('');
  const [editing, setEditing] = useState(false);
  const [finger, setFinger] = useState(false);
  const [note, setNote] = useState('');
  useEffect(() => { fingerprintPossible().then(setFinger); }, []);
  const ok = validPin(pin) && pin === again;
  const save = async () => {
    if (!ok || (lock && !(await askPin('lock')))) return;
    put({ lock: await makeLock(pin, { onOpen: lock?.onOpen, credentialId: lock?.credentialId }) });
    store.log('pin_set');
    setPin(''); setAgain(''); setEditing(false); setNote(`✓ ${t('saved')}`);
  };
  return (
    <div data-testid="lock-card" className="card space-y-3 p-4">
      <div className="font-semibold"><T k="lockTitle" /></div>
      <div className="text-sm text-muted"><T k="lockHelp" below /></div>
      {(!lock || editing) ? (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <div className="grid grid-cols-2 gap-2">
            <Field label={<T k="pin" />}>{(id) => <input id={id} data-testid="pin-new" type="password" inputMode="numeric" autoComplete="new-password" value={pin} maxLength={8} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} className="field" />}</Field>
            <Field label={<T k="pinAgain" />} error={!!again && pin !== again}>{(id) => <input id={id} data-testid="pin-again" type="password" inputMode="numeric" autoComplete="new-password" value={again} maxLength={8} onChange={(e) => setAgain(e.target.value.replace(/\D/g, ''))} className="field" />}</Field>
          </div>
          <button data-testid="pin-save" disabled={!ok} className="btn-main w-full"><span><T k="setPin" /></span></button>
        </form>
      ) : (
        <div className="space-y-2">
          <label className="flex min-h-[44px] items-center gap-3">
            <input type="checkbox" data-testid="lock-on-open" checked={!!lock.onOpen} className="h-5 w-5 accent-ink" onChange={async (e) => {
              const on = e.target.checked;
              if (!on && !(await askPin('lock'))) return;
              put({ lock: { ...lock, onOpen: on } }); store.log('settings', `ask for the PIN when the app opens: ${on ? 'on' : 'off'}`);
            }} /> <span><T k="lockOnOpen" /></span>
          </label>
          {finger && !lock.credentialId && <button data-testid="add-finger" className="btn-line w-full" onClick={async () => {
            if (!(await askPin('lock'))) return;
            try { put({ lock: { ...store.get().settings.lock!, credentialId: await addFingerprint() } }); store.log('fingerprint_added'); setNote(`✓ ${t('saved')}`); } catch { setNote(t('fingerFailed')); }
          }}><span><T k="addFinger" /></span></button>}
          {lock.credentialId && <div className="text-sm">✓ <T k="fingerOn" /></div>}
          <div className="grid grid-cols-2 gap-2">
            <button className="btn-line" onClick={() => setEditing(true)}><span><T k="changePin" /></span></button>
            <button data-testid="pin-remove" className="btn text-red-700" onClick={async () => {
              if (!(await askPin('lock'))) return;
              put({ lock: undefined }); store.log('pin_removed'); setNote(`✓ ${t('saved')}`);
            }}><span><T k="removePin" /></span></button>
          </div>
        </div>
      )}
      {note && <div role="status" className="text-sm">{note}</div>}
    </div>
  );
}

/** The one PIN dialog. Five wrong tries wait 30 seconds before the next. */
export function PinDialog() {
  const ask = useAsk();
  const shop = useShop();
  const { t } = useT();
  const [pin, setPin] = useState('');
  const [wrong, setWrong] = useState(0);
  const [until, setUntil] = useState(0);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (!ask) { setPin(''); } }, [ask]);
  useEffect(() => { if (until <= now) return; const i = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(i); }, [until, now]);
  const lock = shop.settings.lock;
  if (!ask || !lock) return null;
  const waiting = until > now;
  const tryPin = async () => {
    if (waiting || !validPin(pin)) return;
    if (await pinMatches(lock, pin)) { setWrong(0); answer(true); return; }
    const n = wrong + 1;
    setWrong(n); setPin('');
    store.log('pin_failed', ask.reason);
    if (n % 5 === 0) { setUntil(Date.now() + 30000); setNow(Date.now()); }
  };
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="pin-title">
      <form data-testid="pin-dialog" className="card w-full max-w-xs space-y-3 p-5" onSubmit={(e) => { e.preventDefault(); tryPin(); }}>
        <div id="pin-title" className="flex items-center gap-2 font-semibold"><Icon name="lock" size={18} /><T k="enterPin" /></div>
        <input data-testid="pin-input" type="password" inputMode="numeric" autoComplete="current-password" autoFocus value={pin} maxLength={8} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} aria-label={t('pin')} className="field text-center text-2xl tracking-widest" />
        {wrong > 0 && <div role="alert" className="text-sm text-red-700">{waiting ? t('pinWait', { n: Math.ceil((until - now) / 1000) }) : t('pinWrong')}</div>}
        <button data-testid="pin-ok" disabled={waiting || !validPin(pin)} className="btn-main w-full"><span><T k="unlockBtn" /></span></button>
        {lock.credentialId && <button type="button" data-testid="pin-finger" className="btn-line w-full" onClick={async () => { if (await checkFingerprint(lock.credentialId!)) answer(true); }}><span><T k="useFinger" /></span></button>}
        <button type="button" className="btn w-full text-sm text-muted" onClick={() => answer(false)}><span><T k="close" /></span></button>
      </form>
    </div>
  );
}

const AWAY = 5 * 60 * 1000;
/** With "ask when the app opens": nothing of the book is drawn until the PIN is given. */
export function LockGate({ children }: { children: React.ReactNode }) {
  const shop = useShop();
  const on = !!shop.settings.lock?.onOpen;
  const [open, setOpen] = useState(() => sessionStorage.getItem('saathi:open') === '1');
  useEffect(() => {
    if (!on) return;
    let hiddenAt = 0;
    const f = () => {
      if (document.hidden) hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > AWAY) { sessionStorage.removeItem('saathi:open'); setOpen(false); }
    };
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, [on]);
  useEffect(() => {
    if (!on || open) return;
    askPin('open').then((ok) => { if (ok) { sessionStorage.setItem('saathi:open', '1'); setOpen(true); } });
  }, [on, open]);
  if (on && !open) {
    return (
      <div data-testid="locked-app" className="grid h-full min-h-[60vh] place-items-center p-6 text-center">
        <div className="space-y-3"><Icon name="lock" size={32} className="mx-auto" /><div className="font-semibold"><T k="enterPin" /></div>
          <button className="btn-main" onClick={() => askPin('open').then((ok) => { if (ok) { sessionStorage.setItem('saathi:open', '1'); setOpen(true); } })}><span><T k="unlockBtn" /></span></button></div>
      </div>
    );
  }
  return <>{children}</>;
}

// ---------------- what is stored, and what was done ----------------
export function DataCard() {
  const shop = useShop();
  const [bytes, setBytes] = useState(0);
  const [models, setModels] = useState<number | null>(null);
  useEffect(() => {
    setBytes((localStorage.getItem('saathi:v1') ?? '').length * 2);
    navigator.storage?.estimate?.().then((e) => setModels(e.usage ?? null)).catch(() => undefined);
  }, [shop]);
  const mb = (n: number) => `${(n / 1e6).toFixed(n < 1e6 ? 2 : 0)} MB`;
  const rows: [string, number][] = [['Customers', shop.customers.length], ['Entries in the book', shop.ledger.length], ['To-dos', shop.tasks.length], ['Repeat deliveries', shop.subscriptions.length], ['Purchases', shop.purchases?.length ?? 0], ['Activity log', shop.audit?.length ?? 0]];
  return (
    <details data-testid="your-data" className="rounded-3xl bg-fill p-5">
      <summary className="cursor-pointer font-semibold"><T k="yourData" /></summary>
      <div className="mt-3 space-y-3 text-sm">
        <p><T k="dataWhere" below /></p>
        <ul className="divide-y divide-line">{rows.map(([k, n]) => <li key={k} className="flex justify-between py-1"><span>{k}</span><span className="tabular-nums">{n}</span></li>)}</ul>
        <p className="text-muted">Book: {mb(bytes)}{models !== null && ` · everything this site keeps, voice models included: ${mb(models)}`}</p>
        <p><T k="audioPolicy" below /></p>
        <p className="text-muted"><T k="notEncrypted" below /></p>
      </div>
    </details>
  );
}

/** For shop pilots: the numbers of the evaluation plan, from this device. No names or amounts. */
export function PilotCard() {
  useShop();
  const [, again] = useState(0);
  const p = pilotSummary();
  const pc = (x: number) => `${Math.round(x * 100)}%`;
  const rows: [string, string][] = [['Entries saved', String(p.entries)], ['Median time per entry', p.entries ? `${p.medianSeconds} s` : '—'], ['Slowest 10% take', p.entries ? `${p.p90Seconds} s or more` : '—'],
    ['Conversations where the app asked again', pc(p.askedAgain)], ['Entries corrected afterwards', p.entries ? pc(p.correctionRate) : '—'], ['Started by voice', pc(p.byVoice)]];
  return (
    <details data-testid="pilot" className="rounded-3xl bg-fill p-5">
      <summary className="cursor-pointer font-semibold">Field test numbers <span className="font-normal text-muted">{p.conversations}</span></summary>
      <p className="mt-2 text-sm text-muted">Kept on this device for shop pilots: times and counts only, never names, amounts or words. Not in backups. Since {new Date(p.since).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}.</p>
      <ul className="mt-2 divide-y divide-line text-sm">{rows.map(([k, v]) => <li key={k} className="flex justify-between gap-2 py-1"><span>{k}</span><span className="shrink-0 tabular-nums">{v}</span></li>)}</ul>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button data-testid="pilot-export" className="btn-line" onClick={() => download(`zubaani-field-test-${dayInput(Date.now())}.json`, p.export(), 'application/json')}>Export</button>
        <button className="btn text-muted" onClick={() => { if (confirm('Start the field-test numbers again from zero?')) { resetPilot(); again((n) => n + 1); } }}>Reset</button>
      </div>
    </details>
  );
}

const ACTION_EN: Record<string, string> = {
  export_csv: 'Exported a spreadsheet', export_pdf: 'Printed a statement', backup: 'Took a backup', restore: 'Restored a backup',
  share_statement: 'Sent a statement', share_reminder: 'Sent a reminder', share_upi: 'Sent a UPI link', share_bill: 'Sent a bill', settings: 'Changed settings', pin_set: 'Set the PIN',
  pin_removed: 'Removed the PIN', pin_failed: 'Wrong PIN', fingerprint_added: 'Added a fingerprint', start_empty: 'Started an empty book',
  demo_reset: 'Loaded the demo data', alias: 'Nickname', learned_removed: 'Forgot a learned word',
};
export function ActivityCard() {
  const shop = useShop();
  const list = (shop.audit ?? []).slice(-100).reverse();
  return (
    <details data-testid="activity" className="rounded-3xl bg-fill p-5">
      <summary className="cursor-pointer font-semibold"><T k="activity" /> <span className="font-normal text-muted">{shop.audit?.length ?? 0}</span></summary>
      {list.length === 0 ? <div className="mt-2 text-sm text-muted"><T k="none" /></div> : (
        <ul className="mt-2 divide-y divide-line text-sm">
          {list.map((a) => <li key={a.id} className="py-1.5"><span className="font-medium">{ACTION_EN[a.action] ?? a.action}</span>{a.detail && <span className="text-muted"> · {a.detail}</span>}<div className="text-xs text-muted"><bdi dir="ltr">{new Date(a.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</bdi> · {a.source}</div></li>)}
        </ul>
      )}
    </details>
  );
}
