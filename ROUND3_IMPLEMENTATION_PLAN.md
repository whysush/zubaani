# Round 3 implementation plan

Branch `round3`, started 9 December 2026 from `main` at `a21bb67` (app 2.0.0). This file is kept up to date while the
work goes on, so it can be resumed after an interruption.

## Existing architecture (verified in the code)

- **Frontend only, no backend for data.** React 18, TypeScript, Vite, Tailwind. A small Node server (`server/server.mjs`)
  only serves the built files and an optional Wispr Flow proxy. Docker: `docker compose up --build`, port 3000.
- **Data:** one JSON book per browser in `localStorage` (`zubaani:v1`), parsed and repaired by `parseShop` in
  `src/store.ts`. One browser profile = one shop: there are no tenants on a server. Timezone: the device's (Indian shops:
  IST).
- **Money:** JavaScript numbers in rupees, rounded to paise on every write (`paise()` in `src/core/numbers.ts`). Balances
  are **derived** from the append-only ledger, never stored. Corrections are reversal entries (`reversesId`).
- **Voice pipeline:** `src/voice/mic.ts` (capture) → `src/voice/builtin.ts` + `model.worker.ts` (on-device models) or
  the browser's recogniser or typing → `src/core/lang/front.ts` (12 languages to common Hinglish words) →
  `src/core/interpret.ts` (rule-based, no LLM) → `src/core/engine.ts` (a pure state machine: clarify, read back,
  confirm) → `src/store.ts` (applies effects).
- **Speech-to-text, as it is:**
  - Primary: on-device **AI4Bharat IndicConformer** (11 Indian languages, MIT) and **NVIDIA NeMo Conformer CTC medium**
    (English, Apache-2.0), int8 ONNX, run with **onnxruntime-web 1.31.1** (WebAssembly, up to 4 threads) in a Web Worker.
    Hindi and English both listen and the surer one is used.
  - Delivery: downloaded once from **Hugging Face at pinned revisions**, SHA-256 checked, resumable, kept in the Cache API;
    works offline afterwards.
  - Fallback 1: the browser's `SpeechRecognition` (Chrome, Edge, Safari), which may send audio to its maker.
    On laptops the built-in models are offered first; on phones the browser's comes first and the models are offered if
    it hears nothing.
  - Fallback 2: typing. Optional: Wispr Flow types into the same box and goes through the same read-back.
  - Android app (local `android/`, Capacitor): the system `SpeechRecognizer`.
- **Customers:** name, flat, building, place, landmark, phone, nicknames (`aliases`), call name. Matching: exact,
  phonetic folding, fuzzy scores, flat numbers, places; several matches always ask.
- **To-dos:** `Task` with kind `reminder` or `delivery`, repeats, tags, collect-money, checklist. Repeat deliveries are
  `Subscription`s with pauses, skips, rates and bills.
- **Sales/purchase data that exists:** khata credit entries (credit sales only, item names on some), and the purchase
  log added in 2.0 (`ShopData.purchases`). There is no inventory and no cash-sale record.

## Baseline (before any change)

- `npm test`: **890 passed, 0 failed**.
- `npm run test:e2e` (real Chrome): **82 passed, 0 failed**.
- `npm run evaluate`: 72 typed sentences, all as labelled, 0 wrong entries.

**Bugs found during discovery:** "der sau" read as ₹100 (should be ₹150); "pav kilo" not a quantity; "ruko" and "mat
karo" did not cancel a pending entry; "aur 100" lost the context; "Aaj ka Maggi ka stock kam hai" became a to-do called
"Ka Maggi…"; "100 ka doodh aur 100 ki bread" was split into two entries.

## Changes, in order (section 12 of the brief)

| # | Feature | Main files | Data changes |
|---|---|---|---|
| 1 | Hinglish default, number and quantity fixes | `settings`, `voice/mic.ts`, `voice/builtin.ts`, `core/numbers.ts`, new `core/hinglish.ts` | `settings.script` (unset = Roman) |
| 2 | Conversation reliability, idempotency | `core/engine.ts`, `store.ts`, `useAssistant.ts` | `LedgerEntry.key` |
| 3 | Customer follow-up details | `core/engine.ts`, messages | none (aliases, building, flat, phone already exist) |
| 4 | Itemised credit entries | `core/interpret.ts` (`linesOf`), engine, UI | `LedgerEntry.items` (absent = not itemised) |
| 5 | Khata clarity | `ui/Tabs.tsx` | none |
| 6 | To-do clarity | `ui/Todo.tsx` | none (type shown from the existing `categoryOf`) |
| 7 | Typography | `index.css`, screens | none |
| 8–11 | Festival calendar, categories, recommendations, reminders | new `core/festivals.ts`, `FestivalSection` in `ui/Stock.tsx` | `settings.festivals` (region, own lists, dismissed, snoozed) |
| 12–15 | Android app, notification voice, silence detection, widget | `android/` | none |

