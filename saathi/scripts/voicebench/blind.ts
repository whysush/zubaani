// The second held-out set: written after the engine was fixed on held.ts, scored once for the final figure, never tuned on.
export const BLIND_HI: Record<string, string[]> = {
  credit: ['{n} {a} ka udhaar maang ke le gaye', '{n} ke hisaab mein {a} chadha dena', '{n} ka {a} likh lena bhai', 'aaj {n} ne {a} ka samaan udhaari pe liya', '{n} ko {a} udhaar diye maine', '{n} ka {a} rupaye khaate mein daalna'],
  pay: ['{n} ne apna {a} chukta kar diya', '{n} ne {a} rupaye pakda diye', '{n} ka {a} aa chuka hai', 'mujhe {n} se {a} mil gaye', '{n} ne {a} transfer kar diye hain', '{n} {a} rupaye jama kar gaye', '{n} ne kaha lo {a} aur de diye'],
  balance: ['{n} ki taraf kitna nikalta hai', '{n} ne abhi tak kitna nahi diya', '{n} se kitne paise lene baaki hain', 'zara dekhna {n} ka kitna hua', '{n} ka kul kitna baaki hai'],
  task: ['{n} ko phone lagana hai kal subah', 'kal {n} se paise maangne hain yaad dila dena', '{n} ke yahan parso jaana hai', 'shaam ko yaad dilana {n} ko phone karna hai'],
  booking: ['{n} ne kal {h} baje ka time maanga hai', 'kal {h} baje {n} ki appointment daal do', '{n} kal {h} baje aane ko bole hain', '{n} ke liye kal {h} baje slot rakhna'],
  ready: ['{n} ka maal taiyaar hai', '{n} ka order ho gaya hai', '{n} ka order complete ho gaya'],
  newcust: ['{n} naya customer hai flat {f} mein rehta hai', 'naye customer ka naam {n} hai flat {f}'],
  address: ['{n} ka pata likh lo flat {f}', '{n} ab flat {f} mein rehte hain'],
  sale: ['aaj ki bikri {a} rahi', 'abhi {a} ka saaman bika', 'galle mein aaj {a} aaye'],
  info: ['aaj ki list sunao', 'aaj kis kis ka kaam hai', 'kitna paisa baahar pada hai', 'is hafte ki kamai batao', 'sabse zyada paisa kisne dena hai'],
};
export const BLIND_EN: Record<string, string[]> = {
  credit: ['{n} bought goods worth {a} and will pay later', 'I gave {n} {a} on credit', 'please note {n} owes {a}', 'add a debt of {a} for {n}', '{n} still has to give me {a}'],
  pay: ['{n} settled {a}', '{n} came and paid {a}', 'I received {a} from {n} today', '{n} transferred {a} to me', '{n} handed me {a}'],
  balance: ['how much has {n} not paid', 'what is due from {n}', "open {n}'s account", 'is there anything pending from {n}'],
  task: ['I should call {n} tomorrow morning', 'remind me tomorrow to collect money from {n}', "don't let me forget to call {n} tomorrow"],
  booking: ['{n} will come tomorrow at {h} pm', 'put {n} down for tomorrow at {h}', 'can you book {n} tomorrow at {h} pm'],
  ready: ['the order for {n} is complete', "{n}'s work is finished"],
  newcust: ['I have a new customer called {n}', 'new client {n} in flat {f}'],
  sale: ['I made a sale of {a}', 'sold things worth {a} today'],
  info: ['who owes money', 'how was business today', 'what appointments do I have today', 'how much is owed to me in total'],
};
export const BLIND_R: Record<string, Record<string, string[]>> = {
  bn: { credit: ['{n} {a} টাকার মাল ধারে নিল'], pay: ['{n} আমাকে {a} টাকা দিয়ে গেছে'], balance: ['{n} কত টাকা দেবে'] },
  mr: { credit: ['{n}ने {a} रुपयांची उधारी केली'], pay: ['{n}कडून {a} रुपये आले'], balance: ['{n}चं किती राहिलं आहे'] },
  te: { credit: ['{n} కి {a} రూపాయలు అప్పు పెట్టు'], pay: ['{n} నాకు {a} రూపాయలు ఇచ్చారు'], balance: ['{n} నుండి ఎంత రావాలి'] },
  ta: { credit: ['{n} {a} ரூபாய் பாக்கி வைத்தார்'], pay: ['{n} எனக்கு {a} ரூபாய் கொடுத்தார்'], balance: ['{n} எவ்வளவு கொடுக்கணும்'] },
  gu: { credit: ['{n}એ {a} રૂપિયાનું ઉધાર કર્યું'], pay: ['{n}એ મને {a} રૂપિયા આપ્યા'], balance: ['{n} કેટલા આપવાના છે'] },
  kn: { credit: ['{n} {a} ರೂಪಾಯಿ ಸಾಮಾನು ಸಾಲಕ್ಕೆ ತೆಗೆದುಕೊಂಡರು'], pay: ['{n} ನನಗೆ {a} ರೂಪಾಯಿ ಕೊಟ್ಟರು'], balance: ['{n} ಎಷ್ಟು ಬಾಕಿ ಇದ್ದಾರೆ'] },
  ml: { credit: ['{n} {a} രൂപയുടെ സാധനം കടം വാങ്ങി'], pay: ['{n} എനിക്ക് {a} രൂപ തന്നു'], balance: ['{n} എത്ര രൂപ തരണം'] },
  ur: { credit: ['{n} نے {a} روپے ادھار لیے'], pay: ['{n} نے مجھے {a} روپے دیے'], balance: ['{n} سے کتنے پیسے لینے ہیں'] },
};
