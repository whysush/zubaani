// The built-in voice, for real: a click on the mic, the real model download, spoken
// sentences through a stand-in microphone, and the entry that comes out.
//   npm run build && npm run test:voice      (downloads about 140 MB per browser)
// Options: BROWSER=chrome|firefox|both, FIREFOX=/path/to/firefox, BASE_URL=https://…
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const PORT = 3878;
let server, url = process.env.BASE_URL;
if (!url) {
  server = spawn('node', ['server/server.mjs'], { env: { ...process.env, PORT: String(PORT), WISPR_API_KEY: '' } });
  await once(server.stdout, 'data');
  url = `http://localhost:${PORT}/`;
}
const wav = (n) => readFileSync(new URL(`./audio/${n}.wav`, import.meta.url)).toString('base64');
const CLIPS = Object.fromEntries(['hi-add', 'hi-yes', 'hi-back', 'en-add'].map((n) => [n, wav(n)]));
const HINDI = 'c2044177b6d44494fe40be755466845a4c7bd1b5a5d1f6a15b33b2b4ba6011cd'; // the Hindi model's checksum, part of its names in the cache
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;

// Replaces the microphone with clips (window.__clips), and browser speech with nothing.
const fakeMic = (clips) => {
  if (!navigator.mediaDevices) return; // a blank page
  delete window.SpeechRecognition; delete window.webkitSpeechRecognition;
  Object.defineProperty(window, 'webkitSpeechRecognition', { value: undefined });
  window.__tracks = []; window.__clips = []; window.__deny = null;
  navigator.mediaDevices.getUserMedia = async () => {
    if (window.__deny) throw new DOMException('test', window.__deny);
    const ctx = new AudioContext();
    await ctx.resume();
    const dest = ctx.createMediaStreamDestination();
    // silence that keeps flowing, as from a microphone in a quiet room (Firefox then hands over no pieces)
    const quiet = ctx.createConstantSource(); quiet.offset.value = 0; quiet.connect(dest); quiet.start();
    const name = window.__clips.shift(); // one clip each time the microphone opens
    if (name) {
      const bytes = Uint8Array.from(atob(clips[name]), (c) => c.charCodeAt(0));
      const src = ctx.createBufferSource();
      src.buffer = await ctx.decodeAudioData(bytes.buffer);
      src.connect(dest);
      // people speak once the app says it is listening
      const wait = setInterval(() => { if (document.querySelector('button[data-mic=listening]')) { clearInterval(wait); src.start(ctx.currentTime + 0.1); } }, 20);
      src.onended = () => { window.__spokenAt = performance.now(); };
    }
    window.__tracks.push(...dest.stream.getTracks());
    return dest.stream;
  };
};

