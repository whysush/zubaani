// What a tiffin owner says, and what it changes. One sentence can touch the plan, the kitchen count, the delivery list
// and the dues at once; the card shows those effects before the yes. A date, a meal or a price that was not said is
// asked for, or shown on the card, never decided silently. Anything that is not about meals returns null and goes to
// the khata and to-do engine.
import { pausedOn } from './deliveries';
import { askFor } from './dash';
import { daysFor, dietSplit, dietText, onDays } from './diet';
import { alsoSaid, dietIn, FASTFOOD, noDiet, NOFOOD, specialDays, startIntake } from './intake';
import { Chip, Effect, EngineState, Reply, Result } from './engine';
import { commonName, figures } from './intent';
import { bestScore } from './match';
import { findCustomerByName, shopTokens } from './interpret';
import { balanceOf, newId } from './ledger';
import { formatINR } from './numbers';
import { titleCase, Token } from './text';
import { menuRates, ratesSaid } from './menu';
import { ask, done, say, WorkCtx, yesNo } from './work';
import { addDays, applyMeal, backlogOf, boardOf, countOf, DAY, dateText, dayStart, daysText, dayWords, earnedIn, FOREVER, itemFor, livePlans, Meal, MEAL_NAME, mealOf, MealRow, MEALS, mealsBetween, monthOf, pendingDues, planState, qtyOf, regulars, ROAD, STAGE } from './tiffin';
import { bothFacts, moneyFirst, notYet, pastIn, pastTotals } from './tiffinGuard';
import { mendWords, stranger, SURNAMES } from './tiffinMend';
import { Customer, Source, Subscription } from './types';

/** One spelling for long vowels: "chaahiye", "chahiye"; "pyaaz", "pyaz". */
const ENGLISH = /^(?:week|need|sweet|free|food|cook|good|keep|noon|three|school|room|feel)/;
export const plain = (x: string) => ` ${x.toLowerCase().replace(/[^\p{L}\p{M}\d@': ]+/gu, ' ').split(/\s+/).filter(Boolean).map((w) => (ENGLISH.test(w) ? w : w.replace(/aa+/g, 'a').replace(/ee+/g, 'i').replace(/oo+/g, 'u'))).join(' ')} `;

