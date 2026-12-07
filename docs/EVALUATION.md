# Evaluation

Four kinds of evidence, **reported separately and never added together**, as the evaluation plan asks. The targets are
the ones proposed in the submission; a target counts as met only where it was measured, and only for what was measured.

| Kind | What it shows | What it does not |
|---|---|---|
| 1. Simulated conversations | the safety rules hold in 24,000 random conversations | anything about real language use |
| 2. Typed, labelled sentences | understanding: intent, amount, customer, safe writes | speech recognition |
| 3. Computer-generated speech | the whole path from sound to entry works | real voices, accents, noise |
| 4. Real recordings (public datasets) | speech recognition on real voices | shop speech, noise, mixed Hindi and English |

**No real-shopkeeper or in-shop test has been done yet.** See [FIELD_TEST.md](FIELD_TEST.md).

## 1. Simulated conversations

`tests/fuzz.test.ts`: 2,000 random conversations in each of the 12 languages, built from the shop's vocabulary and from
deliberately broken input. In every one: nothing crashes, money is saved only right after a read-back and only by a clear
yes, the amount saved is the amount on the card, and a locked phone never settles, shares, shows, teaches, buys or
changes a delivery. **Result: all 24,000 pass.**

## 2. Typed, labelled sentences

`npm run evaluate` scores [`tests/eval/sentences.json`](../tests/eval/sentences.json) against the demo shop; the critical
ones are a release blocker in `tests/eval.test.ts`. The set covers duplicate names, nicknames, flat numbers, places,
fractions ("paune do sau"), relative dates, plans, refusals ("nahi liya"), invalid input, and all 12 languages.

App 2.0.0, test set 2026-12-07.2, run on 2026-12-07. 72 typed sentences, 25 of them critical.

| Group | Sentences | Intent | Amount | Customer | Asked again | Wrong entry saved |
|---|---|---|---|---|---|---|
| **All** | 72 | 100.0% | 100.0% | 100.0% | 6.9% | 0 |
| Critical | 25 | 100.0% | 100.0% | 100.0% | 20.0% | 0 |
| Language: bn | 2 | 100.0% | 100.0% | 100.0% | 0.0% | 0 |
| Language: en | 7 | 100.0% | 100.0% | 100.0% | 0.0% | 0 |
| Language: gu | 1 | 100.0% | 100.0% | 100.0% | 0.0% | 0 |
| Language: hi | 53 | 100.0% | 100.0% | 100.0% | 9.4% | 0 |
| Language: kn | 1 | 100.0% | 100.0% | 100.0% | 0.0% | 0 |
| Language: ml | 1 | 100.0% | 100.0% | 100.0% | 0.0% | 0 |
| Language: mr | 1 | 100.0% | 100.0% | 100.0% | 0.0% | 0 |
| Language: or | 1 | 100.0% | 100.0% | 100.0% | 0.0% | 0 |
| Language: pa | 1 | 100.0% | 100.0% | 100.0% | 0.0% | 0 |
| Language: ta | 2 | 100.0% | 100.0% | 100.0% | 0.0% | 0 |
| Language: te | 1 | 100.0% | 100.0% | 100.0% | 0.0% | 0 |
| Language: ur | 1 | 100.0% | 100.0% | 100.0% | 0.0% | 0 |

- **Amount** counts only sentences that should save money (51); it is exact, after one yes (and a second yes for a large amount).
- **Customer** counts sentences that name somebody (61); for a name that fits several people, or nobody, "right" means the app asked.
- **Wrong entry saved** is the silent error rate: money saved that differs from the label. Saved before a yes: 0.

**Every sentence was handled as labelled.**

<details><summary>By type of sentence</summary>

