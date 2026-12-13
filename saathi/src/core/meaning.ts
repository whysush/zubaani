// What a sentence means as a whole, before its words are looked at one by one: "agar woh 500 de deta" is a wish,
// "300, nahi nahi, 350" is 350, "200 likho… rehne do" is nothing at all, and "800 ka samaan, 300 de gaya, baaki
// likh lo" is 500 owed. Hindi, Hinglish and English; amounts are figures by now (intent.ts, `figures`).

export type Meaning =
  | { k: 'same' }
  | { k: 'text'; text: string }      // the same thing in plainer words
  | { k: 'task'; text: string }      // something still to be done: never money in the khata
  | { k: 'nothing'; why: 'if' | 'dropped' | 'not' | 'chat' }
  | { k: 'supplier_paid' }           // there are no supplier accounts: say so
  | { k: 'which_way' };              // a person and an amount, and not a word on who gave what

const GAVE = '(?:de (?:diy[ae]|di|gay[ae]|gayi|chuk[aei])|diy[ae]|di|chuk[ao]\\w*(?: diy[ae]| gay[ae])?|jama (?:kiy[ae]|kar\\w*)|(?:transfer|tra?nsa?f\\w*|transaphar) (?:kiy[ae]|kar\\w*)|paid|gave)';
const SMALL = '(?:rupa\\w*|rupis|rs|ka|ki|ke|ko|ne|to|diye|diya|di|likho|likh|lo|do|hai|the|tha|the|bola|arre|are|arey|oh|bikri|cash|nakad|sale|sel|jama|udhar|khate|mein|na|sorry|ji|han|bhai)';
// what is counted, so the number before it is not money
const COUNTED = '(?:kilo|kg|gram|litre|liter|packet|pack|dozen|darjan|piece|pis|suit|sut|kurt[aei]|shirt|pant|sari|sadi|blouse|kapd[ae]|jod[aei]|cake|plate|tiffin|thali|bottle|botal|dabb[ae]|bori|peti|meter|metre|mahin[ae]|din|dino|ghant[ae]|class|photo|copy|kopi\\w*|and[ae]|br[ea]d|roti\\w*|samos[ae]|kitab\\w*|kard|card|chadar\\w*|sal|sil|number|nambar|baje)';
const WHOLESALE = /\b(?:supplier\w*|sapl\w+|wholesale\w*|hol ?s[ea]l\w*|thok|mandi|distributor|di+lar|dealer|vikreta|(?:company|kampani|kanpani) (?:wal\w*|ko)|agency|ejensi|ejency)\b/i;

/** "3 packet doodh 90 hue": the 3 is not money. */
export const withoutCounts = (t: string) => t.replace(new RegExp(`\\b\\d+(?= ${COUNTED}\\b)`, 'gi'), '');
/** The person in the sentence is written as @. */
/** One spelling for long vowels: samaan, saamaan and saman are one word. */
const plainSpelling = (x: string) => x.replace(/aa+/g, 'a').replace(/ee+/g, 'i').replace(/oo+/g, 'u');

