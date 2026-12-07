# Architecture

**Decision: there is no LLM.** Speech models only turn sound into text. Understanding, every check and every write are
ordinary code that is tested sentence by sentence. Nothing a model writes can reach the book except through the same
read-back and yes as typing.

## One pipeline

```
 sound ─► speech to text ─► language and numbers ─► who, how much, which way ─► typed action ─► checks ─┬─► card ─► "haan" ─► effects ─► store
 (mic.ts)  (builtin.ts,       (lang/front.ts,          (interpret.ts,             (Parsed)      (engine.ts)│     (read-back)  (Effect[])  (store.ts,
            browser, Wispr)    numbers.ts, when.ts)     match.ts, direction.ts)                            └─► a question: "Which Ramesh?", "How much?"
 typing ──────────────────────►┘
```

| Step | Code | What it guarantees |
|---|---|---|
| Sound | `src/voice/mic.ts` | the recording is complete (MediaRecorder); the browser's own recogniser gets the microphone to itself |
| Speech to text | `src/voice/builtin.ts`, `model.worker.ts` | on the device; Hindi and English both listen and the surer one wins |
| Language and numbers | `src/core/lang/front.ts`, `numbers.ts`, `nativeWords.ts`, `when.ts`, `khata.ts` | 12 languages rewritten to common Hinglish words; "dedh sau" = 150; "kal", "agle Somvaar", "pichle mahine" |
| Understanding | `src/core/interpret.ts`, `match.ts`, `direction.ts`, `deliveries.ts`, `stock.ts` | a typed action, or nothing (then the app says it did not understand) |
| Checks | `src/core/engine.ts` | customer resolved (never a guess), amount valid, direction known, the phone unlocked where needed, large amounts asked twice |
| Read-back and yes | `engine.ts` (`confirmReply`, `onYes`) | only a reply that is entirely a yes saves; the card shows the exact amount saved |
| Write | `store.ts` (`apply`) | the ledger is append-only; every entry has a customer, amount, time, kind, source and confirmation |

The engine is a pure function: `step(state, input, ctx) → { state, reply, effects }`. It never writes. The store applies
effects. This is why every sentence can be tested without a browser.

## Typed actions

Every sentence becomes one of these, or nothing. There is no free-form write.

| Money (always a read-back and a yes) | Other changes (read-back and a yes) | Questions (nothing saved) |
|---|---|---|
| `add_credit`, `record_payment`, `remove_amount`, `settle_balance`, `open_account` (with an amount), `sub_bill` | `add_reminder`, `add_delivery`, `add_to_order_list`, `add_sub`, `sub_done`, `sub_skip`, `stop_sub`, `resume_sub`, `pause_subscription`, `add_purchase`, `add_alias`, `complete_task`, `cancel_task`, `move_task`, `edit_task`, `reopen_task`, `all_done`, `clear_done`, `undo_last`, `share_statement`, `send_upi` | `get_balance`, `get_history`, `list_tasks`, `list_subs`, `list_restock` |

The one exception to the read-back: text typed into the to-do box is saved at once, because it can never be money.

## What can never happen

These are checked by tests, most of them by `tests/fuzz.test.ts` on 24,000 random conversations in 12 languages:

- money saved without a read-back, or by anything but a clear yes ("theek nahi hai" is a no; "haan 70" changes the amount and asks again)
- a different amount saved than the card showed
- a guessed customer: a name that fits several people, or nobody, always asks
- a new sentence in the middle of a question mixed with the earlier person or direction
- a locked phone settling, removing, sharing, showing a balance or history, teaching a nickname, recording a purchase,
  or changing a delivery
- a UPI link, a bill preview or a restocking suggestion changing the khata or ordering anything

## Storage

- One JSON book in the browser's `localStorage` (`zubaani:v1`). Lists: customers, suppliers, products, learned words,
  ledger, to-dos, orders, repeat deliveries, purchases, the activity log, reviewed ids, settings.
- **Migrations by repair:** `parseShop` accepts every older version, fills new fields, drops damaged items and keeps a
  book it cannot read aside instead of overwriting it. There is no schema version number yet.
- Speech models: the browser's Cache API, checked against SHA-256.
- Field-test numbers: `zubaani:pilot`, separate, never in backups.

## Offline and sync

- The whole app works offline after the first visit (service worker), and so does the built-in voice once downloaded.
- A sentence said while the browser speech service is offline is kept as text and asked again later; it is never saved
  without its read-back.
- **There is no cloud sync.** Two devices keep two books. This is deliberate for now: no account, no server holding
  other people's debts. A sync design would need idempotent entry ids (the ledger already has unique ids), conflict rules
  for concurrent edits of the same customer, and an encrypted transport and store.
