// Sentences labelled with what the owner means ({s, want, amt, hard}) → cases. npx tsx label.ts in.json prefix out.jsonl
import { readFileSync, writeFileSync } from 'node:fs';
import { NOISES, rng, shopOf, VCase, VOICES } from './gen';
import { toDeva } from './words';
const [file, prefix, out] = process.argv.slice(2), r = rng(prefix.length * 977 + 5), pick = <X,>(xs: X[]) => xs[Math.floor(r() * xs.length)];
const cases: VCase[] = (JSON.parse(readFileSync(file, 'utf8')) as { s: string; want: string; amt: number | null; hard: boolean }[]).flatMap((x, i) => {
  const seed = 700 + i, trade = x.want === 'booking' ? 'salon' : pick(['tailor', 'repair', 'laundry'] as const), s = shopOf(trade, seed, 'hi');
  const open = (s.jobs ?? []).filter((j) => j.status === 'open' && j.stage < j.stages.length - 2);
  const c = x.want === 'ready' && open.length ? (s.customers.find((k) => k.id === open[0].customerId) ?? s.customers[0]) : pick(s.customers.slice(0, 10)), n = c.name.split(' ')[0], say = x.s.replace('{n}', toDeva(n)).replace(/[,.?!।…—–-]/g, ' ').replace(/\s+/g, ' ').trim();
  const who = c.name, amt = x.amt ?? 0;
  const want = { credit: { k: 'credit', who, amt }, pay: { k: 'pay', who, amt }, balance: { k: 'info' }, task: { k: 'task' }, booking: { k: 'booking', who }, ready: { k: 'ready', who }, sale: { k: 'sale', amt }, info: { k: 'info' }, purchase: { k: 'bought' }, nothing: { k: 'none' }, ask: { k: 'ask' } }[x.want];
  const [voice, spks] = pick(VOICES.hi) as [string, number[]];
  return [{ id: `${prefix}${String(i).padStart(4, '0')}`, lang: 'hi', trade, seed, set: 'held', cat: `${x.want}${x.hard ? '-hard' : ''}`, say: [say], speak: [say], want: want as never, voice, spk: pick(spks), rate: Number((0.85 + r() * 0.35).toFixed(2)), noise: pick(NOISES), take: i } as VCase];
});
writeFileSync(out, cases.map((c) => JSON.stringify(c)).join('\n') + '\n'); console.log(cases.length);
