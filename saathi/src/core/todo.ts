// Understanding to-dos: what has to be done, when, how often, and changes to the list.
// The main rule: something that still HAS to happen ("500 lene hain", "will pay 500")
// is a to-do. It never changes what anybody owes.
import { asciiDigits, norm, similarity, Token, tokenize } from './text';
import { phonetic } from './match';
import { Lang } from './lang/langs';
import { parseNumberAt } from './numbers';
import { Recur, Repeat, Task } from './types';
import { offWords } from './direction';

const W = (s: string) => s.split(/\s+/).filter(Boolean).map(norm);
const set = (s: string) => new Set(W(s));
const P = (...phrases: string[]) => phrases.map((p) => ' ' + W(p).join(' ') + ' ');
const has = (nt: string, list: string[]) => list.some((p) => nt.includes(p));

export type { Repeat };
export interface OpenItem { list: 'task' | 'order'; id: string; title: string }

// ---------------- what kind of sentence ----------------
const EXPLICIT = P('todo', 'todos', 'to do list', 'task list', 'kaam ki list', 'kaam list', 'new task', 'add task', 'add a task', 'a task',
  'note down', 'note kar', 'note karo', 'make a note', 'mat bhoolna', 'bhoolna mat', 'bhool mat', 'mat bhulna', 'bhulna mat',
  'don t forget', 'dont forget', 'do not forget', 'remember to', 'make sure');
export const isExplicitTodo = (nt: string) => has(nt, EXPLICIT);

const ADDING = P('add', 'put', 'create', 'daal', 'daalo', 'dalo', 'dal', 'jodo', 'likho', 'likh', 'note', 'new');
const LIST = P('kya kaam', 'kaunsa kaam', 'kaunse kaam', 'kaam dikhao', 'kaam batao', 'kaam kya', 'kya karna hai', 'kya kya karna', 'kitne kaam', 'kitna kaam', 'kaam kitna', 'kaam kitne',
  'aaj ka kaam', 'aaj ke kaam', 'kal ka kaam', 'kal ke kaam', 'baaki kaam', 'pending kaam', 'pending', 'what do i have', 'what do i need to do', 'what should i do', 'what do i do', 'what s due', 'what is due', 'anything due',
  'show my to do', 'show to do', 'show the to do', 'show my todo', 'show todo', 'my todo', 'todo dikhao', 'list dikhao', 'to do dikhao', 'my to do', 'my tasks', 'show tasks', 'list tasks', 'any tasks', 's tasks', 'todays tasks', 'my reminders',
  'show reminders', 'any reminders', 'on my list', 'show my list', 'read my list', 'what s next', 'dikhao kaam', 'kitna kaam');
export const asksForList = (nt: string) => has(nt, LIST) && !has(nt, ADDING);

const DONE = P('ho gaya', 'ho gayi', 'ho gaye', 'hogaya', 'ho chuka', 'kar diya', 'kar di', 'kar liya', 'kar li', 'done', 'completed', 'complete', 'finished', 'finish', 'mark', 'tick',
  'bhej diya', 'bhej di', 'de aaya', 'delivered', 'already');
const REMOVE = P('delete', 'remove', 'cancel', 'hata do', 'hatao', 'hata', 'mita do', 'mitao', 'drop', 'undo', 'nikaal do', 'nikal do');
const MOVE = P('snooze', 'ka time', 'move', 'shift', 'postpone', 'reschedule', 'push', 'delay', 'badal do', 'badlo', 'badal', 'change', 'aage badhao', 'taal do', 'tal do');
/** These words are about accounts, so the sentence is never about ticking off a to-do. */
const ACCOUNT = P('khata', 'khaate', 'hisaab', 'udhaar', 'jama', 'credit', 'paid', 'payment', 'clear', 'settle', 'baaki', 'balance', 'entry', 'khatam', 'khatm', 'rupaye', 'rs');
export function listChange(nt: string, tokens: Token[]): 'complete_task' | 'cancel_task' | 'move_task' | null {
  if (has(nt, ACCOUNT)) return null;
  return has(nt, MOVE) ? 'move_task' : has(nt, REMOVE) || offWords(tokens).size > 0 ? 'cancel_task' : has(nt, DONE) ? 'complete_task' : null;
}

