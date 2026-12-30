# Set up Parchi for a clinic

Do these in order. Supabase and Vercel rename their buttons from time to time, so where a name may differ, the step says what to look for.

## 1. Supabase

1. Create a project. Choose the **Mumbai** region (ap-south-1). Keep the database password safe.
2. Under **Authentication**, find the sign-in settings and turn off new sign-ups. Only the clinic's owner adds people.
3. In the project's API settings, turn off the **Data API**. Parchi talks to the database directly and doesn't use it.
4. Open the **SQL Editor**, paste all of `supabase/migrations/001_clinic.sql`, and press **Run**. Run it once.
5. In the database settings, find **SSL** and download the certificate. Save it as `supabase/ca.crt` and commit it. It isn't secret. Without it the app won't connect to the database.

## 2. Keys

Copy `.env.example` to `.env.local` and fill in:

| Setting | Where it comes from |
|---|---|
| `PARCHI_MODE` | write `clinic` |
| `SUPABASE_URL` | the project's address |
| `SUPABASE_PUBLISHABLE_KEY` | API keys, the publishable one |
| `SUPABASE_SECRET_KEY` | API keys, the secret one. Never share it |
| `DATABASE_URL` | **Connect**, then the **transaction pooler** address, with your database password in it |
| `GEMINI_API_KEY`, `SARVAM_API_KEY` | as in the demo |

`.env.local` is never committed.

## 3. The first real check

The database rules were tested on a small local Postgres, not on Supabase itself. Do this before anything else:

1. `npm run add-clinic -- "Clinic name" "Dr. Name" owner@example.com`. It prints a temporary password.
2. `npm run dev`, sign in, and choose a new password.
3. Save one **made-up** patient and approve the slip. Wait for "Saved".
4. Press **Clinic**, add an assistant, and sign out.
5. Sign in as the assistant. You should land on the front desk, and find no way to open that slip.
6. Open `/api/health?deep=1`. It should say `"db":true`.

If any step fails, stop there.

## 4. A second Vercel project

Keep the current link as the demo. Make a new Vercel project from the same code for the clinic, and:

1. Add every setting from step 2 to its environment variables, for Production.
2. `vercel.json` already runs the app in Mumbai (bom1), next to the database.
3. Deploy, then repeat step 3 on the live address.

## 5. Before real patients

- **Paid plans.** When this was written, Supabase's free plan paused after a week without use and had no daily backups, and Vercel's free plan was for non-commercial use only. Check both.
- **Spending limits at Google and Sarvam,** in case a key leaks. Parchi's own limit can't help then.
- **Alerts.** Make a webhook in a Discord channel and set it as `ALERT_WEBHOOK_URL`. Point a free uptime monitor at `/api/health?deep=1` every 5 minutes.
- **Speech.** With `npm run dev` in demo mode (no `PARCHI_MODE`), open `/speech-test` and read the 12 lines.
- **Medicine list.** The imported names are already in `public/medicines.json`. Nobody has reviewed them, so the app always asks the doctor about them. To rebuild it, follow `data/README.md`.
- **People.** A doctor to review the medicine rules, native readers for the consent wording and dose phrases, and a lawyer for privacy and medical device rules.

## Optional: a showcase copy with one-tap login

For interviewers or visitors. Anyone with the link can go in, and all visitors share one patient list, so use a **separate Supabase project and a separate Vercel project** from any real clinic.

1. Do steps 1, 2 and 4 above for the showcase.
2. Run `npm run add-showcase`. It prints two settings.
3. Add both to the showcase project on Vercel and deploy. The login screen now has "Log in as doctor" and "Log in as front desk assistant".

There is no owner button, visitors can't change the shared passwords, and each doctor's daily AI limit still applies. To turn the buttons off, remove the two settings and deploy again.

## Optional: let people sign up

Set `SIGN_UP=open` and deploy. The login screen gets "Create your own clinic". Each sign-up makes a separate, empty clinic that nobody else can see. Limits: $1 of AI a day for each doctor, 5 people in a clinic, 20 new clinics a day (`TRIAL` in `lib/server/mode.ts`), and the whole app's daily limit still applies.

Emails are not checked, and there is no "forgot password" email yet: that needs an email service connected to Supabase. Until then, reset a password under Authentication, Users in Supabase. Keep Supabase's own sign-ups turned **off**: Parchi makes the accounts itself, with the limits above. Remove the setting to close sign-up; existing clinics keep working.
