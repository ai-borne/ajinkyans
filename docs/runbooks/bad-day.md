# The bad day

For the day when somebody got in, or photographs or members' details got out. Follow it from top to bottom. Do not hurry past step 1, and do not delete anything: it may be evidence.

General steps only: the repository is public. Direct links, contacts and where the recovery codes are kept belong in the founder's private sheet, outside this repository.

**Write down the time you noticed.** The time limits in step 6 are counted from it.

## 1. Close the app (5 minutes)

1. **The site.** Cloudflare, `ajinkyans.com`, Security, Security rules: switch on the custom rule `CLOSE THE SITE`. Open the site in a private window: it must say you are blocked.
2. **The database.** Supabase, Settings, General, Project availability: **Pause project**. This stops people who reach the database without the site. The data is kept. Skip this only when nobody can have touched the database.

A photograph that somebody already saw stays on their phone. Nothing here can take it back.

## 2. Save what happened (10 minutes)

Take screenshots, with the time, of: Cloudflare (Audit Log, and the site's Security, Analytics), Supabase (Logs, before pausing if you can), GitHub (the organisation's audit log) and Sentry. Note what you saw, when, and what you did. **CERT-In and the Board ask for exactly this.**

## 3. Lock your own doors

If one of your logins may have been used by somebody else, do these first, or every new key can be stolen again: the two mailboxes, then Cloudflare, GitHub, Supabase, Hostinger, Sentry and Resend. For each: change the password, sign out all other sessions, look for a sign-in method, a key or a connected app that is not yours.

## 4. Change the keys, in this order

Make the new one, put it in its place, check, then delete the old one. If somebody is using the old one now, delete it first. A secret of the site is changed in Cloudflare, Workers, `ajinkyans`, Settings, Variables and secrets.

| | Key | Made in | Used in | What stops for a moment |
|---|---|---|---|---|
| 1 | Supabase secret key | Supabase, API Keys | the site (`SUPABASE_SERVICE_ROLE_KEY`), `.dev.vars` | sharing, uploads, account deletion |
| 2 | Database password | Supabase, Database, Settings | GitHub secret `SUPABASE_DB_URL` | the weekly backup |
| 3 | `PHOTO_LINK_SECRET`, `GLANCE_TOKEN_SECRET` | any new long random text, a different one each | the site | photograph links and family visits |
| 4 | Storage keys | Cloudflare, R2, API Tokens | GitHub secrets `R2_…`, `.dev.vars` | the weekly backup, scripts |
| 5 | Resend key | Resend, API keys | the site (`RESEND_API_KEY`) | tag emails |
| 6 | Google's client secret | Google Cloud, Clients | Supabase, Google provider | signing in with Google |
| 7 | Apple's key | [these steps](security-settings.md#if-the-key-may-have-leaked) | Supabase and the site | signing in with Apple |
| 8 | Turnstile secret | Cloudflare, Turnstile | the site (`TURNSTILE_SECRET`) | forms with the "are you human" check |

The backup passphrase: change the GitHub secret `BACKUP_PASSPHRASE`, and **keep the old one too**, because older backups open only with it.

## 5. Sign every member out

With the project running again and the site still closed:

1. Supabase, SQL Editor: `delete from auth.sessions;`. Nobody can renew a sign-in after this.
2. Supabase, Settings, JWT Keys: **Create standby key**, **Rotate keys**, then **Revoke** the previous one. Passes already handed out stop too. Give it 20 minutes before opening the site, because the site remembers the old key for that long.

A phone that is signed out also deletes the photographs it had not sent yet, so do this only when a sign-in may have been stolen.

## 6. Who has to be told

Read from the official texts on 27 December 2026. **A lawyer should confirm whether and how these apply to a small free site run by one person.** When in doubt, report: both rules let you add details later.

| Who | When | Rule |
|---|---|---|
| **CERT-In**: incident@cert-in.org.in, phone 1800-11-4949 | **within 6 hours** of noticing. Send what you know, the rest later. A data breach or leak always counts | [Directions of 28 April 2022](https://www.cert-in.org.in/PDF/CERT-In_Directions_70B_28.04.2022.pdf), (ii) and Annexure I; [Questions and answers](https://www.cert-in.org.in/PDF/FAQs_on_CyberSecurityDirections_May2022.pdf), 7, 25 and 30; IT Rules 2021, [rule 3(1)(l)](https://www.meity.gov.in/static/uploads/2026/02/550681ab908f8afb135b0ad42816a1c9.pdf) |
| **Every affected member** | without delay | [DPDP Rules 2025](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf), rule 7(1). Law from mid-May 2027; do it before then too |
| **Data Protection Board** | without delay, and in detail **within 72 hours** | the same, rule 7(2). Law from [mid-May 2027](https://www.meity.gov.in/static/uploads/2025/11/c56ceae6c383460ca69577428d36828b.pdf) |

From then on, not telling can cost up to ₹200 crore ([DPDP Act 2023](https://www.meity.gov.in/static/uploads/2024/06/2bf1f0e9f04e6fb4f8fef35e82c42aa5.pdf), Schedule). Look on [MeitY's page](https://www.meity.gov.in/documents/act-and-policies/digital-personal-data-protection-rules-2025-gDOxUjMtQWa) for changes since this was written.

**The message to members** (email, and the batch groups):

> On [date and time] we found that [what happened, in one sentence]. It concerns [which photographs or details] of [whom]. [What was not touched.]
>
> What this can mean for you: [for example, somebody may have seen your photographs or email address].
>
> What we did: [closed the site, changed every key, signed everybody out].
>
> What you can do: [sign in again; be careful with messages that use your name or school; ask us to remove a photograph].
>
> Questions: [name, email address].

Say only what you know. Never guess, and never play it down.

## 7. Bring back what was lost

- Photographs: [photograph copies](photo-copies.md). Copies cannot be deleted by anybody for 30 days, so there is time.
- The database: [bringing the database back](restore-database.md). Choose a backup from **before** the damage.

## 8. Open again

Only when the way in is known and closed. Resume the project, check that you can sign in and see a photograph, then switch off `CLOSE THE SITE`. Afterwards write down what happened and what will be different.
