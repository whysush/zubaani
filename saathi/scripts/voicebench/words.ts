// What the voices need to pronounce: names and Hinglish words in Devanagari.
/** [as a shop writes it, in Devanagari, gender] */
export const NAMES: [string, string, 'm' | 'f'][] = ([
  'Suresh सुरेश m', 'Mahesh महेश m', 'Ganesh गणेश m', 'Rajesh राजेश m', 'Dinesh दिनेश m', 'Mukesh मुकेश m', 'Rakesh राकेश m', 'Vijay विजय m', 'Sanjay संजय m', 'Ajay अजय m',
  'Ravi रवि m', 'Deepak दीपक m', 'Manoj मनोज m', 'Ashok अशोक m', 'Vinod विनोद m', 'Santosh संतोष m', 'Prakash प्रकाश m', 'Rahul राहुल m', 'Vikas विकास m', 'Arjun अर्जुन m',
  'Karan करण m', 'Nikhil निखिल m', 'Imran इमरान m', 'Salim सलीम m', 'Irfan इरफ़ान m', 'Aslam असलम m', 'Joseph जोसेफ m', 'Gurpreet गुरप्रीत m', 'Harpreet हरप्रीत m', 'Balwinder बलविंदर m',
  'Venkatesh वेंकटेश m', 'Srinivas श्रीनिवास m', 'Murugan मुरुगन m', 'Karthik कार्तिक m', 'Debashish देबाशीष m', 'Subhash सुभाष m', 'Naresh नरेश m', 'Satish सतीश m', 'Kishore किशोर m', 'Gopal गोपाल m',
  'Mohan मोहन m', 'Bablu बबलू m', 'Raju राजू m', 'Guddu गुड्डू m', 'Vivek विवेक m', 'Sachin सचिन m', 'Pankaj पंकज m', 'Naveen नवीन m', 'Hemant हेमंत m', 'Yusuf यूसुफ m',
  'Lakshmi लक्ष्मी f', 'Savita सविता f', 'Geeta गीता f', 'Seema सीमा f', 'Rekha रेखा f', 'Usha उषा f', 'Asha आशा f', 'Pooja पूजा f', 'Nisha निशा f', 'Ritu रितु f',
  'Shalini शालिनी f', 'Swati स्वाति f', 'Divya दिव्या f', 'Sneha स्नेहा f', 'Kajal काजल f', 'Komal कोमल f', 'Jyoti ज्योति f', 'Manju मंजू f', 'Sarita सरिता f', 'Shanti शांति f',
  'Radha राधा f', 'Parvati पार्वती f', 'Shabana शबाना f', 'Ayesha आयशा f', 'Fatima फातिमा f', 'Zainab ज़ैनब f', 'Nasreen नसरीन f', 'Mary मैरी f', 'Bhavna भावना f', 'Hetal हेतल f',
  'Vaishali वैशाली f', 'Ashwini अश्विनी f', 'Padma पद्मा f', 'Saroja सरोजा f', 'Revathi रेवती f', 'Deepa दीपा f', 'Mamta ममता f', 'Babita बबीता f', 'Pinky पिंकी f', 'Sangeeta संगीता f',
  'Vandana वंदना f', 'Archana अर्चना f', 'Madhuri माधुरी f', 'Kamala कमला f', 'Nandini नंदिनी f', 'Aarti आरती f', 'Shruti श्रुति f', 'Tulsi तुलसी f', 'Rukhsana रुखसाना f', 'Sunanda सुनंदा f',
].map((x) => x.split(' ')) as [string, string, 'm' | 'f'][]);
export const SURNAMES: [string, string][] = ([
  'Sharma शर्मा', 'Verma वर्मा', 'Gupta गुप्ता', 'Patel पटेल', 'Singh सिंह', 'Khan खान', 'Reddy रेड्डी', 'Iyer अय्यर', 'Nair नायर', 'Das दास', 'Joshi जोशी', 'Kulkarni कुलकर्णी', 'Patil पाटिल', 'Shah शाह',
  'Mehta मेहता', 'Yadav यादव', 'Mishra मिश्रा', 'Pandey पांडे', 'Chauhan चौहान', 'Shaikh शेख', 'Naidu नायडू', 'Pillai पिल्लई', 'Ghosh घोष', 'Kaur कौर', 'Rathod राठौड़', 'Jain जैन', 'Ansari अंसारी', 'Fernandes फर्नांडिस', 'Rao राव', 'Thakur ठाकुर',
].map((x) => x.split(' ')) as [string, string][]);