/** An entry is clearly meant, even if it is phrased as a duty ("50 likhna hai"). */
export const isExplicitEntry = (nt: string) => has(nt, P('likho', 'likh', 'likhna', 'likhlo', 'likhdo', 'jama', 'udhaar', 'udhar', 'credit', 'khaate', 'khate', 'khata', 'kitna', 'kitne', 'kitni', 'how much', 'paid', 'gave', 'received'));

// Endings and words that say something has yet to happen: a duty or the future tense.
// They must not fit names or goods: Ramesh+e (રમેશે), Patel and oil (पटेल, तेल), Durga (درگا),
// Yadav (ଯାଦବ) and money (പണം) end almost like a future tense. tests/todo.test.ts checks these.
const E = '(?=\\s|$|[.,!?।۔؟])';
const DEV = new RegExp(`(?<!कित|इत|उत|जित|अप|पुरा|\\s|^)(ना|नी|ने)\\s+(है|हैं|होगा|होगी|होंगे|पड़ेगा|चाहिए)|\\S(ेगा|ेगी|ेंगे|एगा|एगी|एंगे|ाएगा|ूँगा|ूंगा|ूँगी|ूंगी|ऊँगा|ऊंगा)${E}`);
const AHEAD: Partial<Record<Lang, RegExp>> = {
  hi: DEV,
  bn: new RegExp(`তে\\s+হবে|দরকার|উচিত|\\S(বে|বেন|বো)${E}`),
  mr: new RegExp(`ाय(चा|ची|चे|चं|च्या)${E}|पाहिजे|लागेल|\\Sणार${E}|(?<!पट|प|त)ेल${E}|\\Sतील${E}`),
  te: new RegExp(`\\S(ాలి|స్తాడు|స్తారు|స్తుంది|స్తాను)${E}|అవసరం`),
  ta: new RegExp(`\\S(ணும்|ப்பார்|வார்|ப்பான்|வான்|ப்பாங்க)${E}|வேண்டும்`),
  gu: new RegExp(`\\Sવા(નું|નો|ની|ના)${E}|પડશે|જોઈએ|[ક-હ]શે${E}|લેશે${E}`),
  ur: new RegExp(`(?<!کت|ات|اپ|\\s|^)(نا|نی|نے)\\s+(ہے|ہیں|ہوگا|ہو گا|پڑے|چاہیے)|\\s(گا|گی|گے)${E}`),
  kn: new RegExp(`ಬೇಕು|ಬೇಕಾಗಿದೆ|\\S(ತ್ತಾರೆ|ತ್ತಾನೆ|ತ್ತಾಳೆ)${E}`),
  or: new RegExp(`ବାକୁ\\s+(ହେବ|ଅଛି|ପଡ଼ିବ)|ବାର\\s+ଅଛି|ଦରକାର|\\S(ବେ|ିବ|ିବି)${E}|(?:^|\\s)(ଦେବ|ନେବ|ଯିବ)${E}`),
  ml: new RegExp(`\\S(?<!(?:^|\\s)പ|കാര)ണം${E}|തരും|വരും`),
  pa: new RegExp(`(?<!ਕਿੰ|ਇੰ|\\s|^)(ਣਾ|ਣੀ|ਣੇ|ਨਾ|ਨੀ)\\s+(ਹੈ|ਹਨ|ਪਵੇਗਾ|ਚਾਹੀਦਾ)|\\S(ੇਗਾ|ੇਗੀ|ਣਗੇ|ੂੰਗਾ)${E}`),
};
const ROMAN_AHEAD = new RegExp(
  '\\b(?!(?:kit|it|ut|jit|ap|pura)n[aei]\\b)[a-z]{2,}n[aei] (?:hai|hain|he|hoga|hogi|honge|padega|padegi|padenge|chahiye)\\b' +
  '|\\b[a-z]+(?:ega|egi|enge|unga|ungi)\\b|\\b(?:zaroorat|zaruri|zaroori)\\b' +
  "|\\b(?:need|needs|have|has|got|want|wants|going|supposed|ought) to\\b|\\b(?:must|should|will|shall|gonna)\\b|['’]ll\\b", 'i');

export const isAhead = (text: string, lang: Lang) => ROMAN_AHEAD.test(text) || !!AHEAD[lang]?.test(text) || (lang === 'mr' && DEV.test(text));

