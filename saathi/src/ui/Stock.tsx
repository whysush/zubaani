// Stock: when items usually run out (from the shop's own purchases), what was bought, and suppliers.
import { useMemo, useState } from 'react';
import { store, useShop } from '../store';
import { T, useT } from '../useT';
import { restockInsights } from '../core/stock';
import { formatINR } from '../core/numbers';
import { newId } from '../core/ledger';
import { normalizeName } from '../core/match';
import { Field, Icon, Title } from './kit';
import { festivalForecast, FestivalSettings, itemsFor, Region, REGIONS } from '../core/festivals';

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
      {insights.length === 0 ? <p className="rounded-3xl bg-fill px-5 py-4 text-[15px] text-muted">{t('restockNone')}</p> : (
        <ul className="border-t border-line [&>li]:border-b [&>li]:border-line [&>li]:!px-0">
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
        <details data-testid="purchases">
          <summary className="cursor-pointer py-3 text-[17px] font-medium"><T k="purchases" /> <span className="font-normal text-muted">{live.length}</span></summary>
          <ul className="border-t border-line [&>li]:border-b [&>li]:border-line">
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
    <details data-testid="suppliers">
      <summary className="cursor-pointer py-3 text-[17px] font-medium"><T k="suppliers" /> <span className="font-normal text-muted">{shop.suppliers.length}</span></summary>
      <ul className="border-t border-line [&>li]:border-b [&>li]:border-line">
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

/**
 * Festivals in the next 30 days and what to stock. Every suggestion says why: the shop's own
 * records from last time (only when there are enough), or a general seasonal list. Nothing is
 * ordered until "+ Add to order list" is tapped.
 */
export function FestivalSection() {
  const shop = useShop();
  const { t } = useT();
  const [now] = useState(() => Date.now());
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const fs = shop.settings.festivals ?? {};
  const list = useMemo(() => festivalForecast(shop, now, fs), [shop.purchases, shop.orders, shop.ledger, fs, now]); // eslint-disable-line react-hooks/exhaustive-deps
  const setFs = (to: Partial<FestivalSettings>) => store.update((d) => ({ ...d, settings: { ...d.settings, festivals: { ...(d.settings.festivals ?? {}), ...to } } }));
  const addOrder = (item: string) => store.update((d) => ({ ...d, orders: [...d.orders, { id: newId('o'), item, createdAt: Date.now(), status: 'open', source: 'app' }] }));
  return (
    <section data-testid="festivals" className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <Title><T k="festTitle" /></Title>
        <select aria-label={t('festRegion')} data-testid="fest-region" value={fs.region ?? 'all'} onChange={(e) => setFs({ region: e.target.value as Region })} className="field w-auto py-1 text-sm">
          {REGIONS.map((r) => <option key={r} value={r}>{{ all: 'All India', north: 'North', south: 'South', east: 'East', west: 'West' }[r]}</option>)}
        </select>
      </div>
      {list.length === 0 && <p className="rounded-3xl bg-fill px-5 py-4 text-[15px] text-muted">{t('none')}</p>}
      {list.map((f) => (
        <div key={f.id} data-festival={f.key} className="rounded-3xl bg-fill p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-lg font-semibold">{f.name}</h3>
            <span className="text-sm text-muted"><bdi dir="ltr">{new Date(`${f.date}T12:00:00+05:30`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}</bdi> · {f.daysLeft === 0 ? t('festToday') : t('festIn', { n: f.daysLeft })}</span>
          </div>
          {f.tentative && <div data-testid="fest-moon" className="mt-1 text-sm font-medium">☾ {t('festMoon')}</div>}
          {editing === f.key ? (
            <div className="mt-3 space-y-2">
              <textarea data-testid="fest-items" value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} dir="auto" className="field" aria-label={t('festEdit')} />
              <div className="grid grid-cols-2 gap-2">
                <button className="btn-line" onClick={() => setEditing(null)}><T k="close" /></button>
                <button className="btn-main" onClick={() => { setFs({ items: { ...(fs.items ?? {}), [f.key]: draft.split(/[,\n]/).map((x) => x.trim()).filter(Boolean) } }); setEditing(null); }}><T k="save" /></button>
              </div>
            </div>
          ) : (
            <ul className="mt-2 divide-y divide-line">
              {f.suggestions.map((s) => (
                <li key={s.item} data-basis={s.basis} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="min-w-0 flex-1 basis-40">
                    <span className="block font-medium">{s.item}</span>
                    <span className="block text-xs text-muted">{s.basis === 'history' ? t('festHistory', { n: s.before!, usual: s.usual! }) : t('festSeasonal')}</span>
                  </span>
                  {f.onList.includes(s.item)
                    ? <span className="shrink-0 text-sm text-muted">✓ {t('festOnList')}</span>
                    : <button data-testid="fest-add" className="btn-line min-h-[44px] max-w-full px-3 text-sm" onClick={() => addOrder(s.item)}>+ <span><T k="addToOrder" /></span></button>}
                </li>
              ))}
            </ul>
          )}
          <div className="mt-2 text-xs text-muted">{t('festSource', { src: f.source })}</div>
          {editing !== f.key && (
            <div className="mt-2 flex flex-wrap gap-2">
              <button className="btn-line min-h-[44px] px-3 text-sm" onClick={() => { setDraft(itemsFor(f.key, fs).join(', ')); setEditing(f.key); }}><T k="festEdit" /></button>
              <button data-testid="fest-later" className="btn-line min-h-[44px] px-3 text-sm" onClick={() => setFs({ snoozed: { ...(fs.snoozed ?? {}), [f.id]: Date.now() + 3 * 86400e3 } })}><T k="festLater" /></button>
              <button data-testid="fest-hide" className="btn-line min-h-[44px] px-3 text-sm" onClick={() => setFs({ dismissed: [...(fs.dismissed ?? []), f.id] })}><T k="festHide" /></button>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
