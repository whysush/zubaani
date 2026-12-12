// Language front end: works out which language a sentence is in, then rewrites
// it into the canonical Hinglish tokens that interpret.ts understands.
import { asciiDigits, hasIndic, norm, splitWords, token, Token, tokenize, toRoman } from '../text';
import { isUnsupportedScript, Lang, langInfo, LANGS } from './langs';
import { calendarWords } from './calendar';
import { PackLang, PACKS } from './packs';
import { spell } from './rbnf';
import { apart, bones, sounds } from '../indianEnglish';

/** Spelling-insensitive key for a native word: no joiners, no nukta, one form per letter. */
export function nkey(s: string): string {
  return s.normalize('NFC').toLowerCase()
    .replace(/([ണനരലള])്‍/g, (_, c: string) => ({ 'ണ': 'ൺ', 'ന': 'ൻ', 'ര': 'ർ', 'ല': 'ൽ', 'ള': 'ൾ' }[c]!))
    .replace(/[​-‍﻿़়਼઼଼಼ً-ْٰ]/g, '')
    .replace(/अॅ/g, 'ॲ').replace(/[ي]/g, 'ی').replace(/ك/g, 'ک').replace(/ه/g, 'ہ')
    .replace(/[।॥]/g, '');
}

// Roman spellings of southern number words (the northern ones come out of toRoman()).
const ROMAN_NUM: Partial<Record<PackLang, string>> = {
  te: '1 okati|2 rendu|3 moodu|4 nalugu|5 aidu|6 aaru|7 edu|8 enimidi|9 tommidi|10 padi|15 padihenu|20 iravai|25 pathika|30 muppai|40 nalabhai|40 nalabai|50 yabhai|50 yabai|60 aravai|70 debbai|80 enabhai|80 enabai|90 tombhai|90 tombai',
  ta: '1 onnu|1 ondru|2 rendu|2 irandu|3 moonu|3 moondru|4 naalu|4 naangu|5 anju|5 ainthu|6 aaru|7 ezhu|8 ettu|9 ombathu|10 pathu|10 paththu|20 irubathu|30 muppathu|40 naarpathu|50 aimbathu|50 ambathu|60 arubathu|70 ezhubathu|80 enbathu|90 thonnooru',
  kn: '1 ondu|2 eradu|3 mooru|4 naalku|5 aidu|6 aaru|7 elu|8 entu|9 ombattu|10 hattu|20 ippattu|30 moovattu|40 nalavattu|50 aivattu|60 aravattu|70 eppattu|80 embattu|90 tombattu',
  ml: '1 onnu|2 randu|3 moonnu|4 naalu|5 anchu|5 anju|6 aaru|7 ezhu|8 ettu|9 ombathu|10 pathu|20 irupathu|30 muppathu|40 naalpathu|50 ambathu|50 anpathu|60 arupathu|70 ezhupathu|80 enpathu|90 thonnooru',
};

interface Compiled {
  native: Map<string, string[]>;   // native phrase → canonical tokens
  roman: Map<string, string[]>;    // norm()ed roman phrase → canonical tokens
  num: Map<string, number>;        // joined native number phrase → value
  romanNum: Map<string, number>;
  maxWords: number;
  /** The same numbers by sound, for spellings the speech model makes up; sounds shared by two numbers are left out. */
  numSound?: Map<string, number>;
  near?: { s: string; canon: string[] }[];
  /** Tamil and Malayalam fuse 10,000 and above into one word: thousands prefix, then the rest. */
  fused?: { head: Map<string, number>; tail: Map<string, number> };
}
const cache = new Map<PackLang, Compiled>();

