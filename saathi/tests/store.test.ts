import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { connect } from 'node:net';
import { once } from 'node:events';
import { existsSync } from 'node:fs';

// a tiny localStorage, filled with a damaged book before the store loads
const mem = new Map<string, string>([['saathi:v1', '{"customers":[{"id":"x"']]);
let full = false;
(globalThis as unknown as { localStorage: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => { if (full) throw new Error('QuotaExceededError'); mem.set(k, v); },
};
const { store, parseShop } = await import('../src/store');
const { statementText } = await import('../src/statement');
const { seedData } = await import('../src/core/seed');
const { balanceOf } = await import('../src/core/ledger');

test('a damaged book is kept aside, never overwritten', () => {
  assert.ok([...mem].some(([k, v]) => k.startsWith('saathi:v1:unreadable:') && v.startsWith('{"customers"')));
});
test('a failed save is reported', () => {
  full = true; store.startEmpty();
  assert.equal(store.saveFailed(), true);
  full = false; store.reset();
  assert.equal(store.saveFailed(), false);
});
test('backup and restore give back the same book; bad files change nothing', () => {
  const json = store.exportJson();
  store.startEmpty();
  assert.equal(store.get().customers.length, 0);
  for (const bad of ['', 'null', '[]', '{}', '{"customers":[],"ledger":{}}', '{"customers":[],"ledger":[{"id":"e","ts":1,"customerId":"ghost","delta":5}]}', '{"customers":[{"id":"a","name":"A","aliases":[]}],"ledger":[{"id":"e","ts":1,"customerId":"a","delta":"5"}]}']) {
    assert.equal(store.importJson(bad), false, bad);
  }
  assert.equal(store.get().customers.length, 0);
  assert.equal(store.importJson(json), true);
  // the same book, plus one line in the activity log saying that it was restored
  const back = JSON.parse(store.exportJson()), before = JSON.parse(json);
  assert.equal(back.audit.at(-1).action, 'restore');
  back.audit.pop();
  assert.deepEqual(back, before);
});
test('data saved by the first version still opens, with new settings filled in', () => {
  const old = JSON.parse(JSON.stringify(seedData()));
  delete old.settings.lang;
  assert.equal(parseShop(JSON.stringify(old))?.settings.lang, 'hi');
  old.settings.lang = 'klingon';
  assert.equal(parseShop(JSON.stringify(old))?.settings.lang, 'hi');
});
test('undo adds a reversal once, and never twice', () => {
  store.reset();
  store.apply([{ type: 'ledger', entry: { id: 'u1', ts: 1, customerId: 'c5', kind: 'credit', delta: 50, source: 'app' } }]);
  store.undoIds(['u1'], 'app'); store.undoIds(['u1'], 'app');
  assert.equal(balanceOf(store.get().ledger, 'c5'), 0);
  assert.equal(store.get().ledger.filter((e) => e.reversesId === 'u1').length, 1);
});
test('a statement always adds up, even with more entries than it lists', () => {
  const d = seedData();
  for (let i = 0; i < 25; i++) d.ledger.push({ id: 'm' + i, ts: Date.now(), customerId: 'c5', kind: 'credit', delta: 10.25, source: 'app' });
  for (const lang of ['hi', 'te', 'ur'] as const) {
    const nums = (statementText(d, 'c5', lang).match(/[+−]?₹[\d,.]+/g) ?? []).map((x) => Number(x.replace('−', '-').replace(/[₹,+]/g, '')));
    const total = nums.pop()!;
    assert.equal(Math.round(nums.reduce((a, b) => a + b, 0) * 100) / 100, total);
    assert.equal(total, 256.25);
  }
});

test('server: survives bad requests and never leaves its folder', { skip: !existsSync('dist/index.html') && 'run "npm run build" first' }, async () => {
  const port = 3900 + Math.floor(Math.random() * 90);
  const p = spawn('node', ['server/server.mjs'], { env: { ...process.env, PORT: String(port), WISPR_API_KEY: '' } });
  await once(p.stdout, 'data');
  const raw = (line: string) => new Promise<string>((res) => {
    const s = connect(port, '127.0.0.1', () => s.write(`${line} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`));
    let out = ''; s.on('data', (d) => (out += d)); s.on('close', () => res(out)); s.on('error', () => res(out));
  });
  try {
    for (const path of ['/%E0%A4%A', '//', '/%00', '/..%2f..%2f..%2f..%2fetc%2fpasswd', '/../package.json', '/%2e%2e/package.json', '/..\\package.json', '/?%', 'http://[', '/' + 'a'.repeat(5000)]) {
      const r = await raw(`GET ${path}`);
      assert.ok(!/root:|"devDependencies"/.test(r), path);
      assert.equal(p.exitCode, null, `crashed on ${path}`);
    }
    const base = `http://127.0.0.1:${port}`;
    assert.equal((await fetch(base)).status, 200);
    assert.equal((await fetch(base + '/some/page')).status, 200);
    assert.equal((await fetch(base + '/missing.js')).status, 404);
    assert.equal((await fetch(base + '/api/nope')).status, 404);
    assert.equal((await fetch(base, { method: 'DELETE' })).status, 405);
    assert.equal((await fetch(base + '/api/transcribe', { method: 'POST', body: '{' })).status, 501);
    const many = await Promise.all(Array.from({ length: 300 }, () => fetch(base).then((r) => r.status)));
    assert.ok(many.every((s) => s === 200));
  } finally { p.kill(); }
});

test('editing a customer keeps their entries, and old nicknames stop pointing at them', async () => {
  store.importJson(JSON.stringify(seedData()));
  const { matchCustomer } = await import('../src/core/match');
  store.editCustomer('c2', { name: 'Ramesh Verma', flat: 'B-701', building: 'Sai Residency', place: undefined, landmark: undefined });
  let c = store.get().customers.find((x) => x.id === 'c2')!;
  assert.equal(c.building, 'Sai Residency');
  assert.ok(!c.aliases.includes('604') && c.aliases.includes('Verma ji'));
  assert.equal(matchCustomer('604', store.get().customers).status, 'unknown');
  assert.equal(balanceOf(store.get().ledger, 'c2'), 120);
  store.editCustomer('c3', { name: 'Kavita Rao', flat: '302', building: undefined, place: undefined, landmark: undefined });
  c = store.get().customers.find((x) => x.id === 'c3')!;
  assert.deepEqual([c.callName, c.aliases], [undefined, []]);
  assert.equal(parseShop(store.exportJson())?.customers.find((x) => x.id === 'c2')?.building, 'Sai Residency');
});
test('a backup with a broken address is refused', () => {
  const d = JSON.parse(JSON.stringify(seedData()));
  d.customers[0].building = { x: 1 };
  assert.equal(parseShop(JSON.stringify(d)), null);
});

test('a repeating to-do comes back; ticking, editing and clearing lose nothing else', () => {
  store.reset();
  const due = new Date(); due.setHours(9, 0, 0, 0);
  store.apply([{ type: 'task', task: { id: 'rep', kind: 'reminder', text: 'Open shop', dueAt: due.getTime(), hasTime: true, repeat: 'daily', createdAt: 1, status: 'open', source: 'app' } }]);
  store.setTask('rep', 'done');
  let tasks = store.get().tasks;
  assert.equal(tasks.find((t) => t.id === 'rep')!.status, 'open');
  assert.ok(tasks.find((t) => t.id === 'rep')!.dueAt! > Date.now());
  assert.equal(tasks.filter((t) => t.status === 'done' && t.text === 'Open shop').length, 1);
  store.editTask('rep', { text: 'Open the shop', dueAt: undefined, hasTime: false, repeat: undefined, urgent: true });
  store.clearDone();
  tasks = store.get().tasks;
  // the sample book has to-dos of its own: look only at this one and its ticked copy
  assert.deepEqual(tasks.filter((t) => t.status !== 'cancelled' && /^Open/.test(t.text)).map((t) => [t.text, t.urgent]), [['Open the shop', true]]);
  assert.ok(tasks.filter((t) => !/^Open/.test(t.text)).every((t) => t.status === 'open'), 'clearing finished to-dos loses nothing else');
  store.apply([{ type: 'todo', list: 'task', id: 'rep', change: { status: 'done' } }]);
  assert.equal(store.get().tasks.find((t) => t.id === 'rep')!.status, 'done');
});

test('snoozing a daily 8:00 to-do moves only today; the next one is at 8:00 again, with a fresh checklist', () => {
  store.reset();
  const eight = new Date(); eight.setHours(8, 0, 0, 0);
  store.apply([{ type: 'task', task: { id: 'sn', kind: 'reminder', text: 'Open', dueAt: eight.getTime(), hasTime: true, repeat: 'daily', steps: [{ id: 'a', text: 'lights', done: false }], createdAt: 1, status: 'open', source: 'app' } }]);
  store.toggleStep('sn', 'a');
  store.snooze('sn', eight.getTime() + 90 * 60000);
  store.apply([{ type: 'todo', list: 'task', id: 'sn', change: { dueAt: eight.getTime() + 150 * 60000, hasTime: true } }]); // and again by voice
  store.setTask('sn', 'done');
  const t = store.get().tasks.find((x) => x.id === 'sn')!;
  assert.deepEqual([new Date(t.dueAt!).getHours(), new Date(t.dueAt!).getMinutes(), t.anchor, t.steps![0].done], [8, 0, undefined, false]);
  assert.ok(t.dueAt! > Date.now());
});
test('undoing a collected payment puts its to-do back; changing the text or customer drops the amount', () => {
  store.reset();
  store.apply([
    { type: 'task', task: { id: 'co', kind: 'reminder', text: 'Pappu se 500 lene hain', customerId: 'c5', collect: 500, createdAt: 1, status: 'open', source: 'app' } },
    { type: 'ledger', entry: { id: 'pay', ts: 1, customerId: 'c5', kind: 'payment', delta: -500, source: 'app', todoId: 'co' } },
    { type: 'todo', list: 'task', id: 'co', change: { status: 'done' } },
  ]);
  const t = () => store.get().tasks.find((x) => x.id === 'co')!;
  assert.equal(t().status, 'done');
  store.undoIds(['pay'], 'app');
  assert.deepEqual([t().status, balanceOf(store.get().ledger, 'c5')], ['open', 0]);
  store.editTask('co', { notes: 'evening' });
  assert.equal(t().collect, 500);
  store.editTask('co', { customerId: 'c3' });
  assert.equal(t().collect, undefined);
});
test('a damaged to-do never makes the book unreadable', () => {
  const d = JSON.parse(JSON.stringify(seedData()));
  d.tasks = [null, 5, { id: 'ok', kind: 'reminder', text: 'fine', status: 'open', createdAt: 1, source: 'app', tags: 'x', steps: [{}, { id: 's', text: 'y', done: true }], days: ['a', 3, 9], every: -2, notes: {}, collect: 'lots' }];
  const s = parseShop(JSON.stringify(d));
  assert.equal(s?.customers.length, 5);
  assert.deepEqual(s?.tasks.map((t) => [t.text, t.tags, t.steps?.length, t.days, t.every, t.notes, t.collect]), [['fine', undefined, 1, [3], undefined, undefined, undefined]]);
});
test('one card is saved once: the same key twice is refused, a new card or a reversal is not', async () => {
  const { makeCtx, talk } = await import('./helpers');
  store.reset();
  const ctx = makeCtx('en');
  const r = talk(ctx, 'Pappu 200 udhaar', 'yes');
  const e = r.effects.find((x) => x.type === 'ledger')!;
  assert.ok(e.type === 'ledger' && e.entry.key, 'a confirmed entry carries its card key');
  const before = balanceOf(store.get().ledger, 'c5');
  store.apply(r.effects);
  store.apply(r.effects.map((x) => (x.type === 'ledger' ? { ...x, entry: { ...x.entry, id: 'again' } } : x)));
  assert.equal(balanceOf(store.get().ledger, 'c5'), before + 200, 'saved once, not twice');
  store.reverseEntry(e.type === 'ledger' ? e.entry.id : '', 'app');
  assert.equal(balanceOf(store.get().ledger, 'c5'), before, 'the reversal is not taken for a repeat');
  const two = talk(makeCtx('en'), 'Pappu 200 udhaar', 'yes');
  const k2 = two.effects.find((x) => x.type === 'ledger');
  assert.ok(k2?.type === 'ledger' && e.type === 'ledger' && k2.entry.key !== e.entry.key, 'a second card has its own key');
});
test('the errands of older samples are dropped from a saved book; the same words from the owner stay', () => {
  const d = seedData(), task = (id: string, text: string) => ({ id, kind: 'reminder' as const, text, createdAt: 1, status: 'open' as const, source: 'app' as const });
  d.tasks = [task('t31', 'Pay electricity bill'), task('t32', 'Call supplier about rates'), task('tmj3k9x0abc', 'Pay electricity bill')];
  assert.equal(store.importJson(JSON.stringify(d)), true);
  assert.deepEqual(store.get().tasks.map((t) => t.id), ['tmj3k9x0abc']);
});

test('a saved sample of another trade never shows again, even once relabelled tiffin; the owner’s own book is left alone', async () => {
  const { execFileSync } = await import('node:child_process');
  const open = (mode: string, trade: string, name: string) => JSON.parse(execFileSync(process.execPath, ['--import', 'tsx', '-e', `
    (async () => {
    const { demoShop } = await import('./saathi/src/core/demo.ts'); const { seedData } = await import('./saathi/src/core/seed.ts');
    const old = demoShop('laundry', seedData().settings); old.profile = { ...old.profile, trade: '${trade}', name: '${name}' };
    const m = new Map([['saathi:mode', '${mode}'], ['saathi:${mode === 'sample' ? 'sample' : 'v1'}', JSON.stringify(old)]]);
    globalThis.localStorage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
    const { store } = await import('./saathi/src/store.ts'); const s = store.get();
    console.log(JSON.stringify([s.profile?.name, s.customers.length, s.subscriptions.length]));
    })();`], { encoding: 'utf8' }).trim().split('\n').pop()!);
  for (const t of ['laundry', 'tiffin']) assert.deepEqual(open('sample', t, 'Sai Laundry & Dry Clean'), ['Annapurna Tiffin Services', 7, 9], t);
  assert.equal(open('sample', 'tiffin', 'Renamed')[0], 'Annapurna Tiffin Services');
  assert.deepEqual(open('own', 'tiffin', 'My Kitchen').slice(0, 2), ['My Kitchen', 10]);
});
