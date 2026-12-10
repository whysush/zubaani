// Opening an account in one sentence:
//   "a504 florence building mein mishra ji rehte hai unka naya khata kholo aur 300rs add karo"
//   → Mishra ji, flat A-504, Florence Building, ₹300
// Nothing is created here. The engine reads everything back first.
import { findNumbers, NumberSpan } from './numbers';
import { hasIndic, norm, titleCase, tokenize, Token } from './text';

const set = (s: string) => new Set(s.split(/\s+/).filter(Boolean).map(norm));

export interface NewAccount { name?: string; flat?: string; building?: string; place?: string; landmark?: string; nick?: string }

const NEW = set('naya naye nayi nya new');
const ACC = set('khata khaata khate khaate account');
const CUST = set('customer customers grahak graahak client');
const OPEN = set('kholo khol kholdo kholdena kholna kholni kholiye kholke khulwao open opening opened create start shuru banao bana banado banana banaiye make register');
const ADD = set('add jodo jod joddo daalo dalo daal dal register create');
const LIVES = set('rehta rehte rehti rahta rahte rahti rehtaa rahata rahate rahati lives live living stays stay staying resides');
/** "Open a new bank account" is an errand, not a customer. */
const ERRAND = set('bank email gmail facebook instagram whatsapp upi paytm google demat pan gst wholesale online website');
const REFUSE = set('mat nahi nahin not dont never');

const HONOR = set('ji jee saab sahab saheb sir madam bhai bhaiya bhabhi didi uncle aunty auntie chacha kaka dada garu avaru anna akka');
const MR = set('mr mrs ms miss dr shri shree smt mister');

const BUILDING = set('building bldg tower towers apartment apartments residency residence heights society complex enclave plaza mansion bhavan bhawan niwas nivas villa villas chawl court arcade palace block wing imarat');
const AREA = set('road street gali galli lane nagar colony sector chowk bazaar bazar market marg mohalla layout phase area');
const NUMBERED = set('sector phase block wing lane gali galli street road');
const FLAT = set('flat house makaan makan room ghar ghr');
const NICK = set('nickname nicknames nick urf alias');
const NEAR_AFTER = set('paas pas samne saamne peeche pichhe bagal');
const NEAR_BEFORE = new Set(['near', 'opposite', 'opp', 'behind', 'beside']);
const MONEY = set('rupaye rupay rupe rupee rupees rupiya rupae rs inr bucks');
const IN = set('mein me main par pe');

/** Words that are never (part of) a name: pronouns, commands and describing words. */
export const NOT_A_NAME = set(`
  unka unke unki unko unhe unhone uska uske uski usko usne inka inke inki inko iska iske iski isko apna apne apni
  unaka unake unaki unako unase unse usaka usake usaki usako usane usase usse inaka inake inaki isaka isake isaki isako isane isase apana apane apani
  his her hers him he she they them their theirs its this that these those who whose whom which someone somebody
  naya naye nayi nya new kholo khol kholdo kholdena kholna kholni kholiye open opening opened create created start shuru banao bana banado banana banaiye make
  register customer customers grahak graahak client person banda bande bandi aadmi admi log wala wale wali jo jinka jinke jiska jiske
  rehta rehte rehti rahta rahte rahti rahata rahate rahati lives live living stays stay staying resides with added adding along saath sath named called naam name
  amount opening balance initial starting shuruaat address pata number no
`);

/** "a504", "A-504" and "504" in one form: A-504. */
export const tidyFlat = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^([A-Z]+)(\d)/, '$1-$2').replace(/^(\d+)([A-Z])$/, '$1$2');
export const isFlatCode = (raw: string) => /^[a-z]{1,2}\d{1,4}$/.test(raw) && !/^(?:rs|no)\d/.test(raw);

export interface Trigger { open: boolean; fresh: boolean; lives: boolean }

