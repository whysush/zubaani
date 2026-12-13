// Is this word, as the speech model wrote it, the name of someone here?
import { bestScore } from '../core/match';
import { COMMON_NAMES } from '../core/commonNames';

const COMMON = [...new Set(COMMON_NAMES as readonly string[])].map((name) => ({ name, aliases: [] as string[] }));
export function personIn(people: readonly { name: string; aliases?: string[] }[]): (w: string) => 0 | 1 | 2 {
  const list = people.map((p) => ({ name: p.name, aliases: p.aliases ?? [] }));
  return (w) => (w.length < 2 ? 0 : bestScore(w, list as never) >= 0.85 ? 2 : bestScore(w, COMMON as never) >= 0.95 ? 1 : 0);
}
