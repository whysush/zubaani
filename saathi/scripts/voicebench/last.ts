// The last unseen set, written after everything above was fixed. Scored once, when all other work was finished.
export const LAST_HI: Record<string, string[]> = {
  credit: ['{n} {a} ka maal udhaar mein le gaya', '{n} ke naam {a} likh dijiye', '{n} ne {a} baad mein dene ko kaha hai', '{n} ka khata {a} se badha do'],
  pay: ['{n} {a} de gaya hai', '{n} ki taraf se {a} aa gaye', '{n} ne aaj {a} ka payment kiya', '{n} se {a} vasool ho gaye', 'abhi {n} ne {a} cash mein diye'],
  balance: ['{n} ka udhaar kitna ho gaya hai', '{n} ko kitna dena baaki hai', 'mujhe {n} se kitna lena hai', '{n} ka hisaab kitna hai'],
  task: ['kal {n} ko call karne ka yaad dilana', 'parso {n} se milne jaana hai', '{n} ko kal paise ke liye phone karna'],
  booking: ['{n} ko kal {h} baje ka time do', 'kal {h} baje {n} ka appointment likh lo', '{n} kal {h} baje aayenge'],
  ready: ['{n} ka kaam ready ho gaya', '{n} ka order ban gaya hai'],
  newcust: ['ek nayi customer aayi hai {n} flat {f}', '{n} ko customer list mein daalo flat {f}'],
  address: ['{n} ka ghar flat {f} hai', '{n} flat number {f} mein rehti hai'],
  sale: ['aaj kul {a} ki bikri hui', 'aaj dukaan mein {a} ka dhandha hua'],
  info: ['aaj mujhe kya kya karna hai', 'is mahine kitni kamai hui', 'kis kis se paisa lena hai'],
};
export const LAST_EN: Record<string, string[]> = {
  credit: ['{n} bought things for {a} on credit', 'put {a} in the name of {n}', '{n} will pay {a} tomorrow, write it down', 'write {a} against {n}'],
  pay: ['{n} gave {a} today', 'I got {a} cash from {n}', '{n} has returned my {a}', 'payment of {a} from {n}'],
  balance: ['tell me how much {n} owes', 'does {n} have any dues', 'how much should I take from {n}'],
  task: ['remind me to phone {n} tomorrow', 'tomorrow I have to meet {n}'],
  booking: ['{n} has an appointment tomorrow at {h} pm', 'make a booking for {n} tomorrow at {h}'],
  ready: ["{n}'s order is ready now", 'I finished the work for {n}'],
  newcust: ['add {n} to my customers', 'create customer {n} flat {f}'],
  sale: ['we made {a} today', 'cash sale of {a} today'],
  info: ['what is my plan for today', 'who has to pay me', 'how much did I earn today'],
};
export const LAST_R: Record<string, Record<string, string[]>> = {
  bn: { credit: ['{n} {a} টাকা ধার নিয়েছে'], pay: ['{n} {a} টাকা শোধ করেছে'], balance: ['{n} এর কত বাকি আছে'] },
  mr: { credit: ['{n}ने {a} रुपयांचा माल उधार घेतला'], pay: ['{n}ने {a} रुपये परत केले'], balance: ['{n}ची बाकी किती आहे'] },
  te: { credit: ['{n} {a} రూపాయలు అప్పు తీసుకున్నారు'], pay: ['{n} {a} రూపాయలు కట్టారు'], balance: ['{n} బాకీ ఎంత'] },
  ta: { credit: ['{n} {a} ரூபாய் கடன் வாங்கினார்'], pay: ['{n} {a} ரூபாய் கட்டினார்'], balance: ['{n} பாக்கி எவ்வளவு'] },
  gu: { credit: ['{n} {a} રૂપિયા ઉધાર લઈ ગયા'], pay: ['{n} {a} રૂપિયા આપી ગયા'], balance: ['{n} ની બાકી કેટલી છે'] },
  kn: { credit: ['{n} {a} ರೂಪಾಯಿ ಸಾಲ ತೆಗೆದುಕೊಂಡರು'], pay: ['{n} {a} ರೂಪಾಯಿ ಕೊಟ್ಟರು'], balance: ['{n} ಬಾಕಿ ಎಷ್ಟು'] },
  ml: { credit: ['{n} {a} രൂപ കടം വാങ്ങി'], pay: ['{n} {a} രൂപ അടച്ചു'], balance: ['{n} ബാക്കി എത്ര'] },
  ur: { credit: ['{n} نے {a} روپے کا سامان ادھار لیا'], pay: ['{n} نے {a} روپے واپس کیے'], balance: ['{n} کا کتنا باقی ہے'] },
};
