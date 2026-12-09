// End-to-end test of the production build in real Chrome.
//   npm run build && npm run test:e2e            (or BASE_URL=https://… npm run test:e2e)
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const PORT = 3877;
const shots = process.env.SHOTS;
if (shots) mkdirSync(shots, { recursive: true });
let server;
let URL_ = process.env.BASE_URL;
if (!URL_) {
  server = spawn('node', ['server/server.mjs'], { env: { ...process.env, PORT: String(PORT), WISPR_API_KEY: '' } });
  await once(server.stdout, 'data');
  URL_ = `http://localhost:${PORT}/`;
}
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
});
const problems = [];
let pass = 0, fail = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function open({ mobile = false, data, before } = {}) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport(mobile ? { width: 390, height: 844, isMobile: true, hasTouch: true } : { width: 1280, height: 950 });
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|ERR_INTERNET_DISCONNECTED|Failed to fetch/.test(m.text())) problems.push(`${m.text()} ${m.location()?.url ?? ''}`); });
  page.on('pageerror', (e) => problems.push(e.message));
  if (before) await page.evaluateOnNewDocument(before);
  await page.goto(URL_, { waitUntil: 'networkidle0' });
  if (data) { await page.evaluate((d) => localStorage.setItem('zubaani:v1', d), JSON.stringify(data)); await page.reload({ waitUntil: 'networkidle0' }); }
  page.done = () => ctx.close();
  return page;
}
const card = (p) => p.$eval('[role=status][aria-live]', (e) => e.textContent).catch(() => '');
const say = async (p, text) => {
  await p.focus('textarea');
  await p.keyboard.type(text);
  await p.keyboard.press('Enter');
  await sleep(120);
};
const clickText = (p, text) => p.evaluate((t) => {
  const b = [...document.querySelectorAll('button')].find((x) => x.textContent.includes(t));
  if (!b) throw new Error('no button: ' + t);
  b.click();
}, text).then(() => sleep(150));
const shop = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('zubaani:v1') ?? 'null'));
const owes = async (p, id) => (await shop(p))?.ledger.filter((e) => e.customerId === id).reduce((s, e) => s + e.delta, 0);
async function check(name, opts, fn) {
  const p = await open(opts);
  try { await fn(p); pass++; console.log('  ok   ', name); }
  catch (e) { fail++; console.log('  FAIL ', name, '\n       ', String(e.message).split('\n').slice(0, 6).join('\n        ')); if (shots) await p.screenshot({ path: `${shots}/FAIL-${name.replace(/\W+/g, '-')}.png` }).catch(() => {}); }
  await p.done();
}

await check('credit: say, confirm, saved, survives a reload', {}, async (p) => {
  await say(p, 'Pappu ke 50 likho');
  assert.match(await card(p), /Pappu — ₹50 udhaar/);
  await clickText(p, '✓ Yes');
  assert.equal(await owes(p, 'c5'), 50);
  await p.reload({ waitUntil: 'networkidle0' });
  assert.equal(await owes(p, 'c5'), 50);
});
await check('undo button adds a reversal', {}, async (p) => {
  await say(p, 'Pappu ke 50 likho'); await clickText(p, '✓ Yes'); await clickText(p, 'Undo (');
  assert.equal(await owes(p, 'c5'), 0);
  assert.equal((await shop(p)).ledger.filter((e) => e.kind === 'reversal').length, 1);
});
await check('"theek nahi hai" saves nothing', {}, async (p) => {
  await say(p, 'Pappu ke 50 likho'); await say(p, 'theek nahi hai');
  assert.ok(!(await shop(p))?.ledger.some((e) => e.customerId === 'c5'));
});
const paste = (p, text) => p.evaluate((t) => { document.querySelector('textarea').focus(); document.execCommand('insertText', false, t); }, text);
await check('dictated text is sent by itself, once', {}, async (p) => {
  await paste(p, 'Pappu ke khaate mein 50 likho'); await sleep(1300);
  assert.match(await card(p), /₹50 udhaar/);
  assert.equal(await p.$eval('textarea', (e) => e.value), '');
});
await check('dictated text + Enter is sent only once (a large amount still needs two yeses)', {}, async (p) => {
  await say(p, 'Pappu ke 2500 likho');
  await paste(p, 'haan bilkul sahi hai'); await p.keyboard.press('Enter'); await sleep(1400);
  assert.match(await card(p), /pakka\?/);
  assert.ok(!(await shop(p))?.ledger.some((e) => e.customerId === 'c5'));
});
await check('editing dictated text by hand stops the automatic send', {}, async (p) => {
  await paste(p, 'Pappu ke khaate mein 50'); await p.keyboard.type('0 li'); await sleep(1300);
  assert.equal(await card(p), '');
});
await check('lock screen: earlier balance disappears, settle is blocked, entry goes to Review', {}, async (p) => {
  await say(p, 'Anil Mehta ka kitna baaki hai');
  assert.match(await card(p), /1,250/);
  await clickText(p, 'Lock screen');
  assert.ok(!(await p.evaluate(() => document.body.innerText)).includes('1,250'), 'balance visible on the lock screen');
  await p.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Tap to speak')).click()); await sleep(100);
  await say(p, 'Ramesh Yadav ka khata clear kar do');
  assert.match(await card(p), /unlock/);
  await say(p, 'Pappu ke 30 likho'); await clickText(p, '✓ Yes');
  await clickText(p, 'Zubaani app');
  await p.click('[data-tab=review]'); await sleep(100);
  assert.match(await p.$eval('main', (e) => e.innerText), /Pappu/);
});
await check('a pending settlement cannot be confirmed after locking', {}, async (p) => {
  await say(p, 'Ramesh Yadav ka khata clear kar do');
  await clickText(p, 'Lock screen');
  await p.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Tap to speak')).click()); await sleep(100);
  await say(p, 'haan');
  assert.ok(!(await shop(p))?.ledger.some((e) => e.kind === 'settlement'));
});

const LANGS = {
  bn: ['শর্মার খাতায় ৫০ টাকা লেখো', 'হ্যাঁ'], mr: ['शर्माच्या खात्यात ५० रुपये लिहा', 'हो'], te: ['శర్మ ఖాతాలో 50 రూపాయలు రాయి', 'అవును'],
  ta: ['ஷர்மா கணக்கில் 50 ரூபாய் எழுது', 'ஆம்'], gu: ['શર્માના ખાતામાં ૫૦ રૂપિયા લખો', 'હા'], ur: ['شرما کے کھاتے میں ۵۰ روپے لکھو', 'ہاں'],
  kn: ['ಶರ್ಮಾ ಖಾತೆಗೆ 50 ರೂಪಾಯಿ ಬರೆಯಿರಿ', 'ಹೌದು'], or: ['ଶର୍ମାଙ୍କ ଖାତାରେ ୫୦ ଟଙ୍କା ଲେଖ', 'ହଁ'], ml: ['ശർമ്മയുടെ കണക്കിൽ 50 രൂപ എഴുതൂ', 'അതെ'],
  pa: ['ਸ਼ਰਮਾ ਦੇ ਖਾਤੇ ਵਿੱਚ ੫੦ ਰੁਪਏ ਲਿਖੋ', 'ਹਾਂ'], hi: ['Sharma ji ke 50 likho', 'Haan'], en: ['Add 50 for Sharma', 'Yes'],
};
for (const [l, [text, yes]] of Object.entries(LANGS)) {
  await check(`phone, ${l}: choose the language, speak, tap yes, ₹50 saved, nothing cut off`, { mobile: true }, async (p) => {
    await p.click('[data-tab=settings]');
    await p.select('[data-testid=language]', l); await sleep(100);
    for (const tab of ['settings', 'kaam', 'review', 'khata']) {
      await p.click(`[data-tab=${tab}]`); await sleep(60);
      const wide = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(wide <= 0, `${tab} is ${wide}px too wide`);
    }
    // English first, then this language in brackets; Urdu keeps its direction inside the brackets
    const nav = await p.$eval('[data-tab=khata]', (e) => e.innerText.replace(/\s+/g, ' ').trim());
    assert.match(nav, l === 'en' ? /^Accounts$/ : /^Accounts \(.+\)$/);
    assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('main')).direction), 'ltr');
    await say(p, text);
    if (shots) await p.screenshot({ path: `${shots}/${l}.png` });
    // Urdu spells several names alike, so it may ask which Sharma first
    if (!(await p.evaluate(() => [...document.querySelectorAll('button')].some((b) => b.textContent.includes('✓ Yes'))))) {
      await p.evaluate(() => [...document.querySelector('[role=status][aria-live]').parentElement.querySelectorAll('button')].find((b) => b.textContent.includes('Sunita')).click()); await sleep(150);
    } else if (!/50/.test(await card(p))) await clickText(p, '✓ Yes');
    assert.match(await card(p), l === 'en' ? /₹50 credit/ : /₹50 credit.*\(.*₹50/s);
    assert.ok(l === 'en' || await p.evaluate((y) => [...document.querySelectorAll('button')].some((b) => b.textContent.includes(y)), yes), 'the yes button has no translation');
    await clickText(p, '✓ Yes');
    assert.equal(await owes(p, 'c3'), 610, await card(p));
  });
}

