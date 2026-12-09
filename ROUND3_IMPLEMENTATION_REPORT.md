# Round 3 implementation report

Branch `round3`, from `main` at `a21bb67` (app 2.0.0) to `aa6e964` and later. Web app 2.0.0 → Android app 2.1.0
(versionCode 3). Every number below comes from a run made on 10 December 2026 on this machine.

## Test results

| Suite | Command | Before Round 3 | Now |
|---|---|---|---|
| Unit and engine tests | `npm test` | 890 passed, 0 failed | **916 passed, 0 failed** |
| Same, in a fresh clone of `round3` after `npm ci` | `npm ci && npm test` | — | 915 passed, 0 failed, 1 skipped (the server test, which needs a build); after `npm run build` that file: 14 passed, 0 failed |
| Browser end-to-end, Chrome | `BASE_URL=… npm run test:e2e` | 82 passed, 0 failed | **84 passed, 0 failed** |
| Microphone (fake audio device) | `npm run test:mic` | — | **12 passed, 0 failed** |
| Voice models, Chrome | `BROWSER=chrome npm run test:voice` | — | **17 passed, 0 failed** |
| Voice models, Firefox 162 | `BROWSER=firefox FIREFOX=… npm run test:voice` | — | **16 passed, 0 failed** |
| Evaluation harness | `npm run evaluate` | 72 sentences, all as labelled | **all as labelled, 0 wrong entries saved** |
| Android lint and debug build | `scripts/android.sh assembleDebug lintDebug` | — | **BUILD SUCCESSFUL, 0 lint errors** |
| Android emulator (API 34) | install, open, Quick Settings tile, widget | — | see "Android" below |

Notes, in full:

- One full `npm test` run failed 1 test: the hostile-input timing test (`' aur '` × 2000 must parse in under 2 s) took
  2.38 s while Chrome e2e was running at the same time. The same inputs take the same time on the previous commit
  (1.79 s vs 1.84 s, measured), and the test passes when the machine is not shared (fuzz file alone: 14 passed; the last
  full run: 916 passed). The limit was not changed.
- Two e2e assertions were changed because the screens changed, not to make them pass: the to-do row now shows
  "For Sunita Sharma" before the date, so the expected order of text was updated (it still checks every field); the
  first festival test counted saved orders before anything was saved (storage is empty until the first change), so it
  now checks that the tapped item was not on the list before and is on it once after.
- **Docker: not verified this time.** The image builds (with `--network host`) and the server answers inside the
  container (`wget` → `200 OK`), but on this machine nothing in Docker can be reached any more: containers get no DNS
  (`EAI_AGAIN` during `npm ci`), and neither the new container (port 3902) nor the copy that was already running on port
  3000 answers from the host or on the bridge IP. This is the machine's Docker network, not the branch; fixing it needs
  root. Run `docker compose up --build` once Docker networking works again.

## What changed, by request

| # | Request | What was done | Main files |
|---|---|---|---|
| 1 | Hinglish by default | Hindi transcripts are shown in Roman Hinglish unless Devanagari is chosen; number fixes ("der sau" = 150, "pav kilo" = 0.25 kg); "ruko", "mat karo" cancel; "aur 100" adds to the card | `core/hinglish.ts`, `useHeard.ts`, `core/text.ts`, `core/engine.ts` |
| 2 | New customer: ask for more details | After a new customer is saved: nickname → building/flat → phone, each skippable ("aage", "skip", or the Skip chip), "bas"/"chhodo" ends; a nickname that belongs to someone else is shared only on yes, never taken from them; a new sentence is handled instead of being stored; no questions on a locked phone. The add-customer form has a nickname field. Bug fixed on the way: "haan" in answer to "Whose account?" created a customer named "Yes" | `core/engine.ts` (`details`), `ui/Tabs.tsx` |
| 3 | Split of a credit ("200 = 100 for this, 100 for that") | `LedgerEntry.items`. "100 ka doodh aur 100 ki bread" is one ₹200 entry with two lines (it used to be two entries). Items said on the card ("100 doodh, 100 bread") are added. A total higher than the items: the rest is shown as "other, not itemised", never given a name. Items higher than the total: asked which is right. A plain yes saves the total as it is; the card shows a quiet hint (not read aloud) | `core/interpret.ts` (`linesOf`, `creditWithLines`), `core/engine.ts`, `ui/Assistant.tsx` |
| 4 | Voice and chat less buggy | One card = one save: every card has a key and the store refuses a second ledger entry with the same key (double tap, repeated yes). A "heard online" notice when the browser's recogniser (or the optional cloud service) produced the text | `store.ts`, `voice/mic.ts`, `useAssistant.ts` |
| 5 | Khata and to-do clarity | Khata rows: a type badge (Credit / Payment / Taken off / Reversal), the item lines, the balance after each entry; the customer card shows credit given and paid back in all. To-do rows: a type badge (To collect ₹… / Calls / Delivery / Reminder) and "For …" | `ui/Tabs.tsx`, `ui/Todo.tsx` |
| 6 | Text and a slight redesign | More line height (1.65 for Indian scripts), balanced headings, a darker neutral grey for secondary text (`#575755`), translations in brackets less faded | `index.css`, `tailwind.config.js`, `useT.tsx` |
| 7 | Festival forecasting | See below | `core/festivals.ts`, `ui/Stock.tsx` |
| 8 | Android app, side widget | Quick Settings tile and home-screen widget added to the existing Capacitor app (which already had the floating bubble, the lock-screen mic and reminders) | `android/…/MicTile.java`, `MicWidget.java`, manifest |

