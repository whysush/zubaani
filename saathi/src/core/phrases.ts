// Other ways of saying what Zubaani already understands, Hinglish and English.
// People do not speak in commands: "zara Ramesh ke 500 note kar lo", "Ramesh sent 500 on gpay".
// Each rule turns one such way into the plain sentence the engine reads. A rule must never change who,
// how much, or which way the money went.
import { classifyNumberToken, parseNumberAt } from './numbers';
import { norm, tokenize } from './text';

type Named = { name: string; aliases?: string[] };

const RUPEES = /^(?:₹|rs\.?|rupaye|rupay|rupees?|rupaiye|rupya)$/i;
const isNum = (w: string) => !!classifyNumberToken(norm(w.replace(/[₹,]/g, '')));
/** "500", "dedh sau rupaye": an amount and nothing else. */
const isAmount = (s: string) => { const ws = s.trim().split(/\s+/); return ws.some(isNum) && ws.every((w) => isNum(w) || RUPEES.test(w)); };

const PAID = '(?:diye|diya|de diye|de diya|diye hain|diya hai|de diye hain|chukaye|chukaya|chuka diye|chuka diya|wapas kiye|wapas kar diye|wapas diye|lautaye|lauta diye|jama kiye|jama kar diye|bheje|bhej diye)';
const ASKED = '(?:batao|bata do|bata dena|bataiye|bataye|bolo|dikhao|dikha do|dikhana)';
const TIME = /\b(?:baje|am|pm|subah|shaam|dopahar|raat|at \d{1,2})\b/i;

/**
 * A surname that is also a number: "Deepa Das" is not "Deepa, ten". When a customer has that full name, the
 * word is marked with a joiner nobody sees or hears, and numbers.ts leaves it alone. "Deepa das rupaye" stays ten.
 */
export const NAME_MARK = '‍';
export function markNames(text: string, names: Named[]): string {
  let t = text;
  for (const n of names) for (const full of [n.name, ...(n.aliases ?? [])]) {
    const ws = full.split(/\s+/);
    ws.forEach((w, i) => {
      if (!i || !/^[a-z]+$/i.test(w) || !/^[a-z]+$/i.test(ws[i - 1]) || !isNum(w)) return;
      t = t.replace(new RegExp(`\\b(${ws[i - 1]}\\s+)(${w}|${w.replace(/a/i, 'aa')})\\b(?!\\s*(?:₹|rs\\b|rup|hazaar|hazar|lakh|baje|${NAME_MARK}))`, 'gi'), `$1$2${NAME_MARK}`);
    });
  }
  // a new customer's surname: "naya customer Deepa Das flat 302"
  return t.replace(/\b((?:naya|nayi|new)\s+(?:customer|grahak|client|khata|account)\b.*?\b[a-z]{3,}\s+)(d[a]{1,2}s)\b(?!\s*(?:rs\b|rup|sau\b|hazaar|ka\s+saaman))/i, `$1$2${NAME_MARK}`);
}

