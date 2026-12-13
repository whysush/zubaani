// Try sentences against a sample business: npx tsx saathi/scripts/probe.ts salon "line1" "line2|haan" ...
import { initialEngine, EngineState, Effect } from '../src/core/engine';
import { saathiStep, WorkCtx } from '../src/core/work';
import { applyOne } from '../src/store';
import { demoShop } from '../src/core/demo';
import { seedData } from '../src/core/seed';
import { ShopData } from '../src/core/types';
import { TradeId } from '../src/core/trades';
import { Lang } from '../src/core/lang/langs';
import { prepare } from '../src/core/prepare';

export const NOW = new Date(2026, 11, 10, 11, 0);
export function sample(trade: TradeId): ShopData { return demoShop(trade, { ...seedData().settings, lang: 'hi' }, NOW.getTime()); }
export function chat(s: ShopData, lines: string[], lang: Lang = 'hi') {
  let state: EngineState = initialEngine(lang);
  const out: { said: string; en: string; tone?: string; chips: string[]; effects: Effect[]; share?: string; page?: string; rows?: { label: string; from?: string; to: string }[] }[] = [];
  for (const l of lines) {
    const ctx: WorkCtx = { ...s, locked: false, lockedBalance: false, preferred: lang, now: NOW };
    const text = process.env.RAW ? l : prepare(l, [...s.customers, ...s.suppliers], lang);
    const r = saathiStep(state, { kind: 'text', text, source: 'console', via: 'mic' }, ctx);
    for (const e of r.effects) s = applyOne(s, e);
    state = r.state;
    out.push({ said: l, en: r.reply.en, tone: r.reply.tone, chips: (r.reply.chips ?? []).map((c) => c.label), effects: r.effects, share: r.reply.share, page: r.reply.openPage, rows: r.reply.changes });
  }
  return { s, out, state };
}
const fx = (e: Effect) => e.type + ('job' in e && e.job ? `:${(e as any).job.title}` : 'entry' in e ? `:${(e as any).entry.kind}${(e as any).entry.delta}` : 'task' in e ? `:${(e as any).task.text}` : 'stage' in e ? `:${(e as any).stage}` : '');
if (process.argv[1]?.endsWith('probe.ts')) {
  const [trade, ...lines] = process.argv.slice(2);
  for (const l of lines) {
    const r = chat(sample(trade as TradeId), l.split('|'));
    for (const o of r.out) console.log(`> ${o.said}\n  [${o.tone}] ${o.en}${o.chips.length ? `  {${o.chips.join(' / ')}}` : ''}${(o.rows ?? []).map((x) => `\n      ${x.label}: ${x.from ? `${x.from} -> ` : ''}${x.to}`).join('')}${o.effects.length ? `\n  => ${o.effects.map(fx).join(', ')}` : ''}`);
  }
}
