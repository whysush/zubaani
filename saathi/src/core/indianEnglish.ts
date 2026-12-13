// English as an Indian speaker says it, written down by a Hindi ear. The offline Hindi model hears
// "got two hundred rupees from Kamala today" very well, but writes the sounds in Hindi letters, a little
// differently each time: "गॉट टू हन्ड्रेड रुपईस फ्रॉम कमला टोडे". No list of spellings can hold them all, so the
// sentence is compared by sound: the words (and the shop's own names) that together lie closest to what
// was written are what was said. A sentence that is really Hindi is left alone.
import { COMMON_NAMES } from './commonNames';
import { ENGLISH_IN_HINDI, HINDI_NATIVE } from './nativeWords';
import { hasDevanagari, toRoman } from './text';

type Named = { name: string; aliases?: string[] };

const MORE = `
add ऐड | to टू | owes ओज़ | paid पेड | gave गेव | received रिसीव्ड | from फ्रॉम | got गॉट | didn't डिडंट | pay पे | what's व्हाट्स | today's टुडेज़ | who हू | me मी | money मनी | how हाउ | much मच | does डज़ | owe ओ
at ऐट | what व्हाट | you यू | do डू | is इज़ | owed ओड | in इन | did डिड | i आई | sell सेल | sold सोल्ड | for फॉर | made मेड | earned अर्न्ड | number नंबर | transport ट्रांसपोर्ट | many मेनी | customers कस्टमर्स | have हैव | a अ
plumber प्लंबर | create क्रिएट | the द | rice राइस | shopping शॉपिंग | start स्टार्ट | daily डेली | plan प्लान | picked पिक्ड | up अप | came केम | come कम | which व्हिच | orders ऑर्डर्स | are आर | tomorrow टुमॉरो | move मूव | pm पीएम | am एएम
put पुट | took टुक | goods गुड्स | on ऑन | will विल | later लेटर | write राइट | bought बॉट | give गिव | of ऑफ | charge चार्ज | has हैज़ | more मोर | cleared क्लियर्ड | returned रिटर्न्ड | sent सेंट | collected कलेक्टेड | just जस्ट | should शुड | collect कलेक्ट
tell टेल | meet मीट | morning मॉर्निंग | evening ईवनिंग | afternoon आफ्टरनून | night नाइट | coming कमिंग | schedule शेड्यूल | an ऐन | mark मार्क | as ऐज़ | sale सेल | not नॉट | yet येट | most मोस्ट | amount अमाउंट | my माय | earn अर्न | this दिस | week वीक | month मंथ | payments पेमेंट्स
left लेफ्ट | next नेक्स्ट | tab टैब | back बैक | given गिवन | check चेक | anything एनीथिंग | need नीड | about अबाउट | wants वॉन्ट्स | want वॉन्ट | fix फिक्स | with विद | we वी | tasks टास्क्स | task टास्क | sales सेल्स | worth वर्थ | and एंड | debt डेट | still स्टिल
settled सेटल्ड | transferred ट्रांसफर्ड | there देयर | don't डोंट | let लेट | forget फॉरगेट | down डाउन | work वर्क | finished फिनिश्ड | called कॉल्ड | client क्लाइंट | was वॉज़ | business बिज़नेस | appointments अपॉइंटमेंट्स | his हिज़ | her हर | him हिम | by बाय | hour आवर | after आफ्टर
bring ब्रिंग | buy बाय | change चेंज | address ऐड्रेस | house हाउस | floor फ्लोर | shop शॉप | kilo किलो | box बॉक्स | bottle बॉटल | milk मिल्क | water वॉटर | sugar शुगर | oil ऑयल | yesterday येस्टरडे | tonight टुनाइट | last लास्ट | all ऑल | cancel कैंसल | lakh लाख
delivery डिलीवरी | people पीपल | any ऐनी | it इट | that दैट | clock क्लॉक | outstanding आउटस्टैंडिंग | borrowed बॉरोड | spent स्पेंट | expense एक्सपेंस | name नेम | our आवर | he ही | she शी | they दे | rupee रुपी | zero ज़ीरो | things थिंग्स | handed हैंडेड | pending पेंडिंग | any ऐनी | twenty तेंटी टेंटी ट्वंटी त्वेंटी | twelve ट्वेल वेल्व ट्वेव | hundred हंडरेड हन्ड्रेड हड्रेड हंड्रे हंडे | thousand थाउजन्ड थौसन्द थाउजड हाउजड | eighty एटी आइटी | forty फोटी | thirty थटी थरटी | three थ्री थरी | credit क्रेडिट करेडिट | and एंड | settings सेटिंग्स | task टास्क | nickname निकनेम | class क्लास | bank बैंक | settle सेटल | save सेव | chocolate चॉकलेट | alteration ऑल्टरेशन | waxing वैक्सिंग | demo डेमो | parcel पार्सल | urgent अर्जेंट | free फ्री | price प्राइस | items आइटम्स | item आइटम | change चेंज | morning मॉर्निंग | sister सिस्टर | brother ब्रदर | sir सर | madam मैडम`;

