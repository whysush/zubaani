// Cases typed, not spoken: npx tsx astext.ts cases.jsonl [fold/of]
import { readFileSync, writeFileSync } from 'node:fs';
import { run } from '../voice-corpus';
import { Lang } from '../../src/core/lang/langs';
import { shopOf, VCase, wantsOf } from './gen';
const [file, fold] = process.argv.slice(2); const [k, of] = fold ? fold.split('/').map(Number) : [0, 1];
const g = new Map<string, [number, number, number]>(), bad: string[] = [];
readFileSync(file, 'utf8').split('\n').filter(Boolean).forEach((l, i) => {
  if (i % of !== k) return; const c: VCase = JSON.parse(l);
  const tries = wantsOf(c).map((want) => run({ trade: c.trade, cat: c.cat, say: c.say, want }, shopOf(c.trade, c.seed, c.lang), (c.lang === 'en' ? 'hi' : c.lang) as Lang)), ok = tries.some((x) => x.ok), risky = !ok && /\[confirm\]/.test(tries[0].log[0] ?? '');
  for (const q of ['all', c.lang, `${c.lang} ${c.cat}`]) { const a = g.get(q) ?? [0, 0, 0]; a[0] += +ok; a[1]++; a[2] += +risky; g.set(q, a); }
  if (!ok) bad.push(`${c.lang}/${c.cat}: ${c.say.join(' | ')} → ${tries[0].log[0]?.split('\n').slice(1).join(' ').trim().slice(0, 150)}`);
});
console.log('##' + JSON.stringify([...g])); writeFileSync(`${file}.bad${fold ? `.${k}` : ''}`, bad.join('\n') + '\n');