export function plainly(text: string, names: Named[] = []): string {
  if (!/[a-z]/i.test(text)) return text;
  const known = new Set(names.flatMap((n) => [n.name, ...(n.aliases ?? [])]).flatMap((x) => x.toLowerCase().split(/\s+/)).filter((w) => w.length > 2));
  const someone = (s: string) => s.toLowerCase().split(/[^a-z]+/).some((w) => known.has(w));
  let t = markNames(text, names);
  const to = (re: RegExp, by: string | ((...m: string[]) => string)) => { t = typeof by === 'string' ? t.replace(re, by) : t.replace(re, (...m) => by(...(m as string[]))); };

  // "one hundred and twenty five" is one amount, not two things joined by "and"
  to(/\b(hundred|thousand|lakh)\s+and\s+(\S+)/gi, (all, big, w) => (isNum(w) ? `${big} ${w}` : all));

  // ---- a flat said in words, as speech always writes it: "flat number aath sau chaar" is 804, "teen zero do" is 302
  to(/\b((?:ghar|flat|house|makaan|makan)\s+(?:number|no|nambar)|flat|makaan|makan|house)\s+(?!(?:number|no|nambar)\b)((?:[a-z]\s+)?)((?:[a-z]+\s*){1,6})/gi, (all, head, letter, said) => {
    const ws = said.trim().split(/\s+/); let k = 0;
    while (k < ws.length && isNum(ws[k]) && !(k > 0 && /^do$/i.test(ws[k]) && k === ws.length - 1 && /^likh$/i.test(ws[k - 1]))) k++;
    if (!k) return all;
    const toks = tokenize(ws.slice(0, k).join(' ')), n = parseNumberAt(toks, 0);
    const each = toks.map((x) => classifyNumberToken(x.n)).map((x) => (x?.kind === 'base' && x.v < 10 ? x.v : null));
    const value = each.length > 1 && each.every((x) => x !== null) ? each.join('') : n && n.end === toks.length && Number.isInteger(n.value) ? String(n.value) : '';
    if (!value || value.length > 4) return all;
    return `${head} ${letter.trim().toUpperCase()}${value} ${ws.slice(k).join(' ')}${/\s$/.test(said) ? ' ' : ''}`.replace(/\s+/g, ' ');
  });

  // ---- openers that say nothing ("Zara" may also be a customer)
  to(/^\s*(?:zara|jara|dekho|dekhiye|suno|suniye|arre bhai|are bhai|arre|haan to|haan toh|accha to)\s+(?!(?:ke|ka|ki|ko|ne|se)\b)(?=\S+\s+\S)/i, (all) => (known.has(all.trim().toLowerCase()) ? all : ''));

  // ---- giving credit
  to(/(\S+)\s+note\s+(?:kar\s*(?:lo|do|lena|dena|lijiye|dijiye)|karo|karlo|kardo|karna|karke rakho)\b/i, (all, w) => (isNum(w) || RUPEES.test(w) || /^(?:mein|me)$/i.test(w) ? `${w} likho` : all));
  to(/\b(?:took|bought)\s+(?:things|items|stuff|groceries|some things)\s+(?:for|worth|of)\s+(?=(?:rs\.?\s*|₹\s*)?\d.*\b(?:credit|udhaar|later)\b)/i, 'took goods for ');
  to(/\b(took|bought|takes?|buys?)\s+((?:rs\.?\s*|₹\s*)?\d[\d,]*(?:\s+rupees)?)\s+(?:on|in)\s+credit\b/i, 'took goods for $2 on credit');
  to(/\b(?:has|needs?)\s+to\s+(?:pay|give)(?:\s+me)?\s+((?:rs\.?\s*|₹\s*)?\d[\d,]*(?:\s+rupees)?)(?:\s+more)?\s*$/i, 'owes me $1');
  to(/\b(?:on|to)\s+the\s+tab\s+(?:for|of)\s+(.+)$/i, 'in $1 account');

  const AMT = '((?:rs\\.?\\s*|₹\\s*)?\\d[\\d,]*(?:\\s+rupees)?)';           // an amount in digits, as English speech arrives
  const WORDS = '((?:\\S+\\s+){0,5}?\\S+?)(?:\\s+(?:rupaye|rupay|rs))?';      // an amount in Hindi words: checked with isAmount
  const is = (who: string) => { const ws = who.split(/\s+/); return ws.length <= 3 && someone(who) && !ws.some((w) => isNum(w) || /^(?:sadhe|saadhe|sava|paune|dedh|dhai)$/i.test(w)); };
  to(/^(?:please\s+)?(?:note|write|record)(?:\s+down)?(?:\s+that)?\s+(?=\S+(?:\s+\S+)?\s+(?:owes|paid|took|has|will|gave)\b)/i, '');
  to(new RegExp(`^(?:i|we)(?:\\s+have|'ve)?\\s+(?:gave|given|lent)\\s+(\\S+(?:\\s+\\S+)?)\\s+(?:goods\\s+(?:for|worth|of)\\s+)?${AMT}(?:\\s+(?:worth of goods\\s+)?(?:on|in|as)\\s+(?:credit|udhaar|loan))?$`, 'i'), (all, who, a) => (is(who) ? `add ${a} credit for ${who}` : all));
  to(new RegExp(`^(?:please\\s+)?(?:add|put|write|note)\\s+(?:an?\\s+)?(?:debt|loan|due|dues)\\s+of\\s+${AMT}\\s+(?:for|to|on|against)\\s+(.+)$`, 'i'), (all, a, who) => (is(who) ? `add ${a} credit for ${who}` : all));
  to(new RegExp(`^(\\S+(?:\\s+\\S+)?)\\s+(?:still\\s+)?(?:has|needs|have)\\s+(?:still\\s+)?(?:yet\\s+)?to\\s+(?:give|pay|return)(?:\\s+(?:me|us|back))*\\s+${AMT}$`, 'i'), (all, who, a) => (is(who) ? `${who} owes me ${a}` : all));
  to(new RegExp(`^(.+?)\\s+(?:ka|ke|ki)\\s+${WORDS}\\s+(?:khaate|khate|khata)\\s+(?:mein|me)\\s+(?:daalna|daal\\s?n?|daalo|daal do|daal dena|dalna|dalo|chadha do|chadhana|chadha dena|likhna|likho|likh do|likh lo|jodna|jodo|jod do)$`, 'i'), (all, who, a) => (is(who) && isAmount(a) ? `${who} ka ${a} udhaar` : all));
  to(/^(.+?)\s+ko\s+(.+?)\s+(?:rupaye\s+)?(?:ka\s+)?udhaar\s+(?:diye|diya|de diye|de diya)(?:\s+(?:maine|hain|hai|humne))+$/i, (all, who, a) => (is(who) && isAmount(a) ? `${who} ko ${a} ka udhaar diya` : all));

  to(new RegExp(`^(.+?)\\s+(?:ka|ke)\\s+(?:khata|khaata|khaate|udhaar|hisaab)\\s+(?:mein\\s+)?${WORDS}\\s+(?:se\\s+)?(?:badha|badhaa|bada|barha)\\s*(?:do|dena|dijiye|o)?$`, 'i'), (all, who, a) => (is(who) && isAmount(a) ? `${who} ka ${a} udhaar` : all));

  // ---- money coming in
  // "settled 2000", "handed me 500", "came and paid": a payment, never credit
  to(new RegExp(`^(\\S+(?:\\s+\\S+)?)\\s+(?:has\\s+|just\\s+|already\\s+)*(?:settled(?:\\s+up)?|handed(?:\\s+(?:me|us|over))*|(?:came|come|stopped by)(?:\\s+(?:today|in|over|here))?\\s+and\\s+(?:paid|pay|gave|settled|handed)(?:\\s+(?:me|us|over))*|paid\\s+(?:me|us)(?:\\s+back)?|dropped(?:\\s+off)?)\\s+(?:to\\s+)?${AMT}`, 'i'), (all, who, a) => (is(who) ? `${who} paid ${a}` : all));
  to(new RegExp(`^(?:mujhe|mujhko|hume|humein|hamein)\\s+(.+?)\\s+(?:se|ne)\\s+${WORDS}\\s+(?:mil gaye|mil gaya|mil gay|mil gayi|mile|mila|aa gaye|diye|diya|de diye|mil gae)(?:\\s+hain?)?$`, 'i'), (all, who, a) => (is(who) && isAmount(a) ? `${who} ne ${a} diye` : all));
  to(new RegExp(`^(.+?)\\s+(?:ka|ke|ki|se)\\s+(?:payment\\s+)?${WORDS}\\s+(?:aa|mil|jama ho|pahunch)\\s+(?:chuka|chuke|chuki|chooka|gaya|gaye|gayi)(?:\\s+hain?)?$`, 'i'), (all, who, a) => (is(who) && isAmount(a) ? `${who} ne ${a} diye` : all));
  to(new RegExp(`^(.+?)\\s+ne\\s+(?:apna|apne|apni|pura|poora)\\s+${WORDS}\\s+(?:chukta|chukata|chukti|clear|ada|settle)\\s+(?:kar\\s*)?(?:diya|diye|di|dia|gaya|liya)(?:\\s+hain?)?$`, 'i'), (all, who, a) => (is(who) && isAmount(a) ? `${who} ne ${a} diye` : all));
  to(new RegExp(`^(.+?)\\s+ne\\s+${WORDS}\\s+(?:pakda|pakra|thama|haath mein|transfer kar|chukta kar|ada kar|de kar)\\s*(?:diye|diya|gaye|gaya|di)?(?:\\s+hain?)?$`, 'i'), (all, who, a) => (is(who) && isAmount(a) ? `${who} ne ${a} diye` : all));
  to(new RegExp(`^(?!.*\\b(?:ne|ko|ka|ke|se)\\b)(\\S+(?:\\s+\\S+)?)\\s+${WORDS}\\s+(?:jama kar|jama kara|de|deke|chuka|lauta)\\s+(?:gaye|gaya|gayi)(?:\\s+hain?)?$`, 'i'), (all, who, a) => (is(who) && isAmount(a) ? `${who} ne ${a} diye` : all));
  if (!/\b(?:i|we|i've|we've)\s+(?:have\s+)?(?:given|returned|sent|deposited|transferred)\b|\bto\s+(?:him|her|them)\b/i.test(t)) {
    to(/\b(?:has|have|had|just|already)\s+(?:just\s+|already\s+)?(?:given|returned|deposited|transferred|cleared|handed over)(?:\s+(?:me|us|back))*(?=\s+(?:rs\.?\s*|₹\s*)?\d)/i, 'paid');
    to(/\b(?:deposited|transferred)(?:\s+(?:me|us))?(?=\s+(?:rs\.?\s*|₹\s*)?\d)/i, 'paid');
  }
  to(new RegExp(`\\bne\\s+(?:apne\\s+)?(?:udhaar|udhar|baaki|khaate|khate|hisaab)\\s+(?:ke|ka|ki|wale)\\s+(.+?\\s${PAID})(?=\\s*$|\\s+(?:hain?|cash|upi|gpay|phonepe|aaj)\\b)`, 'i'), 'ne $1');
  if (!/\b(?:i|we)\s+(?:have\s+)?sent\b|\bsent\b.*\bto\b|\bsent\s+(?:him|her|them)\b/i.test(t)) to(/\b(?:has\s+)?sent\s+(?:me\s+|us\s+)?(?=(?:rs\.?\s*|₹\s*)?\d)/i, 'paid ');

  // ---- asking what somebody owes
  to(new RegExp(`\\b(ka|ki|ke)\\s+(?:udhaar|udhar|baaki|bakaya|balance|khata|hisaab|hisab)\\s+(?:zara\\s+|mujhe\\s+|to\\s+)?${ASKED}(?:\\s+(?:na|zara|bhai|ek baar|please|jaldi))*\\s*$`, 'i'), '$1 hisaab batao');
  to(/^(?:please\s+)?(?:tell|show|give|check|see|say)\s+(?:me\s+)?(?:the\s+)?(?:balance|account|dues?|pending amount)\s+(?:of|for|from)\s+(.+?)[?.]?$/i, (all, who) => (someone(who) ? `what is ${who}'s balance` : all));

  to(/^(.+?)\s+(?:ne|ka|ki|ke)\s+(?:abhi tak|abhi|ab tak|aaj tak)\s+(?:kitna|kitne)\s+(?:paisa\s+|paise\s+)?(?:nahi diya|nahi diye|nahin diya|baaki hai|dena hai)\s*$/i, (all, who) => (is(who) ? `${who} ka kitna baaki hai` : all));
  to(/^(.+?)\s+(?:ki taraf|ke upar|ke paas|pe|par)\s+(?:kitna|kitne)\s+(?:paisa\s+|paise\s+|udhaar\s+)?(?:nikalta|nikalte|banta|baaki|udhaar|bacha|fasa)(?:\s+hain?)?\s*$/i, (all, who) => (is(who) ? `${who} ka kitna baaki hai` : all));
  to(/^(?:and\s+)?how much (?:has|have|did|does)\s+(.+?)\s+(?:not paid|not pay|still owe|left to pay|yet to pay|have left|have pending)(?:\s+(?:yet|me))*\s*[?.]?$/i, (all, who) => (is(who) ? `how much does ${who} owe` : all));
  to(/^(?:please\s+)?(?:open|show|check|see)\s+(?:me\s+)?(.+?)(?:'?s)?\s+(?:account|khata|balance|dues)\s*$/i, (all, who) => (is(who) && !/^(?:a|an|the|new|my)\b/i.test(who) ? `what is ${who}'s balance` : all));
  to(/^(?:is there\s+|do i have\s+)?(?:anything|something|any money|any amount)\s+(?:is\s+)?(?:pending|due|left|outstanding)\s+(?:from|with|for|on)\s+(.+?)\s*[?.]?$/i, (all, who) => (is(who) ? `what is ${who}'s balance` : all));
  to(/^what(?:'s| is)\s+(?:due|pending|left|outstanding)\s+(?:from|with|for|on)\s+(.+?)\s*[?.]?$/i, (all, who) => (is(who) ? `what is ${who}'s balance` : all));

  to(/^(?:does|do|has|did)\s+(.+?)\s+(?:have|has|got)\s+(?:any\s+|some\s+)?(?:dues|due|balance|udhaar|credit|pending|money pending|pending amount|payment pending)(?:\s+(?:left|pending|with me))?\s*[?.]?$/i, (all, who) => (is(who) ? `what is ${who}'s balance` : all));
  to(/^(.+?)\s+(?:ka|ki|ke)\s+(?:udhaar|udhar|baaki|bakaya)\s+(?:kitna|kitne)\s+(?:ho gaya|ho gaye|hua|bana|bacha|raha|hai)(?:\s+(?:hai|hain|ab|ab tak))*\s*[?.]?$/i, (all, who) => (is(who) ? `${who} ka kitna baaki hai` : all));

  // ---- somebody new
  to(/^(?:i\s+(?:have|got)\s+|we\s+(?:have|got)\s+|there(?:'s| is)\s+)(?:got\s+)?an?\s+new\s+(?:customer|client|member|student)\s+(?:called|named|name is|by the name of)?\s*(\S+(?:\s+\S+)?)\s*$/i, 'new customer $1');
  to(/^(new\s+(?:customer|client|member|student)\s+\S+(?:\s+\S+)?)\s+(?:in|at|from|of|lives in|staying in|stays in)\s+((?:flat|house)\b.*)$/i, '$1 $2');
  to(/^(?:naye|naya|nayi|new)\s+(?:customer|grahak|client)\s+ka\s+naam\s+(?:hai\s+)?(\S+(?:\s+\S+)??)(?:\s+hai)?(?:\s+((?:flat|ghar|makaan)\b.*?))?(?:\s+(?:hai|mein rehte hain|mein rehta hai|mein rehti hai))?\s*$/i, (_all, who, f) => `naya customer ${who}${f ? ` ${f}` : ''}`);
  to(/^(\S+(?:\s+\S+)?)\s+(?:ek\s+)?(?:naya|nayi|naye|new)\s+(?:customer|grahak|client)\s+hain?(?:\s+((?:flat|ghar|makaan)\s+(?:number\s+)?[a-z]?-?\d{1,4}))?(?:\s+(?:mein|me)\s+\S+(?:\s+hain?)?)?\s*$/i, (_all, who, f) => `naya customer ${who}${f ? ` ${f}` : ''}`);

  to(/^(\S+(?:\s+\S+)?)\s+ko\s+(?:(?:meri|apni|mere)\s+)?(?:customer|grahak|client|member)(?:on|s)?\s+(?:ki\s+)?(?:list|suchi)\s+(?:mein|me)\s+(?:daalo|daal do|jodo|jod do|add karo|add kar do|likho|likh lo|rakho)\b\s*(.*)$/i, 'naya customer $1 $2');
  to(/^(?:please\s+)?(?:add|put|save)\s+(\S+(?:\s+\S+)?)\s+(?:to|in|into|on)\s+(?:my\s+|the\s+)?(?:customers?|clients?)(?:\s+list)?\b/i, 'new customer $1');

  // ---- where somebody lives: never an amount
  to(/^(.+?)\s+(?:ka|ki)\s+(?:ghar|makaan)\s+((?:flat|makaan|house)\s+(?:number\s+)?[a-z]?-?\d{1,4})\s+(?:hai|mein hai|likho|likh lo)\s*$/i, (all, who, f) => (is(who) ? `${who} ka address ${f} hai` : all));
  to(/^(.+?)\s+(?:ka|ki)\s+(?:pata|address|paata|thikana)\s+(?:likh lo|likho|likh do|likhna|note karo|save karo|hai)\s+((?:flat|ghar|makaan|house)\s+(?:number\s+)?[a-z]?-?\d{1,4})\s*$/i, (all, who, f) => (is(who) ? `${who} ka address ${f} hai` : all));
  to(/^(.+?)\s+(?:ab|abhi|aaj kal)\s+(?=(?:flat|ghar|makaan|house)\b.*\b(?:mein|me)\b)/i, (all, who) => (is(who) ? `${who} ` : all));
  to(/\b(ka|ki)\s+(?:ghar|flat|makaan|makan|house)(?:\s+(?:number|no|nambar))?\s+([a-z]?-?\d{1,4})\s+(?:hai|likho|likh lo|likh do|save karo|daalo)\s*$/i, '$1 address flat $2 hai');

  to(/^(.+?)\s+(?:ji\s+)?(?:flat|ghar|makaan|makan|house)(?:\s+(?:number|no|nambar))?\s+([a-z]?-?\d{1,4})\s+(?:mein|me|par|pe)\s+(?:rehte|rehti|rehta|rahte|rahti|rahta)(?:\s+(?:hain?|he))?\s*$/i, (all, who, f) => (someone(who) ? `${who} ka address flat ${f} hai` : all));
  to(/^(.+?)\s+(?:lives|stays|is)\s+(?:in|at)\s+(?:flat|house)(?:\s+(?:number|no))?\s+([a-z]?-?\d{1,4})\s*$/i, (all, who, f) => (someone(who) ? `${who} ka address flat ${f} hai` : all));
  to(/^ek\s+(?=(?:naya|nayi|new)\s+(?:grahak|customer|client|member|student)\b)/i, '');
  to(/^((?:naya|nayi|new)\s+(?:grahak|customer|client|member|student))\s+(?:hai|aaya hai|aayi hai|aaye hain|is)\s+/i, '$1 ');

  to(/^(?:please\s+)?(?:add|save|make|create)\s+(.+?)\s+as\s+(?:an?\s+|my\s+)?(?:new\s+)?(customer|client|member|student)\b/i, 'new $2 $1');

  // ---- appointments
  if (TIME.test(t) && !/\b(?:rupaye|rs|call|phone|message)\b/i.test(t)) {
    to(/\b(?:ka|ke liye)\s+(.*?)(?:ka\s+)?(?:time|samay|slot)\s+(?:rakh|fix|set|laga|de|book|likh|pakka)(?:\s*(?:do|lo|kar do|kar lo|karo|dena|dijiye|o))?\s*$/i, 'ka appointment $1 laga do');
    to(/\b(.*\S)\s+ko\s+(.*?)(?:ka\s+)?(?:time|samay|slot|appointment)\s+(?:do|de do|dena|dijiye|de dena)\s*$/i, '$1 ka appointment $2 laga do');
    to(/\b(?:ka|ke)\s+(?:time|samay|slot)\s+(.*?)(?:\s+(?:ka|ke|ko|par|pe))?\s+(?:fix|set|pakka|book|rakh|likh)\b.*$/i, 'ka appointment $1 laga do');
    to(/\b(?:aa rah[aei]|aane wal[aei])(?:\s+(?:hain?|he|honge|hogi|hoga))?\s*$/i, 'aayegi');
    to(/^(?:please\s+)?(?:fix|make|set|set up|schedule|arrange|keep|put|give)\s+(?:an?\s+|the\s+)?(?:appointment|booking|slot)\s+(?:with|for|to)\s+/i, 'book an appointment for ');
    to(/\b(?:ka|ki)\s+(appointment|booking)\s+(?:likho|likh lo|likh do|likhna|note karo|daalo|daal do|rakho|rakh do|rakh lo)\b/i, 'ka $1 laga do');
    to(/\bko\s+(.*?\S)\s+(?:bula lo|bula lena|bulwa lo|bula do)\s*$/i, (all, when) => (TIME.test(when) ? `ka appointment ${when} laga do` : all));
    to(/^(?:please\s+)?(?:schedule|fix)\s+(?!an?\b|the\b|my\b)(\S+(?:\s+\S+)?)\s+(?=(?:on|for|at|today|tomorrow)\b)/i, (all, who) => (someone(who) ? `book ${who} ` : all));
    to(/^(?:please\s+)?(?:put|note|mark|keep|pencil)\s+(\S+(?:\s+\S+)?)\s+(?:down|in)\s+(?:for\s+)?(?=(?:today|tomorrow|on|at|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b)/i, (all, who) => (someone(who) ? `book ${who} ` : all));
    to(/^(?:can|could|will)\s+you\s+(?:please\s+)?(?=book\b)/i, '');
    to(/^(\S+(?:\s+\S+)?)\s+(?:will|would|wants? to|said (?:he|she|they)(?:'ll| will| would)?)\s+(?:come|visit|be here|drop in)\s+(?!to\b)(.+)$/i, (all, who, when) => (someone(who) ? `appointment for ${who} ${when}` : all));
    to(/^(.+?)\s+(?:aane|aana)\s+(?:ko|ka|ke liye)\s+(?:bole|bola|boli|bol|bol rahe|keh rahe|kaha|kah rahe|bol gaye|kahe)(?:\s+(?:hain?|the|tha|gaye))?\s*$/i, '$1 aayega');
    to(/^(.*?)\s+(?:ne\s+)?((?:kal|aaj|parso|\S+day)\s+.*?\bbaje)\s+(?:ka\s+)?(?:time|samay|slot|appointment)\s+(?:maanga|manga|liya|le liya|mangi|maangi|rakhna|rakho|rakh|rakh lena|rakh dena|rakh do)(?:\s+(?:hain?|do))?\s*$/i, (all, who, when) => (someone(who) ? `${who.replace(/\s+(?:ke liye|ne)$/i, '')} ka appointment ${when} laga do` : all));
    to(/^((?:kal|aaj|parso|\S+day)\s+.*?\bbaje)\s+(.+?)\s+(?:ki|ka|ke liye)\s+(?:appointment|booking|slot|time)\s+(?:daal|likh|laga|rakh|kar|book kar)\s*(?:do|lo|dena|lena|na)?\s*$/i, (all, when, who) => (someone(who) ? `${who} ka appointment ${when} laga do` : all));
    to(/^(\S+(?:\s+\S+)?)\s+(?:is|will be)\s+(?:coming|visiting)\s+(?!to\b)(.+)$/i, (all, who, when) => (someone(who) ? `appointment for ${who} ${when}` : all));
  }

  // ---- sales
  to(/^(?:aaj\s+)?(.+?)\s+ka\s+cash\s+(?:aaya|aya)(?:\s+hai)?(?:\s+aaj)?\s*$/i, (all, a) => (isAmount(a) ? `aaj ${a} ki sale hui` : all));
  to(/^(?:aaj|abhi|abhi abhi)\s+(.+?)\s+(?:rupaye\s+)?ka\s+(?:saaman|samaan|maal|samagri)\s+(?:bika|bik gaya|bik|becha|bech diya|bikaa|gaya)(?:\s+hai)?\s*$/i, (all, a) => (isAmount(a) ? `aaj ${a} ka maal becha` : all));
  to(/^(?:aaj\s+)?(?:ki\s+)?(?:total\s+|kul\s+|poori\s+)?(?:bikri|sale)\s+(.+?)\s+(?:rupaye\s+)?(?:rahi|hui|thi|hai|ki hui|raha|ho gayi)(?:\s+(?:hai|aaj))?\s*$/i, (all, a) => (isAmount(a) ? `aaj ${a} ki bikri hui` : all));
  to(/^(?:i\s+|we\s+)?(?:made|did|had)\s+an?\s+sale\s+of\s+/i, 'sale of ');
  to(/^(?:(?:i|we)\s+)?sold\s+(?:goods|items|things|stuff)\s+(?:for|worth)\s+/i, 'sale of ');

  // ---- questions about the whole shop
  to(/^(?:udhaar|udhar)\s+kitna\s+(?:ho gaya|hua|hai)\s+(?:total|kul)(?:\s+mein)?\s*$/i, 'total udhaar kitna hai');
  to(/^(?:meri\s+|apni\s+)?(?:dukaan|dukan|shop)\s+ka\s+(?:haal|hisaab)(?:\s+(?:batao|bata do|kya hai|kaisa hai))?\s*$/i, 'aaj kya hai');
  to(/^aaj\s+(?:ki|ka)\s+(?:list|kaam|plan|schedule)\s+(?:sunao|suna do|batao|bata do|bolo|padho|dikhao)\s*$/i, 'aaj kya hai');
  to(/^(?:mera\s+|total\s+|kul\s+)?kitna\s+(?:paisa|paise|udhaar)\s+(?:baahar|bahar|market mein|bazaar mein)\s+(?:pada|phasa|fasa|hai|baaki).*$/i, 'total udhaar kitna hai');
  to(/^sabse\s+(?:zyada|jyada|jyaada|zyaada)\s+(?:paisa|paise|udhaar|baaki)\s+(?:kisne|kisko|kiska|kiske|kis ka)\b.*$/i, 'sabse zyada udhaar kiska hai');
  to(/^how\s+(?:was|is|did)\s+(?:the\s+|my\s+)?(?:business|shop|sales?|day)(?:\s+(?:do|go|doing))?\s+(?:for\s+)?(today|yesterday|this week|this month)\s*[?.]?$/i, 'total collection $1');
  to(/^who(?:\s+all)?\s+(?:has|have)\s*(?:n't|not)\s+paid(?:\s+(?:me|yet|me yet|the money))*\s*[?.]?$/i, 'who owes me money');
  to(/^who(?:\s+all)?\s+(?:has|have|needs?|is|are)\s+(?:still\s+)?(?:to|going to)\s+pay(?:\s+me)?\s*[?.]?$/i, 'who owes me money');
  to(/^(?:what is|what's|whats|show me|show|tell me)\s+(?:on\s+)?my\s+(?:schedule|plan|day|work|tasks?)(?:\s+(?:for|like))?\s+today\s*[?.]?$/i, 'what do I have today');
  to(/^what(?:'s| is| else is)?\s+(?:left|pending|remaining)(?:\s+to\s+(?:do|be done))?(?:\s+(?:for\s+)?today)?\s*[?.]?$/i, 'what do I have today');
  to(/^how much (?:money )?(?:did|have) (?:i|we) (?:earn|make|earned|made|collect|get)(ed)?\s+(today|yesterday|this week|this month|last month)\s*[?.]?$/i, (_all, _ed, p) => `total collection ${p}`);
  return t;
}
