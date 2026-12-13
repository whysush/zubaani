import { step, initialEngine, EngineCtx, EngineState, Effect, Reply } from '../src/core/engine';
import { seedData } from '../src/core/seed';
import { Lang } from '../src/core/lang/langs';

export type TestCtx = EngineCtx & { apply: (e: Effect[]) => void };
export function makeCtx(preferred: Lang = 'hi', locked = false): TestCtx {
  const ctx = { ...seedData(+new Date(2026, 10, 28, 10, 0)), locked, lockedBalance: false, preferred, now: new Date(2026, 10, 28, 10, 0) } as unknown as TestCtx;
  ctx.apply = (effects) => {
    for (const e of effects) {
      if (e.type === 'ledger') ctx.ledger = [...ctx.ledger, e.entry];
      if (e.type === 'task') ctx.tasks = [...ctx.tasks, e.task];
      if (e.type === 'order') ctx.orders = [...ctx.orders, e.order];
      if (e.type === 'customer') ctx.customers = [...ctx.customers, e.customer];
      if (e.type === 'learn') ctx.learned = [...ctx.learned, { ...e, learnedAt: 0 }];
      if (e.type === 'todo' && e.list === 'task') ctx.tasks = ctx.tasks.map((t) => (t.id === e.id ? { ...t, ...e.change } : t));
      if (e.type === 'todo' && e.list === 'order') ctx.orders = ctx.orders.map((o) => (o.id === e.id ? { ...o, status: e.change.status ?? o.status } : o));
      if (e.type === 'subscription') ctx.subscriptions = [...ctx.subscriptions.filter((s) => s.id !== e.next.id), e.next];
      if (e.type === 'purchase') ctx.purchases = [...(ctx.purchases ?? []), e.purchase];
      if (e.type === 'customer_info') ctx.customers = ctx.customers.map((c) => (c.id === e.customerId ? { ...c, ...e.change } : c));
      if (e.type === 'alias') ctx.customers = ctx.customers.map((c) => (c.id === e.customerId ? { ...c, aliases: [...c.aliases, e.alias] } : c));
      if (e.type === 'pause') ctx.subscriptions = ctx.subscriptions.map((s) => (s.id === e.subscriptionId ? { ...s, pauses: [...s.pauses, e.pause] } : s));
    }
  };
  return ctx;
}
export function talk(ctx: TestCtx, ...lines: (string | (() => void))[]) {
  let state: EngineState = initialEngine(ctx.preferred);
  const replies: Reply[] = [];
  const effects: Effect[] = [];
  for (const l of lines) {
    if (typeof l !== 'string') { l(); continue; }
    const r = step(state, { kind: 'text', text: l, source: 'console' }, ctx);
    ctx.apply(r.effects);
    effects.push(...r.effects);
    state = r.state;
    replies.push(r.reply);
  }
  return { replies, text: replies.map((r) => r.text), state, effects, saved: effects.flatMap((e) => (e.type === 'ledger' ? [`${e.entry.customerId}:${e.entry.delta}`] : [])) };
}
