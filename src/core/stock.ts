// Stock bought for the shop, and what its history says about restocking.
// Suggestions come only from the shop's own purchases, show the evidence behind them,
// and never order or change anything by themselves.
import { itemKey } from './deliveries';
import { LearnedWord, Product, Purchase } from './types';

type Goods = { products: Product[]; learned: LearnedWord[] };
const DAY = 86400000;
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export const MIN_PURCHASES = 3;   // fewer than this: no suggestion
const MAX_SPREAD = 3;             // the longest gap more than 3× the shortest: too irregular to suggest

export interface Restock {
  key: string; label: string;
  count: number;           // purchases used
  windowDays: number;      // from the first to the last of them
  everyDays: number;       // the usual gap (median)
  gaps: number[];          // every gap, in days
  sinceDays: number;       // since the last purchase
  usualQty?: number; unit?: string; usualCost?: number;
  due: boolean;            // as long since the last purchase as the usual gap, or longer
  trend: 'faster' | 'slower' | 'steady'; // the last gap against the ones before it
  supplierId?: string;     // the one it was bought from most
  enough: boolean;         // false: shown as history only, with no suggestion
  reason?: 'few' | 'irregular';
}

/** One summary per item, most urgent first. */
export function restockInsights(purchases: Purchase[], goods: Goods, now: number): Restock[] {
  const groups = new Map<string, Purchase[]>();
  for (const p of purchases) {
    if (p.cancelled) continue;
    const k = itemKey(p.item, goods);
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  const out: Restock[] = [];
  for (const [key, list] of groups) {
    const ps = [...list].sort((a, b) => a.at - b.at);
    // two purchases on one day are one restock
    const days = [...new Set(ps.map((p) => Math.floor(p.at / DAY)))];
    const gaps = days.slice(1).map((d, i) => d - days[i]);
    const every = gaps.length ? median(gaps) : 0;
    const since = Math.max(0, Math.floor((now - ps[ps.length - 1].at) / DAY));
    const qtys = ps.map((p) => p.qty).filter((q): q is number => q !== undefined && q > 0);
    const costs = ps.map((p) => p.cost).filter((c): c is number => c !== undefined && c > 0);
    const units = ps.map((p) => p.unit).filter(Boolean) as string[];
    const bySupplier = new Map<string, number>();
    ps.forEach((p) => { if (p.supplierId) bySupplier.set(p.supplierId, (bySupplier.get(p.supplierId) ?? 0) + 1); });
    const few = days.length < MIN_PURCHASES;
    const irregular = !few && Math.min(...gaps) > 0 && Math.max(...gaps) / Math.min(...gaps) > MAX_SPREAD;
    const earlier = gaps.slice(0, -1), last = gaps[gaps.length - 1];
    const trend = earlier.length >= 2 && last !== undefined
      ? (last <= 0.75 * median(earlier) ? 'faster' : last >= 1.25 * median(earlier) ? 'slower' : 'steady') : 'steady';
    out.push({
      key, label: goods.products.find((p) => p.id === key)?.name ?? ps[ps.length - 1].item,
      count: ps.length, windowDays: days[days.length - 1] - days[0], everyDays: every, gaps, sinceDays: since,
      usualQty: qtys.length ? median(qtys) : undefined, unit: units.length ? units[units.length - 1] : undefined,
      usualCost: costs.length ? median(costs) : undefined,
      due: !few && !irregular && every > 0 && since >= every, trend,
      supplierId: [...bySupplier.entries()].sort((a, b) => b[1] - a[1])[0]?.[0],
      enough: !few && !irregular, reason: few ? 'few' : irregular ? 'irregular' : undefined,
    });
  }
  return out.sort((a, b) => Number(b.due) - Number(a.due) || Number(b.enough) - Number(a.enough) || (b.sinceDays - b.everyDays) - (a.sinceDays - a.everyDays));
}
