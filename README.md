# Parchi

A scribe for a busy Indian OPD. It listens to the consultation, writes the slip, and shows the doctor only what needs a decision.

## Put it online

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

1. **Listen.** While recording, a short list shows what hasn't been said yet: allergies, strength, how often, days, when to come back. The browser cuts audio at pauses into clips under 30 seconds and sends each one during the visit. Silent clips are never sent.
2. **Write.** One AI call turns the words into short lines and medicines. Every item must carry the exact words it came from. Anything not said stays blank.
3. **Check, in plain code** (`lib/checks.ts`). Is the quote in the transcript? Was that number spoken? Does the frequency match? Is that strength sold? Then allergies, repeated ingredients, child doses, pregnancy, kidney disease and a short list of dangerous pairs.
4. **Look for gaps.** A second AI call lists facts in the conversation that aren't on the slip.
5. **Approve.** Blocked until every red item is fixed or confirmed.
6. **Print.** Dose instructions in 8 languages come from fixed phrases, not from the AI. Sun and moon pictures show when to take each one.

Visits, medicine sets and habits stay in the browser. There is no database.

## Tests

- `npm test`: the safety rules, with no key needed.
- `npm run eval -- <address>`: 12 hard consultations against the real AI.
- `tests/mock-ai.mjs`: a stand-in for Gemini. Run it, then start the app with `GEMINI_API_KEY=x GEMINI_BASE_URL=http://localhost:4010/models`.

## Limits

The medicine list is short and hand-written. It catches likely mistakes and is not a prescribing reference. No doctor has reviewed it. The regional-language phrases need a native reader's check before real use.