// Pairs that often stand together. They only tip the scale between words that sound alike
// ("for" / "four", "to" / "two", "at" / "eight" / "add").
const PAIRS = `to the|the account|account of|to account|add to|on credit|on the|the tab|tab for|of goods|goods on|took goods|bought goods|for tomorrow|rupees to|rupees from|rupees on|rupees for|got paid|paid back|paid me|paid online|paid in|in cash|by upi|by cash|has paid|has given|has sent|has cleared|has to|have to|to give|to pay|to collect|to call|to meet|to send|to remind|to come
owe me|owes me|does not|how much|much does|much do|much money|money does|much did|did we|did i|we sell|i sell|we sold|i sold|sold for|sold goods|goods for|goods worth|total sale|sale today|sale is|today is|is the|the balance|balance of|of my|balance for|what is|what does|the pending|pending amount|amount for|me the|tell me|show me|show the|remind me|me to|call me
fix an|an appointment|appointment with|appointment for|appointment tomorrow|appointment on|appointment at|wants an|book an|book a|is coming|coming tomorrow|coming at|tomorrow at|today at|friday at|saturday at|sunday at|monday at|tomorrow morning|tomorrow evening|order is|is ready|is done|is complete|mark the|order as|as done|as ready|as a|a new|new customer|new account|add a|add customer|add new|please add|please book|please remind|please put|please send|create a|customer flat|flat number
the order|order for|order of|send a|send the|a reminder|reminder to|payment reminder|collect from|money from|payment from|received from|from the|anything to|me anything|i need|need to|still owe|what are|are the|the sales|the orders|orders are|who owes|who has|not paid|has not|will pay|pay later|will give|give later|picked up|came to|came for|put it|for the|today's sale|today's sales|my sales|sales today|this week|next week|the plan|daily plan|the bill|write down|note down|don't let|let me|me forget|forget to|yet to|in the|the morning|the evening|worth of|out of|just paid|just sent|just gave|sent by|given back|paid the|cash sale|sale of|credit of|a credit|credit for|gave me|made today|today i|i made|earned today|rupees today|and has|handed me|settled for|will come|come tomorrow|come today|please note|down for|put it|in flat|new client|customer called|have a|i have|i gave|not paid|has not|still has|things worth|debt of|a debt|came and|and paid|to me|is there|there anything|anything pending|pending from|due from|what is|is due|who owes|owes money|will pay|more to|appointment to|move the|send reminder|reminder to|order is`;

/** What is compared: consonants that a listener mixes up share a letter or lie close, and vowels are cheap. */
export function sounds(roman: string): string {
  return roman.toLowerCase().replace(/[^a-z]/g, '')
    .replace(/chh?/g, 'c').replace(/sh/g, 's').replace(/ph/g, 'f').replace(/([kgtdbj])h/g, '$1').replace(/w/g, 'v').replace(/q/g, 'k').replace(/x/g, 'ks')
    .replace(/aa+/g, 'A').replace(/ai|ay(?![aeiou])|ei/g, 'e').replace(/au|ou/g, 'o').replace(/ee+|ii+/g, 'i').replace(/oo+|uu+/g, 'u')
    .replace(/([bcdfgjklmnprstvyz])\1+/g, '$1');
}
const VOWEL = new Set([...'aAeiou']);
const NEAR = new Map<string, number>();
for (const [pairs, n] of [['aA ae Ae ei ou Ao ao', 0.15], ['ai Ai Au au eo iu eu io', 0.3], ['td kg pb cj sz jz fv vb fp', 0.35], ['cs js cz nm tc dj', 0.45], ['dr rl ln dn yi yj vu vo tp kt pk bg dg', 0.65]] as [string, number][]) {
  for (const p of pairs.split(' ')) { NEAR.set(p, n); NEAR.set(p[1] + p[0], n); }
}
const swap = (a: string, b: string) => (a === b ? 0 : NEAR.get(a + b) ?? (VOWEL.has(a) && VOWEL.has(b) ? 0.35 : VOWEL.has(a) || VOWEL.has(b) ? 1.2 : 1));
const drop = (c: string) => (c === 'a' ? 0.1 : VOWEL.has(c) ? 0.3 : 'hnry'.includes(c) ? 0.45 : 0.75);

interface Word { out: string; s: string; cls: string; name?: boolean; extra?: number }
const UNIT = 'one two three four five six seven eight nine', TEEN = 'ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen', TENS = 'twenty thirty forty fifty sixty seventy eighty ninety';
const CLASS = new Map<string, string>([...UNIT.split(' ').map((w) => [w, 'U'] as [string, string]), ...TEEN.split(' ').map((w) => [w, 'E'] as [string, string]), ...TENS.split(' ').map((w) => [w, 'T'] as [string, string]), ['hundred', 'H'], ['thousand', 'K'], ['lakh', 'K']]);
const VOCAB: Word[] = [];
const SAID = new Map<string, string>(); // how each listed English word sounds
const HEARD = new Map<string, string>(); // the exact sound of each listed word, for a quick first look
for (const row of `${MORE}\n${ENGLISH_IN_HINDI}`.split(/[|\n]/)) {
  const [en, ...spelt] = row.trim().split(' ');
  if (!spelt.length || en === 'khata') continue;
  for (const s of new Set(spelt.map((x) => sounds(toRoman(x))))) {
    VOCAB.push({ out: en, s, cls: CLASS.get(en) ?? en, extra: en === 'handed' ? 0.5 : undefined }); // only "handed me": it is too close to "hundred"
    HEARD.set(s, en); if (!SAID.has(en)) SAID.set(en, s);
  }
}
const CALC = new Set(['U>H', 'U>K', 'E>K', 'T>K', 'T>U', 'H>T', 'H>E', 'H>U', 'K>U', 'K>T', 'K>E', 'H>rupees', 'K>rupees', 'T>rupees', 'E>rupees', 'U>rupees', 'U>pm', 'E>pm', 'U>am', 'E>am', 'at>U', 'at>E', 'add>U', 'add>T', 'add>E', 'got>U', 'got>T', 'got>E', 'paid>U', 'paid>T', 'paid>E', 'flat>U', 'flat>E', 'flat>T', 'number>U', 'number>E', 'number>T', 'given>U', 'given>T', 'given>E', 'owes>U', 'owes>T', 'owes>E', 'for>U', 'for>T', 'for>E', 'is>U', 'is>T', 'is>E', 'put>U', 'put>T', 'put>E', 'took>U', 'took>T', 'took>E', 'back>U', 'back>T', 'back>E', 'gave>U', 'gave>T', 'gave>E', 'sent>U', 'sent>T', 'sent>E', 'of>U', 'of>T', 'of>E', 'received>U', 'received>T', 'received>E', 'charge>U', 'charge>T', 'charge>E', 'H>to', 'T>to', 'U>to', 'E>to', 'K>to', 'H>on', 'T>on', 'U>on', 'E>on', 'K>on', 'H>from', 'T>from', 'K>from', 'E>from', 'U>from', 'H>online', 'T>online', 'U>online', 'E>online', 'K>online', 'H>today', 'T>today', 'K>today', 'E>today', 'U>today', 'H>for', 'T>for', 'K>for', 'E>for', 'U>for']);
const NAME_PAIRS = new Set(['gave', 'note', 'put', 'called', 'client', 'open', 'to', 'of', 'from', 'for', 'with', 'does', 'did', 'book', 'call', 'meet', 'add', 'customer', 'tell', 'schedule', 'is', 'has', 'remind', 'collect', 'charge', 'and', 'that'].map((w) => `${w}>N`)
  .concat(['settled', 'handed', 'still', 'down', 'account', 'in', 'has', 'paid', 'owes', 'owe', 'took', 'bought', 'gave', 'sent', 'have', 'wants', 'is', 'today', 'tomorrow', 'returned', 'cleared', 'as', 'will', 'flat', 'came', 'on', 'order', 'bill', 'picked', 'N', 'at'].map((w) => `N>${w}`)));
