# Zubaani (ज़ुबानी) — voice khata for kirana shops

Built-in voice typing in 12 languages. Compatible with Wispr Flow.

Kirana credit has always run on *zubaani hisaab*: accounts kept by word of mouth.
Zubaani keeps that habit and turns it into a reliable record. The shopkeeper says
one sentence in **any of 12 languages**, hears it read back, says "yes", and it is saved.

**Try it:** https://whysush.github.io/zubaani/ (works offline after the first visit)

**Run it:** `docker compose up --build`, then open http://localhost:3000. No keys and no `.env` are needed.

> "Ramesh ke khaate mein Maaza ke 20 rupaye add kar do"
> → **Kaunse Ramesh?** → *Ramesh Verma (604)* → **"Ramesh Verma, 604 — ₹20 udhaar — Maaza. Sahi hai?"** → "haan" → **Ho gaya** (Undo for 10 s)

## Languages

| | | | |
|---|---|---|---|
| हिन्दी / Hinglish | English | বাংলা Bengali | मराठी Marathi |
| తెలుగు Telugu | தமிழ் Tamil | ગુજરાતી Gujarati | اردو Urdu (right to left) |
| ಕನ್ನಡ Kannada | ଓଡ଼ିଆ Odia | മലയാളം Malayalam | ਪੰਜਾਬੀ Punjabi |

