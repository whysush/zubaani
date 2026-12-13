# Zubaani Saathi

**A voice assistant for every small business, because the app adapts itself to the business you run.** Say it in your language. Zubaani files it in the right place and reads it back before saving.

Live: https://whysush.github.io/zubaani/

## The problem

A salon, a tiffin service, a laundry, a tailor, a tuition teacher and a kirana store look like different businesses. Day to day they all juggle the same five things:

| | What it means | Where it lives today |
|---|---|---|
| **People** | customers, clients, students, members | memory, a phone's contact list |
| **Money** | udhaar, advances, monthly fees, cash and UPI | a notebook, or a khata app |
| **Work** | orders that come in and go out: a laundry bag, a blouse, a phone, a cake | paper slips |
| **Time** | appointments, fittings, classes, home visits | a diary, WhatsApp chats |
| **Routine** | daily tiffins, milk rounds, monthly fees, and who is off which day | memory, and month-end arguments |

Existing apps cover one of these, need typing, and assume English. The owner's hands are busy, so the notebook wins.

## What Saathi does

### Set up in a minute, your way

1. **About you:** your name, the business name, and your language.
2. **What you do,** in your own words. You can type it or say it with the keyboard's mic, e.g. "Tiffin service, 30 customers take lunch daily, I bill them monthly."
3. **Payments and WhatsApp,** both optional:
   - **UPI ID:** for payment QR codes and links in reminders.
   - **Your WhatsApp number:** so you can send yourself the day's summary.
4. **Your app.** Saathi reads the description on the phone and suggests which parts to switch on, with the reason for each ("You wrote *monthly*, so Regular plans"). You switch any on or off.

The eight parts are Today's money, Khata (udhaar), To-do and reminders, Orders, Appointments, Regular plans, Stock and buying list, and Day summary and alerts. All of them can be changed later in **Settings → Layout**, as can the names of the order stages.

There is one app and one screen layout for everyone; only the parts you use are shown. Anyone who wants to look first can open a sample business: a salon, a tiffin service, a tailor and nine more.

Some examples of what you can say, by kind of business:

