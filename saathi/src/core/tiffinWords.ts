// The few words a tiffin owner says all day: the three meals, "every day", the weekdays. Chrome writes them in Hindi
// letters or misspells them ("ब्रेकफास्ट लंच डिनर", "hardin", "launch"), and a guess by sound then made
// "back four still much dinar" and "her done" of them. They are read here first, by a fixed list.
const L = '(?<![\\u0900-\\u097f])', R = '(?![\\u0900-\\u097f])';
const W = (list: string) => new RegExp(`${L}(?:${list})${R}`, 'g');
const HINDI: [RegExp, string][] = [
  // Hindi phrases: the sentence is Hindi, whatever it sounds like
  [W('(?:हर|हार|हरेक|हर एक|प्रत्येक) ?(?:दिन|दीन|डिन)'), 'har din'], [W('हर ?(?:रोज|रोज़)'), 'har roz'], [W('रोज|रोज़'), 'roz'], [W('रोजाना|रोज़ाना|रोजना'), 'rozana'], [W('प्रतिदिन|प्रति दिन'), 'har din'],
  [W('(?:सब|सभी|सारे) (?:दिन|दीन)'), 'sab din'], [W('(?:सातों|सातो|सात) (?:दिन|दीन)'), 'saaton din'], [W('पूर[ाेी] (?:हफ्त[ाे]|हफ़्त[ाे]|सप्ताह|वीक)'), 'poora hafta'],
  [W('छोड़ ?कर|छोड ?कर|छोड़ के|छोड के'), 'chhodkar'],
  [W('रवि ?वार|इत ?वार'), 'ravivaar'], [W('सोम ?वार'), 'somvaar'], [W('मंगल ?वार'), 'mangalvaar'], [W('बुध ?वार'), 'budhvaar'], [W('गुरु ?वार|गुरू ?वार'), 'guruvaar'], [W('शुक्र ?वार'), 'shukravaar'], [W('शनि ?वार'), 'shanivaar'],
];
const ENGLISH: [RegExp, string][] = [
  [W('(?:ब्रेक|ब्रैक|बरेक|ब्रेग) ?(?:फास्ट|फ़ास्ट|फस्ट|फर्स्ट|फ़स्ट|पास्ट)'), 'breakfast'], [W('लंच|लांच|लॉन्च|लॉंच|लन्च|लान्च|लँच|लंज'), 'lunch'], [W('डिनर|दिनर|डिन्नर|डीनर|डिनार'), 'dinner'], [W('नाश्ता|नास्ता|नाशता|नाश्ते|नास्ते'), 'nashta'],
  [W('डेली|डैली|डेलि'), 'daily'], [W('(?:एवरी|एव्री|एवेरी|ऐवरी|एवरि) ?(?:डे|दे)'), 'every day'], [W('ऑल डेज|ऑल डेज़|ऑल डे'), 'all days'],
  [W('संडे|सन्डे|सनडे'), 'sunday'], [W('मंडे|मन्डे|मनडे'), 'monday'], [W('ट्यूज़डे|ट्यूजडे|ट्यूसडे'), 'tuesday'], [W('वेडनेसडे|वेन्सडे|वेंसडे|वेडनसडे'), 'wednesday'], [W('थर्सडे|थर्स्डे'), 'thursday'], [W('फ्राइडे|फ्रायडे|फ़्राइडे'), 'friday'], [W('सैटरडे|सेटरडे|सैटर्डे|सटरडे'), 'saturday'],
];
/** Words that only join the others in an answer. */
const FILL = W('और|या|टू|से|तक|को|का|की|के|में|सिर्फ|बस|केवल|तीनों|तीनो|तीन|दोनों|दोनो|दो|टाइम|टाईम|समय|वक्त|चाहिए|चाहिये|है|हैं|हां|हाँ|जी|खाना|खान|देना|दे|दो|भेजना|भेजो|लेना|नहीं|नही|भी|ही|सब|सभी|ऑनली|एंड|एन्ड|ओनली');