const W = `
a ए|aa आ|aaj आज|aana आना|aane आने|aap आप|aata आटा|aaya आया|aaye आए|aayi आई|aayegi आएगी|aayega आएगा|aayenge आएंगे|abhi अभी|ac एसी|accha अच्छा|acha अच्छा|account अकाउंट|add ऐड|address एड्रेस|advance एडवांस|agla अगला|agle अगले|alteration ऑल्टरेशन|
and एंड|appointment अपॉइंटमेंट|appointments अपॉइंटमेंट्स|arre अरे|at एट|aur और|b बी|baad बाद|baaki बाकी|bacha बचा|badalna बदलना|bahut बहुत|baje बजे|balance बैलेंस|ban बन|banao बनाओ|band बंद|bank बैंक|bataiye बताइए|batao बताओ|battery बैटरी|becha बेचा|
bees बीस|bhai भाई|bhaiya भैया|bharna भरना|bhare भरे|bhej भेज|bheje भेजे|bhejna भेजना|bhejo भेजो|bijli बिजली|bike बाइक|bikri बिक्री|bill बिल|blanket ब्लैंकेट|blouse ब्लाउज|booking बुकिंग|book बुक|bori बोरी|bula बुला|bulana बुलाना|bulaya बुलाया|buying बाइंग|
cake केक|call कॉल|cancel कैंसिल|cash कैश|chadha चढ़ा|chahiye चाहिए|chai चाय|chal चल|charging चार्जिंग|chawal चावल|cheeni चीनी|cheque चेक|chhe छह|chhodo छोड़ो|chocolate चॉकलेट|chuka चुका|class क्लास|clean क्लीन|clear क्लियर|collection कलेक्शन|colour कलर|complete कंप्लीट|
counter काउंटर|credit क्रेडिट|cupcakes कपकेक्स|customer कस्टमर|customers कस्टमर्स|cylinder सिलेंडर|daal डाल|daalo डालो|dal दाल|de दे|dedh डेढ़|dega देगा|degi देगी|dekar देकर|deliver डिलीवर|deliveries डिलीवरीज|delivery डिलीवरी|demo डेमो|den दें|dena देना|dene देने|dhai ढाई|dhanyavaad धन्यवाद|
didi दीदी|dijiye दीजिए|dikhao दिखाओ|dilana दिलाना|din दिन|dinner डिनर|diya दिया|diye दिए|do दो|done डन|doodh दूध|dopahar दोपहर|dry ड्राई|dukaan दुकान|ek एक|fan फैन|fitting फिटिंग|flat फ्लैट|friday फ्राइडे|gaadi गाड़ी|galle गल्ले|gas गैस|gaya गया|gaye गए|gayi गई|ghar घर|
gpay जीपे|grahak ग्राहक|green ग्रीन|haan हाँ|hafte हफ्ते|hai है|hain हैं|hair हेयर|haircut हेयरकट|haal हाल|ho हो|hoga होगा|hua हुआ|hui हुई|hisaab हिसाब|hazaar हज़ार|iron आयरन|is इस|jaana जाना|jagah जगह|jaldi जल्दी|jama जमा|ji जी|jo जो|jod जोड़|jodo जोड़ो|joginder जोगिंदर|
ka का|kaam काम|kab कब|kal कल|kamai कमाई|kamaya कमाया|kamaye कमाए|kapde कपड़े|kar कर|karna करना|karne करने|karni करनी|karo करो|karu करूं|kaun कौन|kaunse कौनसे|ke के|kg किलो|khaate खाते|khana खाना|kharidi खरीदी|kharidna खरीदना|khata खाता|khate खाते|khatam खत्म|kholo खोलो|ki की|kilo किलो|kiraya किराया|kis किस|kiska किसका|
kisne किसने|kitna कितना|kitne कितने|kitni कितनी|kiye किए|kiya किया|ko को|kuch कुछ|kul कुल|kurta कुर्ता|kya क्या|laga लगा|lagwana लगवाना|lao लाओ|laundry लॉन्ड्री|lauta लौटा|le ले|lehenga लहंगा|lena लेना|lene लेने|li ली|likh लिख|likha लिखा|likhlo लिख लो|likhna लिखना|likho लिखो|liya लिया|liye लिए|list लिस्ट|litre लीटर|lo लो|lunch लंच|
madad मदद|mahine महीने|mal माल|maal माल|manicure मैनीक्योर|manga मंगा|mangana मंगाना|mangani मंगानी|mangaya मंगाया|mein में|meeting मीटिंग|mera मेरा|message मैसेज|mil मिल|mila मिला|mile मिले|milk मिल्क|minute मिनट|mirror मिरर|mithai मिठाई|mobile मोबाइल|mujhe मुझे|na ना|naam नाम|nahi नहीं|namaste नमस्ते|naya नया|naye नए|nayi नई|ne ने|nickname निकनेम|
note नोट|number नंबर|office ऑफिस|ok ओके|online ऑनलाइन|order ऑर्डर|orders ऑर्डर्स|owner ओनर|paanch पाँच|packet पैकेट|paid पेड|paisa पैसा|paise पैसे|pappu पप्पू|pachaas पचास|park पार्क|parso परसों|patti पत्ती|payment पेमेंट|pe पे|pedicure पेडीक्योर|pending पेंडिंग|personal पर्सनल|phir फिर|phone फोन|phonepe फोनपे|plan प्लान|plumber प्लंबर|
port पोर्ट|press प्रेस|pura पूरा|rakh रख|rakho रखो|raha रहा|rahe रहे|raat रात|raju राजू|ready रेडी|regularly रेगुलर|reminder रिमाइंडर|repair रिपेयर|residency रेजीडेंसी|roz रोज़|ruko रुको|rupaye रुपये|rupay रुपये|rs रुपये|saaman सामान|saman सामान|saara सारा|saare सारे|saat सात|sabse सबसे|sadhe साढ़े|sai साई|sakte सकते|sale सेल|salwar सलवार|saree साड़ी|saturday सैटरडे|
sau सौ|save सेव|screen स्क्रीन|se से|send सेंड|service सर्विस|settings सेटिंग्स|shaam शाम|shift शिफ्ट|shopping शॉपिंग|shukravar शुक्रवार|shukriya शुक्रिया|shuru शुरू|silai सिलाई|somvar सोमवार|status स्टेटस|stock स्टॉक|subah सुबह|suit सूट|sun सुन|sunday संडे|suno सुनो|supplier सप्लायर|tagada तगादा|taiyaar तैयार|taiyar तैयार|tak तक|tap टैप|task टास्क|tayyar तैयार|
teen तीन|test टेस्ट|tha था|thali थाली|thanks थैंक्स|thank थैंक|the थे|theek ठीक|thik ठीक|tiffin टिफिन|time टाइम|to तो|today टुडे|toh तो|total टोटल|training ट्रेनिंग|tum तुम|udhaar उधार|udhar उधार|umm उम्म|unka उनका|upar ऊपर|upi यूपीआई|urgent अर्जेंट|uske उसके|uska उसका|vasool वसूल|wala वाला|wale वाले|wapas वापस|wash वॉश|waxing वैक्सिंग|whatsapp व्हाट्सएप|wiring वायरिंग|woh वो|
yaad याद|yaar यार|you यू|zara ज़रा|zoravar ज़ोरावर|zyada ज़्यादा|please प्लीज़|outstanding आउटस्टैंडिंग|open ओपन|hello हेलो|help हेल्प|kyunki क्योंकि|bolo बोलो|bol बोल|dekho देखो|chal चल|chalo चलो|leke लेके|lekar लेकर|gi जी|kaha कहा|bola बोला|bhi भी|hi ही|par पर|apna अपना|paisey पैसे|rupaiya रुपया|hum हम|humko हमको|hamare हमारे|kitaab किताब|sir सर|madam मैडम|
aunty आंटी|uncle अंकल|masala मसाला|tel तेल|sabun साबुन|biscuit बिस्कुट|namkeen नमकीन|chawla चावला|ande अंडे|bread ब्रेड|nimbu नींबू|aloo आलू|pyaaz प्याज़|bhool भूल|khareedna खरीदना|guruvar गुरुवार|budhvar बुधवार|ravivar रविवार|mangalvar मंगलवार|shanivar शनिवार|rahi रही|jaaye जाए|jana जाना|dekhna देखना|milna मिलना|milne मिलने|gayab गायब|banwana बनवाना|theli थैली|darzi दर्ज़ी|
monday मंडे|tuesday ट्यूज़डे|wednesday वेडनेसडे|thursday थर्सडे|evening इवनिंग|morning मॉर्निंग|summary समरी|today's टुडेज़|kitnon कितनों|logon लोगों|log लोग|hue हुए|dikha दिखा|bata बता|do दो|lagao लगाओ|lagana लगाना|reschedule रीशेड्यूल|aage आगे|kam कम|jyada ज़्यादा|entry एंट्री|galat गलत|hata हटा|undo अनडू|pichhli पिछली|delete डिलीट|dusra दूसरा|new न्यू|from फ्रॉम|for फॉर|put पुट|on ऑन|mark मार्क|received रिसीव्ड|got गॉट|tomorrow टुमॉरो|change चेंज|gave गेव|owes ओज़|paytm पेटीएम|bech बेच|kitab किताब|this दिस|month मंथ|sales सेल्स|settled सेटल्ड|todo टू डू|remind रिमाइंड|me मी|ramesh रमेश|pm पीएम|create क्रिएट|doosra दूसरा|
rakhna रखना|rehte रहते|rehti रहती|rehta रहता|taraf तरफ|khol खोल|denge देंगे|karaye कराए|chukaye चुकाए|chuke चुके|badha बढ़ा|fix फिक्स|nagad नगद|dhandha धंधा|poora पूरा|maang माँग|maangne माँगने|maanga माँगा|udhaari उधारी|samaan सामान|maine मैंने|daalna डालना|chukta चुकता|pakda पकड़ा|transfer ट्रांसफर|bole बोले|dila दिला|ab अब|slot स्लॉट|pata पता|yahan यहाँ|nikalta निकलता|bika बिका|sunao सुनाओ|baahar बाहर|pada पड़ा|schedule शेड्यूल|market मार्केट
`;
export const DEVA = new Map<string, string>(W.split('|').map((x) => x.trim()).filter(Boolean).map((x) => { const i = x.indexOf(' '); return [x.slice(0, i), x.slice(i + 1)]; }));
for (const [r, d] of [...NAMES, ...SURNAMES]) DEVA.set(r.toLowerCase(), d);