const LIKELY = new Set([...PAIRS.split(/[|\n]/).map((p) => p.trim().replace(' ', '>')), ...CALC, ...NAME_PAIRS]);
const BEFORE = new Map<string, string[]>();
for (const p of LIKELY) { const [a, b] = p.split('>'); BEFORE.set(b, [...(BEFORE.get(b) ?? []), a]); }
const WORD = 0.4, CLOSE = 0.2;
const OTHER = 0.6; // a common name the shop does not have: its own people come first
const FRIENDS = 0.6;   // what a likely pair is worth, in sounds
const STRANGER = 0.45; // what a word outside the list costs, per sound
const JOIN = 0.25;     // a word that starts or ends inside a written word

// Words that only a Hindi sentence has. "इस", "दस", "तो" and "हर" are not here: the ear writes is, does, to and her that way.
const HINDI = new Set('ने को का के की है हैं था थी हो में से पर और या भी नहीं नही कर करो करना करनी दिया दिए दिये दी लिया लिए लिये ले लो गया गई गए गये आया आई आए आये उधार बाकी बाक़ी हिसाब खाते खाता लिख लिखो लिखना जमा रुपये रुपए रूपये रूपए पैसे सौ हजार हज़ार कितना कितने कितनी किसने किसको क्या कब कौन आज कल परसों शाम सुबह बजे वाला वाली वाले याद दिलाना दिलाओ दिला बताओ बता दो देना देने लेना लेने भेजो भेज मेरे मेरा मेरी मुझे हुआ हुई सामान रखो रख जोड़ जोड़ो दे तक साथ नाम नया नई नये तैयार चुका चुकाये चुकाए रहा रही रहे किस किसका किसके किसकी जिस दिखाओ दिखा खोलो खोल बंद डालो डाल जाना ठीक अच्छा हाँ हां जी भाई दीदी महीने खरीदी मंगाया मिल मिले मिला घर'.split(' ').concat(HINDI_NATIVE.flatMap((x, i) => (i === 10 ? [] : x.split('|')))).map((w) => w.normalize('NFC')));

// Everyday words that are right as they stand: they are never taken for a badly heard one, and a sentence full of
// them is Hindi, however much it may sound like English ("कैंची धार लगवाकर" is not "23 lakh water").
const EVERYDAY = new Set(`अगला अगली पिछला पिछली आखिर आखिरी पहली पहला दूसरा दूसरी तीसरा अभी कभी जल्दी देर रोज़ रोज हमेशा फिर शायद ज़रूर जरूर बिल्कुल सिर्फ केवल थोड़ा थोड़ी थोड़े ज़्यादा ज्यादा बहुत कुछ पूरा पूरी पूरे आधा आधी सारा सारे सारी इकट्ठा इकट्ठे
काट काटो काटा काटी काटे कटे कटी कटवाने कटवाना बिका बिके बिकी बेचे बेची बेचना रुको रुका रुके रुकना रुक छोड़ छोड़ा छोड़ी भूल भूलना भूला भूले सोच सोचा सोचना मान माना मानो मत माफ माफ़ रद्द गिन गिना गिने गिनकर बोल बोला बोली बोले बोलना कह कहा कही कहना सुन सुना सुनो सुनना देखा देखी देखना देखकर मिला मिली मिलना मिलेगा मिलेगी चला चली चले चलो चलना चाहिए चाहता चाहती सकता सकती सकते लगा लगी लगे लगता लगाना लगवाना लगवाकर भरवाया भरवाना भरा भरी उठा उठाया उठाई उठाए उठाना पकड़ाए थमाए पहुंचा पहुँचा पहुंचाना पहुँचाना लौटा लौटानी लौटाया लौटाकर बदल बदलना बदला बदली खराब खराबी ठीक खत्म ख़त्म शुरू बंद पसंद नापसंद
धार कैंची चाकू सुई धागा कपड़ा कपड़े साड़ी कुर्ता कुर्ते सलवार चुन्नी दुपट्टा लहंगा पर्दे परदे चादर बटन सिलाई धुलाई इस्तरी दाल चावल आटा चीनी नमक तेल मसाला मसाले दूध दही मक्खन घी अंडे अंडा रोटी रोटियां रोटियाँ सब्ज़ी सब्जी सब्ज़ियां फल आलू प्याज टमाटर मिठाई मिठाइयां समोसा समोसे नमकीन साबुन किताब किताबें कॉपी कॉपियां कॉपियाँ पिज़्ज़ा पिज्जा बेस ब्रेड केक क्रीम ओवन
मशीन मिक्सी कुकर प्रेशर पंखा चाबी ताला गोदाम कंपनी बेकरी वैक्सिंग फेशियल मेहंदी ट्रिमिंग स्टॉक शेड्यूल क्रिकेट मैच मौसम बारिश गर्मी सर्दी त्योहार शादी पूजा छुट्टी बच्चा बच्चे बच्चों घर परिवार दोस्त दोस्ती पड़ोसी रिश्ता बात बातें काम कामों मेहनत ईमानदारी धंधा धंधे दुकान बाज़ार बाजार सड़क गाड़ी रास्ता पुराना पुरानी पुराने अच्छी अच्छे बढ़िया बुरा सस्ता महंगा खाली हाथ खबर ख़बर वादा भरोसा बचा बची बचे बचना निपटा निपटाया चुकता चश्मा कार्ड कुर्सी चादरें इन्वर्टर फ्रेम छप छपे छपा छपकर छापने छापना बुनाई नींद उम्र ज़रूरत जरूरत सूची साल डीलर विक्रेता एजेंसी लॉन्ड्री पेंट सीमेंट कागज़ कागज स्याही`.split(/\s+/).map((w) => w.normalize('NFC').replace(/[^ऀ-ॣ]/g, '')));
const COMMON_SOUNDS: Word[] = COMMON_NAMES.map((n) => ({ out: n, s: sounds(n), cls: 'N', name: true, extra: OTHER })).filter((x) => x.s.length > 3);
const HINDI_SOUNDS = [...new Set([...HINDI].map((w) => sounds(toRoman(w))))].filter((s) => s.length > 1);
/** How far one written word lies from another, by sound. */
export function apart(a: string, b: string): number {
  let prev = [0];
  for (let k = 0; k < b.length; k++) prev[k + 1] = prev[k] + drop(b[k]);
  for (const ch of a) {
    const cur = [prev[0] + drop(ch)];
    for (let k = 1; k <= b.length; k++) cur[k] = Math.min(prev[k - 1] + swap(ch, b[k - 1]), prev[k] + drop(ch), cur[k - 1] + drop(b[k - 1]));
    prev = cur;
  }
  return prev[b.length];
}

