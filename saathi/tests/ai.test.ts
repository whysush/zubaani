// The Claude fallback: what the engine does with Claude's answer (no network here).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialEngine } from '../src/core/engine';
import { saathiStep, WorkCtx } from '../src/core/work';
import { afterAi, lost } from '../src/core/aiStep';
import { userMessage, AI_MODELS } from '../src/core/ai';
import { sample, NOW } from '../scripts/probe';

const shop = sample('salon');
const ctx: WorkCtx = { ...shop, locked: false, lockedBalance: false, preferred: 'hi', now: NOW };
const MESSY = 'neha wala woh pichhla';
const input = { kind: 'text' as const, text: MESSY, source: 'console' as const, via: 'mic' as const };

test('a sentence the rules cannot place is "lost", and Claude\'s command takes over', () => {
  const s0 = initialEngine('hi');
  const failed = saathiStep(s0, input, ctx);
  assert.ok(lost(failed.reply), failed.reply.en);
  const r = afterAi(s0, input, ctx, failed, { ok: true, result: { heard: 'Neha ke 500 likho', command: 'Neha Gupta ke 500 likho' } });
  assert.equal(r.reply.tone, 'confirm', r.reply.en);
  assert.match(r.reply.en, /Neha Gupta — ₹500/);
  assert.match(r.reply.hint ?? '', /Understood as/);
  assert.equal(r.effects.length, 0, 'nothing is saved before "haan"');
  const yes = saathiStep(r.state, { kind: 'text', text: 'haan', source: 'console', via: 'mic' }, ctx);
  assert.ok(yes.effects.some((e) => e.type === 'ledger' && e.entry.delta === 500));
});

test('Claude says there was nothing to do: a calm "nothing saved", not an error', () => {
  const s0 = initialEngine('hi');
  const failed = saathiStep(s0, input, ctx);
  const r = afterAi(s0, input, ctx, failed, { ok: true, result: { heard: MESSY, command: '' } });
  assert.equal(r.reply.tone, 'info');
  assert.equal(r.effects.length, 0);
});

test('a command the engine still cannot use, or a failed call, keeps the original reply', () => {
  const s0 = initialEngine('hi');
  const failed = saathiStep(s0, input, ctx);
  assert.equal(afterAi(s0, input, ctx, failed, { ok: true, result: { heard: '', command: 'zzz qqq' } }), failed);
  assert.equal(afterAi(s0, input, ctx, failed, { ok: false, error: 'network' }), failed);
  assert.match(afterAi(s0, input, ctx, failed, { ok: false, error: 'auth' }).reply.hint ?? '', /key was refused/);
});

test('the request carries the names, the business and the open question', () => {
  const m = userMessage('नेहा के 500', ['neha ke 500'], { trade: 'salon', customers: ['Neha Gupta', 'Meena Iyer'], asking: 'Neha Gupta — ₹500 credit. Correct?', today: 'Thursday 10 December 2026' });
  assert.match(m, /Neha Gupta, Meena Iyer/);
  assert.match(m, /waiting for an answer/);
  assert.match(m, /Other ways/);
  assert.equal(AI_MODELS[0].id, 'claude-opus-5-5');
});
