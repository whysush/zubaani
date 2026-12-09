// Where a customer lives: flat, building, street/area and landmark. Used to show it,
// and to understand it when spoken ("Kirana Gali wale Ramesh", "Sai Residency").
import { Customer } from './types';
import { norm, similarity, tokenize } from './text';
import { foldFor, foldWord, phonetic } from './match';

export const PLACE_FIELDS = ['building', 'place', 'landmark'] as const;

/** "604, Sai Residency, Kirana Gali, Shiv Mandir" (with the word for "Flat" in front, if given). */
export function placeText(c: Customer, flatWord = ''): string {
  return [c.flat && `${flatWord} ${c.flat}`.trim(), c.building, c.place, c.landmark].filter(Boolean).join(', ');
}

const FILLER = new Set('ke ka ki near opposite opp behind paas pas samne saamne peeche pichhe bagal the of and wale wala wali mein me'.split(' ').map(norm));

/** "near", "behind" …: part of saying a place, never an item. */
export const NEAR = new Set('near opposite opp behind paas pas samne saamne peeche pichhe bagal'.split(' ').map(norm));

interface Word { src: string; key: string; digits: boolean; fold: ReturnType<typeof foldFor>; customers: Set<number> }
interface Index { words: Word[]; fields: number[][][] } // fields[customer] = list of fields, each a list of word numbers
const indexes = new WeakMap<readonly Customer[], Index>();

function indexOf(customers: readonly Customer[]): Index {
  let ix = indexes.get(customers);
  if (ix) return ix;
  const byKey = new Map<string, number>();
  const words: Word[] = [];
  const fields = customers.map((c, ci) => PLACE_FIELDS.map((f) => {
    const out: number[] = [];
    for (const t of tokenize(c[f] ?? '')) {
      if (FILLER.has(t.n)) continue;
      const key = phonetic(t.raw);
      const id = `${foldFor(t.src) ?? ''}:${key}`;
      let k = byKey.get(id);
      if (k === undefined) {
        k = words.length;
        byKey.set(id, k);
        words.push({ src: t.src, key, digits: /^\d/.test(t.raw), fold: foldFor(t.src), customers: new Set() });
      }
      words[k].customers.add(ci);
      out.push(k);
    }
    return out;
  }).filter((f) => f.length > 0));
  ix = { words, fields };
  indexes.set(customers, ix);
  return ix;
}

function same(said: string, saidKey: string, w: Word): boolean {
  const alike = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 4 && Math.abs(a.length - b.length) <= 1 && similarity(a, b) >= 0.8);
  if (w.digits || /^\d/.test(saidKey)) return saidKey === w.key;
  if (alike(saidKey, w.key)) return true;
  const f = foldFor(said) ?? w.fold;
  if (!f) return false;
  const a = foldWord(said, f), b = foldWord(w.src, f);
  return f === 'ur' ? a.length >= 2 && a === b : alike(a, b);
}

export interface PlaceHit { idx: Set<number>; full: Set<number> } // tokens that fit; tokens of completely named places
export interface SaidWord { text: string; raw: string; i: number }

/** Which customers' places are mentioned, and by which words. */
export function placeHits(said: SaidWord[], customers: readonly Customer[]): Map<string, PlaceHit> {
  const out = new Map<string, PlaceHit>();
  const ix = indexOf(customers);
  if (!ix.words.length) return out;
  const at = new Map<number, number[]>(); // word number → tokens
  for (const s of said) {
    const key = phonetic(s.raw);
    ix.words.forEach((w, k) => { if (same(s.text, key, w)) at.set(k, [...(at.get(k) ?? []), s.i]); });
  }
  const who = new Set<number>();
  for (const k of at.keys()) if (!ix.words[k].digits) ix.words[k].customers.forEach((c) => who.add(c));
  for (const ci of who) {
    const hit: PlaceHit = { idx: new Set(), full: new Set() };
    for (const field of ix.fields[ci]) {
      const named = field.flatMap((k) => (ix.words[k].digits ? [] : at.get(k) ?? []));
      if (!named.length) continue;
      // a number only belongs to a place next to one of its words ("Sector 12"), or it is an amount
      const numbers = field.flatMap((k) => (ix.words[k].digits ? at.get(k) ?? [] : [])).filter((i) => named.some((n) => Math.abs(n - i) === 1));
      const tokens = [...named, ...numbers];
      tokens.forEach((i) => hit.idx.add(i));
      if (field.every((k) => (at.get(k) ?? []).some((i) => tokens.includes(i)))) tokens.forEach((i) => hit.full.add(i));
    }
    if (hit.idx.size) out.set(customers[ci].id, hit);
  }
  return out;
}

/** Of several possible customers, those whose place fits best. All of them if no place was said. */
export function narrowByPlace(options: Customer[], hits: Map<string, PlaceHit>): Customer[] {
  const score = (c: Customer) => hits.get(c.id)?.idx.size ?? 0;
  const best = Math.max(0, ...options.map(score));
  return best === 0 ? options : options.filter((c) => score(c) === best);
}
