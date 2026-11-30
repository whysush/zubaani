// End-to-end test of the DEBUG Android app on an emulator. It sets a PIN, so never use a real phone.
//   ADB_SERIAL=emulator-5580 node tests/e2e/android.mjs
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import assert from 'node:assert/strict';
import WebSocket from 'ws';

const serial = process.env.ADB_SERIAL ?? '';
if (!serial.startsWith('emulator-')) { console.error('Set ADB_SERIAL to an emulator.'); process.exit(2); }
const P = 'io.github.whysush.zubaani', PIN = '1357';
const shots = process.env.SHOTS; if (shots) mkdirSync(shots, { recursive: true });
const adb = (...a) => execFileSync(`${process.env.ANDROID_HOME ?? homedir() + '/Android/Sdk'}/platform-tools/adb`, ['-s', serial, ...a], { encoding: 'utf8', maxBuffer: 1e8, timeout: 120000, stdio: ['ignore', 'pipe', 'pipe'] });
const sh = (c) => adb('shell', c).trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = (n) => shots && writeFileSync(`${shots}/${n}.png`, execFileSync(`${homedir()}/Android/Sdk/platform-tools/adb`, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1e8 }));
const until = async (f, what, ms = 15000) => { const end = Date.now() + ms; let v; while (Date.now() < end) { try { v = await f(); if (v) return v; } catch { /* retry */ } await sleep(400); } throw new Error(`timed out: ${what}`); };