export function compilePack(l: PackLang): Compiled {
  const hit = cache.get(l);
  if (hit) return hit;
  const c: Compiled = { native: new Map(), roman: new Map(), num: new Map(), romanNum: new Map(), maxWords: 1 };
  for (const line of PACKS[l].words.trim().split('\n')) {
    const [canon, list] = line.split(' = ');
    for (const w of list.split(',').map((x) => x.trim()).filter(Boolean)) {
      const words = splitWords(w);
      c.maxWords = Math.max(c.maxWords, words.length);
      if (hasIndic(w)) { const k = words.map(nkey).join(' '); if (!c.native.has(k)) c.native.set(k, canon.split(' ')); }
      else { const k = words.map((x) => norm(x.toLowerCase())).join(' '); if (!c.roman.has(k)) c.roman.set(k, canon.split(' ')); }
    }
  }
  // month and weekday names come from the platform's own locale data
  for (const [w, canon] of calendarWords(langInfo(l).bcp47)) { const k = nkey(w); if (hasIndic(w) && !c.native.has(k)) c.native.set(k, [canon]); }
  for (const form of ['numbering', 'cardinal'] as const) {
    for (let n = 0; n <= 9999; n++) {
      const k = nkey(spell(l, n, form)).replace(/\s/g, '');
      if (!c.num.has(k)) c.num.set(k, n);
    }
  }
  if (l === 'ta' || l === 'ml') {
    const key = (n: number) => nkey(spell(l, n)).replace(/\s/g, '');
    const common = (ws: string[]) => { let k = 0; while (ws.every((w) => k < w.length && w[k] === ws[0][k])) k++; return ws[0].slice(0, k); };
    const prefix = (k: number) => common([100, 200, 11, 50, 4].map((r) => key(k * 1000 + r)));
    c.fused = { head: new Map(), tail: new Map() };
    for (let k = 10; k < 100; k++) { c.num.set(key(k * 1000), k * 1000); c.fused.head.set(prefix(k), k * 1000); }
    const one = prefix(1).length;
    for (let r = 1; r < 1000; r++) { c.fused.tail.set(key(1000 + r).slice(one), r); c.fused.tail.set(key(r), r); }
  }
  for (const [w, n] of Object.entries(PACKS[l].alt ?? {})) c.num.set(nkey(w).replace(/\s/g, ''), n);
  // a bare "hundred" / "thousand" is a multiplier, so that "two hundred" still works
  for (const [k, v] of c.native) if (['sau', 'hazaar', 'lakh', 'crore'].includes(v[0])) c.num.delete(k);
  if (ROMAN_NUM[l]) {
    for (const p of ROMAN_NUM[l]!.split('|')) { const [n, w] = p.split(' '); c.romanNum.set(norm(w), +n); }
  } else if (l !== 'ur') {
    const clash = new Set<string>();
    for (let n = 1; n < 100; n++) {
      const k = norm(toRoman(spell(l, n)));
      if (c.romanNum.has(k)) clash.add(k);
      c.romanNum.set(k, n);
    }
    clash.forEach((k) => c.romanNum.delete(k));
  }
  cache.set(l, c);
  return c;
}

const HINDI_MARKERS = new Set(`
  ke ka ki ko ne se mein me hai hain kar karo diye diya likho likh jama baaki baki khata khaate khate hisaab hisab
  yaad dilana bhejna bhejo wale wala ji kal aaj shaam subah baje tak nahi haan theek sahi kitna kitne dikhao band aur bhi
  rupaye udhaar udhar dedh dhai saade paune sau hazaar wapas pichhli lagao laga mangana khatam roz poore
`.split(/\s+/).filter(Boolean).map(norm));

const MARATHI = new Set('आहे आहेत लिहा लिही दिले दिला दिली आणि किती पाठवा पाठव उद्या परवा नाही नको होय हो करा द्या झाले झाला वाजता पर्यंत रुपयांचे संपले संपला आठवण दाखवा खात्यात रद्द बरोबर चूक सोडा नाव रक्कम मागवा दोन पाच सहा दहा पन्नास शंभर दीडशे अडीचशे'.split(' ').map(nkey));
const HINDI_DEV = new Set('के का की को ने में है हैं करो दो दिए दिये दिया लिखो नहीं हाँ हां कितना और से खाते भेजो दिखाओ सही ठीक बाकी'.split(' ').map(nkey));