/** Does this ask for an account to be opened? `fresh`: clearly a new one. */
export function accountTrigger(tokens: Token[]): Trigger | null {
  const n = tokens.map((t) => t.n);
  const any = (s: Set<string>) => n.some((x) => s.has(x));
  if (n.some((x) => ERRAND.has(x))) return null;
  const near = (i: number, s: Set<string>) => s.has(n[i + 1] ?? '') || s.has(n[i + 2] ?? '');
  const fresh = n.some((x, i) => NEW.has(x) && (near(i, ACC) || near(i, CUST)))
    || n.some((x, i) => ADD.has(x) && (CUST.has(n[i + 1] ?? '') || (n[i + 1] === 'a' && CUST.has(n[i + 2] ?? ''))))
    || n.some((x, i) => CUST.has(x) && ADD.has(n[i + 1] ?? ''));
  const open = any(OPEN) && any(ACC);
  const lives = any(LIVES);
  return fresh || open || lives ? { fresh, open, lives } : null;
}
export const refusesAccount = (tokens: Token[]) => tokens.some((t, i) => REFUSE.has(t.n) || (t.raw === 't' && tokens[i - 1]?.raw === 'don'));

export interface AccountParts { account: NewAccount; amounts: NumberSpan[]; paid: boolean }

const BREAK = ',';

/**
 * Take a sentence apart. `segments` are its pieces between commas and "aur";
 * `stop` says whether a word is an ordinary command or filler word.
 */
