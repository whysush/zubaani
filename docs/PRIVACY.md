# Privacy and safety

## What is stored, and where

| Data | Where | Leaves the device? |
|---|---|---|
| The book: customers, entries, to-dos, deliveries, purchases, settings, activity log | this browser's storage | only in a backup file you make, or a statement or link you send |
| Speech models | this browser's cache | no (they are downloaded from Hugging Face, checked, and kept) |
| Field-test numbers (times and counts, no names or amounts) | this browser's storage, separately | only if you export them |
| Voice recordings | **never stored** | see below |

There is no account and no server holding the book. One browser profile is one shop: another shop on another device
cannot see it. Clearing the browser's data deletes the book, so the app asks for backups.

**Settings → Your data** shows these counts on the device itself.

## Audio

- **Built-in voice:** the sound is recorded in memory, turned into text on the device, and dropped at once. It is never
  written to storage and never sent anywhere.
- **The browser's own recognition** (Chrome, Edge, Safari), used first while online: the browser may send the sound to
  its maker, under the browser's own policy.
- **Google Gemini**, only in your own copy with a key, never on the public website: used when the browser cannot hear, or first if "Smart" is chosen
  in Settings → Voice typing. The sound, and the customers' names and plans, go to Google. Typed sentences are sorted
  the same way. Phone numbers, addresses and dues are not sent. Turn it off in Settings → Online understanding.
- **Wispr Flow API**: only on a self-hosted server with `WISPR_API_KEY` set; the sound and the shop's names are sent to
  Wispr. Off by default, and impossible on the public website.
- The submission proposed keeping audio for seven days. **The app keeps none**, which is stricter; there is no audio to
  review later.

## The app PIN

- Optional. When set, it is needed for: backups, restoring, spreadsheet and statement exports, erasing the book or
  loading the demo, changing the UPI ID or the large-amount limit, and changing the PIN itself.
- "Ask when the app opens": nothing of the book is drawn until the PIN is given, and the app locks again after five
  minutes in the background.
- A fingerprint or face (WebAuthn, the device's own sensor) can stand in for the PIN on devices that have one.
- Five wrong tries wait 30 seconds; every wrong try is in the activity log.
- The PIN is stored as PBKDF2-SHA-256 (200,000 rounds, random salt), never as itself.

**What it does not do:** the book in the browser's storage is **not encrypted**. Somebody with the unlocked phone and the
browser's developer tools could read it. The PIN guards actions inside the app; the phone's own screen lock guards the
device. Encryption of the stored book is on the roadmap.

## Backups

A backup can have a password. It is then encrypted with AES-256-GCM, with a key made from the password by PBKDF2
(200,000 rounds). A wrong password or a changed file is refused and changes nothing.

## Safe voice behaviour

- Nothing that changes money is saved without a read-back and a clear yes; large amounts (from a limit the shop sets)
  need a second yes.
- A name that fits several customers always asks; a nickname can never name two people.
- The lock screen can only add. It never shows or says a balance (unless the shop turns that on), never settles,
  removes, shares or changes a delivery, and everything added there waits in **Review**.
- Read-backs never use robotic voices.

## Activity log

Exports, statements and links sent, bills sent, backups, restores, settings changes, PIN changes, wrong PINs, nicknames
and forgotten words are written to the activity log (Settings → Activity), with the time and where it was done. The last
500 are kept. Money itself needs no log: the ledger is append-only.
