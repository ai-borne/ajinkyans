# Speed fix 1: ask once, hop once, and measure (results)

Measured on 2026-12-21, from a laptop in India to the Mumbai Supabase project, with the Worker running locally (production build through `vite preview` on port 4174, and `vite dev` on port 5173). Each cell is a fresh browser context (cold cache), signed in as a member, desktop (1280 px) and mobile (412 px, touch, mobile user agent). The scripts are not committed: they were one-off, and the raw numbers are in this file.

**How to read the tables.** First byte is the browser's `responseStart` for the whole navigation, so it includes every redirect. First paint is `first-contentful-paint`. "Content ready" is the largest contentful paint the browser reported; it is noisy (a late image or font moves it), so use first byte and first paint for the comparison. "After" is two passes of 3 runs pooled, because single Supabase stalls (the audit's D12) hit some cells: one dev pass had `/photo/:id` waits of 4.3 s and 10.4 s, and `db-profiles` took 10.3 s in that request's Server-Timing, so the wait was in the database call, not the Worker. One "before" tab switch on the production build timed out after 20 s, a stall of the same kind; its median is of 2.

## Production build


#### preview, desktop (ms, cold cache; before = median of 3 runs, after = median of 6)

| Screen | First byte before | after | First paint before | after | Content ready before | after | Redirects before | after |
|---|---|---|---|---|---|---|---|---|
| `/` | 804 | 269 | 840 | 322 | 2040 | 1224 | 2 | 1 |
| `/enter` | 562 | 315 | 604 | 362 | 1760 | 1354 | 1 | 1 |
| `/archive` | 261 | 134 | 308 | 166 | 1396 | 1176 | 0 | 0 |
| `/me` | 275 | 140 | 344 | 176 | 1496 | 1182 | 0 | 0 |
| `/notifications` | 253 | 141 | 288 | 184 | 288 | 184 | 0 | 0 |
| `/settings` | 285 | 124 | 340 | 166 | 340 | 166 | 0 | 0 |
| `/photo/:id` | 364 | 213 | 408 | 262 | 1048 | 598 | 0 | 0 |
| tab-switch (toUrl / toIdle) | 308 / 308 | 153 / 154 | | | | | | |
| thumbnail (ttfb / total) | 358 / 405 | 290 / 295 | | | | | | |

#### preview, mobile (ms, cold cache; before = median of 3 runs, after = median of 6)

| Screen | First byte before | after | First paint before | after | Content ready before | after | Redirects before | after |
|---|---|---|---|---|---|---|---|---|
| `/` | 766 | 221 | 812 | 266 | 812 | 266 | 2 | 1 |
| `/enter` | 481 | 307 | 524 | 352 | 524 | 352 | 1 | 1 |
| `/archive` | 256 | 150 | 304 | 184 | 304 | 184 | 0 | 0 |
| `/me` | 271 | 147 | 312 | 192 | 312 | 192 | 0 | 0 |
| `/notifications` | 248 | 153 | 288 | 198 | 288 | 198 | 0 | 0 |
| `/settings` | 259 | 150 | 308 | 196 | 308 | 196 | 0 | 0 |
| `/photo/:id` | 372 | 216 | 424 | 262 | 892 | 600 | 0 | 0 |
| tab-switch (toUrl / toIdle) | 264 / 264 | 144 / 144 | | | | | | |
| thumbnail (ttfb / total) | 361 / 390 | 289 / 300 | | | | | | |

## Dev server


#### dev, desktop (ms, cold cache; before = median of 3 runs, after = median of 6)

| Screen | First byte before | after | First paint before | after | Content ready before | after | Redirects before | after |
|---|---|---|---|---|---|---|---|---|
| `/` | 812 | 256 | 840 | 284 | 840 | 1410 | 2 | 1 |
| `/enter` | 705 | 323 | 736 | 356 | 736 | 932 | 1 | 1 |
| `/archive` | 318 | 174 | 344 | 206 | 344 | 796 | 0 | 0 |
| `/me` | 313 | 175 | 344 | 210 | 344 | 210 | 0 | 0 |
| `/notifications` | 320 | 277 | 364 | 316 | 364 | 316 | 0 | 0 |
| `/settings` | 320 | 231 | 348 | 258 | 348 | 258 | 0 | 0 |
| `/photo/:id` | 390 | 266 | 424 | 296 | 844 | 670 | 0 | 0 |
| tab-switch (toUrl / toIdle) | 330 / 330 | 189 / 189 | | | | | | |
| thumbnail (ttfb / total) | None / None | None / None | | | | | | |