await check('settings: start empty, add a customer, use it', { mobile: true }, async (p) => {
  p.on('dialog', (d) => d.accept());
  await p.click('[data-tab=settings]'); await p.click('[data-testid=start-empty]'); await sleep(150);
  assert.equal((await shop(p)).customers.length, 0);
  await p.click('[data-tab=khata]'); await clickText(p, '+ ');
  await p.type('[data-testid=c-name]', 'Lakshmi'); await clickText(p, 'Save karein');
  await say(p, 'Lakshmi ke 75 likho'); await clickText(p, '✓ Yes');
  const d = await shop(p);
  assert.equal(d.ledger.length, 1); assert.equal(d.ledger[0].delta, 75);
});
await check('two failures in a row open the form; the form reads back and saves paise exactly', { mobile: true }, async (p) => {
  await say(p, 'kuch bhi bolo yaar'); await say(p, 'hmm');
  await p.select('select', 'c5');
  await p.type('input[inputmode=decimal]', '10.75');
  await clickText(p, 'Next');
  assert.match(await card(p), /Pappu — ₹10\.75/);
  await clickText(p, '✓ Yes');
  assert.equal(await owes(p, 'c5'), 10.75);
});
await check('a full phone shows a red warning instead of losing data silently', { before: () => {
  const set = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k, v) { if (k === 'zubaani:v1' && window.__full) throw new DOMException('full', 'QuotaExceededError'); return set.call(this, k, v); };
} }, async (p) => {
  await p.evaluate(() => { window.__full = true; });
  await say(p, 'Pappu ke 50 likho'); await clickText(p, '✓ Yes');
  assert.match(await p.$eval('[role=alert]', (e) => e.textContent), /NOT saved.*NAHI/s);
});
await check('two open tabs never overwrite each other', {}, async (p) => {
  const q = await p.browserContext().newPage();
  await q.goto(URL_, { waitUntil: 'networkidle0' });
  await say(q, 'Pappu ke 50 likho'); await clickText(q, 'Haan');
  await p.bringToFront();
  await say(p, 'Pappu ke 30 likho'); await clickText(p, '✓ Yes');
  assert.equal(await owes(p, 'c5'), 80);
});
await check('no label has brackets inside brackets, in any language', { mobile: true }, async (p) => {
  for (const l of Object.keys(LANGS)) {
    await p.click('[data-tab=settings]'); await p.select('[data-testid=language]', l); await sleep(50);
    for (const tab of ['settings', 'kaam', 'review', 'khata']) {
      await p.click(`[data-tab=${tab}]`); await sleep(30);
      if (tab === 'khata') { await p.click('main li button'); await sleep(40); }
      assert.ok(!/\([^()]*\(/.test((await p.$eval('body', (e) => e.innerText)).split('\n').filter((x) => !x.includes('Hindi)')).join('\n').replace(/\n/g, '|').split('|').join('\n').split('\n').find((x) => /\([^()]*\(/.test(x)) ?? ''), `${l} ${tab}`);
    }
  }
});
await check('names and items are text, never code', {}, async (p) => {
  await say(p, '<img src=x onerror=window.__hacked=1> ke 50 likho'); await sleep(200);
  assert.equal(await p.evaluate(() => window.__hacked), undefined);
});
{
  const customers = Array.from({ length: 5000 }, (_, i) => ({ id: 'k' + i, name: `Customer${i} Test`, aliases: [], createdAt: 0 }));
  const ledger = Array.from({ length: 20000 }, (_, i) => ({ id: 'l' + i, ts: i, customerId: 'k' + (i % 5000), kind: 'credit', delta: 10, source: 'app' }));
  await check('a big shop: 5,000 customers and 20,000 entries stay quick', { mobile: true, data: { customers, ledger, settings: { speak: false } } }, async (p) => {
    const load = await p.evaluate(() => performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd);
    const t = Date.now(); await say(p, 'Customer42 Test ke 50 likho'); const ask = Date.now() - t - 120;
    const ms = await p.evaluate(() => new Promise((r) => { const a = performance.now(); document.querySelector('[data-tab=kaam]').click(); document.querySelector('[data-tab=khata]').click(); requestAnimationFrame(() => setTimeout(() => r(performance.now() - a))); }));
    console.log(`         loaded in ${Math.round(load)} ms, sentence typed and answered in ${ask} ms, tab drawn in ${Math.round(ms)} ms`);
    assert.ok(ms < 1500, `drawing took ${ms} ms`);
    assert.ok((await p.$$('main li')).length <= 200);
  });
}
await check('"120 hatado": Ramesh goes from 120 to 0, not 240, and the history says so', { mobile: true }, async (p) => {
  await say(p, 'ramesh ji ke khata say 120 hatado');
  await p.evaluate(() => [...document.querySelector('[role=status][aria-live]').parentElement.querySelectorAll('button')].find((b) => b.textContent.includes('Verma')).click()); await sleep(150);
  assert.match(await card(p), /take off ₹120.*then owe ₹0/);
  if (shots) await p.screenshot({ path: `${shots}/hatado.png` });
  await clickText(p, '✓ Yes');
  assert.equal(await owes(p, 'c2'), 0); assert.equal(await owes(p, 'c1'), 340);
  await clickText(p, 'Ramesh Verma');
  assert.match(await p.$eval('main', (e) => e.innerText), /Taken off \(Hataya gaya\)[\s\S]*−₹120/);
});
await check('"Ramesh से 120 रुपए ले लिया": the list goes from 120 to 0 and the history shows −₹120; "ne" adds', { mobile: true }, async (p) => {
  await say(p, 'Ramesh से 120 रुपए ले लिया');
  await p.evaluate(() => [...document.querySelector('[role=status][aria-live]').parentElement.querySelectorAll('button')].find((b) => b.textContent.includes('Verma')).click()); await sleep(150);
  if (shots) await p.screenshot({ path: `${shots}/leliya.png` });
  await clickText(p, '✓ Yes');
  assert.equal(await owes(p, 'c2'), 0); assert.equal(await owes(p, 'c1'), 340);
  await clickText(p, 'Ramesh Verma');
  assert.match(await p.$eval('main', (e) => e.innerText), /−₹120/);
  await say(p, 'Ramesh Verma ne 50 le liya'); await clickText(p, '✓ Yes');
  assert.equal(await owes(p, 'c2'), 50);
});
await check('the two reported "new khata" sentences open Mishra ji\'s account with flat, building and ₹300', { mobile: true }, async (p) => {
  await say(p, 'a504 florence building mein mishra ji rehte hai unka naya khata kholo aur unke wale mein 300rs add karo khate mein');
  assert.match(await card(p), /New account: Mishra ji — Flat A-504, Florence Building — ₹300 credit/);
  if (shots) await p.screenshot({ path: `${shots}/account.png` });
  assert.equal((await shop(p))?.customers.length ?? 5, 5);
  await clickText(p, '✓ Yes');
  const c = (await shop(p)).customers.at(-1);
  assert.deepEqual([c.name, c.flat, c.building, await owes(p, c.id)], ['Mishra ji', 'A-504', 'Florence Building', 300]);
  await say(p, 'a504 mishra ji open new khata with 300 rs added to their khata');
  assert.match(await card(p), /already an account like 'Mishra ji'/);
});
await check('slang: "aadha wapis kardiye" halves what is owed, "pura chuka diya" clears it', { mobile: true }, async (p) => {
  await say(p, 'Ramesh Verma ne aadhe paise wapis kardiye'); assert.match(await card(p), /₹60 paid/); await clickText(p, '✓ Yes');
  assert.equal(await owes(p, 'c2'), 60);
  await say(p, 'Ramesh Verma ne pura udhari chuka diya'); await clickText(p, '✓ Yes');
  assert.equal(await owes(p, 'c2'), 0);
});
const rows = (p) => p.$$eval('main li', (x) => x.map((e) => e.innerText));
await check('search: "flat" lists everyone with a flat, and only them', { mobile: true }, async (p) => {
  await p.type('[data-testid=search]', 'flat'); await sleep(100);
  const r = await rows(p);
  assert.equal(r.length, 3);
  assert.ok(r.every((x) => /Flat \d+/.test(x)), r.join(' | '));
});
await check('add a customer with flat, building, area and landmark; find by each; edit it later', { mobile: true }, async (p) => {
  await clickText(p, '+ Add');
  for (const [k, v] of [['name', 'Ramesh Yadav'], ['flat', 'a-204'], ['building', 'Sai Residency'], ['place', 'Station Road'], ['landmark', 'Shiv Mandir']]) await p.type(`[data-testid=c-${k}]`, v);
  if (shots) await p.screenshot({ path: `${shots}/add-customer.png` });
  await clickText(p, 'Save karein');
  for (const q of ['A-204', 'sai', 'station', 'shiv mandir', 'landmark']) {
    await p.$eval('[data-testid=search]', (e) => { e.value = ''; }); await p.click('[data-testid=search]', { clickCount: 3 }); await p.type('[data-testid=search]', q); await sleep(80);
    const r = await rows(p);
    assert.ok(r.length === 1 && r[0].includes('Flat A-204, Sai Residency, Station Road, Shiv Mandir'), `${q}: ${r.join(' | ')}`);
    for (let i = 0; i < q.length; i++) await p.keyboard.press('Backspace');
  }
  await p.type('[data-testid=search]', 'sai'); await sleep(80); await p.click('main li button'); await sleep(80);
  await p.click('[data-testid=edit]'); await p.type('[data-testid=c-building]', ' B'); await clickText(p, 'Save karein');
  assert.match(await p.$eval('[data-testid=address]', (e) => e.textContent), /Sai Residency B/);
});
await check('two people who look exactly the same cannot be added', { mobile: true }, async (p) => {
  await clickText(p, '+ Add');
  await p.type('[data-testid=c-name]', 'Pappu'); await sleep(80);
  assert.ok(await p.$('main form [role=alert]'));
  await p.type('[data-testid=c-landmark]', 'Shiv Mandir'); await sleep(80);
  assert.equal(await p.$('main form [role=alert]'), null);
});
await check('"Ramesh ji": shows both with their addresses, and charges the one tapped', { mobile: true }, async (p) => {
  await say(p, 'Ramesh ji ke 50 likho'); await say(p, 'haan');
  assert.match(await card(p), /Kaunse Ramesh/);
  assert.ok(!(await p.$$eval('form', (f) => f.map((x) => x.innerText).join())).includes('Yes (Haan)'), 'yes/no hint on a which-one question');
  assert.match(await p.$eval('[role=status][aria-live]', (e) => e.parentElement.innerText), /Flat 604/);
  assert.equal((await shop(p))?.ledger.some((e) => e.kind === 'credit') ?? false, false);
  if (shots) await p.screenshot({ path: `${shots}/which-ramesh.png` });
  // the same address is also in the customer list behind, so tap the one in the card
  await p.evaluate(() => [...document.querySelector('[role=status][aria-live]').parentElement.querySelectorAll('button')].find((b) => b.textContent.includes('Kirana Gali')).click()); await sleep(150);
  await clickText(p, '✓ Yes');
  assert.equal(await owes(p, 'c1'), 390); assert.equal(await owes(p, 'c2'), 120);
});
await check('payment form: amount and reason, read back, saved and shown in the history', { mobile: true }, async (p) => {
  await clickText(p, 'Sunita Sharma'); await p.click('[data-testid=add-payment]');
  await p.type('input[inputmode=decimal]', '100'); await p.type('[data-testid=reason]', 'UPI, doodh'); await sleep(400);
  assert.equal(await p.$eval('main form .btn-main', (e) => getComputedStyle(e).opacity), '1', 'the button looks switched off');
  if (shots) await p.screenshot({ path: `${shots}/payment.png` });
  await clickText(p, 'Next');
  assert.match(await card(p), /₹100 jama — UPI, doodh/);
  await clickText(p, '✓ Yes');
  const e = (await shop(p)).ledger.at(-1);
  assert.deepEqual([e.kind, e.delta, e.item], ['payment', -100, 'UPI, doodh']);
  assert.match(await p.$eval('main', (x) => x.innerText), /UPI, doodh/);
});
await check('Urdu: amounts and dates keep their order', { mobile: true }, async (p) => {
  await p.click('[data-tab=settings]'); await p.select('[data-testid=language]', 'ur'); await p.click('[data-tab=khata]'); await sleep(80);
  await p.click('main li button'); await sleep(80);
  assert.equal(await p.$eval('[data-testid=delta]', (e) => getComputedStyle(e).direction), 'ltr');
  assert.equal(await p.$eval('main li bdi', (e) => getComputedStyle(e).direction), 'ltr');
});
const groups = (p) => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-group]')].map((g) => [g.dataset.group, g.innerText.replace(/\s+/g, ' ')])));
await check('to-do: type anything; it is sorted by date, can be ticked, edited, removed and cleared', { mobile: true }, async (p) => {
  await p.click('[data-tab=kaam]');
  const type = async (s) => { await p.type('[data-testid=todo-new]', s); await p.keyboard.press('Enter'); await sleep(120); };
  for (const s of ['call the plumber tomorrow at 5', 'fix the door', 'Pappu ke 500 likho', 'urgent: check the freezer today', 'buy milk, eggs and bread', 'water the plants every day at 7 am', 'kal Ramesh Yadav se 500 lene hain']) await type(s);
  assert.equal((await shop(p)).ledger.length, 4, 'a to-do changed the accounts');
  let g = await groups(p);
  assert.match(g.dTomorrow, /Call the plumber/); assert.match(g.dTomorrow, /Ramesh Yadav se 500 lene hain/);
  assert.match(g.noDate, /Fix the door/); assert.match(g.dToday, /Check the freezer.*Urgent \(Zaroori\)/);
  assert.match(g.orders, /milk.*eggs.*bread/i);
  if (shots) { await p.evaluate(() => document.querySelector('main').scrollTo(0, 0)); await clickText(p, 'Close').catch(() => {}); await p.screenshot({ path: `${shots}/todo.png` }); }
  const row = (text) => p.evaluate((t) => [...document.querySelectorAll('main li')].find((x) => x.innerText.includes(t)).querySelectorAll('button')[1].click(), text).then(() => sleep(120));
  const tick = (text) => p.evaluate((t) => [...document.querySelectorAll('main [role=checkbox]')].find((x) => x.getAttribute('aria-label').includes(t)).click(), text).then(() => sleep(120));
  await tick('Fix the door'); g = await groups(p);
  assert.ok(!g.noDate?.includes('Fix the door'));
  await row('Call the plumber');
  await sleep(150);
  const [top, upper, lower] = await p.evaluate(() => { const m = document.querySelector('main').getBoundingClientRect(); return [document.querySelector('[data-testid=todo-text]').getBoundingClientRect().top, m.top, m.bottom]; });
  assert.ok(top >= upper - 1 && top < lower - 100, `the edit form is hidden: ${top} not in ${upper}-${lower}`);
  if (shots) await p.screenshot({ path: `${shots}/todo-edit.png` });
  await p.$eval('[data-testid=todo-date]', (e) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, '2020-01-02'); e.dispatchEvent(new Event('input', { bubbles: true })); });
  await clickText(p, 'Save (');
  assert.match((await groups(p)).overdue, /Call the plumber/);
  await row('Call the plumber'); await p.click('[data-testid=todo-remove]'); await sleep(100);
  assert.equal((await groups(p)).overdue, undefined);
  await p.click('details[data-group=completed] summary'); await clickText(p, 'Clear completed');
  assert.equal((await groups(p)).completed, undefined);
  assert.ok((await shop(p)).tasks.some((t) => t.text === 'Fix the door'), 'cleared items are hidden, not deleted');
});
await check('to-do by voice: add, read out, complete', { mobile: true }, async (p) => {
  await say(p, 'call the electrician tomorrow at 5'); await clickText(p, '✓ Yes');
  await say(p, 'what do I have to do');
  assert.match(await card(p), /1 to do: 1\) Call the electrician/);
  assert.match((await groups(p)).dTomorrow, /electrician/, 'the list is shown');
  await say(p, 'call the electrician done'); await clickText(p, '✓ Yes');
  assert.equal((await shop(p)).tasks[0].status, 'done');
});
const todo = async (p, text) => { await p.type('[data-testid=todo-new]', text); await p.keyboard.press('Enter'); await sleep(120); };
const openTodo = (p, text) => p.evaluate((t) => [...document.querySelectorAll('main li')].find((x) => x.innerText.includes(t)).querySelectorAll('button')[1].click(), text).then(() => sleep(150));
const mainText = (p) => p.$eval('main', (e) => e.innerText.replace(/\s+/g, ' '));
await check('to-do: paste a list, filter by kind and #tag, and search', { mobile: true }, async (p) => {
  await p.click('[data-tab=kaam]');
  await p.evaluate(() => {
    const d = new DataTransfer(); d.setData('text', '- call Raju #supplier\n2. fix the door\n* [ ] pay rent on the 5th\n\n• call the bank tomorrow\nkal Pappu se 500 lene hain\nclean the fridge every Monday and Thursday');
    const i = document.querySelector('[data-testid=todo-new]'); i.focus(); i.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }));
  });
  await sleep(250);
  assert.deepEqual((await shop(p)).tasks.map((t) => t.text), ['Call Raju', 'Fix the door', 'Pay rent', 'Call the bank', 'Pappu se 500 lene hain', 'Clean the fridge']);
  assert.match(await mainText(p), /Every week: Mon, Thu/);
  await sleep(200); if (shots) await p.screenshot({ path: `${shots}/todo2.png` });
  await p.click('[data-filter=calls]'); await sleep(80);
  let t = await mainText(p); assert.ok(t.includes('Call Raju') && t.includes('Call the bank') && !t.includes('Fix the door'), t);
  await p.click('[data-filter="#supplier"]'); await sleep(80);
  t = await mainText(p); assert.ok(t.includes('Call Raju') && !t.includes('Call the bank'), t);
  await p.evaluate(() => document.querySelector('main [role=checkbox]').click()); await sleep(100);
  t = await mainText(p); assert.ok(t.includes('Fix the door'), 'a filter with nothing left must fall back to All');
  await p.evaluate(() => document.querySelector('details[data-group=completed] summary').click()); await sleep(60);
  await p.evaluate(() => document.querySelector('details[data-group=completed] [role=checkbox]').click()); await sleep(100);
  await p.type('[data-testid=todo-search]', 'door'); await sleep(80);
  t = await mainText(p); assert.ok(t.includes('Fix the door') && !t.includes('Pay rent'), t);
  await p.type('[data-testid=todo-search]', 'zzz'); await sleep(80);
  assert.match(await mainText(p), /Nothing yet/);
});
await check('to-do: checklist, notes, tags, customer, weekdays and "every 2 weeks" are saved and shown', { mobile: true }, async (p) => {
  await p.click('[data-tab=kaam]'); await todo(p, 'prepare for the festival'); await openTodo(p, 'Prepare');
  await p.select('[data-testid=todo-repeat]', 'weekly'); await sleep(80);
  await p.$eval('[data-testid=todo-every]', (e) => e.select()); await p.type('[data-testid=todo-every]', '2');
  await p.click('[data-day="1"]'); await p.click('[data-day="4"]');
  if (shots) await p.screenshot({ path: `${shots}/todo2-edit.png` });
  await p.click('[data-testid=todo-more] summary'); await sleep(80);
  await p.type('[data-testid=todo-step]', 'order sweets'); await p.keyboard.press('Enter');
  await p.type('[data-testid=todo-step]', 'lights'); // left in the box: must not be lost
  await p.type('[data-testid=todo-notes]', 'ask Raju first'); await p.type('[data-testid=todo-tags]', '#Diwali, shop'); await p.select('[data-testid=todo-customer]', 'c3');
  if (shots) await p.screenshot({ path: `${shots}/todo2-more.png` });
  await p.click('[data-testid=todo-save]'); await sleep(120);
  const x = (await shop(p)).tasks[0];
  assert.deepEqual([x.repeat, x.every, x.days, x.notes, x.tags, x.customerId, x.steps.map((y) => y.text)], ['weekly', 2, [1, 4], 'ask Raju first', ['diwali', 'shop'], 'c3', ['order sweets', 'lights']]);
  assert.ok([1, 4].includes(new Date(x.dueAt).getDay()), 'the first date is not a Monday or Thursday');
  await p.evaluate(() => [...document.querySelectorAll('[role=checkbox]')].find((e) => e.getAttribute('aria-label').includes('order sweets')).click()); await sleep(100);
  assert.match(await mainText(p), /For Sunita Sharma.*Every 2 weeks: Mon, Thu.*1\/2.*#diwali #shop/);
  if (shots) await p.screenshot({ path: `${shots}/todo2-row.png` });
});
await check('to-do: quick "Tomorrow" button', { mobile: true }, async (p) => {
  await p.click('[data-tab=kaam]'); await todo(p, 'fix the door'); await openTodo(p, 'Fix');
  await p.click('[data-quick=dTomorrow]'); await p.click('[data-testid=todo-save]'); await sleep(120);
  assert.match((await groups(p)).dTomorrow, /Fix the door/);
});
await check('collecting money: the button saves nothing until Yes, then ticks the to-do; Undo brings both back', { mobile: true }, async (p) => {
  await say(p, 'Pappu ke 800 likho'); await clickText(p, '✓ Yes');
  await p.click('[data-tab=kaam]'); await todo(p, 'kal Pappu se 500 lene hain');
  await p.click('[data-testid=record-payment]'); await sleep(150);
  assert.match(await card(p), /Pappu — ₹500 paid/);
  if (shots) await p.screenshot({ path: `${shots}/collect.png` });
  assert.equal(await owes(p, 'c5'), 800);
  assert.ok(!(await p.evaluate(() => document.body.innerText)).includes('Saved'), '"Saved" next to a payment that is not saved yet');
  await clickText(p, '✓ Yes');
  assert.equal(await owes(p, 'c5'), 300); assert.equal((await shop(p)).tasks[0].status, 'done');
  await clickText(p, 'Undo (');
  assert.equal(await owes(p, 'c5'), 800); assert.equal((await shop(p)).tasks[0].status, 'open');
});
await check('a customer\'s page shows and adds their own to-dos', { mobile: true }, async (p) => {
  await clickText(p, 'Sunita Sharma'); await todo(p, 'return the jar tomorrow');
  assert.equal((await shop(p)).tasks[0].customerId, 'c3');
  assert.match(await p.$eval('[data-testid=customer-todos]', (e) => e.innerText), /Return the jar/);
});
{
  const task = (id, text, ms) => ({ id, kind: 'reminder', text, dueAt: Date.now() + ms, hasTime: true, createdAt: 1, status: 'open', source: 'app' });
  await check('a due to-do is announced once, can be put off, and never shows on the lock screen', { data: { customers: [], ledger: [], tasks: [task('a', 'Call the bank', -60000), task('b', 'Too old', -40 * 3600000), task('c', 'Later', 3600000)], settings: { speak: false } } }, async (p) => {
    await p.waitForSelector('[data-testid=due-alert]', { timeout: 5000 });
    assert.match(await p.$eval('[data-testid=due-alert]', (e) => e.innerText), /Due now.*Call the bank/s);
    if (shots) await p.screenshot({ path: `${shots}/alert.png` });
    await clickText(p, 'Lock screen');
    assert.ok(!(await p.evaluate(() => document.body.innerText)).includes('Call the bank'), 'shown on the lock screen');
    await clickText(p, 'Zubaani app');
    await p.reload({ waitUntil: 'networkidle0' }); await sleep(400);
    assert.equal(await p.$('[data-testid=due-alert]'), null, 'announced twice');
  });
  await check('an alert that came up while the page was hidden is still shown later', { mobile: true, data: { customers: [], ledger: [], tasks: [], settings: { speak: false } } }, async (p) => {
    await p.evaluate((t) => {
      Object.defineProperty(document, 'visibilityState', { get: () => window.__vis ?? 'visible', configurable: true });
      window.__vis = 'hidden';
      const d = JSON.parse(localStorage.getItem('zubaani:v1')); d.tasks = [t]; localStorage.setItem('zubaani:v1', JSON.stringify(d));
      document.dispatchEvent(new Event('visibilitychange'));
    }, task('h', 'Call the bank', -60000));
    await sleep(200);
    assert.ok(!(await p.evaluate(() => localStorage.getItem('zubaani:alerted') ?? '')).includes('h@'), 'counted as seen while hidden');
    await p.reload({ waitUntil: 'networkidle0' });
    await p.waitForSelector('[data-testid=due-alert]', { timeout: 4000 });
  });
  await check('the alert\'s "In 1 hour" button moves the to-do', { mobile: true, data: { customers: [], ledger: [], tasks: [task('a', 'Call the bank', -60000)], settings: { speak: false } } }, async (p) => {
    await p.waitForSelector('[data-testid=due-alert]'); await clickText(p, 'In 1 hour');
    const left = (await shop(p)).tasks[0].dueAt - Date.now();
    assert.ok(left > 3500000 && left <= 3600000, String(left));
    assert.equal(await p.$('[data-testid=due-alert]'), null);
  });
}
await check('the to-do edit form fits on a small phone (320 px) in every language', { mobile: true }, async (p) => {
  await p.setViewport({ width: 320, height: 640, isMobile: true, hasTouch: true });
  await p.click('[data-tab=kaam]'); await todo(p, 'call Raju every Monday #supplier'); await todo(p, 'kal Pappu se 500 lene hain');
  for (const l of Object.keys(LANGS)) {
    await p.click('[data-tab=settings]'); await p.select('[data-testid=language]', l); await sleep(60);
    await p.click('[data-tab=kaam]'); await sleep(60);
    await openTodo(p, 'Call Raju'); await p.evaluate(() => { document.querySelector('[data-testid=todo-more]').open = true; }); await sleep(80);
    const over = await p.evaluate(() => [...document.querySelectorAll('main, main *')].filter((e) => !e.closest('[data-testid=todo-filters]') && !['INPUT', 'TEXTAREA', 'SELECT', 'OPTION'].includes(e.tagName)).map((e) => [Math.ceil(e.getBoundingClientRect().right - innerWidth), e.tagName, e.textContent.slice(0, 30)]).sort((x, y) => y[0] - x[0])[0]);
    assert.ok(over[0] <= 0, `${l}: ${over}`);
  }
});
await check('a sentence nobody could place can be saved as a to-do with one tap', { mobile: true }, async (p) => {
  await say(p, 'kuch bhi bolo yaar'); await clickText(p, 'Save as a to-do');
  assert.equal((await shop(p)).tasks.at(-1).text, 'Kuch bhi bolo yaar');
});
await check('fonts come from this site, and the icons are black and white', { mobile: true }, async (p) => {
  const outside = [];
  p.on('request', (q) => { if (new URL(q.url()).origin !== new URL(URL_).origin && !q.url().startsWith('data:')) outside.push(q.url()); });
  for (const [l, font] of [['te', 'Telugu'], ['ta', 'Tamil'], ['ur', 'Arabic'], ['hi', 'Latin']]) {
    await p.click('[data-tab=settings]'); await p.select('[data-testid=language]', l); await sleep(700);
    const loaded = await p.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family).join());
    assert.ok(loaded.includes(font), `${l}: ${loaded}`);
  }
  assert.deepEqual(outside, []);
  const colours = await p.$$eval('nav svg', (x) => x.map((e) => getComputedStyle(e).color));
  assert.ok(colours.length === 4 && colours.every((c) => { const [a, b, d] = c.match(/\d+/g).map(Number); return Math.max(a, b, d) - Math.min(a, b, d) <= 4; }), colours.join());
  assert.ok(!/\p{Extended_Pictographic}/u.test(await p.$eval('nav', (e) => e.innerText)), 'emoji in the navigation');
});
// ---------------- repeat deliveries ----------------
await check('deliveries: say one, see it under its item, tick it, undo', { mobile: true }, async (p) => {
  await say(p, 'Sharma ji ko roz 2 litre doodh dena hai'); await clickText(p, '✓ Yes');
  await p.click('[data-tab=khata]'); await p.click('[data-book=deliveries]'); await sleep(80);
  const milk = await p.$eval('[data-item=p2]', (e) => e.innerText);
  assert.match(milk, /Sunita Sharma · 2 litre/); assert.match(milk, /Anil Mehta/); assert.match(milk, /Every day/);
  assert.equal(await p.$eval('[data-testid=due-today]', (e) => e.textContent), '0 / 2');
  await p.click('[data-item=p2] [role=checkbox]'); await sleep(80);
  assert.equal(await p.$eval('[data-testid=due-today]', (e) => e.textContent), '1 / 2');
  await p.reload({ waitUntil: 'networkidle0' }); await p.click('[data-book=deliveries]'); await sleep(80);
  assert.equal(await p.$eval('[data-testid=due-today]', (e) => e.textContent), '1 / 2');
  await p.click('[data-item=p2] [role=checkbox][aria-checked=true]'); await sleep(80);
  assert.equal(await p.$eval('[data-testid=due-today]', (e) => e.textContent), '0 / 2');
  assert.equal((await shop(p)).ledger.filter((e) => e.kind !== 'opening').length, 0);
  await say(p, 'Pappu ko roz paani ka can dena hai'); await clickText(p, '✓ Yes');
  assert.ok(await p.$('[data-item=p3]')); await clickText(p, 'Undo ('); assert.equal(await p.$('[data-item=p3]'), null);
});
await check('deliveries: asking by voice opens the list', {}, async (p) => {
  await say(p, 'Doodh kisko dena hai');
  assert.match(await card(p), /1 to deliver: Anil/);
  assert.equal(await p.$eval('[data-book=deliveries]', (e) => e.getAttribute('aria-selected')), 'true');
  if (shots) await p.screenshot({ path: `${shots}/deliveries-asked.png` });
});
await check('deliveries: add, edit, pause, start again and remove with the form', { mobile: true }, async (p) => {
  p.on('dialog', (d) => d.accept());
  await p.click('[data-book=deliveries]'); await p.click('[data-testid=add-delivery]');
  assert.ok(await p.$eval('[data-testid=d-save]', (e) => e.disabled));
  await p.select('[data-testid=d-customer]', 'c4'); await p.type('[data-testid=d-item]', 'doodh'); await sleep(50);
  assert.ok(await p.$eval('[data-testid=d-save]', (e) => e.disabled), 'the same item twice for one customer');
  await p.click('[data-testid=d-item]', { count: 3 }); await p.type('[data-testid=d-item]', 'Paani ka can');
  await p.type('[data-testid=d-qty]', '2'); await p.select('[data-testid=d-repeat]', 'weekly');
  await p.click('[data-day="1"]'); await p.click('[data-day="4"]');
  if (shots) await p.screenshot({ path: `${shots}/delivery-form.png` });
  await p.click('[data-testid=d-save]'); await sleep(80);
  const added = () => shop(p).then((s) => s.subscriptions.find((x) => x.item === 'Paani ka can'));
  let s = await added();
  assert.deepEqual([s.customerId, s.qty, s.repeat, s.days], ['c4', 2, 'weekly', [1, 4]]);
  assert.match(await p.$eval('[data-item=p3]', (e) => e.innerText), /Every week: Mon, Thu/);
  const edit = async () => { await p.click('[data-item=p3] [data-testid=edit-delivery]'); await sleep(60); };
  await edit(); await p.select('[data-testid=d-repeat]', 'daily'); await p.click('[data-testid=d-save]'); await sleep(60);
  s = await added(); assert.deepEqual([s.repeat, s.days], ['daily', undefined]);
  await edit();
  await p.$eval('[data-testid=d-until]', (e, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, v); e.dispatchEvent(new Event('input', { bubbles: true })); }, new Date(Date.now() + 3 * 86400000).toLocaleDateString('en-CA'));
  await p.click('[data-testid=d-pause]'); await sleep(60);
  assert.match(await p.$eval('[data-item=p3]', (e) => e.innerText), /Paused until/);
  assert.equal(await p.$('[data-item=p3] [role=checkbox]'), null);
  await edit(); await p.click('[data-testid=d-resume]'); await sleep(60);
  assert.ok(await p.$('[data-item=p3] [role=checkbox]'));
  await edit(); await p.click('[data-testid=d-stop]'); await sleep(60);
  assert.equal(await p.$('[data-item=p3]'), null);
});
await check('deliveries: old data opens, damaged entries do not break the page', { mobile: true, data: { customers: [{ id: 'a', name: 'Old Customer', aliases: [], createdAt: 1 }], ledger: [], subscriptions: [{ id: 'x', customerId: 'a', item: 'Milk', schedule: 'Every morning, 1 litre', pauses: [] }, { id: 'y', customerId: 'gone', item: 'Eggs', schedule: '' }, null, { id: 3 }] } }, async (p) => {
  await p.click('[data-book=deliveries]'); await sleep(60);
  const text = await p.$eval('[data-testid=deliveries]', (e) => e.innerText);
  assert.match(text, /Old Customer/); assert.match(text, /Every morning, 1 litre/); assert.doesNotMatch(text, /Eggs/);
  await p.click('[data-testid=deliveries] [role=checkbox]'); await sleep(60);
  assert.equal(await p.$eval('[data-testid=due-today]', (e) => e.textContent), '1 / 1');
});
await check('deliveries: one added on the lock screen waits in Review', {}, async (p) => {
  await clickText(p, 'Lock screen'); await clickText(p, 'Tap to speak');
  await say(p, 'Sharma ji ko roz doodh dena hai'); await clickText(p, '✓ Yes');
  await say(p, 'Doodh kisko dena hai'); assert.doesNotMatch(await card(p), /Anil|deliver:/);
  await clickText(p, 'Zubaani app'); await p.click('[data-tab=review]'); await sleep(60);
  assert.match(await p.$eval('main', (e) => e.innerText), /Sunita Sharma — Doodh/);
  await clickText(p, 'Reverse');
  assert.ok((await shop(p)).subscriptions.find((s) => s.customerId === 'c3').stopped);
});
await check('"Try these": small, scrolls, and every Try button gets an answer', {}, async (p) => {
  const box = await p.$eval('[data-testid=try-these]', (e) => { const ul = e.querySelector('ul'); return { title: e.querySelector('h2').textContent, h: e.offsetHeight, list: ul.clientHeight, all: ul.scrollHeight, first: ul.querySelector('li').innerText, text: e.innerText }; });
  assert.match(box.title, /^Try these/); assert.match(box.first, /^eg\. Ramesh Varma ke khate mein 200 add karo\s+Try$/);
  assert.ok(box.h < 420 && box.all > box.list + 100, JSON.stringify(box)); assert.match(box.text, /Compatible with Wispr Flow/);
  assert.doesNotMatch(await p.$eval('body', (e) => e.innerText), /Test console|Engine phase/);
  if (shots) await p.screenshot({ path: `${shots}/desktop-try.png` });
  const n = (await p.$$('[data-testid=try-these] li button')).length;
  for (let i = 0; i < n; i++) {
    await p.evaluate(() => [...document.querySelectorAll('[aria-label=Close], button')].find((b) => /^Close/.test(b.getAttribute('aria-label') ?? ''))?.click());
    await say(p, 'chhodo');
    const said = await p.$$eval('[data-testid=try-these] li button', (b, k) => { b[k].click(); return b[k].getAttribute('aria-label'); }, i); await sleep(120);
    const answer = await card(p);
    assert.ok(answer && !/didn't get that|No customer called/.test(answer), `${said}: ${answer}`);
  }
});
await check('the deliveries page and form fit on a small phone (320 px) in every language', { mobile: true }, async (p) => {
  await p.setViewport({ width: 320, height: 640, isMobile: true, hasTouch: true });
  for (const l of Object.keys(LANGS)) {
    await p.click('[data-tab=settings]'); await p.select('[data-testid=language]', l); await sleep(80);
    const wide = () => p.evaluate(() => [...document.querySelectorAll('main, main *')].filter((e) => !['INPUT', 'TEXTAREA', 'SELECT', 'OPTION', 'DATALIST'].includes(e.tagName)).map((e) => [Math.ceil(e.getBoundingClientRect().right - innerWidth), e.tagName, e.textContent.slice(0, 40)]).sort((x, y) => y[0] - x[0])[0]);
    let w = await wide(); assert.ok(w[0] <= 0, `${l} settings: ${w}`);
    await p.click('[data-tab=khata]'); await p.click('[data-book=deliveries]'); await sleep(60);
    w = await wide(); assert.ok(w[0] <= 0, `${l} list: ${w}`);
    await p.click('[data-testid=edit-delivery]'); await sleep(60); await p.select('[data-testid=d-repeat]', 'weekly'); await sleep(40);
    w = await wide(); assert.ok(w[0] <= 0, `${l} form: ${w}`);
    await p.click('[data-book=customers]');
  }
});
await check('every new form fits on a small phone (320 px) in every language', { mobile: true }, async (p) => {
  await p.setViewport({ width: 320, height: 640, isMobile: true, hasTouch: true });
  for (const l of Object.keys(LANGS)) {
    await p.click('[data-tab=settings]'); await p.select('[data-testid=language]', l); await sleep(60);
    await p.click('[data-tab=khata]'); await sleep(40); await clickText(p, '+ ');
    const wide = () => p.evaluate(() => Math.max(document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll('main, main *')].filter((e) => !['INPUT', 'TEXTAREA', 'SELECT'].includes(e.tagName)).map((e) => Math.ceil(e.getBoundingClientRect().right - innerWidth))));
    assert.ok(await wide() <= 0, `${l} add form: ${await wide()}px too wide`);
    await p.click('[data-tab=kaam]'); await p.click('[data-tab=khata]'); await sleep(40);
    await p.click('main li button'); await p.click('[data-testid=add-payment]'); await sleep(40);
    assert.ok(await wide() <= 0, `${l} payment form: ${await wide()}px too wide`);
  }
});
// ---------------- speech on a phone ----------------
// Stands in for Chrome on Android, where only one part of the browser gets the microphone:
// while the page itself has it open, the recogniser hears nothing. It also marks unfinished
// text as final, so one sentence arrives several times, and it stops by itself.
const androidSpeech = () => {
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' });
  window.__tracks = []; window.__heard = []; window.__say = []; window.__endDelay = 100; window.__running = 0; window.__overlap = false;
  const real = navigator.mediaDevices?.getUserMedia.bind(navigator.mediaDevices);
  if (real) navigator.mediaDevices.getUserMedia = async (c) => { const x = await real(c); window.__tracks.push(...x.getTracks()); return x; };
  class Rec {
    start() {
      if (window.__running) window.__overlap = true;
      window.__running++;
      this.live = true; this.deaf = false;
      const text = window.__say.shift();
      this.watch = setInterval(() => { if (window.__tracks.some((t) => t.readyState === 'live')) this.deaf = true; }, 20);
      this.timer = setTimeout(() => {
        if (text === undefined || this.deaf) { this.onerror?.({ error: 'no-speech' }); this.end(); return; }
        const words = text.split(' '), results = [];
        for (let n = Math.ceil(words.length / 2); n <= words.length; n += Math.max(1, words.length - n)) {
          results.push(Object.assign([{ transcript: words.slice(0, n).join(' '), confidence: n === words.length ? 0.9 : 0 }], { isFinal: true }));
          if (n === words.length) break;
        }
        results.push(Object.assign([{ transcript: text, confidence: 0.9 }], { isFinal: true }));
        setTimeout(() => { if (this.live) this.onresult?.({ results }); this.end(); }, window.__endDelay);
      }, 1500);
    }
    end() { if (!this.live) return; this.live = false; clearInterval(this.watch); clearTimeout(this.timer); setTimeout(() => { window.__running--; this.onend?.(); }, 50); }
    stop() { /* Android still delivers what it has heard, and ends by itself */ }
    abort() { this.onerror?.({ error: 'aborted' }); this.end(); }
  }
  window.SpeechRecognition = Rec; window.webkitSpeechRecognition = Rec;
};
const micState = (p, want) => p.waitForFunction((w) => document.querySelector('button[data-mic]')?.dataset.mic === w, { timeout: 12000, polling: 50 }, want);
const phoneData = { customers: [{ id: 'c2', name: 'Ramesh Verma', flat: '604', aliases: [], createdAt: 1 }], ledger: [], settings: { speak: false, lang: 'hi' } };
await check('phone: the recogniser has the microphone to itself, and the sentence is heard once', { mobile: true, before: androidSpeech, data: phoneData }, async (p) => {
  await p.evaluate(() => { window.__say = ['Ramesh Verma ke khate mein 200 add karo']; });
  await p.tap('button[data-mic]');
  await p.waitForFunction(() => document.querySelector('[role=status][aria-live]')?.textContent, { timeout: 12000 });
  assert.match(await card(p), /Ramesh Verma, 604 — ₹200 credit/);
  assert.match(await p.$eval('main ~ div', (e) => e.innerText), /“Ramesh Verma ke khate mein 200 add karo”/);
  assert.equal(await p.evaluate(() => window.__tracks.length), 0, 'the page opened the microphone as well');
  await clickText(p, '✓ Yes');
  assert.equal(await owes(p, 'c2'), 200);
});
await check('phone: a spoken "haan" saves, and only one recogniser runs at a time', { mobile: true, before: androidSpeech, data: phoneData }, async (p) => {
  await p.evaluate(() => { window.__say = ['Ramesh Verma ke 70 likho', 'haan']; });
  await p.tap('button[data-mic]');
  await p.waitForFunction(() => JSON.parse(localStorage.getItem('zubaani:v1')).ledger.length === 1, { timeout: 15000 });
  assert.equal(await owes(p, 'c2'), 70);
  // tapping the mic takes over from the "yes or no?" window
  await p.evaluate(() => { window.__say = ['Ramesh Verma ke 30 likho', undefined, 'haan']; });
  await p.tap('button[data-mic]');
  await p.waitForFunction(() => /₹30/.test(document.querySelector('[role=status][aria-live]')?.textContent), { timeout: 12000 });
  await sleep(500);
  await p.tap('button[data-mic]');
  await p.waitForFunction(() => JSON.parse(localStorage.getItem('zubaani:v1')).ledger.length === 2, { timeout: 15000 });
  assert.equal(await p.evaluate(() => window.__overlap), false, 'two recognisers at once');
});
await check('phone: a slow answer from the recogniser is waited for, also when the button is held', { mobile: true, before: androidSpeech, data: phoneData }, async (p) => {
  await p.evaluate(() => { window.__say = ['Ramesh Verma ke 90 likho']; window.__endDelay = 4000; });
  const box = await (await p.$('button[data-mic]')).boundingBox();
  await p.touchscreen.touchStart(box.x + 20, box.y + 20); await sleep(1300); await p.touchscreen.touchEnd();
  await micState(p, 'thinking');
  await p.waitForFunction(() => /₹90/.test(document.querySelector('[role=status][aria-live]')?.textContent), { timeout: 9000 });
});
await check('phone: silence is reported once, and the mic works again straight after', { mobile: true, before: androidSpeech, data: phoneData }, async (p) => {
  await p.tap('button[data-mic]');
  await p.waitForFunction(() => /could not hear/.test(document.querySelector('[role=status][aria-live]')?.textContent), { timeout: 12000 });
  await micState(p, 'idle');
  assert.ok(await p.$('[data-testid=download-hi]'), 'the built-in voice is offered');
  await p.evaluate(() => { window.__say = ['Ramesh Verma ke 40 likho']; });
  await p.tap('button[data-mic]');
  await p.waitForFunction(() => /₹40/.test(document.querySelector('[role=status][aria-live]')?.textContent), { timeout: 12000 });
});

