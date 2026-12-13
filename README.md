# Zubaani (ज़ुबानी): a voice assistant for tiffin businesses

Say what changed, in Hindi, Hinglish or English. Zubaani shows what it will change, and after a "haan" the plan, the
kitchen count, the orders and the dues all follow.

**Live app:** https://whysush.github.io/zubaani/ · **Its code and guide:** [`saathi/`](saathi/README.md)

> "Neha kal se paanch din bahar hai, tiffin pause kar do"
> → **Pause Neha's lunch for 5 days? Lunch to cook tomorrow: 5 → 4. Not charged: ₹500** → *"haan"* → **Saved**

**The rest of this page describes the earlier khata app** for shops, in `src/`. The tiffin app is built on its engine.

**Docs:** [Audit against the backlog](docs/AUDIT.md) · [Architecture](docs/ARCHITECTURE.md) · [Privacy](docs/PRIVACY.md) ·
[Evaluation](docs/EVALUATION.md) · [Field test plan](docs/FIELD_TEST.md)

> "Ramesh ke khaate mein Maaza ke 20 rupaye add kar do"
> → **Which Ramesh?** → *Ramesh Verma*
> → **"Ramesh Verma, 604 — ₹20 credit — Maaza. Correct?"** → *"haan"* → **Saved** (Undo for 10 seconds)

## Run it with Docker

