// Does a sentence add to what somebody owes, or take something off it?
// Getting this wrong charges a customer twice, so "add" is never assumed for an unknown verb.
import { norm, Token } from './text';

const set = (s: string) => new Set(s.split(/\s+/).filter(Boolean).map(norm));

// "hata do", "hatado", "hatao", "hatana", "hataiye", "ghatado", "mita do", "nikaldo", "kaat do" …
const END = '(?:o|do|de|dena|dena|dijiye|dijie|dijiyega|dijiega|iye|iyega|ie|na|ne|ni|lo|lena|kar|karo|kardo|karna|diya|di|unga|ungi)?';
const VERB = new RegExp(`^(?:hata|hta|ghata|gata|mita|nikal|nikl|kat)${END}$`);
const WORD = set('undo cancel minus deduct deducted subtract remove removed delete deleted reduce reduced decrease decreased erase waive waived');
const WITH_KAR = new Set(['kam', 'less', 'maaf', 'maf', 'maafi', 'discount']); // only together with "karo" ("kaam" is work)
const KAR = set('kar karo kardo karna karde kariye karein kijiye kardena karwao kiya do de');
const JOINED = /^(?:kam|less|maaf|maf)(?:kar|karo|kardo|karna|kardena)$/;

/** The words that say "take off". Empty if there are none. */
export function offWords(tokens: Token[]): Set<number> {
  const out = new Set<number>();
  tokens.forEach((t, i) => {
    if (VERB.test(t.n) || WORD.has(t.n) || JOINED.test(t.raw)) out.add(i);
    else if (WITH_KAR.has(t.raw) && tokens[i + 1] && KAR.has(tokens[i + 1].n)) out.add(i);
    // "take 50 off", "knock 20 off"
    else if (t.raw === 'off' && tokens.slice(0, i).some((x) => ['take', 'knock', 'cut'].includes(x.raw))) {
      out.add(i);
      tokens.forEach((x, k) => { if (k < i && ['take', 'knock', 'cut'].includes(x.raw)) out.add(k); });
    }
  });
  return out;
}

/** "khate se", "khata say", "khate mein se", "from … account": out of the account. */
export const fromAccount = (nt: string) =>
  / (?:khata|khate|hisab|udhar|acount|balance) (?:me |mein |men )?(?:se|say|sey) /.test(nt) || / from (?:\S+ ){0,5}(?:acount|khata|khate|balance) /.test(nt);

const ADD = set('likho likh likhna likhlo likhdo likhiye likhdena add jodo jod joddo jodna daal daalo dal dalo daldo chadha chadhao chadhado put write charge');
export const saysAdd = (tokens: Token[]) => tokens.some((t) => ADD.has(t.n));
const REPLACE = /^(?:hata|ghata|mita|nikal)(?:ke|kar|kr|kay)$/;
/** "120 hatake 100 likho" asks for two changes in one entry. */
export const replaces = (tokens: Token[]) => tokens.some((t) => REPLACE.test(t.n)) && saysAdd(tokens);

const NOT = set('mat nahi nahin na dont not never');
/** "120 mat hatao", "don't remove": nothing must happen. */
export const refuses = (tokens: Token[]) => tokens.some((t, i) => NOT.has(t.n) || (t.raw === 'don' && tokens[i + 1]?.raw === 't'));

const ALL = set('poora pura poore pure puri sab saara sara saare sare all full entire whole everything');
export const saysAll = (tokens: Token[]) => tokens.some((t) => ALL.has(t.n));
export const namesLastEntry = (nt: string) => / (?:entry|entri|pichli|pichla|pichle|last) /.test(nt) || / (?:pichhli|pichhla) /.test(nt);

/** A word that looks like an instruction we do not know ("xyzdo", "xyzkaro"). */
export const looksLikeOrder = (w: string) => /.{2,}(?:do|dena|dijiye|dijie|karo|kardo|kijiye)$/.test(w);

// ---------------- who took money from whom ----------------
// "Ramesh SE 120 liya": the shop took it from Ramesh, so he owes less.
// "Ramesh NE 120 liya", "Ramesh ne mujhSE 120 liye": Ramesh took it, so he owes more.
const SE = new Set(['se', 'say', 'sey']);
const SHOP_FROM = /(?: (?:mujhse|muje|mujse|humse|hamse|hmse)| (?:mujh|muj|hum|ham|mere|hamare|humare|meri|dukan|shop|store|yahan)(?: pas)? (?:se|say|sey)| from (?:me|us|here|(?:the |my |our )?(?:shop|store))) /;
/** Words that may stand between a name and its "se": "Ramesh ji ke paas se", "604 wale se". */
const LINK = set('ji jee bhai bhaiya sahab saab uncle aunty wale wala wali number no ke ka mein me paas pas kaas sir madam');
const NOT_A_PERSON = set('khata khate hisaab account udhaar balance upi gpay phonepe paytm cash card bank online cheque subah shaam raat dopahar aaj kal parso abhi');

export type Source = 'customer' | 'shop' | 'unclear' | null;

