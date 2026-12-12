// Hindi number words, and English words written in Hindi. In both number lists the position is the value and "|" separates spellings.

// Matched after norm().
export const HINDI_ROMAN: string[] = [
  'shunya|sunya', 'ek|aik', 'do', 'teen|tin', 'char|chaar', 'paanch|panch|paach',
  'chhe|chhah|chah|che|chheh|chhai', 'saat|sat', 'aath|ath', 'nau|nao', 'das|dus',
  'gyarah|gyara|igyara', 'barah|bara', 'terah|tera', 'chaudah|chauda|chodah', 'pandrah|pandra|pundrah',
  'solah|sola', 'satrah|satra', 'atharah|athara|attharah', 'unnis|unis', 'bees|bis',
  'ikkis|ikis', 'bais|baais|bayis', 'teis|teyis', 'chaubis|chaubees|chobis', 'pachis|pachees|pacchis',
  'chhabbis|chabbis', 'sattais|satais|sataees', 'atthais|athais|athaees', 'untis|unatis|unatees', 'tees|tis',
  'iktis|ikatis|ikattees', 'battis|batis', 'taintis|tetis|tentis|taitees', 'chautis|chontis|chauntis', 'paintis|pentis|paitis',
  'chhattis|chattis', 'saintis|sentis|saitis', 'adtis|artis|adatis|arhtis', 'untalis|unatalis|untaalees', 'chalis|chaalees',
  'iktalis|ikatalis', 'bayalis|byalis', 'taintalis|tetalis|taitalis', 'chavalis|chauvalis|chawalis', 'paintalis|pentalis|paitalis',
  'chhiyalis|chiyalis', 'saintalis|sentalis|saitalis', 'adtalis|artalis|adatalis', 'unchas|unchaas', 'pachas|pachaas',
  'ikyavan|ikyawan|ikkyavan', 'bavan|baavan|bawan', 'tirpan|tirepan', 'chauvan|chauwan|chovan', 'pachpan',
  'chhappan|chappan', 'sattavan|satavan|sattawan', 'atthavan|athavan|atthawan', 'unsath|unsaath', 'saath|sath',
  'iksath|iksaath', 'basath|baasath', 'tirsath|tiresath', 'chausath|chaunsath|chonsath', 'painsath|pensath|paisath',
  'chhiyasath|chiyasath', 'sadsath|sarsath|sadsaath', 'adsath|arsath|adsaath', 'unhattar', 'sattar|satar',
  'ikhattar|ikahattar', 'bahattar|bahatar', 'tihattar|tihatar', 'chauhattar|chohattar', 'pachhattar|pachattar',
  'chhihattar|chihattar', 'sathattar|satattar|satahattar', 'athhattar|athattar|athahattar', 'unasi|unyasi|unnasi', 'assi|asi',
  'ikyasi|ikkyasi', 'bayasi|byasi', 'tirasi|tiraasi', 'chaurasi|chourasi', 'pachasi|pachaasi',
  'chhiyasi|chiyasi', 'sattasi|satasi', 'atthasi|athasi', 'navasi|nawasi', 'nabbe|nabe',
  'ikyanve|ikyanbe', 'banve|baanve', 'tiranve|tiraanve', 'chauranve|chouranve', 'pachanve|pachaanve',
  'chhiyanve|chiyanve', 'sattanve|satanve', 'atthanve|athanve', 'ninyanve|ninyaanve',
];

// Matched exactly. Going by sound would lose the difference between तेईस (23) and तीस (30).
export const HINDI_NATIVE: string[] = [
  'शून्य', 'एक', 'दो', 'तीन', 'चार', 'पांच|पाँच', 'छह|छः|छे', 'सात', 'आठ', 'नौ', 'दस', 'ग्यारह', 'बारह', 'तेरह', 'चौदह',
  'पंद्रह|पन्द्रह', 'सोलह', 'सत्रह', 'अठारह|अट्ठारह', 'उन्नीस', 'बीस', 'इक्कीस', 'बाईस|बाइस', 'तेईस|तेइस', 'चौबीस',
  'पच्चीस', 'छब्बीस', 'सत्ताईस|सत्ताइस', 'अट्ठाईस|अठ्ठाईस|अठाईस', 'उनतीस|उन्तीस', 'तीस', 'इकतीस|इकत्तीस', 'बत्तीस',
  'तैंतीस|तैतीस', 'चौंतीस|चौतीस', 'पैंतीस|पैतीस', 'छत्तीस', 'सैंतीस|सैतीस', 'अड़तीस', 'उनतालीस|उन्तालीस', 'चालीस',
  'इकतालीस', 'बयालीस', 'तैंतालीस|तैतालीस', 'चौवालीस|चवालीस', 'पैंतालीस|पैतालीस', 'छियालीस', 'सैंतालीस|सैतालीस',
  'अड़तालीस', 'उनचास', 'पचास', 'इक्यावन', 'बावन', 'तिरपन|तिरेपन', 'चौवन', 'पचपन', 'छप्पन', 'सत्तावन', 'अट्ठावन|अठावन',
  'उनसठ', 'साठ', 'इकसठ', 'बासठ', 'तिरसठ|तिरेसठ', 'चौंसठ|चौसठ', 'पैंसठ|पैसठ', 'छियासठ', 'सड़सठ', 'अड़सठ', 'उनहत्तर',
  'सत्तर', 'इकहत्तर', 'बहत्तर', 'तिहत्तर', 'चौहत्तर', 'पचहत्तर', 'छिहत्तर', 'सतहत्तर', 'अठहत्तर', 'उन्यासी|उनासी',
  'अस्सी', 'इक्यासी', 'बयासी', 'तिरासी', 'चौरासी', 'पचासी', 'छियासी', 'सत्तासी|सतासी', 'अट्ठासी|अठासी', 'नवासी', 'नब्बे',
  'इक्यानवे|इक्यानबे', 'बानवे|बानबे', 'तिरानवे|तिरानबे', 'चौरानवे|चौरानबे', 'पचानवे|पंचानवे|पंचानबे', 'छियानवे|छियानबे',
  'सत्तानवे|सत्तानबे', 'अट्ठानवे|अट्ठानबे|अठानवे', 'निन्यानवे|निन्यानबे',
];