**You need** [Docker](https://docs.docker.com/get-docker/) with Docker Compose, Git, and an internet connection for the
first build. **No API keys and no `.env` file are needed.**

**1. Get the code**

```bash
git clone https://github.com/whysush/zubaani.git
cd zubaani
```

**2. Build and start it**

```bash
docker compose up --build
```

Wait for `Zubaani running on http://localhost:3000`.

**3. Open http://localhost:3000**

The app opens with demo customers. Type `Pappu ke 50 likho` in the box at the bottom, press Enter, then choose **Yes**.
For more examples, use **Try these** (beside the phone on a computer, in Settings on a phone).

**4. Stop it:** press `Ctrl + C`, then run:

```bash
docker compose down
```

| To do this | Run |
|---|---|
| Run it in the background | `docker compose up --build -d` |
| See the logs | `docker compose logs -f` |
| Check that it is running | `docker compose ps` |
| Update to the latest code | `git pull && docker compose up --build -d` |

**If something goes wrong**
- **Port 3000 is already in use:** in `docker-compose.yml`, change `"3000:3000"` to `"3001:3000"`, then open
  http://localhost:3001.
- **"Permission denied" on Linux:** put `sudo` before `docker`.
- **"Cannot connect to the Docker daemon":** start Docker Desktop, or on Linux run `sudo systemctl start docker`.
- **The mic does not work from another device:** browsers allow the mic only on `localhost` or HTTPS. Use the live app.

**Optional setting:** `WISPR_API_KEY` turns on the Wispr Flow API. Copy `.env.example` to `.env` and put your key in it.
Without a key, leave `.env` out; everything else works.

## Run it without Docker

You need Node.js 22.

```bash
npm ci
npm run build
npm start        # http://localhost:3000
```

For development, use `npm run dev`.

## What it does

| Say | What happens |
|---|---|
| "Ramesh Verma ke khate mein 200 add karo" | Adds ₹200 to what they owe |
| "Ramesh ji ke khate se 120 hatao" | Takes ₹120 off |
| "Ramesh **se** 120 le liya" | You received ₹120, so they owe less |
| "Sharma ji ne dedh sau lauta diye" | Records a payment of ₹150 |
| "Ramesh Verma ne aadha udhaar chuka diya" | Works out half of what they owe, and reads it back |
| "Mishra ji ka naya khata kholo, A-504 Florence building" | Opens an account with its address |
| "Anil ko roz 2 litre doodh dena hai" | Starts a repeat delivery |
| "Paani ka can kisko dena hai" | Lists who gets water cans, and how often |
| "Kal subah 9 baje supplier ko call karna" | Adds a to-do |
| "Ramesh Verma ne UPI se 200 diye" | Records a payment, and that it came by UPI |
| "Ramesh Verma ki is hafte ki entries", "… ne pichle mahine kitna liya" | Lists that period's entries, with totals |
| "Ramesh Verma ko UPI link bhejo" | After a yes, sends a UPI payment link for what they owe; the khata does not change |
| "Pappu ko Golu bhi kehte hain" | Remembers a nickname, after a yes; "Golu ke 50 likho" then finds Pappu |
| "Anil ko aaj doodh nahi diya", "Anil ka doodh ka bill banao" | Marks today skipped; makes the month's bill from the days delivered |
| "Raju se 20 packet doodh liye 600 mein" | Records stock bought, outside every customer's khata |
| "Kya mangana hai" | Lists items due for restocking, going by past purchases |
| "Aaj ka hisaab", "kal ka hisaab" | The day: credit given, money in by cash and UPI, what is still owed, deliveries, restocking and to-dos |
| "Vasooli list", "kisse kitna lena hai" | Who owes, and for how long; opens the Collect page |

- **Nothing is saved without a clear yes** to a card showing the name and the exact amount. The exception is text typed
  into the to-do box, which saves straight away and never touches money.
- **Two people are never mixed up.** If a name fits several customers, the app asks which one and shows their addresses.
- **The book is append-only.** Undo adds a reversal; entries are never erased.
- **Deliveries never change what a customer owes.** They are grouped by item, with a tick for each one delivered today.
- **A locked phone can only add.** By default it never shows balances. The website shows this as a lock-screen demo.
- **Data stays in the browser.** There is no account or sync, and clearing the browser's data deletes the book. Use
  **Settings → Back up**, optionally with a password.
- **Settings → App PIN** protects backups, exports, restoring, erasing and payment settings, with an optional
  fingerprint and a lock when the app opens. **Settings → Activity** logs exports, shares, backups and settings changes.
  The PIN does not encrypt the book in the browser: see [Privacy](docs/PRIVACY.md).
- **Exports:** a spreadsheet (CSV) and a printable statement (save as PDF), for any customer and dates; their totals are
  the same as the app's.
- **Collect** (on the Accounts page): everybody who owes, the longest owed first, with WhatsApp reminders after one
  preview. A browser opens one chat per tap, so each reminder is one tap; with a customer's phone number it opens their
  own chat. The Accounts page also shows today's credit and money in.
- **WhatsApp and UPI buttons at the top of every customer's page.** UPI shows a QR code the customer can scan at the
  counter (and printed statements carry one); neither changes the khata until the payment is recorded.
- **Stock:** the To-do page shows purchases, suppliers, and when items usually run out, with the evidence; nothing is
  ordered without a tap. Suggestions need at least three purchases of an item.

**Languages:** Hindi and Hinglish, English, Bengali, Marathi, Telugu, Tamil, Gujarati, Urdu, Kannada, Odia, Malayalam and
Punjabi. The app is in English, with the chosen language in brackets.

## Voice

**Hold the mic while you speak**, and let go when you finish (up to 60 seconds). Or **tap it**, and it stops after a pause.

- **Built-in models** run in the browser, work offline once downloaded, and keep your voice on your device. Hindi and
  English come together (about 205 MB) and are both understood, whichever is chosen: both models listen, and the surer
  one is used. Each of the other languages is 138 MB. A laptop offers the download on the first tap; on a phone, it is
  in **Settings**.
- **Without them**, the app uses the browser's own recognition where there is one. It may send the sound to the
  browser's maker.
- **Compatible with Wispr Flow:** click the text box and dictate. This is optional.
- **Replies are read aloud** by a good voice on the device, or by an optional natural voice (Hindi and English, 398 MB).
  Otherwise a chime plays. Robotic voices are never used.

**Accuracy** (details in [Evaluation](docs/EVALUATION.md)). On 25 clear recordings in each language, 16.5% of Hindi words and 3.4% of Indian English words were wrong.
The right language was chosen for all 50. On 15 clear recordings in each of the other languages, 17% to 29% of words were
wrong, and 41% in Malayalam. Native speakers have not yet checked the 10 languages other
than Hindi and English.

**Whole sentences, offline** (13 December 2026). 642 recordings of sentences that were written separately and kept sealed
until the end were scored once: 10 languages, computer-made Indian voices, with simulated shop noise, echo and phone sound.
The right card came up for **79.1%**, up from 65.7% with the version before, on the same recordings.

| Recordings | Before | Now |
|---|---|---|
| Hindi (252) | 71.4% | 82.5% |
| Indian English (246) | 56.9% | 77.2% |
| Eight regional languages (144) | 70.8% | 76.4% |
| Wording never used in training (536) | 64.2% | 78.9% |

A harder test, the same day: 200 new Hindi sentences written separately, half of them deliberately tricky (wishes, corrections
half-way, part payments, talk that is no entry). Heard offline and scored once, **72.5%** were understood rightly, up from 46.5%
with the version before. Typed: 75.5%, up from 51%. What they showed has since been worked on, so these are no longer unseen.
All recordings here are computer-made voices, and no shopkeeper has checked the sentences.

For 82 of the 642 (13%), the app offered a wrong card. Nothing is saved until you say yes, so **always check the name and
the amount first**. The weakest parts are new customers' names, cash sales in Hindi, and Malayalam (9 of 18). The sentences
were written by AI and the voices are computer-made: a test with real people in real shops is still to be done.

## How it works

```
Mic ─────────────┐
Typing or Wispr ─┼─► interpret() ─► engine.step() ─► card + voice ─► "haan" ─► effects ─► store (browser storage)
"Try these" ─────┘   any language    state machine                               append-only ledger
```

**No LLM is needed.** The sentence is rewritten word by word into common Hinglish words, then rules work out the customer,
the amount and the direction. For wording the rules do not know, a 139 KB model trained for this app (it runs on the device)
says what kind of sentence it is, and the rules fill in the facts. The engine is a pure state machine that returns effects, which makes it easy to test.

Built with React, TypeScript, Vite and Tailwind CSS. The speech models run on ONNX Runtime Web, in a Web Worker.

```
src/core/        understanding sentences, numbers, names, dates, the engine, the ledger, khata, deliveries, stock
src/core/lang/   languages, vocabulary, number words and messages
src/voice/       microphone, speech models and voices
src/ui/          screens
server/          small Node server with no dependencies (serves the app; optional Wispr Flow API)
public/          icon, manifest, service worker and licences
tests/           unit tests; browser tests in tests/e2e/ (with short computer-made audio clips)
scripts/         speed benchmark, evaluation, and the generator for number words
docs/            audit, architecture, privacy, evaluation, field test plan
```

## Tests

```bash
npm ci && npm run build   # needed first
npm test                  # unit tests, including 24,000 random conversations
npm run test:e2e          # the whole app in Chrome
npm run test:mic          # Chrome's real microphone code and the real models (about 205 MB)
npm run test:voice        # voice in Chrome and Firefox (downloads the models in each)
npm run evaluate          # labelled sentences: intent, amount, customer, wrong entries (see docs/EVALUATION.md)
npm run bench             # speed
```

The browser tests need Google Chrome at `/usr/bin/google-chrome`, or set `CHROME=/path/to/chrome`. `test:voice` also needs
Firefox (`FIREFOX=/path/to/firefox`). To test the Docker container, start it, then run
`BASE_URL=http://localhost:3000/ npm run test:e2e`.

## Licences

- **Speech models and runtime:** listed in [`public/licences.txt`](public/licences.txt). The models are not in this
  repository; the browser downloads them from Hugging Face and checks each file. The natural voice (Supertonic 3) has
  use restrictions in its licence.
- **Fonts:** [Anek](https://github.com/EkType/Anek) and Noto Sans Arabic, under the SIL Open Font License 1.1.
- **Number words:** generated from Unicode CLDR.