/** Where the money or goods came FROM. `who` = the tokens naming the customer, if known. */
export function sourceOf(tokens: Token[], nt: string, who: Set<number>, dates: Set<number>): Source {
  if (SHOP_FROM.test(nt)) return 'shop';
  let found: Source = null;
  tokens.forEach((t, i) => {
    if (t.raw === 'from') {
      let k = i + 1;
      while (tokens[k] && ['mr', 'mrs', 'the', 'my', 'customer', 'flat'].includes(tokens[k].raw)) k++;
      if (who.has(k) || (!who.size && tokens[k] && !/^\d/.test(tokens[k].raw) && !dates.has(k))) found = 'customer';
      return;
    }
    if (!SE.has(t.n) || dates.has(i)) return;
    let k = i - 1;
    while (k >= 0 && !who.has(k) && LINK.has(tokens[k].n)) k--;
    if (k < 0 || dates.has(k) || NOT_A_PERSON.has(tokens[k].n)) return;
    if (who.has(k) || (!who.size && !/^\d/.test(tokens[k].raw))) found = 'customer';
    else if (!found && who.size && k > Math.max(...who)) found = 'unclear';
  });
  // "Ramesh ne …": Ramesh is the one who did it
  if (found === 'customer') {
    const last = who.size ? Math.max(...who) : -1;
    let k = last + 1;
    while (last >= 0 && tokens[k] && LINK.has(tokens[k].n)) k++;
    if (last >= 0 && tokens[k]?.n === 'ne') return 'unclear';
  }
  return found;
}

const GOT = set('liya liye lia lie li leliya leliye lelia lelie leli mila mile mili milgaye milgaya milgaye vasool vasul wasool wasul received recieved got took taken collected recovered aaye aye aagaye');
/** Money was received. Only means something together with who it came from. */
export const gotMoney = (tokens: Token[], nt: string) => tokens.some((t) => GOT.has(t.n)) || / le gaye /.test(nt);
/** "vasool kiye", and verbs that say "I took" by themselves (తీసుకున్నాను, வாங்கினேன் …). */
export const shopTook = (tokens: Token[]) => tokens.some((t) => VASOOL.has(t.n));
const VASOOL = set('vasool vasul wasool wasul');

const NEVER = set('nahi nahin nhi not never mat');
/** "120 nahi liya", "haven't received": it did not happen, so nothing may be saved. */
export const didNotHappen = (tokens: Token[]) =>
  tokens.some((t, i) => NEVER.has(t.n) || (t.raw === 't' && /^(?:don|didn|haven|hasn|hadn|doesn|isn|wasn|won)$/.test(tokens[i - 1]?.raw ?? '')));

// ---------------- paying back: "lauta diye", "wapis kardiye", "chuka diya" ----------------
const BACK = set('lauta lota lautaa lautaye lautaya lautayi lautaaye loutaye wapas chuka chukaya chukaye chukayi chukta ada utar utara utare nipta niptaya niptaye nibta bhar bhara bhare returned repaid');
const FINISH = set('diya diye di die dia gaya gaye gayi kar kiya kiye ki de lautaye lautaya lautayi chukaya chukaye chukayi niptaya niptaye utara utare bhara bhare returned repaid');
const UPI = set('upi gpay phonepe paytm bhim transfer online');
const PAST = set('kiya kiye kar diya diye kardiya kardiye die dia gaya');
const SHOP_DID = set('maine mene mainne meine humne hamne hamane humane');

/** Money was given back (by somebody: see `shopGave` for who). */
export function paidBack(tokens: Token[], nt: string): boolean {
  if (/ (?:paid|gave|given) back | paid off | cleared (?:his|her|their|the|all) /.test(nt)) return true;
  const n = tokens.map((t) => t.n);
  return (n.some((x) => BACK.has(x)) && n.some((x) => FINISH.has(x))) || (n.some((x) => UPI.has(x)) && / ne /.test(nt) && n.some((x) => PAST.has(x)));
}
/** "maine Ramesh ko 50 lauta diye", "I returned 50 to Ramesh": the shop gave it, so he owes more. */
export const shopGave = (tokens: Token[], nt: string) =>
  (tokens.some((t) => SHOP_DID.has(t.n)) && / ko /.test(nt)) || (/ (?:i|we) /.test(nt) && / to /.test(nt) && / (?:paid|gave|given|returned|repaid) /.test(nt)) ||
  (/ (?:wapas|lauta|returned) /.test(nt) && / ko /.test(nt) && !/ ne /.test(nt) && !/ (?:mujhe|muje|mujhko|mujko|humko|hamko|hume|hame|dukan) /.test(nt));

const HALF = set('half aadha aadhe aadhi');
const MEASURE = set('kilo kg litre liter ltr packet pkt dozen darjan bottle piece pcs box dabba hour hours ghanta ghante an');
/** "aadha", "half": a part of what is owed. Not "aadha kilo", "half an hour". */
export const halfWords = (tokens: Token[]) => new Set(tokens.flatMap((t, i) => (HALF.has(t.n) && !MEASURE.has(tokens[i + 1]?.n ?? '') ? [i] : [])));