export function parseAccount(segments: Token[][], stop: (n: string) => boolean): AccountParts {
  const toks: Token[] = [];
  segments.forEach((s, k) => {
    if (k) toks.push({ raw: BREAK, n: BREAK, src: '', i: toks.length });
    s.forEach((t) => toks.push({ ...t, i: toks.length }));
  });
  const used = new Set<number>();
  const n = (i: number) => toks[i]?.n ?? '';
  const raw = (i: number) => toks[i]?.raw ?? '';
  const isMoney = (i: number) => MONEY.has(n(i)) || raw(i) === '₹';
  const take = (from: number, to: number) => { for (let k = from; k < to; k++) used.add(k); };
  const word = (i: number) => i >= 0 && i < toks.length && !used.has(i) && !!toks[i].src && raw(i) !== BREAK && !/^[\d₹]/.test(raw(i)) &&
    !isFlatCode(raw(i)) && !stop(n(i)) && !NOT_A_NAME.has(n(i)) && !HONOR.has(n(i)) && !MR.has(n(i)) && !ACC.has(n(i)) && !BUILDING.has(n(i)) && !AREA.has(n(i)) && !NEAR_BEFORE.has(raw(i)) && !NEAR_AFTER.has(n(i));
  const before = (i: number, max: number) => { let k = i; while (i - k < max && word(k - 1)) k--; return k; };
  const after = (i: number, max: number) => { let k = i; while (k - i < max && word(k)) k++; return k; };
  const say = (from: number, to: number) => titleCase(toks.slice(from, to).map((t) => (hasIndic(t.src) ? t.src : t.raw)).filter(Boolean).join(' '));
  const a: NewAccount = {};

  // flat: "a504", "flat 204", "flat no A 204", "504 number"
  for (let i = 0; i < toks.length && !a.flat; i++) {
    if (isFlatCode(raw(i)) && !isMoney(i + 1)) { a.flat = tidyFlat(raw(i)); take(FLAT.has(n(i - 1)) ? i - 1 : i, i + 1); break; }
    let k = i;
    if (FLAT.has(n(k))) {
      k++;
      while (['no', 'number', 'num', 'ka', 'is'].includes(raw(k))) k++;
      const wing = /^[a-z]$/.test(raw(k)) && /^\d{1,4}$/.test(raw(k + 1)) ? raw(k++) : '';
      if (/^\d{1,5}[a-z]?$/.test(raw(k)) && !isMoney(k + 1)) { a.flat = tidyFlat(wing + raw(k)); take(i, k + 1); break; }
      // "ghar chhe sau saat": the number said in words
      const said = !wing ? findNumbers(toks, used).find((x) => x.start === k && x.hasWords && x.value >= 1 && x.value < 100000 && !isMoney(x.end)) : undefined;
      if (said) { a.flat = String(said.value); take(i, said.end); break; }
    }
    // "B 504 Florence building": a lone letter, then a number that is not money
    if (/^[a-z]$/.test(raw(i)) && /^\d{3,4}$/.test(raw(i + 1)) && !isMoney(i + 2) && (raw(i) !== 'a' || /^A$/.test(toks[i].src))) { a.flat = tidyFlat(raw(i) + raw(i + 1)); take(i, i + 2); break; }
    if (/^\d{3,4}$/.test(raw(i)) && !isMoney(i - 1) && !isMoney(i + 1) && (['number', 'no'].includes(raw(i + 1)) || BUILDING.has(n(i + 1)) || BUILDING.has(n(i + 2)))) { a.flat = raw(i); take(i, i + 1); break; }
  }

  // the nickname: "nickname Pappu", "nick name Pappu", "urf Pappu"
  for (let i = 0; i < toks.length && !a.nick; i++) {
    const two = n(i) === 'nick' && n(i + 1) === 'name';
    if (!NICK.has(n(i)) && !two) continue;
    let from = i + (two ? 2 : 1);
    while (['is', 'hai', 'ka', 'se', 'he', ':'].includes(raw(from))) from++;
    const to = after(from, 2);
    if (to > from) { a.nick = say(from, to); take(i, to); }
  }

  // landmark: "near Shiv Mandir", "Shiv Mandir ke paas"
  for (let i = 0; i < toks.length && !a.landmark; i++) {
    if (NEAR_BEFORE.has(raw(i))) {
      let from = i + 1;
      while (['the', 'to', 'of'].includes(raw(from))) from++;
      let to = after(from, 3);
      if (AREA.has(n(to)) || BUILDING.has(n(to))) to++;
      if (to > from) { a.landmark = say(from, to); take(i, to); }
    } else if (NEAR_AFTER.has(n(i)) && ['ke', 'ki'].includes(n(i - 1))) {
      const from = before(i - 1, 3);
      if (from < i - 1) { a.landmark = say(from, i - 1); take(from, i + 1); }
    }
  }

  // "Florence building", "building Florence", "Station Road", "Sector 12"
  const named = (words: Set<string>, max: number): string | undefined => {
    for (let i = 0; i < toks.length; i++) {
      if (used.has(i) || !words.has(n(i))) continue;
      let from = before(i, max), to = i + 1;
      // "Suresh Gupta Florence building": leave the first words for the person, unless the name stands elsewhere
      const run = before(i, 5);
      const elsewhere = toks.some((_, k) => HONOR.has(n(k)) || MR.has(n(k)) || ['for', 'named', 'called', 'naam', 'name'].includes(raw(k)));
      if (from < i && run === from && i - from >= 2 && !elsewhere && !toks.some((_, k) => (k < run || k > i) && word(k))) from = i - 1;
      else if (i - run > max) from = Math.max(from, i - 1);
      if (NUMBERED.has(n(to - 1)) && /^(?:\d{1,3}|[a-z])$/.test(raw(to)) && !isMoney(to + 1) && raw(to) !== 'a') to++;
      if (from === i && to === i + 1) {
        while (['ka', 'is', 'named', 'called', 'naam', 'name'].includes(raw(to))) to++;
        const end = after(to, 2);
        if (end > to && !HONOR.has(n(end))) { const s = say(to, end); take(i, end); return s; }
        continue;
      }
      const s = say(from, to);
      take(from, to);
      return s;
    }
    return undefined;
  };
  a.building = named(BUILDING, 2);
  a.place = named(AREA, 2);

  // the name, from the surest sign to the weakest
  const honor = (end: number) => (HONOR.has(n(end)) ? end + 1 : end);
  const full = (from: number, to: number) => {
    const end = honor(to);
    const title = MR.has(n(from - 1)) ? say(from - 1, from) + ' ' : '';
    const h = end > to && (!hasIndic(toks[to].src) || toks[to].src === 'जी') ? ' ' + (hasIndic(toks[to].src) ? toks[to].src : raw(to)) : '';
    take(title ? from - 1 : from, end);
    return title + say(from, to) + h;
  };
  const tries: (() => [number, number] | null)[] = [
    () => pick((i) => (['named', 'called', 'naam', 'name'].includes(raw(i)) ? skipThen(i + 1, ['is', 'hai', 'ka', 'ke']) : null)),
    () => pick((i) => (MR.has(n(i)) ? [i + 1, after(i + 1, 3)] : null)),
    () => pick((i) => (HONOR.has(n(i)) ? [before(i, 3), i] : null)),
    () => pick((i) => (raw(i) === 'for' ? [i + 1, after(i + 1, 3)] : null)),
    () => pick((i) => (CUST.has(n(i)) ? skipThen(i + 1, ['ka', 'naam', 'named', 'jodo', 'add', 'karo', 'banao']) : null)),
    () => pick((i) => (['ka', 'ke', 'ki', 'ko', 'ne', 's'].includes(n(i)) || ACC.has(n(i)) ? [before(i, 3), i] : null)),
    () => pick((i) => (LIVES.has(n(i)) ? [before(['who', 'jo'].includes(raw(i - 1)) ? i - 1 : i, 3), ['who', 'jo'].includes(raw(i - 1)) ? i - 1 : i] : null)),
    () => pick((i) => (word(i) && !IN.has(n(after(i, 3))) && !['in', 'at', 'on'].includes(raw(i - 1)) ? [i, after(i, 3)] : null)),
  ];
  function pick(f: (i: number) => [number, number] | null): [number, number] | null {
    for (let i = 0; i < toks.length; i++) { const r = f(i); if (r && r[1] > r[0] && r[0] >= 0) return r; }
    return null;
  }
  function skipThen(i: number, skip: string[]): [number, number] {
    while (skip.includes(raw(i))) i++;
    return [i, after(i, 3)];
  }
  for (const t of tries) {
    const r = t();
    if (r) { a.name = full(r[0], r[1]); break; }
  }

  // what is left next to "mein"/"in"/"on", or after the flat, is where they live
  for (let i = 0; i < toks.length; i++) {
    if (!word(i) || word(i - 1)) continue;
    const to = after(i, 3);
    const prev = raw(i - 1);
    const here = ['in', 'at', 'on'].includes(prev) || IN.has(n(to)) || (!!a.flat && i > 0 && (used.has(i - 1) || prev === BREAK));
    if (!here) continue;
    if (!a.building && prev !== 'on') { a.building = say(i, to); take(i, to); }
    else if (!a.place) { a.place = say(i, to); take(i, to); }
  }

  // "300 udhaar ke saath" means "with", not sixty
  toks.forEach((_, i) => { if (['saath', 'sath'].includes(raw(i)) && n(i - 1) === 'ke' && !isMoney(i + 1)) used.add(i); });
  const spans = findNumbers(toks, used).filter((x) => x.value > 0 && !(x.hasWords && !x.hasMultiplier && x.value < 10 && !isMoney(x.end)));
  const marked = spans.filter((x) => isMoney(x.end) || isMoney(x.start - 1));
  return { account: a, amounts: marked.length ? marked : spans, paid: toks.some((t) => ['jama', 'paid', 'advance'].map(norm).includes(t.n)) };
}

export const hasAddress = (a: NewAccount) => !!(a.flat || a.building || a.place || a.landmark);

/**
 * A name box that got the address too ("Ramesh ghar 607", dictated with the keyboard's mic):
 * the name, the address and a nickname, each in its own place. Undefined when there is nothing to move.
 */
export function splitNameBox(text: string): NewAccount | undefined {
  if (!/\d|\b(?:flat|ghar|house|room|nickname|nick|urf)\b/i.test(text)) return undefined;
  const { account } = parseAccount(text.split(',').map(tokenize), () => false);
  if (!account.name || (!hasAddress(account) && !account.nick)) return undefined;
  return account;
}
