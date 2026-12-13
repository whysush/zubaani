// Put right before a tiffin sentence is read: "char so bees" is 420, "204 ka lunch" is the person in flat 204,
// "gave back 100 to Farah" is a refund. Also: whose surname is not the one in the book, and corrections of a waiting card.
import { commonName } from './intent';
import { plain, TRADE_WORD } from './tiffinTalk';
import { Customer } from './types';

const DIGIT = 'ek|do|teen|tin|char|chaar|paanch|panch|chhe|chhah|che|saat|sat|aath|nau';
const MEALISH = /\b(?:lunch\w*|dinner\w*|breakfast|nashta|tif+in\w*|dabba|khana|food|meals?|deliver\w*|pahu\w*|pause|skip)\b/i, CASH = /\b(?:rs|rup\w*|paise|paisa|payment|baa?ki|udha+r|paid)\b|₹/i;
const firstOf = (c: Customer) => c.name.split(' ')[0];

export function mendWords(text: string, customers: Customer[]): string {
  let s = text.replace(new RegExp(`\\b(${DIGIT}) so\\b`, 'gi'), '$1 sau').replace(/(\d+|sau|hazaa?r) dis\b/gi, '$1 diye');
  s = s.replace(/\b([12]?\d|3[01]) (?:se|to) ([12]?\d|3[01])(?: tarikh)? tak\b/gi, '$1 tarikh se $2 tarikh tak').replace(/\b([12]?\d|3[01]) se ([12]?\d|3[01]) tarikh\b(?! tak)/gi, '$1 tarikh se $2 tarikh tak');
  // money going back to the customer
  const back = /\b(?:gave|give|paid|returned|return|refunded|refund)(?: back)? (?:rs\.? ?|₹)?(\d+) (?:back )?to (\p{L}+)/iu.exec(s) ?? undefined;
  if (back && /\b(?:back|return\w*|refund\w*)\b/i.test(s)) s = `${back[2]} ko ${back[1]} wapas kiye`;
  // a flat number in place of a name, when a meal is what it is about
  const named = customers.some((c) => new RegExp(`\\b${firstOf(c)}\\b`, 'i').test(s));
  if (!named && MEALISH.test(s) && !CASH.test(s) && !/\b(?:naya|new|add|rate|price|daam)\b/i.test(s)) {
    s = s.replace(/(^|\b(?:to|flat|and|aur|for|no|number)\s+(?:no\.? |number )?)(\d{2,4})\b(?= (?:ka|ki|ke|ko|wal\w*|aur|and)\b|\s*$|\s*[,.])/gi, (all, pre, n) => {
      const hit = customers.filter((c) => c.flat && c.flat.replace(/\D/g, '') === n);
      return hit.length === 1 ? `${/flat/i.test(pre) ? pre.replace(/\bflat\s+(?:no\.? |number )?/i, '') : pre}${hit[0].name}` : all;
    });
  }
  return s;
}

export const SURNAMES = new Set('gupta sharma verma varma shah mehta patel patil joshi kulkarni deshmukh desai deshpande iyer iyengar nair menon pillai reddy rao naidu singh kaur gill kapoor kapur khanna malhotra chopra arora bhatia ahuja khan sheikh shaikh ansari qureshi siddiqui pathan mishra tiwari dubey pandey shukla trivedi dwivedi yadav thakur chauhan rathore agarwal agrawal bansal goyal mittal garg banerjee mukherjee chatterjee ghosh bose das dutta sen saha roy biswas pawar shinde jadhav more kadam gaikwad chavan bhosale kumar kumari prasad sinha fernandes dsouza pinto thomas mathew george joseph hegde shetty kamath bhat pai'.split(' '));
function near(a: string, b: string): boolean {
  if (a === b) return true;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]); for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length] <= (Math.min(a.length, b.length) > 5 ? 2 : 1);
}
/** "Neha Gupta", when the only Neha in the book is Neha Sharma: another person, not a spelling of her. */
export function stranger(text: string, customers: Customer[]): { said: string; surname: string; like: Customer } | undefined {
  const w = text.replace(/[,.!?।]/g, ' ').split(/\s+/).filter(Boolean);
  for (let i = 0; i < w.length - 1; i++) {
    const like = customers.filter((c) => firstOf(c).toLowerCase() === w[i].toLowerCase()), s = w[i + 1], low = s.toLowerCase();
    if (!like.length || !/^[a-z]{3,}$/i.test(s) || TRADE_WORD(plain(low).trim())) continue;
    if (like.some((c) => [...c.name.split(' ').slice(1), ...c.aliases, c.callName ?? ''].some((x) => x.toLowerCase().split(' ').some((p) => p && near(p, low))))) continue;
    if (customers.some((c) => near(firstOf(c).toLowerCase(), low))) continue;
    if (SURNAMES.has(low) || (/^[A-Z]/.test(s) && /^(?:ne|ka|ki|ke|ko|se)$/i.test(w[i + 2] ?? '') && !commonName(s))) return { said: `${firstOf(like[0])} ${s[0].toUpperCase()}${s.slice(1)}`, surname: low, like: like[0] };
  }
  return undefined;
}
/** "Vikram ko" while a card about Rohit waits: the same sentence, about the other person. */
export function otherPerson(heard: string, text: string, customers: Customer[]): string | undefined {
  const w = text.trim().split(/\s+/); if (w.length > 5) return undefined;
  const rest = w.filter((x) => !/^(?:nahi|nahin|no|not|sorry|ji|ka|ki|ke|ko|ne|se)$/i.test(x.replace(/[,.]/g, '')));
  const at = (s: string) => customers.filter((c) => new RegExp(`\\b${firstOf(c)}\\b`, 'i').test(s)), said = at(text), was = at(heard);
  const to = said.filter((c) => !was.includes(c));
  if (to.length !== 1 || was.length !== 1 || rest.some((x) => !said.some((c) => c.name.toLowerCase().split(' ').includes(x.toLowerCase().replace(/[,.]/g, ''))))) return undefined;
  return heard.replace(new RegExp(`\\b${firstOf(was[0])}\\b(?: ${was[0].name.split(' ').slice(1).join(' ')}\\b)?`, 'i'), to[0].name);
}