// borrowed from English: no sign that the sentence is Hindi
const BORROWED = new Set('कार्ड इन्वर्टर फ्रेम डीलर एजेंसी लॉन्ड्री पेंट सीमेंट बेस ब्रेड केक क्रीम ओवन मशीन मिक्सी कुकर प्रेशर कंपनी बेकरी वैक्सिंग फेशियल ट्रिमिंग स्टॉक शेड्यूल क्रिकेट मैच बटन पिज़्ज़ा पिज्जा कॉपी'.normalize('NFC').split(' '));
const bare = (w: string) => w.normalize('NFC').replace(/[^ऀ-ॣ]/g, '');

/** A new customer is said in a few set ways, and the words around the name matter less than the name. */
function newCustomer(t: string): string {
  return t
    .replace(/^(?:\S+ ){0,4}?(?:new )?customer (?=[A-Z]\S+ )(?!.*\b(?:paid|owes|gave|has)\b)/, 'add new customer ')
    .replace(/^(add new customer [A-Z]\S+(?: [A-Z]\S+)?) (?!flat|number|\d)\S+ (?=\d{3,4}$)/, '$1 flat ')
    .replace(/^.*?([A-Z]\S+(?: [A-Z]\S+)?) (?:(?!paid|owes|gave)\S+ ){0,2}new customer$/, 'add new customer $1')
    .replace(/^.*\bnew account (?:for|her|of|who|a|from) ([A-Z]\S+(?: [A-Z]\S+)?)$/, 'add new customer $1');
}

/** The sentence in English, or undefined when it is not an English sentence. */
export const englishOf = (text: string, names: Named[] = [], latin = false): string | undefined => heardEnglish(text, names, latin)?.text;

