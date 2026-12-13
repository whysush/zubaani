"""English spoken by the Indian voices: the American voice models mangle Indian names. Every word is written in
   Hindi letters, so a Hindi voice says English the way an Indian speaker does.
   python indian_en.py in.jsonl out.jsonl words.ts"""
import json, re, sys, zlib
W = dict(x.split(' ') for x in """add ऐड|to टू|owes ओज़|paid पेड|gave गेव|received रिसीव्ड|from फ्रॉम|got गॉट|didn't डिडंट|pay पे|what's व्हाट्स|today टुडे|today's टुडेज़|summary समरी|who हू|me मी|money मनी|how हाउ|much मच|does डज़|owe ओ|remind रिमाइंड|call कॉल|at ऐट|what व्हाट|can कैन|you यू|do डू|is इज़|owed ओड|in इन|total टोटल|did डिड|i आई|sell सेल|sold सोल्ड|for फॉर|made मेड|earned अर्न्ड|send सेंड|reminder रिमाइंडर|number नंबर|transport ट्रांसपोर्ट|many मेनी|customers कस्टमर्स|have हैव|a अ|plumber प्लंबर|create क्रिएट|the द|electricity इलेक्ट्रिसिटी|bill बिल|rice राइस|shopping शॉपिंग|list लिस्ट|start स्टार्ट|daily डेली|plan प्लान|rupees रुपीज़|order ऑर्डर|ready रेडी|picked पिक्ड|up अप|came केम|come कम|no नो|show शो|which व्हिच|orders ऑर्डर्स|are आर|pending पेंडिंग|book बुक|appointment अपॉइंटमेंट|tomorrow टुमॉरो|move मूव|friday फ्राइडे|pm पीएम|put पुट|new न्यू|account अकाउंट|took टुक|goods गुड्स|on ऑन|credit क्रेडिट|will विल|later लेटर|write राइट|note नोट|bought बॉट|give गिव|of ऑफ|charge चार्ज|has हैज़|more मोर|cleared क्लियर्ड|returned रिटर्न्ड|cash कैश|sent सेंट|gpay जीपे|payment पेमेंट|collected कलेक्टेड|just जस्ट|balance बैलेंस|should शुड|collect कलेक्ट|tell टेल|meet मीट|morning मॉर्निंग|evening ईवनिंग|coming कमिंग|schedule शेड्यूल|an ऐन|saturday सैटरडे|mark मार्क|as ऐज़|done डन|customer कस्टमर|flat फ्लैट|sale सेल|not नॉट|yet येट|most मोस्ट|amount अमाउंट|my माय|earn अर्न|this दिस|week वीक|payments पेमेंट्स|left लेफ्ट|please प्लीज़|next नेक्स्ट|tab टैब|back बैक|given गिवन|online ऑनलाइन|check चेक|anything एनीथिंग|need नीड|about अबाउट|wants वॉन्ट्स|fix फिक्स|with विद|we वी|tasks टास्क्स|sales सेल्स|worth वर्थ|and एंड|debt डेट|still स्टिल|settled सेटल्ड|transferred ट्रांसफर्ड|handed हैंडेड|due ड्यू|open ओपन|there देयर|don't डोंट|let लेट|forget फॉरगेट|down डाउन|complete कंप्लीट|work वर्क|finished फिनिश्ड|called कॉल्ड|client क्लाइंट|things थिंग्स|was वॉज़|business बिज़नेस|appointments अपॉइंटमेंट्स|name नेम|it इट|against अगेंस्ट|any ऐनी|dues ड्यूज़|take टेक|phone फोन|make मेक|booking बुकिंग|now नाउ|address एड्रेस|all ऑल|by बाय|change चेंज|completed कंप्लीटेड|everyone एवरीवन|message मैसेज|monday मंडे|o'clock ओक्लॉक|old ओल्ड|pickup पिकअप|set सेट|slot स्लॉट|stays स्टेज़|stuff स्टफ|udhaar उधार|upi यूपीआई""".split('|'))
ONES = 'ज़ीरो वन टू थ्री फोर फाइव सिक्स सेवन एट नाइन टेन इलेवन ट्वेल्व थर्टीन फोर्टीन फिफ्टीन सिक्सटीन सेवेंटीन एटीन नाइनटीन'.split()
TENS = '_ _ ट्वेंटी थर्टी फोर्टी फिफ्टी सिक्सटी सेवेंटी एटी नाइंटी'.split()
def num(n):
    if n < 20: return ONES[n]
    if n < 100: return TENS[n // 10] + (' ' + ONES[n % 10] if n % 10 else '')
    if n < 1000: return ONES[n // 100] + ' हंड्रेड' + (' ' + num(n % 100) if n % 100 else '')
    return num(n // 1000) + ' थाउज़ेंड' + (' ' + num(n % 1000) if n % 1000 else '')
src = open(sys.argv[3]).read()
NAMES = {a.lower(): b for a, b in re.findall(r"'([A-Z][a-z]+) ([ऀ-ॿ]+)(?: [mf])?'", src)}
VOICES = ['hi_IN-pratham-medium', 'hi_IN-priyamvada-medium', 'hi_IN-rohan-medium']
lost, out = {}, []
def word(w):
    if w.isdigit(): return num(int(w))
    if w in W: return W[w]
    if w in NAMES: return NAMES[w]
    if w.endswith("'s") and w[:-2] in NAMES: return NAMES[w[:-2]] + 'ज़'
    lost[w] = lost.get(w, 0) + 1
for l in open(sys.argv[1]):
    c = json.loads(l)
    if c['lang'] != 'en': continue
    s = [[word(w) for w in re.findall(r"[a-z]+(?:'[a-z]+)?|\d+", x.lower())] for x in c['speak']]
    if any(None in x for x in s): continue
    c.update(id='n' + c['id'], voice=VOICES[zlib.crc32(c['id'].encode()) % 3], spk=0, speak=[' '.join(x) for x in s], text=c['speak'])
    out.append(c)
open(sys.argv[2], 'w').write(''.join(json.dumps(c, ensure_ascii=False) + '\n' for c in out))
print(sys.argv[1], len(out), 'lost:', lost)
