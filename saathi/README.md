# Zubaani for tiffin businesses

**A voice assistant for home tiffin businesses.** Say what changed, in Hindi, Hinglish or English. Zubaani shows what it will change, and after a yes the plan, the kitchen count, the orders and the dues all follow.

Live: https://whysush.github.io/zubaani/ (press **See an example** for a sample business; nothing to install)

## The problem

A tiffin business changes every day. Neha is away for five days, Rahul starts on Monday, Priya wants no lunch tomorrow, and someone keeps upvaas on Thursdays. These changes arrive by call and WhatsApp while the owner is cooking. One missed message means a wasted meal, a missed delivery or a wrong bill.

## What you can say

| You say | What happens after "haan" |
|---|---|
| "Aaj kitne tiffin banane hain?" | An answer: lunches and dinners, for whom, how many veg, non-veg, Jain and fasting. Nothing is saved |
| "Neha kal se paanch din bahar hai, tiffin pause kar do" | The card shows tomorrow's count before and after, the days off and what is not charged |
| "Naya customer Rahul Mehta" | Asks the rest one question at a time (below) |
| "Lunch ban raha hai", "lunch taiyar hai", "lunch nikal gaya" | The orders move to Cooking, Ready, On the way |
| "Priya aur Rohit ka tiffin deliver ho gaya" | Marked delivered, and each meal is charged once |
| "Aaj kitna kamaaya aur kitna pending hai?" | Earned, received and still to collect |
| "Neha ne 500 diye UPI se" | Payment recorded |

## A new customer

Each question shows its own box, and a spoken answer fills the same box as a tapped one.

1. Name
2. Veg, non-veg or Jain
3. Days that are only veg, and upvaas days: two rows of seven days
4. On upvaas days: no tiffin, or fasting food
5. Breakfast, lunch, dinner, or any of them
6. Which days of the week
7. The first day
8. The price of each meal, and whether they pay daily, weekly or monthly
9. Address
10. Phone

One sentence can answer several questions ("Rahul ko Monday se lunch, 100 rupaye"). Most can be skipped. Every filled line opens again with a tap. Nothing is saved before the yes on the last card.

## The screens

- **Today:** what to cook, the stage of each order, the backlog, payments due, and earnings for the day, week and month.
- **Orders:** To cook → Cooking → Ready → On the way → Delivered, for one person or a whole meal, with what each person eats that day. A button opens WhatsApp with "your tiffin is on the way".
- **Backlog:** meals nobody marked as delivered or missed. Each needs one answer, because it decides the bill.
- **Customers:** food, plans, pauses and the account of each person.
- **Money:** payments, who owes, and a **Remind** button that opens WhatsApp with the message written. Late is counted from the plan: daily, weekly or monthly.

## How the money works

- A meal is charged when it is marked **delivered**, at the price on that day. Paused, skipped and missed meals are not charged.
- Taking back a delivery takes back its charge. A new price does not change meals already delivered.
- **Nothing is saved without a yes.** One card saves once, and every save has a 10-second Undo.
- Dates are asked for, not guessed. If a name fits two people, it asks which one.

## How it works

```
speech or typing ─► text ─► tiffinTalk.ts / intake.ts ─► card (before → after) ─► yes ─► effects ─► store
                                   │                                                        (append-only money)
                                   └─ anything else ─► engine.ts: udhaar, payments, to-dos
```

| File | What it holds |
|---|---|
| `src/core/tiffin.ts` | The day's board, order stages, charging, backlog, earnings, late payments |
| `src/core/tiffinTalk.ts` | Understanding sentences about plans, pauses, counts and deliveries |
| `src/core/intake.ts`, `src/core/diet.ts` | The guided new customer; what each person eats on each day |
| `src/core/demoTiffin.ts` | The sample business, dated from today |
| `src/ui/Tiffin.tsx`, `src/ui/Intake.tsx` | The orders, plans, dues and earnings screens; the new-customer form |

No AI service or API key is needed: sentences are understood by rules on the device. Speech is heard by Google's recogniser in the browser while online. With a Gemini key (your own copy only, Settings → Online understanding; the public website does not use Gemini), Google's Gemini is the fallback, and the offline models come last; Settings → Voice typing can put Gemini first ("Smart" instead of "Standard"). Gemini also sorts typed sentences. What it hears or sorts, and the customers' names and plans, go to Google. The app's own rules still make the card, and nothing is saved without a yes. The book itself stays in the browser, with no account and no server. It works offline after the first visit and the voice download.

## Run it

```bash
npm ci
npm run dev:saathi          # http://localhost:3100
npm run test:saathi         # unit and conversation tests
npm run typecheck:saathi
npm run build:saathi        # saathi/dist
```

## Tests

On 13 December 2026, 987 tests ran on this code without the random-conversation test (`tests/fuzz.test.ts`, which is slow): 986 passed, none failed, and one was skipped because it needs a build first. The tiffin tests are in `tests/tiffin.test.ts`: the count, pauses, deliveries and charges, the guided new customer, order stages, the backlog and late payments.

## Limits

- Plans, pauses and deliveries are understood in Hindi, Hinglish and English. Payments and to-dos also work in the other nine languages.
- WhatsApp opens with the message written; **the owner presses send**. Sending by itself needs WhatsApp's paid Business service, which this app does not use.
- The test sentences were written by AI and the test voices are computer-made. No tiffin owner has tried it yet.
- The book is on one device. There is no sync between phones; **Settings → Back up** makes a copy.