#### dev, mobile (ms, cold cache; before = median of 3 runs, after = median of 6)

| Screen | First byte before | after | First paint before | after | Content ready before | after | Redirects before | after |
|---|---|---|---|---|---|---|---|---|
| `/` | 766 | 281 | 804 | 312 | 804 | 312 | 2 | 1 |
| `/enter` | 657 | 347 | 692 | 382 | 692 | 382 | 1 | 1 |
| `/archive` | 281 | 157 | 312 | 188 | 312 | 188 | 0 | 0 |
| `/me` | 279 | 186 | 328 | 220 | 328 | 220 | 0 | 0 |
| `/notifications` | 277 | 168 | 312 | 196 | 312 | 196 | 0 | 0 |
| `/settings` | 273 | 217 | 312 | 254 | 312 | 254 | 0 | 0 |
| `/photo/:id` | 340 | 229 | 372 | 264 | 808 | 592 | 0 | 0 |
| tab-switch (toUrl / toIdle) | 287 / 287 | 165 / 165 | | | | | | |
| thumbnail (ttfb / total) | None / None | None / None | | | | | | |

The dev server has no thumbnail row: the measuring script found no thumbnail image on the dev page, so only the production build has one.

## What the Server-Timing header now shows (production build, desktop, after)

- `/`: total;176, rpc-vouching_enabled;70, db-profiles;76, db-notifications;92
- `/enter`: total;132, db-profiles;63, rpc-vouching_enabled;70, db-notifications;52
- `/archive`: total;126, rpc-vouching_enabled;55, db-profiles;69, db-notifications;52
- `/me`: total;128, rpc-vouching_enabled;54, db-profiles;60, db-notifications;64
- `/notifications`: total;139, db-profiles;61, rpc-vouching_enabled;68, db-notifications;65
- `/settings`: total;116, rpc-vouching_enabled;48, db-profiles;59, db-notifications;52
- `/photo/:id`: total;237, db-profiles;152;2 calls, rpc-vouching_enabled;78, db-notifications;53, db-photos;63, db-photo_tags;50
- tab switch (RSC request): `total;dur=4`
- thumbnail: `total;dur=262, db-photos;dur=62, r2-read;dur=196;desc="s3"` (browser-side ttfb 269 ms)

Reading it: a page is now one Supabase round trip of about 50 to 70 ms (the vouching flag, the profile and the notice count run side by side) plus the Worker. The first byte is about 125 to 150 ms, against 255 to 290 ms before. The old second session check and the extra redirect are gone.

## Thumbnail: R2 over the web API versus the database (for the R2 binding decision, audit R15 and D7)

Twelve thumbnail requests on the production build (desktop and mobile), medians of the Server-Timing entries: whole request 281 ms, `r2-read` with `desc="s3"` 212 ms, `db-photos` 63 ms. So the storage read is about three quarters of an image request, and the database call is the roughly 60 ms the audit measured. Two cautions before treating this as the answer for production:

- Here the Worker runs on a laptop, so the S3 call crosses the internet to R2. A deployed Worker sits inside Cloudflare's network, so the S3 path will be faster there.
- The bound bucket cannot be compared on this laptop. Locally the binding is an emulated bucket on disk, not the real one, so its number would look unrealistically good.

The right comparison is one deploy with both paths and Server-Timing on. `r2-read` carries `desc="s3"` or `desc="binding"` for exactly this.

Not measured: one upload (`r2-write` x3 and `ai`). It needs a real photograph saved to the live database, so it is waiting for Sunil to do one.

## Sign-in callback, checked live

With the dev server, a real Google sign-in through `/auth/callback?code=...&next=/enter` answered one 302 straight to `/archive` (no stop at `/enter`). Its Server-Timing was `total 1020 ms, auth-token 719 ms (the code exchange), auth-jwks 84 ms, rpc-vouching_enabled 124 ms, db-profiles 155 ms`. So the new session and the member's profile are both visible on the same client right after the exchange, and `auth-jwks` shows the session was checked here against the project's key. The fallback (stay on `/enter` when no profile can be seen) is covered by unit tests.

