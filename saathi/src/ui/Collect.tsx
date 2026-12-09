// Collecting money: today's numbers, who owes and for how long, reminders on WhatsApp,
// and a UPI QR code the customer can scan at the counter.
import { useEffect, useMemo, useState } from 'react';
import { store, useShop } from '../store';
import { T, useT } from '../useT';
import { useAssistantCtx } from '../useAssistant';
import { collectionList, daySummary } from '../core/collect';
import { upiLink, validUpiId } from '../core/khata';
import { balanceOf } from '../core/ledger';
import { msg } from '../core/lang/messages';
import { formatINR } from '../core/numbers';
import { placeText } from '../core/place';
import { makeQr } from '../qr';
import { openWhatsApp, waNumber } from '../statement';
import { Icon } from './kit';

/** The day so far, inside the dark total card on the Accounts page. */
export function TodayLine({ onCollect }: { onCollect: () => void }) {
  const shop = useShop();
  const { t } = useT();
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(i); }, []);
  const s = useMemo(() => daySummary(shop, now, now), [shop, now]);
  const modes = (['upi', 'cash', 'card'] as const).filter((m) => s.byMode[m] > 0).map((m) => `${t({ upi: 'mUpi', cash: 'mCash', card: 'mCard' }[m]).split(' (')[0]} ${formatINR(s.byMode[m])}`);
  return (
    <div data-testid="today" className="mt-3 space-y-2 border-t border-white/20 pt-3 text-sm">
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        <span><span className="text-white/70 first-letter:uppercase inline-block"><T k="pToday" soft="opacity-70" />:</span> +{formatINR(s.credit)}</span>
        <span>−{formatINR(s.collected)}{modes.length > 0 && <span className="text-white/70"> · {modes.join(', ')}</span>}</span>
      </div>
      {s.owingCount > 0 && (
        <button data-testid="go-collect" onClick={onCollect} className="flex min-h-[40px] w-full items-center justify-between rounded-lg bg-white/10 px-3 text-start">
          <span>{t('collectFrom', { amt: formatINR(s.toCollect), n: s.owingCount })}</span><Icon name="back" size={16} className="rotate-180 rtl:rotate-0" />
        </button>
      )}
    </div>
  );
}

/** Who owes, the longest owed first; reminders go one chat at a time (a browser opens one per tap). */
export function CollectView({ open }: { open: (customerId: string) => void }) {
  const shop = useShop();
  const { t, lang } = useT();
  const [now] = useState(() => Date.now());
  const [sort, setSort] = useState<'days' | 'owes'>('days');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [queue, setQueue] = useState<string[] | null>(null); // reminders confirmed, still to open
  const [stage, setStage] = useState<'pick' | 'preview' | 'send'>('pick');
  const list = useMemo(() => {
    const l = collectionList(shop, now);
    return sort === 'owes' ? [...l].sort((a, b) => b.owes - a.owes) : l;
  }, [shop, now, sort]);
  const upi = shop.settings.upiId && validUpiId(shop.settings.upiId) ? shop.settings.upiId : null;
  const text = (id: string) => {
    const x = list.find((y) => y.customer.id === id);
    if (!x) return '';
    const link = upi ? upiLink(upi, shop.settings.shopName ?? '', x.owes, `${shop.settings.shopName ?? 'Zubaani'} khata`) : '';
    return msg(lang, upi ? 'remindTextUpi' : 'remindText', { name: x.customer.callName ?? x.customer.name, amt: formatINR(x.owes), link });
  };
  const chosen = list.filter((x) => picked.has(x.customer.id));
  const total = chosen.reduce((s, x) => s + x.owes, 0);
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  if (stage === 'send' && queue) {
    const id = queue[0];
    const x = list.find((y) => y.customer.id === id);
    const done = chosen.length - queue.length;
    return (
      <div data-testid="remind-queue" className="card space-y-3 p-4">
        {x ? (
          <>
            <div className="text-sm text-muted">{done + 1} / {chosen.length}</div>
            <div className="font-semibold">{x.customer.name} · {formatINR(x.owes)}</div>
            <div className="text-sm text-muted">{waNumber(x.customer.phone) ? `+${waNumber(x.customer.phone)}` : t('noPhone')}</div>
            <button data-testid="remind-open" className="btn-main w-full" onClick={() => {
              openWhatsApp(text(id), x.customer.phone);
              store.log('share_reminder', `${x.customer.name}: ${formatINR(x.owes)}`);
              setQueue(queue.slice(1));
            }}><span><T k="remindOpen" /></span></button>
            <button className="btn w-full text-muted" onClick={() => setQueue(queue.slice(1))}><span><T k="skip" /></span></button>
          </>
        ) : <div role="status" className="font-semibold">✓ <T k="remindDone" /></div>}
        <button data-testid="remind-close" className="btn-line w-full" onClick={() => { setStage('pick'); setQueue(null); setPicked(new Set()); }}><span><T k="close" /></span></button>
      </div>
    );
  }

  return (
    <div data-testid="collect" className="space-y-3">
      <div className="rounded-2xl bg-brand-700 px-5 py-4 text-white">
        <div className="text-sm text-white/80"><T k="total" soft="opacity-70" /></div>
        <div className="text-3xl font-bold tabular-nums">{formatINR(list.reduce((s, x) => s + x.owes, 0))}</div>
        <div className="text-sm text-white/80">{t('owedBy', { n: list.length })}</div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="radiogroup" className="flex gap-1 rounded-lg border border-line bg-white p-1 text-sm">
          {(['days', 'owes'] as const).map((k) => <button key={k} role="radio" aria-checked={sort === k} data-sort={k} onClick={() => setSort(k)} className={`min-h-[36px] rounded-md px-3 ${sort === k ? 'bg-ink text-white' : 'text-muted'}`}><T k={k === 'days' ? 'sortOldest' : 'sortMost'} soft="opacity-70" /></button>)}
        </div>
        <button className="btn min-h-[36px] max-w-full px-2 text-start text-sm text-muted" onClick={() => setPicked(picked.size === list.length ? new Set() : new Set(list.map((x) => x.customer.id)))}><span><T k={picked.size === list.length && list.length ? 'pickNone' : 'pickAll'} /></span></button>
      </div>
      {list.length === 0 ? <p className="card px-4 py-6 text-center text-sm text-muted"><T k="collectNone" /></p> : (
        <ul className="card divide-y divide-line">
          {list.map((x) => (
            <li key={x.customer.id} className="flex items-center">
              <label className="grid h-14 w-12 shrink-0 cursor-pointer place-items-center"><input type="checkbox" data-pick={x.customer.id} checked={picked.has(x.customer.id)} onChange={() => toggle(x.customer.id)} className="h-5 w-5 accent-ink" aria-label={x.customer.name} /></label>
              <button onClick={() => open(x.customer.id)} className="min-w-0 flex-1 py-2.5 text-start">
                <span className="block break-words font-medium">{x.customer.name}</span>
                <span className="block text-sm text-muted">{[placeText(x.customer, 'Flat'), t('daysOwed', { n: x.days })].filter(Boolean).join(' · ')}</span>
              </button>
              <span className={`shrink-0 pe-4 font-semibold tabular-nums ${x.days > 30 ? 'text-red-700' : ''}`}>{formatINR(x.owes)}</span>
            </li>
          ))}
        </ul>
      )}
      {stage === 'preview' && chosen.length > 0 && (
        <div data-testid="remind-preview" className="card space-y-2 p-4">
          <div className="font-semibold">{t('remindAsk', { n: chosen.length, amt: formatINR(total) })}</div>
          <ul className="space-y-1 text-sm">{chosen.map((x) => <li key={x.customer.id}>{x.customer.name} · {formatINR(x.owes)}{!waNumber(x.customer.phone) && <span className="text-muted"> · {t('noPhone')}</span>}</li>)}</ul>
          <pre className="whitespace-pre-wrap rounded-lg bg-canvas p-2 text-sm">{text(chosen[0].customer.id)}</pre>
          {!upi && <div className="text-sm text-muted"><T k="upiMissing" /></div>}
          <div className="grid grid-cols-2 gap-2">
            <button className="btn-line" onClick={() => setStage('pick')}><span><T k="close" /></span></button>
            <button data-testid="remind-start" className="btn-main" onClick={() => { setQueue(chosen.map((x) => x.customer.id)); setStage('send'); }}><span><T k="remindStart" /></span></button>
          </div>
        </div>
      )}
      {stage === 'pick' && <button data-testid="remind" disabled={!chosen.length} onClick={() => setStage('preview')} className="btn-main w-full"><span>{t('sendReminders', { n: chosen.length })}</span></button>}
    </div>
  );
}