await check('phone: a held button records through pauses, until it is let go', { mobile: true, before: androidSpeech, data: phoneData }, async (p) => {
  await p.evaluate(() => { window.__say = ['Ramesh Verma ke khate', 'mein 200 add karo']; });
  const box = await (await p.$('button[data-mic]')).boundingBox();
  await p.touchscreen.touchStart(box.x + 20, box.y + 20); await sleep(3600); // the recogniser stops after each part
  assert.equal(await card(p), '', 'it stopped while the button was held');
  await p.touchscreen.touchEnd();
  await p.waitForFunction(() => /₹200 credit/.test(document.querySelector('[role=status][aria-live]')?.textContent), { timeout: 9000 });
  assert.equal(await p.evaluate(() => window.__overlap), false);
});
await check('laptop: the built-in voice comes first; with its card closed, the browser is used, alone', { before: androidSpeech, data: phoneData }, async (p) => {
  await p.evaluate(() => { Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/153.0.0.0 Safari/537.36' }); window.__say = ['Ramesh Verma ke khate mein 200 add karo']; });
  await p.click('button[data-mic]');
  await p.waitForSelector('[data-testid=download-hi]', { timeout: 4000 });
  assert.equal(await p.evaluate(() => window.__say.length), 1, 'the browser recogniser was started');
  await p.click('[data-testid=voice-setup] button[aria-label^=Close]');
  await p.click('button[data-mic]');
  await p.waitForFunction(() => /₹200 credit/.test(document.querySelector('[role=status][aria-live]')?.textContent), { timeout: 12000 });
  assert.equal(await p.evaluate(() => window.__tracks.length), 0);
});
// ---------------- khata, privacy and safety (Round 3) ----------------
/** Downloads, WhatsApp links and printing are caught instead of happening. */
const catcher = () => {
  window.__files = []; window.__opened = []; window.__printed = 0;
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.download) fetch(this.href).then((r) => r.text()).then((text) => window.__files.push({ name: this.download, text }));
    else click.call(this);
  };
  window.open = (u) => { window.__opened.push(String(u)); return null; };
  window.print = () => { window.__printed++; window.__lastPrint = document.querySelector('#print-root')?.innerText; setTimeout(() => window.dispatchEvent(new Event('afterprint')), 50); };
};
const settingsTab = async (p) => { await p.click('[data-tab=settings]'); await sleep(80); };
const typeIn = async (p, sel, text) => { await p.click(sel, { count: 3 }); await p.keyboard.press('Backspace'); await p.type(sel, text); };
const files = (p) => p.evaluate(() => window.__files);
const setPin = async (p, pin = '4321') => { await settingsTab(p); await p.type('[data-testid=pin-new]', pin); await p.type('[data-testid=pin-again]', pin); await p.click('[data-testid=pin-save]'); await sleep(900); };
const givePin = async (p, pin = '4321') => { await p.waitForSelector('[data-testid=pin-dialog]', { timeout: 4000 }); await p.type('[data-testid=pin-input]', pin); await p.click('[data-testid=pin-ok]'); await sleep(900); };

