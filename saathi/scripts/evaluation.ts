// Scores labelled sentences against the app, with the metrics of the Round 3 evaluation plan.
// These are TYPED sentences: they test understanding, not speech recognition (see docs/EVALUATION.md).
import { readFileSync } from 'node:fs';
import { initialEngine, step, EngineState, Effect } from '../src/core/engine';
import { interpret } from '../src/core/interpret';
import { makeCtx } from '../tests/helpers';
import { Lang } from '../src/core/lang/langs';

export interface Sentence { id: string; lang: Lang; text: string; category: string; intent: string | null; customer: string | null; amount: number; critical: boolean }
export interface Outcome {
  s: Sentence; intent: string | null; intentOk: boolean; asked: boolean; customerOk: boolean | null;
  saved: string[]; amountOk: boolean; silentError: boolean; savedBeforeYes: boolean;
}
export interface Report { version: string; testSet: string; date: string; outcomes: Outcome[] }

const ASKING = new Set(['pick_customer', 'guess_customer', 'new_customer', 'ask_customer']);

export function evaluateOne(s: Sentence): Outcome {
  const ctx = makeCtx(s.lang);
  const it = interpret(s.text, ctx).actions[0];
  const intent = it?.type ?? null;
  let state: EngineState = initialEngine(s.lang);
  const first = step(state, { kind: 'text', text: s.text, source: 'console', via: 'typed' }, ctx);
  const savedBeforeYes = first.effects.some((e) => e.type === 'ledger');
  ctx.apply(first.effects);
  state = first.state;
  const asked = ASKING.has(state.phase.k);
  // a question (balance, history) is answered at once: who it was about comes from the parser
  const parsed = it && 'item' in it.customer && it.customer.status === 'resolved' ? it.customer.item.id : undefined;
  const resolved = ('d' in state.phase ? state.phase.d.customer?.id : undefined) ?? parsed;
  const all: Effect[] = [...first.effects];
  // a yes, and one more for a large amount; never an answer to "which one?"
  for (let i = 0; i < 2 && (state.phase.k === 'confirm' || state.phase.k === 'big'); i++) {
    const r = step(state, { kind: 'text', text: 'haan', source: 'console', via: 'typed' }, ctx);
    ctx.apply(r.effects); all.push(...r.effects); state = r.state;
  }
  const saved = all.flatMap((e) => (e.type === 'ledger' ? [`${e.entry.customerId}:${e.entry.delta}`] : []));
  const want = s.amount === 0 ? [] : [`${s.customer}:${s.amount}`];
  const amountOk = JSON.stringify(saved) === JSON.stringify(want);
  const customerOk = s.customer === null ? null : s.customer === 'ask' ? asked : resolved === s.customer || (asked ? false : saved.some((x) => x.startsWith(`${s.customer}:`)) || resolved === s.customer);
  return { s, intent, intentOk: intent === s.intent, asked, customerOk, saved, amountOk, silentError: saved.length > 0 && !amountOk, savedBeforeYes };
}

export function evaluate(path = new URL('../tests/eval/sentences.json', import.meta.url)): Report {
  const set = JSON.parse(readFileSync(path, 'utf8'));
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  return { version: pkg.version, testSet: set.version, date: new Date().toISOString().slice(0, 10), outcomes: (set.sentences as Sentence[]).map(evaluateOne) };
}

const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1)}%` : '—');
export function markdown(r: Report): string {
  const o = r.outcomes;
  const money = o.filter((x) => x.s.amount !== 0);
  const named = o.filter((x) => x.customerOk !== null);
  const row = (name: string, xs: Outcome[]) => `| ${name} | ${xs.length} | ${pct(xs.filter((x) => x.intentOk).length, xs.length)} | ${pct(xs.filter((x) => x.s.amount !== 0 && x.amountOk).length, xs.filter((x) => x.s.amount !== 0).length)} | ${pct(xs.filter((x) => x.customerOk).length, xs.filter((x) => x.customerOk !== null).length)} | ${pct(xs.filter((x) => x.asked).length, xs.length)} | ${xs.filter((x) => x.silentError).length} |`;
  const by = (key: (x: Outcome) => string) => [...new Set(o.map(key))].sort().map((k) => row(k, o.filter((x) => key(x) === k)));
  const misses = o.filter((x) => !x.intentOk || !x.amountOk || x.customerOk === false);
  return [
    `App ${r.version}, test set ${r.testSet}, run on ${r.date}. ${o.length} typed sentences, ${o.filter((x) => x.s.critical).length} of them critical.`,
    '',
    '| Group | Sentences | Intent | Amount | Customer | Asked again | Wrong entry saved |',
    '|---|---|---|---|---|---|---|',
    row('**All**', o),
    row('Critical', o.filter((x) => x.s.critical)),
    ...by((x) => `Language: ${x.s.lang}`),
    ...by((x) => `Type: ${x.s.category}`),
    '',
    `- **Amount** counts only sentences that should save money (${money.length}); it is exact, after one yes (and a second yes for a large amount).`,
    `- **Customer** counts sentences that name somebody (${named.length}); for a name that fits several people, or nobody, "right" means the app asked.`,
    `- **Wrong entry saved** is the silent error rate: money saved that differs from the label. Saved before a yes: ${o.filter((x) => x.savedBeforeYes).length}.`,
    '',
    misses.length ? '**Not as labelled:**' : '**Every sentence was handled as labelled.**',
    ...misses.map((x) => `- ${x.s.id} (${x.s.lang}, ${x.s.category}) "${x.s.text}": understood as ${x.intent ?? 'nothing'}${x.asked ? ', asked who' : ''}, saved ${x.saved.join(' ') || 'nothing'}; label ${x.s.intent ?? 'nothing'}, ${x.s.amount ? `${x.s.customer}:${x.s.amount}` : 'nothing saved'}`),
  ].join('\n');
}
