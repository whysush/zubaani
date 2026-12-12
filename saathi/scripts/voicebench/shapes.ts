// Runs cases as text and groups what goes wrong by sentence shape.
// npx tsx scripts/voicebench/shapes.ts cases.jsonl [max]
import { readFileSync } from 'node:fs';
import { run } from '../voice-corpus';
import { Lang } from '../../src/core/lang/langs';
import { shopOf, VCase, wantsOf } from './gen';
import { nameIn } from './words';
import { devaOf } from './gen';
const cases: VCase[] = readFileSync(process.argv[2], 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const g = new Map<string, { n: number; eg: string }>(); const tot = new Map<string, [number, number]>();
for (const c of cases) {
  const shop = shopOf(c.trade, c.seed, c.lang);
  const tries = wantsOf(c).map((want) => run({ trade: c.trade, cat: c.cat, say: c.say, want }, shop, c.lang === 'en' ? 'hi' : (c.lang as Lang)));
  const x = tries.find((y) => y.ok) ?? tries[0];
  const k = `${c.lang}/${c.set}`, t = tot.get(k) ?? [0, 0]; t[0] += +x.ok; t[1]++; tot.set(k, t);
  if (x.ok) continue;
  let s = c.say.join(' | ');
  for (const p of shop.customers) { s = s.replaceAll(p.name, '{n}').replaceAll(p.name.split(' ')[0], '{n}'); if (!['hi', 'en'].includes(c.lang)) { const d = nameIn(c.lang, devaOf(p.name)); if (d) s = s.replaceAll(d, '{n}'); } }
  if (['hi', 'en'].includes(c.lang)) s = s.replace(/\b(?:(?:\d+|ek|do|teen|paanch|nau|saat|aath|chaar|chhe|dedh|dhai|s[aā]+dhe|paune|sau|hazaar|pachaas|bees|das|chaalis|pachees|pachhattar|assi|saath|tees|sattar|nabbe|pandrah|barah|gyarah)\b\s*)+/g, '{a} ');
  const key = `${c.lang}/${c.set}/${c.cat}: ${s}`, e = g.get(key) ?? { n: 0, eg: `${c.trade}: ${c.say.join(' | ')} [${x.why}] → ${x.log.map((l) => l.split('\n').slice(1).join(' ').trim()).join(' ## ').slice(0, 260)}` };
  e.n++; g.set(key, e);
}
console.log([...tot].map(([k, [a, b]]) => `${k} ${a}/${b}`).join('  '));
for (const [k, e] of [...g].sort((a, b) => b[1].n - a[1].n).slice(0, Number(process.argv[3] ?? 80))) console.log(`${e.n}× ${k}\n     ${e.eg}`);
