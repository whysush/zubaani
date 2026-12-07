# Repository audit: the Round 3 backlog against the code

App 2.0.0, checked on 7 December 2026. One row per capability in the backlog. A capability is **Verified** only when an
automated test exercises it; **Built** means it exists but its test is partial; **Not built** is remaining work.

Test commands: `npm test` (unit, 890 tests including 24,000 random conversations), `npm run test:e2e` (the app in real
Chrome, 82 checks), `npm run test:voice` and `npm run test:mic` (speech, in Chrome and Firefox), `npm run evaluate`
(labelled sentences, see [EVALUATION.md](EVALUATION.md)).

## 1. Android voice access — not rebuilt for Round 3

| Capability | Status | Where | Evidence | Known limit |
|---|---|---|---|---|
| Floating bubble, lock-screen mic, review tray | Built in Android 1.1.0 (not in this repository) | local `android/` (BubbleService, LockActivity) | emulator tests in 2026-11; the website shows both as demos | Android app is on hold: 1.1.0 predates the direction fixes and should not be used for real accounts |
| Hold to record, release to submit; cancel | Verified (website) | `src/voice/mic.ts`, `src/ui/Assistant.tsx` | `tests/e2e/mic.mjs` (18 s hold, release outside the button), `voice.mjs` | real phones not tested |
| States: listening, working out, asking, confirm, saved, error | Verified | `src/ui/Assistant.tsx` (`data-mic`) | `voice.mjs`, `browser.mjs` | haptics only where `navigator.vibrate` exists |
| Lock screen never shows balances; its entries wait in Review | Verified | `src/core/engine.ts` (`lockedBlocked`), `src/ui/Tabs.tsx` (ReviewTab) | `tests/fuzz.test.ts` (locked invariants), `browser.mjs` | |

## 2. Customer intelligence and per-shop learning

| Capability | Status | Where | Evidence | Known limit |
|---|---|---|---|---|
| Nicknames and alternate names | Verified | `Customer.aliases`, `src/core/match.ts` | `tests/people.test.ts` | |
| Teach a nickname by voice, after a yes | Verified | `nicknameTaught` in `src/core/interpret.ts`, `add_alias` in `engine.ts` | `tests/learning.test.ts` | Hinglish, English and Hindi script phrasings only |
| A nickname never names two people | Verified | `engine.ts` (`aliasTaken`), `store.setNickname` | `learning.test.ts`, `browser.mjs` | |
| Edit or remove nicknames | Verified | `Nicknames` in `src/ui/Tabs.tsx` | `browser.mjs` | |
| Flat numbers and places ("607 wale", "Kirana Gali wale") | Verified | `findFlat`, `place.ts` | `people.test.ts`, `regression.test.ts` | |
| Ambiguous names always ask | Verified | `resolveCustomer` in `engine.ts` | `people.test.ts`, evaluation (critical set) | |
| Read-back says which nickname matched | Verified | `advance` in `engine.ts` | `learning.test.ts` | |
| Shop vocabulary: learned words with price and date, removable | Verified | `LearnedWord`, `store.forgetWord` | `core.test.ts`, `browser.mjs` | prices are kept only when said or confirmed |

## 3. Khata and transactions (P0)

| Capability | Status | Where | Evidence | Known limit |
|---|---|---|---|---|
| Append-only ledger; undo is a reversal, "clear" a settlement | Verified | `src/core/ledger.ts`, `store.ts` | `store.test.ts`, `fuzz.test.ts` | |
| Read-back and a strict yes before every money write | Verified | `engine.ts` (`confirmReply`, `onYes`) | `fuzz.test.ts` (24,000 conversations), evaluation | |
| Every entry records how it was confirmed (voice, typed, tap) and when | Verified | `LedgerEntry.confirmed` | `tests/khata.test.ts`, `browser.mjs` | older entries have none |
| Payment mode: cash, UPI, card | Verified | `paymentMode` in `src/core/khata.ts`; payment form | `khata.test.ts`, `browser.mjs` | |
| Large-amount limit set by the shop, second yes, not bypassable | Verified | `isBig` in `engine.ts`; Settings | `khata.test.ts` (voice, typed, form), `browser.mjs` | |
| Balance and history by voice, for a period | Verified | `get_history`, `parsePeriod`, `historyOf` | `khata.test.ts` | |
| Statements: WhatsApp, and printable (save as PDF) | Verified | `statement.ts`, `Printable` in `src/ui/Shop.tsx` | `browser.mjs` (printed text matches the balance) | PDF via the browser's "Save as PDF" |
| Spreadsheet export with date range and customer filter, totals that reconcile | Verified | `ledgerCsv` | `khata.test.ts`, `browser.mjs` | |
| UPI payment link for the exact amount, after a yes, never changing the khata | Verified | `send_upi`, `upiLink` | `khata.test.ts`, `browser.mjs` | payment status is not checked (no payment API) |
| UPI QR code at the counter and on printed statements | Verified | `src/qr.ts`, `UpiSheet` in `src/ui/Collect.tsx` | `collect.test.ts` (decoded back to the exact link), `browser.mjs` | |
| Day summary: credit given, money in by mode, still owed | Verified | `daySummary` in `src/core/collect.ts`; Today line | `collect.test.ts`, `browser.mjs` | |
| Who owes and for how long (oldest unpaid credit) | Verified | `owingSince`, `collectionList`, `CollectView` | `collect.test.ts`, `browser.mjs` | |
| Reminders on WhatsApp after one preview, to the customer's number | Verified | `CollectView`, `waNumber` | `browser.mjs` | one tap per reminder: browsers open one chat per tap |

