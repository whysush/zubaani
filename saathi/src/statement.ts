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

/** A WhatsApp number from what was typed: 10 digits get India's code. Null if it is not a phone number. */
export function waNumber(phone?: string): string | null {
  const d = (phone ?? '').replace(/[^\d]/g, '').replace(/^0+/, '');
  if (/^[6-9]\d{9}$/.test(d)) return `91${d}`;
  if (/^91[6-9]\d{9}$/.test(d) || (/^\d{11,15}$/.test(d) && !d.startsWith('91'))) return d;
  return null;
}

/** Opens WhatsApp with the text: in the customer's chat if their number is known, else to choose a contact. */
export function openWhatsApp(text: string, phone?: string) {
  const to = waNumber(phone);
  window.open(`https://wa.me/${to ?? ''}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
}