## Festival forecasting

- **Calendar:** Government of India, DoPT O.M. dated 03.07.2025 (holidays 2026) and 16.07.2026 (holidays 2027),
  Annexures I and II, as typed out by staffnews.in. Weekdays were checked against a calendar. Only festivals that change
  what a grocery sells are kept. Id-ul-Fitr, Id-ul-Zuha and Muharram are marked tentative (O.M. para 5.1: they may
  move with the moon) and the card says "Depends on the moon, may move by a day". Dates are compared in India time.
- **Regions:** All India, North, South, East, West (chosen on the card).
- **Items per festival:** a default list, editable per festival on the card.
- **Suggestions:** an item is marked "from your shop" only if it was seen at least 3 times (purchases, order list,
  khata item lines) in the 3 weeks before the same festival last time, and at least 1.5 times as often as usual; the
  card says how often. Otherwise it says "General seasonal suggestion — not enough of your shop's own records yet".
- **Reminders:** "Remind me in 3 days" and "Not this year" are remembered per festival and year, so the same festival
  is not shown twice. Items already on the order list show "On the order list".
- **Never automatic:** nothing is ordered until "+ Add to order list" is tapped (tested).
- **Not done:** asking about festivals by voice; a system notification before a festival (the card is in the To-do tab).

## Data changes and migration

All new fields are optional, so old books open unchanged and older app versions ignore them. No destructive migration.

- `LedgerEntry.key` (the card that saved it), `LedgerEntry.items` (`{ name, amount }[]`; absent = not itemised).
  `item` still holds the item names joined, for older screens and CSV.
- `Settings.script` (`roman` | `devanagari`), `Settings.festivals` (region, own lists, dismissed, snoozed).
- New effect `customer_info` (flat, building, place, landmark, phone of an existing customer).

## Dependencies

No new packages. Android uses the Capacitor packages the app already had (`@capacitor/android`, `@capacitor/cli`
7.6.11, MIT), now included in `package.json` on this branch together with the `android/` source. Test-only Firefox
162 was downloaded with `@puppeteer/browsers` into a temporary folder.

## Speech

- Order, unchanged: on-device models (IndicConformer, MIT; NeMo English, Apache-2.0; onnxruntime-web) → the browser's
  recogniser → typing. Android: the system recogniser.
- **New:** when the browser's recogniser was used, the card says "Heard by the browser's online service: the sound left
  this phone". Chrome's recogniser sends audio to Google.
- **Still there, flagged:** the optional Wispr Flow proxy in `server/server.mjs` is a paid cloud service. It is off
  unless whoever runs the server sets `WISPR_API_KEY`; the public site has no server, so it never uses it. When it is
  used, the same "heard online" notice is shown. Remove it if the rule "no paid or cloud speech-to-text" must hold even
  as an option.
- Hinglish display is a rule-based Devanagari → Roman conversion; the engine still reads the original transcript, and
  Chrome's recogniser is still asked for `hi-IN`.
- Silence detection: the web mic stops by itself after the speaker stops (`voice/listen.ts`, tested by `test:mic`).

## Android

Build (needs JDK 21 and the Android SDK):

```sh
ZUBAANI_JAVA_HOME=~/.jdks/temurin-21 scripts/android.sh assembleDebug lintDebug   # app/build/outputs/apk/debug/app-debug.apk
scripts/android.sh bundleRelease   # signed only if ~/.zubaani-signing/key.properties exists (never in the project)
```

Checked on an API 34 emulator: the APK installs (versionCode 3, 2.1.0); the widget provider is registered with Android;
the Quick Settings tile is found by the system, and tapping it (`cmd statusbar click-tile`) opened the see-through talk
screen with no crash; typing "Pappu 100 doodh 100 bread" there showed "Pappu — ₹200 credit — Doodh ₹100 + Bread ₹100.
Correct?".

How it is built, and why:

- Tile, widget and notification each open an **activity directly** through a PendingIntent: no trampoline through a
  receiver or service.
- Recording happens in that foreground activity, so **no microphone foreground service is needed**. The bubble's
  service is `specialUse` and never records.
- `POST_NOTIFICATIONS` is requested; the mic notification is `VISIBILITY_SECRET` unless the owner turned the
  lock-screen mic on; reminders are `VISIBILITY_PRIVATE` with a redacted public version.
- On a locked phone the tile opens the lock-screen mic only if the owner allowed it; otherwise Android asks to unlock.
- The widget never shows a name or a balance.
- The tile is enabled only on Android 7+ (tiles do not exist on 6).

Not verified: a real phone; speaking into the emulator; the widget placed on a launcher by hand (only its registration
was checked); Play Store release signing.

## Not done, or only partly

- To-dos: a delivery pause that sets its own "resume" reminder, supplier follow-ups as their own type, and an explicit
  stored task type (the type is shown from the existing category).
- Idempotency keys cover ledger writes (money). To-dos, orders and purchases are not keyed.
- A formal written state diagram of the conversation.
- Per-feature commits: features 2–11 went into one commit (`0b78c42`), plus `ae463c6` and `aa6e964`.
- Docker check (see the top).
