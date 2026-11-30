// Finding customers by anything shown in their row: name, nickname, flat, building, area, landmark.
import { Customer } from './types';
import { phonetic } from './match';
import { tokenize } from './text';

const key = (s: string) => tokenize(s).map((t) => phonetic(t.raw)).join(' ');

/**
 * The searchable text of a customer. The words for "flat", "building" and so on are
 * included in English and in the app's language, so typing "flat" lists everyone with one.
 */
export function searchText(c: Customer, words: { flat: string; building: string; area: string; landmark: string }): string {
  const s = [
    c.name, ...c.aliases,
    c.flat && `flat ${words.flat} ${c.flat}`,
    c.building && `building ${words.building} ${c.building}`,
    c.place && `area ${words.area} ${c.place}`,
    c.landmark && `landmark ${words.landmark} ${c.landmark}`,
  ].filter(Boolean).join(' ').toLowerCase();
  return `${s} ${key(s)}`;
}

/** Every word typed must be found, in any order and in any script: "604 flat", "ramesh gali". */
export function matchesSearch(text: string, query: string): boolean {
  return query.toLowerCase().split(/[\s,]+/).filter(Boolean).every((w) => {
    if (text.includes(w)) return true;
    const k = key(w);
    return k.length > 1 && text.includes(k);
  });
}
