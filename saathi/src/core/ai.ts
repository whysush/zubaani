// Claude as Saathi's second pair of ears. The rule engine answers first: instantly,
// offline, and for everything it knows. When it does not understand a sentence
// (hurried, half-heard, oddly phrased, another language), Claude rewrites it into one
// short command in the engine's own words, and the engine runs that. So Claude never
// saves anything itself: money still gets the read-back card and a "haan".
//
// The key is the shop owner's own Anthropic API key, kept only on this device.
// The SDK is loaded only when Claude is first needed, so the app opens just as fast without it.
import type Anthropic from '@anthropic-ai/sdk';
const sdk = () => import('@anthropic-ai/sdk').then((m) => m.default);

export const AI_MODELS = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5 (best)' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 (fastest)' },
] as const;
export type AiModel = (typeof AI_MODELS)[number]['id'];

const KEY = 'saathi:ai-key', MODEL = 'saathi:ai-model';
const read = (k: string) => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } };
const write = (k: string, v: string) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* private mode */ } };
export const aiKey = () => read(KEY);
export const setAiKey = (k: string) => { write(KEY, k.trim()); client = null; };
export const aiModel = (): AiModel => (AI_MODELS.some((m) => m.id === read(MODEL)) ? read(MODEL) as AiModel : 'claude-opus-5-5');
export const setAiModel = (m: AiModel) => write(MODEL, m);
export const aiReady = () => !!aiKey() && (typeof navigator === 'undefined' || navigator.onLine);

export interface AiContext {
  trade: string;                 // "laundry", "salon", ...
  customers: string[];           // the shop's customer names
  suppliers?: string[];
  services?: string[];           // what the shop sells or does
  asking?: string;               // the question on the screen, if Saathi is waiting for an answer
  today: string;                 // "Thursday 10 December 2026"
}

export interface AiResult { heard: string; command: string }
async function resultFormat() {
  const [{ z }, { zodOutputFormat }] = await Promise.all([import('zod'), import('@anthropic-ai/sdk/helpers/zod')]);
  return zodOutputFormat(z.object({
    heard: z.string().describe('What the owner said, cleaned up, in Roman-letter Hinglish (or English if they spoke English). Names spelled as in the customer list.'),
    command: z.string().describe('One command in the app grammar, or an empty string when nothing actionable was said.'),
  }));
}

export const SYSTEM = `You are the ears of Saathi, a voice assistant that keeps the books for a small Indian business (kirana shop, salon, laundry, tailor, tiffin service and so on). The owner talks to it in a hurry, in Hindi, English or a mix, often in half sentences with filler words ("umm", "woh", "arre", "na"). Speech recognition may write Hindi in Devanagari, and may mishear names and numbers.

Your job: turn one utterance into one short command in the app's own grammar, so the app's rule engine can act on it. You never save anything; the app reads the command back to the owner for a yes/no.

Command grammar (Hinglish, Roman letters, amounts as digits, names exactly as in the customer list when one clearly matches):
- Credit / udhaar (customer took goods or service, will pay later): "<Name> ke <amount> likho <item>" (item optional)
- Payment received from a customer: "<Name> ne <amount> diye" + " upi" or " cash" if the mode was said
- A customer's balance: "<Name> ka kitna baaki hai"
- Order or job is ready: "<Name> ka order ready"
- Customer collected the order: "<Name> ne le liya"
- New order or job: "naya order <Name> <what> <price>" (+ " advance <amount>" and/or " <day> tak" if said)
- Booking / appointment: "<Name> <day> <time> baje <service>" where day is aaj, kal, parso or a weekday, e.g. "Neha kal 4 baje haircut"; use "shaam 6 baje" style for evening
- Customer came for their booking: "<Name> aa gayi"; did not come: "<Name> nahi aayi"; cancel: "<Name> ki booking cancel karo"
- To-do or reminder: "yaad dilana <task> <when>", e.g. "yaad dilana kal 10 baje bijli ka bill bharna hai"
- Questions: "aaj kya hai" (today's summary), "aaj kitna aaya" (money in today), "kis kis ke paise baaki hain" (who owes), "agla appointment kab hai", "kitne order ready hain"
- If the app is waiting for an answer, the command can be just the answer: "haan", "nahi", a number like "300", or a name

Rules:
- Never invent an amount, a name or a date that was not said. If a name was said but matches nobody, keep it as said.
- A misheard name that clearly sounds like one customer (same start, close sound) becomes that customer's name.
- Money words: "sau" = 100, "hazaar" = 1000, "dedh sau" = 150, "dhai sau" = 250, "saadhe teen sau" = 350, "1k" = 1000.
- "diye", "de gaya", "mil gaye", "aa gaye", "jama", "paid", "gave", "cleared", "gpay/phonepe/upi kiya" mean a payment. "likho", "udhaar", "baaki", "le gaya saaman", "owes", "took on credit" mean credit.
- A negative ("nahi diye", "didn't pay") is not a payment: return an empty command.
- If the owner said several things, return only the first actionable one.
- Greetings, fillers and chit-chat: empty command.`;