## Cloudflare limits against the upload route (report only, nothing changed)

Fetched 2026-12-21 from Cloudflare's docs: [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) (page last modified 2026-12-17), [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/), [R2 Workers API](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/), [R2 limits](https://developers.cloudflare.com/r2/platform/limits/).

| Limit | Free | Paid |
|---|---|---|
| CPU time per request | 10 ms | 30 s default, up to 5 min |
| Memory per isolate | 128 MB | 128 MB |
| Subrequests per request | 50 | 10,000 |
| Simultaneous open connections | 6 | 6 |
| Request body | 100 MB (set by the zone's plan, not the Workers plan) | same |
| Requests per day | 100,000 | 10 million a month included |

The subrequest limit counts calls to R2, KV and D1 as well as `fetch`. R2 itself allows a single put of up to 5 GiB.

**What one upload does** (`app/api/v1/uploads/route.ts`, counted from the code):

- **CPU.** Decoding the photograph and encoding three sizes with Photon took about 0.5 s on a Mac in the audit. That is 50 times the Free plan's 10 ms. Even one decode is far over. CPU limits count computing, not waiting, so the waits on Supabase and R2 are free.
- **Subrequests.** Without tags: sign-in check 1, Turnstile 1, saved-upload lookup 1, profile and vouching flag 2, burst count 1, three R2 puts 3, photo insert 1, AI 1, moderation mark 1 = **12**. With N tagged members who all have an email: 15 + 2N, so a full 20 tags is **55**, over the Free plan's 50 once N reaches 18. A typical upload (up to 5 tags) is about 25.
- **Memory.** The 10 MB file is held as the form data, the file and the byte array. Decoded pixels cost 4 bytes each: a 12 MP phone photograph is about 48 MB, and the 40 MP cap the app allows would be 160 MB, which is over the 128 MB limit **on both plans**. The 3.7 MB lossless master is held on top.
- **Connections.** Three puts one after another, never more than six at once. No problem.

**Can the upload be split to fit the Free plan?** The CPU limit is the blocker, and only moving the encode off the Worker removes it. Options, from least to most change:

1. **The phone resizes before sending** (a canvas in the browser, which also applies the photograph's orientation). The Worker only checks the bytes' type and size, then stores the three files. CPU would be a few milliseconds of checks. The cost: the lossless WebP master (audit R16) is not something a browser canvas makes, so the master would become a high-quality lossy file, which is Sunil's call; and the Worker can no longer trust what it was sent, so it keeps checking the type from the bytes and keeps serving by the key's own type. The Android and iPhone apps would resize with their own image code.
2. **Store the original, encode elsewhere.** The R2 docs say a put can take `request.body` straight through with no buffering, but only when the request carries a Content-Length. That works for a raw upload of the original, not for the current multipart form, which the Worker has to read whole. Something else (a different service, or the phone) then makes the three sizes.
3. **Subrequests** also need a trim for the largest tag lists on Free: send the tag emails from a separate request, so one request stays under 50.

Memory on a 40 MP photograph is a separate limit that applies on Paid too, so the pixel cap or the resize-first step matters either way. The README already says image re-encoding needs the Paid plan, and these numbers agree.

## Security notes

- Reads (the page shell, the photograph image route, the cookie refresh) check the session's signature on the Worker and need no call to the sign-in service. Anything that writes or cannot be undone (uploads, account delete, photograph removal, shares, tags, allow, vouches, founder) keeps asking the sign-in service. A session that was revoked still passes the fast check until its access token expires, about an hour. The database already works the same way: it accepts the access token until it expires.
- The fast check refuses a validly signed token that is not a member's (the anon and service keys), a role or audience other than `authenticated`, and an id that is not a UUID. Any error means signed out. Only `lib/session-claims.ts` may call `getUser` or `getClaims` on the server, and a test enforces it, together with which routes may use the fast check.
- The sign-in callback's `next` rule moved into one tested helper.
- Server-Timing carries only fixed step names and durations: table and function names come from the code, never from ids or values, a name that is not a plain identifier becomes `supabase-other`, and names and descriptions are stripped to safe characters. Setting the `SERVER_TIMING` secret to `off` removes the header.