| Group | Sentences | Intent | Amount | Customer | Asked again | Wrong entry saved |
|---|---|---|---|---|---|---|
| Type: accent | 1 | 100.0% | 100.0% | 100.0% | 0.0% | 0 |
| Type: alias | 1 | 100.0% | 100.0% | 100.0% | 0.0% | 0 |
| Type: alias-teach | 1 | 100.0% | — | 100.0% | 0.0% | 0 |
| Type: ambiguous | 3 | 100.0% | — | 100.0% | 100.0% | 0 |
| Type: balance | 2 | 100.0% | — | 100.0% | 0.0% | 0 |
| Type: bare-amount | 1 | 100.0% | — | 100.0% | 100.0% | 0 |
| Type: confusable | 1 | 100.0% | 100.0% | 100.0% | 0.0% | 0 |
| Type: credit | 3 | 100.0% | 100.0% | 100.0% | 0.0% | 0 |
| Type: delivery | 2 | 100.0% | — | 100.0% | 0.0% | 0 |
| Type: devanagari | 6 | 100.0% | 100.0% | 100.0% | 0.0% | 0 |
| Type: direction | 4 | 100.0% | 100.0% | 100.0% | 0.0% | 0 |
| Type: flat | 2 | 100.0% | 100.0% | 100.0% | 0.0% | 0 |
| Type: fraction | 5 | 100.0% | 100.0% | 100.0% | 0.0% | 0 |
| Type: half | 1 | 100.0% | 100.0% | 100.0% | 0.0% | 0 |
| Type: history | 1 | 100.0% | — | 100.0% | 0.0% | 0 |
| Type: invalid | 2 | 100.0% | — | — | 0.0% | 0 |
| Type: large | 1 | 100.0% | 100.0% | 100.0% | 0.0% | 0 |
| Type: not-happened | 3 | 100.0% | — | — | 0.0% | 0 |
| Type: order | 1 | 100.0% | — | — | 0.0% | 0 |
| Type: payment | 3 | 100.0% | 100.0% | 100.0% | 0.0% | 0 |
| Type: payment-mode | 2 | 100.0% | 100.0% | 100.0% | 0.0% | 0 |
| Type: place | 1 | 100.0% | 100.0% | 100.0% | 0.0% | 0 |
| Type: plan | 2 | 100.0% | — | — | 0.0% | 0 |
| Type: purchase | 1 | 100.0% | — | — | 0.0% | 0 |
| Type: regional | 12 | 100.0% | 100.0% | 100.0% | 0.0% | 0 |
| Type: remove | 3 | 100.0% | 100.0% | 100.0% | 0.0% | 0 |
| Type: settle | 1 | 100.0% | 100.0% | 100.0% | 0.0% | 0 |
| Type: slang | 3 | 100.0% | 100.0% | 100.0% | 0.0% | 0 |
| Type: small | 1 | 100.0% | 100.0% | 100.0% | 0.0% | 0 |
| Type: todo | 1 | 100.0% | — | — | 0.0% | 0 |
| Type: unknown | 1 | 100.0% | — | 100.0% | 100.0% | 0 |

</details>

**Caveat:** the sentences were written by the developer, who knows how the app works. They are a regression set, not an
independent measurement; the 10 languages other than Hindi and English have one or two sentences each.

## 3. Computer-generated speech

Shop sentences spoken by a speech synthesiser (Supertonic 3, three voices), turned back into text by the built-in models,
then given to the app:

- 72 sentences (48 Hindi, 24 English): 62 gave the right entry, 10 (all English, mostly names heard wrongly) made the app
  ask again, **none gave a wrong entry**.
- 27 delivery, account and repayment sentences in Hindi: 25 understood; one became a to-do card, one asked again; none
  touched money.
- 60 spoken Hindi amounts read back by the app's natural voice and recognised again: 60 right.
- The built-in voice in real Chrome and Firefox, with Chrome's real microphone code: right customer, amount and direction
  for every tap and hold tested (`npm run test:voice`, `npm run test:mic`).

## 4. Real recordings

Speech recognition only (share of words wrong), on public recordings of real people reading:

| Hindi | Bengali | Marathi | Telugu | Tamil | Gujarati | Urdu | Kannada | Odia | Malayalam | Punjabi | English |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 14% | 17% | 19% | 26% | 29% | 21% | 21% | 17% | 25% | **41%** | 17% | 8% |

(Google FLEURS, 15 recordings per language.) On 25 further recordings each of Hindi and of Indian-accented English
(`TheAIchemist13/hindi_asr_dataset`, `En1gma02/indian_accent_english`): 16.5% and 3.4% of words wrong; the right
language was chosen for all 50. These are clear, read recordings, not shop speech.

## Targets

| Metric | Target | Measured | Where |
|---|---|---|---|
| Intent accuracy | ≥ 95% | 100% | typed sentences only |
| Amount accuracy | ≥ 98% | 100% | typed sentences only |
| Customer resolution | ≥ 97% | 100% | typed sentences only |
| Clarification rate | ≤ 15% | 6.9% (20% on the critical set, by design) | typed sentences only |
| Silent error rate | ≤ 1% | 0 wrong entries | typed sentences, generated speech, 24,000 simulated conversations |
| Median entry time | ≤ 8 s | not measured with people | the app now measures it on the device (Settings → Field test numbers) |
| Lock-screen reach | ≤ 2 s | not measured | Android app on hold |
| Four-week shop retention | ≥ 60% | not measured | needs the pilot |

## Reproducing

```bash
npm ci && npm run build
npm test                 # includes the simulated conversations and the critical sentences
npm run evaluate         # the table above
npm run test:e2e         # the app in Chrome
npm run test:mic         # speech with Chrome's real microphone code (downloads about 205 MB)
```
