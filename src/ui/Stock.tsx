// Stock: when items usually run out (from the shop's own purchases), what was bought, and suppliers.
import { useMemo, useState } from 'react';
import { store, useShop } from '../store';
import { T, useT } from '../useT';
import { restockInsights } from '../core/stock';
import { formatINR } from '../core/numbers';
import { newId } from '../core/ledger';
import { normalizeName } from '../core/match';
import { Field, Icon, Title } from './kit';

export function StockSection() {
  const shop = useShop();
  const { t } = useT();
  const [now] = useState(() => Date.now());
  const insights = useMemo(() => restockInsights(shop.purchases ?? [], shop, now), [shop.purchases, shop.products, shop.learned, now]);
  const live = (shop.purchases ?? []).filter((p) => !p.cancelled).slice().reverse().slice(0, 30);
  const supplier = (id?: string) => shop.suppliers.find((s) => s.id === id)?.name;
  const onList = (label: string) => shop.orders.some((o) => o.status === 'open' && normalizeName(o.item) === normalizeName(label));
  if (!shop.purchases?.length && !shop.suppliers.length) return null;
  return (
    <section data-testid="stock" className="space-y-3">
      <Title><T k="restock" /></Title>
      {insights.length === 0 ? <p className="card px-4 py-3 text-sm text-muted">{t('restockNone')}</p> : (
        <ul className="card divide-y divide-line">
          {insights.slice(0, 12).map((r) => (
            <li key={r.key} data-restock={r.key} className="px-4 py-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-medium">{r.label}{r.usualQty !== undefined && <span className="font-normal text-muted"> · {r.usualQty}{r.unit ? ` ${r.unit}` : ''}</span>}</span>
                {r.due && <span className="shrink-0 rounded-full bg-ink px-2 py-0.5 text-xs font-semibold text-white"><T k="dueNowShort" /></span>}
              </div>
              {/* the evidence behind it, always */}
              <div className="text-sm text-muted">
                {r.enough ? t('restockWhy', { n: r.count, days: r.windowDays, every: Math.round(r.everyDays), since: r.sinceDays }) : r.reason === 'few' ? t('restockFew', { n: r.count }) : t('restockOdd')}
                {r.enough && r.trend === 'faster' && <> {t('restockFaster')}</>}
                {r.usualCost !== undefined && <> · {formatINR(r.usualCost)}</>}{supplier(r.supplierId) && <> · {supplier(r.supplierId)}</>}
              </div>
              {r.due && !onList(r.label) && (
                <button data-testid="restock-add" className="btn-line mt-2 min-h-[40px] px-3 text-sm" onClick={() => store.update((d) => ({ ...d, orders: [...d.orders, { id: newId('o'), item: r.label, qty: r.usualQty, unit: r.unit, createdAt: Date.now(), status: 'open', source: 'app' }] }))}>
                  + <span><T k="addToOrder" /></span>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {live.length > 0 && (
        <details className="card" data-testid="purchases">
          <summary className="cursor-pointer px-4 py-3 font-medium"><T k="purchases" /> <span className="font-normal text-muted">{live.length}</span></summary>
          <ul className="divide-y divide-line border-t border-line">
            {live.map((p) => (
              <li key={p.id} className="flex items-center gap-2 px-4 py-2">
                <span className="min-w-0 flex-1"><span className="block">{[p.qty !== undefined ? `${p.qty}${p.unit ? ` ${p.unit}` : ' ×'}` : '', p.item].filter(Boolean).join(' ')}{p.cost !== undefined && ` · ${formatINR(p.cost)}`}</span>
                  <span className="block text-xs text-muted">{new Date(p.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}{supplier(p.supplierId) && ` · ${supplier(p.supplierId)}`}</span></span>
                {/* a mistake is cancelled, not removed: the log keeps it */}
                <button aria-label={`${t('remove')}: ${p.item}`} onClick={() => store.undoIds([p.id], 'app')} className="grid h-11 w-11 shrink-0 place-items-center text-muted"><Icon name="trash" size={16} /></button>
              </li>
            ))}
          </ul>
        </details>
      )}
      <Suppliers />
    </section>
  );
}

function Suppliers() {
  const shop = useShop();
  const { t } = useT();
  const [name, setName] = useState('');
  const [nick, setNick] = useState('');
  const key = normalizeName(name);
  const taken = !!key && shop.suppliers.some((s) => [s.name, ...s.aliases].some((n) => normalizeName(n) === key));
  return (
    <details className="card" data-testid="suppliers">
      <summary className="cursor-pointer px-4 py-3 font-medium"><T k="suppliers" /> <span className="font-normal text-muted">{shop.suppliers.length}</span></summary>
      <ul className="divide-y divide-line border-t border-line">
        {shop.suppliers.map((s) => <li key={s.id} className="px-4 py-2"><span className="font-medium">{s.name}</span>{s.aliases.length > 0 && <span className="text-sm text-muted"> · {s.aliases.join(', ')}</span>}</li>)}
      </ul>
      <form className="space-y-2 border-t border-line p-4" onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim() || taken) return;
        store.update((d) => ({ ...d, suppliers: [...d.suppliers, { id: newId('s'), name: name.trim(), aliases: nick.split(',').map((x) => x.trim()).filter(Boolean) }] }));
        setName(''); setNick('');
      }}>
        <Field label={<T k="wName" />} error={taken}>{(id) => <input id={id} data-testid="supplier-name" value={name} maxLength={60} dir="auto" onChange={(e) => setName(e.target.value)} className="field" />}</Field>
        <Field label={<T k="nicknames" />}>{(id) => <input id={id} data-testid="supplier-nick" value={nick} maxLength={100} dir="auto" onChange={(e) => setNick(e.target.value)} className="field" />}</Field>
        {taken && <div role="alert" className="text-sm text-red-700">{t('samePerson')}</div>}
        <button data-testid="supplier-add" disabled={!name.trim() || taken} className="btn-line w-full">+ <span><T k="addSupplier" /></span></button>
      </form>
    </details>
  );
}