const POLITE = set('please pls plz kindly can could you would hey ok okay also and to just zubaani mujhe hamko humko bhai i me we lets let s');
/** Verbs that begin an instruction. With money and a customer, only those that cannot be an entry count. */
const STRONG = set('call phone ring meet visit collect get take pay ask tell message text email inform recover');
const VERBS = set(`call phone ring meet visit collect get take pay ask tell message text email inform recover check clean fix repair book renew submit bring pick fetch
  open close lock water print return refill replace cook pack count update prepare arrange plan schedule start wash sweep talk follow deposit withdraw transfer
  make find look try read review sell install charge turn switch file sort wrap label restock buy order purchase throw keep hire train`);
const BUY = set('buy purchase order restock');
const ENDS = set('karo kar karna karlo karwao karwana karva bharo bharna bhar bulao bulana lana laana lao laao kholo kholna dekho dekhna milna milo saaf check phone call poochna poocho uthana uthao banana banao');

export function firstVerb(tokens: Token[], skip: Set<number>): Token | undefined {
  return tokens.find((t, i) => !skip.has(i) && !POLITE.has(t.n));
}
export const startsWithVerb = (t: Token | undefined, withEntry: boolean) => !!t && (withEntry ? STRONG : VERBS).has(t.n);
export const startsWithBuy = (t: Token | undefined) => !!t && BUY.has(t.n);
export const hasActionWord = (tokens: Token[]) => tokens.some((t) => ENDS.has(t.n));

// ---------------- how often, how urgent ----------------
const EVERY = set('every each har prati');
const CYCLE = new Map<string, Repeat>(([
 
  ...W('day din subah morning shaam evening raat night dopahar afternoon').map((w) => [w, 'daily']),
  ...W('week hafte hafta').map((w) => [w, 'weekly']), ...W('month mahine mahina').map((w) => [w, 'monthly']),
  ...W('monday tuesday wednesday thursday friday saturday sunday somvaar somvar mangalvaar mangalvar budhvaar budhvar guruvaar guruvar shukravaar shukravar shanivaar shanivar ravivaar ravivar itvaar itvar').map((w) => [w, 'weekly']),
] as [string, Repeat][]));
const ONE = new Map<string, Repeat>([...W('daily everyday roz rozana rozaana').map((w) => [w, 'daily']), ...W('weekly').map((w) => [w, 'weekly']), ...W('monthly').map((w) => [w, 'monthly'])] as [string, Repeat][]);
const WHOLE = set('day din week hafte hafta month mahine mahina');

const UNIT = new Map<string, Repeat>([...W('day days din dino').map((w) => [w, 'daily']), ...W('week weeks hafta hafte hafto').map((w) => [w, 'weekly']), ...W('month months mahina mahine mahino').map((w) => [w, 'monthly'])] as [string, Repeat][]);
const DAYNUM = new Map<string, number>(([
  ['sunday sundays ravivaar ravivar itvaar itvar', 0], ['monday mondays somvaar somvar', 1], ['tuesday tuesdays mangalvaar mangalvar', 2], ['wednesday wednesdays budhvaar budhvar', 3],
  ['thursday thursdays guruvaar guruvar', 4], ['friday fridays shukravaar shukravar', 5], ['saturday saturdays shanivaar shanivar', 6],
] as [string, number][]).flatMap(([w, d]) => W(w).map((x): [string, number] => [x, d])));
const JOIN = set('and aur or ya ko');
const OTHER = set('other alternate alternative second doosre dusre');
const EXCEPT = set('except chhodkar chodkar chhod chod');

export interface RepeatHit extends Recur { repeat: Repeat; used: Set<number> }