await check('khata: UPI ID, a UPI link by voice that never changes the book, and the large-amount limit', { before: catcher }, async (p) => {
  await settingsTab(p);
  await typeIn(p, '[data-testid=upi-id]', 'not an id');
  assert.ok(await p.$eval('[data-testid=shop-save]', (e) => e.disabled), 'a wrong UPI ID was accepted');
  await typeIn(p, '[data-testid=upi-id]', 'gupta@okicici'); await typeIn(p, '[data-testid=shop-name]', 'Gupta Kirana'); await typeIn(p, '[data-testid=big-limit]', '500');
  await p.click('[data-testid=shop-save]'); await sleep(150);
  const before = JSON.stringify((await shop(p)).ledger);
  await say(p, 'Ramesh Verma ko UPI link bhejo');
  assert.match(await card(p), /UPI link for ₹120/);
  await clickText(p, '✓ Yes'); await sleep(150);
  const opened = await p.evaluate(() => window.__opened);
  assert.match(decodeURIComponent(opened[0]), /upi:\/\/pay\?pa=gupta@okicici&pn=Gupta%20Kirana&am=120\.00&cu=INR/);
  assert.equal(JSON.stringify((await shop(p)).ledger), before);
  await say(p, 'Pappu ke 600 likho'); await clickText(p, '✓ Yes');
  assert.match(await card(p), /large amount/);
  assert.equal(await owes(p, 'c5'), 0);
  const log = (await shop(p)).audit.map((a) => a.action);
  assert.ok(log.includes('settings') && log.includes('share_upi'), log.join());
});
await check('khata: the payment form records the mode, and how the entry was confirmed', { mobile: true }, async (p) => {
  await p.click('main li button'); await p.click('[data-testid=add-payment]'); await sleep(60);
  await p.type('form input[inputmode=decimal]', '70'); await p.click('[data-mode=upi]'); await clickText(p, 'Next');
  assert.match(await card(p), /₹70 paid — UPI/);
  await clickText(p, '✓ Yes');
  const e = (await shop(p)).ledger.at(-1);
  assert.deepEqual([e.delta, e.mode, e.confirmed?.by], [-70, 'upi', 'tap']);
  await say(p, 'Sharma ji ne cash mein 20 diye'); await say(p, 'haan');
  const f = (await shop(p)).ledger.at(-1);
  assert.deepEqual([f.delta, f.mode, f.confirmed?.by], [-20, 'cash', 'typed']);
  await say(p, 'Sunita Sharma ki is hafte ki entries');
  assert.match(await card(p), /this week: .*−₹20.*paid ₹20/);
});
await check('privacy: a PIN guards backups and erasing; wrong tries are logged and wait', { before: catcher }, async (p) => {
  p.on('dialog', (d) => d.accept());
  await setPin(p);
  await clickText(p, 'Back up');
  await p.waitForSelector('[data-testid=pin-dialog]');
  assert.equal((await files(p)).length, 0, 'backed up before the PIN');
  for (let i = 0; i < 5; i++) { await p.type('[data-testid=pin-input]', '1111'); await p.click('[data-testid=pin-ok]'); await sleep(700); }
  assert.match(await p.$eval('[data-testid=pin-dialog]', (e) => e.innerText), /Try again in \d+ seconds/);
  assert.ok(await p.$eval('[data-testid=pin-ok]', (e) => e.disabled));
  await clickText(p, 'Close'); await sleep(100);
  assert.equal((await files(p)).length, 0);
  assert.equal((await shop(p)).audit.filter((a) => a.action === 'pin_failed').length, 5);
  await p.click('[data-testid=start-empty]'); await clickText(p, 'Close'); await sleep(100);
  assert.ok((await shop(p)).customers.length > 0, 'erased without the PIN');
});
await check('privacy: a backup with a password, a wrong password, and restoring it', { before: catcher }, async (p) => {
  p.on('dialog', (d) => d.accept());
  await say(p, 'Pappu ke 77 likho'); await clickText(p, '✓ Yes');
  await settingsTab(p);
  await p.type('[data-testid=backup-pass]', 'chai-biscuit-9'); await clickText(p, 'Back up'); await sleep(1500);
  const [file] = await files(p);
  assert.match(file.name, /locked\.json$/);
  assert.doesNotMatch(file.text, /Pappu|ledger/, 'the backup is readable without the password');
  await say(p, 'Pappu ke 5 likho'); await clickText(p, '✓ Yes');
  const input = await p.$('input[type=file]');
  const path = `${process.env.TMPDIR ?? '/tmp'}/zubaani-test-backup-${Date.now()}.json`;
  (await import('node:fs')).writeFileSync(path, file.text);
  await input.uploadFile(path); await sleep(300);
  await p.type('[data-testid=backup-pass]', 'wrong'); await p.click('[data-testid=unseal]'); await sleep(1500);
  assert.match(await p.$eval('main', (e) => e.innerText), /Wrong password/);
  assert.equal(await owes(p, 'c5'), 82);
  await typeIn(p, '[data-testid=backup-pass]', 'chai-biscuit-9'); await p.click('[data-testid=unseal]'); await sleep(1500);
  assert.equal(await owes(p, 'c5'), 77);
  (await import('node:fs')).rmSync(path, { force: true });
});
await check('privacy: with "ask when the app opens", nothing of the book shows before the PIN', { mobile: true }, async (p) => {
  await setPin(p);
  await p.click('[data-testid=lock-on-open]'); await sleep(100);
  await p.reload({ waitUntil: 'networkidle0' }); await sleep(300);
  await p.evaluate(() => sessionStorage.clear()); await p.reload({ waitUntil: 'networkidle0' }); await sleep(300);
  const shown = await p.$eval('body', (e) => e.innerText);
  assert.doesNotMatch(shown, /Ramesh|Sharma|₹/, 'names or amounts shown while locked');
  await givePin(p);
  assert.match(await p.$eval('main', (e) => e.innerText), /Ramesh Yadav/);
});
await check('privacy: a fingerprint opens the PIN dialog (Chrome’s test authenticator)', {}, async (p) => {
  const cdp = await p.createCDPSession();
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: false, hasUserVerification: true, isUserVerified: true } });
  await setPin(p);
  await p.click('[data-testid=add-finger]'); await givePin(p); await sleep(800);
  assert.match(await p.$eval('[data-testid=lock-card]', (e) => e.innerText), /Fingerprint works too/);
  await p.click('[data-testid=pin-remove]');
  await p.waitForSelector('[data-testid=pin-finger]'); await p.click('[data-testid=pin-finger]'); await sleep(1200);
  assert.equal((await shop(p)).settings.lock, undefined, 'the fingerprint did not unlock');
});
await check('exports: the spreadsheet and the printed statement add up to the app', { before: catcher }, async (p) => {
  await say(p, 'Ramesh Verma ne UPI se 20 diye'); await clickText(p, '✓ Yes');
  await settingsTab(p);
  await p.click('[data-testid=export-csv]'); await sleep(500);
  const [csv] = await files(p);
  const d = await shop(p);
  const total = d.ledger.reduce((s, e) => s + e.delta, 0);
  assert.equal(Number(csv.text.trim().split('\r\n').at(-1).split(',')[1]), total);
  assert.match(csv.text, /Payment,,-20,upi,tap/);
  await p.select('[data-testid=export-who]', 'c2'); await p.click('[data-testid=export-pdf]'); await sleep(400);
  assert.equal(await p.evaluate(() => window.__printed), 1);
  const printed = await p.evaluate(() => window.__lastPrint);
  assert.match(printed, /Ramesh Verma[\s\S]*UPI[\s\S]*Balance now\s*₹100/);
  assert.doesNotMatch(printed, /Ramesh Yadav/);
  assert.equal(await p.$('#print-root'), null, 'the printable page stayed after printing');
  await p.click('[data-testid=activity] summary');
  assert.match(await p.$eval('[data-testid=activity]', (e) => e.innerText), /Printed a statement[\s\S]*Exported a spreadsheet/);
});