/** Words that make a sentence English (spoken by the English voices). */
const EN = new Set(`who what how when which the to for from on of my me i is are was did does do didn't you your owes owe paid gave got received add put write took cleared mark send save change open show cancel move book remind call record note new create make start add come came no with in at by and a an it order orders ready pending today tomorrow yesterday evening morning account credit cash payment number customers customer have many much money total owed this month sales week sell sold made earned shopping list rice to-do reminder pay electricity bill plumber task appointment appointments booking up picked settled transport daily plan rupees settings cancelled booked o'clock pm am friday saturday sunday monday thursday next collected has tell give any left status name please i'm just still i'll will should be coming get back back's one two has've give gives given bring brought half all everyone everybody's done finished delivered phone remaining balance summary due's due days off skip thanks thank hello help can today's what's order's it's collect urgent anything else supplier milk tea sugar oil buy need out running some bought for's`.split(/\s+/));
const EN_GLUE = /\b(?:the|to|for|from|is|are|did|didn't|does|who|how|what|what's|my|me|i|owes|owe|paid|gave|got|received|put|write|took|cleared|mark|send|made|earned|sold|today's|came|no show|picked|delivered|should|need|collected|of|on|in|with)\b/;
export function isEnglish(s: string, names: Set<string>): boolean {
  const t = s.toLowerCase().replace(/[^a-z0-9'\s-]/g, ' ').split(/\s+/).filter(Boolean);
  return EN_GLUE.test(s.toLowerCase()) && t.every((w) => /\d/.test(w) || EN.has(w) || names.has(w.replace(/'s$/, '')));
}
export const missing = new Map<string, number>();
/** Hinglish → Devanagari, word for word. Digits stay (the voice reads them in Hindi). */
export function toDeva(s: string): string {
  return s.replace(/₹\s*(\d+)/g, '$1 rupaye').replace(/\brs\b/gi, 'rupaye').replace(/(\d{5}) ?-?(\d{5})/g, (m) => m.replace(/\D/g, '').split('').join(' ')).replace(/-(?=\d)/g, ' ')
    .split(/\s+/).map((w) => {
      const core = w.toLowerCase().replace(/[^a-zऀ-ॿ0-9']/g, '');
      if (!core || /[ऀ-ॿ]/.test(w) || /^\d+$/.test(core)) return w;
      const d = DEVA.get(core) ?? DEVA.get(core.replace(/'s$/, ''));
      if (!d) { missing.set(core, (missing.get(core) ?? 0) + 1); return w; }
      return d;
    }).join(' ');
}

/** The Indian scripts share one layout, so a name moves between them letter by letter. */
const OFFSET: Record<string, number> = { bn: 0x80, gu: 0x180, te: 0x300, kn: 0x380, ml: 0x400, ta: 0x280 };
export function nameIn(lang: string, deva: string): string {
  if (lang === 'mr' || lang === 'hi') return deva;
  let s = deva.replace(/ज़/g, 'ज').replace(/फ़/g, 'फ').replace(/ड़/g, 'ड').replace(/़/g, '');
  if (lang === 'ur') return URDU[s] ?? '';
  if (lang === 'ta') {
    const map: Record<string, string> = { 'ख': 'क', 'ग': 'क', 'घ': 'क', 'छ': 'च', 'झ': 'ज', 'ठ': 'ट', 'ड': 'ट', 'ढ': 'ट', 'थ': 'त', 'द': 'त', 'ध': 'त', 'फ': 'प', 'ब': 'प', 'भ': 'प', 'ं': 'न्', 'ृ': 'ि' };
    s = [...s].map((c) => map[c] ?? c).join('').replace(/न्(?=[प])/g, 'म्').replace(/न्(?=[क])/g, 'ङ्').replace(/श/g, 'ष');
  }
  if (lang === 'te' || lang === 'kn' || lang === 'ml' || lang === 'ta') s = /[क-ह]$/.test(s) ? s + '्' : s; // no silent "a" in the south
  if (lang === 'bn') s = s.replace(/व/g, 'भ');
  let out = [...s].map((c) => { const k = c.codePointAt(0)!; return k >= 0x900 && k < 0x980 ? String.fromCodePoint(k + OFFSET[lang]) : c; }).join('');
  if (lang === 'ml') out = out.replace(/ന്$/, 'ൻ').replace(/ല്$/, 'ൽ').replace(/ര്$/, 'ർ');
  return out;
}
const URDU: Record<string, string> = { 'सुरेश': 'سریش', 'महेश': 'مہیش', 'राजेश': 'راجیش', 'दिनेश': 'دنیش', 'मुकेश': 'مکیش', 'राकेश': 'راکیش', 'विजय': 'وجے', 'संजय': 'سنجے', 'अजय': 'اجے', 'रवि': 'روی', 'दीपक': 'دیپک', 'मनोज': 'منوج', 'अशोक': 'اشوک', 'राहुल': 'راہل', 'विकास': 'وکاس', 'इमरान': 'عمران', 'सलीम': 'سلیم', 'इरफान': 'عرفان', 'असलम': 'اسلم', 'जोसेफ': 'جوزف', 'नरेश': 'نریش', 'गोपाल': 'گوپال', 'मोहन': 'موہن', 'राजू': 'راجو', 'यूसुफ': 'یوسف', 'सविता': 'سویتا', 'गीता': 'گیتا', 'सीमा': 'سیما', 'रेखा': 'ریکھا', 'पूजा': 'پوجا', 'निशा': 'نشا', 'काजल': 'کاجل', 'कोमल': 'کومل', 'सरिता': 'سریتا', 'राधा': 'رادھا', 'शबाना': 'شبانہ', 'आयशा': 'عائشہ', 'फातिमा': 'فاطمہ', 'जैनब': 'زینب', 'नसरीन': 'نسرین', 'दीपा': 'دیپا', 'ममता': 'ممتا', 'संगीता': 'سنگیتا', 'आरती': 'آرتی', 'रुखसाना': 'رخسانہ', 'पिंकी': 'پنکی' };
