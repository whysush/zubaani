import { useCallback } from 'react';
import { useShop } from './store';
import { romanHindi, toHinglish } from './core/hinglish';

/** Shows a transcript the way the shop chose: Hinglish in Roman letters by default. */
export function useHeard() {
  const shop = useShop();
  const roman = romanHindi(shop.settings);
  return useCallback((text: string) => (roman ? toHinglish(text, [...shop.customers, ...shop.suppliers, ...shop.products.map((p) => ({ name: p.name, aliases: p.aliases }))]) : text),
    [roman, shop.customers, shop.suppliers, shop.products]);
}
