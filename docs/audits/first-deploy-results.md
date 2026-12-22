# The first production deploy (results)

22 December 2026. `74f3cbb` went live first, `4ee8125` added a fixed place for the Worker, and the change that comes with this page takes that place away again.

## The live site works

- Every signed-out check in step 9 of [the runbook](../runbooks/first-deploy.md) passed on both versions.
- On a Pixel 9 (Chrome, Airtel mobile data): Google sign-in, the Feed, thumbnails and a real upload all worked.
- The weekly backup ran with a key that reaches only the backups bucket.

## Where visitors enter Cloudflare

Airtel home broadband and Airtel mobile data both enter Cloudflare in Marseille (`MRS`) for this site, on Cloudflare's Free plan. The same broadband enters in Mumbai (`BOM`) for Cloudflare's own site. A Worker runs where the visitor enters, so its database calls go from France to Mumbai and back.

The app cannot change where a visitor enters. The provider and Cloudflare's plan decide it.

## Tried and undone: running the Worker in Mumbai

`placement: { region: "aws:ap-south-1" }` did run it in Mumbai (`cf-placement: remote-BOM`). Laptop, signed out, open connection, medians of 12 (two rounds for the second version):

| | Runs where the visitor enters | Runs in Mumbai |
|---|---|---|
| One database call | 116 to 128 ms | 24 to 42 ms |
| `/` first byte | **315 ms** | 443 and 435 ms |
| `/login` first byte | **282 ms** | 438 and 400 ms |
| `/archive` first byte (sent to sign-in) | **286 ms** | 404 and 407 ms |
| `/privacy` first byte (no database call) | **165 ms** | 378 and 370 ms |

It saved about 95 ms on each database call and added about 210 ms to every request. That pays only for three or more calls one after another, and [Fix 2](speed-fix-2-results.md) had already brought every member page down to one on the server. So it is removed.

**After it was removed** (`3cea6c8`, same laptop, two rounds): `/` 329 and 310 ms, `/login` 311 and 293 ms, `/archive` 297 and 296 ms, `/privacy` 167 and 165 ms. All back to where they were.

**Not proven:** the signed-in screens and photographs were measured only with the Worker in Mumbai, so their gain from undoing it is expected, not measured. A thumbnail makes two calls in a row (database, then storage), so it may change little. An upload makes many, and may get slower.

## Signed in, on the phone, with the Worker in Mumbai

Airtel mobile data, cache off, medians of 6 loads (48 thumbnails).

| | Total | In the Worker | Of which |
|---|---|---|---|
| Feed, first byte | 614 ms | 50 ms | `viewer_context` 43 ms |
| Me, first byte | 739 ms | 32 ms | `viewer_context` 32 ms |
| Settings, first byte | 724 ms | 92 ms | `viewer_context` 92 ms |
| A thumbnail | 864 ms | 244 ms | database 53 ms, `r2-read;desc="binding"` 177 ms |
| The Feed's list, straight from the phone to Supabase | 228 ms | | |

- **Most of the wait is the network, not the app.** A request that never leaves Cloudflare's entry point took 318 ms from the phone.
- **Storage through the binding:** 177 ms, against 212 ms through the signed path from a laptop ([Fix 4](speed-fix-4-results.md)). The bucket is in `APAC`, which does not say it is in Mumbai.

One upload took 6.9 s from sending to answer (without the time the phone took to shrink the picture), 5.0 s of it in the Worker:

| Step | Time |
|---|---|
| Photo check (`ai`, three pictures) | 2,803 ms (added up) |
| The three files (`r2-save`) | 927 ms, against 1,903 ms one after another (`r2-write;desc="binding x3"`) |
| Database (`db-photos`, 3 calls) | 497 ms (added up) |
| Session (`auth-user`, `auth-jwks`) | 374 ms and 318 ms |

## Found on the way, not changed here

- **HEIC on Android.** Chrome on the phone cannot open a HEIC file, so the photograph was not sent. The form gives the reason beside the photograph, but the message next to the button only offers a Retry that cannot work.
- **Old addresses.** The home router still answered with Hostinger's parking page after the nameserver change, with almost 23 hours left on its timer.

## CPU time: over the Free plan's 10 ms

Read from Cloudflare's own records for all three versions on the first day: 1,514 requests, most of them these tests and the scanners that visit every new site.

| | Requests | Median | 90th percentile | 99th percentile |
|---|---|---|---|---|
| All | 1,514 | 10.7 ms | 48 ms | 192 ms |
| Answered 200, Worker already running | 857 | 12.7 ms | 31 ms | 113 ms |
| Worker just starting | 242 | 12.1 ms | 158 ms | 257 ms |
| Redirects from the other names | 280 | 0.5 ms | 0.9 ms | 3 ms |

- 794 of the 1,514 went over 10 ms. The one real upload took about 53 ms (matched by its time and length).
- **None failed.** Every request ended in success, except 4 whose visitor left early. Cloudflare says a Worker may go over for a while on time it saved earlier, but it promises nothing: a request that is stopped shows the visitor "Error 1102".
- The records do not say which page a request was for.

So [Fix 3](speed-fix-3-results.md) did what it set out to do (an upload no longer needs hundreds of milliseconds), but drawing a page on the server alone is often over the limit. The two ways out were Workers Paid (from $5 a month for the account, 30 seconds of CPU a request) or a sprint that makes the pages cheaper to draw. Sunil took Workers Paid the same day. The limit is fixed at deploy, so it applies from the first deploy after that.