## Decision log

1. **Money stays in rupees, rounded to paise at every write, and sums are done in whole paise.** Options: (a) migrate
   every amount to integer paise; (b) keep rupee numbers, but round each write and add up in integer paise. A full
   migration would touch every screen, test and backup file for no gain in correctness: a JavaScript number holds every
   amount up to ₹9 × 10¹³ exactly at paise precision once it is rounded. Chosen: (b), with a test that every stored amount
   has at most two decimals and that each balance equals the sum of its entries, computed in integer paise.
2. **Financial validation stays in the client engine.** There is no server holding data (local-first, by design). The
   engine is a pure function and is the single place where writes are decided; the store refuses a second write with the
   same idempotency key.
3. **Hinglish = the Hindi setting with Roman script.** The app's Hindi text is already Roman Hinglish; only voice
   transcripts came out in Devanagari. A new setting `script` (`roman` | `devanagari`) decides how Hindi transcripts are
   shown; unset means Roman, so existing users get Hinglish unless they choose Devanagari explicitly.
4. **Transliteration is rule-based, not a new model.** AI4Bharat IndicXlit (MIT) goes Roman → Indic, the wrong
   direction, and would add about 200 MB. The app already has a Devanagari → Roman transliterator (`toRoman`) used for
   understanding; a display version adds natural Hinglish spelling and turns English words written in Hindi letters back
   into English ("बैलेंस" → "balance").
5. **Itemisation is asked on the read-back card, and a plain yes saves the total as "not itemised".** Options: block
   until items are given, or ask while allowing a deliberate skip. In a busy shop the skip must be one word; the entry is
   then clearly marked. Items never get invented, and a total that differs from the items is never saved silently.

## Progress

- [x] Discovery, baseline, plan
- [x] 1 Hinglish default and number fixes (unit tests: 896 passed, 0 failed)
- [x] 2 Conversation reliability and idempotency: each card has a key, the store refuses a second save of the same card; "heard online" notice when browser or cloud speech was used; "haan" is no longer taken as a customer name; Chrome e2e 82 passed, 0 failed
- [x] 3 Customer details follow-up: nickname → place → phone after a new customer is saved, each skippable, shared nicknames only on yes, none on a locked phone; nickname field in the form
- [x] 4 Itemised credit entries: `LedgerEntry.items`; one entry with lines instead of two entries; mismatch asked; rest shown as "not itemised"; item rows in the typed form (unit tests: 911 run, 910 passed; the 1 failure was the hostile-input timing test under full-suite CPU load, timings identical on the previous commit)
- [x] 5 Khata clarity: type badges, item breakdown, balance after each entry, credit/paid totals
- [~] 6 To-do clarity: type badge and "For …" on every to-do (pause auto-resume and supplier follow-up type not done)
- [x] 7 Typography
- [x] 8–11 Festivals (calendar from DoPT O.M.s, regions, editable lists, threshold, snooze/dismiss, tap-only ordering)
- [x] 12–15 Android: QS tile, home widget, 2.1.0/versionCode 3, lint clean, checked on API 34 emulator
- [x] Final: unit 916/916, Chrome e2e 84/84, mic 12/12, voice Chrome 17/17 and Firefox 16/16, evaluation all as labelled; Docker not verifiable (machine's Docker network down). See ROUND3_IMPLEMENTATION_REPORT.md
6. **Festival dates come from the Government of India's holiday orders**, not from a festival website: DoPT O.M.
   03.07.2025 (2026) and 16.07.2026 (2027), Annexures I and II. Only festivals that change what a grocery sells are kept.
   Id-ul-Fitr, Id-ul-Zuha and Muharram are marked tentative (O.M. para 5.1: the date may change with the moon).
7. **History is trusted only above a threshold**: at least 3 sightings of the item (purchases, order list, khata lines)
   in the 3 weeks before the same festival last time, and at least 1.5 times the usual rate. Otherwise the suggestion is
   labelled "general seasonal". Nothing is ever ordered without a tap.
8. **Quick Settings tile and home widget open the talk activity directly** (PendingIntent to an activity), so there is no
   notification trampoline. Recording happens in that foreground activity, so no microphone foreground service is
   needed; the bubble's service keeps the type `specialUse` and never records.
