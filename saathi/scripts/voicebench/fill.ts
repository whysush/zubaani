// Sentence patterns written by someone else → cases, for a blind test or for the word lists.
// npx tsx fill.ts patterns.(ts|json) prefix per-pattern out.jsonl [--text]   patterns: {hi:{cat:[…]}, en:{…}, r:{bn:{…}}}
import { readFileSync, writeFileSync } from 'node:fs';
import { run } from '../voice-corpus';
import { TRADES } from '../../src/core/trades';
import { spell } from '../../src/core/lang/rbnf';
import { Lang } from '../../src/core/lang/langs';
import { devaOf, NOISES, rng, shopOf, VCase, VOICES, wantsOf } from './gen';
import { nameIn, NAMES, toDeva } from './words';
const [file, prefix, per, out] = process.argv.slice(2);
type T = Record<string, string[]>;
const load = async (): Promise<{ hi?: T; en?: T; r?: Record<string, T> }> => { if (file.endsWith('.json')) return JSON.parse(readFileSync(file, 'utf8')); const m = await import(file); return { hi: m.FINAL_HI, en: m.FINAL_EN, r: m.FINAL_R }; };
const AMT = [20, 35, 40, 50, 60, 75, 80, 90, 110, 120, 130, 150, 180, 210, 240, 250, 275, 300, 320, 350, 380, 420, 450, 480, 500, 550, 600, 640, 650, 700, 750, 800, 850, 900, 1000, 1200, 1300, 1500, 1600, 1800, 2000, 2400, 2500, 2700, 3000, 3500, 4000, 4500, 5000, 6000, 7500, 8000, 10000];
void (async () => {
  const t = await load(), cases: VCase[] = [], r = rng([...prefix].reduce((a, c) => a * 31 + c.charCodeAt(0), 7));
  const pick = <X,>(xs: X[]) => xs[Math.floor(r() * xs.length)];
  const make = (lang: string, cat: string, tpl: string) => {
    for (let tries = 0; tries < 30; tries++) {
      const need = cat === 'booking' ? 'bookings' : cat === 'ready' ? 'jobs' : undefined;
      const reg = lang !== 'hi' && lang !== 'en', trade = reg ? 'kirana' : pick(TRADES.filter((x) => !need || x.modules.includes(need as never)).map((x) => x.id));
      const seed = 400 + Math.floor(r() * 200), s = shopOf(trade, seed, lang), jobs = (s.jobs ?? []).filter((j) => j.status === 'open' && j.stage < j.stages.length - 2);
      const id = cat === 'ready' ? (jobs.length ? pick(jobs).customerId : undefined) : pick(s.customers).id; if (!id) continue;
      const c = s.customers.find((x) => x.id === id)!, first = cat === 'newcust' ? pick(NAMES.filter(([n]) => !s.customers.some((x) => x.name.startsWith(n))))[0] : c.name.split(' ')[0];
      const full = cat !== 'newcust' && !reg && r() < 0.25 ? c.name : first;
      const n = lang === 'en' ? full : lang === 'hi' ? full.split(' ').map(toDeva).join(' ') : nameIn(lang, devaOf(c.name)); if (!n) continue;
      const amt = pick(AMT), a = reg ? spell(lang, amt) : lang === 'hi' && r() < 0.35 ? `${amt} रुपये` : String(amt);
      const f = String(pick([101, 102, 204, 302, 305, 401, 404, 503, 607, 702, 804, 1203])), h = pick(['3', '4', '5', '6', '11', '12']);
      const say = tpl.replace('{n}', n).replace('{a}', a).replace('{f}', f).replace('{h}', h).replace(/[,،.?!।]/g, ' ').replace(/\s+/g, ' ').trim();
      const want = cat === 'credit' || cat === 'pay' ? { k: cat, who: c.name, amt } : cat === 'balance' || cat === 'info' ? { k: 'info' } : cat === 'task' ? { k: 'task' } : cat === 'booking' ? { k: 'booking', who: c.name } : cat === 'ready' ? { k: 'ready', who: c.name } : cat === 'newcust' ? { k: 'newcust', name: first, flat: tpl.includes('{f}') ? f : undefined } : cat === 'address' ? { k: 'address', who: c.name } : { k: 'sale', amt };
      const [voice, spks] = pick(VOICES[lang]) as [string, number[]];
      cases.push({ id: `${prefix}${lang}${String(cases.length).padStart(5, '0')}`, lang, trade, seed, set: 'held', cat, say: [say], speak: [say], want: want as never, voice, spk: pick(spks), rate: Number((0.85 + r() * 0.35).toFixed(2)), noise: pick(NOISES), take: cases.length });
      return;
    }
  };
  const all = (lang: string, x?: T) => { for (let k = 0; k < +per; k++) for (const [cat, ps] of Object.entries(x ?? {})) for (const p of ps) make(lang, cat, p); };
  all('hi', t.hi); all('en', t.en); for (const [l, x] of Object.entries(t.r ?? {})) all(l, x);
  writeFileSync(out, cases.map((c) => JSON.stringify(c)).join('\n') + '\n'); console.log(cases.length, 'cases');
  if (!process.argv.includes('--text')) return;
  const g = new Map<string, [number, number]>(), bad: string[] = [];
  for (const c of cases) {
    const tries = wantsOf(c).map((want) => run({ trade: c.trade, cat: c.cat, say: c.say, want }, shopOf(c.trade, c.seed, c.lang), (c.lang === 'en' ? 'hi' : c.lang) as Lang)), ok = tries.some((x) => x.ok);
    for (const k of [c.lang, `${c.lang} ${c.cat}`]) { const a = g.get(k) ?? [0, 0]; a[0] += +ok; a[1]++; g.set(k, a); }
    if (!ok) bad.push(`${c.lang}/${c.cat}: ${c.say[0]} → ${tries[0].log[0]?.split('\n').slice(1).join(' ').trim().slice(0, 140)}`);
  }
  console.log([...g].map(([k, [a, b]]) => `${k} ${a}/${b}`).join(' | ')); writeFileSync(out + '.bad', bad.join('\n'));
})();
