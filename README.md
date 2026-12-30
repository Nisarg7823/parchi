# Parchi

A scribe for a busy Indian OPD. It listens to the consultation, writes the slip, and shows the doctor only what needs a decision.

## Two modes

| | Demo | Clinic |
|---|---|---|
| Turned on by | nothing, it is the default | `PARCHI_MODE=clinic` and four Supabase settings |
| Sign-in | none | each doctor and assistant has their own |
| Visits are kept | in this browser only | in the clinic's database, with a copy on the doctor's device |
| Real patients | never | after the steps in `docs/setup-clinic.md` |

If a clinic setting is missing, the app switches itself off (503). It never falls back to demo.

In clinic mode there is also: the patient's yes or no before anything is recorded, a history of every change to a slip, a daily AI spending limit for each doctor, a front desk screen at `/desk`, and alerts that carry codes only.

## Put the demo online

For a clinic, follow `docs/setup-clinic.md` instead.

1. Get a Gemini key (aistudio.google.com/apikey) and a Sarvam key (dashboard.sarvam.ai). A Groq key is an optional backup.
2. In this folder:

       npm install
       npx vercel
       npx vercel env add GEMINI_API_KEY production
       npx vercel env add SARVAM_API_KEY production
       npx vercel --prod

3. Test the live link with hard cases:

       npm run eval -- https://your-link.vercel.app

4. Open the link in a private window and on a phone, and record a visit. If Vercel asks you to log in, turn off Deployment Protection for the project.

To run it on your own machine, copy `.env.example` to `.env.local`, fill in the keys, then `npm run dev`.

## How it works

0. **Old papers (optional).** A photo of an old prescription, strip or lab report is read into a list. Nothing goes on the slip until the doctor taps it. The photo isn't kept.
1. **Listen.** While recording, a short list shows what hasn't been said yet: allergies, strength, how often, days, when to come back. The browser cuts audio at pauses into clips under 30 seconds and sends each one during the visit. Silent clips are never sent.
2. **Write.** A first draft is written while they are still talking, so the slip is there at Stop. The last words are then added. One AI call turns the words into short lines and medicines. Every item must carry the exact words it came from. Anything not said stays blank.
3. **Check, in plain code** (`lib/checks.ts`). Is the quote in the transcript? Was that number spoken? Does the frequency match? Is that strength sold? Then allergies, repeated ingredients, child doses, pregnancy, kidney disease and a short list of dangerous pairs.
4. **Look for gaps.** A second AI call lists facts in the conversation that aren't on the slip.
5. **Approve.** One panel lists everything open: red "Stop" items first, then blanks, then amber "Check" items. Approve stays off until the list is empty (`CHECKS_BLOCK` in `lib/checks.ts` lets amber checks stop blocking). An allergy can be overridden only with a reason, which is kept in the saved visit and never printed. Changing a medicine clears the confirmations given for the old one.
6. **Print.** Dose instructions in 8 languages come from fixed phrases, not from the AI. Sun and moon pictures show when to take each one.

## What is stored where

| | Demo | Clinic |
|---|---|---|
| Slips and transcripts | this browser (the last 300) | the database. A copy of recent ones stays on the doctor's device until they sign out |
| Audio | on the device until it becomes text, then deleted | the same. It is never stored on the server |
| Photos of old papers | not kept | not kept |
| Letterhead, habits, medicine sets | this browser | the database, for each doctor |
| Consent, change history, waiting list, spending | not used | the database |
| Medicine names a doctor confirmed | this browser | the database, for the whole clinic |
| Passwords | none | Supabase. Parchi never stores them |

Speech goes to Sarvam or Gemini, and the words go to Gemini (or Groq, if you set a key) to write the slip. The service worker saves the app's own files and the medicine list for use without internet. It never saves anything from `/api`.

## Without internet

After one visit online the app opens without internet, for a day after the last sign-in check. The doctor can write by hand, approve and print. Slips wait on the device and are sent later, and it says "Saved" only once the server has them.

## Medicine names

Names have four levels: **reviewed** (the hand-written list), **confirmed** (a doctor in this clinic said what it is), **listed** (from an imported list, shown with a check) and **unknown** (a stop). `npm run build-medicines` makes the imported list from the two files described in `data/README.md`. It keeps about 76,000 names and drops every brand whose ingredient list may be incomplete, so a combination is often "unknown" rather than wrong.

## Tests

- `npm test`: the safety rules, the database rules and every API route, with no key needed.
- `npm run clinic`: try the clinic version on `localhost:3000` with one-tap logins and made-up data that is gone when you stop it.
- `npm run build && npm run test:browser`: the whole app in a real browser, at a desktop and a phone size.
- `/speech-test` (only with `npm run dev`): read 12 short lines aloud and see what was heard. The whole set costs about ₹2.
- `npm run eval -- <address>`: 12 hard consultations against the real AI.
- `tests/mock-ai.mjs`: a stand-in for Gemini. Run it, then start the app with `GEMINI_API_KEY=x GEMINI_BASE_URL=http://localhost:4010/models`.

## Limits

The medicine list is short and hand-written. It catches likely mistakes and is not a prescribing reference. No doctor has reviewed it. The regional-language phrases need a native reader's check before real use.