await check('learning: a nickname taught by voice finds the customer; nicknames are edited on their page', { mobile: true }, async (p) => {
  await say(p, 'Pappu ko Golu bhi kehte hain'); await clickText(p, '✓ Yes');
  await say(p, 'Golu ke 30 likho');
  assert.match(await card(p), /Pappu, “Golu” — ₹30/);
  await clickText(p, '✓ Yes');
  await p.click('[data-tab=kaam]'); await p.click('[data-tab=khata]'); await sleep(60);
  await p.evaluate(() => [...document.querySelectorAll('main li button')].find((b) => /Pappu/.test(b.innerText)).click()); await sleep(60);
  await p.click('[data-testid=edit]'); await sleep(60);
  assert.match(await p.$eval('[data-testid=nicknames]', (e) => e.innerText), /Golu/);
  await p.type('[data-testid=nick-input]', 'Verma ji'); await p.click('[data-testid=nick-add]'); await sleep(60);
  assert.match(await p.$eval('[data-testid=nicknames]', (e) => e.innerText), /already exists/, 'one nickname named two people');
  await p.click('[data-testid=nicknames] button[aria-label$=": Golu"]'); await sleep(60);
  assert.ok(!(await shop(p)).customers.find((c) => c.id === 'c5').aliases.includes('Golu'));
  assert.ok((await shop(p)).audit.filter((a) => a.action === 'alias').length >= 2);
});
await check('deliveries: skip today, a bill from the days delivered through a read-back, and a preview before sending', { mobile: true, before: catcher }, async (p) => {
  await p.click('[data-book=deliveries]'); await sleep(60);
  await p.click('[data-testid=skip]'); await sleep(60);
  assert.ok(await p.$('[data-testid=unskip]'));
  assert.equal(await p.$eval('[data-testid=due-today]', (e) => e.textContent), '0 / 1');
  await p.click('[data-testid=unskip]'); await p.click('[data-item=p2] [role=checkbox]'); await sleep(60);
  await p.click('[data-testid=edit-delivery]'); await sleep(60);
  assert.match(await p.$eval('[data-testid=d-history]', (e) => e.innerText), /✓/);
  const month = new Date().toLocaleDateString('en-CA').slice(0, 7);
  await p.select('[data-testid=bill-month]', month); await sleep(60);
  assert.match(await p.$eval('[data-testid=bill-line]', (e) => e.innerText), /Milk, .*: 1 × 1 × ₹33 = ₹33/);
  await p.click('[data-testid=bill-send]'); await sleep(60);
  assert.equal((await p.evaluate(() => window.__opened)).length, 0, 'sent without a preview');
  assert.match(await p.$eval('[data-testid=bill-preview]', (e) => e.innerText), /Anil Mehta: .*₹33/);
  await p.click('[data-testid=bill-send]'); await sleep(60);
  assert.equal((await p.evaluate(() => window.__opened)).length, 1);
  const before = await owes(p, 'c4');
  await p.click('[data-testid=bill-add]'); await sleep(120);
  assert.match(await card(p), /Anil Mehta, 607: Milk, .* = ₹33\. Add it to the khata\?/);
  assert.equal(await owes(p, 'c4'), before);
  await clickText(p, '✓ Yes');
  assert.equal(await owes(p, 'c4'), before + 33);
  await p.click('[data-testid=bill-add]'); await sleep(120);
  assert.match(await card(p), /already in the khata/);
});
await check('stock: purchases by voice, restocking with its evidence, and nothing ordered without a tap', {}, async (p) => {
  const DAY = 86400000;
  await say(p, 'Raju se 10 kg cheeni liye 450 mein');
  assert.match(await card(p), /Bought from Raju: 10 kg cheeni, ₹450\. Save it\? It goes in no customer's khata/);
  await clickText(p, '✓ Yes');
  await p.evaluate((DAY) => {
    const d = JSON.parse(localStorage.getItem('zubaani:v1'));
    d.purchases = [...d.purchases, ...[31, 21, 11].map((n) => ({ id: 'pu' + n, at: Date.now() - n * DAY, item: 'Doodh', qty: 20, unit: 'packet', cost: 600, supplierId: 's1', source: 'app' }))];
    localStorage.setItem('zubaani:v1', JSON.stringify(d));
  }, DAY);
  await p.reload({ waitUntil: 'networkidle0' });
  await say(p, 'kya mangana hai');
  assert.match(await card(p), /Due now, .*1 in all: Doodh \(20 packet\)/);
  await p.click('[data-tab=kaam]'); await sleep(80);
  const text = await p.$eval('[data-testid=stock]', (e) => e.innerText);
  assert.match(text, /Doodh · 20 packet[\s\S]*Bought 3 times in 20 days, about every 10 days\. Last bought 11 days ago/);
  assert.match(text, /Cheeni[\s\S]*Bought 1 times so far: suggestions start after 3/);
  const orders = (await shop(p)).orders.length;
  await p.click('[data-testid=restock-add]'); await sleep(60);
  assert.equal((await shop(p)).orders.length, orders + 1);
  assert.equal(await p.$('[data-testid=restock-add]'), null, 'offered twice');
  assert.deepEqual((await shop(p)).ledger.filter((e) => e.kind !== 'opening'), [], 'a purchase touched a khata');
});
await check('field test numbers: an entry is timed and counted, without names or amounts', { before: catcher }, async (p) => {
  await say(p, 'Ramesh ke 20 likho'); await say(p, 'Ramesh Verma'); await clickText(p, '✓ Yes');
  await clickText(p, 'Undo (');
  await settingsTab(p); await p.click('[data-testid=pilot] summary');
  const t = await p.$eval('[data-testid=pilot]', (e) => e.innerText);
  assert.match(t, /Entries saved\s*1/); assert.match(t, /asked again\s*100%/); assert.match(t, /corrected afterwards\s*100%/);
  await p.click('[data-testid=pilot-export]'); await sleep(300);
  const [f] = await files(p);
  assert.doesNotMatch(f.text, /Ramesh|₹|20 likho/);
});
await check('the to-do page with stock fits a small phone (320 px) in every language', { mobile: true }, async (p) => {
  await p.setViewport({ width: 320, height: 640, isMobile: true, hasTouch: true });
  await say(p, 'Raju se 10 kg cheeni liye 450 mein'); await clickText(p, '✓ Yes');
  for (const l of Object.keys(LANGS)) {
    await p.click('[data-tab=settings]'); await p.select('[data-testid=language]', l); await sleep(60);
    await p.click('[data-tab=kaam]'); await sleep(60);
    await p.evaluate(() => document.querySelectorAll('[data-testid=stock] details').forEach((d) => { d.open = true; }));
    const w = await p.evaluate(() => [...document.querySelectorAll('main, main *')].filter((e) => !['INPUT', 'TEXTAREA', 'SELECT', 'OPTION'].includes(e.tagName)).map((e) => [Math.ceil(e.getBoundingClientRect().right - innerWidth), e.tagName, e.textContent.slice(0, 40)]).sort((x, y) => y[0] - x[0])[0]);
    assert.ok(w[0] <= 0, `${l}: ${w}`);
  }
});

// ---------------- collecting money ----------------
const openCustomer = async (p, name) => { await p.click('[data-tab=kaam]'); await p.click('[data-tab=khata]'); await sleep(60); await p.evaluate((n) => [...document.querySelectorAll('main li button')].find((b) => b.innerText.includes(n)).click(), name); await sleep(80); };
await check('customer page: WhatsApp and UPI are at the top, on screen without scrolling, in every language (320 px)', { mobile: true }, async (p) => {
  await p.setViewport({ width: 320, height: 640, isMobile: true, hasTouch: true });
  for (const l of Object.keys(LANGS)) {
    await p.click('[data-tab=settings]'); await p.select('[data-testid=language]', l); await sleep(60);
    await openCustomer(p, 'Anil Mehta');
    const box = await p.evaluate(() => ['top-whatsapp', 'top-upi', 'edit'].map((id) => { const r = document.querySelector(`[data-testid=${id}]`).getBoundingClientRect(); return [r.top, r.bottom, r.left, r.right]; }));
    if (l === 'en') assert.match(await p.$eval('main', (e) => e.innerText), /\nHistory\n/, 'the History heading');
    const main = await p.$eval('main', (e) => e.scrollTop);
    assert.equal(main, 0);
    for (const [top, bottom, left, right] of box) assert.ok(top >= 0 && bottom < 260 && left >= 0 && right <= 320, `${l}: ${box}`);
    const w = await p.evaluate(() => [...document.querySelectorAll('main, main *')].filter((e) => !['INPUT', 'TEXTAREA', 'SELECT', 'OPTION'].includes(e.tagName)).map((e) => Math.ceil(e.getBoundingClientRect().right - innerWidth)).sort((x, y) => y - x)[0]);
    assert.ok(w <= 0, `${l}: ${w}px too wide`);
  }
});
await check('customer page: the top WhatsApp button sends the statement to the customer’s own number; UPI shows a QR code', { mobile: true, before: catcher }, async (p) => {
  await openCustomer(p, 'Anil Mehta');
  await p.click('[data-testid=edit]'); await sleep(60);
  await p.type('[data-testid=c-phone]', '12345'); await sleep(40);
  assert.ok(await p.$eval('form button.btn-main', (e) => e.disabled), 'a wrong number was accepted');
  await p.click('[data-testid=c-phone]', { count: 3 }); await p.type('[data-testid=c-phone]', '98765 43210'); await clickText(p, 'Save'); await sleep(80);
  await p.click('[data-testid=top-whatsapp]'); await sleep(80);
  assert.match(await card(p), /Send Anil Mehta's statement on WhatsApp\?/);
  await clickText(p, '✓ Yes'); await sleep(100);
  assert.match((await p.evaluate(() => window.__opened))[0], /^https:\/\/wa\.me\/919876543210\?text=/);
  await p.click('[data-testid=top-upi]'); await sleep(80);
  assert.match(await p.$eval('[data-testid=upi-sheet]', (e) => e.innerText), /First add your UPI ID/);
  await p.click('[data-testid=upi-sheet] button[aria-label^=Close]');
  await settingsTab(p); await typeIn(p, '[data-testid=upi-id]', 'gupta@okicici'); await p.click('[data-testid=shop-save]'); await sleep(100);
  await openCustomer(p, 'Anil Mehta'); await p.click('[data-testid=top-upi]'); await sleep(100);
  assert.ok(await p.$('[data-testid=upi-qr] path'));
  assert.match(await p.$eval('[data-testid=upi-sheet]', (e) => e.innerText), /Scan to pay ₹1,250[\s\S]*gupta@okicici[\s\S]*do not change the khata/);
  await typeIn(p, '[data-testid=upi-amount]', '500'); await sleep(60);
  assert.match(await p.$eval('[data-testid=upi-qr]', (e) => e.getAttribute('aria-label')), /₹500/);
  assert.equal(await owes(p, 'c4'), 1250);
});
await check('collect: today’s numbers, who owes and for how long, and reminders one chat at a time after one preview', { before: catcher }, async (p) => {
  await say(p, 'Ramesh Verma ne UPI se 20 diye'); await clickText(p, '✓ Yes');
  await say(p, 'Pappu ke 30 likho'); await clickText(p, '✓ Yes');
  const today = await p.$eval('[data-testid=today]', (e) => e.innerText);
  assert.match(today, /\+₹30[\s\S]*−₹20[\s\S]*UPI ₹20[\s\S]*Collect ₹2,280 from 5 people/);
  await p.click('[data-testid=go-collect]'); await sleep(80);
  assert.match(await p.$eval('[data-testid=collect]', (e) => e.innerText), /₹2,280[\s\S]*owed by 5 people/);
  await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('zubaani:v1')); d.customers.find((c) => c.id === 'c3').phone = '9812345678'; localStorage.setItem('zubaani:v1', JSON.stringify(d)); });
  await p.reload({ waitUntil: 'networkidle0' }); await say(p, 'vasooli list'); await sleep(100);
  assert.match(await card(p), /5 people owe ₹2,280/);
  assert.equal(await p.$eval('[data-book=collect]', (e) => e.getAttribute('aria-selected')), 'true');
  await p.click('[data-pick=c3]'); await p.click('[data-pick=c5]');
  await p.click('[data-testid=remind]'); await sleep(60);
  assert.match(await p.$eval('[data-testid=remind-preview]', (e) => e.innerText), /Remind 2 people, ₹590 in all\?[\s\S]*Pappu · ₹30 · no number/);
  assert.equal((await p.evaluate(() => window.__opened)).length, 0, 'sent before the preview');
  await p.click('[data-testid=remind-start]'); await sleep(60);
  await p.click('[data-testid=remind-open]'); await sleep(60);
  await p.click('[data-testid=remind-open]'); await sleep(60);
  const opened = await p.evaluate(() => window.__opened);
  assert.equal(opened.length, 2);
  assert.match(opened.find((u) => u.includes('919812345678')), /wa\.me\/919812345678\?text=.*560/);
  assert.match(opened.find((u) => u.startsWith('https://wa.me/?text=')), /Pappu/);
  assert.match(await p.$eval('[data-testid=remind-queue]', (e) => e.innerText), /All sent/);
  assert.equal((await shop(p)).audit.filter((a) => a.action === 'share_reminder').length, 2);
  await say(p, 'aaj ka hisaab');
  assert.match(await card(p), /^Today: credit ₹30, entries: 1\. Collected ₹20: UPI ₹20\./);
});
await check('a printed statement carries a UPI QR code for what is owed', { before: catcher }, async (p) => {
  await settingsTab(p); await typeIn(p, '[data-testid=upi-id]', 'gupta@okicici'); await p.click('[data-testid=shop-save]'); await sleep(100);
  await p.select('[data-testid=export-who]', 'c4'); await p.click('[data-testid=export-pdf]'); await sleep(300);
  const printed = await p.evaluate(() => window.__lastPrint);
  assert.match(printed, /Anil Mehta[\s\S]*Scan with any UPI app to pay ₹1,250/);
});
await check('the collect page fits a small phone (320 px) in every language', { mobile: true }, async (p) => {
  await p.setViewport({ width: 320, height: 640, isMobile: true, hasTouch: true });
  for (const l of Object.keys(LANGS)) {
    await p.click('[data-tab=settings]'); await p.select('[data-testid=language]', l); await sleep(60);
    await p.click('[data-tab=khata]'); await p.click('[data-book=collect]'); await sleep(60);
    await p.click('[data-pick=c4]'); await p.click('[data-testid=remind]'); await sleep(40);
    const w = await p.evaluate(() => [...document.querySelectorAll('main, main *')].filter((e) => !['INPUT', 'TEXTAREA', 'SELECT', 'OPTION', 'PRE'].includes(e.tagName)).map((e) => [Math.ceil(e.getBoundingClientRect().right - innerWidth), e.tagName, e.textContent.slice(0, 40)]).sort((x, y) => y[0] - x[0])[0]);
    assert.ok(w[0] <= 0, `${l}: ${w}`);
    await p.click('[data-pick=c4]'); await p.click('[data-book=customers]');
  }
});