- **The app is in English, with your language in brackets**: "Accounts (Khata)". Choose the language in Settings. It sets
  the mic, the voice (replies are spoken in your language) and the text in brackets. Text in another
  supported script is still understood and answered in its own language. Roman spelling ("Pappu khatalo 50 rupayalu
  rayi") works for the chosen language, and Hinglish and English always work. Roman spelling covers common words only;
  Urdu is understood in Urdu script.
- **Names match across scripts.** రమేష్, রমেশ, ரமேஷ் and رمیش all find "Ramesh". Where a script cannot tell two names
  apart (Tamil p/b, Urdu short vowels), the app asks.
- **Two people are never mixed up.** If a name fits more than one customer ("Ramesh ji"), the app asks which one and
  shows each address; nothing is saved until one is chosen and the read-back is confirmed. A building, street or landmark
  works too ("Kirana Gali wale Ramesh"), as does a flat number. People with the same full name are read back with their
  address. If only a place is said, the app suggests or lists the people there and asks. English words spelled in another
  script ("స్టేషన్" for "Station") may not match a place; the app then asks again instead of guessing.
- **Number words come from Unicode CLDR** (`src/core/lang/rbnf-rules.ts`), not from a hand-typed list. Tests read back
  every number from 1 to 9,999, and samples up to 1.25 crore, in the 10 languages added to Hindi and English.
  One exception: Bengali "নয়" on its own also means "not", so it is never taken as 9 ("নয় টাকা" is ₹9).

**Known limits**
- The vocabulary and app text for the 10 new languages have **not been checked by native speakers**. Please have a
  native speaker review each language before shops rely on it. Both are plain text: `src/core/lang/packs.ts` (words
  understood) and `src/core/lang/messages.ts` (app text).
- **Speech recognition makes mistakes**, above all in Malayalam (see **Voice**). The read-back is there to catch them:
  always check the name and the amount before saying yes.
- Assamese is not supported: CLDR has no number words to check it against, so the app says so instead of guessing.

## Who took money from whom

| Say | Meaning | What they owe |
|---|---|---|
| "Ramesh **se** 120 le liya", "took 120 **from** Ramesh" | You received it: saved as a payment | −120 |
| "Ramesh **ne** 120 le liya", "Ramesh took 120" | Ramesh took it | +120 |
| "Ramesh ne **mujhse** / **dukaan se** 120 liye" | Ramesh took it from you | +120 |
| "Ramesh se 120 **nahi** liya", "abhi tak nahi mile" | It has not happened | No change |
| "Ramesh se 120 **lene hain**" | A plan | No change (a to-do) |
| "Ramesh se 120", "… le lo", "… udhaar liya" | Unclear | Asks "Add, or take it off?" |

The same rules cover the other languages (`src/core/direction.ts`, `packs.ts`), but with fewer phrasings, and they need
a native speaker's review.

## Taking money off

"Ramesh ji ke khate se 120 hatado" lowers what Ramesh owes. So do "hata do", "kam karo", "ghatao", "nikal do", "maaf karo",
"remove", "deduct", "minus" and the matching words in the other languages (`src/core/direction.ts`, `packs.ts`).

- The read-back says what will be owed afterwards. The history shows "Taken off", not "Payment".
- It never takes off more than is owed, and it does not work on a locked phone.
- "mat hatao", or adding and removing in one entry ("120 hatake 100 likho"), saves nothing.
- If an instruction looks unknown ("50 xyzdo", "zap 50 from Ramesh"), the app asks **"Add, or take it off?"**.
  This catches common sentence patterns, not every possible word, so always check the read-back.
- "hatado" on its own, or "pichhli entry hatado", offers to undo the last entry.

## To-do list

Type in the To-do page, where **any** sentence is saved at once (with Undo) and never touches the accounts, or speak
anywhere in the app, where it is read back first.

| Say or type | What happens |
|---|---|
| "call the electrician tomorrow at 5", "2 ghante baad Raju ko call karna hai", "రేపు కరెంట్ బిల్లు కట్టాలి" | A to-do with its date and time |
| "every Monday order rice", "roz subah 8 baje dukaan kholna hai" | Repeats; ticking it moves it to the next date |
| "urgent: fix the freezer" | Marked urgent, at the top of its group |
| "kal Ramesh se 500 lene hain", "Pappu will pay 500 on Friday" | **A to-do, never an entry**: it has not happened yet |
| "buy milk, eggs and bread", "need 5 kg rice" | Three items, and one, on the order list |
| "what do I have to do today", "call Raju done", "move call Raju to Friday", "delete call Raju" | Reads the list, or completes, moves or removes one (asks first, and asks which one if several fit) |
| Anything the app cannot place | One tap saves it as a to-do |
| "check stock every 2 days", "har somvaar aur guruvaar …", "every weekday", "every day except Sunday" | Flexible repeats |
| "call Raju tomorrow #supplier" | Adds a tag to filter by |
| "show overdue tasks", "what calls do I have", "kisse paise lene hain", "Pappu ke kaam dikhao" | Reads only those |
| "rename … to …", "add a note to …: …", "make … urgent", "snooze … for 1 hour", "reopen …", "mark all done", "clear completed" | Changes the list, after a yes |

**On the To-do page:** paste several lines to add several to-dos; filter by calls, money to collect, deliveries or #tag;
and search (from 6 to-dos). Tap a to-do for quick dates, "every N" and weekdays. **More options** has a checklist, notes,
tags and a customer link (up to 300 customers). Each customer's page lists their own to-dos.

- **Collecting money:** a plan such as "kal Pappu se 500 lene hain" gets a **Record payment** button. It opens the usual
  read-back and saves only after a yes, which also ticks the to-do. If you correct the amount or the customer, the to-do
  stays open. Undoing the payment reopens it (except for a repeating to-do). Outside English and Hindi, the button appears only
  for "collect from" sentences.
- **Snoozing** a repeating to-do moves only that one time.
- **Due alerts:** the website shows a banner with a beep when a to-do with a time is due. System notifications are
  optional (Settings). Both need the site to be open, and browsers may delay them in background tabs. Nothing rings
  when it is closed; only the Android app can do that.

Weekday ranges, "except Sunday", "every other day" and the editing commands are for English and Hinglish. The other
languages understand "every 2 days" in common forms. Anything can also be set by tapping the to-do.

There is no AI model behind this: it is a set of rules. Any sentence can be saved, but dates, names and repeats are only
picked out in forms the rules know. They are broadest in English and Hinglish. The other languages understand duties,
the common future tense, today/tomorrow and the main words for "every" and "after", and need a native speaker's review.
Tap a to-do to correct it.

## Run it

```bash
docker compose up --build
# open http://localhost:3000
```

No keys or `.env` are needed. For development: `npm install && npm run dev` (port 3000). See **Tests** below.

## Voice

**Hold the mic while you speak:** everything is recorded, pauses included, until you let go (up to 60 seconds). Or **tap it**:
it stops by itself after a pause, or when you tap again.
What turns your speech into text, in this order:

1. **The built-in models**, once downloaded (Settings, or the card that appears when you tap the mic in Firefox). They
   run on your device, in Chrome and Firefox alike, and work offline. **Your voice is not sent anywhere.**
2. **The browser's own recognition** (Chrome, Edge and others). It may send the sound to the browser's maker.
3. **The Wispr Flow API**, only on our own server with `WISPR_API_KEY` set.

On a laptop, the mic offers the built-in model first. If you close that card or the download fails, the browser's own
recognition is used. Phones start with the browser's, and the built-in model is offered if it hears nothing.

- **The browser's recognition has the microphone to itself**, so there is no level meter. On Android, usually only one
  part of the browser can use the microphone, and a meter left the recogniser with silence. This is tested with a
  stand-in for Android's recogniser, not on a real phone.
- **The built-in model gets its sound from `MediaRecorder`, never from live Web Audio.** In Chrome, Web Audio lost about
  half of a sentence, and the model then heard little or nothing. Noise filters and automatic volume are off.
- Firefox hands over a recording by size, so nothing arrives while a room is quiet. There, Web Audio is used only for the
  level and for noticing a pause; the words still come from the recording.

The Android app uses the phone's recogniser. Without any of these, the mic offers the download.

| Built-in model | Languages | Download |
|---|---|---|
| [AI4Bharat IndicConformer](https://huggingface.co/OpenVoiceOS) (MIT) | 11 Indian languages, one model each | 138 MB each |
| [NVIDIA NeMo Conformer](https://huggingface.co/csukuangfj/sherpa-onnx-nemo-ctc-en-conformer-medium) (Apache-2.0) | English | 68 MB |

- **Hindi and English are understood together**, whichever is chosen in Settings. Both models listen, and the surer one
  is used. Each model only knows its own language: on 25 real recordings of each, the Hindi model got 16.5% of words
  wrong in Hindi but 102% in Indian English, and the English one 3.4% in Indian English but 106% in Hindi. Choosing the
  surer model picked the right language for all 50. Both together are a 205 MB download. One sentence that mixes the two
  is written by only one of them. (Recordings: `En1gma02/indian_accent_english` and `TheAIchemist13/hindi_asr_dataset` on
  Hugging Face. They are clear recordings, not shops.)
- Each download is pinned to one version, checked against its SHA-256, and kept in the browser's cache. If it stops, it
  carries on from where it was. A damaged file is deleted, and if the browser clears part of one, the app offers it again.
- `sw.js` and `server.mjs` add two headers (COOP and COEP) that let the models use up to 4 processor threads. On GitHub
  Pages they apply from the second visit; until then the models use one thread.

**Accuracy**, as the share of words wrong. Measured in Python on 15 recordings per language from Google's FLEURS
(CC-BY 4.0), which is clear, read speech:

| hi | bn | mr | te | ta | gu | ur | kn | or | ml | pa | en |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 14% | 17% | 19% | 26% | 29% | 21% | 21% | 17% | 25% | **41%** | 17% | 8% |

- Whisper small, the larger of the two Whisper models tried, got 56% wrong in Hindi and 136% in Telugu, so it is not used.
- The app's own code gave exactly the same text as Python for 25 of 36 clips (3 per language). The others differed
  slightly, in both directions.
- 72 spoken shop sentences (48 Hindi, 24 English; made by a speech synthesiser in three voices): 62 gave the right
  result, 10 (all English, mostly names heard wrongly) made the app ask again, and none gave a wrong entry.
- **Not measured:** real shopkeepers, noisy shops, mixed Hindi and English in real voices, and phones.

**Speed** on a 12-core laptop: 4 seconds of Hindi take 2.4 s in Chrome and 1.4 s in Firefox on one thread, or 0.7 s and
0.5 s on four. English takes under 0.2 s.

### Reading aloud

Robotic voices (eSpeak and similar) are never used. The app uses:

1. The **natural voice**, if you have downloaded it in Settings: [Supertonic 3](https://huggingface.co/Supertone/supertonic-3),
   Hindi and English only, 398 MB, best on a laptop. It starts 1.4 to 4 seconds after the card appears.
   Its OpenRAIL-M licence has use restrictions; please read them.
2. A good voice already on the device.
3. Otherwise, a soft chime. The card always shows the words.

Numbers are turned into words before the natural voice reads them, because it garbles digits. In tests, 60 of 60 Hindi
amounts were still right when its speech was turned back into text (20 amounts, 3 voices).

### Wispr Flow (optional)

Zubaani works with Wispr Flow. Click the text box and dictate: Flow inserts the whole sentence at once, which typing never
does, so Zubaani sends it by itself after a short pause (this can be turned off). After a read-back, the box is selected
again, so you can also dictate "haan" or "nahi, 70". **Settings → Wispr Flow dictionary** copies the shop's names and
products for Flow. If `WISPR_API_KEY` is set on the server, it can also turn recorded speech into text; without the key,
nothing changes.

## Opening accounts

"Mishra ji ka naya khata kholo, A-504 Florence building, aur unke 300 likho" opens the account with its address and the
first entry, after one read-back. If a similar account exists, the app asks whether it is the same person. Command words
("open", "new", "unka", "his") never become names. "Pappu ka khata kholo" shows Pappu's account if there is one.

## Paying back

| Say | Meaning |
|---|---|
| "Sharma ji ne 150 **lauta diye** / **wapas kar diye**" | Payment of 150 |
| "**Udhaari chuka di**", "**pura** chuka diya" | Everything they owe, after the read-back |
| "**Aadha** udhaar chuka diya" | Half of what they owe, worked out and read back |
| "Udhaari **nahi** chukayi" | Nothing is saved |

If you say a whole new sentence in the middle of a question ("nahi" … "Sharma ji ne 60 lauta diye"), it replaces the
pending entry. It is never mixed with the earlier person or direction.

## Repeat deliveries

**Accounts → Deliveries** groups repeat deliveries by item (water cans, milk …). It shows who gets each item, where, how
much, how often and whether it is due today. Tick each one when it is delivered; ticks start afresh every day. You can
add, edit, pause or remove deliveries there, or by voice:

| Say | What happens |
|---|---|
| "Anil ko roz 2 litre doodh dena hai", "Pappu ko har somvaar aur guruvaar 2 paani ke can dena hai" | Starts it, or changes the one they have |
| "Paani ka can kisko dena hai", "Aaj doodh kisko dena hai" | Lists them, and opens the page |
| "Anil ki doodh ki delivery ho gayi", "Aaj ki sab delivery ho gayi" | Ticks it, or everything due today |
| "Anil ka doodh 1 se 5 December tak band karo", "… phir se shuru karo" | Pauses it, or starts it again |
| "Anil ki doodh ki delivery band karo", "… hamesha ke liye band karo" | Stops it for good |

- **Deliveries never change what a customer owes.** "Anil ko doodh diya" is still a credit entry.
- If a customer has several, the app asks which one. A locked phone can only add a new one, which then waits in Review.
- With a clock time ("roz shaam 6 baje"), it is saved as a repeating to-do, so that its alert works. It is also listed on
  the Deliveries page, but the delivery voice commands that tick, pause, stop or restart apply only to the others.
- Starting a delivery is tested in all 12 languages. The other commands are tested mainly in Hindi and Hinglish.

## What works (from the spec)

| Area | Status |
|---|---|
| Phone switcher: lock screen (notification + mic), other app (floating 64 px bubble), Zubaani app | ✅ |
| Tabs: Khata (sorted by balance), Customer detail (history, WhatsApp share), Kaam, Review, Settings | ✅ |
| Hold to talk: beep, vibration, red pulsing ring, level meter, < 0.6 s hint, 15 s cap | ✅ |
| Intents: add_credit, record_payment, settle_balance, get_balance, share_statement, add_to_order_list, add_reminder, add_delivery, pause_subscription, undo_last | ✅ |
| Read-back on a big card + aloud (browser Hindi voice, amounts as Hindi words) | ✅ |
| Confirm: haan / theek hai / yes saves, "nahi" asks what's wrong, "nahi, 70" fixes the amount, silence saves nothing, 10 s Undo. **Only a reply that is entirely a yes saves**: "theek nahi hai", "haan 70" and a name do not | ✅ |
| Replies in the language that was spoken | ✅ |
| Ambiguous customer chips, unknown customer → create, fuzzy match with accents (0.85 / 0.70) | ✅ |
| Hinglish numbers: dedh sau, saade teen sau, paune do hazaar, fifty; saat/saath and fifteen/fifty read back with digits | ✅ |
| Large amount (≥ ₹2,000 or > 3× largest entry) asks twice | ✅ |
| Unknown item → "kaunsa saaman, kitne ka?" → saved as a learned word | ✅ |
| Two failures in a row → type box + quick form | ✅ |
| Example sentences, each with a Try button, in a small list that scrolls: beside the phone on a desktop, in Settings on a phone | ✅ |
| A script with no language pack → says so politely | ✅ |
| Two tasks in one sentence → "Do kaam samjhe", confirmed one by one | ✅ |
| Locked phone: adding only; locked entries go to Review | ✅ |
| Offline → "Net aate hi poochungi", asked again when back online | ✅ |
| Address: flat or house number (like A-204), building, street/area, landmark; all optional, editable and searchable (typing "flat" lists everyone with one) | ✅ |
| Udhaar and Jama forms on each customer's page, both with a Reason / item box; the reason is also kept when spoken | ✅ |
| Append-only ledger: undo = reversal entry, clear = settlement entry | ✅ |

## Android app

> Version 1.1.0 in `release/` was built before the "hatado" and "Ramesh se le liya" fixes (**it still adds instead of subtracting**), the fix for तेईस (23, **read as 30**), repayment slang, account opening, repeat deliveries, the to-do list, the English-first text and the black-and-white design.
> Rebuild it to include them.

A Capacitor app around the same web code, with native Java for what a web page cannot do
(`android/app/src/main/java/io/github/whysush/zubaani/`):

| Feature | How |
|---|---|
| Speech in and out | Android's `SpeechRecognizer` and `TextToSpeech`, in the chosen language |
| Mic on the lock screen | A notification opens `LockActivity`, the only screen allowed over the lock. It never draws accounts and can only add; entries go to Review. Off by default |
| Floating bubble | `BubbleService`: tap to speak, drag to move. Off by default |
| Reminders | Ring with the app closed, and are scheduled again after a restart. They can be a few minutes late unless "Alarms & reminders" is allowed for the app |
| Backup | Share the book as a file; restore it from Settings. Android's cloud backup is off, because the book holds other people's debts |

Reminder text, which may include a customer's name, can appear on the lock screen. To hide it, turn off sensitive
notifications in Android's settings. Accounts and the lock screen's balance setting are not affected.

**Build:** needs JDK 21 and Android SDK 35.

```bash
scripts/android.sh assembleDebug                     # test build
scripts/android.sh lintRelease assembleRelease bundleRelease
```

Set `ZUBAANI_JAVA_HOME` if JDK 21 is not in `~/.jdks/temurin-21`. Release builds are signed with the key described in
`~/.zubaani-signing/key.properties` (or `ZUBAANI_KEY_PROPERTIES`). **Back that folder up privately and never commit it:**
without the key, installed apps can never be updated. The app works on Android 6 and later (tested on Android 14).

## Where the data lives

Only on the device (browser storage, or the app's private storage). There is no account and no sync: the website and the
Android app keep separate books, and uninstalling the app or clearing browser data **deletes the book**. Use
**Settings → Back up** regularly. With the built-in voice, sound stays on the
device. Otherwise the browser or phone may send it to its own provider.

## Tests

```bash
npm test                # unit, all languages, regressions, random conversations, storage, server (run "npm run build" first)
npm run test:e2e        # the production build in real Chrome, phone and desktop
npm run test:mic        # Chrome's real microphone code and the real Hindi model (138 MB): run this after any mic change
npm run test:voice      # the built-in voice in real Chrome and Firefox (downloads about 140 MB or more for each;
                        # set FIREFOX=/path/to/firefox if your Firefox is a snap)
npm run bench           # speed
ADB_SERIAL=emulator-5580 node tests/e2e/android.mjs   # the debug app on an emulator (it sets a PIN: never use a real phone)
```

| File | What it checks |
|---|---|
| `src/core/core.test.ts` | Every example in the spec |
| `tests/regression.test.ts` | Bugs found in the first version, and close relatives |
| `tests/languages.test.ts` | Ten shop situations in each of 10 languages, down to the amount saved; number words; yes and no; names |
| `tests/todo.test.ts` | Over 110 to-do checks; plans never become money, and real entries (also by Ramesh, Patel, Durga and Yadav) never become to-dos |
| `tests/received.test.ts` | Who took money from whom ("se" or "ne"), in every language |
| `tests/remove.test.ts` | "hatado" and similar in every language: always takes off, from the right customer only |
| `tests/todo2.test.ts` | Flexible repeats, tags, filters, edits by voice, snoozing and collecting money |
| `tests/people.test.ts` | Same names, same flats, places, payment reasons and search |
| `tests/account.test.ts`, `tests/slang.test.ts` | Opening accounts; repayment slang, full and half |
| `tests/speech.test.ts` | What speech recognition writes: every Hindi number from 0 to 99 in its common spellings, English words in Hindi letters, and whole sentences in the middle of a question |
| `tests/voice.test.ts` | Sound features (compared with Python), when listening stops, which voices may be used, numbers as words |
| `tests/deliveries.test.ts` | Repeat deliveries: voice commands, due dates, locked phones, and money sentences that must stay money |
| `tests/fuzz.test.ts` | 24,000 random conversations: money is saved only by a clear yes to a card showing that exact amount |
| `tests/store.test.ts` | Damaged data, full storage, backup, statements that add up, and a server that survives bad requests |
| `tests/e2e/` | The real app in Chrome and on Android |

## How it works

```
Mic ─────────────┐
Typing or Wispr ─┼─► interpret() ─► engine.step() ─► read-back card + voice ─► "haan" ─► effects ─► store (localStorage)
"Try these" ─────┘   any language →  state machine                                       append-only ledger
```

- **No LLM is needed.** `src/core/lang/front.ts` detects the language and rewrites the sentence, word by word, into
  canonical Hinglish; names, items and reminders keep their original words. `src/core/interpret.ts`, a rule-based
  interpreter, then works the same way for every language. Customers, amounts and dates
  are always worked out by code, never guessed:
  - `numbers.ts`: Hindi, English and digits mixed, Devanagari too; amounts to Hindi words for speech
  - `match.ts`: accent folding (sh→s, w→v, z→j, ph→f, aspiration, long vowels, "ji"/"wale") + fuzzy scores; flats exact
  - `when.ts`: aaj / kal / parso / agle Somvaar / shaam 6 baje tak / 21 se 24 November
- `src/core/engine.ts` is a pure state machine (clarify → read back → confirm → save). It returns effects
  and never writes data itself, which makes it easy to test.

```
src/core/        text, numbers, match, when, interpret, engine, ledger, seed
src/core/lang/   languages, vocabulary, number words, messages, dates
src/voice/       mic, built-in speech models (in a worker), voices, Android bridge, optional Wispr API
src/ui/, App.tsx screens; on a desktop they are shown in a demo phone next to "Try these"
android/         the Android app
server/          zero-dependency Node server (static files + optional Wispr API proxy)
public/          icon, manifest, service worker
```

## Licences

The speech models and runtime are listed in `public/licences.txt`. The models are not in this repository: the browser
downloads them from Hugging Face. The runtime is [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (MIT).

## Fonts

[Anek](https://github.com/EkType/Anek) and Noto Sans Arabic (for Urdu), both under the SIL Open Font License 1.1, served
from the site itself. A script's font is downloaded only when it is needed.