const LUNCH = /\b(?:lunch\w*|lanch\w*|lonch|dopa?har\w*|jevan)\b/, DINNER = /\b(?:din+er\w*|dinar|supper|tonight|(?:rat|sham) wal\w*|rat ka|rat ke|rat ki|sham ka|sham ke|sham ki)\b/, BREAK = /\b(?:breakfast|brekfast|nast?ha\w*|nashta|nast[ae])\b/;
export const MEAL_WORDS: Record<Meal, RegExp> = { lunch: LUNCH, dinner: DINNER, breakfast: BREAK };
const FOOD = /\b(?:food|tif+[ie]n\w*|tipin|dab+[ae]|dab+on|khan[ae]|meals?|thali\w*)\b/;
const PLAN = /\b(?:subscription\w*|sabs?kr\w*|subskr\w*|plan\w*|mess)\b/;
const DELIVER = /\b(?:deliver\w*|dili?[vb]\w*|deli[vb]\w*|pahun?ch\w*|pohu?n?ch\w*|paucha\w*)\b/;
const NO = /\b(?:nahi|nahin|nai|mat|not|no|never|didn't|didnt|don't|dont|doesn't|doesnt|won't|wont|bina|without)\b/;
const ALL = /\b(?:sab|sabhi|sabka|sabke|sabko|sabki|all|everyone|every one|sar[aei]|pur[aei] (?:list|lunch|dinner))\b/;
const EXCEPT = /\b(?:chhod\w*|chod\w*|except|siva\w*|siwa\w*|alava|alawa|but not)\b|\b(?:bas|sirf|only|just)\b.*\b(?:r[ae]h gay\w*|bach\w*|left|remaining)\b/;
const HOWMANY = /\b(?:kitn\w*|how many|how much|total|ginti|count)\b/, WHO = /\b(?:kis\w*|kin\w*|kaun ?\w*|who|whom|whose|which)\b/;
const MONEY = /\b(?:pais[ae]|rupa\w*|rupe\w*|rs|payment\w*|baki|udhar\w*|due|dues|owe\w*|kama\w*|earn\w*|revenue|income|collection|bill|hisab|amount|balance|vasul\w*|pending)\b/;
const PAUSE = /\b(?:paus\w*|pos|pauz|rok\w*|ruk\w*|skip\w*|hold|chh?ut+i\w*|bahar|ghar (?:pe|par|me|mein) nah?i\w*|gaon|gav|ga[uo]nv|vacation|holiday|out of (?:town|station)|away|travel\w*|trip|leave|band|off|cancel\w*|stop\w*|(?:mat|nahi|nahin|nai) (?:\w+ )?(?:bhej\w*|ban\w*|den\w*|do|dijiye|lag\w*|chahiy?e\w*|le\w*|kha\w*|aye\w*|aeg\w*|karna)|rehne (?:do|de|dena|dijiye)|(?:don't|dont|do not|won't|wont|not|doesn't|doesnt) (?:\w+ )?(?:send|make|need|want|come|eat|take|have|cook)\w*|no (?:lunch|dinner|tiffin|food|meal))\b/;
const RESUME = /\b(?:chalu|shuru|resum\w*|restart|start\w*|wapas|vapas|vapis|phir se|fir se|dobara|lauta?\w*|back|unpause)\b/;
const FORGOOD = /\b(?:hamesha|permanent\w*|for ?ever|for good|puri tarah|(?:plan|subscription) (?:band|khatam|cancel|end|stop)\w*|(?:cancel|end|stop|close) (?:[\w']+ ){0,3}(?:plan|subscription)|(?:chhod|chod) (?:rah\w*|diy\w*|di)|leaving for good)\b/;
export const WEEKDAYS: [RegExp, number][] = [
  [/\b(?:sundays?|ravi[vw]a\w*|it[vw]a\w*)\b/, 0], [/\b(?:mondays?|mande|sombar|som[vw]a\w*)\b/, 1], [/\b(?:tuesdays?|mangal\w*)\b/, 2], [/\b(?:wednesdays?|budh\w*)\b/, 3],
  [/\b(?:thursdays?|guru[vw]a\w*|brihaspati\w*)\b/, 4], [/\b(?:fridays?|shuk\w*|jum+a)\b/, 5], [/\b(?:saturdays?|shani\w*)\b/, 6]];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'ma[iy]', 'ju?n', 'ju?l', 'aug', 'sep', 'o[ck]t', 'no[vw]', 'de[cs]|dis'];
const NUMDAY = '(?:din|dino|dinon|days?|divas|roj)';

/** What is taken out of, or put into, a person's food. */
const FOODS: [RegExp, string][] = [
  [/\b(?:pya[zj]\w*|onions?|kanda)\b/, 'onion'], [/\b(?:la[hs]+[su]*n\w*|lehsun|garlic)\b/, 'garlic'], [/\b(?:mirch\w*|spicy|spice|tikh\w*|chilli)\b/, 'spicy'], [/\b(?:namak|salt)\b/, 'salt'], [/\b(?:tel|oil|oily)\b/, 'oil'],
  [/\b(?:rice|cha[vw]al|bhat)\b/, 'rice'], [/\b(?:roti\w*|chapati\w*|phulk\w*)\b/, 'roti'], [/\b(?:dahi|curd)\b/, 'curd'], [/\b(?:chini|sugar|mitha|sweet)\b/, 'sugar'], [/\b(?:an?d[ae]|eggs?)\b/, 'egg'],
  [/\b(?:panir|paneer)\b/, 'paneer'], [/\b(?:aloo|alu|potato\w*)\b/, 'potato'], [/\b(?:baingan|brinjal)\b/, 'brinjal'], [/\b(?:mungphali|peanuts?|nuts?)\b/, 'peanut'], [/\b(?:dal|lentils?)\b/, 'dal'], [/\b(?:salad|achar|pickle)\b/, 'salad'], [/\b(?:dudh|milk)\b/, 'milk']];
function prefsIn(t: string): string[] {
  const out: string[] = [];
  if (/\b(?:sugar free|diabet\w*)\b/.test(t)) out.push('sugar free');
  for (const [re, what] of FOODS) {
    const m = re.exec(t); if (!m) continue;
    // only its own part of the sentence: "roti zyada dena aur pyaaz nahi"
    const near = `${t.slice(Math.max(0, m.index - 14), m.index).split(/ (?:aur|and|par|but) /).pop()}${m[0]}${t.slice(m.index + m[0].length, m.index + m[0].length + 24).split(/ (?:aur|and|par|but) /)[0]}`;
    if (/\b(?:zyada|jyada|extra|more|tez)\b/.test(near)) out.push(NO.test(near) ? `less ${what}` : `extra ${what}`); // "thodi zyada" is more, "zyada mat" is less
    else if (/\b(?:kam|less|halk\w*|thod\w*)\b/.test(near)) out.push(`less ${what}`);
    else if (NO.test(near) || /\ballerg\w*/.test(t) || /\bparhez\b/.test(t)) out.push(/\ballerg\w*/.test(t) ? `${what} allergy` : `no ${what}`);
  }
  return out;
}

// ---------------------------------------------------------------- days

export interface When { from?: number; to?: number; n?: number; open?: boolean; wd: number[]; past?: boolean; tomorrow?: boolean }
const NUM = (t: string, unit: string) => { const m = new RegExp(`\\b(\\d+|ek|do|one|two|a) ${unit}\\b`).exec(t); return m ? ({ ek: 1, one: 1, a: 1, do: 2, two: 2 } as Record<string, number>)[m[1]] ?? +m[1] : undefined; };
export function whenIn(t: string, now: number): When {
  t = t.replace(/\b([12]?\d|3[01]) (?:se|to) ([12]?\d|3[01])(?: tarikh)? tak\b/, '$1 tarikh se $2 tarikh tak').replace(/\b([12]?\d|3[01]) se ([12]?\d|3[01]) tarikh\b(?! tak)/, '$1 tarikh se $2 tarikh tak');
  const today = dayStart(now), wd = WEEKDAYS.filter(([re]) => re.test(t)).map(([, d]) => d);
  const strict = /\b(?:agl[aei]|next|ane wal[aei])\b/.test(t);
  const nextWd = (d: number, after: number, skip: boolean) => { const g = (d - new Date(after).getDay() + 7) % 7; return addDays(after, g || (skip ? 7 : 0)); };
  /** A single day named in a piece of the sentence. */
  const dayIn = (p: string, after = today): number | undefined => {
    const dm = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)? (?:tarikh )?(${MONTHS.join('|')})\\w*\\b`).exec(p);
    if (dm) { const i = MONTHS.findIndex((m) => new RegExp(`^(?:${m})`).test(dm[2])); const d = new Date(today); const at = new Date(d.getFullYear(), i, +dm[1]).getTime(); return at < today - 30 * DAY ? new Date(d.getFullYear() + 1, i, +dm[1]).getTime() : at; }
    const tk = /\b(\d{1,2})(?:st|nd|rd|th)? (?:tarikh|tariq|date)\b/.exec(p) ?? /\b(\d{1,2})(?:st|nd|rd|th)\b/.exec(p);
    if (tk && +tk[1] >= 1 && +tk[1] <= 31) { const d = new Date(today), at = new Date(d.getFullYear(), d.getMonth(), +tk[1]).getTime(); return at < today ? new Date(d.getFullYear(), d.getMonth() + 1, +tk[1]).getTime() : at; }
    if (/\b(?:parso|parson|day after tomorrow)\b/.test(p)) return addDays(today, 2);
    if (/\b(?:kal|tomorrow)\b/.test(p)) return addDays(today, 1);
    if (/\b(?:aj|today|abhi|tonight)\b/.test(p)) return today;
    for (const [re, d] of WEEKDAYS) if (re.test(p)) return nextWd(d, after, strict || after !== today);
    if (/\b(?:agl[aei] hafte|agl[aei] hafta|next week)\b/.test(p)) return nextWd(1, today, true);
    if (/\b(?:agl[aei] mahin[aei]|next month)\b/.test(p)) { const d = new Date(today); return new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime(); }
    return undefined;
  };
  const span = NUM(t, NUMDAY) ?? (NUM(t, '(?:haft[aei]|weeks?)') ?? 0) * 7; let n: number | undefined = span || undefined;
  if (!n && /\b(?:ek|1|one|a|pur[aei]) (?:mahin[aei]|month)\b/.test(t)) n = 30;
  const cut = /^(.*?)\b(?:se|from)\b(.*)$/.exec(t), till = /^(.*?)\b(\S+(?: \S+)?) (?:tak|taq)\b/.exec(t) ?? undefined, until = /\b(?:till|until|upto|to(?= (?:the )?(?:\d|mon|tue|wed|thu|fri|sat|sun|next|tomorrow|som|mangal|budh|guru|shuk|shani|ravi|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec))) (.+)$/.exec(t);
  let from: number | undefined, to: number | undefined;
  if (cut) from = /\bfrom\b/.test(t) ? dayIn(cut[2].split(/\b(?:to|till|until|for)\b/)[0]) ?? dayIn(cut[1]) : dayIn(cut[1].split(' ').slice(-5).join(' ')) ?? dayIn(cut[1]);
  if (till) to = dayIn(till[2], from ?? today); else if (until && PAUSE.test(t)) to = dayIn(until[1], from ?? today);
  if (from === undefined) { const rest = till ? t.replace(till[2], ' ') : until && to !== undefined ? t.replace(until[1], ' ') : t; from = dayIn(rest); }
  if (n && from !== undefined && to === undefined) to = addDays(from, n - 1);
  if (from !== undefined && to === undefined && /\b(?:agl[aei] haft[aei]|next week)\b/.test(t) && !/\b(?:se|from)\b/.test(t)) to = addDays(from, 6);
  if (/\b(?:kal aur parso|tomorrow and day after)\b/.test(t)) { from = addDays(today, 1); to = addDays(today, 2); }
  if (to === undefined && /\b(?:kal|tomorrow)\b.*\b(?:aur|and)\b.*\b(?:parso|parson|day after)\b/.test(t)) { from = addDays(today, 1); to = addDays(today, 2); }
  // "shanivaar ravivaar dono nahi"
  if (to === undefined && !n && wd.length === 2 && !/\b(?:se|from|har|every|sirf|only)\b/.test(t)) { const a = nextWd(wd[0], today, strict), b = wd[1] - wd[0] === 1 ? addDays(a, 1) : nextWd(wd[1], today, strict); if (Math.abs(Math.round((a - b) / DAY)) === 1) { from = Math.min(a, b); to = Math.max(a, b); } }
  // "kal aur shanivaar": both days when they touch; when they do not, ask, never drop one
  const two = /\b(aj|kal|today|tomorrow|parso|parson) (?:aur|and) (\S+)/.exec(t);
  if (two && to === undefined && !n && WEEKDAYS.some(([re]) => re.test(` ${two[2]} `))) { const a = dayIn(two[1])!, b = dayIn(two[2], a)!; if (Math.round((b - a) / DAY) === 1) { from = a; to = b; } else if (b !== a) from = undefined; }
  if (two && to === undefined && /^(?:aj|today)$/.test(two[1]) && /^(?:kal|tomorrow)$/.test(two[2])) { from = today; to = addDays(today, 1); }
  if (to === undefined && /\bweekend\b/.test(t)) { from = nextWd(6, today, false); to = addDays(from, 1); }
  if (/\b(?:is|iss|pur[aei]|this) (?:haft[aei]|week)\b/.test(t) && to === undefined && from === undefined) { from = today; to = nextWd(0, today, false); }
  if (to !== undefined && from !== undefined && to < from) to = addDays(to, 7);
  return { from, to, n, wd, open: /\b(?:jab tak|until (?:they|he|she|i|further)|next notice|agl[ei] (?:khabar|soochna|notice)|batane tak)\b/.test(t), tomorrow: /\b(?:kal|tomorrow)\b/.test(t), past: /\byesterday\b/.test(t) };
}
/** "teeno time", "subah dopahar raat": all three meals. */
const THRICE = /\b(?:(?:tino|tinon|3|three|teen) (?:time|taim|waqt|samay|meals)|subah,? (?:aur |or )?dopa?har,? (?:aur |or )?(?:rat|sham))\b/;
/** "har din", "roz", "saato din": all seven days. */
export const EVERYDAY = /\b(?:(?:har|har ek|pratyek|every|each) (?:din|roz|day)|har ?ro[zj]|roz\w*|rojana|(?<!\d )roj|pratidin|daily|dely|everyday|all (?:seven |7 )?days|(?:sab|sabhi|sare) din|(?:sat|sato|saton|7) din|pur[aei] (?:haft[ae]|haphte|saptah|week)|whole week|all week|bina chh?ut+i)\b/;
/** "somvaar se shukravaar", "sirf Monday Wednesday Friday": the days of a plan. */
export function planDays(t: string): number[] | undefined {
  const hit = WEEKDAYS.map(([re, d]) => ({ d, at: re.exec(t)?.index ?? -1 })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at);
  if (/\b(?:weekdays|working days)\b/.test(t)) return [1, 2, 3, 4, 5];
  if (hit.length === 2 && /\b(?:se|to|till|tak)\b/.test(t.slice(hit[0].at, hit[1].at))) { const out: number[] = []; for (let d = hit[0].d; ; d = (d + 1) % 7) { out.push(d); if (d === hit[1].d || out.length > 7) break; } return out; }
  return hit.length > 1 || (hit.length && /\b(?:har|every|sirf|only|each)\b/.test(t)) ? hit.map((x) => x.d) : undefined;
}

// ---------------------------------------------------------------- reading the sentence

export interface Heard { stranger?: Customer; t: string; text: string; toks: Token[]; people: Customer[]; unsure?: Customer[]; name?: string; meal: Meal[]; nums: number[]; w: When; now: number }
// words of this trade are never half-heard names
export const TRADE_WORD = (n: string) => { const t = ` ${n} `; return [LUNCH, DINNER, BREAK, FOOD, PLAN, DELIVER, MONEY, PAUSE, RESUME, ALL].some((r) => r.test(t)) || WEEKDAYS.some(([r]) => r.test(t)) || FOODS.some(([r]) => r.test(t)) || /^(?:kal|aj|parso|liye|rah[aei]|ja|jay\w*|kar|karo|do|de|di|diy[ae]|ho|hai|hain|gay[aei]|gai|ke|ka|ki|ko|ne|se|tak|uska|uski|unka|ek|aur|ab|sirf|bhi|naya|new|customer|grahak|ghar|monthly|weekly|daily|roz|mahin\w*|haft\w*|per|prepare|extra|kitn\w*|kis\w*|band|send|make|the|for|and|is|his|her|lega|legi|lenge|leg\w*|din|days?|week|month|lagao|laga|add|give|from|to|today|tomorrow|rate|price|chahiye|\d.*)$/.test(n); };

/** Never a person, although "ko" or "ka" can follow: times, places, things, and "everybody". */
const NOT_PERSON = /^(?:time|taim|samay|waqt|baje|bajay|tarikh|tarik|date|subah|sham|rat|dopahar|noon|morning|evening|night|kam|chiz|log|logo|logon|bach+[aeo]\w*|office|aphis|ofis|menu|list|gas|bank|kitchen|rasoi|dukan|shop|market|bazar|mausam|khate|khata|hisab|naam|nam|number|phone|usko|unko|isko|inko|unhe\w*|inhe\w*|use|ise|isk[aei]|unk[aei]|ink[aei]|usk[aei]|mujhe|mujhko|hum\w*|ham\w*|mer[aei]|aap\w*|ap|tum\w*|jis\w*|kon|kaun|koi|kuch|har|hamesha|bar|dafa|jagah|wahan|yahan|sath|bad|pehle|pahle|andar|bahar|taraf|bol[aei]?|bolo|suno|dekho|acha|achha|thik|please|yar|yaar|arre|are|han|haan|nahi|mat|ji|veg|nonveg|non|jain|upvas|wal[aei]|hafte|someone|him|her|them|me|us|it|that|this|every|each|one|two|do|tin|char|panch|hello|subha|mahina|sal|year|person|banda|bandi|ladk[aei]|admi|aurat|uncle|aunty|bhaiya|bhai|didi|madam|sir|sahab)$/;
/** Someone who is not in the book, anywhere in a sentence about food: "kal se Soma ko har din khana dena hai". */
function newPerson(clean: string): string | undefined {
  const fine = (x?: string) => { const n = plain(x ?? '').trim(); return !!n && (n.length > 2 || /^(?:om|jai|md)$/.test(n)) && !TRADE_WORD(n) && !NOT_PERSON.test(n); };
  const w = clean.split(' '), from = (i: number) => { const sur = i + 1 < w.length && SURNAMES.has(w[i + 1].toLowerCase()) && !/^khan$/i.test(w[i + 1]); return [w[i], ...(sur ? [w[i + 1]] : [])].map((x) => commonName(x) ?? titleCase(x)).join(' '); };
  const said = /\bna+m (?:hai |h )?(?:hai )?([\p{L}\p{M}]+)/iu.exec(clean) ?? /\b(?:customer|grahak|banda|bandi|ladk[aei]|aadmi|admi|aunty|uncle|madam) (?:hai |hain |aaya hai |aayi hai |aaye hain )?([\p{L}\p{M}]+)/iu.exec(clean);
  if (said && fine(said[1])) return from(w.indexOf(said[1]));
  for (let i = 1; i < w.length; i++) if (/^(?:ko|ka|ke|ki|ne)$/i.test(w[i])) {
    let k = i - 1; while (k > 0 && /^(?:ji|jee|bhai|bhaiya|didi|aunty|auntie|uncle|madam|sir|sahab|saab|bhabhi|naam)$/i.test(w[k])) k--;
    if (k > 0 && SURNAMES.has(w[k].toLowerCase()) && fine(w[k - 1])) k--;
    if (fine(w[k])) return from(k);
  }
  // "Soma kal se khana legi", "kal se Soma khana legi": the one who takes it
  if (/\b(?:leg[ai]|leng[ei]|khayeg[ai]|khayeng[ei]|chahiye|wants?|needs?|will take)\b/i.test(clean)) { const i = w.findIndex((x, j) => fine(x) && !/^(?:wants?|needs?|will|take|start\w*|every|food|sab|dono)$/i.test(x) && j < 4); if (i >= 0) return from(i); }
  // "Soma breakfast lunch dinner har din": the only word that is not about meals or days
  const x = plain(clean), odd = w.filter((y) => fine(y));
  if (EVERYDAY.test(x) && MEALS.some((m) => MEAL_WORDS[m].test(x)) && odd.length === 1 && odd[0] === w[0] && !/^(?:garam|thanda|garma|hamesha|please)$/i.test(w[0])) return from(0);
  return undefined;
}

function hear(text: string, ctx: WorkCtx, lang: string, now: number): Heard {
  const toks = shopTokens(text, ctx, lang as never), said = lang === 'hi' || lang === 'en' ? figures(text) : figures(toks.map((x) => x.raw || x.n).join(' '));
  const t = plain(lang === 'hi' || lang === 'en' ? said : `${said} ${toks.map((x) => x.n).join(' ')}`);
  const people: Customer[] = [], used = new Set<number>(); let unsure: Customer[] | undefined, name: string | undefined;
  toks.forEach((x, i) => { if (TRADE_WORD(plain(x.raw || x.n).trim())) used.add(i); });
  const other = stranger(text, ctx.customers);
  if (other) toks.forEach((x, i) => { const w = (x.raw || x.n).toLowerCase(); if (w === other.surname || w === other.said.split(' ')[0].toLowerCase()) used.add(i); });
  // "Iqbal Khan", when the only Khan in the book is Farah: somebody else, not her
  const alien = toks.findIndex((x, i) => { const last = toks[i + 1]?.raw.toLowerCase(), n = plain(x.raw).trim(); return (!!commonName(x.raw) || (n.length > 2 && !TRADE_WORD(n) && !NOT_PERSON.test(n) && !/^(?:mr|mrs|shri|smt)$/.test(n))) && !!last && SURNAMES.has(last) && !ctx.customers.some((c) => bestScore(x.raw, [c]) >= 0.85) && ctx.customers.some((c) => c.name.toLowerCase().split(' ').slice(1).includes(last)); });
  if (alien >= 0) { used.add(alien); used.add(alien + 1); name = `${commonName(toks[alien].raw) ?? titleCase(toks[alien].raw)} ${titleCase(toks[alien + 1].raw)}`; }
  for (let k = 0; k < 6; k++) {
    const hit = findCustomerByName(toks, used, ctx.customers); if (!hit) break;
    hit.idx.forEach((i) => used.add(i));
    if (hit.match.status === 'resolved') { if (!people.some((c) => c.id === (hit.match as { item: Customer }).item.id)) people.push(hit.match.item); }
    else if (hit.match.status === 'ambiguous') unsure ??= hit.match.options;
    else if (hit.match.status === 'guess') {
      // a new person whose name is like someone else's is a new person
      const own = hit.idx.map((i) => commonName(toks[i].raw)).find(Boolean);
      if (own && own.toLowerCase() !== hit.match.item.name.split(' ')[0].toLowerCase()) name ??= own; else if (!people.length) people.push(hit.match.item);
    }
  }
  if (other) name = other.said;
  if (!people.length && !unsure && !other && alien < 0) {
    const clean = text.replace(/[,.!?।]/g, ' ').replace(/\s+/g, ' ').trim();
    const m = /^(?:naya (?:customer|grahak) |new customer |add |give )?((?:\p{L}[\p{L}\p{M}'.]* ){1,2}?)(?:ji )?(?:ko|ka|ki|ke|ne|for|a|from)\b/iu.exec(`${clean} `);
    const own = m?.[1].trim().split(' ').filter((x) => !TRADE_WORD(plain(x).trim()) && !/^na+m$/i.test(x));
    const forWhom = /\b(?:for|give|to) ((?:\p{L}[\p{L}\p{M}'.]*))/iu.exec(clean)?.[1];
    const whole = /(?:customer|grahak|^add|badha\w*)[\s,]+((?:[A-Z][a-z]+)(?: [A-Z][a-z]+)?)\b/.exec(text)?.[1]?.split(' ').filter((x, i, a) => !TRADE_WORD(plain(x).trim()) && (i === 0 || !TRADE_WORD(plain(a[0]).trim())) && !/^(?:jain|veg|non|for|from|with|ka|ke|ki|ko)$/i.test(x)).join(' ');
    if (whole) name = whole;
    else if (forWhom && !TRADE_WORD(plain(forWhom).trim())) name = commonName(forWhom) ?? titleCase(forWhom);
    else if (own?.length) name = own.map((x) => commonName(x) ?? titleCase(x)).join(' ');
    else name ??= clean.split(' ').map((w) => (TRADE_WORD(plain(w).trim()) ? undefined : commonName(w))).find(Boolean);
  }
  if (!people.length && !unsure && !other && (FOOD.test(t) || PLAN.test(t) || LUNCH.test(t) || DINNER.test(t) || BREAK.test(t))) {
    const sure = name?.split(' ').every((x) => { const n = plain(x).trim(); return n.length > 2 && !NOT_PERSON.test(n) && !TRADE_WORD(n); });
    if (!sure) name = newPerson(text.replace(/[,.!?।]/g, ' ').replace(/\s+/g, ' ').trim());
  }
  // "Om Prakash", "Sai Krishna": two first names side by side are one person
  if (name && !people.length && !name.includes(' ')) { const pre = new RegExp(`(\\p{L}+)\\s+${name}\\b`, 'iu').exec(text)?.[1], p = pre && !TRADE_WORD(plain(pre).trim()) && !NOT_PERSON.test(plain(pre).trim()) ? /^(?:om|ram|sai|jai|sri|shri|md)$/i.test(pre) ? titleCase(pre) : commonName(pre) : undefined; if (p) name = `${p} ${name}`; else if (/^(?:om|ram|sai|jai|sri|shri|md)$/i.test(name)) { const next = new RegExp(`\\b${name}\\s+(\\p{L}+)`, 'iu').exec(text)?.[1], q = next && commonName(next); if (q) name = `${titleCase(name)} ${q}`; } }
  // "Meena Gupta wants two dinners": the surname belongs to the name
  if (name && !people.length && !name.includes(' ')) { const sur = new RegExp(`\\b${name}\\s+(\\p{L}+)`, 'iu').exec(text)?.[1]; if (sur && SURNAMES.has(sur.toLowerCase())) name = `${name} ${titleCase(sur)}`; }
  const meal = MEALS.filter((m) => ({ lunch: LUNCH, dinner: DINNER, breakfast: BREAK }[m].test(t)));
  if (THRICE.test(t)) meal.splice(0, 9, 'breakfast', 'lunch', 'dinner');
  if (/\b(?:dono|donon|both)\b/.test(t) && !meal.length) meal.push('lunch', 'dinner');
  return { t, text, toks, people, unsure: people.length ? undefined : unsure, name, stranger: other?.like, meal, nums: [], w: whenIn(t, now), now };
}
/** Without days, dates, times and how many meals: the numbers left are prices. */
const withoutDates = (t: string, pricesOfMeals = false) => t.replace(/\b\d{1,2} (?:se|to) \d{1,2} tak\b/g, ' ').replace(new RegExp(`\\b\\d+ (?:${NUMDAY}|haft\\w*|weeks?|mahin\\w*|months?|baje|tarikh|tarik|st|nd|rd|th|(?:${MONTHS.join('|')})\\w*|${pricesOfMeals ? '' : 'tiffin\\w*|lunch|dinner|meals?|'}dab+\\w*|log\\w*|extra)\\b`, 'g'), ' ').replace(/\b\d+(?:st|nd|rd|th)\b|\b\d+:\d+\b/g, ' ');
/** The price said. */
export function priceIn(t: string): { rate: number; month: boolean } | undefined {
  const s = withoutDates(t);
  const all = [...s.matchAll(/(?<!\d)(\d+(?:\.\d+)?)\b/g)].map((m) => ({ n: +m[1], rest: s.slice(m.index! + m[0].length, m.index! + m[0].length + 30), pre: s.slice(Math.max(0, m.index! - 14), m.index!) })).filter((x) => x.n >= 20 && x.n <= 20000);
  if (!all.length) return undefined;
  const x = all.find((a) => /^ (?:rup|rs|per|ka|ke|ki|ek|each|a )/.test(a.rest)) ?? all[all.length - 1];
  return { rate: x.n, month: x.n > 400 && !/\b(?:per meal|per tiffin|ek tiffin|each)\b/.test(s) };
}
const countIn = (t: string) => { const heads = /\b(\d+) log(?:o|on)? (?:ka|ke|ki|ko)\b/.exec(t); if (heads && +heads[1] > 1 && +heads[1] <= 50 && /\b(?:mehman\w*|guests?)\b/.test(t)) return +heads[1] - 1; /* food for three is two more */ const m = new RegExp(`\\b(\\d+|ek|do|one|two) (?:extra |aur |more |roz |guest )?(?:tif+in\\w*|lunch\\w*|din+er\\w*|dab+\\w*|meals?|thali\\w*|plates?)\\b`).exec(t) ?? /\bextra (\d+|ek|do|one|two)\b/.exec(t) ?? /\b(\d+|ek|do|one|two) (?:extra|aur|more)\b/.exec(t); const n = m ? ({ ek: 1, one: 1, do: 2, two: 2 } as Record<string, number>)[m[1]] ?? +m[1] : undefined; return n && n <= 50 ? n : undefined; };

/** A price for each meal, when more than one is said ("breakfast 50 lunch 100") or it is said of some meals only. */
export const mealPrices = (t: string, meals: Meal[]) => (priceIn(t)?.month ? undefined : ratesSaid(withoutDates(t.replace(/\b[6-9]\d{9}\b/g, ' '), true), meals));

const price0 = (t: string) => priceIn(t.replace(/\b[6-9]\d{9}\b/g, ' '));

// ---------------------------------------------------------------- cards

export const first = (c: { name: string }) => c.name.split(' ')[0];
export const listOf = (x: string[], and = 'and') => (x.length < 2 ? x.join('') : `${x.slice(0, -1).join(', ')} ${and} ${x[x.length - 1]}`);
const namesOf = (rows: MealRow[], max = 8) => { const n = [...new Set(rows.map((r) => `${first(r.customer)}${r.qty > 1 ? ` ×${r.qty}` : ''}`))]; return n.length > max ? `${n.slice(0, max).join(', ')} +${n.length - max}` : n.join(', '); };
const rangeText = (from: number, to: number) => (to >= FOREVER ? `from ${dateText(from)}, until you restart it` : dayStart(from) === dayStart(to) ? dateText(from) : `${dateText(from)} – ${dateText(to)}`);
const rangeHi = (from: number, to: number) => (to >= FOREVER ? `${dateText(from)} se, jab tak aap phir shuru na karein` : dayStart(from) === dayStart(to) ? dateText(from) : `${dateText(from)} se ${dateText(to)} tak`);

/** The book as it would be after these effects: only what the meal board needs. */
function after(ctx: WorkCtx, effects: Effect[]): WorkCtx {
  let s = ctx;
  for (const e of effects) {
    if (e.type === 'customer') s = { ...s, customers: [...s.customers, e.customer] };
    else if (e.type === 'subscription') s = { ...s, subscriptions: s.subscriptions.some((x) => x.id === e.next.id) ? s.subscriptions.map((x) => (x.id === e.next.id ? e.next : x)) : [...s.subscriptions, e.next] };
    else if (e.type === 'pause') s = { ...s, subscriptions: s.subscriptions.map((x) => (x.id === e.subscriptionId ? { ...x, pauses: [...x.pauses, e.pause] } : x)) };
    else if (e.type === 'meal') s = applyMeal(s, e);
  }
  return s;
}
/** "Lunch tomorrow: 7 → 6", for the first day from `at` on which the count changes. */
export function countChanges(ctx: WorkCtx, effects: Effect[], at: number, now: number): NonNullable<Reply['changes']> {
  const next = after(ctx, effects);
  for (let i = 0; i < 8; i++) {
    const d = addDays(Math.max(at, dayStart(now)), i), a = boardOf(ctx, d), b = boardOf(next, d), day = dayWords(d, now)[0];
    const out = MEALS.filter((m) => countOf(a, m) !== countOf(b, m)).map((m) => ({ label: `${MEAL_NAME[m]} to cook, ${day}`, from: String(countOf(a, m)), to: String(countOf(b, m)) }));
    if (out.length) return out;
  }
  return [];
}
export function card(state: EngineState, en: string, hi: string, effects: Effect[], ok: [string, string], changes: Reply['changes'] = [], saved: string[] = [], okChips?: Chip[]): Result {
  const lang = state.lang;
  return ask(state, { at: 'confirm', d: { k: 'effects', effects, ok: say(lang, 'ok', ok[0], ok[1], okChips ? { chips: okChips } : {}), savedIds: saved }, card: say(lang, 'confirm', en, hi, { chips: yesNo(lang), changes: changes.length ? changes : undefined }) });
}
export const info = (state: EngineState, en: string, hi: string, extra: Partial<Reply> = {}) => done(state, say(state.lang, 'info', en, hi, extra));
const question = (state: EngineState, prefix: string, en: string, hi: string, chips: Chip[]): Result => { const r = askFor(state, prefix, en, hi); return { ...r, reply: { ...r.reply, chips } }; };
const chip = (label: string, value = label): Chip => ({ label, value, kind: 'neutral' });

export const chipOf = chip;
const changedPlan = (s: Subscription, next: Partial<Subscription>, id: string, now: number): Effect => ({ type: 'subscription', next: { ...s, ...next, change: { id, at: now, before: s } } });
/** The plans of a person a sentence is about: the meal said, or all of them. */
const aboutPlans = (ctx: WorkCtx, c: Customer, h: Heard) => { const all = livePlans(ctx, c.id, h.now); const hit = all.filter((s) => h.meal.includes(mealOf(s))); return h.meal.length ? hit : all; };
const mealWord = (subs: Subscription[]) => listOf([...new Set(subs.map((s) => mealOf(s)))]);
/** What this meal costs on the owner's meal plans, for what this person eats. */
export const listPrice = (ctx: WorkCtx, m: Meal, diet?: Customer['diet']) => menuRates(ctx.profile, diet, [m]).rates[m];
/** A price for a whole month, spread over the meals of a month. */
const perMeal = (p: { rate: number; month: boolean }, days?: number[]) => { const n = Math.max(1, Math.round(((days?.length || 7) * 30) / 7)); return p.month ? { rate: Math.round(p.rate / n), note: ` (${formatINR(p.rate)} a month ÷ ${n} meals)` } : { rate: p.rate, note: '' }; };

// ---------------------------------------------------------------- answers

export function tiffinBrief(ctx: Pick<WorkCtx, 'customers' | 'subscriptions' | 'ledger' | 'tasks'>, now: number): [string, string] {
  const b = boardOf(ctx, now), tm = boardOf(ctx, addDays(now, 1)), dues = pendingDues(ctx), en: string[] = [], hi: string[] = [];
  const some = (g: { count: number; meal: Meal }) => `${g.count} ${g.meal}${g.count === 1 ? '' : g.meal === 'lunch' ? 'es' : 's'}`, meals = b.meals.map((g) => `${g.count} ${g.meal}`);
  if (b.total) {
    en.push(`${listOf(b.meals.map(some))} today.`); hi.push(`Aaj ${listOf(meals, 'aur')} banane hain.`);
    if (b.done && b.left) { en.push(`${b.done} delivered, ${b.left} to go.`); hi.push(`${b.done} pahunch gaye, ${b.left} baaki.`); } else if (!b.left) { en.push('All delivered.'); hi.push('Sab pahunch gaye.'); }
  } else { en.push('No meals to cook today.'); hi.push('Aaj koi tiffin nahi banana.'); }
  if (b.off.length) { const n = [...new Set(b.off.map((x) => first(x.customer)))]; en.push(`Off today: ${listOf(n)}.`); hi.push(`Aaj chhutti: ${listOf(n, 'aur')}.`); }
  if (dues.total > 0) { en.push(`${formatINR(dues.total)} to collect from ${dues.list.length} ${dues.list.length > 1 ? 'people' : 'person'}.`); hi.push(`${dues.list.length} logon se ${formatINR(dues.total)} lene hain.`); }
  if (tm.total) { en.push(`Tomorrow: ${listOf(tm.meals.map(some))}.`); hi.push(`Kal: ${listOf(tm.meals.map((g) => `${g.count} ${g.meal}`), 'aur')}.`); }
  const late = ctx.tasks.filter((x) => x.status === 'open' && x.dueAt && x.dueAt <= new Date(now).setHours(23, 59, 59, 999)).length;
  if (late) { en.push(`${late} to-do${late > 1 ? 's' : ''} due.`); hi.push(`${late} kaam karne hain.`); }
  return [en.join(' '), hi.join(' ')];
}

function kitchen(state: EngineState, ctx: WorkCtx, h: Heard): Result {
  const at = h.w.from ?? h.now, b = boardOf(ctx, at), [en, hi] = dayWords(at, h.now), En = en[0].toUpperCase() + en.slice(1), Hi = hi[0].toUpperCase() + hi.slice(1);
  const groups = h.meal.length ? b.meals.filter((g) => h.meal.includes(g.meal)) : b.meals;
  if (!groups.length) return info(state, `${En}: nothing to cook${h.meal.length ? ` for ${h.meal.join(' and ')}` : ''}.`, `${Hi} ${h.meal.join(' aur ') || 'tiffin'} nahi banana.`, { openDeliveries: false });
  const total = groups.reduce((n, g) => n + g.count, 0), off = b.off.filter((x) => !h.meal.length || h.meal.includes(x.meal));
  const prefs = [...new Map(groups.flatMap((g) => g.rows).filter((r) => r.customer.prefs?.length).map((r) => [r.customer.id, `${first(r.customer)}: ${r.customer.prefs!.join(', ')}`])).values()];
  const head = groups.length > 1 ? `${total} tiffins: ${listOf(groups.map((g) => `${g.count} ${g.meal}${g.count === 1 ? '' : g.meal === 'lunch' ? 'es' : 's'}`))}` : `${total} ${groups[0].meal}${total > 1 && groups[0].meal !== 'lunch' ? 's' : total > 1 ? 'es' : ''}`;
  return done(state, say(state.lang, 'info', `${En}: ${head}.`, `${Hi} ${total} tiffin banane hain: ${listOf(groups.map((g) => `${g.count} ${g.meal}`), 'aur')}.`, {
    changes: [...groups.flatMap((g) => { const split = dietSplit(g.rows, at); return [{ label: MEAL_NAME[g.meal], to: namesOf(g.rows, 12) }, ...(split ? [{ label: `${MEAL_NAME[g.meal]} food`, to: split }] : [])]; }), ...(prefs.length ? [{ label: 'Special', to: prefs.join(' · ') }] : []), ...(off.length ? [{ label: 'Off', to: [...new Set(off.map((x) => first(x.customer)))].join(', ') }] : [])],
    speech: state.lang === 'hi' ? `${Hi} ${total} tiffin banane hain. ${groups.map((g) => `${g.count} ${g.meal}: ${namesOf(g.rows, 12)}`).join('. ')}.${off.length ? ` Chhutti par: ${listOf([...new Set(off.map((x) => first(x.customer)))], 'aur')}.` : ''}` : undefined,
  }));
}

function earnings(state: EngineState, ctx: WorkCtx, h: Heard): Result {
  const today = dayStart(h.now), d = new Date(today);
  const [from, to, en, hi] = /\b(?:mahin\w*|month\w*)\b/.test(h.t) ? [new Date(d.getFullYear(), d.getMonth(), 1).getTime(), h.now, 'This month', 'Is mahine'] as const
    : /\b(?:haft\w*|week\w*)\b/.test(h.t) ? [addDays(today, -((d.getDay() + 6) % 7)), h.now, 'This week', 'Is hafte'] as const
    : /\b(?:kal|yesterday)\b/.test(h.t) ? [addDays(today, -1), today - 1, 'Yesterday', 'Kal'] as const : [today, h.now, 'Today', 'Aaj'] as const;
  const e = earnedIn(ctx as never, { from, to }), dues = pendingDues(ctx), b = boardOf(ctx, h.now), n = regulars(ctx, h.now).length;
  const left = en === 'Today' && b.left ? `, ${b.left} still to deliver` : '';
  return info(state, `${en}: ${formatINR(e.worth)} earned, ${formatINR(e.received)} received. ${formatINR(dues.total)} pending.`, `${hi} ${formatINR(e.worth)} ke tiffin diye, ${formatINR(e.received)} mile. ${formatINR(dues.total)} baaki hain.`, {
    changes: [{ label: 'Meals delivered', to: `${e.meals}${left}` }, { label: 'Worth', to: formatINR(e.worth) }, { label: 'Money received', to: formatINR(e.received) }, { label: 'Still to collect', to: `${formatINR(dues.total)} from ${dues.list.length}` }, { label: 'Regular customers', to: String(n) }],
  });
}
function duesList(state: EngineState, ctx: WorkCtx): Result {
  const { list, total } = pendingDues(ctx);
  if (!list.length) return info(state, 'Nobody owes you anything right now.', 'Abhi kisi ke paise baaki nahi hain.');
  return done(state, say(state.lang, 'info', `${list.length} ${list.length > 1 ? 'people owe' : 'person owes'} ${formatINR(total)}.`, `${list.length} logon ke ${formatINR(total)} baaki hain.`, {
    changes: list.slice(0, 8).map((x) => ({ label: x.customer.name, to: formatINR(x.owes) })), speech: state.lang === 'hi' ? `${list.length} logon ke ${formatINR(total)} baaki hain. ${list.slice(0, 4).map((x) => `${first(x.customer)} ${formatINR(x.owes)}`).join(', ')}.` : undefined,
  }));
}
function whoPaid(state: EngineState, ctx: WorkCtx, h: Heard): Result {
  const kal = /\b(?:kal|yesterday)\b/.test(h.t), from = addDays(h.now, kal ? -1 : 0), to = addDays(from, 1), gone = new Set(ctx.ledger.map((e) => e.reversesId).filter(Boolean));
  const list = ctx.ledger.filter((e) => (e.kind === 'payment' || e.kind === 'settlement') && e.ts >= from && e.ts < to && !gone.has(e.id)), total = list.reduce((n, e) => n - e.delta, 0);
  return info(state, list.length ? `${formatINR(total)} received ${kal ? 'yesterday' : 'today'}.` : `No payments ${kal ? 'yesterday' : 'yet today'}.`, list.length ? `${kal ? 'Kal' : 'Aaj'} ${formatINR(total)} mile.` : `${kal ? 'Kal' : 'Aaj'} koi payment nahi aaya.`, { changes: list.slice(0, 8).map((e) => ({ label: ctx.customers.find((c) => c.id === e.customerId)?.name ?? '', to: formatINR(-e.delta) })) });
}
export function planLine(s: Subscription, now: number): string {
  const st = planState(s, now), p = pausedOn(s, now);
  const extra = st === 'paused' ? (p!.to >= FOREVER ? ', paused' : `, paused till ${dateText(p!.to)}`) : st === 'starts' ? `, from ${dateText(s.start!)}` : st === 'ended' ? ', ended' : s.until ? `, till ${dateText(s.until)}` : '';
  return `${qtyOf(s) > 1 ? `${qtyOf(s)} × ` : ''}${daysText(s.repeat === 'weekly' ? s.days : undefined)}${s.rate ? `, ${formatINR(s.rate)} a meal` : ''}${extra}`;
}
function about(state: EngineState, ctx: WorkCtx, c: Customer, h: Heard): Result {
  const subs = ctx.subscriptions.filter((s) => s.customerId === c.id), live = livePlans(ctx, c.id, h.now), m = monthOf(subs, ctx.ledger, h.now), bal = balanceOf(ctx.ledger, c.id), next = live.flatMap((s) => s.pauses.filter((p) => p.from > h.now).map((p) => `${mealOf(s)} off ${rangeText(p.from, p.to)}`));
  return done(state, say(state.lang, 'info', `${c.name}: ${bal > 0 ? `${formatINR(bal)} due` : bal < 0 ? `${formatINR(-bal)} paid in advance` : 'nothing due'}. ${m.meals} meal${m.meals === 1 ? '' : 's'} this month.`,
    `${c.name}: ${bal > 0 ? `${formatINR(bal)} baaki` : bal < 0 ? `${formatINR(-bal)} advance` : 'kuch baaki nahi'}. Is mahine ${m.meals} tiffin.`, {
      changes: [...live.map((s) => ({ label: MEAL_NAME[mealOf(s)], to: planLine(s, h.now) })), ...(live.length ? [] : [{ label: 'Plan', to: 'No plan' }]), ...(next.length ? [{ label: 'Coming up', to: next.join('; ') }] : []), { label: 'Delivered this month', to: `${m.meals} (${formatINR(m.worth)})` }, ...(dietText(c) || c.prefs?.length ? [{ label: 'Food', to: [dietText(c), ...(c.prefs ?? [])].filter(Boolean).join(', ') }] : [])],
    }));
}

/** Delivered so far, and whose meals are still to go. */
function leftToday(state: EngineState, ctx: WorkCtx, h: Heard): Result {
  const b = boardOf(ctx, h.w.from && h.w.from > h.now ? h.w.from : h.now), rows = b.meals.filter((g) => !h.meal.length || h.meal.includes(g.meal)).flatMap((g) => g.rows), left = rows.filter((r) => r.status !== 'done' && r.status !== 'skipped');
  const n = rows.reduce((x, r) => x + r.qty, 0), d = rows.filter((r) => r.status === 'done').reduce((x, r) => x + r.qty, 0);
  return info(state, !n ? 'No deliveries today.' : left.length ? `${d} of ${n} delivered. Left: ${namesOf(left, 12)}.` : `All ${n} delivered.`, !n ? 'Aaj koi delivery nahi.' : left.length ? `${n} mein se ${d} pahunche. Baaki: ${namesOf(left, 12)}.` : `Sab ${n} pahunch gaye.`);
}

// ---------------------------------------------------------------- changes

function deliveries(state: EngineState, ctx: WorkCtx, h: Heard, to: 'done' | 'out' | 'ready' | 'prep' | 'skipped', source: Source): Result | null {
  const yesterday = /\byesterday\b/.test(h.t) || (/\bkal\b/.test(h.t) && !/\baj\b/.test(h.t)), at = yesterday ? addDays(h.now, -1) : dayStart(h.now), day = yesterday ? ['yesterday', 'kal'] : ['today', 'aaj'];
  const b = boardOf(ctx, at), all = ALL.test(h.t) || !h.people.length, but = all && EXCEPT.test(h.t) ? h.people : [], hour = new Date(h.now).getHours();
  const free = (r: MealRow) => (to === 'skipped' ? r.status !== 'skipped' : r.status !== 'skipped' && ROAD.indexOf(r.status) < ROAD.indexOf(to));
  const rows = b.meals.flatMap((g) => g.rows).filter((r) => !h.meal.length || h.meal.includes(r.meal));
  let pick: MealRow[] = [], notes: string[] = [], notesHi: string[] = [];
  if (all) {
    // lunch or dinner, when it was not said: the one still open, lunch first before 4 pm
    const open = rows.filter((r) => free(r) && !but.some((c) => c.id === r.customer.id)), meals = MEALS.filter((m) => open.some((r) => r.meal === m));
    const one = h.meal.length ? undefined : meals.includes('dinner') && (hour >= 16 || meals.length === 1) ? 'dinner' : meals.includes('lunch') ? 'lunch' : meals[0];
    pick = one ? open.filter((r) => r.meal === one) : open;
    if (!pick.length) return info(state, rows.length ? `Nothing left: every meal ${day[0]} is already marked.` : `No meals are due ${day[0]}.`, rows.length ? 'Sab pehle se likha hua hai.' : `${day[1] === 'aaj' ? 'Aaj' : 'Kal'} koi tiffin nahi hai.`);
  } else {
    for (const c of h.people) {
      const mine = rows.filter((r) => r.customer.id === c.id), open = mine.filter(free);
      const best = open.find((r) => r.status === 'out') ?? (hour >= 16 ? open.find((r) => r.meal === 'dinner') : undefined) ?? open[0];
      if (h.meal.length ? open.length : best) { pick.push(...(h.meal.length ? open : [best!])); continue; }
      const live = livePlans(ctx, c.id, h.now), soon = live.find((s) => (s.start ?? 0) > h.now), off = live.map((s) => pausedOn(s, at)).find(Boolean);
      const why = mine.length ? [`${first(c)}'s ${mine[0].meal} is already marked ${STAGE[mine[0].status].toLowerCase()}`, `${first(c)} ka ${mine[0].meal} pehle se likha hai`]
        : off ? [`${first(c)} is off ${day[0]}`, `${first(c)} ki ${day[1]} chhutti hai`] : soon ? [`${first(c)} starts ${dateText(soon.start!)}`, `${first(c)} ka plan ${dateText(soon.start!)} se hai`] : [`${first(c)} has no ${h.meal[0] ?? 'meal'} due ${day[0]}`, `${first(c)} ka ${day[1]} koi ${h.meal[0] ?? 'tiffin'} nahi hai`];
      notes.push(why[0]); notesHi.push(why[1]);
    }
    if (!pick.length) return info(state, `${notes.join('. ')}. Nothing changed.`, `${notesHi.join('. ')}. Kuch nahi badla.`);
  }
  const ids = pick.map(() => newId('m')), effects: Effect[] = pick.map((r, i) => ({ type: 'meal', subId: r.sub.id, day: at, to, id: ids[i], at: h.now, source }));
  const who = listOf(pick.length > 6 ? [`${pick.length} people`] : [...new Set(pick.map((r) => first(r.customer)))]), whoHi = listOf(pick.length > 6 ? [`${pick.length} log`] : [...new Set(pick.map((r) => first(r.customer)))], 'aur');
  const meal = listOf([...new Set(pick.map((r) => r.meal))]), worth = pick.reduce((n, r) => n + r.qty * (r.sub.rate ?? 0), 0), nb = boardOf(after(ctx, effects), at);
  const word = { prep: ['being cooked', 'ban raha hai'], ready: ['ready', 'taiyar hai'], done: ['delivered', 'pahunch gaya'], out: ['on the way', 'nikal gaya'], skipped: ['not delivered', 'nahi pahuncha'] }[to];
  const changes: NonNullable<Reply['changes']> = [{ label: `${day[0] === 'today' ? 'Delivered today' : 'Delivered yesterday'}`, from: `${b.done} of ${b.total}`, to: `${nb.done} of ${nb.total}` }];
  if (to === 'done' && worth) changes.push(...(pick.length <= 3 ? [...new Set(pick.map((r) => r.customer))].map((c) => { const owes = balanceOf(ctx.ledger, c.id), add = pick.filter((r) => r.customer.id === c.id).reduce((n, r) => n + r.qty * (r.sub.rate ?? 0), 0); const f = (n: number) => (n < 0 ? `${formatINR(-n)} advance` : formatINR(n)); return { label: `${first(c)} owes`, from: f(owes), to: f(owes + add) }; }) : [{ label: 'Added to dues', to: formatINR(worth) }]));
  if (to === 'skipped') { const miss = (x: typeof b) => String(x.meals.reduce((n, g) => n + g.missed, 0)); changes.splice(0, 1, { label: `Missed ${day[0]}`, from: miss(b), to: miss(nb) }, { label: 'Charged', to: 'No' }); }
  if (to === 'out' || to === 'ready' || to === 'prep') { const at2 = (x: typeof b) => String(x.meals.flatMap((g) => g.rows).filter((r) => r.status === to).reduce((n, r) => n + r.qty, 0)); changes.splice(0, 1, { label: STAGE[to], from: at2(b), to: at2(nb) }); }
  if (notes.length) changes.push({ label: 'Left out', to: notes.join('; ') });
  return card(state, `${who}: ${meal} ${word[0]}${day[0] === 'yesterday' ? ' yesterday' : ''}. Correct?`, `${whoHi} ka ${meal} ${word[1]}. Sahi hai?`, effects, [`${who}: ${meal} ${word[0]}.`, `${whoHi}: ${meal} ${word[1]}.`], changes, ids,
    to === 'out' ? pick.slice(0, 6).map((r) => ({ label: `Tell ${first(r.customer)} on WhatsApp`, value: `#wa:meal:${r.sub.id}`, kind: 'neutral' as const })) : undefined);
}

function pause(state: EngineState, ctx: WorkCtx, h: Heard, source: Source): Result {
  const full = listOf(h.people.map((c) => c.name)), who = listOf(h.people.map(first)), whoHi = listOf(h.people.map(first), 'aur'), key = h.people.map((c) => c.name).join(' aur ');
  const subs = h.people.flatMap((c) => aboutPlans(ctx, c, h)), none = h.people.filter((c) => !aboutPlans(ctx, c, h).length);
  if (!subs.length) {
    const c = none[0], other = livePlans(ctx, c.id, h.now);
    return info(state, other.length ? `${first(c)} does not take ${h.meal.join(' or ')}. The plan is ${mealWord(other)} only.` : `${c.name} has no tiffin plan, so there is nothing to pause.`, other.length ? `${first(c)} ${h.meal.join(' ya ')} nahi lete. Sirf ${mealWord(other)} ka plan hai.` : `${c.name} ka koi tiffin plan nahi hai.`,
      other.length ? {} : { chips: [chip(`Start a plan for ${first(c)}`, `${c.name} ka naya plan`)] });
  }
  const meal = mealWord(subs), gone = FORGOOD.test(h.t), today = dayStart(h.now);
  const stop = () => {
    const id = newId('u'), from = h.w.from ?? today, mine = after(ctx, []), effects = subs.map((s): Effect => changedPlan(s, from <= today && !boardOf(mine, today).meals.some((g) => g.rows.some((r) => r.sub.id === s.id && r.status !== 'pending')) ? { stopped: true } : { until: addDays(Math.max(from, today + DAY), -1) }, id, h.now));
    const bal = h.people.reduce((n, c) => n + Math.max(0, balanceOf(ctx.ledger, c.id)), 0);
    return card(state, `End ${full}'s ${meal} plan${h.w.from && h.w.from > today ? ` from ${dateText(h.w.from)}` : ''}?`, `${full} ka ${meal} plan band karein?`, effects, [`Ended: ${who}, ${meal}.`, `Band ho gaya: ${whoHi}, ${meal}.`], [...countChanges(ctx, effects, from, h.now), ...(bal ? [{ label: 'Still to pay', to: formatINR(bal) }] : [])], [id]);
  };
  if (gone) return stop();
  let { from, to } = h.w;
  if (h.w.open) { from ??= addDays(today, 1); to = FOREVER; }
  if (from === undefined && h.w.n) { from = addDays(today, 1); to = addDays(from, h.w.n - 1); }
  if (from === undefined && to !== undefined) from = addDays(today, 1);
  const bare = !h.w.n && !h.w.open && to === undefined;
  if (from === undefined) {
    if (/\b(?:band|cancel\w*|stop\w*)\b/.test(h.t)) return question(state, `${key} ka ${h.meal.join(' aur ')} tiffin`, `${who}: end the plan, or a few days off?`, `${whoHi}: plan band karna hai, ya kuch din ki chhutti?`, [chip('End the plan', 'hamesha ke liye band'), chip('Only tomorrow', 'kal pause'), chip('3 days off', 'kal se 3 din pause'), chip('Until they call', 'kal se jab tak bataye nahi pause')]);
    return question(state, `${key} ka ${h.meal.join(' aur ')} tiffin pause`, `${who}: from when, and for how many days?`, `${whoHi}: kab se, aur kitne din?`, [chip('Only tomorrow', 'kal'), chip('3 days from tomorrow', 'kal se 3 din'), chip('1 week from tomorrow', 'kal se 7 din'), chip('Until they call', 'kal se jab tak bataye nahi')]);
  }
  // "kal se pause": a start and no end is asked for, never guessed
  if (bare && /\b(?:se|from|onwards)\b/.test(h.t) && !/\b(?:nahi|nahin) (?:chahiy\w*|le\w*)\b(?!.*\bse\b)/.test(h.t)) {
    const [d, dh] = dayWords(from, h.now);
    return question(state, `${key} ka ${h.meal.join(' aur ')} tiffin ${dayWords(from, h.now)[1] === 'kal' ? 'kal' : dayWords(from, h.now)[1] === 'aaj' ? 'aaj' : `${new Date(from).getDate()} tarikh`} se pause`, `${who}, off from ${d}: for how many days?`, `${whoHi}, ${dh} se: kitne din ke liye?`, [chip('3 days', '3 din'), chip('5 days', '5 din'), chip('1 week', '7 din'), chip('Until they call', 'jab tak bataye nahi')]);
  }
  to ??= from;
  if (to < today) return info(state, 'Those days are over, so there is nothing to pause.', 'Woh din nikal gaye, pause karne ko kuch nahi hai.');
  from = Math.max(from, today);
  const ids = subs.map(() => newId('p')), end = to >= FOREVER ? FOREVER : addDays(to, 1) - 1;
  const effects: Effect[] = subs.map((s, i) => ({ type: 'pause', subscriptionId: s.id, pause: { id: ids[i], from: from!, to: end, source, createdAt: h.now } }));
  const meals = to >= FOREVER ? 0 : subs.reduce((n, s) => n + mealsBetween(s, from!, end), 0), worth = to >= FOREVER ? 0 : subs.reduce((n, s) => n + mealsBetween(s, from!, end) * (s.rate ?? 0), 0);
  if (to < FOREVER && !meals) return info(state, `${who} already has no ${meal} ${rangeText(from, to)}.`, `${whoHi} ka ${rangeHi(from, to)} pehle se ${meal} nahi hai.`);
  const changes = [...countChanges(ctx, effects, from, h.now), ...(meals ? [{ label: 'Meals not cooked', to: String(meals) }, { label: 'Not charged', to: formatINR(worth) }] : []), ...(to < FOREVER ? [subs.every((s) => s.until && s.until <= to!) ? { label: 'The plan ends', to: dateText(Math.max(...subs.map((s) => s.until!))) } : { label: 'Starts again', to: dateText(addDays(to, 1)) }] : [])];
  if (none.length) changes.push({ label: 'Left out', to: `${listOf(none.map(first))}: no plan` });
  return card(state, `Pause ${full}'s ${meal}: ${rangeText(from, to)}?`, `${full} ka ${meal} ${rangeHi(from, to)} band rakhein?`, effects, [`${who}: ${meal} off, ${rangeText(from, to)}.`, `${whoHi}: ${meal} band, ${rangeHi(from, to)}.`], changes, ids);
}

function resume(state: EngineState, ctx: WorkCtx, h: Heard): Result | null {
  const today = dayStart(h.now), subs = h.people.flatMap((c) => aboutPlans(ctx, c, h)).filter((s) => s.pauses.some((p) => p.to >= today));
  const who = listOf(h.people.map(first)), whoHi = listOf(h.people.map(first), 'aur');
  if (!subs.length) {
    // a plan that had ended starts again as it was
    const old = h.people.length === 1 ? ctx.subscriptions.filter((s) => s.customerId === h.people[0].id && !s.once && !livePlans(ctx, h.people[0].id, h.now).some((x) => mealOf(x) === mealOf(s)) && (!h.meal.length || h.meal.includes(mealOf(s)))).slice(-1)[0] : undefined;
    if (!old) return null;
    const from = h.w.from ?? addDays(today, 1), id = newId('u'), effects = [changedPlan(old, { stopped: false, until: undefined, start: Math.max(from, old.start ?? 0), pauses: [] }, id, h.now)];
    return card(state, `Start ${who}'s ${mealOf(old)} again from ${dateText(from)}, ${formatINR(old.rate ?? 0)} a meal?`, `${whoHi} ka ${mealOf(old)} ${dateText(from)} se phir shuru karein, ${formatINR(old.rate ?? 0)} ka?`, effects, [`Started again: ${who}, ${mealOf(old)}.`, `Phir shuru: ${whoHi}, ${mealOf(old)}.`], countChanges(ctx, effects, from, h.now), [id]);
  }
  const from = h.w.from ?? addDays(today, 1), id = newId('u');
  const effects = subs.map((s) => changedPlan(s, { pauses: s.pauses.flatMap((p) => (p.to < from ? (h.w.from !== undefined && p.to >= today && p.from <= h.now ? [{ ...p, to: from - 1 }] : [p]) : p.from >= from ? [] : [{ ...p, to: from - 1 }])) }, id, h.now));
  return card(state, `Start ${who}'s ${mealWord(subs)} again from ${dateText(from)}?`, `${whoHi} ka ${mealWord(subs)} ${dateText(from)} se phir shuru karein?`, effects, [`Starts ${dateText(from)}: ${who}, ${mealWord(subs)}.`, `${dateText(from)} se shuru: ${whoHi}, ${mealWord(subs)}.`], countChanges(ctx, effects, from, h.now), [id]);
}

/** "agle hafte se sirf dinner lega, lunch band", "lunch ki jagah dinner": one meal ends the day before the other starts. */
function swap(state: EngineState, ctx: WorkCtx, h: Heard, source: Source): Result | null {
  const c = h.people[0], t = h.t, only = /\b(?:sirf|only|bas|just) (?:\w+ )?(lunch|din+er|breakfast)/.exec(t)?.[1], inst = /(lunch|din+er)\w* (?:ki jagah|ke badle|ke bajay|ke bajaye)(?: \w+)? (lunch|din+er)/.exec(t) ?? /(?:change|badal\w*) .*?(lunch|din+er) (?:to|se) (lunch|din+er)/.exec(t), off = /(lunch|din+er)\w* (?:ko |plan |tiffin )?(?:band|cancel|stop|nahi|rok)/.exec(t)?.[1] ?? /(?:stop|no) (lunch|din+er)/.exec(t)?.[1];
  const m = (x?: string): Meal | undefined => (x ? (/^lunch/.test(x) ? 'lunch' : /^din/.test(x) ? 'dinner' : 'breakfast') : undefined);
  // "sirf dinner band karo", "sirf lunch 3 din rok do": the meal that stops, not the one that stays
  if (!inst && only && (/\bbhi\b/.test(t) || PAUSE.test(t.slice(t.search(/\b(?:sirf|only|bas|just)\b/)).split(/\b(?:lunch|din+er|breakfast)\w*\b/)[1] ?? ''))) return null;
  const to = m(inst?.[2]) ?? m(only), from0 = m(inst?.[1]) ?? (off && m(off) !== to ? m(off) : undefined), live = livePlans(ctx, c.id, h.now);
  if (!to || (!from0 && !live.some((s) => mealOf(s) !== to))) return null;
  const drop = live.filter((s) => (from0 ? mealOf(s) === from0 : mealOf(s) !== to)), keep = live.find((s) => mealOf(s) === to), today = dayStart(h.now);
  if (!drop.length) return keep ? info(state, `${first(c)} already takes ${to} only.`, `${first(c)} pehle se sirf ${to} lete hain.`) : null;
  const start = h.w.from ?? addDays(today, 1), id = newId('u'), model = drop[0], said = priceIn(t), own = listPrice(ctx, to, c.diet), rate = said && !said.month ? said.rate : own && model.rate === listPrice(ctx, mealOf(model), c.diet) ? own : model.rate;
  const effects: Effect[] = drop.map((s) => changedPlan(s, start <= today ? { stopped: true } : { until: addDays(start, -1) }, id, h.now));
  if (!keep) effects.push({ type: 'subscription', next: { ...model, id: newId('sub'), meal: to, item: itemFor(to), start, until: undefined, rate, pauses: [], done: [], skipped: [], out: [], log: [], billed: undefined, createdAt: h.now, source, change: { id: `${id}b`, at: h.now, before: null } } });
  return card(state, `${c.name}: only ${to} from ${dateText(start)}, no ${mealWord(drop)}${keep ? '' : `, ${formatINR(rate ?? 0)} a meal`}. Change?`, `${c.name}: ${dateText(start)} se sirf ${to}, ${mealWord(drop)} band${keep ? '' : `, ${formatINR(rate ?? 0)} ka`}. Badal dein?`, effects, [`Changed: ${first(c)}, only ${to} from ${dateText(start)}.`, `Badal diya: ${first(c)}, ${dateText(start)} se sirf ${to}.`], countChanges(ctx, effects, start, h.now), keep ? [id] : [id, `${id}b`]);
}

function newPlan(state: EngineState, ctx: WorkCtx, h: Heard, source: Source, once: boolean): Result | null {
  const c = h.people[0], lang = state.lang, name = c?.name ?? h.name, today = dayStart(h.now);
  if (!name) return null;
  if (h.people.length > 1) return info(state, 'One person at a time for a new plan, please.', 'Naya plan ek baar mein ek hi ka boliye.');
  const days = once ? undefined : planDays(h.t.replace(/^(.*?)\b(\S+) se\b(?! (?:\S+ )?(?:tak|shu|shani|shukra|fri|sat))/, (x, _a, b) => (WEEKDAYS.some(([re]) => re.test(` ${b} `)) ? x.replace(b, ' ') : x)));
  let start = h.w.from ?? (once ? today : addDays(today, 1));
  if (days && h.w.from !== undefined && !/\b(?:kal|aj|parso|tarikh|agl\w*|today|tomorrow)\b/.test(h.t)) start = addDays(today, 1);
  if (start < today) start = today;
  let qty = countIn(h.t) ?? 1; const live = c ? livePlans(ctx, c.id, h.now) : [];
  if (!c && !once) {
    const two = (/\b(\d{2,3}) (?:aur|and|or) (\d{2,3})\b/.exec(h.t) ?? []).slice(1).map(Number);
    const price0 = priceIn(h.t), pm = price0 && perMeal(price0, days), terms0 = /\b(?:mahin\w*|month\w*)\b/.test(h.t) ? 'monthly' as const : /\b(?:haft\w*|week\w*)\b/.test(h.t) && !/\b(?:agl|next)/.test(h.t) ? 'weekly' as const : undefined, pf = prefsIn(h.t);
    return startIntake(state, { ...alsoSaid(h.text), name, meals: h.meal.length ? h.meal : undefined, days: specialDays(h.t).veg || specialDays(h.t).fast ? undefined : days ?? (EVERYDAY.test(h.t) ? [0, 1, 2, 3, 4, 5, 6] : undefined), start: h.w.from !== undefined && (!(specialDays(h.t).veg || specialDays(h.t).fast) || /\b(?:aj|kal|parso) se\b|\bfrom\b/.test(h.t)) ? start : undefined, until: h.w.n && h.w.n > 1 ? addDays(start, h.w.n - 1) : undefined, qty: qty > 1 ? qty : undefined, rates: two.length === h.meal.length && two.length > 1 ? Object.fromEntries(h.meal.map((m, i) => [m, two[i]])) : pm && !price0!.month && h.meal.length > 1 && mealPrices(h.t, h.meal) ? mealPrices(h.t, h.meal) : pm && h.meal.length ? Object.fromEntries(h.meal.map((m) => [m, pm.rate])) : undefined, terms: terms0, prefs: pf.length ? pf : undefined }, ctx, source, h.now);
  }
  if (!h.meal.length) {
    if (once && live.length === 1) h.meal.push(mealOf(live[0]));
    else return question(state, `${name} ke liye ${once ? `${qty} extra tiffin ${h.w.from !== undefined ? h.text : ''}` : h.text}`.replace(/\s+/g, ' '), `${name.split(' ')[0]}: lunch or dinner?`, `${name.split(' ')[0]}: lunch ya dinner?`, [chip('Lunch', 'lunch'), chip('Dinner', 'dinner'), chip('Both (Dono)', 'lunch aur dinner')]);
  }
  // "Priya wants 2 lunches tomorrow": two in all, so one more than the plan
  const has = once && qty > 1 && c && !/\b(?:extra|aur|more|additional|guest\w*|mehman\w*)\b/.test(h.t) ? boardOf(ctx, start).meals.flatMap((g) => g.rows).filter((r) => r.customer.id === c.id && h.meal.includes(r.meal)).reduce((n, r) => n + r.qty, 0) : 0;
  if (has && qty > has) qty -= has;
  const said = priceIn(h.t), want = once ? h.meal : h.meal.filter((m) => !live.some((s) => mealOf(s) === m));
  if (!once && !want.length) {
    const s = live.find((x) => h.meal.includes(mealOf(x)))!;
    if (said && !said.month && said.rate !== s.rate) return newRate(state, ctx, h, said.rate);
    const many = countIn(h.t);
    if (many && many !== qtyOf(s)) {
      const id = newId('u'), from = h.w.from ?? today, effects = [changedPlan(s, { qty: many }, id, h.now)];
      return card(state, `${c!.name}: ${many} ${mealOf(s)} tiffin${many > 1 ? 's' : ''} each time, not ${qtyOf(s)}. Change?`, `${c!.name}: ab har baar ${many} ${mealOf(s)}, ${qtyOf(s)} nahi. Badal dein?`, effects, [`Changed: ${first(c!)}, ${many} ${mealOf(s)} each time.`, `Badal diya: ${first(c!)}, har baar ${many} ${mealOf(s)}.`], countChanges(ctx, effects, from, h.now), [id]);
    }
    return info(state, `${first(c!)} already has a ${mealOf(s)} plan: ${planLine(s, h.now)}.`, `${first(c!)} ka ${mealOf(s)} plan pehle se hai: ${planLine(s, h.now)}.`, { navigate: undefined });
  }
  const each = want.length > 1 && said ? mealPrices(h.t, want) : undefined, menu = menuRates(ctx.profile, c?.diet, want).rates;
  const price = (m: Meal) => (each?.[m] ? { rate: each[m]!, note: '' } : said && !each ? perMeal(said, days) : { rate: live.find((s) => mealOf(s) === m)?.rate ?? menu[m] ?? live[0]?.rate ?? 0, note: '' });
  if (want.some((m) => !price(m).rate)) return question(state, h.text, `${name.split(' ')[0]}: what is the price of one ${want[0]}?`, `${name.split(' ')[0]}: ek ${want[0]} kitne ka?`, [80, 90, 100, 120].map((n) => chip(`₹${n}`, `${n} rupaye per meal`)));
  const terms = /\b(?:mahin\w*|month\w*)\b/.test(h.t) ? 'monthly' as const : /\b(?:haft\w*|week\w*)\b/.test(h.t) && !/\bagl/.test(h.t) ? 'weekly' as const : undefined, until = !once && h.w.n && h.w.n > 1 ? addDays(start, h.w.n - 1) : once ? (h.w.to ?? start) : undefined;
  const effects: Effect[] = [], cid = c?.id ?? newId('c'), ids: string[] = [], isNew = !c;
  if (isNew) effects.push({ type: 'customer', customer: { id: cid, name, aliases: [], createdAt: h.now } });
  for (const m of want) { const id = newId('u'); ids.push(id); effects.push({ type: 'subscription', next: { id: newId('sub'), customerId: cid, item: itemFor(m), meal: m, schedule: '', repeat: days ? 'weekly' : 'daily', days, qty, start, until, once: once || undefined, terms, rate: price(m).rate, pauses: [], createdAt: h.now, source, change: { id, at: h.now, before: null } } }); }
  const p = price(want[0]), same = want.every((m) => price(m).rate === p.rate), costs = same ? `${formatINR(p.rate)} a meal${p.note}` : want.map((m) => `${m} ${formatINR(price(m).rate)}`).join(', '), costsHi = same ? `ek ${formatINR(p.rate)} ka` : want.map((m) => `${m} ${formatINR(price(m).rate)}`).join(', '), meal = listOf(want), tag = isNew ? ' (new)' : '', tagHi = isNew ? ' (naya)' : '', n = qty > 1 ? `${qty} × ` : '';
  const changes = countChanges(ctx, effects, start, h.now);
  if (once) return card(state, `${name}${tag}: ${qty}${isNew ? '' : ' extra'} ${meal}${qty > 1 ? (meal === 'lunch' ? 'es' : 's') : ''} ${dayWords(start, h.now)[0]}${has ? ` (${qty + has} in all)` : ''}, ${formatINR(p.rate)} each. Add?`, `${name}${tagHi}: ${dayWords(start, h.now)[1]} ${qty}${isNew ? '' : ' extra'} ${meal}, ${formatINR(p.rate)} ka. Jodein?`, effects, [`Added: ${qty}${isNew ? '' : ' extra'} ${meal} for ${name.split(' ')[0]}.`, `Jod diya: ${name.split(' ')[0]} ka ${qty}${isNew ? '' : ' extra'} ${meal}.`], changes, ids);
  const r = card(state, `${name}${tag}: ${n}${meal} from ${dateText(start)}, ${daysText(days)}, ${costs}${until ? `, till ${dateText(until)}` : ''}${terms ? `, billed ${terms}` : ''}. Start?`,
    `${name}${tagHi}: ${dateText(start)} se ${n}${meal}, ${daysText(days) === 'every day' ? 'roz' : daysText(days)}, ${costsHi}${until ? `, ${dateText(until)} tak` : ''}. Shuru karein?`, effects, [`Started: ${name}, ${meal} from ${dateText(start)}.`, `Shuru: ${name}, ${dateText(start)} se ${meal}.`], changes, ids);
  const hint = isNew ? (lang === 'hi' ? 'Pata aur phone baad mein customer ke page par jodein.' : 'Add the address and phone on the customer’s page.') : !said ? (lang === 'hi' ? 'Daam aapke meal plan se hai. Alag ho toh daam boliye.' : 'This is the price on your meal plans. Say a price to change it.') : undefined;
  return { ...r, reply: { ...r.reply, hint } };
}
/** The meal that is off when the other one stays: "lunch band, dinner chalega", "sirf raat ka bhejna, dopahar ka nahi". */
function sides(t: string): Meal | undefined {
  const at = MEALS.flatMap((m) => { const x = { lunch: LUNCH, dinner: DINNER, breakfast: BREAK }[m].exec(t); return x ? [{ m, i: x.index }] : []; }).sort((a, b) => a.i - b.i);
  if (at.length !== 2) return undefined;
  const a = t.slice(at[0].i, at[1].i), b = t.slice(at[1].i), off = (x: string) => PAUSE.test(x) || NO.test(x), on = (x: string) => !off(x) && /\b(?:chahiy?e|chaleg\w*|chalu|bhej\w*|den[ai]|do|continu\w*|raheg\w*|lega|legi|leng\w*|yes|only|send|is (?:ok|on))\b/.test(x);
  return off(a) && on(b) ? at[0].m : on(a) && off(b) ? at[1].m : undefined;
}
/** A person's food that changed: no longer Jain, veg from now on, non-veg on one more day, or veg for one day only. */
function dietChange(state: EngineState, ctx: WorkCtx, h: Heard, text: string, asks: boolean, price: boolean, deliver: boolean, source: Source): Result | null {
  const { t, now } = h, c = h.people[0]; if (h.people.length !== 1 || asks || price || deliver || PLAN.test(t)) return null;
  const NV = '(?:non ?ve[gj]\\w*|nonve[gj]\\w*)', nv = new RegExp(`\\b${NV}\\b`).test(t), bare = t.replace(new RegExp(`\\b${NV}\\b`, 'g'), ' '), veg = /\b(?:veg|vegetarian|shakahar\w*)\b/.test(bare), jain = /\bjain\b/.test(t);
  if (!nv && !veg && !jain) return null;
  if (/\b(?:upva\w*|vrat|fast\w*)\b/.test(t)) return null;
  const days = WEEKDAYS.filter(([re]) => re.test(t)).map(([, d]) => d), was = { diet: c.diet, vegDays: c.vegDays }; let to: { diet?: Customer['diet']; vegDays?: number[] } | undefined;
  const once = !days.length && !/\b(?:se|ab|from|har|roz|hamesha)\b/.test(t) && /\b(?:aj|today|kal|tomorrow|parso)\b/.test(t);
  if (once) {
    const d = h.w.from ?? dayStart(now), what = jain ? 'Jain' : nv && !veg ? 'non-veg' : 'veg', text2 = `${c.name}: ${what} food ${dateText(d)} only`, id = newId('t');
    return card(state, `For ${dayWords(d, now)[0]} only, so ${first(c)}'s usual food stays as it is. Add a to-do: ${what} food for ${first(c)}?`, `Sirf ${dayWords(d, now)[1]} ke liye, ${first(c)} ka roz ka khana wahi rahega. To-do likh dein: ${first(c)} ko ${what} khana?`, [{ type: 'task', task: { id, kind: 'reminder', text: text2, customerId: c.id, dueAt: Math.max(d + 8 * 3600000, now), createdAt: now, status: 'open', source, heard: text } }], [`To-do added: ${text2}.`, `To-do likh diya: ${text2}.`], [], [id]);
  }
  if (nv && days.length && /\b(?:baki|rest|other|otherwise|warna)\b/.test(t) && veg) to = { diet: 'nonveg', vegDays: [0, 1, 2, 3, 4, 5, 6].filter((d) => !days.includes(d)) };
  else if (nv && days.length && !veg && !NO.test(t)) to = { diet: 'nonveg', vegDays: (c.diet === 'nonveg' ? c.vegDays ?? [] : [0, 1, 2, 3, 4, 5, 6]).filter((d) => !days.includes(d)) };
  else if (days.length) return null;
  else if (jain && /\bjain (?:khana |food )?(?:nahi|nahin|not|mat)\b|\b(?:not|no longer|isn't) (?:a )?jain\b/.test(t)) { if (!nv && !veg) return done(state, say(state.lang, 'ask', `${first(c)} is not Jain any more: veg or non-veg?`, `${first(c)} ab jain nahi: veg ya non-veg?`, { chips: [chip('Veg', `${c.name} veg hai`), chip('Non-veg', `${c.name} nonveg hai`)] })); to = { diet: nv ? 'nonveg' : 'veg' }; }
  else if (nv && (new RegExp(`\\b${NV} (?:khana |food )?(?:nahi|nahin|mat|band|chh?od\\w*|quit)\\b|\\b(?:no|not|stopped|quit|left) (?:eating )?${NV}\\b`).test(t) || /\b(?:sirf|only|pure) veg\b/.test(bare))) to = { diet: 'veg', vegDays: undefined };
  else if (nv && (/\b(?:koi|no) veg (?:din|days?)\b/.test(bare) || /\b(?:pura|puri|roz|har din|every day|fully) (?:non)/.test(t))) to = { diet: 'nonveg', vegDays: undefined };
  if (!to) return null;
  const next = { ...c, ...was, ...to }, same = next.diet === c.diet && (next.vegDays ?? []).join() === (c.vegDays ?? []).join();
  if (same) return info(state, `${c.name} is already ${dietText(c)}. Nothing changed.`, `${c.name} pehle se ${dietText(c)} hai.`);
  const effects: Effect[] = [{ type: 'customer_info', customerId: c.id, change: { diet: next.diet, vegDays: next.vegDays } }];
  return card(state, `${c.name}: ${dietText(next)}. Save?`, `${c.name}: ${dietText(next)}. Likh dein?`, effects, [`Saved: ${first(c)}, ${dietText(next)}.`, `Likh liya: ${first(c)}, ${dietText(next)}.`], [{ label: 'Food', from: dietText(c) || 'not said', to: dietText(next) }]);
}
/** "ab teekha chalega", "will have rice now", "extra roti nahi chahiye": a note on the food that no longer holds. */
function prefsOff(state: EngineState, h: Heard): Result | null {
  const c = h.people[0], { t } = h, have = c.prefs ?? []; if (h.people.length !== 1 || !have.length) return null;
  const about = FOODS.filter(([re]) => re.test(t)).map(([, w]) => w), of = (p: string) => p.replace(/^(?:no|less|extra) | allergy$/g, '');
  const free = /\b(?:will have|can have|can eat|will eat)\b|\bab\b.*\b(?:chaleg\w*|khayeg\w*|khaeg\w*)\b|\b(?:less|no|extra|kam) \w+ (?:hata\w*|remove)\b|\bremove (?:less|no|extra)\b/.test(t) && !/\b(?:nahi|nahin|won't|not) (?:chaleg|khay|khaeg)/.test(t);
  const gone = have.filter((p) => about.includes(of(p)) && !/ allergy$/.test(p) && (free || (/^extra /.test(p) && /\bextra \w+ (?:nahi|nahin|mat|band|hata\w*)\b|\bno (?:more )?extra\b/.test(t))));
  if (!gone.length) return null;
  const left = have.filter((p) => !gone.includes(p));
  return card(state, `${c.name}: remove "${gone.join(', ')}"?`, `${c.name}: "${gone.join(', ')}" hata dein?`, [{ type: 'customer_info', customerId: c.id, change: { prefs: left } }], [`Removed: ${first(c)}, ${gone.join(', ')}.`, `Hata diya: ${first(c)}, ${gone.join(', ')}.`], [{ label: 'On the kitchen list', from: have.join(', '), to: left.join(', ') || 'nothing special' }]);
}
function newRate(state: EngineState, ctx: WorkCtx, h: Heard, rate: number): Result | null {
  const c = h.people[0], subs = aboutPlans(ctx, c, h); if (!subs.length) return null;
  const id = newId('u'), effects = subs.map((s) => changedPlan(s, { rate }, id, h.now));
  return card(state, `${c.name}'s ${mealWord(subs)}: ${formatINR(subs[0].rate ?? 0)} → ${formatINR(rate)} a meal. Change?`, `${c.name} ka ${mealWord(subs)}: ab ek ${formatINR(rate)} ka. Badal dein?`, effects, [`New price: ${first(c)}, ${formatINR(rate)} a meal.`, `Naya daam: ${first(c)}, ${formatINR(rate)}.`], [{ label: 'Applies to', to: 'Meals delivered from now on' }], [id]);
}

// ---------------------------------------------------------------- the one entry point

export function tiffinStep(state: EngineState, text: string, ctx: WorkCtx, source: Source): Result | null {
  const r0 = step(state, text, ctx, source), w0 = r0?.state.work;
  // "sorry, galat bola, Rohit ka pahuncha": what was already saved stays until it is undone, and the card says so
  const r = r0 && w0?.at === 'confirm' && /\b(?:galat|sorry|wrong|mistake)\b/i.test(text) ? { ...r0, reply: { ...r0.reply, hint: state.lang === 'hi' ? 'Pehle wali entry abhi bhi likhi hui hai. Galat thi toh use undo karein.' : 'The earlier entry is still saved. Undo it if it was wrong.' } } : r0, w = r?.state.work;
  // the card remembers its sentence, so that "nahi, 5 din" can correct it
  return r && w?.at === 'confirm' && w.d.k === 'effects' ? { ...r, state: { ...r.state, work: { ...w, d: { ...w.d, heard: text } } } } : r;
}
/** A short correction to the sentence on the card: the days, the meal, or the price. */
export function mendTiffin(heard: string, text: string): string | undefined {
  const t = plain(figures(text)), words = t.trim().split(' ');
  if (words.length > 6 || /\b(?:ka|ki|ko|ne|bhi|from|for)\b/.test(t) && !/^ (?:nahi|nahin|no)\b/.test(t)) return undefined; // another sentence, not a correction
  let s = figures(heard); const was = plain(s);
  const days = new RegExp(`\\b(?:\\d+|ek|do) ${NUMDAY}\\b`).exec(t), meal = MEALS.filter((m) => ({ lunch: LUNCH, dinner: DINNER, breakfast: BREAK }[m].test(t))), day = /\b(?:aj|kal|parso|today|tomorrow)\b/.exec(t)?.[0], price = days ? undefined : /\b(\d{2,5})\b/.exec(t)?.[1];
  const had = new RegExp(`\\b(\\d+|ek|do|one|two|three|a) ${NUMDAY}\\b`, 'i');
  const few = /^ (?:(?:nahi|nahin|no|not) )?(\d{1,2})(?: (?:hi|only))? $/.exec(t)?.[1], PAYS = /\b(?:ne|from|se|paid|gave)\b.*\b(?:diy[ae]|di|paid|gave|mil[ae])\b|\bpaid\b/;
  if (few && countIn(was) && !PAUSE.test(was)) s = s.replace(/\b(?:\d+|ek|do)\b(?= (?:extra |aur )?(?:tif|lunch|din+er|dab|meal|thali|khan))/i, few);
  else if (PAYS.test(was) && !LUNCH.test(was) && !DINNER.test(was) && !FOOD.test(was) && (price || /\b(?:upi|cash)\b/.test(t))) s = price ? s.replace(/\b\d{2,5}\b/, /(\d+) $/.exec(t)?.[1] ?? price) : s.replace(/\b(?:cash|upi)\b/i, /\b(upi|cash)\b(?!.*\b(?:upi|cash)\b)/.exec(t)![1]);
  else if (days && (PAUSE.test(was) || NO.test(was))) s = had.test(s) ? s.replace(had, days[0]) : `${s} ${days[0]}`;
  else if (meal.length && (LUNCH.test(was) || DINNER.test(was)) && !/\b(?:sirf|only)\b/.test(was)) s = s.replace(/\b(?:lunch|dinner)(?: (?:aur|and) (?:lunch|dinner))?\b/i, meal.join(' aur '));
  else if (price && !/\b(?:din|days?|tarikh|baje)\b/.test(t)) s = `${s.replace(/\b\d{2,5}(?= ?(?:rup|rs|per|ka\b|ke\b|\.|$))/gi, '').replace(/\b(?:rupees|rupaye|rupay|rs|per meal)\b/gi, '')} ${price} rupees per meal`;
  else if (day && PAUSE.test(was) && /\b(?:aj|aaj|kal|parso|today|tomorrow)\b/i.test(s)) s = s.replace(/\b(?:aj|aaj|kal|parso|today|tomorrow)\b/i, day === 'aj' ? 'aaj' : day);
  else return undefined;
  return s === figures(heard) ? undefined : s;
}
function step(state: EngineState, text0: string, ctx: WorkCtx, source: Source): Result | null {
  const text = mendWords(text0, ctx.customers);
  const now = ctx.now?.getTime() ?? Date.now(), h = hear(text, ctx, state.lang, now), { t } = h;
  const food = FOOD.test(t) || h.meal.length > 0, plan = PLAN.test(t), deliver = DELIVER.test(t), named = h.people.length > 0, anyone = named || !!h.unsure || !!h.name;
  const no = NO.test(t), asks = HOWMANY.test(t) || WHO.test(t) || /\?|\b(?:kya|kab|batao|bata|dikhao|dikha|sunao|show|tell|what|when)\b/.test(`${t}${/\?\s*$/.test(text) ? '?' : ''}`), earn = /\b(?:kama\w*|earn\w*|revenue|income|collection|bikri|galla|sale|sales)\b/.test(t);
  const joins = /\b(?:naya|nayi|new|add|jod\w*|badha)\b/.test(t);
  if (h.stranger && !joins) return done(state, say(state.lang, 'ask', `${h.name} is not in your book. Did you mean ${h.stranger.name}?`, `${h.name} aapki list mein nahi hai. Kya ${h.stranger.name}?`, { chips: [chip(h.stranger.name, text.replace(new RegExp(`\\b${h.name!.replace(' ', '\\s+')}\\b`, 'i'), h.stranger.name)), chip(`Add ${h.name}`, `naya customer ${h.name}`)] }));
  const todo = /\b(?:yad|remind\w*|reminder|call|fon|phone|kharid\w*|order|stock|lana|lani|lane)\b/.test(t);
  if (todo && !plan && !(named && PAUSE.test(t) && food)) return null;

  const pay1 = moneyFirst(state, ctx, h, source) ?? bothFacts(state, ctx, h, source, (x) => step(state, x, ctx, source)); if (pay1) return pay1;
  if (!named && !h.unsure && !asks && /\b(?:cancel|delete|remove|hata\w*|mita\w*)\b/.test(t) && !/\b(?:last|pic+h+l\w*|entry|galat|undo|abhi wal\w*)\b/.test(t)) {
    if (h.name && (food || plan)) return done(state, say(state.lang, 'ask', `${h.name} is not in your book, so nothing changed. Whose tiffin is it?`, `${h.name} aapki list mein nahi hai, isliye kuch nahi badla. Kiska tiffin?`));
    if (/\b(?:sab|sabhi|everything|all|sara)\b/.test(t) && !food && h.w.from === undefined) return info(state, 'Nothing was cancelled. Say whose meal and which day, or "undo" to take back the last entry.', 'Kuch cancel nahi hua. Boliye kiska aur kis din ka, ya pichhli entry ke liye "undo".');
  }

  // ---- "naya customer": the form, filled by voice or by touch
  if (/\b(?:nay[aei]|new|add)\b/.test(t) && /\b(?:customer\w*|grahak\w*|kastamar)\b/.test(t) && !asks && !price0(t) && !named && !food && !plan) {
    const name = /\b(?:customer|grahak|kastamar)\b(?: (?:jodo|jodna hai|add karo|add karna hai|hai|ka naam|banao|named|called))?\s*(.*)$/i.exec(text.replace(/\d[\d ]{8,}/g, ' '))?.[1].replace(/^.*$/, noDiet).replace(/\b(?:jodo|jod do|jodna|add|karo|karna|hai|banao|ka|naam|number|phone)\b/gi, ' ').replace(/[^\p{L}\p{M} ]/gu, ' ').trim().split(/\s+/).filter(Boolean).slice(0, 3) ?? [];
    return startIntake(state, { ...alsoSaid(text), name: name.length ? name.map((x) => commonName(x) ?? titleCase(x)).join(' ') : h.name }, ctx, source, now);
  }
  // ---- questions about two people, about what someone eats, and about someone who is not in the book
  if (h.people.length > 1 && asks && /\b(?:baki|due|dues|owe\w*|hisab|udhar|balance)\b/.test(t) && !FOOD.test(t) && !/\b(?:lunch|din+er|breakfast)\w*\b/.test(t)) {
    const rows = h.people.map((c) => ({ c, b: balanceOf(ctx.ledger, c.id) })), sum = rows.reduce((n, x) => n + Math.max(0, x.b), 0), money = (n: number) => (n < 0 ? `${formatINR(-n)} advance` : formatINR(n));
    return info(state, `${listOf(rows.map((x) => `${first(x.c)} ${money(x.b)}`))}: ${formatINR(sum)} due in all.`, `${listOf(rows.map((x) => `${first(x.c)} ${money(x.b)}`), 'aur')}: kul ${formatINR(sum)} baaki.`, { changes: rows.map((x) => ({ label: x.c.name, to: money(x.b) })) });
  }
  if (h.people.length === 1 && asks && !price0(t) && /\b(?:veg|nonveg|jain|allergy|khat[aei]|pasand)\b/.test(t) && !h.w.from) return about(state, ctx, h.people[0], h);
  if (!named && !h.unsure && h.name && HOWMANY.test(t) && /\b(?:baki|due|dues|owe\w*|udhar)\b/.test(t) && !food && new RegExp(`\\b${h.name.split(' ')[0]}\\b`, 'i').test(text)) return info(state, `${h.name} is not in your book.`, `${h.name} aapki list mein nahi hai.`);
  if (!named && !h.unsure && !food && (/\b(?:kul|total)\b.*\bbak\w*\b/.test(t) || (WHO.test(t) && /\b(?:pais[ae]|rupa\w*|payment)\b/.test(t) && /\blen[ae]\b/.test(t)))) return duesList(state, ctx);
  // ---- questions about the day
  if (named && h.people.length === 1 && h.toks.length <= 3 && h.people[0].name.toLowerCase().split(' ').concat('ji').some((w) => w === t.trim()) || named && t.trim() === h.people[0].name.toLowerCase()) return about(state, ctx, h.people[0], h);
  if (!named && !h.unsure && !h.stranger) {
    const past = pastIn(t, now), cash = earn || /\b(?:pais[ae]|rupa\w*|rupe\w*|payment|money|kamay\w*)\b/.test(t), moneyWho = WHO.test(t) && cash;
    if (past && !moneyWho && !/\d/.test(t) && !PAUSE.test(t) && (cash ? earn || asks : asks && (food || deliver))) return pastTotals(state, ctx, h, past, cash);
    if (/\b(?:summary|samari|report|saransh)\b/.test(t)) return /\b(?:mahin\w*|month\w*|haft\w*|week\w*)\b/.test(t) ? earnings(state, ctx, h) : info(state, ...tiffinBrief(ctx, now));
    if (earn && asks && !/\b\d/.test(t)) return earnings(state, ctx, h);
    if ((HOWMANY.test(t) || WHO.test(t)) && /\b(?:baki|pending|due|dues|owe\w*|udhar|dene|lene)\b/.test(t) && /\b(?:pais[ae]|payment\w*|rupa\w*|owe\w*|udhar|dues?|bill|fees|hisab|money)\b/.test(t) && !food) return duesList(state, ctx);
    if (WHO.test(t) && /\b(?:pais[ae]|payment\w*|paid|pay)\b/.test(t) && /\b(?:kiya|kiye|diy[ae]|di|paid|pay|aya|mila|mile|de rah\w*|det[aei])\b|n't/.test(t) && !food) return no || /n't/.test(t) ? duesList(state, ctx) : whoPaid(state, ctx, h);
    if ((WHO.test(t) || HOWMANY.test(t)) && /\b(?:owe\w*|baki|udhar|outstanding|dues)\b/.test(t) && !food && !deliver && !h.name || !h.name && /^ (?:sab ka |pura )?(?:khata|hisab|udhar(?: ki)? list|kis ki list)(?: (?:dikha\w*|batao|bata do|sunao|kholo))? $/.test(t)) return duesList(state, ctx);
    if (WHO.test(t) && food && !MONEY.test(t.replace(/\bbaki\b/g, '')) && /\b(?:baki|left|bach[aei])\b/.test(t)) return leftToday(state, ctx, h);
    if ((WHO.test(t) || asks) && /\b(?:chh?ut+i\w*|paus\w*|off|band)\b/.test(t) && !/\b(?:kar do|karo|rakh)\b/.test(t)) {
      const at = h.w.from ?? now, b = boardOf(ctx, at), n = [...new Map(b.off.map((x) => [x.customer.id, x])).values()], [en, hi] = dayWords(at, now);
      return info(state, n.length ? `Off ${en}: ${listOf(n.map((x) => first(x.customer)))}.` : `Nobody is off ${en}.`, n.length ? `${hi} chhutti par: ${listOf(n.map((x) => first(x.customer)), 'aur')}.` : `${hi} koi chhutti par nahi hai.`, { changes: n.map((x) => ({ label: x.customer.name, to: x.until! >= FOREVER ? 'until restarted' : `till ${dateText(x.until!)}` })) });
    }
    if (/\b(?:backlog|beklog|pichhla baki|reh gay\w*|late)\b/.test(t) && (asks || /\bbacklog\b/.test(t))) {
      const late = backlogOf(ctx, now);
      return info(state, late.length ? `${late.length} ${late.length > 1 ? 'meals are' : 'meal is'} in the backlog.` : 'No backlog. Every meal is accounted for.', late.length ? `${late.length} tiffin backlog mein hain.` : 'Koi backlog nahi. Har tiffin ka hisaab hai.', { changes: late.slice(0, 8).map((r) => ({ label: `${first(r.customer)}, ${r.meal}`, to: dateText(r.day) })) });
    }
    if (asks && (deliver || (food && /\b(?:ho gay\w*|hu[aei]|bache|left|remaining|bache?)\b/.test(t))) && !/\b(?:ban\w*|prepare)\b/.test(t)) return leftToday(state, ctx, h);
    if (asks && /\b(?:customer\w*|grahak\w*|subscription\w*|plan\w*|log)\b/.test(t) && HOWMANY.test(t) && !food) { const r = regulars(ctx, now); return info(state, `${r.length} customers have a plan.`, `${r.length} grahakon ka plan chal raha hai.`); }
    if ((food || (plan && h.w.from !== undefined)) && asks && !MONEY.test(t) && !h.name) return kitchen(state, ctx, h);
    if (food && asks && /\b(?:ban\w*|prepare|cook|make|pack)\b/.test(t)) return kitchen(state, ctx, h);
    if (!anyone && /\b(?:ban\w*|prepare|cook|pack)\b/.test(t) && HOWMANY.test(t)) return kitchen(state, ctx, h);
  }

  // ---- everybody at once: "sab ka lunch deliver ho gaya", "kal sabki chhutti"
  const went = /\b(?:raste|rasta) (?:mein|me|mai|par)\b|\bdelivery boy le (?:gay\w*|gai)\b|\b(?:nikal (?:gay\w*|gai|chuk\w*|diy\w*)|nikl\w*|dispatch\w*|ra[vw]ana\w*|out for|on (?:the|its) way|bhej (?:diy\w*|di|chuk\w*))\b/.test(t);
  const arrived = deliver || /\b(?:de (?:diy\w*|ay\w*|di)|mil (?:gay\w*|gai|chuk\w*)|delivered|di ?ya)\b/.test(t);
  const missed = (deliver && no) || (food && /\b(?:nahi|nahin|nai|not) mil[aei]\b/.test(t)) || /\b(?:ghar (?:par |pe )?(?:band|nahi|koi nahi)|tala|locked|wapas (?:le|la)\w*|(?:tif+in|dab+a) wapas (?!chalu|shuru)|miss\w*|fail\w*|not home)\b/.test(t) && (food || deliver);
  const cooking = /\b(?:ban rah\w*|bana rah\w*|pak rah\w*|banana (?:shuru|chalu|start)|cooking|preparing|started? (?:cooking|making))\b/.test(t), isReady = /\b(?:taiyar|tayar|taiar|ready|redi|ban (?:gay\w*|gai|chuk\w*|ke)|pai?c?k (?:ho|kar|hua)\w*|packed)\b/.test(t);
  const still = /\b(?:abhi|yet|still)\b/.test(t), later = /\b(?:karung\w*|kareng\w*|dung[ai]|deng[ei]|pahunchaung\w*|will|going to|gonna)\b|\b(?:karn[ae]|den[ae]|bhejn[ae]|pahunchan[ae]) (?:hai|hain|baki)\b/.test(t);
  if (!asks && (food || deliver) && !price0(t) && ((no && (isReady || cooking || went)) || (no && still && (missed || (food && /\bpahun?ch\w*|\bmil[ae]\b/.test(t)))) || (named && deliver && later && !no && !plan && !h.w.tomorrow))) return notYet(state, ctx, h);
  if ((food || ALL.test(t)) && !asks && !h.name && !no && (cooking || isReady) && !plan) return deliveries(state, ctx, h, cooking ? 'prep' : 'ready', source);
  if (!named && !h.name && !asks && h.meal.length && !ALL.test(t) && !no && (went || (deliver && arrived))) return deliveries(state, ctx, h, went ? 'out' : 'done', source);
  if (!named && ALL.test(t) && !asks && (food || deliver || went)) {
    if (missed) return deliveries(state, ctx, h, 'skipped', source);
    if (went) return deliveries(state, ctx, h, 'out', source);
    if (arrived) return deliveries(state, ctx, h, 'done', source);
  }
  if (!named && ALL.test(t) && !asks && PAUSE.test(t) && (food || /\bchh?ut+i\b/.test(t)) && h.w.from !== undefined) { h.people = regulars(ctx, now); if (h.people.length) return everyoneOff(state, ctx, h, source); }
  // "20 tarikh ko hum chhutti par hain": the owner is off, so the kitchen is closed
  if (!named && !h.unsure && !asks && h.w.from !== undefined && /\b(?:hum|ham|hamari|hamara|main|we|kitchen|rasoi)\b/.test(t) && /\b(?:chh?ut+i\w*|band|closed?|bahar|holiday)\b/.test(t)) { const r = regulars(ctx, now); if (r.length) { h.people = r; return everyoneOff(state, ctx, h, source); } }
  // food for somebody whose name was not caught: ask, instead of keeping half a sentence as a to-do
  if (!anyone && food && !asks && !no && !ALL.test(t) && !price0(t) && /\b(?:ko|usko|unko|isko|inko|use|ise)\b/.test(t) && /\b(?:roz\w*|daily|har|every|se|from|mahin\w*)\b/.test(t) && /\b(?:den[aei]|do|bhej\w*|lag\w*|chalu|shuru|start)\b/.test(t))
    return question(state, `${text.replace(/(?:^|\s)(?:\S+ ko|usko|unko|isko|inko|use|ise)(?=\s)/i, ' ').trim()}, naam hai`, 'Who is this tiffin for? Say or type the name.', 'Yeh tiffin kiske liye hai? Naam boliye.', []);
  if (!anyone) return null;
  // written in someone's khata: "party ka khana" is what it was for, not a meal of a plan
  if (named && price0(t) && !plan && /\budhar\w*\b|\bkhat[ae] (?:me|mein|main|mai|par|pe)\b/.test(t)) return null;

  // ---- which Neha?
  if (h.unsure) {
    if (!(food || plan || deliver || PAUSE.test(t) || went) || (MONEY.test(t) && !plan)) return null;
    const word = h.toks.find((x) => h.unsure!.every((c) => c.name.toLowerCase().split(' ').some((w) => w === x.raw.toLowerCase())))?.raw;
    if (!word) return null;
    return done(state, say(state.lang, 'ask', `Which ${titleCase(word)}?`, `Kaun si ${titleCase(word)}?`, { chips: h.unsure.slice(0, 5).map((c) => chip([c.name, c.flat, c.building].filter(Boolean).join(', '), text.replace(new RegExp(word, 'i'), c.name))) }));
  }

  const price = priceIn(t), pays = /\b(?:ne|from|paid|gave)\b/.test(t) && /\b(?:diy[ae]|di|de gay\w*|mil[ae]|paid|gave|jama|bhej\w*|advance|transfer\w*|chuka\w*)\b/.test(t) || /\bse\b.*\b(?:mil[ae]|liy[ae])\b/.test(t) || /\badvance\b/.test(t);
  // money that came in is the khata's work, unless it is more than is owed: then the rest is an advance
  if (named && price && pays && !no && !/\b(?:dega|degi|deng\w*|udhar\w*|wapas)\b/.test(t)) {
    const c = h.people[0], owes = balanceOf(ctx.ledger, c.id); if (h.people.length > 1 || price.rate <= Math.max(0, owes)) return null;
    const id = newId('e'), mode = /\b(?:upi|gpay|google|phonepe|paytm|online|transfer\w*)\b/.test(t) ? 'upi' as const : /\b(?:cash|nakad)\b/.test(t) ? 'cash' as const : undefined, adv = price.rate - Math.max(0, owes) + Math.max(0, -owes);
    return card(state, `${c.name} paid ${formatINR(price.rate)}${mode ? ` by ${mode === 'upi' ? 'UPI' : 'cash'}` : ''}. Correct?`, `${c.name} ne ${formatINR(price.rate)} diye. Sahi hai?`, [{ type: 'ledger', entry: { id, ts: now, customerId: c.id, kind: 'payment', delta: -price.rate, mode, source, heard: text, key: newId('k'), confirmed: { by: 'mic', at: now } } }], [`Saved: ${first(c)} paid ${formatINR(price.rate)}.`, `Likh liya: ${first(c)} ne ${formatINR(price.rate)} diye.`],
      [{ label: owes > 0 ? 'Owes' : 'Advance', from: formatINR(Math.abs(owes)), to: owes > 0 ? `₹0, ${formatINR(adv)} in advance` : formatINR(adv) }], [id]);
  }
  if (pays && price && !plan) return null;

  // ---- what they eat: "Neha mangalvaar ko veg", "Amit ka Thursday ko upvaas", "Priya jain hai"
  const dr = dietChange(state, ctx, h, text, asks, !!price, deliver, source); if (dr) return dr;
  const sp = specialDays(t), diet = sp.veg ? undefined : dietIn(t);
  if (named && h.people.length === 1 && !price && !deliver && !asks && (sp.veg || sp.fast || (diet && !PAUSE.test(t)))) {
    const c = h.people[0], fastFood = sp.fast ? (FASTFOOD.test(t) ? 'fasting' as const : NOFOOD.test(t) ? 'none' as const : undefined) : c.fastFood;
    if (sp.fast && !fastFood) return question(state, text, `${first(c)}, upvaas days: no tiffin, or fasting food?`, `${first(c)}, upvaas ke din: tiffin nahi, ya upvaas ka khana?`, [chip('No tiffin', 'tiffin nahi'), chip('Fasting food', 'upvaas ka khana')]);
    const change = { diet: sp.veg ? 'nonveg' as const : diet ?? c.diet, vegDays: sp.veg ?? c.vegDays, fastDays: sp.fast ?? c.fastDays, fastFood }, next = { ...c, ...change }, id = newId('u');
    const effects: Effect[] = [{ type: 'customer_info', customerId: c.id, change }, ...(sp.fast ? livePlans(ctx, c.id, now).map((s) => changedPlan(s, onDays(s, next, c), id, now)) : [])];
    return card(state, `${c.name}: ${dietText(next)}. Save?`, `${c.name}: ${dietText(next)}. Likh dein?`, effects, [`Saved: ${first(c)}, ${dietText(next)}.`, `Likh liya: ${first(c)}, ${dietText(next)}.`], countChanges(ctx, effects, dayStart(now), now), sp.fast ? [id] : []);
  }
  // ---- how they like their food
  if (named && !asks && !price && !deliver) { const off = prefsOff(state, h); if (off) return off; }
  const prefs = prefsIn(t);
  if (named && prefs.length && !price && !deliver && (!/\b(?:lunch|din+er|tiffin) nahi\b/.test(t)) && !asks) {
    const c = h.people[0], what = (p: string) => p.replace(/^(?:no|less|extra) | allergy$/g, ''), merged = [...(c.prefs ?? []).filter((p) => !prefs.some((q) => what(q) === what(p))), ...prefs];
    return card(state, `${c.name}: ${prefs.join(', ')}. Save for every meal?`, `${c.name}: ${prefs.join(', ')}. Har tiffin ke liye likh dein?`, [{ type: 'customer_info', customerId: c.id, change: { prefs: merged } }], [`Saved: ${first(c)}, ${merged.join(', ')}.`, `Likh liya: ${first(c)}, ${merged.join(', ')}.`], [{ label: 'On the kitchen list', to: merged.join(', ') }]);
  }

  // ---- one person, asked about
  if (named && h.people.length === 1 && asks && !PAUSE.test(t) && !price && !/\b(?:bhej\w*|send|whatsapp)\b/.test(t) && (food || plan || deliver || /\b(?:bill|hisab|baki|balance|kitn\w*)\b/.test(t))) return about(state, ctx, h.people[0], h);
  if (named && h.people.length === 1 && /\b(?:bill|hisab)\b/.test(t) && !price && !/\b(?:bhej\w*|send|whatsapp|likh\w*|clear|chuk\w*|pura|barabar|kar diya|de diya|diya)\b/.test(t)) return about(state, ctx, h.people[0], h);
  if (MONEY.test(t) && !plan && !price) return null;

  // "Soma ko lunch chahiye", "Soma ko teeno time khana dena hai": somebody new who wants meals from now on
  const starts = !named && !h.unsure && !!h.name && h.meal.length > 0 && /\bko\b/.test(t) && /\b(?:chahiy?e\w*|den[ai]|lagao|laga do)\b/.test(t) && (h.w.from === undefined || THRICE.test(t));
  const regular = (!named && joins) || starts || EVERYDAY.test(t) || /\b(?:roz\w*|daily|har|every|mahin\w*|month\w*|weekly|haft\w*|lagao|laga do|lagwa\w*|lagana|shuru|chalu|start\w*|new|naya|nayi)\b/.test(t), joining = !named && joins, extra = !joining && /\b(?:extra|ek aur|aur ek|\d+ aur|additional|guest\w*|mehman\w*)\b/.test(t), live = named ? livePlans(ctx, h.people[0].id, now) : [];

  if (named && !asks) {
    // "har budhvaar nahi", "sirf somvaar se shukravaar"
    const days = planDays(t);
    if (live.length && days && h.people.length === 1 && /\b(?:har|every|sirf|only|weekdays)\b/.test(t) && !price && !/\btak\b.*\b(?:paus|band|chhut)/.test(t)) {
      const subs = aboutPlans(ctx, h.people[0], h), off = no || PAUSE.test(t), id = newId('u'), c = h.people[0];
      const next = (s: Subscription) => (off ? (s.repeat === 'weekly' && s.days?.length ? s.days : [0, 1, 2, 3, 4, 5, 6]).filter((d) => !days.includes(d)) : days);
      if (subs.length && next(subs[0]).length) { const effects = subs.map((s) => changedPlan(s, { repeat: 'weekly', days: next(s), every: undefined }, id, now)); return card(state, `${c.name}'s ${mealWord(subs)}: ${daysText(next(subs[0]))}. Change?`, `${c.name} ka ${mealWord(subs)}: ${daysText(next(subs[0]))}. Badal dein?`, effects, [`Changed: ${first(c)}, ${daysText(next(subs[0]))}.`, `Badal diya: ${first(c)}, ${daysText(next(subs[0]))}.`], countChanges(ctx, effects, dayStart(now), now), [id]); }
    }
    if (extra && /\b(?:hata\w*|remove|cancel\w*|mat|nahi|rehne)\b/.test(t) && !prefsIn(t).length) {
      const c = h.people[0], one = ctx.subscriptions.filter((s) => s.customerId === c.id && s.once && !s.stopped && (s.until ?? 0) >= dayStart(now) && (!h.meal.length || h.meal.includes(mealOf(s)))), id = newId('u'), effects = one.map((s) => changedPlan(s, { stopped: true }, id, now));
      return one.length ? card(state, `Remove ${c.name}'s extra ${mealWord(one)}?`, `${c.name} ka extra ${mealWord(one)} hata dein?`, effects, [`Removed: ${first(c)}'s extra ${mealWord(one)}.`, `Hata diya: ${first(c)} ka extra ${mealWord(one)}.`], countChanges(ctx, effects, dayStart(now), now), [id]) : info(state, `${first(c)} has no extra tiffin, so nothing changed.`, `${first(c)} ka koi extra tiffin nahi hai.`);
    }
    if (/\b(?:lunch dinner|dinner lunch) (?:mein|me|time)\b|\b(?:lunch|dinner) (?:ko|at|in) (?:lunch|dinner) (?:mein|me|time)\b/.test(t)) return info(state, 'One meal cannot be moved to another time yet, so nothing changed. You can pause one and add an extra of the other.', 'Ek tiffin ka time abhi badla nahi ja sakta, isliye kuch nahi badla. Ek ko pause karke doosra extra jod sakte hain.');
    // "kal lunch nahi, dinner chahiye": only the one that is off
    const side = sides(t); let split = false;
    if (side && h.people.length === 1 && (h.w.to !== undefined || h.w.n || (h.w.from !== undefined && !/\b(?:se|from)\b/.test(t)))) { h.meal.splice(0, 9, side); split = true; }
    if (!split && h.people.length === 1 && live.length && h.meal.length) { const r = swap(state, ctx, h, source); if (r) return r; }
    if (missed) return deliveries(state, ctx, h, 'skipped', source);
    if (went && (food || deliver || live.length)) return deliveries(state, ctx, h, 'out', source);
    if (arrived && !no && !regular && !extra && (deliver || food) && !plan) return deliveries(state, ctx, h, 'done', source);
    if ((PAUSE.test(t) || (live.length && (FORGOOD.test(t) || (no && (h.w.n || (h.w.from !== undefined && (food || h.w.to !== undefined))))))) && !price && (food || plan || live.length) && !(RESUME.test(t) && !no && !/\b(?:paus\w*|band|rok\w*|chh?ut+i|skip)\b/.test(t))) return pause(state, ctx, h, source);
    // a day that was paused, and is wanted after all
    if (!no && !price && food && h.w.from !== undefined && !extra && countIn(t) === undefined && !/\b(?:se|from)\b/.test(t) && /\b(?:bhej\w*|den[ai]|de do|chahiy?e|lega|legi|send|banana|bana do|want\w*)\b/.test(t)) {
      const d = dayStart(h.w.from), subs = h.people.flatMap((c) => aboutPlans(ctx, c, h)).filter((s) => pausedOn(s, d + 1));
      if (subs.length) {
        const id = newId('u'), who = listOf(h.people.map(first)), effects = subs.map((s) => changedPlan(s, { pauses: s.pauses.flatMap((p) => (p.from > d + 1 || p.to < d + 1 ? [p] : [{ ...p, to: d - 1 }, { ...p, id: newId('p'), from: addDays(d, 1) }].filter((x) => x.to > x.from))) }, id, now));
        return card(state, `Send ${who}'s ${mealWord(subs)} ${dayWords(d, now)[0]} after all?`, `${who} ka ${mealWord(subs)} ${dayWords(d, now)[1]} bhejna hai?`, effects, [`On again ${dayWords(d, now)[0]}: ${who}, ${mealWord(subs)}.`, `${dayWords(d, now)[1]} chalu: ${who}, ${mealWord(subs)}.`], countChanges(ctx, effects, d, now), [id]);
      }
    }
    if (RESUME.test(t) && !price && !no) { const r = resume(state, ctx, h); if (r) return r; }
    if (/\b(?:renew\w*|aage badha\w*|extend\w*)\b/.test(t) && h.people.length === 1) {
      const c = h.people[0], subs = ctx.subscriptions.filter((s) => s.customerId === c.id && !s.once && (!h.meal.length || h.meal.includes(mealOf(s)))).slice(-2), n = h.w.n ?? 30, open = /\b(?:no end|without end|end date (?:nahi|hata\w*)|koi end)\b/.test(t);
      if (open && subs.length) { const id = newId('u'), effects = subs.map((s) => changedPlan(s, { stopped: false, until: undefined }, id, now)); return card(state, `${c.name}'s ${mealWord(subs)}: no end date. Change?`, `${c.name} ka ${mealWord(subs)}: koi aakhri din nahi. Badal dein?`, effects, [`Changed: ${first(c)}, no end date.`, `Badal diya: ${first(c)}, koi aakhri din nahi.`], countChanges(ctx, effects, now, now), [id]); }
      if (subs.length) { const id = newId('u'), end = (s: Subscription) => addDays(Math.max(s.until ?? 0, addDays(now, -1)), n), effects = subs.map((s) => changedPlan(s, { stopped: false, until: end(s) }, id, now)); return card(state, `Renew ${c.name}'s ${mealWord(subs)} till ${dateText(end(subs[0]))}?`, `${c.name} ka ${mealWord(subs)} ${dateText(end(subs[0]))} tak badha dein?`, effects, [`Renewed: ${first(c)}, till ${dateText(end(subs[0]))}.`, `Badha diya: ${first(c)}, ${dateText(end(subs[0]))} tak.`], countChanges(ctx, effects, now, now), [id]); }
    }
    if (h.people.length === 1 && live.length && price && !price.month && /\b(?:rate|price|dam|bhav|ab|kar do|karo|badha\w*|change|hoga|now)\b/.test(t) && (food || /\b(?:rate|price|dam|bhav)\b/.test(t)) && !extra && aboutPlans(ctx, h.people[0], h).length) return newRate(state, ctx, h, price.rate);
  }
  // ---- one more meal, or a new plan
  const wants = /\b(?:chahiy?e\w*|de do|dena|deni|bhej\w*|lagao|laga do|jod\w*|add|lega|legi|leng\w*|le|want\w*|need\w*|give|send|banana|do|order)\b/.test(t);
  const bare = named && h.people.length === 1 && !price && countIn(t) !== undefined && !regular && !plan && !deliver && !/\b(?:se|from|ne)\b/.test(t) && !PAUSE.test(t) && !went && !arrived;
  if (food && !asks && !no && (extra || bare || (!regular && !plan && h.w.from !== undefined && wants && !/\bse\b/.test(t.replace(/\bkal se\b/, '')) && !/\b(?:se|from)\b/.test(t)))) return newPlan(state, ctx, h, source, true);
  if (!asks && !no && ((plan && (food || regular || price || wants)) || (food && (regular || price || /\bse\b|\bfrom\b/.test(t)) && !deliver))) return newPlan(state, ctx, h, source, false);
  return null;
}

/** The kitchen is closed: everybody's meals on those days. */
function everyoneOff(state: EngineState, ctx: WorkCtx, h: Heard, source: Source): Result {
  const subs = h.people.flatMap((c) => aboutPlans(ctx, c, h)), from = Math.max(h.w.from!, dayStart(h.now)), to = h.w.to ?? from, ids = subs.map(() => newId('p'));
  const effects: Effect[] = subs.map((s, i) => ({ type: 'pause', subscriptionId: s.id, pause: { id: ids[i], from, to: addDays(to, 1) - 1, source, createdAt: h.now } })), n = subs.reduce((x, s) => x + mealsBetween(s, from, to), 0);
  return card(state, `Kitchen closed ${rangeText(from, to)}: no ${h.meal.join(' or ') || 'meals'} for anyone?`, `${rangeHi(from, to)} sabki chhutti?`, effects, [`Kitchen closed ${rangeText(from, to)}.`, `${rangeHi(from, to)} sabki chhutti.`], [...countChanges(ctx, effects, from, h.now), { label: 'Meals not cooked', to: String(n) }], ids);
}