| Trade | What you say | What Saathi does |
|---|---|---|
| Salon / parlour | "Priya kal 4 baje facial" | Books 4:00 pm tomorrow, 60 min, ₹800 from the price list, warns if it clashes |
| | "Priya aa gayi" | Marks the visit done and asks: cash, UPI or khata? |
| Tailor / boutique | "Kavita ka blouse 450 advance 200 Monday tak" | Order: ₹450, ₹200 advance received, due Monday, stage *Measured* |
| | "Meena ka suit ready" | Moves it to *Ready* and offers a WhatsApp "your order is ready" message |
| Laundry / press | "Rohan ke 12 kapde press kal shaam tak" | 12 pieces × ₹10 = ₹120, due tomorrow 6 pm |
| | "Priya ke kapde de diye" | Handed over: "₹60 to take. Paid now?" |
| Tiffin / mess | "Neha roz lunch tiffin 90 rupay" | A daily plan at ₹90 |
| | "Priya kal tiffin nahi lenge" | Tomorrow is off and not charged |
| | "Meena ka mahine ka bill" | "10 × ₹90 = ₹900. Add to the khata?" A month is billed only once |
| Tuition | "Neha ki fees 1500 har mahine" | A monthly fee plan |
| | "kis kis ki fees baaki hai" | "3 people owe ₹1,650: …" and opens the collection list |
| Milk / paper / water | "Mehta ji 3 din doodh nahi" | Fri–Sun off, not charged |
| Repair shop | "Farah ka phone screen 1500 kal shaam tak" | A repair ticket with stages *Received → Repairing → Ready → Delivered* |
| Home bakery | "Kavita ka 1 kg chocolate cake Saturday 900 advance 300" | Order ₹900, advance ₹300, due Saturday (900 is read as money, not 9 o'clock) |
| Plumber / electrician / AC | "Farah ke ghar Monday 10 baje AC service" | A home visit at 10:00 Monday, ₹600 |
| Gym / yoga | "Neha ki membership 1000 har mahine" | A monthly membership |
| Kirana | "Sharma ji 250 ka saman udhaar" | The original khata, unchanged |
| Any business | "aaj kya hai" | The day in three sentences, read aloud |

### The Today screen

One screen answers "what do I do now?":

- A spoken summary of the day.
- Money in today, money to collect, and the trade's key count.
- What's next, in time order.
- **Needs attention**, worked out on the phone from the owner's own records:
  - an order that has been ready for days and not collected
  - an order that is late
  - money owed for 30+ days
  - a regular client who has stopped coming (gone twice as long as their usual gap)

  Each one has a ready-written WhatsApp message.

## Why it is safe to trust with money

- **Nothing is saved without a yes**, on a card that shows exactly what will be saved. A tap on a button is that yes.
- **One card saves once.** A double tap or a repeated "haan" never charges twice; every save carries a key.
- **A name that fits two people is asked about** ("Which one?") before anything is saved.
- **Append-only money.** A mistake is reversed or cancelled, never deleted. Every save has a 10-second Undo.
- **Off days are never charged**, and the bill card says how many days were skipped.

## Privacy

Speech is turned into text on the device: the built-in model runs in the browser, or uses the phone's own recogniser. When the browser's online recogniser is used, the card says so. All data stays in the browser on that device. There is no account, no server and no tracking. It works offline after the first visit. A PIN lock and encrypted backups come from Zubaani.

## How it works

```
speech (on device) ─► text ─► work.ts ── orders, bookings, plans, bills, "who owes", "aaj kya hai"
                                  │
                                  └─(anything else)─► engine.ts ── khata, payments, to-dos, deliveries, stock
                                                          (Zubaani's tested engine, 12 languages)
          card (read-back) ─► yes ─► effects ─► store (localStorage, append-only)
```

| File | What it holds |
|---|---|
| `src/core/trades.ts` | The eight parts and the suggestions made from a description; the sample trades' words, order stages, price lists and examples |
| `src/core/work.ts` | Orders, bookings, plans, bills, the day summary, nudges, and the dialogue around them |
| `src/core/demo.ts` | A sample book per trade, dated from "now", so every trade can be tried in one tap |
| `src/ui/` | Today, Work, Money, Setup, and the bottom bar for talking or typing |

Saathi is a separate app from the original Zubaani: its own folder, its own storage keys (`saathi:*`) and its own offline cache (`saathi-v1`). The two never touch each other's data.

## Run it

```bash
npm ci
npm run dev:saathi          # http://localhost:3100
npm run test:saathi         # unit and conversation tests
npm run typecheck:saathi
npm run build:saathi        # saathi/dist
```

## Tests

`npm run test:saathi`: 975 tests, all passing on 13 December 2026. They include:

- Zubaani's original 916 tests, run against Saathi's copy of the engine.
- New tests for orders, bookings, plans and bills: `tests/work.test.ts`.
- Tests for misheard words and Indian English: `tests/hearing.test.ts`.
- Tests for unusual wording and for reading the sound again with the shop's names: `tests/phrasings.test.ts`.
- One test that sends **every example sentence of every trade** to its sample book, checks it is understood, and checks that a yes saves it.

## Limits, honestly

- The order, booking and plan sentences are understood in English and Hinglish. Khata, payments and to-dos work in all 12 languages, as in Zubaani. New screen text is in English, with Hindi beside it.
- The trade's price list is a starting point. Editing it on screen is not built yet.
- WhatsApp messages open WhatsApp with the text filled in. The owner presses send; nothing is sent automatically. That needs Meta's paid Business API, which Saathi does not use.
- The suggestions come from the words in the description, matched on the phone. They are not from an online AI model, so nothing is uploaded, but they will not understand an unusual description. That is why every suggestion shows its reason and can be switched.