async function run(name) {
  console.log(name);
  const browser = await puppeteer.launch({
    browser: name, headless: true, protocolTimeout: 600000,
    executablePath: name === 'chrome' ? process.env.CHROME ?? '/usr/bin/google-chrome' : process.env.FIREFOX ?? '/usr/bin/firefox',
    args: name === 'chrome' ? ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] : [],
    extraPrefsFirefox: { 'media.autoplay.default': 0 },
  });
  const p = await browser.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.evaluateOnNewDocument(fakeMic, CLIPS);
  await p.setViewport({ width: 1280, height: 950 });
  const load = () => p.goto(url, { waitUntil: 'load' }).then(() => p.waitForSelector('[data-mic]')).then(() => sleep(1200));
  const check = async (what, fn) => {
    try { const note = await fn(); pass++; console.log('  ok   ', what, note ?? ''); }
    catch (e) { fail++; console.log('  FAIL ', what, '\n       ', String(e.message).split('\n').slice(0, 5).join('\n        ')); }
  };
  const until = (f, arg, timeout = 30000) => p.waitForFunction(f, { timeout, polling: 100 }, arg);
  const tap = async () => { const b = await p.$('button[data-mic]'); await b.click(); };
  const speakIn = (...clips) => p.evaluate((c) => { window.__clips = c; window.__spokenAt = 0; }, clips);
  const cardHas = (text) => until((t) => [...document.querySelectorAll('[role=status][aria-live]')].some((e) => e.textContent.includes(t)), text);
  const owes = (id) => p.evaluate((c) => JSON.parse(localStorage.getItem('zubaani:v1') ?? '{"ledger":[]}').ledger.filter((e) => e.customerId === c).reduce((s, e) => s + e.delta, 0), id);
  const click = (text) => p.evaluate((t) => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.includes(t)); if (!b) throw new Error(`no button: ${t}`); b.click(); }, text);
  const settings = (s) => p.evaluate((x) => { const d = JSON.parse(localStorage.getItem('zubaani:v1')); Object.assign(d.settings, x); localStorage.setItem('zubaani:v1', JSON.stringify(d)); }, s);
  const released = () => p.evaluate(() => window.__tracks.length > 0 && window.__tracks.every((t) => t.readyState === 'ended'));
  const percent = () => p.$eval('[data-testid=percent-hi]', (e) => Number(/(\d+)%/.exec(e.textContent)[1])).catch(() => -1);

  await load();
  // make sure something is saved, and that read-backs do not keep the test waiting
  await p.type('textarea', 'Pappu ke 10 likho'); await p.keyboard.press('Enter'); await cardHas('Pappu'); await click('✓ Yes'); await sleep(300);
  await settings({ speak: false, lang: 'hi' });
  await load();

  await check('one click on the mic offers the download', async () => {
    await tap();
    await p.waitForSelector('[data-testid=voice-setup]', { timeout: 5000 });
  });
  await check('a stopped download carries on from where it was', async () => {
    await p.click('[data-testid=download-hi]');
    await until(() => Number(/(\d+)%/.exec(document.querySelector('[data-testid=percent-hi]')?.textContent ?? '')?.[1] ?? 0) >= 15, null, 300000);
    await click('Stop'); await sleep(500);
    await load(); await tap();
    await p.waitForSelector('[data-testid=download-hi]');
    await p.click('[data-testid=download-hi]');
    await until(() => document.querySelector('[data-testid=percent-hi]'), null, 5000);
    await sleep(600);
    const at = await percent();
    assert.ok(at >= 6 || at === -1, `started again at ${at}%`);
    return `(carried on at ${at}%)`;
  });
  await check('the download finishes and is checked', async () => {
    const t = Date.now();
    await until(() => document.querySelector('[data-testid=voice-setup]')?.textContent.includes('Ready'), null, 590000);
    return `(${Math.round((Date.now() - t) / 1000)} s)`;
  });

  let balance = await owes('c2');
  const before = balance;
  await check('click, speak, and it stops by itself: the right person, amount and direction', async () => {
    await speakIn('hi-add'); await tap();
    await cardHas('₹200');
    const ms = await p.evaluate(() => Math.round(performance.now() - window.__spokenAt));
    assert.equal(await owes('c2'), before, 'saved before the yes');
    // (the "yes or no?" window may already have opened a new one)
    assert.equal(await p.evaluate(() => window.__tracks[0].readyState), 'ended', 'the microphone is still on');
    await click('✓ Yes'); await sleep(300);
    balance = await owes('c2');
    assert.equal(balance, before + 200);
    return `(card ${ms} ms after the last word, first use; ${await p.evaluate(() => (crossOriginIsolated ? 'several threads' : 'one thread'))})`;
  });
  await check('a repayment is taken off, and a spoken "haan" confirms it', async () => {
    await speakIn('hi-back', 'hi-yes'); // the second one is for the "yes or no?" window that opens by itself
    await tap();
    await cardHas('₹50');
    await until(([id, want]) => JSON.parse(localStorage.getItem('zubaani:v1')).ledger.filter((e) => e.customerId === id).reduce((s, e) => s + e.delta, 0) === want, ['c2', balance - 50], 20000);
    balance = await owes('c2');
  });
  for (let i = 1; i < Number(process.env.REPEAT ?? 1); i++) {
    await check(`spoken "haan", again (${i + 1})`, async () => {
      await sleep(1500);
      await speakIn('hi-back', 'hi-yes'); await tap();
      await cardHas('₹50').catch(() => { throw new Error('no read-back'); });
      await until(([id, want]) => JSON.parse(localStorage.getItem('zubaani:v1')).ledger.filter((e) => e.customerId === id).reduce((s, e) => s + e.delta, 0) === want, ['c2', balance - 50], 20000)
        .catch(async () => { throw new Error(`not saved; the page says: ${await p.evaluate(() => [...document.querySelectorAll('[role=status]')].map((e) => e.textContent).join(' / '))}; clips left: ${await p.evaluate(() => window.__clips.length)}`); });
      balance = await owes('c2');
    });
  }
  await sleep(800);
  await check('English spoken while Hindi is chosen is understood', async () => {
    await load();
    await speakIn('en-add'); await tap();
    await cardHas('₹50');
    return `(${await p.$eval('[role=status][aria-live]', (e) => e.textContent)})`;
  });
  await load();
  await check('holding the button works too', async () => {
    await speakIn('hi-add');
    await p.$eval('button[data-mic]', (e) => e.scrollIntoView({ block: 'center' })); await sleep(200);
    const b = await (await p.$('button[data-mic]')).boundingBox();
    await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await p.mouse.down();
    await until(() => window.__spokenAt > 0);
    await sleep(200);
    await p.mouse.up();
    await cardHas('₹200');
    await p.type('textarea', 'nahi'); await p.keyboard.press('Enter'); await sleep(300);
    assert.equal(await owes('c2'), balance);
  });
  await check('typing while it is still working out the words drops them', async () => {
    await load();
    await speakIn('hi-add'); await tap();
    await until(() => document.querySelector('button[data-mic=thinking]'));
    await p.type('textarea', 'Pappu ka kitna baaki hai'); await p.keyboard.press('Enter');
    await cardHas('Pappu');
    await sleep(4000);
    await cardHas('Pappu');
  });
  await check('silence ends by itself and releases the microphone', async () => {
    await load(); await tap();
    await until(() => document.querySelector('button[data-mic=listening]'));
    await until(() => document.querySelector('button[data-mic=idle]'), null, 15000);
    assert.ok(await released());
  });
  await check('stopping it while the microphone is still opening releases it', async () => {
    await load();
    await p.evaluate(() => { const g = navigator.mediaDevices.getUserMedia; navigator.mediaDevices.getUserMedia = async (c) => { await new Promise((r) => setTimeout(r, 900)); return g(c); }; });
    await tap(); await sleep(150);
    await p.type('textarea', 'Pappu ka kitna baaki hai'); await p.keyboard.press('Enter');
    await until(() => window.__tracks.length > 0); await sleep(500);
    assert.ok(await released());
    assert.equal(await p.$eval('button[data-mic]', (e) => e.dataset.mic), 'idle');
  });
  await check('no sound from the microphone is explained, and it never says "listening"', async () => {
    await load();
    await p.evaluate(() => {
      window.__said = []; window.__start = MediaRecorder.prototype.start; MediaRecorder.prototype.start = function () { /* never delivers anything */ };
      new MutationObserver(() => window.__said.push(document.querySelector('[data-mic]').dataset.mic)).observe(document.querySelector('[data-mic]'), { attributes: true });
    });
    await tap(); await cardHas('No mic found');
    assert.ok(!(await p.evaluate(() => window.__said)).includes('listening'));
    assert.ok(await released());
    await p.evaluate(() => { MediaRecorder.prototype.start = window.__start; });
  });
  await check('a blocked microphone and a missing one are explained', async () => {
    await p.evaluate(() => { window.__deny = 'NotAllowedError'; }); await tap(); await cardHas('mic is blocked');
    await p.evaluate(() => { window.__deny = 'NotFoundError'; }); await tap(); await cardHas('No mic found');
    await p.evaluate(() => { window.__deny = null; });
  });
  if (name === 'chrome') {
    await check('works with no internet', async () => {
      await p.setOfflineMode(true);
      await p.reload({ waitUntil: 'load' }); await p.waitForSelector('[data-mic]'); await sleep(1000);
      await speakIn('hi-add'); await tap();
      await cardHas('₹200');
      const ms = await p.evaluate(() => Math.round(performance.now() - window.__spokenAt));
      await p.setOfflineMode(false);
      return `(card ${ms} ms after the last word)`;
    });
  }
  await check('if part of the other language is deleted, this one still works', async () => {
    await p.evaluate(async (hi) => {
      const c = await caches.open('zb-voice-models-1');
      await c.delete((await c.keys()).find((k) => !k.url.includes(hi) && k.url.endsWith('/3')));
    }, HINDI);
    await load();
    await speakIn('hi-add'); await tap();
    await cardHas('₹200');
  });
  await check('if the browser deletes part of the model, the download is offered again', async () => {
    await p.evaluate(async (hi) => {
      const c = await caches.open('zb-voice-models-1');
      const part = (await c.keys()).find((k) => k.url.includes(hi) && k.url.endsWith('/3'));
      await c.delete(part);
    }, HINDI);
    await load();
    await speakIn('hi-add'); await tap();
    await p.waitForSelector('[data-testid=voice-setup] [data-testid=download-hi]', { timeout: 20000 });
  });
  await check('a damaged download is thrown away, not used', async () => {
    await p.evaluate(async (hi) => {
      const c = await caches.open('zb-voice-models-1');
      const part = (await c.keys()).find((k) => k.url.includes(hi) && k.url.endsWith('/5'));
      const size = (await (await c.match(part)).blob()).size;
      await c.put(part, new Response(new Uint8Array(size)));
    }, HINDI);
    await p.click('[data-testid=download-hi]');
    await p.waitForSelector('[data-testid=voice-setup] [role=alert]', { timeout: 120000 });
    const left = await p.evaluate(async (hi) => (await (await caches.open('zb-voice-models-1')).keys()).filter((k) => k.url.includes(hi)).length, HINDI);
    assert.equal(left, 0);
  });
  await check('no page errors', async () => assert.deepEqual(errors, []));
  await browser.close();
}

const which = process.env.BROWSER ?? 'both';
for (const b of which === 'both' ? ['chrome', 'firefox'] : [which]) await run(b).catch((e) => { fail++; console.log('  FAIL ', b, String(e).slice(0, 400)); });
server?.kill();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
