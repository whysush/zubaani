// What the owner ends up with: the words the app's ears heard, given to the app, against what was meant.
// npx tsx scripts/voicebench/judge.ts cases.jsonl heard.jsonl [examples per group] [--android]
import { readFileSync, writeFileSync } from 'node:fs';
import { run } from '../voice-corpus';
import { Lang } from '../../src/core/lang/langs';
import { shopOf, VCase, wantsOf } from './gen';
import { mostSensible, tidied } from '../../src/core/sense';
import { NOW } from '../probe';

const [casesFile, heardFile, eg = '0'] = process.argv.slice(2);
const android = process.argv.includes('--android');
const cases: VCase[] = readFileSync(casesFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const heard = new Map<string, Record<string, [string, number]>>();
for (const l of readFileSync(heardFile, 'utf8').split('\n')) if (l) { const x = JSON.parse(l); heard.set(x.key, x.r); }
/** The same choice as listen.ts: the surer model; on the phone Hindi first, English only when Hindi is unsure. */
const pick = (r: Record<string, [string, number]>, shop: ReturnType<typeof shopOf>) => {
  const { hi, en } = r;
  if (hi && en && !process.argv.includes('--surest') && !(android && hi[1] > -0.2)) {
    const ctx = { ...shop, locked: false, lockedBalance: false, preferred: 'hi', now: NOW } as never;
    return mostSensible([hi, en].filter((x) => x[0]).map(([text, sure]) => tidied({ text, sure }, ctx)), ctx)[0]?.text ?? '';
  }
  if (!hi || !en) return Object.values(r)[0]?.[0] ?? '';
  if (android && hi[1] > -0.2) return hi[0];
  return en[1] > hi[1] ? en[0] : hi[0];
};
// any money, order, booking or address that was not meant
const SERIOUS = new Set(['confirm', 'ok']);
const groups = new Map<string, [number, number]>();
const add = (k: string, ok: boolean) => { const g = groups.get(k) ?? [0, 0]; g[0] += +ok; g[1]++; groups.set(k, g); };
const out: string[] = []; const wrong = { asked: 0, offered: 0, lost: 0 };
for (const c of cases) {
  const rs = c.speak.map((_, k) => heard.get(`${c.id}_${k}`));
  if (rs.some((r) => !r)) continue;
  const shop = shopOf(c.trade, c.seed, c.lang);
  const said = rs.map((r) => pick(r!, shop));
  const lang = c.lang === 'en' ? 'hi' : (c.lang as Lang);
  const tries = said.every(Boolean) ? wantsOf(c).map((want) => run({ trade: c.trade, cat: c.cat, say: said, want }, shop, lang)) : [];
  const ok = tries.some((x) => x.ok);
  for (const k of ['all', `set ${c.set}`, `lang ${c.lang}`, `noise ${c.noise}`, `voice ${c.voice}`, `${c.lang} ${c.set} ${c.cat}`, `lang+noise ${c.lang} ${c.noise}`]) add(k, ok);
  if (ok) continue;
  const first = tries[0]?.log[0] ?? '', tone = /\[(\w+)\]/.exec(first)?.[1] ?? 'silent';
  wrong[SERIOUS.has(tone) ? 'offered' : tone === 'ask' ? 'asked' : 'lost']++;
  out.push(JSON.stringify({ id: c.id, lang: c.lang, set: c.set, cat: c.cat, noise: c.noise, trade: c.trade, said: c.say.join(' | '), spoke: c.speak.join(' | '), heard: said.join(' | '), both: rs, tone, reply: first.split('\n')[1]?.trim().slice(0, 200) }));
}
writeFileSync(`${casesFile}.${android ? 'android.' : ''}voicefails`, out.join('\n'));
const pc = ([a, b]: [number, number]) => `${((100 * a) / b).toFixed(1)}%  ${a}/${b}`;
for (const [k, g] of [...groups].sort((a, b) => (a[0] < b[0] ? -1 : 1))) if (g[1] >= 15) console.log(pc(g).padEnd(22), k);
console.log('when wrong:', wrong);
if (+eg) for (const l of out.slice(0, +eg)) { const x = JSON.parse(l); console.log(`${x.lang}/${x.cat}/${x.noise}: ${x.spoke}\n   heard: ${x.heard}\n   ${x.reply}`); }
