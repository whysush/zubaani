# Field test plan

What has not been measured yet, and how to measure it. Nothing here has been run.

## 1. Real-speaker sentences

- **At least 500 sentences from at least 10 speakers**: shopkeepers and family members who run the counter; men and
  women; different ages; Hindi and Hinglish first, plus at least one regional language (Bengali or Marathi have the most
  speakers among the 10).
- **In real shops**, at normal speaking speed, with the shop's own noise: customers, traffic, a television.
- **Content:** each speaker reads a card set and also speaks freely about real entries. The card set covers duplicate
  names, nicknames, flat numbers, fractions ("dedh sau", "paune do sau"), relative dates, corrections ("nahi, 70"),
  refusals ("nahi liya"), invalid requests and ambiguous commands. Use the categories of
  [`tests/eval/sentences.json`](../tests/eval/sentences.json).
- **Labels:** for each recording, the intended intent, customer, amount and direction, written by somebody who did not
  see the app's answer.
- **Consent:** written consent to record, for a stated purpose, with deletion on request. Keep recordings off the app:
  the app itself keeps no audio.
- **Report** per language and per task: intent, amount, customer, clarification and silent-error rates, with app
  version, device, language and test-set version, exactly as `npm run evaluate` does for typed sentences.

## 2. Shop pilot

- **10–15 shops for about five weeks**, alongside their paper register.
- **Week 0:** install, demo, and one entry of each kind with the shopkeeper. Turn on the PIN.
- **Weekly:** export **Settings → Field test numbers** (times and counts only: no names, amounts or words), compare the
  week's totals with the paper register, and a 15-minute interview: what was hard, what they stopped doing, whether they
  trust the balances.
- **Define "active" before starting:** for example, at least three saved entries on at least four days of the week.
- **Track:** entries saved, median and slowest-10% entry time, clarification rate, corrections (undo and reversals),
  any balance that disagrees with the register (a silent error: treat as a release blocker), and four-week retention.
- **After the pilot:** every problem gets an owner, a fix, and a re-test, and the report states what was not fixed.

## 3. Devices

Before the pilot: the website on three common Android phones (one under ₹10,000) in Chrome, and one laptop each with
Chrome and Firefox. For each: microphone permission, the built-in voice download, a tap and a hold, offline use, and the
PIN with the fingerprint.