export function parseRepeat(tokens: Token[]): RepeatHit | null {
  const n = (i: number) => tokens[i]?.n ?? '';
  const range = (from: number, to: number) => new Set(Array.from({ length: to - from }, (_, k) => from + k));
  for (let i = 0; i < tokens.length; i++) {
    const every = EVERY.has(n(i));
    const j = every ? i + 1 : i;
    // "every 2 days", "har teen hafte mein", "every other day", "alternate days"
    const num = every ? parseNumberAt(tokens, j) : null;
    const other = OTHER.has(n(j)) && (every || n(j).startsWith('alternat'));
    const k = num ? num.end : other ? j + 1 : -1;
    const unit = k > 0 ? UNIT.get(n(k)) : undefined;
    const count = other ? 2 : num?.value ?? 0;
    if (unit && Number.isInteger(count) && count >= 1 && count <= 365) {
      const tail = ['mein', 'me', 'baad', 'par', 'pe'].map(norm).includes(n(k + 1)) ? 2 : 1;
      return { repeat: unit, every: count > 1 ? count : undefined, used: range(i, k + tail) };
    }
    // "weekdays", "every weekday", "every weekend"
    const raw = tokens[j]?.raw ?? '';
    if (raw === 'weekdays' || (every && raw === 'weekday')) return { repeat: 'weekly', days: [1, 2, 3, 4, 5], used: range(n(i - 1) === 'on' ? i - 1 : i, j + 1) };
    if (raw === 'weekends' || (every && raw === 'weekend')) return { repeat: 'weekly', days: [0, 6], used: range(n(i - 1) === 'on' ? i - 1 : i, j + 1) };
    // "every Monday and Thursday", "har somvaar aur guruvaar", "every Monday to Saturday", "on Mondays"
    const first = DAYNUM.get(n(j));
    if (first !== undefined && (every || /days$/.test(raw))) {
      const days = new Set([first]);
      let end = j + 1;
      const last = DAYNUM.get(n(end + 1));
      if (['to', 'se', 'till'].includes(n(end)) && last !== undefined) {
        for (let d = first; d !== last; d = (d + 1) % 7) days.add(d);
        days.add(last);
        end += 2;
      } else {
        for (;;) {
          let next = end;
          while (JOIN.has(n(next))) next++;
          if (EVERY.has(n(next))) next++;
          const d = DAYNUM.get(n(next));
          if (d === undefined) break;
          days.add(d);
          end = next + 1;
        }
      }
      if (n(end) === 'ko') end++;
      return { repeat: 'weekly', days: [...days].sort(), used: range(n(i - 1) === 'on' ? i - 1 : i, end) };
    }
    const one = ONE.get(n(i)) ?? (every ? CYCLE.get(n(j)) : undefined);
    if (one) {
      const used = new Set(every && WHOLE.has(n(j)) ? [i, j] : [i]);
      // "every day except Sunday", "roz Sunday chhodkar"
      for (let x = i; one === 'daily' && x < tokens.length; x++) {
        const d = DAYNUM.get(n(x));
        if (d === undefined) continue;
        const before = EXCEPT.has(n(x - 1)), after = ['ko', 'ke'].includes(n(x + 1)) ? x + 2 : x + 1;
        if (!before && !EXCEPT.has(n(after))) continue;
        for (let y = before ? x - 1 : x; y <= (before ? x : after); y++) used.add(y);
        if (!before && ['kar', 'ke'].includes(n(after + 1))) used.add(after + 1);
        return { repeat: 'weekly', days: [0, 1, 2, 3, 4, 5, 6].filter((y) => y !== d), used };
      }
      return { repeat: one, used };
    }
  }
  return null;
}

/** The first date that fits "on Mon and Thu": today if its time is still to come. */
export function firstOn(days: number[], now: Date, time?: number): number {
  for (let k = 0; k <= 7; k++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + k);
    if (time !== undefined) d.setHours(0, 0, 0, time);
    if (days.includes(d.getDay()) && (time === undefined || d.getTime() > now.getTime())) return d.getTime();
  }
  return now.getTime();
}
const URGENT = set('urgent urgently asap zaroori zaruri jaldi turant immediately important');
export const urgentWords = (tokens: Token[]) => new Set(tokens.flatMap((t, i) => (URGENT.has(t.n) ? [i] : [])));

