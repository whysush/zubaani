// Held-out phrasings: written before the engine was tuned on the sentences in gen.ts, and never used for tuning.
// Same placeholders as gen.ts: {n} name, {g} its genitive, {a} amount, {h} hour, {f} flat, {q} quantity.
export const HELD_HI: Record<string, string[]> = {
  credit: ['{n} ko {a} ka udhaar de diya', '{n} ka khata khol ke {a} chadha do', '{n} abhi {a} ka saaman udhaar pe le gaye', '{n} baad mein denge {a}', 'arre bhai {n} ke khaate mein {a} aur jod dena', '{n} ka {a} baaki rakhna', '{a} {n} ke naam pe daal do', 'haan to {n} ne {a} ka udhaar kiya hai'],
  pay: ['{n} {a} de ke gaye', '{n} ne mujhe {a} wapas kar diye', '{n} ke {a} mil gaye hain', '{n} ne khaate mein {a} jama karaye', 'aaj {n} ne {a} chukaye', '{n} se {a} le liye', '{n} ne phonepe kiya {a}', 'haan {n} ne {a} cash diya hai'],
  balance: ['{n} ka hisaab bata dena zara', '{n} ko kitna dena baaki hai', 'dekho {n} ka kitna paisa baaki hai', '{n} ke khaate mein kitna hai', '{n} kitna udhaar le chuke hain'],
  task: ['mujhe kal {n} ko paise ke liye phone karna hai', 'yaad dilana parso {n} se milna hai', 'shaam ko {n} ko call karna yaad dilana', '{n} ko kal subah message bhejna hai'],
  booking: ['{n} kal {h} baje ke liye booking kar do', '{n} ka time kal {h} baje ka fix kar do', 'kal {h} baje {n} aa rahi hain', '{n} ko kal {h} baje ka appointment de do'],
  ready: ['{n} ka order tayyar hai', '{n} ka kaam poora ho gaya', '{n} wala order ready hai'],
  newcust: ['ek naya grahak hai {n} flat number {f}', '{n} ko naya customer mein add karo flat {f}'],
  address: ['{n} flat {f} mein rehte hain', '{n} ka flat number {f} likh lo'],
  sale: ['aaj {a} ka maal becha', 'aaj dukaan mein {a} ki bikri hui hai', '{a} ki nagad bikri'],
  info: ['aaj kitni kamai hui', 'mera aaj ka schedule batao', 'kaun kaun paise nahi diya', 'market mein kitna udhaar hai', 'aaj kya karna hai mujhe', 'is mahine kitna kamaya'],
};
export const HELD_EN: Record<string, string[]> = {
  credit: ['please add {a} to the account of {n}', '{n} took {a} on credit', '{n} owes {a}', '{n} will give {a} next week', 'put {a} on the tab for {n}'],
  pay: ['{n} gave {a} rupees', '{n} paid back {a}', 'got {a} rupees from {n} today', '{n} has given {a}', '{n} paid {a} online'],
  balance: ['how much money does {n} have to give', 'what is the pending amount for {n}', 'check the balance of {n}', 'does {n} owe me anything'],
  task: ['remind me to meet {n} tomorrow', 'I need to call {n} tomorrow', 'remind me about the payment from {n} tomorrow'],
  booking: ['{n} wants an appointment tomorrow at {h}', 'fix an appointment with {n} tomorrow at {h} pm', 'book {n} tomorrow {h} pm'],
  ready: ["{n}'s order is done", 'the order of {n} is ready'],
  newcust: ['please add {n} as a new customer', 'add customer {n} flat {f}'],
  sale: ['we sold for {a} today', 'total sale today is {a}'],
  info: ['show my tasks for today', 'how much did I earn today', 'who has to pay me', 'what are my sales today'],
};
export const HELD_R: Record<string, Record<string, string[]>> = {
  bn: { credit: ['{n} {a} টাকা বাকি রেখেছে', '{g} হিসাবে {a} টাকা লিখে দাও'], pay: ['{n} {a} টাকা ফেরত দিয়েছে', '{g} কাছ থেকে {a} টাকা পেয়েছি'], balance: ['{g} কাছে কত পাব'] },
  mr: { credit: ['{n}च्या खात्यावर {a} रुपये मांडा', '{n}कडे {a} रुपये बाकी आहेत'], pay: ['{n}ने {a} रुपये भरले', '{n}ने {a} रुपये जमा केले'], balance: ['{n}कडे किती बाकी आहे'] },
  te: { credit: ['{n} {a} రూపాయల సామాను అప్పుగా తీసుకున్నారు', '{n} ఖాతాలో {a} రూపాయలు కలపండి'], pay: ['{n} {a} రూపాయలు తిరిగి ఇచ్చారు', '{n} నుండి {a} రూపాయలు వచ్చాయి'], balance: ['{n} ఎంత బాకీ ఉన్నారు'] },
  ta: { credit: ['{n} {a} ரூபாய்க்கு கடனில் வாங்கினார்', '{n} கணக்கில் {a} ரூபாய் போடு'], pay: ['{n} {a} ரூபாய் திருப்பி கொடுத்தார்', '{n} {a} ரூபாய் செலுத்தினார்'], balance: ['{n} எவ்வளவு கடன்'] },
  gu: { credit: ['{n}ના ખાતામાં {a} રૂપિયા નાખો', '{n}ના {a} રૂપિયા બાકી લખો'], pay: ['{n}એ {a} રૂપિયા પાછા આપ્યા', '{n} પાસેથી {a} રૂપિયા મળ્યા'], balance: ['{n} પાસેથી કેટલા લેવાના છે'] },
  kn: { credit: ['{n} ಲೆಕ್ಕಕ್ಕೆ {a} ರೂಪಾಯಿ ಸೇರಿಸಿ', '{n} {a} ರೂಪಾಯಿ ಬಾಕಿ ಬರೆಯಿರಿ'], pay: ['{n} {a} ರೂಪಾಯಿ ವಾಪಸ್ ಕೊಟ್ಟರು', '{n} {a} ರೂಪಾಯಿ ಜಮಾ ಮಾಡಿದರು'], balance: ['{n} ಬಾಕಿ ಎಷ್ಟಿದೆ'] },
  ml: { credit: ['{g} അക്കൗണ്ടിൽ {a} രൂപ എഴുതൂ', '{g} കണക്കിൽ {a} രൂപ കൂട്ടൂ'], pay: ['{n} {a} രൂപ തിരികെ തന്നു', '{n} {a} രൂപ നൽകി'], balance: ['{n} എത്ര രൂപ തരാനുണ്ട്'] },
  ur: { credit: ['{n} کے حساب میں {a} روپے لکھو', '{n} کو {a} روپے ادھار دیے'], pay: ['{n} نے {a} روپے جمع کرائے', '{n} نے {a} روپے دے دیے'], balance: ['{n} کے ذمے کتنا ہے'] },
};
