// Compares Gemini + rules with the rules alone: GEMINI_API_KEY=… npx tsx saathi/scripts/gemini-try.ts sentences.txt [model]
import { readFileSync } from 'node:fs';
import { callGemini, MODEL } from '../src/voice/gemini';
import { toSentences } from '../src/core/understand';
import { chat, NOW, sample } from './probe';
const [file, model = MODEL] = process.argv.slice(2);
for (const line of readFileSync(file, 'utf8').split('\n').filter(Boolean)) {
  const [said, want] = line.split('|'), s = sample('tiffin'), t0 = Date.now();
  if (process.env.SLOW) await new Promise((r) => setTimeout(r, +process.env.SLOW!));
  try {
    const u = await callGemini(process.env.GEMINI_API_KEY!, { shop: s }, /\.wav$/.test(said) ? { wav: readFileSync(said).toString('base64') } : { text: said }, NOW, model);
    console.log(`\n> ${/\.wav$/.test(said) ? `(heard) ${u.transcript}` : said}\n  want: ${want}   ${Date.now() - t0} ms`);
    for (const x of toSentences(u, NOW)) console.log(`  "${x}" → ${chat(s, [x]).out[0].en.slice(0, 150)}`);
  } catch (e) { console.log(`\n> ${said}\n  FAILED ${(e as Error).message} ${(e as { body?: string }).body ?? ''}`); }
}