const ENGLISH = new Set(['remind', 'the', 'to', 'for', 'my', 'from', 'of', 'and', 'at', 'on', 'about', 'tomorrow', 'today', 'every', 'show', 'what']);

export interface Detected { lang: Lang; unsupported: boolean }

/**
 * Which language is this? The script decides where it can. Devanagari is Hindi or
 * Marathi by its small words. Roman text is Hinglish or English, unless the shop's
 * own language is set and the sentence uses its words ("Ramesh ki 50 rupayalu rayi").
 * `hint` is the language of a conversation already under way ("haan", "sari", "ho").
 */
export function detectLang(text: string, preferred: Lang = 'hi', hint?: Lang): Detected {
  if (isUnsupportedScript(text)) return { lang: hint ?? preferred, unsupported: true };
  const counts = LANGS.filter((l) => l.script && l.code !== 'mr')
    .map((l) => ({ code: l.code, n: (text.match(new RegExp(l.script!.source, 'g')) ?? []).length }))
    .sort((a, b) => b.n - a.n);
  if (counts[0].n > 0) {
    if (counts[0].code !== 'hi') return { lang: counts[0].code, unsupported: false };
    const words = splitWords(text).map(nkey);
    const mr = words.filter((w) => MARATHI.has(w) || /.(च्या|ला|चे|चा|ची|ांना|ांनी)$/.test(w)).length;
    const hi = words.filter((w) => HINDI_DEV.has(w)).length;
    if (mr !== hi) return { lang: mr > hi ? 'mr' : 'hi', unsupported: false };
    return { lang: (hint ?? preferred) === 'mr' ? 'mr' : 'hi', unsupported: false };
  }
  const toks = tokenize(text);
  const own = [hint, preferred].find((l): l is PackLang => !!l && l in PACKS);
  // "me" is also English: "remind me to …" is not Hindi
  const english = toks.some((t) => ENGLISH.has(t.raw));
  const hindi = toks.filter((t) => HINDI_MARKERS.has(t.n) && !(english && (t.raw === 'me' || t.raw === 'ha')));
  if (own) {
    const c = compilePack(own);
    const mine = toks.filter((t, i) => !HINDI_MARKERS.has(t.n) &&
      (c.roman.has(t.n) || (i + 1 < toks.length && c.roman.has(`${t.n} ${toks[i + 1].n}`))));
    if (mine.length && mine.length >= hindi.filter((t) => !c.roman.has(t.n)).length) return { lang: own, unsupported: false };
  }
  return { lang: hindi.length ? 'hi' : 'en', unsupported: false };
}

/** 2350 → 2 hazaar 3 sau 50, so it composes with "saade", "lakh" and so on. */
function numberParts(n: number): string[] {
  const out: string[] = [];
  if (n >= 1000) { out.push(String(Math.floor(n / 1000)), 'hazaar'); n %= 1000; }
  if (n >= 100) { out.push(String(Math.floor(n / 100)), 'sau'); n %= 100; }
  if (n || !out.length) out.push(String(n));
  return out;
}

/**
 * Rewrite a sentence into canonical tokens. Every token keeps the original word in
 * `src`, so names, items and reminders are still shown the way they were said.
 * `nameScore` says how well a word matches a known customer or supplier (0…1).
 */
