# When the app breaks for a member

Since Phase 16 the app reports its own faults to [Sentry](https://sentry.io), in the project `ajinkyans` and its own team. This page says where to look, what an alert means, how to quiet one, and how to switch it all off. The code: `apps/web/lib/diagnostics.ts` is the way in, and `packages/core/src/diagnostics.ts` decides what a report may say.

This file holds settings only. Never put a key or token in it: the repository is public.

## Where to look

1. An email from Sentry says that something new broke and that Sentry counts it as high priority. A fault of lower priority sends no email, so look at Issues now and then as well. Open it, or go to Sentry, Issues, project `ajinkyans`.
2. The title is the kind of fault and, in brackets below, where it was. The tags on the right say the rest.

| Tag | Means |
|---|---|
| `area` | What the member could not do: see the table below |
| `side` | `browser` or `server` |
| `step` | How far it had got |
| `status` | The number a server answered with |
| `code` | The database's or the sign-in service's short code for it |
| `route` | The address on the server, with a `*` for every id, year or token |
| `release` | The commit that was live. `git show <release>` shows it |

## What an alert means

| Title | What happened | Look first at |
|---|---|---|
| `TypeError`, `ReferenceError` and the like, `area: screen` | A screen broke and nobody caught it. The member may see an empty page | The lines Sentry shows, at that release |
| `RejectionError`, or any of the above, `area: promise` | Something failed in the background with nobody listening | The same |
| `UploadError` | A photograph was given up on after five tries on a working line. `limit`: a member reached the hour's or the day's number of photographs and was asked for a check, or added too many in ten minutes. `botCheck`: that check failed, or could not be had | `status`: 5xx is our server or Cloudflare, none is the line. Many `limit` in one day: a very busy member, or a stolen account |
| `UploadError`, `step: heic` | A HEIC was not opened by the app's own decoder, on a phone or computer whose browser opens none. `heic_not_loaded`: the decoder did not arrive after three tries, and the member can choose Retry. `heic_crashed`: it broke down, or the phone had too little memory. `heic_timed_out`: it was stopped after a minute. `heic_unreadable`: the file is broken, or of a new kind | `code`. Many `heic_not_loaded` after a deploy: the files in `_next/static/workers`. Many `heic_unreadable`: a new iPhone may write a kind the decoder does not know, so look for a newer version ([third-party.md](../third-party.md)) |
| `SignInError` | A sign-in stopped. `botCheck`: Turnstile gave nothing, `request`: our check refused or did not answer, `provider`: Google or Apple, `exchange`: Supabase did not accept what they sent back, `viewer`: the profile could not be read | Turnstile, Google and Supabase status pages, then `code` |
| `SignOutError` | A sign-out was not finished. The phone was cleared, the member was told, and the app tries again each time it is opened. `request`: Supabase did not say that it was done. `finish`: the database did not say that the older sign-ins are gone. `keep`: it could not be remembered on that phone, or one more made the oldest of several make way | `status` and `code`. `request`: Supabase's status page. `finish` with `42883` or `PGRST202`: the migration `20270108120000_kept_photos_and_sign_outs` is not applied; with `42501`: Supabase no longer lets the database's owner delete from `auth.sessions` |
| `ConnectError` | A member could not connect a second sign-in in Settings. `ask`: the database did not take the request, `request`: Supabase refused to start, `provider`: Google or Apple, `exchange`: Supabase did not accept the return, `viewer`: the return was for another account, and the session was ended | `code`. `manual_linking_disabled`: the switch in Supabase is off ([security settings](security-settings.md#sign-in-supabase-apple-and-google)) |
| `AppleOffError` | Apple's sign-in could not be switched off, so that member's account was not deleted. `provider`: Apple's page, `token`: Apple did not accept our request, `revoke`: Apple did not switch it off | `code`. `invalid_client`: Apple's secret has run out or is wrong: [renew it](security-settings.md#renewing-apples-secret) |
| `TagsError` | School numbers were not saved. `request`: no answer reached the phone, `save`: the database refused | `code`, in the database's logs of that minute |
| `TagsError`, `step: remove` or `removable` | `remove`: a tag was not taken off. From the browser, no answer reached the phone. From the server, the database refused for a reason the app has no answer for. `removable`: the app could not read which tags a member may remove, so their buttons did not show | `code`. `42883` or `PGRST202`: the migration `20270104120000_remove_tags` is not applied |
| `TagsError`, `step: email` | Tag emails were not sent. The tags are saved and the bell shows them | `code`: the database did not say which may go, so none went; `42883` or `PGRST202`: the migration `20270105120000_daily_limits` is not applied. No `code`: Resend did not take them. They are not tried again; look at Resend's status page and its limits |
| `ProfileError` | The database refused a new or changed profile that the form had let through. `23514`: one of its rules on names, lengths or years | `code`. The app's rules (`packages/core/src/schemas.ts`) and the database's have drifted apart |
| `ReportError` | The database refused a member's report of a photograph for a reason the app has no answer for | `code`, in the database's logs of that minute |
| `UploadError`, `step: save` | The database refused the post a photograph was to go in, its caption among it | `code`. The same drift as `ProfileError` |
| `PhotoCopiesError` | The hourly copying of photographs. `list`: a bucket could not be read, `copy`: a file was not copied, `behind`: this week's set is not whole after a day, `gone`: many photographs' files left live storage within a week | [Photograph copies](photo-copies.md#when-sentry-writes). **For `gone`, look the same day** |
| Missed check-in for `ajinkyans-photo-copies` | The hourly copying has not run to its end for three hours | [Photograph copies](photo-copies.md#when-sentry-writes) |
| `DatabaseBackupError` | `late`: there is no new weekly copy of the database for 8 days. `list`: the bucket with the copies could not be read | GitHub, Actions, "Weekly database backup": run it by hand, then find out why it stopped. **Do it within the week**: old copies are deleted after 35 days |
| `PhotoErasureError` | The daily erasing of removed photographs' files failed. They are tried again the next day | `code`. `42883` or `PGRST202`: the migration `20261229120000_photo_erasure` is not applied |
| `PhotoErasureError`, step `list` or `behind` | `list`: the nightly look for files that belong to no photograph failed. `behind`: so many have no record (`count`) that nothing was erased | [Files that belong to no photograph](photo-copies.md#files-that-belong-to-no-photograph) |
| `AdminRecordError` | The daily forgetting of old lines in the record of admin actions failed. It is tried again the next day | `code`. `42883` or `PGRST202`: the migration `20261230140000_admin_actions` is not applied. [The record](admin-actions.md) |
| `WatchError` | The hourly look for what is unusual failed. It is tried again the next hour | `code`. `42883` or `PGRST202`: the migration `20270102140000_reading_pace` is not applied |
| `ServerError` | An answer of 500 or more, or an error thrown while making a page | `route` and `status`, then Workers logs of that minute |

One member with one bad report is often a bad line or an old browser. The same fault from many, or straight after a deploy, is ours: undo the deploy ([first deploy](first-deploy.md#if-something-is-wrong-after-a-deploy)) and then look.

**A `TypeError` in vinext's `readAppElementsMetadata`** (seen once, on 26 December 2026) is a browser from before the spring of 2022: Safari before 15.4, Chrome before 93. The place it names, line 444, column 28, is `Object.hasOwn`, which those do not have. Nothing of ours is broken, and the page still shows, but its buttons do not work there. Many of them would mean that members use phones that old.

**Words withheld** means the error had words of its own and they were not sent, because they could have held something about a member. Only sentences that browsers write themselves are let through.

## Alerts about what is unusual

These are not faults. Something happened that is rare and worth a look. Each holds a number (`count`) and nothing of who it was. Sentry writes once a day for each kind, however often it happens that day.

| Alert | What happened | Then |
|---|---|---|
| `NewAdminAlert` | Somebody became an admin in the last hour. `count`: how many | [The record](admin-actions.md) says who, and how it was done. **If it was none of you, act the same day**: [a bad day](bad-day.md) |
| `ManyRemovalsAlert` | One person removed 30 photographs or more within an hour. `count`: how many | The record, if it was an admin. A member who clears out their own is no harm. Files stay for a while: [photograph copies](photo-copies.md) |
| `FastReadingAlert` | Members opened 300 pages or more of the Feed, held photographs or notices within an hour. `count`: how many members | The query below. At 600 pages the database answers that member no more until the hour is over |
| `ManyPhotographsAlert` | One member opened more than 120 large photographs within a minute. Nothing is refused | Look at who is reading fast, below, and whether it goes on |
| `ManyRefusalsAlert` | More than 100 requests were refused within a minute, everybody's together: not signed in, no right to it, or too fast | Cloudflare, `ajinkyans.com`, Security, Events. A single day of it is often a robot |

Who read fast, in the Supabase SQL Editor. This only reads. The result names members: never paste it in the repository, an issue or a pull request.

```sql
select member.username, pace.pages, pace.hour at time zone 'Asia/Kolkata' as hour_in_india, pace.fast_at at time zone 'Asia/Kolkata' as last_fast
from public.reading_pace pace
join public.profiles member on member.id = pace.member_id
where pace.fast_at is not null
order by pace.fast_at desc
limit 20;
```

The numbers: `READING_PACE` and `REMOVALS_ALERT` in `packages/core/src/constants.ts` (the migration has them too), and `apps/web/lib/alert-limits.ts`. The two that are counted in a minute are counted by Cloudflare, at each of its locations and nearly, not exactly.

To see that all five arrive: `pnpm --filter web try:alerts` sends one of each, with `alert-test` as its release. Then choose Resolve for each.

## Too many alerts

- One fault that is known and harmless: open it and choose Archive, "until it occurs again 100 times" or "forever". That stops its emails.
- A fault that has been mended: choose Resolve, "in the next release". Sentry writes again only if it returns after that.
- A kind that can never be ours to mend: leave it out in the code, in `isNoFault` (`apps/web/lib/diagnostics-event.ts`), with a test.
- Fewer of everything: turn `share` down in `DIAGNOSTIC_LIMITS` (`packages/core/src/diagnostics.ts`), from 1 for all to 0.1 for one in ten.

## Switching it off

Empty `SENTRY_DSN` in `apps/web/.dev.vars` and deploy. The deploy says "Error reports stay off". Nothing is sent from then on, by the server or by any phone, including pages that are already open: the server drops what they send. Nothing else changes. Put the value back to switch it on.

Faster, with no deploy: in Sentry, project `ajinkyans`, Settings, Client Keys (DSN), switch the key off. Sentry then refuses everything.

## The settings

| Setting | Where | What it does |
|---|---|---|
| `SENTRY_DSN` | `apps/web/.dev.vars`, sent to the Worker by a deploy | The project's address, from Client Keys (DSN). Not a secret, but it is not in the code either. The development server never uses it: only what a deploy made sends reports |
| `SENTRY_ORG`, `SENTRY_AUTH_TOKEN` | `apps/web/.dev.vars`, used by the deploy alone | Let the deploy send Sentry the source maps. The token is an organisation token, which can do nothing else. Without them reports still come, with the names of the built scripts and not our own lines |

In Sentry, set on 26 December 2026: Data Scrubber on, default scrubbers on, IP addresses not stored, spike protection on, only error monitoring in use, and one alert, which sends an email for each high priority issue (read back on 30 December 2026). The free plan keeps 5,000 reports a month and stores them in the United States.

## What keeps it safe

Written before the code, and each line has a test.

| What could go wrong | What stops it |
|---|---|
| A report holds something about a member | A report is built from a short list of allowed facts, not cleaned of forbidden ones. The browser does it, our server does it again, and Sentry's scrubbers are a third net. There is no field for a member, so deleting an account leaves nothing behind |
| Somebody floods the address to use up the month's reports | 5 a minute from one address, and 10 a minute in all from browsers and 10 from the server, counted by Cloudflare at each of its locations and nearly, not exactly. If it cannot count, nothing goes through. An open page sends at most 5. Somebody who kept at it for hours could still use up the month: then reports stop until the next one, and the app itself is not touched |
| Somebody sends junk or something huge | Over 64 KB is refused before it is read. Only one error of the exact shape is taken: no files, no recordings |
| Somebody uses the address to reach another server | Reports go only to the project in our own setting. An address inside a report is ignored |
| Another site has its visitors send reports | Only our own pages may |
| Our code is published | The deploy takes the source maps out before anything is sent, and stops if one is left. No script says that there is one |
| Reporting a fault causes another | It never throws, never waits, is never tried again, and a report about reporting is not made |

The page talks to no new site: reports go to `/api/v1/diagnostics` on our own address, so the content policy did not change.

## Checking that it works

On the live site, open the browser's console and run this. It breaks nothing.

```js
window.dispatchEvent(new ErrorEvent("error", { error: Object.assign(new TypeError("Load failed"), { stack: "" }) }));
```

Within a minute Sentry shows a `TypeError: Load failed`, `area: screen`, with the live commit as its release. It must show no name, email, address of a page or IP address. Then choose Resolve.
