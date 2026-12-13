// The talk around a sentence ("acha suno …", "likh lo …", "… theek hai yaar"), amounts said the short English way
// ("two fifty"), and spellings typed on a phone ("kl", "dopeher"). Left in, they turned a payment into a credit, or
// became an item on the bill. Found with made-up sentences, 13 December 2026.
type Named = { name: string; aliases?: string[] };

const LEAD = /^(?:(?:acc?hh?a|ach+a)(?: (?:ji|suno|toh?))?|suno(?: na)?|sun lo|arr?e|bhaiya|bhai|yaar|dekho|dekhiye|ek (?:minute|minat|min|second|sec)|one (?:minute|second)|hello|hey|umm*|ok(?:ay)?|bas|aur haan|theek hai|thik hai)[\s,.!]+/i;
const NOTE = /^(?:likh (?:lo|lena|do|dena|lijiye)|likho|likhiye|note (?:karo|kar lo|kar do|karna|down))[\s,:.]+/i;
const TAIL = /[\s,.]+(?:na|yaar|please|plz|pls|ok(?:ay)?|theek hai(?: na)?|thik hai(?: na)?|haan|samjhe|boss|likh lo|likh lena|note kar lo)[\s.!]*$/i;
const FACT = /\b(?:ne|se|paid|received|from|mila|mile|aaya|aaye|aa gay[aei]|deg[ai]|diy[ae]|bolna|nahi|mat|khana|tiffin|lunch|dinner|chhutti)\b/i;
const ONES: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
const TENS: Record<string, number> = { ten: 10, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const MEAL = '(?:lunch|dinner|breakfast|nashta|tiffin|(?:dopahar|raat|shaam|subah) (?:ka|wala|wali) (?:khana|tiffin|dabba)|(?:lunch|dinner) ka tiffin)';
const count = (x: string) => x.split(/\s+/).filter(Boolean).length;

/** "ek hazaar paanch sau" written as "1005 sau" is 1500. */
export const joinedSums = (t: string) => t.replace(/\b([1-9]\d?)00([1-9]) (?:sau|so|hundred|सौ)\b/gi, (_, a, b) => String(+a * 1000 + +b * 100));

export function tidy(said: string, names: Named[] = []): string {
  const own = new Set(names.flatMap((n) => [n.name, ...(n.aliases ?? [])]).flatMap((n) => n.toLowerCase().split(/\s+/)));
  let t = joinedSums(said.trim());
  for (let i = 0; i < 4; i++) {
    const m = LEAD.exec(t) ?? (FACT.test(t) ? NOTE.exec(t) : null);
    if (!m || own.has(m[0].toLowerCase().split(/[\s,.!]+/)[0]) || count(t.slice(m[0].length)) < 3) break;
    t = t.slice(m[0].length);
  }
  for (let i = 0; i < 3; i++) { const m = TAIL.exec(t); if (!m || count(t.slice(0, m.index)) < 3) break; t = t.slice(0, m.index); }
  t = t.replace(/\b(?:sa+[dr]h?e) (\d{1,2})(00|000)\b/gi, (_, h, z) => String(+(h + z) + (z === '00' ? 50 : 500)));
  t = t.replace(/^haan[\s,]+(?=kya\b)/i, '').replace(/\blanch\b/gi, 'lunch').replace(/\bjy?aa?da\b/gi, 'zyada').replace(/\bkl\b/gi, 'kal').replace(/\bkal ke din\b/gi, 'kal').replace(/\bd[ou]p[ae]?h[ae]r\b/gi, 'dopahar').replace(/\bsat so\b/gi, 'saat sau');
  t = t.replace(/^(kya|agar)\s+(\S+ (?:ji|sir|madam|bhai|didi)\b.*)$/i, '$2 $1');
  t = t.replace(/\baaj,? (?:aur )?kal dono(?: din)?\b/gi, 'aaj se kal tak').replace(/\bkal,? (?:aur )?parson? dono(?: din)?\b/gi, 'kal se parso tak');
  t = t.replace(/\bchadha (?:do|dena|lo)\b/gi, 'likh do').replace(/\bhow much (?:does|do) (.+?) owe\b(?: me| us)?/i, '$1 ka kitna baaki hai');
  // "Rohit ne lunch le liya", "Rohit ka lunch done": it was delivered
  t = t.replace(new RegExp(`\\bne (${MEAL}) (?:le liya|le li|le gay[ae]|kha liya)\\b`, 'i'), 'ko $1 mil gaya').replace(new RegExp(`\\b(k[aei] ${MEAL}) (?:done|ho gaya done|complete)\\b`, 'i'), '$1 deliver ho gaya');
  // "shanivaar ko sirf lunch nahi lega": only that meal, not "only on Saturdays"
  t = t.replace(/\b(?:sirf|only|bas) ((?:lunch|dinner|breakfast|nashta|(?:dopahar|raat|shaam|subah) (?:ka|wala|wali) (?:khana|tiffin|dabba)|(?:lunch|dinner) ka tiffin) (?:nahi|mat|cancel|band)\b)/gi, '$1');
  // "two fifty" is 250; "at two fifty" and "two fifty pm" are times
  if (!/\b(?:baje|yaad|remind\w*|call|alarm)\b/i.test(t)) t = t.replace(/(?<!\b(?:at|hundred|thousand|and|\d+|ten|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety) )\b(one|two|three|four|five|six|seven|eight|nine) (ten|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?: (one|two|three|four|five|six|seven|eight|nine))?\b(?! (?:[ap]\.?m|hundred|thousand|o'?clock)\b)/gi,
    (_, a, b, c) => String(ONES[a.toLowerCase()] * 100 + TENS[b.toLowerCase()] + (c ? ONES[c.toLowerCase()] : 0)));
  // "baarah sau" sounds like Farah, and was taken for her
  t = t.replace(/\b(?:baarah|barah|baara)\b(?= (?:sau|hazaa?r|rup\w*|tarikh|baje|din|tiffin|december|january))/gi, (w) => (own.has(w.toLowerCase()) ? w : '12'));
  return t;
}