export function canonTokens(text: string, lang: Lang, nameScore: (w: string) => number = () => 0): Token[] {
  if (!(lang in PACKS)) return tokenize(text);
  const l = lang as PackLang;
  const pack = compilePack(l);
  // Malayalam also glues what follows onto "lakh"
  const words = splitWords(l === 'ml' ? text.replace(/(ലക്ഷത്തി|കോടി)(?=\p{L})/gu, '$1 ') : text);
  const out: Token[] = [];
  const emit = (canon: string[], src: string, isNum = false) =>
    canon.forEach((c, k) => out.push(token(c, k ? '' : src, out.length, isNum || undefined)));

  for (let i = 0; i < words.length;) {
    const w = words[i];
    if (/^[\d₹]/.test(w)) { emit([w.toLowerCase()], w); i++; continue; }
    const native = hasIndic(w);
    const keyOf = (x: string) => (native ? nkey(x) : norm(x.toLowerCase()));

    // a word that is exactly a known name stays a name
    if (w.length >= 3 && nameScore(w) >= 0.99) { emit([romanOf(w)], w); i++; continue; }

    // "ten thousand five hundred": after a number, "thousand" multiplies it and
    // must not start a new number ("thousand five hundred" = 1500)
    const mult = native ? pack.native.get(nkey(w)) : undefined;
    if (mult && ['sau', 'hazaar', 'lakh', 'crore'].includes(mult[0]) && /^\d/.test(out[out.length - 1]?.raw ?? '')) {
      emit(mult, w, true); i++; continue;
    }

    // numbers, longest phrase first ("రెండు వేల ఐదు వందలు" = 2500)
    let matched = false;
    for (let len = Math.min(native ? 8 : 1, words.length - i); len >= 1 && !matched; len--) {
      const phrase = words.slice(i, i + len);
      const key = native ? phrase.map(nkey).join('') : keyOf(w);
      const v = native ? lookupNumber(pack, key) : pack.romanNum.get(key);
      if (v === undefined) continue;
      // "নয়" is both "nine" and "is not": a phrase like "ঠিক নয়" is in the word list
      if (len === 1 && pack.native.has(key) && !isMoneyOrUnit(words[i + 1], pack)) continue;
      emit(numberParts(v), phrase.join(' '), true);
      i += len; matched = true;
    }
    for (let len = native ? Math.min(6, words.length - i) : 0; len >= 1 && !matched; len--) {
      const phrase = words.slice(i, i + len);
      if (phrase.some((x) => !hasIndic(x) || pack.native.has(nkey(x))) || nameScore(w) >= 0.7) continue;
      // "आठवण" (a reminder) sounds like 58: only beside another number or before "rupees"
      if (!isMoneyOrUnit(words[i + len], pack) && !/^\d|^(?:sau|hazaar)$/.test(out[out.length - 1]?.raw ?? '')) continue;
      const v = numberBySound(pack, phrase.map(nkey).join(''));
      if (v === undefined) continue;
      emit(numberParts(v), phrase.join(' '), true);
      i += len; matched = true;
    }
    if (matched) continue;

    // vocabulary, longest phrase first
    for (let len = Math.min(pack.maxWords, words.length - i); len >= 1 && !matched; len--) {
      const phrase = words.slice(i, i + len);
      const canon = (native ? pack.native : pack.roman).get(phrase.map(keyOf).join(' '));
      if (!canon) continue;
      // "மணிக்கு" is "o'clock" only after a number; otherwise it is "to Mani"
      if (canon[0] === 'baje' && !/^\d/.test(out[out.length - 1]?.raw ?? '')) continue;
      emit(canon, phrase.join(' '));
      i += len; matched = true;
    }
    if (matched) continue;

    // a name with a case ending ("రమేష్‌కి", "রমেশের", "ரமேஷுக்கு")
    const s = native ? stripSuffix(w, l, pack, nameScore) : null;
    const near = native && i > 0 && out.some((t) => /^\d/.test(t.raw)) && nameScore(w) < 0.7 && !(s && nameScore(s.stem) >= 0.7) ? nearWord(pack, w) : undefined;
    if (near) { emit(near, w); i++; continue; }
    if (s) {
      if (s.canon) emit(s.canon, w); else out.push({ ...token(romanOf(s.stem), s.stem, out.length), orig: w });
      out.push(token(s.marker, '', out.length));
    } else {
      for (const t of tokenize(w)) out.push({ ...t, i: out.length });
    }
    i++;
  }
  return out;
}

const romanOf = (w: string) => toRoman(asciiDigits(w)).toLowerCase().replace(/[^a-z0-9]/g, '');