/** Hindi letters with the trade's words already read, and whether what is left is safe from the guess at English. */
export function tiffinWords(text: string): { text: string; settled: boolean } {
  const before = text.normalize('NFC'); let t = before.replace(/ड़/g, 'ड़').replace(/ज़/g, 'ज़').replace(/फ़/g, 'फ़'), hindi = false;
  const start = t;
  for (const [re, to] of HINDI) { const x = t.replace(re, to); if (x !== t) { hindi = true; t = x; } }
  const english = t; for (const [re, to] of ENGLISH) t = t.replace(re, to);
  if (t === start) return { text, settled: false };
  if (english !== t) t = t.replace(new RegExp(`(?<=day )(?:टू|टु)${R}`, 'g'), 'to');
  const left = t.replace(FILL, ' ').match(/[ऀ-ॿ]+/g)?.length ?? 0, read = t.match(/\b[a-z]+\b/g)?.length ?? 0;
  const settled = hindi || !left || read > left;
  return { text: t, settled };
}

/** The same words misspelt in English letters, where nothing else can be meant. A customer's own name is left alone. */
export function tiffinSpelling(text: string, names: { name: string }[] = []): string {
  const own = (w: string) => names.some((n) => n.name.toLowerCase().split(/\s+/).includes(w.toLowerCase().trim()));
  return text
    .replace(/\b(?:hard(?:in|een|ing|ean)|(?:har|haar|hare|her|hur) ?(?:din|deen|dean|diin)|hard in)\b/gi, (w) => (own(w) ? w : 'har din'))
    .replace(/\b(?:break|brake|brek|brk)[ -]?(?:fast|first|past|fust)\b|\bbr(?:eak|ek|k)f(?:a|i|u)?r?st\b/gi, 'breakfast')
    .replace(/\b(?:launch|lunj|lanch|lonch|lunches)\b(?=,? (?:(?:and|aur|or|,) )?(?:din+er|dinar|breakfast|khana|chahiy?e|dena|bhej\w*)\b)/gi, 'lunch')
    .replace(/\b(din+er|dinar|breakfast|nashta)(,? (?:and |aur |or )?)(?:launch|lunj|lanch|lonch|branch)\b/gi, '$1$2lunch');
}

/** What the recogniser writes for a meal when a meal was asked for. Only then: elsewhere "winner" and "punch" are themselves. */
export function asMeals(t: string): string {
  return t
    .replace(/\b(?:make|bake|baki|wake|brick|black|back|big|bread) (?:fast|past|first|fas)\b/g, 'breakfast').replace(/^ (?:dena|dinlil|dinal|dinar|dinner a|din a) $/, ' dinner ').replace(/^ (?:do log|2 log|duno|do no|don no) $/, ' dono ')
    .replace(/\b(?:break|breakfasts|brekfas\w*|brunch fast|brek\w*)\b/g, 'breakfast')
    .replace(/\b(?:launch\w*|lunj|lanj|lunge|lance|branch|brunch|punch|bunch|munch|much|lynch|lench|linch)\b/g, 'lunch')
    .replace(/\b(?:thin+er|win+er|in+er|din+a|dina|diner|dinar|deen er|din er|dean er|tin+er|sin+er|dil+er|donor|diwner|dener)\b/g, 'dinner')
    .replace(/\b(?:tina|tinu|tinho|tin|teen|thin|in tino)(?= (?:time|taim|waqt|samay|meals?|khana|chahiye|hi|ka|ke)\b| $)/g, 'tino')
    .replace(/\b(?:pur[aei]|sar[aei]) din\b/g, 'tino').replace(/\b(?<!har )(?<!roz )din (?=(?:aur |and |or )?(?:rat|sham)\b)/g, 'lunch ')
    .replace(/\b(?:subah|subha|suba|morning|savere|sakal)\b(?! (?:ka |ki |ke )?(?:breakfast|nasht?a|nasta))/g, 'breakfast').replace(/\b(?:rat|rath|raat|night|sham|shyam|evening)\b/g, 'dinner').replace(/\bafternoon|noon\b/g, 'lunch');
}
/** The same for "which days?". */
export function asDays(t: string): string {
  return t
    .replace(/^ (?:(?:haan|han|ha|ji) )?(?:hard?|hare|her|hur|are|ar|hart|hat|aar) ?(?:d[aeiou]+n+|den|done|then|tin|in|ding|dene|thin|ten|3)(?= )/, ' har din')
    .replace(/\b(?:ard[ie]n|hardik|harden|hardan|hadin|hardim|garden|hardwin)\b/g, 'har din')
    .replace(/\b(?:rose|rows|ros|rosh|roj|roze|rojana|rosana|raws|road)\b/g, 'roz').replace(/\b(?:deli|delhi|dail|dally|delay|dili)\b/g, 'daily').replace(/\bevery ?(?:they|thing|one|de|the)\b/g, 'every day')
    .replace(/\b(?:no|koi|ek bhi|without|bina) (?:off|holiday|leave|chh?ut+i|gap)(?: (?:nahi|nahin|ke|days?))?\b/g, 'har din').replace(/^ chh?ut+i (?:nahi|nahin) $/, ' har din ');
}