await check('works offline after the first visit', {}, async (p) => {
  await p.evaluate(() => navigator.serviceWorker.ready); await p.reload({ waitUntil: 'networkidle0' }); await sleep(800);
  await p.setOfflineMode(true);
  await p.reload({ waitUntil: 'domcontentloaded' }); await p.waitForSelector('textarea', { timeout: 5000 });
  await say(p, 'Pappu ke 50 likho'); await clickText(p, '✓ Yes');
  assert.equal(await owes(p, 'c5'), 50);
});


// ---------- Round 3 ----------
await check('festivals: coming ones are shown with why each item is suggested; nothing is ordered until tapped', { mobile: true, before: () => { const t = Date.parse('2027-10-15T10:00:00+05:30'); Date.now = () => t; } }, async (p) => {
  await p.click('[data-tab=kaam]'); await sleep(150);
  const text = await p.$eval('[data-testid=festivals]', (e) => e.innerText);
  assert.match(text, /Diwali/); assert.match(text, /in 14 days/); assert.match(text, /General seasonal suggestion/); assert.match(text, /DoPT O\.M\. 16\.07\.2026/);
  const first = await p.$eval('[data-festival=diwali] li .font-medium', (e) => e.innerText);
  assert.ok(!((await shop(p))?.orders ?? []).some((o) => o.item === first && o.status === 'open'), 'ordered before the tap');
  await p.click('[data-festival=diwali] [data-testid=fest-add]'); await sleep(120);
  assert.equal((await shop(p)).orders.filter((o) => o.item === first && o.status === 'open').length, 1);
  assert.match(await p.$eval('[data-festival=diwali]', (e) => e.innerText), /On the order list/);
  await p.click('[data-festival=diwali] [data-testid=fest-hide]'); await sleep(120);
  assert.equal(await p.$('[data-festival=diwali]'), null);
  await p.reload({ waitUntil: 'networkidle0' }); await p.click('[data-tab=kaam]'); await sleep(150);
  assert.equal(await p.$('[data-festival=diwali]'), null, 'a hidden festival came back');
});
await check('a credit with items: the form adds item rows, the khata shows the breakdown, the type and the balance after', { mobile: true }, async (p) => {
  await clickText(p, 'Pappu'); await p.click('[data-testid=add-credit]'); await sleep(80);
  await p.click('[data-testid=add-item]'); await p.click('[data-testid=add-item]');
  const names = await p.$$('[data-testid=item-name]'), amts = await p.$$('[data-testid=item-amount]');
  await names[0].type('Doodh'); await amts[0].type('100'); await names[1].type('Bread'); await amts[1].type('50');
  await p.click('form button.btn-main'); await sleep(200);
  assert.match(await card(p), /₹150 credit — Doodh ₹100 \+ Bread ₹50/);
  await clickText(p, 'Yes'); await sleep(300);
  const row = await p.$eval('[data-testid=entry]', (e) => e.innerText);
  assert.match(row, /Credit/); assert.match(row, /Doodh\s+₹100/); assert.match(row, /Bread\s+₹50/); assert.match(row, /Balance after/);
  assert.match(await p.$eval('[data-testid=totals]', (e) => e.innerText), /Credit given/);
});
await browser.close();
server?.kill();
console.log(`\n${pass} passed, ${fail} failed`);
if (problems.length) console.log(`Errors in the browser console:\n  ${[...new Set(problems)].join('\n  ')}`);
process.exit(fail || problems.length ? 1 : 0);
