// Chrome's REAL microphone code and the real Hindi model. Nothing in the page is replaced:
// Chrome itself plays a spoken sentence as its microphone. (voice.mjs replaces the
// microphone, and so it missed that the app's recording lost half of the sound.)
//   npm run build && npm run test:mic          (downloads 138 MB; RUNS=5, BASE_URL=https://…)
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

let server, url = process.env.BASE_URL;
if (!url) {
  server = spawn('node', ['server/server.mjs'], { env: { ...process.env, PORT: '3879', WISPR_API_KEY: '' } });
  await once(server.stdout, 'data');
  url = 'http://localhost:3879/';
}
const clip = fileURLToPath(new URL('./audio/mic-add.wav', import.meta.url));
const profile = mkdtempSync(`${process.env.TEST_DIR ?? tmpdir()}/zubaani-mic-`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const launch = async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', headless: true, userDataDir: profile,
    args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${clip}%noloop`] });
  const p = await b.newPage();
  await p.setViewport({ width: 1280, height: 950 }); // the whole demo phone, with its mic, is on the screen
  await p.goto(url, { waitUntil: 'load' }); await p.waitForSelector('[data-mic]'); await sleep(1200);
  return [b, p];
};
let pass = 0, fail = 0;
try {
  const [b, p] = await launch();
  await p.click('button[data-mic]');
  await p.waitForSelector('[data-testid=download-hi]', { timeout: 5000 });
  console.log('  ok    the first click on the mic offers the built-in voice'); pass++;
  await p.click('[data-testid=download-hi]');
  await p.waitForFunction(() => /Ready/.test(document.querySelector('[data-testid=voice-setup]')?.textContent), { timeout: 400000 });
  await b.close();
  {
    const [browser, page] = await launch();
    try {
      const x = await (await page.$('button[data-mic]')).boundingBox();
      await page.mouse.move(x.x + 20, x.y + 20); await page.mouse.down(); await sleep(18000); // far longer than the pause and the old 15 s limit
      const during = await page.$eval('[data-mic]', (e) => e.dataset.mic);
      if (during !== 'listening') throw new Error(`stopped while held: ${during}`);
      await page.mouse.move(5, 5); await page.mouse.up(); await sleep(700);
      const after = await page.$eval('[data-mic]', (e) => e.dataset.mic);
      if (after === 'listening') throw new Error('still listening after the release');
      await page.waitForFunction(() => /Ramesh Verma, 604 — ₹200 credit/.test(document.querySelector('[role=status][aria-live]')?.textContent), { timeout: 20000 });
      console.log('  ok    held for 18 s with a long pause, let go outside the button: everything was recorded'); pass++;
    } catch (e) { console.log(`  FAIL  long hold: ${String(e.message).slice(0, 200)}`); fail++; }
    await browser.close();
  }
  for (const how of ['tap', 'hold']) for (let k = 1; k <= Number(process.env.RUNS ?? 5); k++) {
    const [browser, page] = await launch();
    try {
      const t0 = Date.now();
      const stopped = how === 'tap' ? page.waitForFunction(() => document.querySelector('[data-mic]').dataset.mic === 'thinking', { timeout: 15000, polling: 50 }).then(() => Date.now() - t0, () => Infinity) : null;
      if (how === 'tap') await page.click('button[data-mic]');
      else { const x = await (await page.$('button[data-mic]')).boundingBox(); await page.mouse.move(x.x + 20, x.y + 20); await page.mouse.down(); await sleep(5200); await page.mouse.up(); }
      await page.waitForFunction(() => document.querySelector('[role=status][aria-live]')?.textContent, { timeout: 15000 });
      const card = await page.$eval('[role=status][aria-live]', (e) => e.textContent);
      const ms = Date.now() - t0;
      if (!/Ramesh Verma, 604 — ₹200 credit/.test(card)) throw new Error(card);
      // with nobody heard it would go on for 7 s after the microphone has opened
      if (stopped && (await stopped) > 7000) throw new Error(`the pause did not end it (${await stopped} ms)`);
      console.log(`  ok    ${how} ${k} (card ${ms} ms after the press; the sentence ends at about 4100 ms)`); pass++;
    } catch (e) { console.log(`  FAIL  ${how} ${k}: ${String(e.message).slice(0, 200)}`); fail++; }
    await browser.close();
  }
} catch (e) { console.log('  FAIL ', String(e.message).slice(0, 300)); fail++; }
rmSync(profile, { recursive: true, force: true });
server?.kill();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
