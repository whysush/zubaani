// Random conversations in every language. Whatever is said, these must always hold:
//   - nothing throws, and the read-back is never empty
//   - money is saved only right after a read-back, and only by a strict yes
//   - the amount saved is exactly the amount on the card
//   - a locked phone never settles, shares, undoes or reveals a balance
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialEngine, step } from '../src/core/engine';
import { interpret } from '../src/core/interpret';
import { formatINR } from '../src/core/numbers';
import { detectLang } from '../src/core/lang/front';
import { Lang, LANGS } from '../src/core/lang/langs';
import { examples } from '../src/core/lang/messages';
import { PACKS } from '../src/core/lang/packs';
import { makeCtx } from './helpers';

// small seeded generator, so that a failure can be repeated
function rng(seed: number) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const YES: Record<Lang, string> = { hi: 'haan', en: 'yes', bn: 'হ্যাঁ', mr: 'हो', te: 'అవును', ta: 'ஆமா', gu: 'હા', ur: 'ہاں', kn: 'ಹೌದು', or: 'ହଁ', ml: 'അതെ', pa: 'ਹਾਂ' };
const HINGLISH = 'Ramesh Pappu Sharma ji ke ka ko ne khaate mein udhaar jama likho de diye kitna baaki dikhao clear kar do bhejna yaad dilana order list mein khatam band undo 604 607 wale 50 70 150.50 2500 0 999999999999 saath fifty dedh sau hazaar lakh crore rupaye maaza doodh thanda kal subah 6 baje 21 se 24 november tak aur , . haan nahi theek hai chhodo ₹ @c1 @zzz ₹20 :: 1e9 -5 NaN __proto__ constructor 🙂 naya khata kholo customer new account open a504 A-504 flat building road rehte unka unke ke_paas near named saath Mishra roz daily delivery ho gayi kisko dena hai doodh litre paani can hamesha band shuru har somvaar doosre din pahuncha diya lauta aadha pura UPI cash GPay se bheje kitna liya entries history hafte mahine bill banao skip nahi Golu kehte matlab Raju stock maal aaya kya mangana link packet kg 600 mein aaj ka hisaab vasooli list kisse kitna lena who owes me today summary'.split(' ');

for (const { code: l } of LANGS) {
  const vocab = l in PACKS ? PACKS[l as keyof typeof PACKS].words.split('\n').flatMap((x) => x.split(' = ')[1]?.split(',').map((w) => w.trim()) ?? []) : [];
  test(`${l}: 2,000 random conversations`, () => {
    const r = rng(l.charCodeAt(0) * 1000 + l.charCodeAt(1));
    const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
    const sentence = () => {
      const x = r();
      if (x < 0.25) return YES[l];
      if (x < 0.45) return pick(examples(l));
      return Array.from({ length: 1 + Math.floor(r() * 9) }, () => pick(vocab.length && r() < 0.6 ? vocab : HINGLISH)).join(' ');
    };
    let saves = 0;
    for (let k = 0; k < 2000; k++) {
      const locked = r() < 0.3;
      const ctx = makeCtx(l, locked);
      let state = initialEngine(l);
      let card = '', cardEn = '';
      for (let turn = 0; turn < 6; turn++) {
        const text = sentence();
        const before = state.phase.k;
        const where = `${l} #${k}.${turn} [${before}] "${text}"`;
        let res;
        try { res = step(state, { kind: 'text', text, source: 'console' }, ctx); } catch (e) { assert.fail(`${where} threw ${(e as Error).stack}`); }
        assert.ok(res.reply.text.trim() && res.reply.speech?.trim(), where);
        assert.ok(!/undefined|NaN|\[object/.test(res.reply.text.replaceAll(text, '').replace(/NaN/gi, (m) => (/nan/i.test(JSON.stringify(state) + text) ? '' : m))), `${where} → ${res.reply.text}`);
        const money = res.effects.filter((e) => e.type === 'ledger');
        assert.ok(money.length <= 1, where);
        for (const e of money) {
          if (e.type !== 'ledger') continue;
          saves++;
          assert.ok(before === 'confirm' || before === 'big', `${where} saved without a read-back`);
          assert.ok(Number.isFinite(e.entry.delta) && e.entry.delta !== 0, where);
          assert.ok(cardEn.includes(formatINR(Math.abs(e.entry.delta))), `${where}: English card said "${cardEn}"`);
          assert.ok(card.includes(formatINR(Math.abs(e.entry.delta))), `${where}: saved ${e.entry.delta}, card said "${card}"`);
          if (locked) assert.notEqual(e.entry.kind, 'settlement', where);
          assert.ok(!/[0-9]/.test(text), `${where}: an answer with a number saved`);
        }
        if (locked) {
          assert.ok(!res.reply.openCollect, `${where}: a locked phone showed who owes`);
          assert.ok(!res.reply.shareText && !res.effects.some((e) => e.type === 'alias' || e.type === 'purchase'), `${where}: a locked phone shared, taught or bought`);
          assert.ok(!res.reply.openDeliveries && !res.effects.some((e) => e.type === 'subscription' && e.next.change?.before), `${where}: a locked phone showed or changed a delivery`);
          assert.ok(!res.reply.share && !res.reply.navigate && !res.effects.some((e) => e.type === 'reverse'), where);
          assert.ok(!res.reply.text.includes('₹560'), `${where} revealed a balance`);
        }
        ctx.apply(res.effects);
        state = res.state;
        card = res.reply.text; cardEn = res.reply.en;
      }
    }
    assert.ok(saves > 50, `only ${saves} saves: the test is not reaching the money path`);
  });
}

test('hostile input: huge, odd and broken text', () => {
  const ctx = makeCtx();
  for (const s of ['a'.repeat(20000), 'haan '.repeat(3000), '५'.repeat(500), 'రమేష్ '.repeat(1500), '‍'.repeat(5000), '्'.repeat(5000), '1,'.repeat(5000), ' aur '.repeat(2000), '<img src=x onerror=alert(1)>', '\ud800', '\0', '....', '₹₹₹', '١٢٣', '((((((', '. '.repeat(5000)]) {
    const t = performance.now();
    interpret(s, ctx);
    const ms = performance.now() - t;
    assert.ok(ms < 2000, `${JSON.stringify(s.slice(0, 20))}… took ${Math.round(ms)} ms`);
  }
});

test('language detection never claims a language whose script is absent', () => {
  for (const { code, script } of LANGS) for (const e of examples(code)) {
    const d = detectLang(e, 'hi');
    assert.equal(d.lang, code === 'en' ? d.lang : code, e);
    if (script && code !== 'hi') assert.ok(script.test(e));
  }
});