/** When a repeating to-do is next due, after being done. */
export function nextDue(at: number, rule: Recur | Repeat, now = Date.now()): number {
  const { repeat, every = 1, days } = typeof rule === 'string' ? { repeat: rule } as Recur : rule;
  const first = new Date(at), today = new Date(now).setHours(23, 59, 59, 999);
  const step = Math.max(1, Math.floor(every));
  if (repeat === 'weekly' && days?.length) {
    // weeks start on Monday; "every 2 weeks" counts from the week of the first date
    const monday = (d: Date) => Math.round(new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)).getTime() / 86400000);
    for (let k = 1; k < 20000; k++) {
      const d = new Date(first);
      d.setDate(first.getDate() + k);
      if (d.getTime() > today && days.includes(d.getDay()) && Math.round((monday(d) - monday(first)) / 7) % step === 0) return d.getTime();
    }
    return at;
  }
  for (let k = step; k < 20000; k += step) {
    const d = new Date(first);
    if (repeat === 'daily') d.setDate(first.getDate() + k);
    else if (repeat === 'weekly') d.setDate(first.getDate() + 7 * k);
    else {
      // the 31st becomes the last day of a shorter month
      d.setDate(1); d.setMonth(first.getMonth() + k);
      d.setDate(Math.min(first.getDate(), new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    }
    if (d.getTime() > today) return d.getTime();
  }
  return at;
}

// ---------------- kinds, tags and filters ----------------
export type Category = 'calls' | 'money' | 'deliveries' | 'other';
const CALL = /\b(?:call|phone|ring|fon)\b|फ़?ोन|कॉल|फोन|ফোন|কল|ఫోన్|కాల్|போன்|ஃபோன்|કૉલ|ફોન|فون|کال|ಫೋನ್|ಕರೆ|ଫୋନ|ഫോൺ|വിളി|ਫ਼?ੋਨ|ਫੋਨ|ਕਾਲ/iu;
export const categoryOf = (t: Pick<Task, 'kind' | 'text' | 'collect'>): Category =>
  t.kind === 'delivery' ? 'deliveries' : t.collect ? 'money' : CALL.test(t.text) ? 'calls' : 'other';

export const isLate = (t: Pick<Task, 'dueAt' | 'hasTime'>, now: number) =>
  t.dueAt !== undefined && (t.hasTime ? t.dueAt < now : t.dueAt < new Date(now).setHours(0, 0, 0, 0));

const TAG = /(?:^|\s)#([\p{L}\p{N}][\p{L}\p{M}\p{N}_-]{0,19})/gu;
export function takeTags(text: string): { text: string; tags: string[] } {
  const tags = [...new Set([...text.matchAll(TAG)].map((m) => m[1].toLowerCase()))].slice(0, 5);
  return { text: tags.length ? text.replace(TAG, ' ').replace(/\s+/g, ' ').trim() : text, tags };
}

export interface ListFilter { late?: boolean; category?: Category; customers?: string[] }
const ASK = /^ (?:show|what|which|who|list|any|kisko|kise|kisse|kis|kaunsi|kaunse) | (?:dikhao|batao|dikha) /;
/** "what calls do I have", "show overdue tasks", "Pappu ke kaam dikhao", "kisse paise lene hain" */
export function listFilter(nt: string, customers: string[]): ListFilter | null {
  if (!ASK.test(nt) || has(nt, ADDING)) return null;
  if (has(nt, P('overdue', 'late'))) return { late: true };
  if (has(nt, P('deliveries', 'delivery'))) return { category: 'deliveries' };
  if (has(nt, P('collect', 'kisse paise lene', 'kis se paise lene', 'kisse lene', 'money to collect'))) return { category: 'money' };
  if (has(nt, P('calls', 'kisko call', 'kise call', 'kisko phone', 'kise phone'))) return { category: 'calls' };
  if (customers.length && has(nt, P('kaam', 'todo', 'todos', 'to do', 'to dos', 'task', 'tasks', 'reminders'))) return { customers };
  return null;
}

// ---------------- changing to-dos by voice ----------------
export interface TodoEdit { about: string; change: { text?: string; notes?: string; urgent?: boolean } }
/** "rename X to Y", "add a note to X: …", "make X urgent". The caller checks that X is a to-do. */
export function parseEdit(text: string): TodoEdit | null {
  const s = text.trim().replace(/[.!]+$/, '');
  const cap = (x: string) => x.trim().replace(/^./, (c) => c.toUpperCase()).slice(0, 300);
  let m = s.match(/^(?:please )?(?:rename|change) (.+?) to (.+)$/i) ?? s.match(/^(.+?) ka naam (.+?) (?:kar|rakh) ?(?:do|o)?$/i);
  if (m) return { about: m[1], change: { text: cap(m[2]) } };
  m = s.match(/^(?:please )?add (?:a )?note (?:to|on|for) (.+?)\s*[:,–-]\s*(.+)$/i) ?? s.match(/^(.+?) (?:mein|me|par|pe) note(?: (?:add karo|karo|likho|daalo))?\s*[:,–-]\s*(.+)$/i);
  if (m) return { about: m[1], change: { notes: cap(m[2]) } };
  m = s.match(/^(?:please )?(?:make|mark|set) (.+?) (?:as )?(not )?(?:urgent|important)$/i);
  if (m) return { about: m[1], change: { urgent: !m[2] } };
  m = s.match(/^(.+?) (?:ko )?(?:urgent|zaroori|zaruri) (?:bana|kar) ?(?:do|o)$/i);
  return m ? { about: m[1], change: { urgent: true } } : null;
}

const FILL = set('the my all sab saare sare kaam todo todos to do dos tasks task list is are ko ke hai hain please mark as now sabhi everything i have ve');
const only = (tokens: Token[], words: Set<string>) => tokens.every((t) => words.has(t.n) || FILL.has(t.n));
const ALLDONE = set('done complete completed finished ho gaya gaye gayi kar diya diye do karo');
export const wantsAllDone = (tokens: Token[]) =>
  tokens.some((t) => ['al', 'sab', 'sare', 'sabhi', 'everything'].includes(t.n)) && tokens.some((t) => ['done', 'complete', 'completed', 'finished', 'ho', 'diye'].map(norm).includes(t.n)) &&
  !tokens.some((t) => t.raw === 'clear') && only(tokens, ALLDONE);
const CLEAR = set('clear remove delete hata do hatao hatado completed done finished gaye ho');
export const wantsClearDone = (tokens: Token[]) =>
  tokens.some((t) => ['completed', 'done', 'finished', 'gaye'].map(norm).includes(t.n)) && tokens.some((t) => ['clear', 'remove', 'delete', 'hata', 'hatao', 'hatado'].map(norm).includes(t.n)) && only(tokens, CLEAR);
/** "reopen X", "undo X done", "X is not done", "X abhi nahi hua" */
export const wantsReopen = (nt: string) =>
  / (?:reopen|untick|unmark) /.test(nt) || / undo .*done /.test(nt) || has(nt, P('not done', 'nahi hua', 'nahi hui', 'wapas kholo', 'dobara kholo'));

// ---------------- the words of the to-do itself ----------------
const BEFORE = new Set(['at', 'on', 'by', 'before', 'in', 'till', 'until', 'around', 'this', 'from', 'the']);
const AFTER = new Set(['ko', 'ke', 'mein', 'me', 'par', 'tak', 'se']);

const LEAD = [
  /^(?:please|pls|plz|kindly|hey|ok|okay|zubaani|mujhe|humko|hamko)[\s,]+/i,
  /^(?:can|could|would) you\s+/i,
  /^remind me(?: (?:to|that|about))?\s+/i,
  /^(?:i|we) (?:really )?(?:need|have|want|got) to\s+/i, /^(?:i|we) (?:must|should|will|shall)\s+/i, /^(?:need|have) to\s+/i,
  /^(?:don['’]?t|do not) forget (?:to |about )?/i, /^(?:remember|make sure)(?: to| that| you)?\s+/i,
  /^(?:add|put|create|make|set|new)(?: a| an| the)?(?: new)? (?:to-?\s?do|task|reminder|note)(?: to| for| that| about)?[\s:,-]+/i,
  /^(?:to-?\s?do|task|reminder|note)(?: list)? (?:mein|me|main|down)\s+/i, /^(?:to-?\s?do|task|reminder|note)\s*[:-]\s*/i,
  /^note (?:kar ?(?:lo|do|o)?|karo)\s*(?:ki)?[\s:,-]*/i,
  /^to\s+/i, /^[\s,.:;–-]+/,
];
const TAIL = [
  /\s+(?:to|in|on|into) (?:my |the )?(?:to-?\s?do|task)s?(?: list)?$/i,
  /\s+(?:(?:ki|ka|ke)\s+)?reminder(?:\s+(?:laga|set|daal))?(?:\s+(?:do|dena|de|lo|kar do|karo))?$/i,
  /\s+(?:mat bh[ou]+lna|bh[ou]+lna mat|bh[ou]+l mat (?:jana|jaana))$/i,
  /[\s,.:;!–-]+$/,
];

const ON_LIST = [/^(?:add|put|note)\s+/i, /^(?:kaam ki list|list) (?:mein|me|main)\s+/i, /\s+(?:add|daal|daalo|dalo|likh|likho|note)(?: (?:kar ?(?:do|lo)?|karo|do|lo|dena))?$/i];

/** The sentence without its date, "remind me to" and so on, keeping the speaker's own words and spelling. */
export function todoText(original: string, tokens: Token[], drop: Set<number>, dates: Set<number>): string {
  const gone = new Set(drop);
  // "yaad dila dena", "yaad dila do": the helper verb goes with the phrase
  for (const i of drop) if (/^(?:dila|dilaa|dilana|dilaana)$/.test(tokens[i]?.raw ?? '') && /^(?:dena|do|dijiye|dijie|dena ji)$/.test(tokens[i + 1]?.raw ?? '')) gone.add(i + 1);
  for (const i of dates) {
    gone.add(i);
    for (let k = i - 1; k >= 0 && BEFORE.has(tokens[k].raw) && !gone.has(k); k--) gone.add(k);
    if (tokens[i + 1] && AFTER.has(tokens[i + 1].raw) && !dates.has(i + 1)) gone.add(i + 1);
  }
  const s = asciiDigits(original).normalize('NFC');
  let at = 0, out = '';
  tokens.forEach((t, i) => {
    const word = t.orig ?? t.src;
    if (!word) return;
    let end = i + 1; // one phrase can stand for several tokens ("yaad dilana")
    while (end < tokens.length && !tokens[end].src) end++;
    const removed = Array.from({ length: end - i }, (_, k) => i + k).some((k) => gone.has(k) && (k === i || t.orig === undefined));
    // step over kept words too, so that the "in" of "Remind" is never taken for the word "in"
    const pos = s.indexOf(word, at);
    if (pos < 0) return;
    out += s.slice(at, removed ? pos : pos + word.length);
    at = pos + word.length;
  });
  out = (out + s.slice(at)).replace(/\s+([,.!?])/g, '$1').replace(/\s+/g, ' ').trim();
  // "add … to my to-do list", "to-do list mein … add karo"
  const onList = /\b(?:to-?\s?do|task)s?\b(?: list)?|\bkaam ki list\b/i.test(original);
  for (let before = ''; before !== out;) {
    before = out;
    for (const re of [...LEAD, ...TAIL, ...(onList ? ON_LIST : [])]) { const t = out.replace(re, '').trim(); if (t) out = t; }
  }
  return out.charAt(0).toUpperCase() + out.slice(1);
}

// ---------------- which to-do is meant ----------------
const COMMAND = set(`ho gaya gayi gaye hogaya chuka kar diya di liya li karo karna do de dena done completed complete finished finish mark as tick already delivered
  snooze time reopen untick unmark not nahi hua hui wapas kholo dobara abhi ab
  delete remove cancel hata hatao mita mitao drop undo nikaal nikal move shift postpone reschedule push delay badal badlo change aage badhao taal tal
  the a an to my from of in on is was it i have has list todo task kaam wala wali wale ko ka ke ki se ne mein me hai hain reminder please bhej aaya off for with and`);

/** Open to-dos that fit best. Several if they fit equally well. */
export function findTodos(tokens: Token[], skip: Set<number>, open: OpenItem[]): OpenItem[] {
  const stem = (w: string) => (w.length > 5 ? w.replace(/ing$/, '') : w);
  const off = offWords(tokens);
  const said = tokens.filter((t, i) => !skip.has(i) && !off.has(i) && t.src && !COMMAND.has(t.n) && t.raw.length > 1).map((t) => stem(phonetic(t.raw)));
  if (!said.length) return [];
  const alike = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 4 && similarity(a, b) >= 0.8);
  const scored = open.map((item) => {
    const title = tokenize(item.title).filter((t) => !COMMAND.has(t.n)).map((t) => stem(phonetic(t.raw)));
    const hit = said.filter((w) => title.some((x) => alike(w, x))).length;
    return { item, fit: hit / said.length, cover: title.length ? hit / title.length : 0 };
  }).filter((x) => x.fit > 0.5).sort((a, b) => b.fit - a.fit || b.cover - a.cover);
  return scored.filter((x) => x.fit === scored[0].fit && x.cover === scored[0].cover).slice(0, 6).map((x) => x.item);
}