export function meaningOf(said: string, named: boolean): Meaning {
  const written = ` ${said.toLowerCase().replace(/[^\p{L}\p{M}\d@':. ]+/gu, ' ').replace(/\s+/g, ' ').trim()} `, t = plainSpelling(written);
  const money = /\d/.test(t);
  // ---- taken back in the same breath: "200 likho… arre chhodo, rehne do"
  if (/\b(?:chh?od(?:o|do|iye|iy[ae]| do| de)?|reh?ne (?:do|de|dijiye)|rahne (?:do|de|dijiye)|jane (?:do|de|dijiye)|never ?mind|forget it|leave it|scratch that|mat likh\w*)\s*(?:abhi|yar|bhai|ji|isko|ise|isse)? $/.test(t)) return { k: 'nothing', why: 'dropped' };
  if (/^ (?:are |arre )?(?:cancel|kensal|kainsal|kaensil|kai?nsil) ?(?:karo|kar do|kar)? (?:kuchh?|rehne|are)\b/.test(t)) return { k: 'nothing', why: 'dropped' };
  if (money && /\bmat (?:likh|chadh|jod|dal|add|ghata|kat)\w*/.test(t)) return { k: 'nothing', why: 'dropped' };
  if (money && /\b(?:don't|do not|dont) (?:write|add|put|note|charge|record)\b/.test(t)) return { k: 'nothing', why: 'dropped' };
  // ---- only a wish: "agar woh 500 de deta to achha hota", "if he pays"
  if (/\b(?:kash)\b|\b(?:agar|yadi)\b.*\b(?:hota|hoti|hote|deta|deti|dete|leta|leti|lete|jata|jati)\b|\bif (?:only|he had|she had)\b/.test(t)) return { k: 'nothing', why: 'if' };
  if (/\b(?:agar|yadi)\b/.test(t) && /\b(?:de|dega|degi|denge|diya|diye)\b/.test(t) && !/\b(?:yad|bata|remind|puch|puchh)\w*/.test(t)) return { k: 'nothing', why: 'if' };
  // ---- it did not happen: "aaj kuchh lekar nahi gaya"
  if (named && !money && /\bkuchh?\b(?: bhi)? (?:\w+ )?(?:nahi|nahin|nai)\b|\b(?:nahi|nahin) (?:liya|li|kharida) (?:kuchh?|aj)?\s*$|\b(?:nahi|nahin) (?:aya|ayi|aye) (?:kuchh?|aj)\s*$|\btuk nothing\b|\bdid not (?:take|buy) any/.test(t)) return { k: 'nothing', why: 'not' };

  if (/\b(?:lene|dene|karne|kharidne|aane|ane) wal[aei] th?[aei]\b.*\bnahi\b/.test(t) || /\b1 rup\w* (?:ki|ka) bhi\b.*\bnahi\b|\bek rup\w* (?:ki|ka) bhi\b.*\bnahi\b/.test(t)) return { k: 'nothing', why: 'not' };
  if (/\bgalti se\b.*\b(?:dab|lag|chal|khul)\w*/.test(t) && !/\b(?:hata|mita|undo|wapas|delete|cancel)\w*/.test(t)) return { k: 'nothing', why: 'dropped' };
  if (!named && !money && / (?:rah[aei]|rahi) (?:hai|hain|hun|hu)\s*$/.test(t) && !/\b(?:kal|parso|kaun|kitn\w*|kya|kis\w*|kab|yad|koi)\b/.test(t)) return { k: 'nothing', why: 'not' };

  // "de deta to…", with no "agar"; called off; goods left behind; talk that is about no entry at all
  if (/\b(?:deta|deti|dete|leta|leti|hota|hoti) to\b/.test(t)) return { k: 'nothing', why: 'if' };
  if (/\b(?:buking|booking|appointment|order|entry|entri) mat (?:kar|le|rakh|bana|lag)\w*/.test(t)) return { k: 'nothing', why: 'dropped' };
  if (!named && !money && (/^ (?:nahi |nahin |are |arre )+(?:radd|cancel|kainsal|kensal)\b/.test(t) || /\b(?:aise|ese|yun) hi\b.*\b(?:batan|button|mic|maik|dab\w*|khol\w*|bol\w*)\b/.test(t))) return { k: 'nothing', why: 'dropped' };
  if (named && /\b(?:pasand nahi|khali hath)\b/.test(t) && !/\b(?:udhar|likh\w*|khate)\b/.test(t)) return { k: 'nothing', why: 'not' };
  if (/\b(?:dosti|dost|rishta|padosi|jan pahchan)\b/.test(t) && / (?:hai|hain|tha|thi|the) $/.test(t) && !/\b(?:udhar|baki|likh\w*|diy[ae]|liy[ae]|baje|rup\w*)\b/.test(t)) return { k: 'nothing', why: 'chat' };
  if (/\blikhne wal[aei] th?[aei]\b/.test(t) && /\b(?:jarurat|zarurat|jane do|rehne do|chh?odo)\b/.test(t)) return { k: 'nothing', why: 'dropped' };
  if (/\b(?:9|nau) (?:2|do) (?:11|gyarah)\b/.test(t) || (/\bum[ra]+\b/.test(t) && !/\b(?:udhar|diy[ae]|liy[ae]|likh\w*)\b/.test(t))) return { k: 'nothing', why: 'chat' };
  if (!named && /\b(?:nind|man) (?:\w+ )?nahi\b|\bbarish\b.*\bnahi\b|\btumhar[ae] nam\b|\b(?:ap|tum) kaun (?:ho|hai|hain)\b/.test(t) && !/\b(?:udhar|likh\w*|order)\b/.test(t)) return { k: 'nothing', why: 'chat' };
  if (!named && /\b(?:100|sau) bat ki (?:ek|1) bat\b/.test(t)) return { k: 'nothing', why: 'chat' };
  if (!named && !money && (/\b(?:bad mein|phir|fir|kal) (?:bat|milte)\b.*\b(?:hain|hai|karenge|karte)\b/.test(t) || /\bsab (?:badhiya|thik|achh?a|accha|mast)\b/.test(t)
    || /\b(?:mausam|garmi|sardi|thand|barish|kriket|cricket|maich|match|film|filam|gana|chunav|traffic|traifik)\b.* (?:hai|hain|tha|thi|the|gay[aei]|rah[aei] hai) $/.test(t)) && !/\b(?:kya|kitn\w*|yad|order|udhar|stok|stock|khatm|dena|lena)\b/.test(t)) return { k: 'nothing', why: 'chat' };

  let s = t.replace(/\bsamay\b/g, 'time').replace(/\b[vw]as[ou]+l(?:i)? (?!karn)(?:ho|kar|ki|hui)\w*(?: (?:gay[aei]|liy[ae]|li))?\b/g, 'mil gaye');
  if (named) s = s.replace(/\bus[ei]y?\b/g, 'usko').replace(/\b(?:pakd\w*|pakra\w*|tham\w*|thama\w*) (diy[ae]|di|gay[aei])\b/g, '$1');
  s = s.replace(/\b(\d+(?::\d+)?)(?: baje)? (?:nahi|nahin)(?: nahi)? (\d+(?::\d+)?) baje/g, '$2 baje');
  s = s.replace(/\bek baje\b/g, '1 baje');
  // ---- said again, rightly this time: "300 diye, arre nahi, 350 diye"
  const again = new RegExp(`(\\d+)((?: ${SMALL})*) (?:nahi|nahin|galat|sorry|matlab|na na|no|i mean)(?: (?:nahi|nahin|galat|matlab|bola|${SMALL}))* (\\d+)\\b(?! ${COUNTED})`).exec(s);
  // ("@ ka 200 nahi 300 tha" puts an earlier entry right: the rules know that one)
  if (again && !/^ @ (?:ji )?(?:ka|ke|ki) \d+ (?:nahi|nahin|nai) \d+(?: (?:tha|the|thi|hai))? $/.test(s) && !new RegExp(`(?:paise|paisa|payment)(?: abhi)? nahi`).test(again[0])) s = s.slice(0, again.index) + again[3] + s.slice(again.index + again[0].length);
  // ---- goods for this much, part of it paid: the rest is owed
  const goods = /\b(?:saman|mal|kirana|ration|rashan|kapd\w*|bill|kam|order|guds|things|kharid\w*|silai|repair\w*|cake|kek|mithai)\b/.test(s);
  const part = new RegExp(`(\\d+) (?:rupa\\w* )?(?:ka|ki|ke|hua|hui|bana|worth).*? (\\d+) (?:rupa\\w* )?(?:cash |nakad |abhi |to |hath mein |hath pe )?${GAVE}`).exec(s);
  const rest = /\b(?:baki|udhar|khate|likh\w*|rest|remaining|credit)\b/.test(s);
  if (named && goods && rest && part && +part[1] > +part[2] && !/\bmein se\b/.test(s)) {
    const left = +part[1] - +part[2], all = [...s.matchAll(/\b\d+\b/g)].map((x) => +x[0]);
    if (all.length === 2 || (all.length === 3 && all[2] === left)) return { k: 'text', text: `@ ke khaate mein ${left} udhaar likho` };
  }
  const asks = /\b(?:kitn\w*|kya|kaun|kis\w*|kab|batao|bata|how|what|who)\b/.test(s), dues = /\b(?:hisab|khata|pais[ae]|baki|udhar|balance)\b/.test(s);
  const clean = withoutCounts(s), sums = [...clean.matchAll(/(?<![:\d])\b\d+\b(?!:)/g)].map((x) => +x[0]), gave = new RegExp(`\\b${GAVE}\\b`).test(s);
  const took = /\b(?:saman|mal|chij\w*|chiz\w*|rashan|ration|le gay\w*|liya|liye|kharid\w*)\b/.test(s.replace(/\bke liye\b/g, '')), daily = /\b(?:roz|har|every|daily|monthly|hafte)\b/.test(s);
  if (named && !asks) {
    const no = /\b(?:nahi|nahin|nai)\b/.test(s), back1 = /\b(?:mil[ae]|mili|mil (?:chuk\w*|gay\w*))\b/.test(s);
    // "2250 mil chuke hain @ se, udhaar mein se kaat do", "@ se 50 wapas mile udhaar ke"
    if (sums.length === 1 && !no && /@ (?:ji )?se\b/.test(s) && back1 && !/\b(?:dega|degi|denge|kal tak)\b/.test(s)) return { k: 'text', text: `@ ne ${sums[0]} diye` };
    // "@ kal raat 400 account mein daal chuka hai"
    if (sums.length === 1 && !no && !took && /\b(?:dal|bhej) (?:chuk\w*|diy\w*|gay\w*)\b/.test(s) && !/\b(?:maine|mainne|humne|khate|udhar|ko)\b/.test(s)) return { k: 'text', text: `@ ne ${sums[0]} diye` };
    // "280 ka udhaar nipta gaya", "600 udhaar wapas kar gaya", "2500 dekar hisaab saaf kiya"
    if (sums.length === 1 && !no && !/\b(?:ko|maine|mainne|humne|baki|dega|degi)\b/.test(s) && (/\budhar\w* (?:wapas|nipta|chuka|chukta|lauta|utar|saf|clear)\w*/.test(s) || /\b(?:dekar|de kar|deke) (?:hisab|khata|udhar)\b/.test(s))) return { k: 'text', text: `@ ne ${sums[0]} diye` };
    // "410 @ ki udhaari mein badha do"
    if (sums.length === 1 && !no && /\b(?:udhar\w*|khate|hisab) (?:mein|me) (?:badha|jod|chadha)\w*/.test(s)) return { k: 'text', text: `@ ke khaate mein ${sums[0]} udhaar likho` };
    // "said he would not pay, but gave 700"
    const after = new RegExp(`\\b(?:par|lekin|magar|phir bhi|fir bhi|but)\\b.*?(\\d+) (?:rup\\w* )?${GAVE}\\s*(?:hai|hain)?\\s*$`).exec(s);
    if (after && !/\bnahi\b/.test(after[0])) return { k: 'text', text: `@ ne ${after[1]} diye` };
    // "@ ka bill 1300 tha, 1000 diye, 300 maaf"
    const bill = new RegExp(`\\b(?:bill|hisab|udhar|baki) (\\d+) (?:rup\\w* )?(?:ka )?(?:tha|the|hua|bana)\\b.*?\\b(\\d+) (?:rup\\w* )?(?:\\w+ ){0,2}?${GAVE}`).exec(s);
    if (bill && !rest) return { k: 'text', text: `@ ne ${bill[2]} diye` };
    // goods taken, one sum, and it is to be written down or paid later, whatever else is counted
    if (sums.length === 1 && took && !daily && !back1 && (/\b(?:udhar|khate|chadha\w*)\b/.test(s) || /\b(?:pais[ae]|payment)\b.*\bnahi\b/.test(s) || /\b(?:bad mein|mahine mein|ikatthe)\b.*\b(?:du?ng[aei]|dug[aei]|dega|degi|denge)\b/.test(s))
      && !/\b(?:wapas|chuka\w*|lauta\w*|jama|kal|parso|\d+ (?:rup\w* )?(?:diy[ae]|de))\b/.test(s)) return { k: 'text', text: `@ ke khaate mein ${sums[0]} udhaar likho` };
    // "hazaar ka note diya, do sau wapas kiye": what he paid is the difference
    const note = /\b(\d+) (?:rup\w* )?(?:ka|ke) note?\b.*?\b(\d+) (?:rup\w* )?(?:wapas|wapis|vapas|lauta\w*|chhutt\w*)/.exec(s);
    if (note && +note[1] > +note[2]) return { k: 'text', text: `@ ne ${+note[1] - +note[2]} diye` };
    // "us par 1000 baaki the, 700 aaj de diye"
    const was = new RegExp(`\\b\\d+ (?:rup\\w* )?(?:ka |ki |ke )?(?:baki|udhar|bill|bana|hua|lena|lene) (?:the|tha|thi)\\b.*?\\b(\\d+) (?:rup\\w* )?(?:\\w+ ){0,2}?${GAVE}`).exec(s);
    if (was) return { k: 'text', text: `@ ne ${was[1]} diye` };
    if (sums.length === 1 && /\b(?:ko|maine|mainne|humne)\b.*\budhar (?:diy[ae]|de diy[ae]|di)\b/.test(s)) return { k: 'text', text: `@ ke khaate mein ${sums[0]} udhaar likho` };
    // this month's fee has been paid: a payment, not a new monthly plan
    if (sums.length === 1 && !took && !daily && /\b(?:fis|fees|kiraya|bill|mahine)\b/.test(s) && new RegExp(`\\b${GAVE}\\s*(?:hai|hain|\\d+)?\\s*$`).test(s) && !/\b(?:nahi|ko)\b/.test(s)) return { k: 'text', text: `@ ne ${sums[0]} diye` };
    // "google pay par aa chuka hai"
    if (sums.length === 1 && !took && /\b(?:a|aa|mil|pahunch|jama ho) (?:chuk\w*|gay\w*)(?: hai| hain)?\s*$/.test(s) && !/\b(?:nahi|baje)\b/.test(s)) return { k: 'text', text: `@ ne ${sums[0]} diye${/\b(?:gugal|google|gpay|ji pe|upi|phonepe|phon pe|paytm)\b/.test(s) ? ' upi se' : ''}` };
    if (sums.length === 1 && /\bbaki (?:ke liye |ka )?(?:bola |baad |bad )/.test(s) && gave && !took) return { k: 'text', text: `@ ne ${sums[0]} diye` };
  }
  if (named && !sums.length && !/\bbaje\b/.test(s) && /\bkitn\w*\b.*\b(?:den[aei]|len[aei]|baki|nikal\w*|nikl\w*|udhar)\b/.test(s) && !/\b(?:aj|kal)\b/.test(s)) return { k: 'text', text: '@ ka hisaab kitna hai' };
  // "@ ki poori udhaar bolo", "200 baaki hain ya zyaada?", "uske baad kitna rah gaya?"
  if (named && ((!sums.length && /\b(?:udhar|hisab|baki|khata|balance)\b.*\b(?:bolo|suna\w*|bata\w*|dikha\w*)\s*$/.test(s)) || /\bbaki\b.*\bya (?:zyada|jyada|kam|nahi)\s*$/.test(s) || (!sums.length && /\bkitn\w* (?:rah|reh|bach)\w*/.test(s)) || /\bkya (?:bach[aei]|baki|lena (?:nikal|nikl|hai|baki))\w*/.test(s) || (/^ kya @/.test(s) && /\b(?:reht[ei]|baki|bach[ei])\b/.test(s)) || (!sums.length && /\bbarabar\b.*\bya\b/.test(s)) || (!sums.length && /\bkitn\w* (?:vasul|wasul|[vw]asuli)\b/.test(s)))) return { k: 'text', text: '@ ka hisaab kitna hai' };
  // "@ ke liye kuchh likhna hai", "@ ka note kar lo": how much?
  if (named && !sums.length && !asks && /^ (?:are |arre |woh )?@ (?:ji )?(?:ka|ki|ke|ke liye|ke nam) (?:kuchh? |ek |1 )?(?:note?|entry|entri|likhn[aei]|likh\w*|hisab likh\w*)(?: (?:kar\w*|lo|do|hai|dena|lena|lijiye|dijiye))* $/.test(s)) return { k: 'text', text: '@ ka likho' };
  // ---- the day's work, asked in other words
  if (/^ kal (?:ka |ki )?(?:kya(?: kya)? hai|buking batao|booking batao) $/.test(s)) return { k: 'text', text: 'kal ki booking batao' };
  if (!named && !sums.length && (/\b(?:shedyul|schedule|shedule|skedyul)\b/.test(s) || /\b(?:kin|kaun\w*|kya|kis\w*)\b.*\b(?:yad dil\w*|time diya|time pe|time par|buking|booking|appointment)\b/.test(s) || /\bagl[aei] (?:customer|grahak|buking|booking|appointment)\b/.test(s)) && !/\b(?:rakh|kar) (?:do|lo)\b/.test(s)) return { k: 'text', text: /\bkal\b/.test(s) ? 'kal ki booking batao' : 'aaj kya hai' };
  if (!named && !sums.length && /\bkitn\w* (?:appointment|booking|buking|log|grahak)\b/.test(s) && /\b(?:aj|kal)\b/.test(s)) return { k: 'text', text: /\bkal\b/.test(s) ? 'kal ki booking batao' : 'aaj kya hai' };
  if (!named && !sums.length && /\budhar\w* (?:ki |walon ki |ka )?(?:\w+ )?(?:suchi|list|list)\b/.test(s)) return { k: 'text', text: 'kis kis ke paise baaki hain' };
  if (!named && /\b(?:bikri|sale|sel)\b.*\bkya\b/.test(s) && /\b(?:upar|zyada|jyada|kam)\b/.test(s)) return { k: 'text', text: 'aaj kitna kamaya' };
  if (!named && !sums.length && /\budhar\b.*\bya\b.*\b(?:wapas|aya|mila|jama)\b/.test(s)) return { k: 'text', text: `${/\bhaft[ae]\b/.test(s) ? 'is hafte' : /\bmahin[ae]\b/.test(s) ? 'is mahine' : 'aaj'} kitni kamai hui` };
  // ---- "mangalvaar 4:30 baje ka facial likh lo": an appointment, whatever the verb
  const time = /\b(\d{1,2}(?::\d\d)?) baje\b/.exec(s), day = /\b(?:kal|parso|aj|(?:som|mangal|budh|guru|shukra|shukr|shani|ravi)[vw]a+r|itvar|itwar|today|tomorrow)\b/.exec(s);
  if (named && time && day && !sums.length && !asks && !/\b(?:nahi|call|phone|fon|milna|milne|bhej\w*|yad|pahunch\w*|lene jana|jana hai|deliver\w*|delivery|order|tak|cancel|pais[ae])\b/.test(s) && /\b(?:time|appointment|booking|buk|book|slot|ay?e?g[aei]|ay?e?nge|an[ae]|karwa\w*|karva\w*|kara\w*|likh|rakh\w*|fix|pakka|laga\w*)\b/.test(s)) {
    const part = /\b(?:subah|do?pa?har|sham|rat)\b/.exec(s)?.[0] ?? '';
    const what = s.replace(time[0], ' ').replace(/\b(?:@|kal|parso|aj|\w+[vw]a+r|itvar|itwar|subah|do?pa?har|sham|rat|ko|ka|ki|ke|ne|se|liye|bol[aei]|time|appointment|booking|buking|buk|book|slot|ay?e?g[aei]|ay?e?nge|an[ae]|kar\w*|likh\w*|rakh\w*|fix|pakka|laga\w*|do|de|lo|lena|dena|hai|hain|ji|bhai|mein|arre|are|wala|wali|baje|a|aa|rah[aei]|rok|bula\w*|\d\S*)\b|@/g, ' ').replace(/\s+/g, ' ').trim();
    return { k: 'text', text: `@ ka appointment ${day[0] === 'aj' ? 'aaj' : day[0]} ${part === 'sham' ? 'shaam' : part === 'rat' ? 'raat' : part} ${time[1]} baje ${what}`.replace(/\s+/g, ' ').trim() };
  }
  // ---- finished: "kaam nipat gaya, aakar utha le", "do blouse ho gaye", "cake ready pada hai"
  if (named && !sums.length && !asks && !dues && !/\b(?:(?<!kharabi )nahi|nahin|abhi tak|kal|parso|baje|le gay\w*|de diy\w*|deliver\w*|dilivar\w*|karo|booking|buking|appointment|address|customer|grahak|flat)\b/.test(s)
    && (/\b(?:ready|redi|taiyar|tayar|tayyar)\b/.test(s) || /\b(?:ho|nipat|ban|sil|dhul|chhap|lag) (?:gay[aei]|chuk[aei]\w*)\b/.test(s) || /\b(?:khatm|pur[aei]) (?:hu[aie]|hai|ho)\b|\bthik hai le ja\w*|\b(?:thik|repair|pur[ai]) kar (?:diy[ae]|di)\b|\bchhapkar a\w*/.test(s)) && /\b(?:kam|order|ordar|kapd\w*|blouse|blauj\w*|suit|sut|kurt\w*|shirt|pant\w*|sadi|sari|cake|kek|saman|mobile|phone|fon|machine|mashin|mixer|pankha|fan|parcel|tiffin|silai|repair\w*|press|lehnga|lehenga|roti\w*|mi[kx]s[iy]|kukar|cooker|ghadi|cycle|saikil|tv|cooler|kular|kard|card|kursi|chashma|frem|frame|invartar|inverter|bunai|chadar\w*)\b/.test(s)) return { k: 'text', text: '@ ka order ready' };
  // ---- still to be done: "vasoolne hain", "maangna mat bhoolna", "silna hai"
  if ((named || WHOLESALE.test(s)) && !asks && !/\b(?:baje|appointment|booking|buking|likh\w*|not|note|rehn\w*|rahn\w*)\b/.test(s)
    && (/\b(?!len[aei]\b|an[aei]\b|jan[aei]\b|den[aei]\b)\w{2,}n[aei] (?:hai|hain|he|padeg[ai])\b/.test(s) || /\b(?:mat|na) bhul\w*|\bbhul(?: na)? ja\w*|\byad (?:rakh|dil)\w*/.test(s)
      || (WHOLESALE.test(s) && /\bden[aei] (?:hai|hain)\b/.test(s)))) return { k: 'task', text: /\byad dila\w*/.test(s) ? `${said.replace(/\byaa?d dil\w*(?: hai| dena| do)?(?: ki)?/i, '')}` : said };
  if (named && money && /\b(?:[vw]ada|promise)\b/.test(s)) return { k: 'task', text: said };
  if (named && !asks && !sums.length && /\b\w+kar den[aei] (?:hai|hain)\b/.test(s)) return { k: 'task', text: said };
  // ---- only promised: "bola 250 parso pakka doonga"
  const promised = /\b(?:dug[aei]|du?ng[aei]|dung[aei]|dega|degi|denge|deng[aei]|de dega|chuka\w* ?(?:dega|degi|denge)|de ja(?:eg|yeg|eng)\w*|lauta(?:eg|yeg|eng)\w*|bhej deg\w*|will (?:pay|give)|bhejega|bhejegi|chuka(?:eg|yeg|eng|yeng)\w*)\b/.test(s);
  if (named && money && promised && !/\b(?:liya|li|liye|le gay\w*|udhar|khat\w*|khate|likho|likh|saman|mal|tuk|bought|credit)\b/.test(s)) return { k: 'task', text: said };
  // ---- "clear or not?", "paid or not?"
  if (named && !money && /\b(?:ki|ya|or) (?:nahi|nahin|not)\s*$|\b(?:baki|chukta|clear|barabar|hisab|diye|diya|paid)\b.* (?:kya|hai kya)\s*$/.test(s) && /\b(?:chukt\w*|baki|clear\w*|barabar|hisab|udhar|paise|diye|diya|paid|owe\w*)\b/.test(s)) return { k: 'text', text: '@ ka hisaab kitna hai' };
  // ---- "is any work left today?", "abhi sila nahi hai, kal tak silna hai"
  if (!named && !money && /\b(?:kam|order|delivery|buking)\b.*\b(?:baki|reh\w*|bach\w*)\b.*\b(?:nahi|kya)\b/.test(s)) return { k: 'text', text: 'aaj kya hai' };
  if (/\b(?:nahi|nahin)\b.*\b\w{2,}(?:na|ni|ne) hai $/.test(s) && !money) return { k: 'task', text: said };
  // ---- "paanchon kurte sil chuke hain": finished, not paid
  if (named && !money && /\b(?:sil|ban|dhul|press ho|pack ho|paik ho|repair ho|thik ho|taiyar ho|tayar ho) (?:chuk[aei]\w*|gay[aei])(?: hai| hain)? $/.test(s)) return { k: 'text', text: '@ ka order ready' };
  if (named && !money && /\b(?:kal|parso|aj|subah|sham)\b.*\b(?:bhejn[aei]|dikhan[aei]|batan[aei]|puchhn[aei]|milna|pahunchan[aei]) hai $/.test(s)) return { k: 'task', text: said };
  // ---- bought for the shop
  const sold = /\b(?:bik\w*|bech\w*|sale|sel|sold|grahak\w*|customer\w*|aadmi|admi)\b/.test(s), forShop = /\b(?:dukan|shop|repair|kam|godam|bekri|bakery|salon|sailun|laundry|londri|laundri|parlou?r|parlar|kichan|kitchen|hotel|dhab[ae]|tiffin|workshop|stok|stock) ke liye\b|\bfor the shop\b/.test(s);
  const bought = /\b(?:kharid\w*|bought|mang[wv]?a?y[ae]|mang[wv]a\w*|utha\w*|lay[ae]|le ay[ae]|bhar[vw]a\w*)\b/.test(s) || ((forShop || WHOLESALE.test(s)) && /\b(?:liy[ae]|li|lag[ei]?|lag gay\w*|ay[ae]|mal|saman)\b/.test(s)) || (/\b\w+ wal[ei] ko\b.*\d.*\b(?:diy[ae]|de diy[ae])\b.*\bki \w+ ke\s*$/.test(s));
  if (!named && sums.length && bought && !sold && !asks && !/\b(?:karn[ai]|lan[ai] hai|mangan[ai]|yad|remind|kis[ie]|koi)\b/.test(s)) {
    const item = (/\d+ (?:rup\w* )?(?:ka|ki|ke) (?:nay[aei] |puran[aei] |ek |1 )?(\w+(?: aur (?!paise)\w+)?)/.exec(clean) ?? /(?:kilo|kg|litre|liter|packet|bori|peti|dozen|darjan) (\w+)/.exec(s) ?? /^ (?:aj |kal )?(\w+)/.exec(clean))?.[1] ?? '';
    return { k: 'text', text: `${/^(?:mal|saman|payment|nakad|cash|thok|mandi|supplier|\d+)?$/.test(item) || WHOLESALE.test(item) ? 'supplies' : item} ka stock ${sums[sums.length - 1]} mein kharida` };
  }
  if (!named && money && (WHOLESALE.test(s) || /\b(?!kapde|ghar)\w+ (?:wale|vale|wali) ko\b/.test(s)) && !sold && new RegExp(`\\b(?:${GAVE}|payment|de aya)\\b`).test(s) && !/\b(?:yad|remind|kitna|baje|karna|dena)\b/.test(s)) return { k: 'supplier_paid' };
  // ---- sold to nobody in particular, with more than one number in the sentence
  if (!named && sums.length && !asks && (sold || /\b(?:nakad|cash|kaish|kesh)\b/.test(s)) && !/\b(?:nahi|diy[ae] hai kya|udhar|khat\w*)\b/.test(s) && !forShop) {
    const n = (/(\d+) (?:rup\w* )?ki (?:\w+ )?(?:bikri|sel|sale)\b/.exec(clean) ?? /\b(?:kul|total|tutal) (\d+)/.exec(clean) ?? /(\d+) (?:rup\w* )?(?:mein|me) (?:bech|bik|sold)/.exec(clean) ?? /(\d+) (?:rup\w* )?(?:ka|ki|ke) (?:saman|mal) (?:tha|the|hua)/.exec(clean))?.[1] ?? (sums.length === 1 ? String(sums[0]) : undefined);
    if (n && (/\b(?:bik\w*|bech\w*|saman|mal|nikla|kharid\w*|cut|kat|cake|service|mila|aya|diya|de gay\w*|sale|sel)\b/.test(s))) return { k: 'text', text: `aaj ${n} ki bikri hui${/\b(?:upi|gpay|google|phonepe|paytm)\b/.test(s) ? ' upi se' : ''}` };
  }
  // ---- a name, an amount, and nothing more: owed or paid?
  if (named && /\d/.test(s)) {
    const bare = s.replace(/\bidhar udhar\b/g, ' ').replace(/\b(?:rupa\w*|rupis|rs|ka|ki|ke|ko|wal[aei]|aur|and|ji|bhai|mamla|matter|kar|do|dekh\w*|lena|dena|to|han|hai|\d+)\b/g, ' ').trim().split(/\s+/).filter(Boolean);
    const left = bare.filter((w) => w !== '@' && !/^(?:karo|entry|entri|dal|woh|vo|wo|sang|tha|the|laga|idhar)$/.test(w) && !(/\b(?:hisab|wal[aei])\b/.test(s) && /^(?:hisab|likh\w*|lo)$/.test(w)));
    if (!left.length) return { k: 'which_way' };
  }
  const back = new Map(written.trim().split(' ').map((w) => [plainSpelling(w), w]));
  return s === t ? { k: 'same' } : { k: 'text', text: s.trim().split(' ').map((w) => back.get(w) ?? w).join(' ') };
}
