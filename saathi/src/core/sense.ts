// Which of several transcripts is what the owner said? The Hindi and the English model both write something
// for every sentence, and Google offers several guesses. The surest one is often nonsense ("kopoobilti neks"
// for "will give next"). The app knows more than a speech model does: who the customers are, and what can be
// said to it. So each transcript is tried, without saving anything, and the one that makes sense wins.
import { heardWrong } from './heardWrong';
import { EngineState, initialEngine } from './engine';
import { bestScore } from './match';
import { heardEnglish } from './indianEnglish';
import { prepare } from './prepare';
import { hasIndic } from './text';
import { saathiStep, WorkCtx } from './work';

export interface Guess { text: string; sure: number; doubt?: number }

/** The offline English model spells what it hears ("one thousand at hundred", "comela"): put right by sound, like the Hindi one's. */
export function tidied(g: Guess, ctx: WorkCtx): Guess {
  if (ctx.preferred !== 'mr' && /[\u0900-\u097f]/.test(g.text)) g = { ...g, text: heardWrong(g.text, [...ctx.customers, ...ctx.suppliers]) };
  const e = heardEnglish(g.text, [...ctx.customers, ...ctx.suppliers], !hasIndic(g.text));
  return e ? { ...g, ...e } : g;
}

/** Both models heard an English sentence with one amount in it, but not the same one: the clearer amount counts. */
function clearerAmount(list: Guess[]): Guess[] {
  const [a, b] = list, one = (t: string) => { const m = t.match(/\b\d{2,6}\b/g); return m?.length === 1 ? m[0] : undefined; };
  if (a?.doubt === undefined || b?.doubt === undefined) return list;
  const x = one(a.text), y = one(b.text);
  return x && y && x !== y && b.doubt < a.doubt - 0.2 ? [{ ...a, text: a.text.replace(x, y) }, b] : list;
}

const LATER = /^(?:To-do:|I'll remind you:)/;
const NEW = /\b(?:new|naya|nayi|naye)\b/i;

/** How much sense a transcript makes here, from 0 (none) to about 4. */
export function senseOf(text: string, state: EngineState, ctx: WorkCtx): number {
  const names = [...ctx.customers, ...ctx.suppliers];
  const said = prepare(text, names, ctx.preferred);
  let r;
  try { r = saathiStep(state, { kind: 'text', text: said, source: 'console', via: 'mic' }, ctx).reply; } catch { return 0; }
  const { tone, en } = r;
  let n = tone === 'confirm' || tone === 'ok' ? 3 : tone === 'info' ? 2.5 : tone === 'ask' ? 1.5 : 0;
  if (/^Undo the last/.test(en)) n = 0.5; // never out of a half-heard word
  // anything at all can be kept as a to-do, so that says little, unless it was asked for
  if (LATER.test(en) && !/\b(?:remind|yaad|call|phone|milna|meet)\b/i.test(said)) n = 1;
  if (/^New account:/.test(en) && !NEW.test(said)) n = 0.5;
  if (/^(?:Whose account|No customer called|Which item|What is ')/.test(en)) n = 0.8;
  // a new customer's plan, with the name heard, is worth more than a guess without a name
  if (tone === 'ask' && r.form && !/^Who is this/.test(en)) n = 2.2;
  if (/^Who is this tiffin for/.test(en)) n = 0.9;
  // the open question is not answered by it: another guess may do
  if (/^(?:I didn't get that|That is not a 10-digit)/.test(en)) n = 0.2;
  // one of the shop's own people is named
  if (said.split(/\s+/).some((w) => w.length > 2 && bestScore(w, names) >= 0.85)) n += 1;
  return n;
}

/** The order in which to believe them. `sure` is the model's own certainty (0 is certain). */
export function mostSensible(guesses: Guess[], ctx: WorkCtx, state: EngineState = initialEngine(ctx.preferred)): Guess[] {
  if (guesses.length < 2) return guesses;
  // what was heard best is a question: a guess that turns it into a fact is not believed
  const top = guesses.reduce((a, b) => (b.sure > a.sure ? b : a)), asks = /(?:^|\s)(?:क्या|kya|कब|kab)(?=[\s?.]|$)/i;
  if (asks.test(top.text)) guesses = guesses.filter((g) => asks.test(g.text));
  return clearerAmount(guesses.map((g) => ({ g, n: g.sure + TUNE_SENSE.sense * senseOf(g.text, state, ctx) - (g.doubt === undefined && !hasIndic(g.text) && guesses.some((x) => hasIndic(x.text)) ? 0.2 : 0) })).sort((a, b) => b.n - a.n).map((x) => x.g));
}
export const SENSE = 0.2; // chosen on the tuning recordings: see scripts/voicebench
export const TUNE_SENSE = { sense: SENSE };