/** The same, with how far the number words were from what was written: the lower, the surer the amount. */
export function heardEnglish(text: string, names: Named[] = [], latin = false): { text: string; doubt: number } | undefined {
  if (/\d/.test(text) || (!latin && !hasDevanagari(text))) return undefined; // the models write numbers in words; digits have no sound here
  const tokens = (hasDevanagari(text) ? text : amountsHeard(text)).split(/\s+/).filter(Boolean);
  const hindi = tokens.filter((t) => HINDI.has(bare(t)) || (EVERYDAY.has(bare(t)) && !BORROWED.has(bare(t)))).length;
  if (tokens.length < 2 || hindi * 3 > tokens.length) return undefined;

  // the sentence as one row of sounds, and where each written word begins
  let row = ''; const starts = new Map<number, number>();
  tokens.forEach((t, i) => { starts.set(row.length, i); row += hasDevanagari(t) ? sounds(toRoman(t)) : SAID.get(t.toLowerCase()) ?? sounds(t); });
  const n = row.length;
  if (n < 5 || n > 160) return undefined;

  const words: Word[] = [...VOCAB];
  for (const x of names) for (const full of [x.name, ...(x.aliases ?? [])]) for (const part of full.split(/\s+/)) {
    const s = sounds(part);
    if (s.length > 1 && /^[a-z]+$/i.test(part)) { words.push({ out: part, s, cls: 'N', name: true }, { out: `${part}'s`, s: `${s}z`, cls: 'N', name: true }); }
  }
  const have = new Set(words.filter((w) => w.name).map((w) => w.s));
  for (const x of COMMON_SOUNDS) if (!have.has(x.s)) words.push(x);

  interface State { cost: number; from: number; prev: string; word?: Word; token?: number; off: number }
  const best: Map<string, State>[] = Array.from({ length: n + 1 }, () => new Map());
  best[0].set('^', { cost: 0, from: -1, prev: '', off: 0 });
  const put = (at: number, cls: string, st: State) => { const old = best[at].get(cls); if (!old || st.cost < old.cost) best[at].set(cls, st); };
  for (let i = 0; i < n; i++) {
    if (!best[i].size) continue;
    let [anyCls, any] = [...best[i]].reduce((a, b) => (b[1].cost < a[1].cost ? b : a));
    const open = starts.has(i) ? 0 : JOIN;
    for (const w of words) {
      let cls = anyCls, c0 = any.cost; const extra = w.extra ?? 0;
      for (const b of BEFORE.get(w.cls) ?? []) { const s = best[i].get(b); if (s && s.cost - FRIENDS < c0) { c0 = s.cost - FRIENDS; cls = b; } }
      // "hundred" needs a number in front of it, or it is something else
      if ((w.cls === 'H' || w.cls === 'K') && !'UETH'.includes(cls)) c0 += 0.5;
      const last = w.out === 'to' || w.out === 'for' || w.out === 'at' || w.out === 'a' || w.out === 'the';
      const L = w.s.length, most = Math.min(n - i, L + 3);
      let prev = new Float32Array(L + 1);
      for (let k = 0; k < L; k++) prev[k + 1] = prev[k] + drop(w.s[k]);
      for (let j = 1; j <= most; j++) {
        const ch = row[i + j - 1], cur = new Float32Array(L + 1);
        cur[0] = prev[0] + drop(ch);
        let low = cur[0];
        for (let k = 1; k <= L; k++) {
          cur[k] = Math.min(prev[k - 1] + swap(ch, w.s[k - 1]), prev[k] + drop(ch), cur[k - 1] + drop(w.s[k - 1]));
          if (cur[k] < low) low = cur[k];
        }
        prev = cur;
        const off = cur[L];
        if (off <= 0.16 + 0.22 * L) put(i + j, w.cls, { cost: c0 + off + open + (last && i + j === n ? 1 : 0) + (i + j === n || starts.has(i + j) ? 0 : JOIN) + WORD + extra, from: i, prev: cls, word: w, off });
        if (low > 0.16 + 0.22 * L) break;
      }
    }
    // a word it does not know stays as it was written
    const t = starts.get(i);
    if (t !== undefined) {
      const end = [...starts.keys()].find((x) => x > i) ?? n;
      // a Hindi word, or something close to one
      const own = row.slice(i, end);
      let near = HINDI.has(bare(tokens[t])) ? 0 : 9;
      if (near && own.length > 2) for (const h of HINDI_SOUNDS) if (Math.abs(h.length - own.length) < 3) near = Math.min(near, apart(own, h));
      if (near <= 0.2 * own.length) {
        const before = best[i].get('hindi'), friends = before && before.cost - FRIENDS < any.cost;
        put(end, 'hindi', { cost: (friends ? before.cost - FRIENDS : any.cost) + near + WORD, from: i, prev: friends ? 'hindi' : anyCls, token: t, off: 0 });
      }
      put(end, '?', { cost: any.cost + 0.4 + STRANGER * (end - i), from: i, prev: anyCls, token: t, off: 0 });
    }
  }
  if (!best[n].size) return undefined;
  let [cls, st] = [...best[n]].reduce((a, b) => (b[1].cost < a[1].cost ? b : a));
  const out: string[] = []; let doubt = 0, english = 0, strange = 0, own = 0, named = 0, off = 0, count = 0;
  for (let at = n; at > 0;) {
    const size = at - st.from;
    if (st.word) { out.unshift(st.word.out); off += st.off; if (/^[UETHK]$/.test(st.word.cls)) doubt += st.off; if (st.word.name) named += size; else { english += size; count++; } }
    else { out.unshift(tokens[st.token!]); strange += size; if (cls === 'hindi') own++; }
    at = st.from; cls = st.prev; st = best[at].get(cls)!;
  }
  // English has to explain most of it, and closely
  if (count < 2 || english < (english + strange) * 0.6 || off > (latin ? 0.12 : CLOSE) * (english + named) || count < own * 3) return undefined;
  return { text: newCustomer(englishDigits(out.join(' '))), doubt };
}

// ---- amounts said in English ------------------------------------------------------------------------

