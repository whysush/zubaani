import { ShopData } from './core/types';
import { balanceOf, kindKey, reversedIds } from './core/ledger';
import { formatINR, paise } from './core/numbers';
import { Lang, langInfo } from './core/lang/langs';
import { msg } from './core/lang/messages';

const RECENT = 10;

/** The last entries, plus one "earlier" line, so the list always adds up to the total. */
export function statementText(d: ShopData, customerId: string, lang: Lang = d.settings.lang): string {
  const c = d.customers.find((x) => x.id === customerId);
  if (!c) return '';
  const gone = reversedIds(d.ledger);
  const all = d.ledger.filter((e) => e.customerId === customerId && e.kind !== 'reversal' && !gone.has(e.id));
  const recent = all.slice(-RECENT);
  const signed = (n: number) => `${n < 0 ? '−' : '+'}${formatINR(Math.abs(n))}`;
  const date = new Intl.DateTimeFormat(lang === 'hi' ? 'en-IN' : langInfo(lang).bcp47, { day: 'numeric', month: 'short' });
  const total = balanceOf(d.ledger, customerId);
  const earlier = paise(total - recent.reduce((s, e) => s + e.delta, 0));
  return [
    msg(lang, 'stHello', { name: c.callName ?? c.name }),
    ...(earlier !== 0 ? [`${msg(lang, 'stEarlier')}  ${signed(earlier)}`] : []),
    ...recent.map((e) => `${date.format(e.ts)}  ${e.item ?? msg(lang, kindKey(e))}  ${signed(e.delta)}`),
    `${msg(lang, 'total')}: ${formatINR(total)}`,
    '— Zubaani',
  ].join('\n');
}

export function openWhatsApp(text: string) {
  window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
}