function isMoneyOrUnit(next: string | undefined, pack: Compiled): boolean {
  const c = next && pack.native.get(nkey(next));
  return !!c && ['rupaye', 'sau', 'hazaar', 'lakh', 'crore', 'baje', 'packet', 'kilo', 'litre', 'bottle'].includes(c[0]);
}

/** "ఇరవయ్" for "ఇరవై": not spelt like any number, but sounds like exactly one. */
function numberBySound(pack: Compiled, key: string): number | undefined {
  if (!pack.numSound) {
    const m = new Map<string, number>(), clash = new Set<string>();
    for (const [k, n] of pack.num) { if (!hasIndic(k)) continue; const s = numberSound(k); if (m.has(s) && m.get(s) !== n) clash.add(s); m.set(s, n); }
    clash.forEach((s) => m.delete(s));
    pack.numSound = m;
  }
  const s = numberSound(key);
  return s.length > 4 ? pack.numSound.get(s) : undefined;
}
const numberSound = (k: string) => sounds(toRoman(k)).replace(/[iey]+/g, 'i').replace(/[uov]+/g, 'u').replace(/[aA]+/g, 'a').replace(/m/g, 'n').replace(/(.)\1+/g, '$1').replace(/[aiu]$/, '');

/** A verb or other listed word with its ending cut off or one sound wrong: "ಸೇರಿಸ" = "ಸೇರಿಸಿ". */
function nearWord(pack: Compiled, w: string): string[] | undefined {
  pack.near ??= [...pack.native].filter(([k, v]) => !k.includes(' ') && k.length > 3 && !['ke', 'ko', 'se', 'ne', 'hai', 'mein', 'nahi', 'haan', 'baje', 'aur', 'khaate', 'khata'].includes(v[0])).map(([k, canon]) => ({ s: sounds(toRoman(k)), canon })).filter((x) => x.s.length > 4);
  const s = sounds(toRoman(w));
  if (s.length < 4) return undefined;
  // only vowels may differ, or the last consonant be missing: "will give" and "gave" are often one consonant apart
  const b = bones(s);
  let best = 9, canon: string[] | undefined;
  for (const x of pack.near) if (x.s[0] === s[0] && (bones(x.s) === b || (b.length > 2 && bones(x.s).slice(0, -1) === b)) && Math.abs(x.s.length - s.length) < 3) { const d = apart(s, x.s); if (d < best) { best = d; canon = x.canon; } }
  return best <= 0.13 * s.length ? canon : undefined;
}

function lookupNumber(pack: Compiled, key: string): number | undefined {
  const v = pack.num.get(key);
  if (v !== undefined || !pack.fused) return v;
  for (let i = key.length - 1; i >= 4; i--) {
    const head = pack.fused.head.get(key.slice(0, i));
    const tail = head === undefined ? undefined : pack.fused.tail.get(key.slice(i));
    if (tail !== undefined) return head! + tail;
  }
  return undefined;
}

interface Strip { stem: string; marker: string; canon?: string[] }
function stripSuffix(w: string, l: PackLang, pack: Compiled, nameScore: (x: string) => number): Strip | null {
  const clean = w.normalize('NFC').replace(/[​-‍]/g, '');
  const whole = nameScore(w);
  let best: Strip | null = null;
  let bestScore = whole;
  let fallback: Strip | null = null;
  for (const [ending, repl, marker] of PACKS[l].suffixes) {
    if (!clean.endsWith(ending)) continue;
    const stem = clean.slice(0, -ending.length) + repl;
    if ([...stem].length < 2) continue;
    const canon = pack.native.get(nkey(stem));
    const score = nameScore(stem);
    if (canon && canon[0] !== 'baje' && whole < 0.7 && score < 0.85) return { stem, marker, canon };
    if (score > bestScore && score >= 0.7) { best = { stem, marker }; bestScore = score; }
    // nobody known: only trust longer endings, so "ಮೋಹನ" does not become "ಮೋಹ"
    if (!fallback && [...ending].length >= 2) fallback = { stem, marker };
  }
  return best ?? (whole >= 0.7 ? null : fallback);
}
