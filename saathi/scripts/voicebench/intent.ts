// Trains src/core/intent.ts. npx tsx intent.ts out.json fold/of|all extra-weight cases.jsonl… -- patterns.jsonl… -- heard:cases.jsonl:heard.jsonl…
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { features, Kind, KINDS, shape, SIZE } from '../../src/core/intent';
import { prepare } from '../../src/core/prepare';
import { tidied } from '../../src/core/sense';
import { NOW } from '../probe';
import { shopOf, VCase } from './gen';
const [out, fold, w2, ...rest] = process.argv.slice(2);
const groups: string[][] = [[]]; for (const a of rest) a === '--' ? groups.push([]) : groups[groups.length - 1].push(a);
const read = (f: string): VCase[] => readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const infoKind = (t: string): Kind => /\b(?:ka?ma+\w*|aa?mda?ni|kaa?roba+r|earn\w*|made|make|sales?|sel|sold|sell|bikri|bika|galla|galle|income|came in|aaye|aaya|aayi|business|collection|collected|dhandha|profit|munaa?fa|revenue|received|cash)\b|कमाई/i.test(t) ? 'earned' : /\b(?:udhaa?r\w*|baaki|baki|lena|lene|lenaa|owes?|owing|pending|collect|dues?|outstanding|vasoo?li?\w*|baka+y\w*|pais[ae]|paid|pay|money|credit)\b/i.test(t) && !/\b(?:today|aaj)\b.*\b(?:work|kaam)\b/i.test(t) ? 'owed' : 'today';
const label = (c: VCase, text: string): Kind => {
  const k = (c.want as { k: string }).k;
  if (c.cat === 'balance') return 'balance';
  if (k === 'info') return c.cat === 'info' ? infoKind(text) : 'other';
  return (KINDS as readonly string[]).includes(k) ? (k as Kind) : 'other';
};
interface Row { f: number[]; y: number; w: number }
const seen = new Map<string, Row & { n: number }>();
const put = (c: VCase, said: string, w: number) => {
  if (c.say.length > 1) return; // answers and corrections are not sentences of their own
  const s = shopOf(c.trade, c.seed, c.lang), names = [...s.customers, ...s.suppliers], t = prepare(said, names, c.lang === 'en' ? 'hi' : c.lang), sh = shape(t, names);
  if (sh.length < 2) return;
  const y = KINDS.indexOf(label(c, t)), key = `${y}|${sh.join(' ')}`, had = seen.get(key);
  if (had) { had.n++; had.w = Math.max(had.w, w); } else seen.set(key, { f: features(sh), y, w, n: 1 });
};
for (const f of groups[0]) for (const c of read(f)) put(c, c.say[0], 1);
const [k, of] = fold === 'all' ? [-1, 1] : fold.split('/').map(Number);
for (const f of groups[1] ?? []) read(f).forEach((c, i) => { if (i % of !== k) put(c, c.say[0], +w2); });
for (const spec of groups[2] ?? []) {
  const [cf, hf, nth = '4'] = spec.split(':'); if (!existsSync(hf)) continue;
  const cs = new Map(read(cf).filter((_, i) => i % +nth === 0).map((c) => [`${c.id}_0`, c]));
  for (const l of readFileSync(hf, 'utf8').split('\n')) { if (!l) continue; const x = JSON.parse(l), c = cs.get(x.key); if (!c) continue;
    const s = shopOf(c.trade, c.seed, c.lang), ctx = { ...s, locked: false, lockedBalance: false, preferred: 'hi', now: NOW } as never;
    for (const [lang, [text, sure]] of Object.entries(x.r) as [string, [string, number]][]) if (text && sure > -0.35 && !(c.lang === 'hi' && lang === 'en')) put(c, tidied({ text, sure }, ctx).text, 0.35); }
}
const rows = [...seen.values()]; for (const r of rows) r.w *= Math.min(3, 1 + Math.log(r.n));
const K = KINDS.length, W = new Float32Array(SIZE * K); let seed = 1; const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
// a rare kind counts as much as a common one, up to a point
const tot = new Float64Array(K); for (const r of rows) tot[r.y] += r.w; const avg = tot.reduce((a, b) => a + b) / K, bal = [...tot].map((t) => Math.min(3, Math.max(0.5, Math.sqrt(avg / (t || 1)))));
const EPOCHS = 25;
for (let e = 0; e < EPOCHS; e++) {
  const lr = 1.2 * (1 - e / EPOCHS) + 0.02;
  for (let i = rows.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [rows[i], rows[j]] = [rows[j], rows[i]]; }
  for (const r of rows) {
    const z = new Float64Array(K), n = 1 / Math.sqrt(r.f.length);
    for (const i of r.f) for (let c = 0; c < K; c++) z[c] += W[i * K + c];
    let m = -1e9; for (let c = 0; c < K; c++) { z[c] *= n; if (z[c] > m) m = z[c]; } let sum = 0; for (let c = 0; c < K; c++) sum += (z[c] = Math.exp(z[c] - m));
    for (let c = 0; c < K; c++) { const g = (z[c] / sum - (c === r.y ? 1 : 0)) * r.w * bal[r.y] * n * lr; if (Math.abs(g) > 1e-6) for (const i of r.f) W[i * K + c] -= g + 2e-5 * lr * W[i * K + c]; }
  }
}
let max = 0; const sorted = [...W].map(Math.abs).sort((a, b) => b - a); max = sorted[Math.floor(sorted.length * 0.0005)];
const q = new Int8Array(W.length); for (let i = 0; i < W.length; i++) q[i] = Math.max(-127, Math.min(127, Math.round((W[i] / max) * 127)));
writeFileSync(out, JSON.stringify({ scale: max / 127, w: Buffer.from(q.buffer).toString('base64') }));
console.log(rows.length, 'sentences', [...tot].map((t, i) => `${KINDS[i]}:${Math.round(t)}`).join(' '), Math.round((q.length * 4) / 3 / 1024), 'kB');
