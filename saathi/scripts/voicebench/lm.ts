// The word lists for src/voice/beam.ts: which words follow which when people talk to the app.
// npx tsx scripts/voicebench/lm.ts outdir cases.jsonl…   (names become @, numbers become #)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { plain, WordModel } from '../../src/voice/beam';
import { VCase } from './gen';
import { NAMES, SURNAMES } from './words';

const [out, ...files] = process.argv.slice(2);
const cases: VCase[] = files.flatMap((f) => readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
const words = (s: string) => s.replace(/[’']s\b/g, ' s').replace(/[,.?!।"“”]/g, ' ').split(/\s+/).filter(Boolean).map(plain);
const people = new Set([...NAMES, ...SURNAMES].flatMap(([a, b]) => [plain(a), plain(b)]));
const EN = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand'.split(' ');
const HI = ('शून्य एक दो तीन चार पांच पाच छह छः छे छ सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह पन्द्रह सोलह सत्रह अठारह उन्नीस बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस इकतालीस बयालीस तैंतालीस चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उनासी अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पंचानवे पचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे ' +
  'सवा डेढ़ ढाई साढ़े पौने सौ सो हज़ार लाख').split(' ').map(plain);
const EN_HI = 'ज़ीरो वन टू थ्री फोर फ़ोर फाइव फ़ाइव सिक्स सेवन एट नाइन टेन इलेवन ट्वेल्व थर्टीन फोर्टीन फिफ्टीन सिक्सटीन सेवनटीन एटीन नाइनटीन ट्वेंटी थर्टी फोर्टी फिफ्टी सिक्स्टी सिक्सटी सेवेंटी सेवंटी एटी एट्टी नाइंटी नाइनटी हंड्रेड हन्ड्रेड थाउज़ेंड थाउजेंड थाउसेंड'.split(' ').map(plain);

function make(sentences: string[][], numbers: string[]): WordModel {
  const num = new Set(numbers), uniq = new Map<string, number>();
  for (const s of sentences) {
    const t: string[] = [];
    for (const w of s) { const c = /^\d+$/.test(w) || (num.has(w) && !(w === plain('दो') && !s.some((x) => /^\d+$/.test(x) || (num.has(x) && x !== w)) )) ? '#' : people.has(w) ? '@' : w; if (!((c === '#' || c === '@') && t[t.length - 1] === c)) t.push(c); }
    // "time do", "likh do": the last word of a Hindi sentence is "give", not "two"
    if (s[s.length - 1] === plain('दो')) { if (t[t.length - 1] === '#' && !num.has(s[s.length - 2] ?? '') && !/^\d+$/.test(s[s.length - 2] ?? '')) t[t.length - 1] = plain('दो'); else if (/^\d+$/.test(s[s.length - 2] ?? '')) t.push(plain('दो')); }
    const k = t.join(' '); uniq.set(k, (uniq.get(k) ?? 0) + 1);
  }
  const u = new Map<string, number>(), b = new Map<string, number>(), t = new Map<string, number>(), hb = new Map<string, number>(), hu = new Map<string, number>();
  const inc = (m: Map<string, number>, k: string, n: number) => m.set(k, (m.get(k) ?? 0) + n);
  let N = 0;
  for (const [k, c] of uniq) {
    const n = Math.min(3, 1 + Math.log(c)), s = ['<s>', '<s>', ...k.split(' '), '</s>'];
    for (let i = 2; i < s.length; i++) { N += n; inc(u, s[i], n); inc(b, `${s[i - 1]} ${s[i]}`, n); inc(hu, s[i - 1], n); inc(t, `${s[i - 2]} ${s[i - 1]} ${s[i]}`, n); inc(hb, `${s[i - 2]} ${s[i - 1]}`, n); }
  }
  const round = (x: number) => Math.round(x * 100) / 100;
  const before = (k: string) => k.slice(0, k.lastIndexOf(' '));
  return { numbers: [...num],
    uni: Object.fromEntries([...u].map(([k, n]) => [k, round(Math.log(n / N))])),
    bi: Object.fromEntries([...b].map(([k, n]) => [k, round(Math.log(n / (hu.get(before(k))! + 1)))])),
    tri: Object.fromEntries([...t].map(([k, n]) => [k, round(Math.log(n / (hb.get(before(k))! + 1)))])) };
}
mkdirSync(out, { recursive: true });
const hindi = cases.filter((c) => c.lang === 'hi').flatMap((c) => c.speak.map(words)), eng = cases.filter((c) => c.lang === 'en');
const indian = eng.filter((c) => /[ऀ-ॿ]/.test(c.speak[0])).flatMap((c) => c.speak.map(words));
const save = (l: string, m: WordModel) => { const s = JSON.stringify(m); writeFileSync(`${out}/${l}.json`, s); console.log(l, Object.keys(m.uni).length, 'words', Object.keys(m.tri).length, 'triples', Math.round(s.length / 1024), 'kB'); };
save('hi', make([...hindi, ...indian], [...HI, ...EN_HI]));
save('en', make(eng.flatMap((c) => c.say.map(words)), EN));