/** Evaluate JavaScript in the visible web view. */
async function js(code) {
  const pid = sh(`pidof ${P}`);
  adb('forward', 'tcp:9334', `localabstract:webview_devtools_remote_${pid}`);
  const pages = await (await fetch('http://localhost:9334/json/list', { signal: AbortSignal.timeout(8000) })).json();
  const page = pages.find((p) => { try { return JSON.parse(p.description).visible; } catch { return false; } }) ?? pages[0];
  const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
  await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  const out = new Promise((r) => ws.on('message', (m) => { const d = JSON.parse(m); if (d.id === 1) r(d); }));
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true, userGesture: true } }));
  const d = await Promise.race([out, sleep(25000).then(() => null)]);
  ws.terminate();
  if (!d) throw new Error('the page did not answer');
  if (d.result?.exceptionDetails) throw new Error(JSON.stringify(d.result.exceptionDetails.exception?.description ?? d.result.exceptionDetails));
  return d.result?.result?.value;
}
const Z = 'const Z=Capacitor.Plugins.Zubaani;';
const say = async (t) => { await js(`const e=document.querySelector('textarea');e.focus();document.execCommand('insertText',false,${JSON.stringify(t)});await new Promise(r=>setTimeout(r,60));e.form.requestSubmit();await new Promise(r=>setTimeout(r,300));`); };
const tap = (t) => js(`const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes(${JSON.stringify(t)}));if(!b)throw new Error('no button '+${JSON.stringify(t)});b.click();await new Promise(r=>setTimeout(r,300));`);
const card = () => js(`return document.querySelector('[role=status][aria-live]')?.textContent??''`);
const owes = (id) => js(`return JSON.parse(localStorage.getItem('zubaani:v1')??'{"ledger":[]}').ledger.filter(e=>e.customerId==='${id}').reduce((s,e)=>s+e.delta,0)`);
const start = async () => { sh(`am start -W -n ${P}/.MainActivity`); await until(() => js(`return !!document.querySelector('textarea')`), 'app to load'); };
const top = () => sh(`dumpsys activity activities | grep -E 'topResumedActivity|ResumedActivity' | head -2`);
/** Centre of the on-screen element whose text or description matches. */
const find = (re) => {
  sh('uiautomator dump /sdcard/u.xml >/dev/null 2>&1');
  for (const n of sh('cat /sdcard/u.xml').match(/<node [^>]*>/g) ?? []) {
    if (!re.test((n.match(/ text="([^"]*)"/)?.[1] ?? '') + '|' + (n.match(/content-desc="([^"]*)"/)?.[1] ?? ''))) continue;
    const b = n.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/).slice(1).map(Number);
    return [(b[0] + b[2]) >> 1, (b[1] + b[3]) >> 1];
  }
  return null;
};
/** uiautomator cannot see floating windows, so ask the window manager where the bubble is. */
const bubbleAt = () => {
  const w = sh('dumpsys window windows').split(/\n(?=\s*Window #)/).find((x) => x.includes(`package=${P}`) && /ty=APPLICATION_OVERLAY/.test(x));
  const f = w?.match(/[ \n]frame=\[(\d+),(\d+)\]\[(\d+),(\d+)\]/)?.slice(1).map(Number);
  return f ? [(f[0] + f[2]) >> 1, (f[1] + f[3]) >> 1] : null;
};
const talkNotes = () => (sh('dumpsys notification --noredact').match(/^ +NotificationRecord\(.*pkg=io\.github\.whysush\.zubaani .*id=1 /gm) ?? []).length;
let pass = 0, fail = 0, base = 0;
async function check(name, fn, { open = true } = {}) {
  try { if (open) { await start(); base = await owes('c5'); } const note = await fn(); pass++; console.log('  ok   ', name, note ? `\n         ${note}` : ''); }
  catch (e) { fail++; console.log('  FAIL ', name, '\n        ', String(e.message).split('\n').slice(0, 5).join('\n         ')); shot('FAIL-' + name.replace(/\W+/g, '-').slice(0, 40)); }
}

try { sh(`locksettings clear --old ${PIN}`); } catch { /* no PIN yet */ }
sh('input keyevent KEYCODE_WAKEUP'); sh('wm dismiss-keyguard');
sh(`pm clear ${P}`); sh(`pm grant ${P} android.permission.RECORD_AUDIO`); sh(`pm grant ${P} android.permission.POST_NOTIFICATIONS`); sh(`appops set ${P} SYSTEM_ALERT_WINDOW allow`);
adb('logcat', '-c');

await check('starts, saves an entry, and keeps it after being killed', async () => {
  await start();
  assert.equal(await js(`${Z}return (await Z.surface()).surface`), 'app');
  await say('Pappu ke 50 likho'); assert.match(await card(), /₹50/); await tap('✓ Haan');
  assert.equal(await owes('c5'), base + 50);
  await sleep(6000); // Android's WebView writes storage to disk within a few seconds
  sh(`am force-stop ${P}`); await start();
  assert.equal(await owes('c5'), base + 50);
});
await check('an entry survives even if the app is killed straight after saving', async () => {
  await say('Pappu ke 7 likho'); await tap('✓ Haan');
  sh('input keyevent KEYCODE_HOME'); await sleep(1500);
  sh(`am force-stop ${P}`); await start();
  assert.equal(await owes('c5'), base + 7);
});
await check('each language: which have a voice on this phone', async () => {
  const r = await js(`${Z}const o={};for(const l of ['hi-IN','en-IN','bn-IN','mr-IN','te-IN','ta-IN','gu-IN','ur-IN','kn-IN','or-IN','ml-IN','pa-IN']){o[l]=(await Promise.race([Z.speak({text:'1',lang:l}),new Promise(r=>setTimeout(()=>r({spoken:'timeout'}),12000))])).spoken}return JSON.stringify(o)`);
  const o = JSON.parse(r);
  assert.ok(Object.values(o).every((v) => v !== 'timeout'), r); // always answers, voice or not
  return Object.entries(o).map(([k, v]) => `${k}:${v ? 'yes' : 'no voice'}`).join('  ');
});
await check('interrupting speech never leaves the app waiting', async () => {
  assert.equal(await js(`${Z}const a=Z.speak({text:'one two three four five six seven',lang:'en-IN'});const b=Z.speak({text:'two',lang:'en-IN'});await new Promise(r=>setTimeout(r,100));await Z.stopSpeaking();await Promise.race([Promise.all([a,b]),new Promise((_,j)=>setTimeout(()=>j(new Error('hung')),5000))]);return 1`), 1);
});
await check('speech recogniser starts, stops and always reports back', async () => {
  const r = await js(`${Z}const got=new Promise(r=>Z.addListener('result',r));const s=await Z.listen({lang:'hi-IN'});if(!s.started)return JSON.stringify(s);await new Promise(r=>setTimeout(r,1200));await Z.stopListening();return JSON.stringify(await Promise.race([got,new Promise(r=>setTimeout(()=>r('NO ANSWER'),9000))]))`);
  assert.ok(!r.includes('NO ANSWER'), r);
  return `silence gives ${r}`;
});
await check('the microphone stops when the app goes to the background', async () => {
  await js(`${Z}await Z.listen({lang:'hi-IN'});`); await sleep(600);
  sh('input keyevent KEYCODE_HOME'); await sleep(2500);
  const ops = sh(`dumpsys audio | grep -A30 'RecordActivityMonitor' | grep -iE 'active|session' | head -5`);
  assert.ok(!/pack:io\.github\.whysush/.test(ops), ops);
  await start();
});
await check('pressing the mic button quickly 15 times does not crash or get stuck', async () => {
  await js(`const b=document.querySelector('button[style*="touch-action"]');for(let i=0;i<15;i++){b.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:1}));await new Promise(r=>setTimeout(r,i*15));b.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:1}));await new Promise(r=>setTimeout(r,30));}`).catch((e) => { if (!/NotFoundError/.test(e.message)) throw e; });
  await sleep(6000);
  assert.ok(!(await js(`return !!document.querySelector('.animate-ping')`)), 'still listening');
});
await check('a reminder rings with the app closed', async () => {
  await js(`${Z}await Z.syncReminders({items:[{id:'r1',at:Date.now()+9000,title:'Zubaani',text:'Call the supplier'}]})`);
  sh('input keyevent KEYCODE_HOME'); sh(`am kill ${P}`);
  await until(() => sh('dumpsys notification --noredact').includes('Call the supplier'), 'the reminder', 90000);
});
await check('a spoken reminder is scheduled with Android', async () => {
  await start();
  await say('Kal subah supplier ko call karna yaad dilana'); await tap('✓ Haan');
  await until(() => sh(`dumpsys alarm | grep -c ${P}`) !== '0', 'the alarm');
});
await check('bubble: appears over other apps, opens the assistant, saves, and the main app sees it', async () => {
  assert.equal(await js(`${Z}return (await Z.setBubble({on:true})).on`), true);
  sh('input keyevent KEYCODE_HOME'); await sleep(2000);
  const at = await until(bubbleAt, 'the bubble on the home screen');
  shot('bubble');
  sh(`input swipe ${at[0]} ${at[1]} ${at[0] - 300} ${at[1] + 300} 600`); await sleep(800);
  const moved = bubbleAt();
  assert.ok(Math.abs(moved[0] - at[0] + 300) < 60 && Math.abs(moved[1] - at[1] - 300) < 60, `dragging: ${at} to ${moved}`);
  assert.ok(!/BubbleActivity/.test(top()), 'dragging opened it');
  [at[0], at[1]] = moved;
  sh(`input tap ${at[0]} ${at[1]}`);
  await until(() => /BubbleActivity/.test(top()), 'the assistant');
  await until(async () => (await js(`${Z}return (await Z.surface()).surface+!!document.querySelector('textarea')`)) === 'bubbletrue', 'the assistant page');
  assert.ok(!(await js('return document.body.innerText')).includes('1,250'));
  await say('Pappu ke 3 likho'); await tap('✓ Haan'); shot('bubble-open');
  assert.equal(await owes('c5'), base + 3);
  await start();
  assert.match(await js(`return document.querySelector('main').innerText`), new RegExp(`Pappu\\s+₹${base + 3}`));
  await say('Pappu ke 1 likho'); await tap('✓ Haan');
  assert.equal(await owes('c5'), base + 4, 'the main app overwrote the bubble\'s entry');
  // bubble on, lock-screen mic off: a locked phone must not offer the mic
  assert.match(sh('dumpsys notification --noredact'), /vis=SECRET/);
  await js(`${Z}await Z.setLockMic({on:true})`); await sleep(500);
  assert.equal(talkNotes(), 1, 'there should be one mic notification, not two');
  await js(`${Z}await Z.setBubble({on:false})`); await sleep(1500);
  assert.equal(bubbleAt(), null); assert.equal(talkNotes(), 1, 'the lock-screen mic must stay');
  await js(`${Z}await Z.setLockMic({on:false})`); await sleep(800);
  assert.equal(talkNotes(), 0);
});
await check('lock screen (with a PIN): the mic opens without unlocking, shows no accounts, and only adds', async () => {
  assert.equal(await js(`${Z}return (await Z.setLockMic({on:true})).on`), true);
  await say('Anil Mehta ka kitna baaki hai'); // leave a balance on the app's screen
  sh(`locksettings set-pin ${PIN}`);
  sh('input keyevent KEYCODE_SLEEP'); await sleep(2500); sh('input keyevent KEYCODE_WAKEUP'); await sleep(2500);
  const locked = () => /mDreamingLockscreen=true|isKeyguardShowing=true|mShowingLockscreen=true|keyguardShowing=true/i.test(sh('dumpsys window | grep -iE "lockscreen|keyguardshowing"; dumpsys activity activities | grep -i keyguardShowing'));
  assert.ok(locked(), 'the phone is not locked');
  const at = await until(() => find(/Tap to speak/), 'the notification on the lock screen');
  shot('lock-notification');
  sh(`input tap ${at[0]} ${at[1]}`); await sleep(700);
  if (!/LockActivity/.test(top())) sh(`input tap ${at[0]} ${at[1]}`);
  await until(() => /LockActivity/.test(top()), 'the lock-screen assistant');
  await until(async () => (await js(`${Z}return (await Z.surface()).surface+!!document.querySelector('textarea')`)) === 'locktrue', 'the assistant page');
  assert.ok(locked(), 'opening it unlocked the phone');
  shot('lock-open');
  const text = await js('return document.body.innerText');
  assert.ok(!/1,250|2,270|Anil|Mehta/.test(text), `accounts visible: ${text}`);
  await say('Anil Mehta ka kitna baaki hai'); assert.match(await card(), /unlock/);
  await say('Ramesh Yadav ka khata clear kar do'); assert.match(await card(), /unlock/);
  await say('Pappu ke 9 likho'); await tap('✓ Haan');
  assert.equal(await owes('c5'), base + 9);
  shot('lock-saved');
  // closing it must lead back to the lock screen, not into the app
  await js(`${Z}Z.closeSurface()`).catch(() => {}); await sleep(1500);
  assert.ok(locked(), 'closing it unlocked the phone');
  shot('lock-closed');
});
await check('the main app cannot be brought up over the lock screen', async () => {
  sh(`am start -n ${P}/.MainActivity`); await sleep(2000);
  shot('lock-main-app');
  assert.ok(!/Anil|Sunita/.test((sh('uiautomator dump /sdcard/u.xml >/dev/null 2>&1; cat /sdcard/u.xml'))));
}, { open: false });
await check('after unlocking, the entry is in the book and waiting in Review', async () => {
  sh('input keyevent KEYCODE_WAKEUP'); sh('wm dismiss-keyguard'); await sleep(1500);
  sh(`input text ${PIN}`); sh('input keyevent KEYCODE_ENTER'); await sleep(2500);
  sh(`locksettings clear --old ${PIN}`);
  await start();
  assert.equal(await owes('c5'), base + 9);
  await js(`document.querySelector('[data-tab=review]').click();await new Promise(r=>setTimeout(r,300))`);
  assert.match(await js(`return document.querySelector('main').innerText`), /Pappu/);
}, { open: false });
await check('rotation and Android killing the screen lose nothing', async () => {
  sh('settings put system accelerometer_rotation 0; settings put system user_rotation 1'); await sleep(2000); shot('landscape');
  assert.equal(await owes('c5'), base);
  sh('settings put system user_rotation 0');
  sh('settings put global always_finish_activities 1'); sh('input keyevent KEYCODE_HOME'); await sleep(1200); await start();
  assert.equal(await owes('c5'), base);
  sh('settings put global always_finish_activities 0');
});
await check('not tied to Google Play services (its updates would close the app)', async () => {
  assert.ok(!/fonts\.provider\.FontsProvider/.test(sh(`dumpsys activity processes ${P}`)));
});
await check('1,000 random taps and gestures without a crash', async () => {
  const out = sh(`monkey -p ${P} -s 7 --throttle 15 --pct-syskeys 0 --pct-appswitch 0 --ignore-security-exceptions 1000 2>&1 | tail -4`);
  assert.ok(!/CRASH|aborted/i.test(out), out);
});
await check('no crashes or page errors in the system log', async () => {
  const log = adb('logcat', '-d');
  const bad = log.split('\n').filter((l) => (/FATAL EXCEPTION|ANR in/.test(l)) || /Capacitor\/Console.*E |Uncaught \w*Error/.test(l));
  const mine = bad.filter((l, i) => /Uncaught|Capacitor/.test(l) || log.includes(`Process: ${P}`) || l.includes(P));
  assert.deepEqual(mine, []);
});
try { sh(`locksettings clear --old ${PIN}`); } catch { /* already removed */ }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