const key = (w: string) => w.normalize('NFC').replace(/\u093c/g, '').replace(/\u0901/g, '\u0902'); // no nukta, ँ = ं
/** English words as speech recognition writes them in Hindi. */
export const ENGLISH_IN_HINDI = `
balance बैलेंस बेलेंस बैलेन्स | account अकाउंट एकाउंट अकाउन्ट | add ऐड एड ऐड्ड एड्ड | remove रिमूव | delete डिलीट | cancel कैंसिल कैंसल | minus माइनस
paid पेड | payment पेमेंट पेमेन्ट | credit क्रेडिट | rupees रुपीज रुपीस रूपीज रूपीस | customer कस्टमर | open ओपन | new न्यू | half हाफ | full फुल | show शो
delivery डिलीवरी डिलिवरी | litre लीटर लिटर | packet पैकेट | can कैन केन | list लिस्ट | reminder रिमाइंडर | order ऑर्डर आर्डर | call कॉल काल | entry एंट्री | total टोटल | flat फ्लैट | building बिल्डिंग
one वन | two टू | three थ्री | four फोर | five फाइव | six सिक्स | seven सेवन | eight एट | nine नाइन | ten टेन | eleven इलेवन | twelve ट्वेल्व
thirteen थर्टीन | fourteen फोर्टीन | fifteen फिफ्टीन | sixteen सिक्सटीन | seventeen सेवेंटीन | eighteen एटीन | nineteen नाइनटीन नाइंटीन
twenty ट्वेंटी ट्वेन्टी | thirty थर्टी | forty फोर्टी | fifty फिफ्टी | sixty सिक्सटी | seventy सेवेंटी सेवंटी | eighty एटी | ninety नाइंटी नाइनटी
hundred हंड्रेड हंड्रड | thousand थाउजेंड थाउजैंड
ready रेडी रेड्डी | done डन | appointment अपॉइंटमेंट अपॉइंटमेंट अपॉइन्टमेंट अपोइंटमेंट एपॉइंटमेंट | booking बुकिंग | book बुक | upi यूपीआई यूपीआय यूपी | gpay जीपे जी-पे | google गूगल | phonepe फोनपे फ़ोनपे फोन-पे | paytm पेटीएम | online ऑनलाइन ऑनलाइन | cash कैश केश
bill बिल | invoice इनवॉइस | due ड्यू | pending पेंडिंग | complete कंप्लीट कम्प्लीट | deliver डिलीवर | delivered डिलीवर्ड | pickup पिकअप | service सर्विस | haircut हेयरकट | facial फेशियल | laundry लॉन्ड्री लांड्री | dry ड्राई | clean क्लीन
advance एडवांस एडवान्स | discount डिस्काउंट | stock स्टॉक | supplier सप्लायर | sorry सॉरी | okay ओके | ok ओक | hello हेलो हैलो | hi हाय | thanks थैंक्स | please प्लीज | yes यस | no नो | today टुडे | tomorrow टुमारो | monday मंडे | tuesday ट्यूज़डे | wednesday वेडनेसडे | thursday थर्सडे | friday फ्राइडे | saturday सैटरडे | sunday संडे
mobile मोबाइल | phone फोन फ़ोन | screen स्क्रीन | battery बैटरी | repair रिपेयर | cake केक | tiffin टिफिन | shirt शर्ट | pant पैंट | blouse ब्लाउज | suit सूट | saree साड़ी | cylinder सिलेंडर | gas गैस | rent रेंट | fees फीस | emi ईएमआई | note नोट | remind रिमाइंड | message मैसेज | whatsapp व्हाट्सएप व्हाट्सऐप | send सेंड | sms एसएमएस | qr क्यूआर | code कोड | summary समरी | report रिपोर्ट | khata खाता`;

const NATIVE = new Map<string, string>();
for (const row of ENGLISH_IN_HINDI.split(/[|\n]/)) {
  const [en, ...words] = row.trim().split(' ');
  for (const w of words) NATIVE.set(key(w), en);
}
// one to nine are also everyday words ("दो" = give) and already come out right
HINDI_NATIVE.forEach((spellings, v) => {
  if (v === 0 || v > 9) for (const w of spellings.split('|')) NATIVE.set(key(w), HINDI_ROMAN[v].split('|')[0]);
});

/** "तेईस" → "teis", "बैलेंस" → "balance": words whose sound alone is not enough. */
export const nativeWord = (w: string): string | undefined => NATIVE.get(key(w));