/** First names in Hindi letters that lie close to an everyday word: "सोमा" became "समय" (time), "टीना" became "तीन". */
const NAMES = new Map(`सोमा Soma|सीमा Seema|शीमा Seema|सुमा Suma|सीमी Simi|सामी Sami|टीना Tina|तीना Tina|लता Lata|माला Mala|शीला Sheela|उषा Usha|ऊषा Usha|मदन Madan|सुमित Sumit|सुमीत Sumeet|जया Jaya|आशा Asha|निशा Nisha|दिशा Disha|मोना Mona|रीना Reena|हिना Hina|हीना Heena|गीता Geeta|रीता Rita|नीता Neeta|मीता Meeta|बीना Beena|वीना Veena|वीणा Veena|पूजा Pooja|राजू Raju|पिंकी Pinky|बंटी Bunty|सोनू Sonu|मोनू Monu|गोलू Golu|पप्पू Pappu|चिंटू Chintu|पवन Pawan|समीर Sameer|कबीर Kabir|साहिल Sahil|सोनल Sonal|शीतल Sheetal|काजल Kajal|आरती Aarti|भारती Bharti|शांति Shanti|कमला Kamla|विमला Vimla|निर्मला Nirmala|बबीता Babita|सविता Savita|कविता Kavita|सोनिया Sonia|श्वेता Shweta|रिया Riya|सिया Siya|अजय Ajay|बाला Bala|बेला Bela|दिलीप Dilip|महिमा Mahima|हेमा Hema|रमा Rama|उमा Uma|रूमा Ruma|रोमा Roma|सायमा Saima|सलमा Salma|नगमा Nagma|पायल Payal|पारुल Parul|बादल Badal|सागर Sagar|मीरा Meera|हीरा Heera|तारा Tara|सारा Sara|ज़ारा Zara|लीला Leela|नीला Neela|इला Ila|दीपा Deepa|रूपा Roopa|दिया Diya`.split('|').map((x) => x.split(' ') as [string, string]).map(([a, b]) => [a.normalize('NFC'), b]));
const AFTER_NAME = /^(?:को|का|की|के|ने|जी)$/;
// these are also everyday words: a name only before "ko", "ka", "ne"
const ALSO_WORD = /^(?:दिया|सारा|माला|आशा|दिशा|निशा|काजल|बादल|पवन|सागर|आरती|पूजा|शांति|तारा|हीरा|नीला|बाला|पायल|सीमा|रमा|भारती|कमला)$/;
export function firstNames(text: string): string {
  const w = text.split(/\s+/);
  return w.map((x, i) => { const k = x.normalize('NFC').replace(/[^\u0900-\u0963]/g, ''), n = NAMES.get(k); return n && (!ALSO_WORD.test(k) || AFTER_NAME.test(w[i + 1] ?? '')) ? x.normalize('NFC').replace(k, n) : x; }).join(' ');
}
