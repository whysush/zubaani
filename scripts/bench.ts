// Benchmark:  npx tsx scripts/bench.ts [path to another copy of src/ to compare with]
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const root = resolve(process.argv[2] ?? 'src');
const load = (f: string) => import(pathToFileURL(resolve(root, f)).href);
const { interpret } = await load('core/interpret.ts');
const { seedData } = await load('core/seed.ts');
const L = await load('core/ledger.ts');

const syll = ['ra', 'me', 'su', 'ni', 'ka', 'vi', 'lo', 'ha', 'de', 'pu', 'ja', 'mo', 'ti', 'sha', 'go', 'ba'];
const word = (n: number, len: number) => { let s = ''; for (let i = 0; i < len; i++) { s += syll[n % 16]; n = Math.floor(n / 16) + i * 7; } return s; };
const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: 'x' + i, name: `${word(i * 37 + 5, 3)} ${word(i * 101 + 3, 3)}`, aliases: [] as string[], createdAt: 0 }));
const p95 = (f: (k: number) => void, n = 40) => { const t: number[] = []; for (let k = 0; k < n; k++) { const a = performance.now(); f(k); t.push(performance.now() - a); } t.sort((a, b) => a - b); return { mid: t[n >> 1], p95: t[Math.floor(n * 0.95)] }; };
const show = (name: string, r: { mid: number; p95: number }) => console.log(`${name.padEnd(46)} median ${r.mid.toFixed(2).padStart(8)} ms   p95 ${r.p95.toFixed(2).padStart(8)} ms`);

console.log(root);
for (const n of [10, 100, 1000, 5000]) {
  const customers = people(n);
  const ctx = { ...seedData(), customers };
  show(`understand one sentence, ${n} customers`, p95((k) => interpret(`${customers[(k * 7) % n].name} ke khaate mein maaza ke ${k + 10} rupaye add kar do`, ctx)));
}
const te: [string, string][] = [['te', 'శర్మ ఖాతాలో నూట యాభై రూపాయలు రాయి'], ['ta', 'ஷர்மா கணக்கில் நூற்று ஐம்பது ரூபாய் எழுது'], ['bn', 'শর্মার খাতায় একশো পঞ্চাশ টাকা লেখো']];
if (interpret(te[0][1], seedData()).actions.length) {
  for (const [l, s] of te) {
    const a = performance.now(); interpret(s, seedData()); const first = performance.now() - a;
    console.log(`${`${l}: very first sentence (builds its dictionary)`.padEnd(46)} ${first.toFixed(1)} ms`);
    const ctx = { ...seedData(), customers: people(1000) };
    show(`${l}: one sentence, 1000 customers`, p95((k) => interpret(`${s} ${k}`, ctx)));
  }
}
for (const n of [1000, 10000, 50000]) {
  const ledger = Array.from({ length: n }, (_, i) => ({ id: 'e' + i, ts: i, customerId: 'x' + (i % 20), kind: i % 10 === 9 ? 'reversal' : 'credit', delta: 10, source: 'app', reversesId: i % 10 === 9 ? 'e' + (i - 1) : undefined }));
  const mine = ledger.filter((e) => e.customerId === 'x1');
  show(`customer page, ${n} entries in the book`, p95(() => {
    if (L.reversedIds) { const gone = L.reversedIds(ledger); mine.forEach((e) => gone.has(e.id)); } else mine.forEach((e) => L.isReversed(ledger, e.id));
  }, 10));
}

// account opening, slang, answers in the middle of a question, and repeat deliveries
const E = await load('core/engine.ts');
const D = await load('core/deliveries.ts').catch(() => null);
const long = 'Mishra ji jo Florence building mein flat A-504 mein rehte hain mandir ke paas unka naya khata kholo aur unke 300 rupaye likho ';
for (const n of [100, 1000, 5000]) {
  const customers = people(n).map((c, i) => ({ ...c, flat: String(100 + i), building: `${word(i % 40, 3)} Tower`, place: `${word(i % 25, 2)} Gali` }));
  const subscriptions = customers.map((c, i) => ({ id: 's' + i, customerId: c.id, item: ['Milk', 'Paani ka can', 'Akhbar'][i % 3], schedule: '', repeat: 'daily', start: 0, pauses: [], done: [] }));
  const ctx = { ...seedData(), customers, subscriptions, locked: false, lockedBalance: false, preferred: 'hi' };
  const name = (k: number) => customers[(k * 7) % n].name;
  const run = (title: string, lines: (k: number) => string[]) => show(`${title}, ${n} customers`, p95((k) => {
    let st = E.initialEngine('hi');
    for (const text of lines(k)) st = E.step(st, { kind: 'text', text, source: 'app' }, ctx).state;
  }, 15));
  run('open an account', () => ['Mishra ji ka naya khata kholo, A-504 Florence building']);
  run('open an account, long sentence', () => [long]);
  run('"lauta diye"', (k) => [`${name(k)} ne 150 lauta diye`]);
  run('"aadha udhaar chuka diya"', (k) => [`${name(k)} ne aadha udhaar chuka diya`]);
  run('new sentence in the middle of a question', (k) => [`${name(k)} ke 50 likho`, 'nahi', `${name(k + 3)} ne 60 lauta diye`]);
  if (D) {
    run('"roz 2 litre doodh dena hai"', (k) => [`${name(k)} ko roz 2 litre doodh dena hai`]);
    run('"doodh kisko dena hai"', () => ['Aaj doodh kisko dena hai']);
    show(`deliveries page, ${n} deliveries`, p95(() => D.deliveryGroups(ctx, Date.now()), 15));
  }
}
const small = { ...seedData(), locked: false, lockedBalance: false, preferred: 'hi' };
for (const words of [50, 200, 800]) {
  const text = Array.from({ length: Math.ceil(words / 22) }, () => long).join('').split(' ').slice(0, words).join(' ');
  show(`one sentence of ${words} words`, p95(() => interpret(text, small), 5));
}
