// The parts of the built-in voice that need no browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decode, melFeatures, parseVocab } from '../src/voice/features';
import { joinPieces, shouldStop, watchSpeech, whoHears } from '../src/voice/listen';
import { packFiles, packMB } from '../src/voice/modelStore';
import { chooseVoice } from '../src/voice/voices';
import { letterIds, voiceText } from '../src/voice/voiceText';
import { LANGS } from '../src/core/lang/langs';

test('sound features are the same as in the reference (Python) version', () => {
  const pcm = Float32Array.from({ length: 8000 }, (_, i) => { const t = i / 16000; return 0.3 * Math.sin(2 * Math.PI * 440 * t) + 0.2 * Math.sin(2 * Math.PI * (300 + 1500 * t) * t); });
  const { data, frames, valid } = melFeatures(pcm);
  assert.deepEqual([frames, valid], [51, 50]);
  for (const [band, frame, want] of [[0, 0, 5.2687], [5, 10, -0.2919], [20, 25, -0.1721], [40, 3, -0.5954], [60, 44, -0.2326], [79, 49, 2.9308], [79, 50, 0]]) {
    assert.ok(Math.abs(data[band * frames + frame] - want) < 0.002, `band ${band}, frame ${frame}: ${data[band * frames + frame]}, not ${want}`);
  }
});
test('sound of any length, and silence, give real numbers', () => {
  for (const n of [0, 1, 159, 160, 321, 5000]) for (const v of [0, 1]) assert.ok(melFeatures(new Float32Array(n).fill(v)).data.every(Number.isFinite), `${n} samples`);
});
test('every language has a word list that ends in the blank, and a pinned model', () => {
  for (const { code } of LANGS) {
    const v = parseVocab(readFileSync(new URL(`../src/voice/vocab/${code}.txt`, import.meta.url), 'utf8'));
    assert.equal(v.blank, code === 'en' ? 1024 : 256, code);
    for (const f of packFiles(code)) {
      assert.match(f.url, /^https:\/\/huggingface\.co\/.+\/resolve\/[0-9a-f]{40}\//);
      assert.match(f.sha, /^[0-9a-f]{64}$/);
    }
    assert.ok(packMB(code) < 150);
  }
});
test('repeats and blanks are left out', () => {
  const vocab = parseVocab('<unk> 0\n▁ha 1\nan 2\n<blk> 3\n');
  const scores = Float32Array.from([1, 1, 3, 2, 3, 2, 0].flatMap((best) => [0, 1, 2, 3].map((k) => (k === best ? 0 : -9))));
  assert.equal(decode(scores, 4, vocab), 'haanan');
});

test('numbers are said as words', () => {
  assert.equal(voiceText('रमेश वर्मा, 604, 213 रुपये', 'hi'), `<hi>${'रमेश वर्मा, छह सौ चार, दो सौ तेरह रुपये.'.normalize('NFKD')}</hi>`);
  assert.equal(voiceText('Pappu, ₹1,250 credit. Correct?', 'en'), '<en>Pappu, one thousand two hundred fifty rupees credit. Correct?</en>');
  assert.equal(voiceText('₹15,000', 'en'), '<en>fifteen thousand rupees.</en>');
  assert.doesNotMatch(voiceText('A-504 “Maaza” ₹20.50 — ok (3)', 'hi'), /[\d₹“”—()]/);
  assert.deepEqual(letterIds('a☃', 'en', []), []);
});

const V = (name: string, lang: string, voiceURI = name) => ({ name, lang, voiceURI });
test('robotic voices are never chosen', () => {
  assert.equal(chooseVoice([V('Hindi+Adam', 'hi', 'urn:moz-tts:speechd:Hindi+Adam?hi'), V('eSpeak Hindi', 'hi-IN'), V('Zarvox', 'en-US'), V('Fred', 'en-US')], 'hi'), undefined);
  assert.equal(chooseVoice([V('eSpeak English', 'en-GB'), V('Zarvox', 'en-US')], 'en'), undefined);
  assert.equal(chooseVoice([V('Lekha', 'hi-IN'), V('Google हिन्दी', 'hi-IN')], 'hi')?.name, 'Google हिन्दी');
  assert.equal(chooseVoice([V('Microsoft Swara Online (Natural)', 'hi_IN')], 'mr')?.name, 'Microsoft Swara Online (Natural)');
  assert.equal(chooseVoice([V('Samantha', 'en-US'), V('Rishi', 'en-IN')], 'en')?.name, 'Rishi');
  assert.equal(chooseVoice([V('Samantha', 'en-US')], 'ta'), undefined);
});

/** Plays a list of [ms, loudness] and says when listening would stop. */
function stopsAt(mode: 'hold' | 'tap' | 'answer', parts: [number, number][], windowMs = 5000): number | null {
  const w = watchSpeech();
  let now = 1000;
  for (const [ms, db] of parts) {
    for (let t = 0; t < ms; t += 16) { now += 16; w.hear(db, now); if (shouldStop(mode, w, now, 1000, windowMs)) return now - 1000; }
  }
  return null;
}
const between = (v: number | null, lo: number, hi: number) => assert.ok(v !== null && v >= lo && v <= hi, `${v} is not between ${lo} and ${hi}`);
test('a tap listens until a pause', () => {
  between(stopsAt('tap', [[500, -60], [2000, -25], [5000, -60]]), 3800, 4100);
  between(stopsAt('tap', [[500, -45], [800, -20], [700, -45], [800, -20], [5000, -45]]), 4100, 4400); // a short pause does not end it
  between(stopsAt('tap', [[9000, -60]]), 6900, 7200);   // nobody speaks
  between(stopsAt('tap', [[500, -60], [50, -15], [9000, -60]]), 6900, 7200); // a knock is not speech
  between(stopsAt('tap', [[30000, -100]]), 6900, 7200); // pure digital silence
});
test('holding the button never stops early, but always stops in the end', () => {
  assert.equal(stopsAt('hold', [[500, -60], [1000, -25], [9000, -60]]), null);
  assert.equal(stopsAt('hold', [[20000, -25], [20000, -80], [15000, -25]]), null); // long pauses too
  between(stopsAt('hold', [[90000, -25]]), 59900, 60200);
});
test('the "yes or no?" window is short, but lets an answer finish', () => {
  between(stopsAt('answer', [[9000, -60]]), 4900, 5200);
  between(stopsAt('answer', [[600, -60], [500, -25], [5000, -60]]), 1800, 2100);
  between(stopsAt('answer', [[4600, -60], [1200, -25], [5000, -60]]), 6000, 6800);
  between(stopsAt('answer', [[500, -60], [60000, -25]]), 5000, 9200);
});

test('a sentence that Android sends several times is heard once', () => {
  assert.equal(joinPieces(['Ramesh ke', 'ramesh ke 50', 'Ramesh ke 50 likho', 'Ramesh ke 50 likho', '']), 'Ramesh ke 50 likho');
  assert.equal(joinPieces(['रमेश के', 'रमेश के पचास लिखो', 'रमेश के']), 'रमेश के पचास लिखो');
  assert.equal(joinPieces(['Ramesh ke 50 likho', 'aur Pappu ke 70 likho']), 'Ramesh ke 50 likho aur Pappu ke 70 likho');
  assert.equal(joinPieces(['Pappu ke 5', '50 likho']), 'Pappu ke 5 50 likho'); // different words are never dropped
  assert.equal(joinPieces([]), '');
});

test('a frozen page is not a pause', () => {
  const w = watchSpeech();
  let now = 1000;
  const hear = (ms: number, db: number) => { for (let t = 0; t < ms; t += 16) { now += 16; w.hear(db, now); } };
  hear(500, -60); hear(800, -25);
  now += 3000; w.hear(-60, now); // frozen for 3 s, and the first frame after it is quiet
  assert.ok(!shouldStop('tap', w, now, 1000, 0));
  hear(800, -25);
  assert.ok(!shouldStop('tap', w, now, 1000, 0));
  hear(1500, -60);
  assert.ok(shouldStop('tap', w, now, 1000, 0));
});

test('a quiet laptop microphone is still speech', () => {
  between(stopsAt('tap', [[500, -80], [2000, -50], [5000, -80]]), 3800, 4100);
});
test('the browser hears first, then Gemini, then the device; Smart puts Gemini first', () => {
  const hears = (smart: boolean, browser: boolean, gemini: boolean) => whoHears({ smart, browser, gemini });
  assert.deepEqual([hears(false, true, true), hears(false, false, true), hears(false, false, false)], ['browser', 'gemini', 'device']);
  assert.deepEqual([hears(true, true, true), hears(true, true, false), hears(true, false, false)], ['gemini', 'browser', 'device']);
});
