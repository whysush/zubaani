import { useCallback } from 'react';
import { bi, msg, Params } from './core/lang/messages';
import { langInfo } from './core/lang/langs';
import { useShop } from './store';

/** App text: English first, then the shop's language in brackets, e.g. "Accounts (Khata)". */
export function useT() {
  const lang = useShop().settings.lang;
  const t = useCallback((key: string, p?: Params) => bi(lang, key, p), [lang]);
  return { t, lang };
}

/** The same, with the part in brackets lighter. `below` puts it on its own line. */
export function T({ k, p, below = false, soft = 'opacity-60' }: { k: string; p?: Params; below?: boolean; soft?: string }) {
  const lang = useShop().settings.lang;
  const en = msg('en', k, p), own = msg(lang, k, p);
  if (own.toLowerCase() === en.toLowerCase()) return <>{en}</>;
  return <>{en} <span className={`font-normal ${soft} ${below ? 'block' : ''}`}>(<bdi lang={langInfo(lang).bcp47}>{own}</bdi>)</span></>;
}
