# Ajinkyans speed and flow audit

2026-12-21 · written from `main` at `e2c9100` (PR #51). Audit and plan only: no app code changed, nothing applied in Supabase, nothing deployed.

## The short version

The app feels slow for one main reason: **every server step talks to a database in Sydney**, and many screens make several of those trips one after another. From Mumbai, each Supabase call takes about 300 ms even when the database does almost nothing. A member page makes 4 such calls before any HTML is sent, each photo tile makes 2 more, and the Feed's data comes from 3 calls in a row. The screens themselves are light on the phone: no tap took more than 32 ms of main-thread work. The delay is waiting, not computing.

The five biggest delays (production build, median of 3):

| # | Where | Measured | Main cause |
|---|---|---|---|
| 1 | Add a photo: tap "Add photograph" until "All done" | **7.9 s** (server 6.4 s, cold first upload 21.7 s) | Up to 10 steps run one after another on the server, including the AI check and 3 storage writes. |
| 2 | Feed: first photo on screen | **9.5 s** median on direct loads (3.4–11.5 s); all photos **6.5–18 s** | Every image asks Supabase twice (sign-in, then the photo's row) before R2. That is 0.82 s per image on the server. |
| 3 | Opening the installed app, or signing in | **3.0 s** before the first byte (via `/`); **6.3 s** after sign-in (via `/enter`) | Two redirect hops (`/` → `/enter` → `/archive`), and each hop repeats the full sign-in and profile lookup. |
| 4 | Every member page and every tab switch | **1.1–1.4 s** before the first byte; tab switch **0.8–0.86 s** | 4 Supabase round trips on the server: middleware sign-in check, the same check again, profile, unread count. |
| 5 | Random long stalls | **9–43 s** to the first byte on 5 of 57 page loads | Spikes on the long Mumbai to Sydney path (direct Supabase calls also spiked to 1–5 s). Needs production timing to confirm. |

The first three fix phases (details in [Fix plan](#fix-plan)):

1. **Ask once, hop once.** Check the session locally (the project already signs sessions with an ES256 key), stop checking it twice, and send members straight to the Feed. No database change.
2. **One call per screen.** Return each photo's size, version, held flag and likes with the Feed page itself, and the profile, flag and unread count in one call. Small migration.
3. **Move the database next to the members.** The Supabase project is in Sydney (ap-southeast-2), but the README asks for "a region close to India". Moving it to Mumbai (ap-south-1) now, while it holds very little data, cuts every remaining call from about 300 ms to an estimated 30–40 ms.

## How this was measured

| What | Setup |
|---|---|
| **Production numbers** | `pnpm build`, then `vite preview` on port 4174. It runs the built Worker in workerd (the Workers runtime) with the real secrets from `.dev.vars`: real Supabase, real R2 and real Workers AI. `ajinkyans.com` is still a parked Hostinger page, so no deployed copy exists to measure. |
| **Dev numbers** | Sunil's running `vite dev` on 5173, for comparison only. |
| **Network** | A Mac on a home line in India. Cloudflare's nearest edge is Mumbai (`cf-ray …-BOM`, 18–35 ms ping). A real Worker would run in that same edge, so server-to-Supabase times here match what production would see. |
| **Signed-in screens** | Sunil signed in once in a separate Chrome window. The session was copied into headless Chromium. Each run used a fresh context and a cold cache, a 412 px phone-width viewport and no throttling. Times are real network times. |
| **Lighthouse 13** | Mobile preset (simulated slow 4G, 4× CPU slowdown, mid-range phone) and desktop preset, performance category only. |
| **Supabase calls** | Timed directly with curl using Sunil's session, 3 runs each. |
| **Repeats** | Every number is the median of 3 runs, with the range given where runs differed a lot. |

Caveats:
- **Compression:** `vite preview` serves files uncompressed. Byte totals below are raw; gzip sizes are worked out from the build and shown where they matter. Cloudflare would compress in production.
- **HTTP/1.1 queueing:** localhost uses HTTP/1.1, so Chrome sends at most 6 image requests at a time. On the real domain, HTTP/2 sends all of them together. "All photos" times are therefore pessimistic, but the 0.82 s server time per image is not.
- **Lighthouse timings:** Lighthouse mobile's FCP, LCP and TBT come from its own simulation. Where they disagree with the real-network times, trust the real-network times.

### Test data

I made 3 plain test images: 4032×3024 JPEGs with coloured gradients and circles, about 0.9 MB each. I uploaded them as Sunil and then removed them through the app's own Remove. Removing is a soft delete: the 3 `photos` rows keep `deleted_at` set, and their R2 files stay in the bucket. Sunil has the ids to purge them. The like test used one of Sunil's own photos: it liked it, then unliked it. A self-like writes no notice, and the like count was checked afterwards (back to 0, not liked). No share link, profile or account was created.

## 1. The flow, start to end

```
Landing (/) ─tap Sign in─► Turnstile (1.5–3.6 s) ─► POST /api/v1/auth/turnstile ─► Google
   ─► Supabase /authorize (Sydney) ─► /auth/callback (code exchange, 1 Supabase trip)
   ─► /enter (redirect only) ─► first time: /onboarding ─► profile insert ─► POST /api/v1/auth/founder
        ─► /me?add=1 (upload sheet open)            returning member: /archive (Feed)
Feed ─tap tile─► viewer (Like · Share · Report · Details) ─► /photo/:id (own page)
Feed ─Add─► Me sheet ─► Turnstile ─► POST /api/v1/uploads (encode, R2 ×3, insert, tags, emails, AI check)
Bell ─► /notifications   Batch tab ─► /batch/:year   Me ─► /me   Avatar ─► /settings
Settings: profile · theme · blocked · family links (/api/v1/shares) · admin Review · rules/privacy · Sign out · Delete my account (rounds)
Family links: /s/:token ─► cookie ─► /shared ─► /api/v1/shared/photos (+ images)   (older: /g/:token ─► /glance)
Installed app opens at "/" (manifest start_url) ─► /enter ─► /archive
```

Server work per step (from the code):

| Step | Supabase round trips before the response | Notes |
|---|---|---|
| Any member page (HTML or RSC tab switch) | 4 serial: middleware `getUser` → `getUser` + `vouching_enabled` (parallel) → `profiles` → unread count | `getViewer` is cached per request, but the middleware's check is separate. |
| `/` signed in | 4 + redirect to `/enter` (4) + redirect to `/archive` (4) | 12 trips in 3 requests. |
| `/auth/callback` | 1 (code exchange), then `/enter` | |
| Feed data (browser → Supabase) | 3 serial: `feed_photos` → `photos` (versions, sizes) → `photo_like_summary` | Batch pages also run a second "census" `feed_photos` + `photos`. |
| Each photo image | 2 serial (`getUser`, `photos` row) + R2 read over the S3 API | The middleware is skipped for images on purpose. |
| Me | 4 serial: `photos` → `photo_tags` → `profiles` → likes | |
| Bell | 2 serial: `notifications` → notice links | |
| Settings | page (4) + `/api/v1/shares` (2) and `member_blocks` (1) after hydration | |
| Upload | about 10 serial steps (see delay 1) | |
| Onboarding submit | profile insert, then `/api/v1/auth/founder` for every new member, then `router.push` + `router.refresh` (two renders) | |

## 2. Measurements

### Signed-in pages, production build (real network, cold cache, median of 3)

| Page | First byte | First paint | Content ready¹ | Everything loaded | Requests | Bytes (raw) | Images |
|---|---|---|---|---|---|---|---|
| `/` (installed app) → `/archive` | 3,017 ms | 3,064 ms | 4,975 ms | 6,531 ms | 68 | 1,459 KB | 15 thumbs, 273 KB |
| `/enter` (after sign-in) → `/archive` | 6,348 ms (2.7–22.7 s) | 6,380 ms | 7,934 ms | 17,846 ms | 68 | 1,459 KB | 15, 273 KB |
| `/archive` (Feed) | 1,378 ms | 1,420 ms | 9,491 ms (3.4–11.5 s) | 18,163 ms (11.5–23.4 s) | 68 | 1,453 KB | 15, 267 KB, 2.2 s each in browser |
| `/batch/1978` | 1,076 ms | 1,124 ms | 3,326 ms | 3,832 ms | 57 | 1,213 KB | 2, 21 KB |
| `/me` | 1,203 ms | 1,252 ms | 3,182 ms | 4,683 ms | 69 | 1,476 KB | 15, 273 KB |
| `/notifications` | 1,156 ms | 1,196 ms | 1,607 ms | 5,682 ms | 40 | 1,124 KB | 0 |
| `/settings` | 1,075 ms | 1,116 ms | 1,162 ms (family links +1.05 s) | 3,066 ms | 43 | 1,152 KB | 0 |
| `/review` (admin) | 4,007 ms (1.2–6.1 s) | 4,048 ms | 4,767 ms (LCP 5,568) | 8,985 ms | 55 | 2,124 KB | 11 **display** copies, 989 KB |
| `/photo/:id` | 1,437 ms | 1,484 ms | 2,301 ms | 2,955 ms | 47 | 1,170 KB | 1 |

¹ The first photo tile decoded, or the page's list or form drawn.

### Lighthouse, production build, median of 3

| Page | Profile | Score | FCP | LCP | TBT | Server response | Script (raw) | Requests |
|---|---|---|---|---|---|---|---|---|
| `/` signed out | mobile / desktop | 100 / 100 | 764 / 216 | 764 / 216 | 0 / 0 | 962 / 899 ms | 589 KB | 22 |
| `/login` | mobile / desktop | 100 / 100 | 759 / 216 | 759 / 216 | 0 / 0 | 276 / 265 ms | 589 KB | 22 |
| `/privacy` | mobile / desktop | 100 / 100 | 1,063 / 291 | 1,063 / 291 | 0 / 0 | 4 / 4 ms | 501 KB | 13 |
| `/batch/1990` signed out | mobile / desktop | 100 / 100 | 760 / 213 | 760 / 213 | 0 / 0 | 275 / 280 ms | **1,015 KB** | 29 |
| `/shared` (no link) | mobile / desktop | 100 / 100 | 1,064 / 295 | 1,064 / 295 | 0 / 0 | 5 / 4 ms | 807 KB | 20 |
| `/archive` signed in | mobile / desktop | **73** / 93 | 765 / 211 | **5,140** / 1,098 | 0 / 0 | 1,192 / 1,083 ms | 1,089 KB | 71 |
| `/me` signed in | mobile / desktop | **78** / 95 | 762 / 212 | **5,282** / 1,100 | 12 / 0 | 1,104 / 1,102 ms | 1,106 KB | 73 |
| `/settings` signed in | mobile / desktop | 100 / 100 | 912 / 249 | 912 / 249 | 0 / 0 | 1,061 / 1,072 ms | 1,054 KB | 44 |

On a slow-4G phone the Feed's largest photo lands at about 5.1 s. The public pages already score 100.

### Interactions on the Feed (production build, median of 3)

| Action | Time |
|---|---|
| Tap a tile → viewer shown | 41 ms |
| Viewer's full-size photo decoded | 774 ms (display image fetched only on tap) |
| Like → heart fills (optimistic) | 38 ms |
| Like → saved by the server | 330 ms |
| Tab switch: Me / bell / Settings / Feed | 862 / 797 / 813 / 814 ms |
| Worst main-thread delay for any tap (Event Timing) | 32 ms |

### API routes and Supabase calls (server time, median of 3)

| Call | Time | Notes |
|---|---|---|
| Plain round trip to Supabase (reused connection) | 267–306 ms | Mumbai edge to Sydney. No query work. |
| `auth.getUser` | 306 ms | Called twice per page, once per image, once per API call. |
| `rpc vouching_enabled` | 305 ms | Every page. Vouching is currently **off**. |
| `profiles` select | 358 ms | Every page. |
| Unread count (`count: exact, head`) | 298 ms | Every member page. |
| `rpc feed_photos` (24) | 561 ms | About 260 ms of database work. |
| `photos` versions for a page | 943 ms (spread 0.3–0.9 s) | A second query only to add `updated_at`, `width`, `height`, `moderation_status`. |
| `rpc photo_like_summary` | 326 ms | Third in the chain. |
| `notifications` list | 322 ms | |
| `rpc held_photos` | 957 ms | |
| `GET /api/v1/photos/:id/image/thumb` | **820 ms** (0.72–1.90 s over 15 requests) | `getUser` + `photos` row + R2 over the S3 API. Thumbs are 10–15 KB JPEG (one 45 KB). |
| `GET /api/v1/photos/:id/image/display` | 880 ms | 181–243 KB JPEG, 1600 px. |
| `GET /api/v1/shares` | 844 ms | |
| `POST /api/v1/uploads` | **6,382 ms** (6.0–21.7 s) | See delay 1. |
| Turnstile solve before upload (browser) | 1,707 ms (1.5–3.6 s) | Runs after the member taps Add. |
| Image encode (Photon, this Mac) | 536 ms (one 12 MP photo) | Workers CPUs are slower, so expect more there. |

### Bundles per route (from the build's chunk graph)

| Screen | Script, raw | gzip | Libraries included |
|---|---|---|---|
| Landing, login | 589 KB | ~150 KB | React, router, Turnstile widget |
| Feed, Batch (signed in) | 974 KB + entry | ~297 KB | + Supabase client (232 KB raw / 60 KB gz), toasts (34 / 9), **exifr + zod (171 / 53)** |
| Me, upload sheet | 932 KB | ~279 KB | + upload and canvas code |
| Family views (`/shared`, `/glance`) | 662–665 KB | ~210 KB | **exifr + zod (171 / 53)** that they never use |
| CSS | 35 KB | ~7 KB | one file |
| Font | 25 KB | woff2 | Inter Latin, kept in the service worker's cache |

Dev server for comparison: the Feed loads **251 requests and 13.8 MB** of unbundled modules, first byte 1,243 ms, first photo **18.9 s**; Settings first byte 1,351 ms. Never judge speed on the dev server.

## 3. Why each delay over 300 ms (screen) or 200 ms (API) happens

**D1. The database is in Sydney.** The project's database host resolves to an AWS ap-southeast-2 (Sydney) address in AWS's published IP ranges. Every Supabase call pays about 270 ms of travel before any work, whether it comes from the Worker or the phone. All the figures below are this one number multiplied by the number of round trips in a row.

**D2. Two session checks per request** (`middleware.ts:39`, `lib/viewer.ts:25`). The middleware calls `supabase.auth.getUser()`, a network call, on every page and API request. Then `getViewer` calls it again. `getUser` asks the Auth server every time. The project already signs sessions with an asymmetric ES256 key (its JWKS endpoint publishes one key), so `auth.getClaims()` can verify the session inside the Worker with no network call. Cost now: about 300 ms on every page and API call.

**D3. Serial profile lookups in the member layout** (`app/(member)/layout.tsx:19-21`, `lib/viewer.ts:29`, `lib/notices.ts`). The profile is read only after `getUser` returns, and the unread count only after the profile. That is 3 trips after the middleware's 1, about 1.1–1.4 s before the first byte on every member page. The same cost repeats on every tab switch (0.8 s), because a client-side navigation re-renders the member layout on the server.

**D4. Redirect hops** (`lib/member-route.ts:66-70`, `app/(public)/page.tsx:17`, `app/auth/callback/route.ts:13`, manifest `start_url: "/"`). For a signed-in member, `homePath` sends `/` to `/enter`, and `/enter` sends them to `/archive`. Each hop pays D2 and D3 again. Opening the installed app costs 3.0 s before the first byte instead of 1.4 s. After sign-in, the callback adds `/enter` as well: 6.3 s median, 2.7–22.7 s.

**D5. The Feed's data comes in a chain of three** (`packages/core/src/queries.ts:41-45`, `photo-versions.ts`, `apps/web/view-models/use-likes.ts`). The chain is `feed_photos`, then a second `photos` query for versions and sizes, then `photo_like_summary`. It waits for hydration and then takes about 1.0–1.6 s. The second query exists only because `feed_photos` does not return 4 columns it could return.

**D6. Every image is checked against the database** (`app/api/v1/photos/[id]/image/[variant]/route.ts`). Each tile request runs `getUser`, then a `photos` row read, then an R2 read through the signed S3 API (`lib/r2.ts:101`, used whenever the `R2_*` secrets are set). That adds up to 0.82 s per thumb on the server. Fifteen tiles cost 15 × 2 Supabase calls. Tiles also use `loading="lazy"` even in the first row (`components/archive-tile.tsx:62`), so the browser starts the above-the-fold images late. The viewer's display image is fetched only on tap (774 ms).

**D7. The upload pipeline runs about 10 steps in a row** (`app/api/v1/uploads/route.ts`). They are: `getUser`, Turnstile siteverify, saved-upload lookup, profile + flag, burst count, EXIF read, Photon encode (master, display, thumb), 3 **serial** R2 PUTs, the row insert, tags + tag emails (awaited), the **AI check (awaited)** and the moderation mark. Seven Supabase trips come to about 2.1 s and encode to about 0.5–1.5 s. The rest, about 3.5 s, is R2 writes plus Workers AI (estimated by subtraction: add Server-Timing to split them). Two more points:
- The master is stored as lossless WebP. For a 0.9 MB JPEG it is **3.7–3.9 MB, about 4.3× the upload**. That makes the slowest R2 write slower and costs storage.
- The phone sends the original file whenever it is under 10 MB, so a 3–5 MB phone photo goes up unresized. On Lighthouse's slow-4G profile (750 kbps up), sending 4 MB takes about 43 s.
- Turnstile is solved only after the member taps Add: 1.5–3.6 s of waiting.

**D8. Batch pages fetch the Feed twice** (`view-models/use-archive.ts:30-38`). The "census" query (unfiltered, to tell an empty archive from an empty filter) runs next to the batch query: 2 × `feed_photos` + 2 × `photos`.

**D9. Me makes 4 serial calls** (`packages/core/src/my-photos.ts`, `tagged-names.ts`): photos, then tags, then names, then likes, about 1.3 s after hydration.

**D10. The Review list loads full display copies** (`components/review-list.tsx:37`): 11 × about 90 KB = 989 KB, where thumbs would be about 150 KB. Server response varied from 1.2 to 6.1 s because of D1 and the tail stalls.

**D11. Settings' family links come through an API route** (`/api/v1/shares`): middleware `getUser` + route `getUser` + query, 0.84–1.19 s after the page.

**D12. Long stalls.** 5 of 57 timed page loads waited 9–43 s for the first byte: 3 of 27 signed in (`/photo` 42.7 s, `/enter` 22.7 s, `/me` 9.1 s) and 2 of 30 signed out (cold `/` 15.7 s, `/batch` 14.1 s). Direct curl calls to Supabase also stalled for 1–5 s (Auth health 4.9 s). The likely causes are new connections on the long Sydney path and Supabase's gateway. The local workerd proxy for remote bindings may add some. This needs production Server-Timing before blaming one layer.

**D13. Upload-only libraries on every screen.** `packages/core/src/index.ts` re-exports everything, including `capture-year.ts` (which imports `exifr` at the top) and the `zod` schemas. Any client component that imports `@ajinkyans/core` therefore pulls a 171 KB raw / 53 KB gz chunk into the Feed, Batch, Me, bell, Settings, Review and both family views. Signed-out `/batch/:year` also loads the member providers and the Supabase client (1,015 KB of script against the landing's 589 KB), because it lives in the member layout.

**D14. Onboarding renders twice and calls the founder route for everyone** (`view-models/use-profile.ts:39,84-85`). Every new member calls `POST /api/v1/auth/founder` (another `getUser` + checks, about 0.6–0.9 s), then `router.push` and `router.refresh`. That means two server renders of the next page.

**D15. Account deletion in tiny rounds** (`lib/account-delete.ts`). The rounds are sized for the Workers Free plan's 50 subrequests: 4 photos per round (5 files × 2 attempts). A member with 100 photos needs 25 requests of about 1–2 s each. The README says uploads already need the Paid plan, where the limit is 10,000. The R2 binding also deletes up to 1,000 keys in one call (`R2_DELETE_BATCH`), while the S3 path deletes one key per request.

Not a speed issue, but seen during the audit: 11 of the 15 photos in Sunil's Feed are held ("Waiting for review"). Today's 3 test uploads came back "clear", so the held ones are probably older AI-check results waiting in Review.

## 4. Redundant screens, steps, functions and requests

| # | What | Where | Remove or change | Saves |
|---|---|---|---|---|
| R1 | Second session check per request | `middleware.ts`, `lib/viewer.ts`, `lib/http.ts` | Verify the session locally once (`getClaims`); keep the network `getUser` only for destructive actions | ~300–600 ms per page, ~300 ms per image and API call |
| R2 | `/enter` hop and `/` → `/enter` → `/archive` | `lib/member-route.ts`, `app/(member)/enter/page.tsx`, callback, manifest | `/` and the callback redirect straight to the final page; keep `/enter` only as a thin alias for old links | 1.6 s on every app open; 1.5–3 s after sign-in |
| R3 | `withPhotoVersions` second query | `packages/core/src/photo-versions.ts`, `feed_photos`, `held_photos` | Return the 4 columns from the RPCs | 1 round trip (~300–900 ms) per Feed, Batch and Review page |
| R4 | Separate first like summary | `use-likes.ts` | Include `like_count` and `liked_by_me` in the feed rows; keep `photo_like_summary` for refreshes | ~300 ms per page |
| R5 | Census duplicate query | `use-archive.ts` | Derive "archive empty" from the page itself plus one cheap `exists` | 2 calls on every Batch view |
| R6 | `vouching_enabled` RPC on every page | `lib/viewer.ts` | Cache it (like `public_counts`), or remove vouching if open mode is permanent | 1 call per page (parallel today, but still load on Supabase) |
| R7 | Vouching machinery while vouching is off | `waiting`, `directory`, `api/v1/vouches`, `pendingProfilesQueryOptions`, vouching copy | **Sunil's call:** if open mode is permanent, retire it | Code, tests, one RPC per page |
| R8 | Glance (old family link) alongside share links | `app/glance`, `app/g`, `api/v1/glance/*`, `lib/glance-*`, `glance-gallery`, `use-glance` (24 files) | Retire after the ~23 Dec decision already noted | Code; a second family image route |
| R9 | `/upload` page that only redirects | `app/(member)/upload/page.tsx` | Keep the redirect as a route rule, drop the page | A server render on old links |
| R10 | `router.refresh()` right after `router.push()` | `use-profile.ts` | Push to the fresh page only | One server render (~1 s) at onboarding |
| R11 | Founder check for every new member | `/api/v1/auth/founder` | Run it in the profile-create path on the server, only when the email is listed | ~0.6–0.9 s at onboarding |
| R12 | exifr + zod in every screen | `packages/core/src/index.ts` | `"sideEffects": false`, a `@ajinkyans/core/upload` subpath, `import("exifr")` inside the capture-date reader | 53 KB gz per member and family screen |
| R13 | Member providers on signed-out Batch pages | `app/(member)/batch` | Signed-out Batch renders through the public layout | ~426 KB raw script for visitors |
| R14 | Display copies in the Review list | `review-list.tsx` | Thumb in the list, display on tap | ~840 KB per Review visit |
| R15 | R2 over the S3 API in the Worker | `lib/r2.ts` | Use the bound bucket inside the Worker; keep S3 only for local scripts | One signed HTTPS hop per image and write; bulk delete |
| R16 | Lossless WebP master | `lib/image-encode.ts` | High-quality lossy master (WebP or JPEG, q90), **Sunil's call** on fidelity | ~2.8 MB per photo in storage and upload time |
| R17 | Free-plan deletion rounds on a Paid-plan app | `lib/account-delete.ts` | Size the rounds from the plan, using the binding's 1,000-key delete | 25 requests → 1 for 100 photos |

## Fix plan

Ordered by biggest win for least risk. Each phase is one fresh session, one branch, one PR, and follows CLAUDE.md: TDD, MVVM, SSOT, DRY, the 300-line rule, no hardcoded strings or colours, security checked, and a debt summary. Every phase reruns this audit's measurements (production build, 3 runs, median) and adds to `performance-budget.json` so the gain cannot slip back.

### Phase S1: Ask once, hop once (no database change)

- **Session check.** Add `lib/session-claims.ts`: one small server interface that verifies the session JWT locally with `supabase.auth.getClaims()`, using the project's ES256 public key and cached JWKS. Use it in `middleware.ts`, `getViewer`, `authedClient` (cookie and Bearer paths) and the three image routes.
  - Keep the network `getUser()` for account deletion, photo removal, share creation and upload. A revoked session stays valid only until its access token expires (default 1 hour), which is acceptable for reads and not for destructive writes.
- **Middleware scope.** Refresh cookies only when the token is near expiry, and skip API routes, which authenticate themselves.
- **One hop.** `homePath` and the callback go straight to `enterPath(...)`. `/` for a member redirects once to `/archive`. `/enter` stays as an alias for old links.
- **Images first.** The first visible row of tiles uses `loading="eager"` and `fetchpriority="high"`. The viewer preloads the display image of the tapped tile and its neighbours.
- **Server-Timing.** Add `Server-Timing` headers for each Supabase, R2 and AI step on pages, images and uploads, through one helper. The header shows names and durations only, never ids.

**Expected gain:** member page first byte 1.1–1.4 s → about 0.6–0.8 s; tab switch 0.8 s → about 0.5 s; app open 3.0 s → about 0.7 s; each image 0.82 s → about 0.5 s; sign-in landing −1.5 to −3 s.
**Files:** `middleware.ts`, `lib/viewer.ts`, `lib/http.ts`, `lib/member-route.ts`, `app/(public)/page.tsx`, `app/auth/callback/route.ts`, the 3 image routes, `components/archive-tile.tsx`, `view-models/archive-tiles.ts`, new `lib/session-claims.ts` and `lib/server-timing.ts`.
**Database:** none.
**Tests:**
- Unit tests for the claims helper: valid, expired, wrong key and malformed tokens, using a test ES256 key.
- `member-route` tests: one hop from `/` and from the callback.
- Middleware matcher test.
- Screen test: the first-row tiles load eagerly.
- A boundary test that destructive routes still call `getUser`.
- e2e and budget runs.

**Mobile:** an iOS or Android app sends the same Bearer token to `/api/v1`. Local verification makes those calls as fast as the web's.

### Phase S2: One call per screen (small migration)

- **Photo facts with the page.** `feed_photos` and `held_photos` also return `updated_at`, `width`, `height`, `moderation_status`, `like_count` and `liked_by_me`. This needs drop and recreate, with the same security invoker and visibility rule. Delete `withPhotoVersions`' extra read on these paths.
- **`viewer_context()`.** A new security-invoker RPC that returns the profile row, the vouching flag and the unread count in one trip. `getViewer` and the member layout use it.
- **`my_photos(cursor)`.** A new RPC that returns the member's page with tag names, versions and likes in one trip.
- **Bell.** `notices_page` returns the notices with their link facts.
- **Batch.** Drop the census query; an empty batch is told apart with one `exists` in the same RPC.
- **Index.** Add a partial index `notifications (user_id) where read_at is null` for the unread count.

**Expected gain:** Feed data −0.6 to −1.2 s; Me −0.9 s; bell −0.3 s; member page first byte about −0.3 s more; Batch makes 2 fewer calls.
**Files:** a `supabase/migrations/2026122x_one_call_per_screen.sql` with rollback, `packages/core/src/queries.ts`, `my-photos.ts`, `notices.ts`, `database-functions.ts`, `apps/web/lib/viewer.ts`, `view-models/use-archive.ts`, `use-likes.ts`, `use-notices.ts`, `use-my-photos.ts`.
**Database:** 4 functions, 1 index. Apply by hand with pre-check and post-check rows, as earlier phases did.
**Tests:**
- PGlite integration tests: the new columns respect `can_read_photo`, blocks and held rules, and the page limit stays capped.
- Contract test of the RPC shapes.
- View-model tests: no second query.
- Grant audit (`base-table-rights.ts`) updated.

### Phase S3: Database next to the members (infrastructure, Sunil)

- **Move the project.** Move the Supabase project from ap-southeast-2 (Sydney) to ap-south-1 (Mumbai), as the README intended. Data is tiny now (`public_counts`: 1 alumnus, 1 batch), so this is the cheapest it will ever be.
- **Steps:**
  1. Create the new project.
  2. Apply the migrations in order.
  3. Copy the data, including `auth.users`, with `pg_dump` / `pg_restore`.
  4. Point Google OAuth and the redirect URLs at the new project, and copy the JWT signing key or re-issue sessions (members sign in again once).
  5. Swap the `SUPABASE_*` secrets.
  6. Rerun the integration suite and this audit.

  R2 and Cloudflare stay as they are.
- **Fallback if a move is not wanted:** turn on Workers Smart Placement so the Worker runs near Sydney for page and API work. Server chains get cheap, but phone-to-Supabase calls (Feed, likes, Me) still go to Sydney. Low risk, smaller gain.

**Expected gain:** every remaining round trip about 300 ms → about 30–40 ms (estimate). With S1 and S2, a member page's first byte is about 0.15–0.3 s, the Feed's data is about 0.1 s, and tab switches are about 0.2 s.
**Files:** none in the app (secrets only), the README's setup notes, and a runbook in `docs/`.
**Database:** a new project, same schema.
**Tests:** full `pnpm test` against the new project's integration setup, the post-check SQL from each applied migration, and a rerun of this audit.

### Phase S4: Images without a database check each

- **Bound bucket.** Production reads and writes R2 through the bound bucket. The `R2_*` S3 secrets are used only by local scripts (`r2.ts` prefers the binding when it exists).
- **Feed behind the API.** Feed, Batch and Me go through `GET /api/v1/feed` (CLAUDE.md rule 10: view-models talk to `/api/v1`, and a mobile app can reuse it). The Worker calls the S2 RPC with the member's token and returns cards whose image addresses are signed: an HMAC over photo id, variant, version, member id and a short expiry of about 10 minutes, made with a Worker secret.
- **Image route.** It checks the signature and expiry with no Supabase call. A missing or expired signature falls back to today's check, so old links keep working.
- **Review list** uses thumbs, with display copies on tap.

**Expected gain:** image server time 0.82 s → about 50–100 ms; the first Feed photo arrives about 0.1 s after the feed data; Review images −840 KB.
**Files:** `lib/r2.ts`, a new `lib/image-signature.ts`, the image routes, a new `app/api/v1/feed/route.ts`, `view-models/use-archive.ts`, `photo-images.ts`, `components/review-list.tsx`.
**Database:** none.
**Tests:**
- Signature unit tests: tampered id, variant, version, expiry and member.
- Route tests: a valid signature reads no database; an invalid one falls back.
- Boundary test: held and removed photos never get a signed address for others.
- Budget: tile bytes.

**Security note:** a signed address works for its holder until it expires. Keep the expiry short and the cache `private`.

### Phase S5: Lighter scripts

- **Core imports.** `@ajinkyans/core` gets `"sideEffects": false`. The upload-only code (EXIF reader, `zod` schemas) moves to `@ajinkyans/core/upload`, and the capture-date reader loads `exifr` with `import()`.
- **Signed-out Batch pages** render in the public layout, with no providers.
- **Load on demand:** the toasts on first use, and the upload sheet's code on "Add".
- **Budgets.** Add a member Feed script budget and a family-view budget to `performance-budget.json`, checked by `landing-bundle`-style tests.

**Expected gain:** Feed and Me −53 KB gz (−171 KB raw), family views −53 KB gz, signed-out Batch −426 KB raw. On slow 4G that is about 0.3–0.6 s less download, plus less parsing on mid-range phones.
**Files:** `packages/core/package.json`, `src/index.ts`, `capture-year.ts`, a new `src/upload.ts`, the import sites, `app/(member)/batch/[year]/page.tsx` (layout split), `components/providers.tsx`, `performance-budget.json`, `lib/landing-bundle.test.ts` (or a sibling `member-bundle.test.ts`).
**Database:** none.
**Tests:** build-graph tests that exifr and zod are absent from the Feed, bell, Settings and family chunks; the budget test; the existing screen tests.

### Phase S6: Faster uploads

- **Turnstile up front.** Solve Turnstile when the sheet opens, not on tap.
- **Answer before the check.** Reply as soon as the row is saved, and run the AI check, the moderation mark and the tag emails in `ctx.waitUntil`. The photo stays `pending` until the check marks it, so others still cannot see an unchecked photo. The "All done" screen says "Checking…", and Me updates when the check finishes.
- **Parallel writes.** The 3 R2 writes run together.
- **One preflight call.** `upload_preflight()` replaces the saved-upload lookup, profile, flag and burst count.
- **Shrink on the phone.** Resize every photo over 2.5 MB to 4096 px before sending, not just those over 10 MB.
- **Lighter master (Sunil decides):** a lossy master, as in R16.

**Expected gain:** server 6.4 s → about 1.5–2 s; tap to "All done" 7.9 s → about 2 s; sending on mobile −50–70%.
**Files:** `app/api/v1/uploads/route.ts`, `lib/moderate-photo.ts`, `lib/mark-moderation.ts`, `lib/r2.ts`, `lib/image-encode.ts`, `view-models/use-upload-submit.ts`, `use-upload-transfer.ts`, `shrink-image.ts`, `content/copy/upload.ts`, a migration for `upload_preflight` with rollback.
**Database:** 1 function.
**Tests:**
- Route tests: an unchecked photo stays pending and is hidden from others until marked; idempotent retries still return the saved photo.
- PGlite test for the preflight RPC.
- Shrink tests at the new threshold.
- Upload screen tests for the "Checking" state, with words from `copy`.

### Phase S7: Trim the flow (decisions for Sunil first)

Retire glance (R8), and vouching if open mode is permanent (R7). Remove the `/upload` page (R9), onboarding's extra render and founder call (R10, R11), and the Free-plan deletion rounds (R17). Each item removes code and tests together, and the base-table and definer audits are updated for any function dropped.
**Database:** drop functions only (glance, vouching), with rollbacks.
**Expected gain:** less code, fewer routes to secure, onboarding −1.5 s, account deletion of 100 photos from about 25 requests to 1.

### Phase S8: Stay fast as members grow (database)

- **Feed filters.** Each Feed filter gets its own index in the same migration (rule 10), for example `(decade, created_at desc, id desc) where deleted_at is null` and the same for `house` and `occasion`. `feed_photos` is rewritten so a filter actually uses its index: separate static branches, or `return query execute` with bound parameters.
- **Landing counts.** `public_counts` reads a counter row kept by triggers instead of counting `profiles` every minute in every Worker isolate.
- **Like counts** come from a counter column kept by a trigger.

**Expected gain:** none today. It keeps the Feed and the landing page at page-size cost at 10,000+ photos and members.
**Tests:** PGlite plan checks (`explain`) that each filter uses its index; trigger tests for the counters; the read-only and grant audits.

## What was not measured, and why

- **Google's own sign-in pages, and first-time onboarding.** These need a new Google account; analysed from the code (D4, D14).
- **A real family link** (`/s/:token` → `/shared`). Creating one makes a share-link row. The page shell was measured signed out, and its script carries the same exifr + zod chunk (D13).
- **Delete my account.** Destructive; analysed from the code (D15).
- **Production Workers CPU and HTTP/2 behaviour.** The domain is still parked. After the first deploy, rerun these scripts against the live site. Phase S1's Server-Timing makes that a one-command check.