## 4. Deliveries and subscriptions

| Capability | Status | Where | Evidence | Known limit |
|---|---|---|---|---|
| Daily, weekly, monthly and every-n schedules | Verified | `src/core/deliveries.ts` | `tests/deliveries.test.ts` | |
| Pause, resume, edit, end, with undo | Verified | engine, `DeliveryForm` | `deliveries.test.ts`, `browser.mjs` | |
| Each day: pending, delivered, skipped, paused; every change logged | Verified | `withStatus`, `Subscription.log` | `deliveries.test.ts` | |
| Delivery history (30 days) | Verified | `History` in `src/ui/Deliveries.tsx` | `browser.mjs` | |
| Rate per delivery (or the product's price) | Verified | `Subscription.rate`, `billFor` | `deliveries.test.ts` | one rate: a rate change applies to the whole month |
| Monthly bill from days actually delivered, added after a yes, never twice | Verified | `sub_bill` in `engine.ts` | `deliveries.test.ts`, `browser.mjs` | |
| Bill on WhatsApp with a preview of recipient and amount | Verified | `BillBox` | `browser.mjs` | text, not a PDF |

## 5. Suppliers and stock

| Capability | Status | Where | Evidence | Known limit |
|---|---|---|---|---|
| Purchase log by voice (item, quantity, unit, cost, supplier, date) | Verified | `stockSentence` in `interpret.ts`, `add_purchase` | `tests/stock.test.ts`, `browser.mjs` | |
| Suppliers with nicknames | Verified | `Supplier.aliases`, `Suppliers` in `src/ui/Stock.tsx` | `stock.test.ts`, `browser.mjs` | no editing of existing suppliers yet |
| Restocking intervals, trend, evidence shown | Verified | `restockInsights` in `src/core/stock.ts` | `stock.test.ts` | |
| No suggestion from sparse or irregular history | Verified | `MIN_PURCHASES`, `MAX_SPREAD` | `stock.test.ts` | |
| Nothing ordered without a tap | Verified | `restock-add` button | `browser.mjs` | |
| Supplier reminders | Verified | to-do list with supplier | `todo.test.ts` | |
| Festival calendar | Not built | — | — | left out on purpose for now |
| Demand from sales history | Not built | — | — | sales are not itemised enough yet |

## 6. Architecture and backend

| Capability | Status | Where | Evidence | Known limit |
|---|---|---|---|---|
| One pipeline; typed actions; deterministic validation before writes | Verified | [ARCHITECTURE.md](ARCHITECTURE.md) | all of the above | |
| No LLM; speech models only turn sound into text | Verified | `src/voice/` | `voice.test.ts` | |
| Hinglish and Indic numbers, fractions | Verified | `numbers.ts`, `nativeWords.ts`, `lang/` | `speech.test.ts`, `languages.test.ts` | |
| Relative dates | Verified | `when.ts`, `khata.ts` (`parsePeriod`) | `todo.test.ts`, `khata.test.ts` | |
| Local persistence, damaged data kept aside, migrations by repair | Verified | `parseShop` in `store.ts` | `store.test.ts`, returning-data check | no explicit schema version |
| Offline queue | Built | `useAssistant.ts` (text only) | `browser.mjs` (offline) | a queued sentence is asked again; there is no server sync |
| Cloud sync, accounts, multi-device | Not built | — | — | deliberate: the book stays on the device |
| Backup and restore (also with a password) | Verified | `store.ts`, `src/security.ts` | `store.test.ts`, `browser.mjs` | |

## 7. Privacy and safety

| Capability | Status | Where | Evidence | Known limit |
|---|---|---|---|---|
| PIN for backups, exports, restore, erasing, lock and payment settings | Verified | `src/security.ts`, `PinDialog` | `browser.mjs` | |
| Fingerprint (WebAuthn, platform authenticator) | Verified with Chrome's test authenticator | `addFingerprint`, `checkFingerprint` | `browser.mjs` | local check only; real devices not tested |
| Ask for the PIN when the app opens; lock after 5 minutes away | Verified | `LockGate` | `browser.mjs` | |
| Wrong PINs: logged; 30 s wait after 5 | Verified | `PinDialog` | `browser.mjs` | |
| Password-protected backups (AES-GCM, PBKDF2) | Verified | `sealBackup`, `openBackup` | `browser.mjs` | |
| Activity log of exports, shares, backups, settings | Verified | `ShopData.audit` | `browser.mjs`, `store.test.ts` | |
| What is stored and where; audio policy | Verified | `DataCard`, [PRIVACY.md](PRIVACY.md) | `browser.mjs` | |
| Encryption of the book at rest | Not built | — | — | documented; use the phone's screen lock |
| Shop-level isolation | By design | one browser profile = one shop; no server | — | no multi-shop accounts |

## 8. Testing and evaluation

| Capability | Status | Where | Evidence | Known limit |
|---|---|---|---|---|
| Labelled sentences with intent, amount, customer and safe-write metrics | Verified | `scripts/evaluation.ts`, `tests/eval/sentences.json` | `tests/eval.test.ts` | written by the developer: not an independent set |
| Critical safety set as a release blocker | Verified | `tests/eval.test.ts` | | |
| On-device pilot numbers (entry time, asked again, corrections) | Verified | `src/pilot.ts`, Settings | `browser.mjs` | |
| Real-speaker dataset (500+ utterances, 10+ speakers) | Not built | [FIELD_TEST.md](FIELD_TEST.md) | — | needs recruitment and consent |
| Shop pilot (10–15 shops, five weeks) | Not built | [FIELD_TEST.md](FIELD_TEST.md) | — | |