const VALUE = new Map<string, number>([...UNIT.split(' ').map((w, i) => [w, i + 1] as [string, number]), ...TEEN.split(' ').map((w, i) => [w, i + 10] as [string, number]), ...TENS.split(' ').map((w, i) => [w, (i + 2) * 10] as [string, number])]);
/** What the English model writes for an amount said with an Indian accent: "say twenty five" is 75, "one hundred thing" is 110. */
const amountsHeard = (t: string) => t.replace(/\bsay twenty\b/gi, 'seventy').replace(/\b(hundred|thousand) and (?=(?:\w+teen|\w+ty|ten|eleven|twelve|one|two|three|four|five|six|seven|eight|nine)\b)/gi, '$1 ').replace(/\bhundred thing(?=$| (?:on|to|from|rupees|today|for|cash)\b)/gi, 'hundred ten');
/** "one thousand two hundred and fifty" → "1250", "at five pm" → "at 5 pm". Digits read out one by one are left alone. */
export function englishDigits(text: string): string {
  const words = amountsHeard(text).replace(/\ba (hundred|thousand|lakh)\b/gi, 'one $1').replace(/\b(?:to|too) (hundred|thousand|lakh)\b/gi, 'two $1').replace(/\b(?:to|two|too) day\b/gi, 'today').split(/\s+/), out: string[] = [];
  const low = (i: number) => (words[i] ?? '').toLowerCase().replace(/[.,?!]+$/, '');
  for (let i = 0; i < words.length;) {
    let total = 0, part = 0, last = '', j = i, big = false;
    for (; j < words.length; j++) {
      const w = low(j), v = VALUE.get(w);
      if (v !== undefined) {
        const kind = v < 10 ? 'U' : v < 20 ? 'E' : 'T';
        // what may follow what: "twenty five", "hundred five", but not "five six"
        if (last === 'U' || last === 'E' || (last === 'T' && kind !== 'U')) break;
        part += v; last = kind;
      } else if (w === 'hundred' && part < 100 && last !== 'H' && part) { part *= 100; last = 'H'; big = true; }
      else if ((w === 'thousand' || w === 'lakh') && part) { total += part * (w === 'lakh' ? 100000 : 1000); part = 0; last = 'H'; big = true; }
      else if (w === 'and' && last === 'H' && VALUE.has(low(j + 1))) continue;
      else break;
    }
    if (j === i) { out.push(words[i++]); continue; }
    const n = total + part, alone = j === i + 1 && n < 10;
    const clock = /^(?:am|pm|o'clock)$/.test(low(j)) || /^(?:at|flat|rupees|rs)$/.test(low(i - 1)) || /^(?:rupees?|rs)$/.test(low(j));
    // "one two three": a number read digit by digit
    const spelt = alone && (VALUE.has(low(j)) || VALUE.has(low(i - 1)));
    if (spelt || (alone && !clock && !big)) out.push(...words.slice(i, j));
    else out.push(String(n) + (/[.,?!]+$/.exec(words[j - 1])?.[0] ?? ''));
    i = j;
  }
  return out.join(' ');
}

// ---- Hindi heard a little wrong -----------------------------------------------------------------------

// Words the app acts on. A word that is none of these and sounds almost like one is that one: "पाच" = "पांच".
const ACTS_ON = ('समय चुके चुकी बटन सिला सिल सिले सिलना बना बन बने काटने काटना कटिंग धोना धुल दिल लौटाना लौटाए वसूलने वसूलना मांगना मांगने पूछ पूछना उसे उसको उनका उनको इसका सबसे किसका किसने माल बेटा बेटी बीवी भाई महीने हफ्ते पिछले अगले बाद पहले वापस नोट छोड़ो रहने गलती उधार हिसाब खाते खाता रुपये लिखो लिख दिए दिया दीजिए बाकी नंबर फ्लैट ऑर्डर रेडी पेमेंट अपॉइंटमेंट बुकिंग ग्राहक कस्टमर दिखाओ भेजो भेजे बताओ याद दिलाना दिलाओ जोड़ो कितना नया सुबह शाम बजे खोलो सेटिंग्स अकाउंट वसूल जमा चुकाए लौटाए बेचा कमाया तैयार सामान बैलेंस क्रेडिट डिलीवरी रिमाइंडर मिले पैसे पैसा लिए लिया आया आए रखो करो डालो फिक्स टाइम मंगाया खरीदा पार्सल परसों यूपीआई फोनपे व्हाट्सएप ' + HINDI_NATIVE.map((x, i) => (i > 99 ? '' : x.split('|')[0])).join(' ')).split(' ').filter(Boolean);
/** The consonants alone: two words that differ in one are usually two words. */
export const bones = (s: string) => s.replace(/[aAeiou]/g, '');
const FIXES = ACTS_ON.map((w) => { const s = sounds(toRoman(w)); return { w, s, b: bones(s) }; });
// as short words are too easily confused, these are listed
const SLIPS = new Map(Object.entries({ 'पाच': 'पांच', 'पाँ': 'पांच', 'पाछ': 'पांच', 'सो': 'सौ', 'सॉ': 'सौ', 'छ': 'छह', 'छै': 'छह', 'छे': 'छह', 'चर': 'चार', 'हजर': 'हजार', 'हज़र': 'हजार', 'पांस': 'पांच', 'पाचं': 'पांच', 'चह': 'छह', 'हा': 'हाँ', 'हांँ': 'हाँ', 'असी': 'अस्सी', 'नबे': 'नब्बे', 'पंचवे': 'पचानवे', 'पंचनवे': 'पचानवे', 'पंचानवे': 'पचानवे', 'पचतर': 'पचहत्तर', 'पचहतर': 'पचहत्तर', 'उधा': 'उधार', 'उध': 'उधार', 'उद्धार': 'उधार', 'उद्धर': 'उधार', 'उ्धार': 'उधार', 'उदार': 'उधार', 'उभार': 'उधार', 'उठार': 'उधार', 'एक्सौ': 'एक सौ', 'एकसौ': 'एक सौ', 'एक्सो': 'एक सौ', 'सौलिखो': 'सौ लिखो', 'लेखो': 'लिखो', 'लेख': 'लिख', 'दिख': 'दिख', 'हिस्सा': 'हिसाब', 'हिसा': 'हिसाब', 'पेद': 'पेड', 'पेट': 'पेड', 'रेड्डी': 'रेडी', 'वेडी': 'रेडी', 'रेदी': 'रेडी', 'फ्लैक': 'फ्लैट', 'फ्लैग': 'फ्लैट', 'प्लैट': 'फ्लैट', 'फ्लट': 'फ्लैट', 'फ्लैथ': 'फ्लैट', 'अड': 'ऐड', 'एएड': 'ऐड', 'काए': 'कराए', 'दगे': 'दिए', 'दिगे': 'दिए', 'दिएे': 'दिए', 'लेे': 'ले', 'सेटेंस': 'सेटिंग्स', 'मेसान': 'मैसेज', 'शुन्य': 'शून्य', 'यूपई': 'यूपीआई', 'ग्राक': 'ग्राहक', 'स्टेटेस': 'स्टेटस', 'पेडिक्योर': 'पेडीक्योर', 'सॉलिखो': 'सौ लिखो', 'चालस': 'चालीस', 'तगादा': 'तगादा' }));
// whole turns of phrase, where only the neighbours show what was meant
const END = '(?=\\s|$)', NUM = `(सौ|हजार|हज़ार|${HINDI_NATIVE.slice(10).filter(Boolean).join('|')})`;
const SLIPPED: [RegExp, string][] = [
  [/^(?:पाच|पाँच|पांच|टच|आच) की (?=(?:कैश|नकद|बिक्री|सेल|कमाई|कुल|टोटल))/, 'आज की '],
  [new RegExp(`${NUM} (?:(?:देखे|देके|दे कर|देकर|देखकर) (?:गए|गये|गई|गय|गया)|देख (?:गए|गये|गई|गय|गया))${END}`, 'g'), '$1 दे के गए'],
  [new RegExp(`${NUM} (रुपये |रुपए |रूपये |रुपय |रूपए )?(?:चुके|चूके|शुके|शूके|छुके|छूके|क्षुके|झुके|झुकेे|चुकए|चूकाए|चूक|शूक|छूक|शोक)$`, 'g'), '$1 $2चुकाए'],
  [/(^|\s)(?:ले|लेक|लेख)\s*(?:चूक|शूक|छूक|शोक|छुक|क्षुक|शुक|झुक|चुक)(?=\s)/g, '$1ले चुके'],
  [/(^|\s)(?:लेक्षुक|लेछुक|लेशुक|लेचुक)(?=\s|$)/g, '$1ले चुके'],
  [/(^|\s)(?:यू|यु|उप)\s*(?:पी|पि|प)?\s*(?:आई|राई|आइ|ाई)(?=\s|$)/g, '$1यूपीआई'],
  [/(^|\s)(?:या|याद) (?:दिलाना|दिलाओ|दिला)/g, '$1याद दिलाना'],
  [/(^|\s)में (?:देते|रहते|रहता|रेहते|रैते|पीट|इ तय|ही तय|तय|प त|ते|रहती|रेते) (?:हैं|है|ह)$/g, '$1में रहते हैं'],
  [/(^|\s)(?:किस|कि) (महीने|हफ्ते)/g, '$1इस $2'],
  [/(^|\s)(?:ताज|आच|आश) (?=दुकान|\S+ (?:सौ|हजार|हज़ार))/g, '$1आज '],
  [new RegExp(`(^|\\s)ने ((?:\\S+ ){1,6}?)${NUM} (रुपये |रुपए |रूपये |रुपय |रूपए )?(?:दे|दि|दी|दिखे|देखे|दिये|दगे|दिगे|डिए|दीए|दय|दए)$`, 'g'), '$1ने $2$3 $4दिए'],
  [new RegExp(`${NUM} (रुपये |रुपए |रूपये |रुपय |रूपए )?(?:देखो|दिखो|डिखो|डिको|देिखो|लिको|लेखो|लिखे|दिको|टिको)$`, 'g'), '$1 $2लिखो'],
  [new RegExp(`${NUM} (रुपये |रुपए |रूपये |रुपय |रूपए )?(?:देख|दिख|डिख|डिक|लेख|लिक|दिक) (दो|लो|देना|दीजिए)`, 'g'), '$1 $2लिख $3'],
  // "ने" and an amount, with how it was paid and then something unclear: given
  [new RegExp(`(^|\\s)ने ((?:(?!उधार|सामान|माल)\\S+ )*?)${NUM} (रुपये |रुपए |रूपये |रुपय |रूपए )?(कैश|नकद|गूगल पे|फोनपे|फोन पे|जीपे|यूपीआई|ऑनलाइन)(?: (?!उधार|सामान|माल|ले|लि|बाकी|नहीं|से|का|के|की|में)\\S+){0,3}$`, 'g'), '$1ने $2$3 $4$5 दिए'],
  [new RegExp(`(^|\\s)ने ((?:(?!उधार|सामान|माल)\\S+ )*?)${NUM} (रुपये |रुपए |रूपये |रुपय |रूपए )?(?:द\\S*|है|हैं)$`, 'g'), '$1ने $2$3 $4दिए'],
  [/^कैसे (\S+(?: \S+)?) (बुकिंग|ऑर्डर|अपॉइंटमेंट)$/, 'कैंसिल $1 $2'],
  [/कर दो (?:शिफ्ट|शिफ़्ट|शिफ|शिफ़|शुभ|सिफ्ट)$/, 'शिफ्ट कर दो'],
  [/(^|\s)(?:देख|दिख|डिख|लेख|लिक|दिक) लो(?=\s|$)/g, '$1लिख लो'],
  [/और (?:जो|जोर|जोड|चोड़|छोड़) (देना|दो)/g, 'और जोड़ $1'],
  [/(^|\s)नाम (?:पे|पर|प) (?:डा|दा|दाल|टाल|डल|दल|डार) दो/g, '$1नाम पे डाल दो'],
  [/(^|\s)(?:जमा काए|जमा का|जमाकार|जमाकर|जमा कराय|जमक आए|चमक आए|चमका आए|जमा कर आए|जमा करे|जमा कराई|जमा कराे)$/g, '$1जमा कराए'],
  [/(^|\s)(?:नगद|नागद|नागत|नगत|नाकद|नकद) (?:बिक्री|बिकली|बिक|बिकी|बिगरी|बेकरी|बिकरी|बिक्रि|विक्री)(?: र)?(?=\s|$)/g, '$1नगद बिक्री'],
  [/(^|\s)में (?:कहते|लेते|पह तय|रह ते|रहे ते|इ तय|जाते|बैठते|रेहेते|राते|हते) (?:हैं|है|ह)$/g, '$1में रहते हैं'],
  [/(^|\s)से (.*?)(?:वसूर|वसुल|वसूली|बसूल|वसु|वसू|मसूल)$/g, '$1से $2वसूल'],
  [/तेरे बन(?=\s|$)/g, 'तिरपन'],
  [/(^|\s)(?:खाता|खाते) (?:कल|करके|कलके|खोलकर|कल की|खुल) (?:के |कर )?/g, '$1खाता खोल के '],
];
const COUNT = new Set(HINDI_NATIVE.flatMap((x) => x.split('|')));
const HUNDREDS = /^(?:सौ|हजार|हज़ार)$/;
const KNOWN_SOUNDS = new Set([...HINDI].map((w) => sounds(toRoman(w))).concat([...HEARD.keys()]));

/** First name and surname of one person, as the shop writes them: "नवीन रेदी" is Naveen Reddy, not "Naveen ready". */
function fullNames(words: string[], names: Named[]): string[] {
  const out = [...words];
  for (let i = 0; i + 1 < out.length; i++) {
    if (!hasDevanagari(out[i]) || !hasDevanagari(out[i + 1])) continue;
    const a = sounds(toRoman(out[i])), b = sounds(toRoman(out[i + 1]));
    if (a.length < 3 || b.length < 2 || HINDI.has(bare(out[i + 1])) || COUNT.has(bare(out[i + 1]))) continue;
    let best = 9, hit = '';
    for (const x of names) {
      const [first, last] = x.name.split(' ');
      if (!last || !/^[a-z]+$/i.test(first + last)) continue;
      const fa = sounds(first), la = sounds(last), d1 = apart(a, fa), d2 = apart(b, la);
      if (d1 <= 0.15 * fa.length && d2 <= 0.25 * la.length && d1 + d2 < best) { best = d1 + d2; hit = `${first} ${last}`; }
    }
    if (hit) { [out[i], out[i + 1]] = hit.split(' '); i++; }
  }
  return out;
}

/** The same Hindi sentence, with words that were heard almost right put right. */
export function mended(text: string, names: Named[] = []): string {
  if (!hasDevanagari(text)) return text;
  let words = fullNames(text.replace(/(^|\s)ने(?=(?:एक|दो|तीन|चार|पा|छ|सात|आठ|नौ|दस|बी|पच|सौ|डेढ़|ढाई))/g, '$1ने ').split(/\s+/).filter(Boolean), names).map((w) => SLIPS.get(bare(w)) ?? w);
  // "साथ सौ", "साठ सौ": only seven can stand there
  words = words.map((w, i) => (/^(?:साथ|साठ|साद|सा)$/.test(w) && HUNDREDS.test(words[i + 1] ?? '') ? 'सात' : w));
  let line = words.join(' ');
  for (const [re, to] of SLIPPED) line = line.replace(re, to);
  words = line.split(/\s+/);
  const parts = new Map<string, string>();
  for (const x of names) for (const full of [x.name, ...(x.aliases ?? [])]) for (const p of full.split(/\s+/)) if (/^[a-z]{3,}$/i.test(p)) parts.set(p, sounds(p));
  /** The one name that lies closest, if it is close and no other is nearly as close. */
  const nameFor = (s: string): string | undefined => {
    let a: [number, string] = [9, ''], b = 9;
    for (const [p, ps] of parts) if (Math.abs(ps.length - s.length) < 4) { const d = apart(s, ps); if (d < a[0]) { b = a[0]; a = [d, p]; } else if (d < b) b = d; }
    return a[0] <= 0.12 * s.length && b - a[0] >= 0.25 ? a[1] : undefined;
  };
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i], s = sounds(toRoman(w));
    // a name written in two pieces: "हर प्रीत", "रुक साना"
    if (i + 1 < words.length && hasDevanagari(w) && hasDevanagari(words[i + 1]) && !COUNT.has(w) && !COUNT.has(words[i + 1])) {
      const two = s + sounds(toRoman(words[i + 1])), n = two.length >= 5 && !nameFor(s) && !(HINDI.has(bare(w)) && HINDI.has(bare(words[i + 1]))) ? nameFor(two) : undefined;
      // neither piece may be a whole word of the sentence on its own account, unless it is too short to be a name
      if (n && !(nameFor(sounds(toRoman(words[i + 1])))) && !/^(?:का|के|की|को|ने|से|जी|पे|में)$/.test(bare(words[i + 1])) && !/^(?:का|के|की|को|ने|से|जी|पे|में)$/.test(bare(w))) { out.push(n); i++; continue; }
    }
    if (!hasDevanagari(w) || HINDI.has(bare(w)) || EVERYDAY.has(bare(w)) || COUNT.has(bare(w)) || KNOWN_SOUNDS.has(s) || s.length < 3) { out.push(w); continue; }
    const n = nameFor(s);
    if (n) { out.push(n); continue; }
    const other = COMMON_SOUNDS.find((x) => x.s === s);
    if (other) { out.push(other.out); continue; }
    let best: [number, string] = [9, ''];
    const b = bones(s);
    for (const f of FIXES) if (f.s[0] === s[0] && (f.b === b || (b.length > 2 && f.b.slice(0, -1) === b) || (b.length > 3 && !COUNT.has(f.w))) && Math.abs(f.s.length - s.length) < 3) { const d = apart(s, f.s); if (d < best[0]) best = [d, f.w]; }
    out.push(best[0] <= 0.12 * s.length ? best[1] : w);
  }
  return out.join(' ');
}

