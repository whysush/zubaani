// The Zubaani Android app (debug build) on an emulator: the speech models inside the app get
// ready with no internet, and a spoken sentence (a recorded clip as the microphone) becomes the card.
//   ADB_SERIAL=emulator-5580 node saathi/tests/e2e/android-voice.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import WebSocket from 'ws';

const serial = process.env.ADB_SERIAL ?? '';
if (!serial.startsWith('emulator-')) { console.error('Set ADB_SERIAL to an emulator.'); process.exit(2); }
const P = 'io.github.whysush.zubaani';
const adb = (...a) => execFileSync(`${homedir()}/Android/Sdk/platform-tools/adb`, ['-s', serial, ...a], { encoding: 'utf8', maxBuffer: 1e8, timeout: 120000 });
const sh = (c) => adb('shell', c).trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, what, ms = 30000) => { const end = Date.now() + ms; while (Date.now() < end) { try { const v = await f(); if (v) return v; } catch { /* retry */ } await sleep(500); } throw new Error(`timed out: ${what}`); };
async function js(code) {
  const pid = sh(`pidof ${P}`);
  adb('forward', 'tcp:9335', `localabstract:webview_devtools_remote_${pid}`);
  const pages = await (await fetch('http://localhost:9335/json/list', { signal: AbortSignal.timeout(8000) })).json();
  const ws = new WebSocket(pages[0].webSocketDebuggerUrl, { perMessageDeflate: false });
  await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  const out = new Promise((r) => ws.on('message', (m) => { const d = JSON.parse(m); if (d.id === 1) r(d); }));
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true, userGesture: true } }));
  const d = await Promise.race([out, sleep(60000).then(() => null)]);
  ws.terminate();
  if (!d) throw new Error('the page did not answer');
  if (d.result?.exceptionDetails) throw new Error(JSON.stringify(d.result.exceptionDetails.exception?.description ?? d.result.exceptionDetails));
  return d.result?.result?.value;
}
const clip = (n) => readFileSync(new URL(`../../../tests/e2e/audio/${n}.wav`, import.meta.url)).toString('base64');
const btn = (re) => js(`const r=new RegExp(${JSON.stringify(re)},'i');const b=[...document.querySelectorAll('button')].find(x=>r.test(x.textContent)&&x.offsetParent);if(!b)return false;b.click();await new Promise(r=>setTimeout(r,500));return true;`);

sh('svc wifi disable'); sh('svc data disable'); // no internet from here on
sh(`pm clear ${P}`);
sh(`am start -W -n ${P}/io.github.whysush.zubaani.MainActivity`);
await until(() => js('return !!document.querySelector("button")'), 'app to load');
// the delivered app has no sample business: only "Set up my business"
await until(() => js(`return [...document.querySelectorAll('button')].some((b)=>/Set up my business/.test(b.textContent))`), 'setup screen');
const exampleShown = await js(`return [...document.querySelectorAll('button')].some((b)=>/See an example/i.test(b.textContent))`);
// a set-up kirana shop as the owner's own book (the same people as the web sample)
const shop = execFileSync('npx', ['tsx', '-e', "import {sample} from './saathi/scripts/probe.ts'; process.stdout.write(JSON.stringify(sample('kirana')))"], { cwd: new URL('../../../', import.meta.url), encoding: 'utf8', maxBuffer: 1e8 });
await js(`localStorage.setItem('saathi:v1', ${JSON.stringify(shop)}); localStorage.setItem('saathi:mode','own'); location.reload(); return true;`).catch(() => true);
await sleep(2000);
await until(() => js('return !!document.querySelector("[data-mic]")'), 'mic button');
const toggle = await js('return !!document.querySelector("[data-testid=mode-toggle]")');
console.log(`${exampleShown || toggle ? 'FAIL' : 'ok  '} no sample business and no Sample switch in the app`);
const t0 = Date.now();
const copies = await js(`const c=await caches.open('zb-voice-models-1');return (await c.keys()).length`);
console.log(`${copies === 0 ? 'ok  ' : 'FAIL'} the models are used from inside the app, not copied (${copies} cached pieces)`);

for (const [name, want] of [['hi-add', /Ramesh Verma/], ['hi-back', /Ramesh Verma/]]) {
  await js(`
    const bytes=Uint8Array.from(atob(${JSON.stringify(clip(name))}),c=>c.charCodeAt(0));
    navigator.mediaDevices.getUserMedia=async()=>{const ctx=new AudioContext();await ctx.resume();const dest=ctx.createMediaStreamDestination();
      const q=ctx.createConstantSource();q.offset.value=0;q.connect(dest);q.start();
      const src=ctx.createBufferSource();src.buffer=await ctx.decodeAudioData(bytes.buffer.slice(0));src.connect(dest);
      const w=setInterval(()=>{if(document.querySelector('button[data-mic=listening]')){clearInterval(w);src.start(ctx.currentTime+0.1);src.onended=()=>{window.__spokenAt=performance.now();};}},20);
      return dest.stream;};
    window.__spokenAt=0;`);
  { const r = await js(`const b=document.querySelector('button[data-mic]').getBoundingClientRect();return [ (b.left+b.width/2)*devicePixelRatio, (b.top+b.height/2)*devicePixelRatio+128 ]`); sh(`input tap ${Math.round(r[0])} ${Math.round(r[1])}`); }
  const heard = await until(() => js(`const h=document.querySelector('[data-testid=heard]');return h&&window.__spokenAt?{h:h.textContent,ms:Math.round(performance.now()-window.__spokenAt),card:document.querySelector('h2,h3')?.textContent??''}:null`), `card for ${name}`, 90000);
  const card = await until(() => js(`return [...document.querySelectorAll('[role=status]')].map(d=>d.textContent).find(t=>/Correct\\?/.test(t))?.split('Correct?')[0]??''`), 'card', 10000);
  console.log(`${want.test(card) ? 'ok  ' : 'FAIL'} ${name}: heard “${heard.h}” → ${card}Correct? (${heard.ms} ms after speaking)`);
  await btn('No \\(Nahi\\)'); await btn('Cancel|Chhodo'); await sleep(800);
}
sh('svc wifi enable'); sh('svc data enable');