export function userMessage(text: string, alternatives: string[], ctx: AiContext): string {
  const lines = [
    `Business: ${ctx.trade}. Today is ${ctx.today}.`,
    `Customers: ${ctx.customers.slice(0, 300).join(', ') || '(none yet)'}`,
  ];
  if (ctx.suppliers?.length) lines.push(`Suppliers: ${ctx.suppliers.slice(0, 50).join(', ')}`);
  if (ctx.services?.length) lines.push(`Sells / does: ${ctx.services.slice(0, 40).join(', ')}`);
  if (ctx.asking) lines.push(`The app is waiting for an answer to: "${ctx.asking}"`);
  lines.push(`Utterance: "${text}"`);
  if (alternatives.length) lines.push(`Other ways the recogniser heard it: ${alternatives.slice(0, 3).map((a) => `"${a}"`).join(', ')}`);
  return lines.join('\n');
}

let client: Anthropic | null = null;
async function getClient(): Promise<Anthropic> {
  // The owner's own key, on their own device: the browser talks to the API directly.
  if (!client) { const A = await sdk(); client = new A({ apiKey: aiKey(), dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 15000 }); }
  return client;
}

export type AiOutcome = { ok: true; result: AiResult } | { ok: false; error: 'nokey' | 'auth' | 'rate' | 'network' | 'refused' | 'other' };

/** Ask Claude what the owner meant. */
export async function aiUnderstand(text: string, alternatives: string[], ctx: AiContext, signal?: AbortSignal): Promise<AiOutcome> {
  if (!aiKey()) return { ok: false, error: 'nokey' };
  const A = await sdk().catch(() => null);
  if (!A) return { ok: false, error: 'network' }; // the SDK itself could not be loaded
  try {
    const response = await (await getClient()).messages.parse({
      model: aiModel(),
      max_tokens: 2000,
      system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: userMessage(text, alternatives, ctx) }],
      output_config: { effort: 'low', format: await resultFormat() },
    }, { signal });
    if (response.stop_reason === 'refusal') return { ok: false, error: 'refused' };
    const out = response.parsed_output;
    if (!out) return { ok: false, error: 'other' };
    return { ok: true, result: { heard: out.heard.trim(), command: out.command.trim() } };
  } catch (e) {
    if (e instanceof A.AuthenticationError || e instanceof A.PermissionDeniedError) return { ok: false, error: 'auth' };
    if (e instanceof A.RateLimitError) return { ok: false, error: 'rate' };
    if (e instanceof A.APIConnectionError) return { ok: false, error: 'network' };
    return { ok: false, error: 'other' };
  }
}

/** Check a key before saving it: one tiny request. */
export async function testKey(key: string, model: AiModel): Promise<'ok' | 'auth' | 'network' | 'other'> {
  const A = await sdk().catch(() => null);
  if (!A) return 'network';
  try {
    const c = new A({ apiKey: key.trim(), dangerouslyAllowBrowser: true, maxRetries: 0, timeout: 15000 });
    await c.messages.create({ model, max_tokens: 16, output_config: { effort: 'low' }, messages: [{ role: 'user', content: 'Reply with OK.' }] });
    return 'ok';
  } catch (e) {
    if (e instanceof A.AuthenticationError || e instanceof A.PermissionDeniedError) return 'auth';
    if (e instanceof A.APIConnectionError) return 'network';
    return 'other';
  }
}