const ONE_BY_ONE = new Map<string, string>([...'zero|shunya|sunya|shoonya|sifar,one|ek,two|do,three|teen|tin,four|chaar|char,five|paanch|panch|paach|pach,six|chhah|chhe|chah|che|chhai,seven|saat|sat|saath,eight|aath|ath,nine|nau'.split(',')].flatMap((x, d) => x.split('|').map((w) => [w, String(d)] as [string, string])));
/** A phone number read out digit by digit: "nau aath saat chhah …" → "9876543210". "double five" is two fives. */
export function readOut(text: string): string {
  const words = text.split(/\s+/), out: string[] = [];
  for (let i = 0; i < words.length;) {
    let n = '', j = i;
    for (; j < words.length; j++) {
      const w = words[j].toLowerCase().replace(/[.,-]+$/, ''), next = ONE_BY_ONE.get((words[j + 1] ?? '').toLowerCase());
      if ((w === 'double' || w === 'dabal') && next) { n += next + next; j++; } else if (ONE_BY_ONE.has(w)) n += ONE_BY_ONE.get(w); else if (/^\d{1,5}$/.test(w) && n) n += w; else break;
    }
    if (j - i >= 6 && n.length >= 8 && n.length <= 13) { out.push(n); i = j; } else out.push(words[i++]);
  }
  return out.join(' ');
}