/** A UPI QR code for what the customer owes (or another amount), and a link to send instead. */
export function UpiSheet({ customerId, close }: { customerId: string; close: () => void }) {
  const shop = useShop();
  const a = useAssistantCtx();
  const { t, lang } = useT();
  const c = shop.customers.find((x) => x.id === customerId);
  const owes = balanceOf(shop.ledger, customerId);
  const [amount, setAmount] = useState(owes > 0 ? String(owes) : '');
  const upi = shop.settings.upiId && validUpiId(shop.settings.upiId) ? shop.settings.upiId : null;
  const amt = Number(amount);
  const link = upi && amt > 0 && amt < 1e7 ? upiLink(upi, shop.settings.shopName ?? '', amt, `${shop.settings.shopName ?? 'Zubaani'} khata`) : null;
  const qr = useMemo(() => (link ? makeQr(link) : null), [link]);
  if (!c) return null;
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="upi-title" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div data-testid="upi-sheet" className="card w-full max-w-xs space-y-3 p-5">
        <div className="flex items-start justify-between gap-2">
          <div id="upi-title" className="font-semibold"><T k="payUpi" /> · {c.name}</div>
          <button onClick={close} aria-label={t('close')} className="-me-2 -mt-2 grid h-11 w-11 place-items-center text-muted"><Icon name="close" size={18} /></button>
        </div>
        {!upi ? <p className="text-sm"><T k="upiMissing" /></p> : (
          <>
            <label className="block text-sm text-muted">{t('wAmount')} (₹)
              <input data-testid="upi-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, '').slice(0, 9))} className="field mt-1 text-lg font-semibold text-ink" />
            </label>
            {qr && (
              <figure className="space-y-1 text-center">
                <svg data-testid="upi-qr" role="img" aria-label={t('scanToPay', { amt: formatINR(amt) })} viewBox={`0 0 ${qr.size} ${qr.size}`} className="mx-auto h-56 w-56 bg-white" shapeRendering="crispEdges"><path d={qr.path} fill="#000" /></svg>
                <figcaption className="text-sm">{t('scanToPay', { amt: formatINR(amt) })}</figcaption>
                <div className="text-xs text-muted">{upi}</div>
              </figure>
            )}
            <p className="text-xs text-muted"><T k="upiNoChange" /></p>
            <button data-testid="upi-send" disabled={!(owes > 0)} className="btn-line w-full" onClick={() => { close(); a.raw({ kind: 'action', action: 'send_upi', customerId, source: 'app', lang }); }}><span><T k="upiBtn" /></span></button>
          </>
        )}
      </div>
    </div>
  );
}
