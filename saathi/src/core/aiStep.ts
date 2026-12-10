// What happens with Claude's answer: the engine runs Claude's command from the same
// state the failed sentence started from. Pure, so it can be tested without a key.
import type { EngineState, Input, Reply } from './engine';
import { saathiStep, WorkCtx } from './work';
import type { AiOutcome } from './ai';

type Step = ReturnType<typeof saathiStep>;

/** "Sorry, I didn't get that": the rules found nothing to do. */
export const lost = (r: Reply) => r.tone === 'error' && /didn't get that/i.test(r.en);

export function afterAi(before: EngineState, input: Input & { kind: 'text' }, ctx: WorkCtx, failed: Step, o: AiOutcome): Step {
  if (o.ok && o.result.command) {
    const again = saathiStep(before, { ...input, text: o.result.command, alternatives: undefined }, ctx);
    if (!lost(again.reply)) return { ...again, reply: { ...again.reply, heard: o.result.heard || input.text, hint: [again.reply.hint, `Understood as: “${o.result.command}”`].filter(Boolean).join(' · ') } };
    return failed;
  }
  if (o.ok) return { ...failed, reply: { ...failed.reply, tone: 'info', text: 'Theek hai, kuch save nahi kiya.', en: 'OK, nothing to save there.', heard: o.result.heard || input.text } };
  if (o.error === 'auth') return { ...failed, reply: { ...failed.reply, hint: 'Claude could not be reached: the API key was refused. Check it in Settings.' } };
  return failed;
}
