// Tries decoders on saved lattices (hear.mts with ALL=1). npx tsx try.ts cases.jsonl all.jsonl lmdir [every nth] [eg]
import { readFileSync } from 'node:fs';
import { run } from '../voice-corpus';
import { Lang } from '../../src/core/lang/langs';
import { shopOf, VCase, wantsOf } from './gen';
import { mostSensible, tidied, TUNE_SENSE } from '../../src/core/sense';
import { NOW } from '../probe';
import { parseVocab } from '../../src/voice/features';
import { TUNE } from '../../src/voice/beam';
import { guessesFrom, Words } from '../../src/voice/guesses';
const [cf, af, lm, nth = '1', eg = '0'] = process.argv.slice(2);
Object.assign(TUNE, JSON.parse(process.env.TUNE ?? '{}'));
Object.assign(TUNE_SENSE, JSON.parse(process.env.SENSE ?? '{}'));
const keep = new Set<string>(); const cases: VCase[] = readFileSync(cf, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((c, i) => i % +nth === 0 && (i / +nth) % +(process.env.OF ?? 1) === +(process.env.SHARD ?? 0) && (!process.env.LANGS || process.env.LANGS.split(',').includes(c.lang)));
for (const c of cases) c.speak.forEach((_: string, k: number) => keep.add(`${c.id}_${k}`));
const heard = new Map<string, Record<string, [string, number, number[][]]>>();
for (const l of readFileSync(af, 'utf8').split('\n')) if (l) { const key = l.slice(8, l.indexOf('"', 8)); if (keep.has(key)) heard.set(key, JSON.parse(l).r); }
const words: Record<string, Words> = {};
const W = (l: string) => (words[l] ??= { vocab: parseVocab(readFileSync(new URL(`../../src/voice/vocab/${l}.txt`, import.meta.url), 'utf8')), model: JSON.parse(readFileSync(`${lm}/${l}.json`, 'utf8')) });
let ms = 0, nd = 0; const g = new Map<string, [number, number]>(), wrong = { asked: 0, offered: 0, lost: 0 }; let n = 0;
for (const c of cases) {
  const rs = c.speak.map((_, k) => heard.get(`${c.id}_${k}`)); if (rs.some((r) => !r)) continue;
  const shop = shopOf(c.trade, c.seed, c.lang), ctx = { ...shop, locked: false, lockedBalance: false, preferred: c.lang === 'en' ? 'hi' : c.lang, now: NOW } as never;
  const said = rs.map((r) => {
    const t0 = performance.now(), hs = Object.entries(r!).map(([lang, [text, sure, lattice]]) => ({ lang, text, sure, lattice: process.env.OLD ? undefined : lattice }));
    const gs = process.env.OLD ? hs.filter((h) => h.text) : guessesFrom(hs, { hi: W('hi'), en: W('en') }, [...shop.customers, ...shop.suppliers]); ms += performance.now() - t0; nd++;
    return mostSensible(gs.map((x) => tidied(x, ctx)), ctx)[0]?.text ?? '';
  });
  const tries = said.every(Boolean) ? wantsOf(c).map((want) => run({ trade: c.trade, cat: c.cat, say: said, want }, shop, (c.lang === 'en' ? 'hi' : c.lang) as Lang)) : [];
  const ok = tries.some((x) => x.ok), set = c.id[0] === 'z' || c.id.startsWith('nz') ? 'last' : 'blind';
  for (const k of ["all", set, c.lang, `noise ${c.noise}`, `${c.lang} ${c.cat}`]) { const a = g.get(k) ?? [0, 0]; a[0] += +ok; a[1]++; g.set(k, a); }
  if (ok) continue;
  const first = tries[0]?.log[0] ?? '', tone = /\[(\w+)\]/.exec(first)?.[1] ?? ''; wrong[tone === 'confirm' || tone === 'ok' ? 'offered' : tone === 'ask' ? 'asked' : 'lost']++;
  if (n++ < +eg) console.log(`${c.id} ${c.lang}/${c.cat}/${c.noise}: ${c.speak.join(' | ')}\n   greedy ${rs.map((r) => Object.entries(r!).map(([l, x]) => `${l}: ${x[0]} (${x[1]})`).join('   ')).join(' | ')}\n   now    ${said.join(' | ')}\n   ${first.split('\n')[1]?.trim().slice(0, 130)}`);
}
console.log('##' + JSON.stringify({ g: [...g], wrong, ms, nd }));
